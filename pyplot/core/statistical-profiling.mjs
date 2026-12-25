import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {checkFields,normalizeValidationPolicy,VALIDATION_VERSION} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {numericHistogram,numericProfile} from './profile-numeric.mjs';
import {createFrequencyCounter,temporalProfile,tupleKey} from './profile-discrete.mjs';
import {pairStatistics} from './profile-paired.mjs';
import {DAY_MS} from './temporal.mjs';
import {DESCRIPTIVE_STATISTICS, MAX_DESCRIPTIVE_VARIABLES, describeColumns, normalizeDescriptiveOptions} from './descriptive-statistics.mjs';

export const PROFILE_VERSION=1;
const MAX_RESULT_UNITS=128000,MAX_CACHE_UNITS=384000,MAX_ENTRIES=8;
// A descriptive report has up to 200 rows with five bounded labels and compact shared chart scales.
const MAX_DESCRIPTIVE_RESULT_UNITS=2400000;
const DEFAULT_PERCENTILES=[.01,.05,.1,.25,.5,.75,.9,.95,.99];
const DEFAULT_POLICY=normalizeValidationPolicy();
const SCAN_CHUNK=2048;
const states=['valid','missing','invalid','censored','unresolved'];
const exclusionOrder=['censored','missing','invalid','unresolved'];
const temporal=['date','time','datetime','duration'];
const kinds=['overview','column','pair','duplicates',DESCRIPTIVE_STATISTICS];
const empty=()=>({valid:0,missing:0,invalid:0,censored:0,unresolved:0});
const fail=(code,message)=>{throw new DataError(code,message);};
const requestFields=(input,keys)=>checkFields(input,keys,'INVALID_PROFILE_REQUEST');
const proportion=(value,total)=>total?value/total:null;
const bounded=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const abort=signal=>{if(signal?.aborted)fail('ABORTED','Statistical profile cancelled');};

function normalize(args,registry){
 const descriptive=args?.kind===DESCRIPTIVE_STATISTICS;
 requestFields(args,['datasetId','version','schemaVersion','validationVersion','kind','columnIds','percentiles',
  'bins','ratioScale','detail','selection',...(descriptive?['groupIds','metrics','graphs']:[])]);
 if(typeof args.datasetId!=='string'||!args.datasetId||args.datasetId.length>4096||!bounded(args.version,1,Number.MAX_SAFE_INTEGER))
  fail('INVALID_PROFILE_REQUEST','Pin a dataset and version');
 const dataset=registry.get(args.datasetId,args.version);
 if(args.schemaVersion!==undefined&&args.schemaVersion!==dataset.schemaVersion||
    args.validationVersion!==undefined&&args.validationVersion!==VALIDATION_VERSION)
  fail('INVALID_PROFILE_REQUEST','The requested schema or validation contract does not match');
 const kind=args.kind??'column';
 if(!kinds.includes(kind))fail('INVALID_PROFILE_REQUEST','Choose a supported profile kind');
 const lookup=new Map(dataset.columns.map((column,index)=>[column.id,index]));
 const ids=args.columnIds??[];
 if(!Array.isArray(ids)||ids.length>(descriptive?MAX_DESCRIPTIVE_VARIABLES:4)||new Set(ids).size!==ids.length||
    Array.from(ids).some(id=>typeof id!=='string'||!lookup.has(id))||
    (kind==='overview'?ids.length!==0:!ids.length)||kind==='pair'&&ids.length!==2)
  fail('INVALID_PROFILE_REQUEST','Select distinct existing columns for this profile');
 const indices=kind==='overview'?dataset.columns.map((_,i)=>i):ids.map(id=>lookup.get(id));
 const descriptiveOptions=descriptive?normalizeDescriptiveOptions(args,lookup,ids):{};
 if(descriptive&&indices.some(index=>!measurementColumn(dataset.columns[index])))
  fail('INVALID_PROFILE_TYPE','Choose numeric measurement variables for descriptive statistics.');
 const percentiles=args.percentiles??DEFAULT_PERCENTILES;
 if(!Array.isArray(percentiles)||percentiles.length>24||Array.from(percentiles).some(p=>typeof p!=='number'||!Number.isFinite(p)||p<0||p>1))
  fail('INVALID_PROFILE_REQUEST','Choose at most 24 percentile probabilities between zero and one');
 const bins=args.bins??null,detail=args.detail??'distribution',ratioScale=args.ratioScale??false;
 if(bins!==null&&!bounded(bins,1,80)||!['summary','distribution'].includes(detail)||typeof ratioScale!=='boolean')
  fail('INVALID_PROFILE_REQUEST','Invalid histogram or profile setting');
 const selection=args.selection??{};
 requestFields(selection,['start','end']);
 const start=selection.start??0,end=selection.end??dataset.rowCount;
 if(!bounded(start,0,dataset.rowCount)||!bounded(end,start,dataset.rowCount))
  fail('INVALID_PROFILE_REQUEST','Selection must be a valid source-row interval');
 return {dataset,kind,indices,options:{percentiles:[...new Set(percentiles)].sort((a,b)=>a-b),bins,detail,ratioScale,...descriptiveOptions},start,end};
}

export function validateStatisticalProfileRequest(request,registry){normalize(request,registry);}

function task(total,signal,onProgress){
 let done=0,lastReport=-Infinity,lastYield=-Infinity;
 function report(force=false){
  const now=performance.now();
  if(total&&done&&(force||now-lastReport>=250)){onProgress?.(done,total);lastReport=now;}
 }
 return {
  async check(stage=false){
   abort(signal);
   if(stage===true||stage==='sort'||performance.now()-lastYield>=8){
    await yieldToEventLoop();lastYield=performance.now();abort(signal);
   }
  },
  advance(count){done+=count;report();},
  finish(){abort(signal);report(true);}
 };
}

function measurementColumn(column){
 return ['number','integer'].includes(column.type)&&!column.roles.some(role=>['identifier','nominal','ordinal'].includes(role));
}

function columnAt(dataset,reader,index){
 const column=dataset.columns[index];
 const policy=column.validationPolicy??dataset.validationPolicy??DEFAULT_POLICY;
 const validate=createObservationValidator(column,policy,reader.storedType(index));
 const type=column.type,role=column.roles.some(role=>['identifier','nominal','ordinal'].includes(role));
 const format=role?'categorical':type==='number'||type==='integer'?'numeric':
  type==='boolean'?'boolean':temporal.includes(type)?'temporal':'categorical';
 return {column,validate,format,policy};
}

const interpreted=(value,validated,format)=>format==='numeric'?typeof value==='number'?value:undefined:
 format==='temporal'||format==='boolean'?validated.interpreted:value;

function warnings(counts,total,eligible,{constant,nearConstant,column,profile,compatibleText}){
 const list=[];
 if(!total)list.push('NO_OBSERVATIONS');
 else if(!eligible)list.push('NO_ELIGIBLE_OBSERVATIONS');
 if(counts.missing&&counts.missing/total>=.2)list.push('HIGH_MISSINGNESS');
 if(counts.invalid||counts.unresolved)list.push('CHECK_VALIDATION');
 if(counts.censored)list.push('CENSORED_EXCLUDED');
 if(column.type==='mixed'||column.type==='unknown')list.push('MIXED_OR_UNDECLARED');
 if(constant)list.push('CONSTANT');
 if(nearConstant)list.push('NEAR_CONSTANT');
 if(profile?.limited||profile?.distinct>20)list.push('HIGH_CARDINALITY');
 if(compatibleText)list.push('COMPATIBLE_TEXT_EXCLUDED');
 return list;
}

async function summarizeColumn(context,reader,index,work,overview,histogramOnly=false){
 const {dataset,start,end,options}=context;
 const {column,validate,format,policy}=columnAt(dataset,reader,index);
 if(histogramOnly&&format!=='numeric')
  fail('INVALID_STATISTICAL_MEASUREMENT','Choose a stored numeric measurement column.');
 const counts=empty(),total=reader.shownCount(start,end);
 const frequencies=!overview&&format==='categorical'?createFrequencyCounter():null;
 const values=!overview&&['numeric','temporal'].includes(format)?new Float64Array(total):null;
 let eligible=0,compatibleText=0,first,constant=true,trueCount=0;
 for(let row=start;row<end;row++){
  if(reader.hidden(row)){if((row-start+1)%SCAN_CHUNK===0){work.advance(SCAN_CHUNK);await work.check();}continue;}
  const value=reader.value(row,index),validated=validate(value);
  counts[validated.state]++;
  if(validated.state==='valid'){
   const usable=interpreted(value,validated,format);
   if(usable===undefined)compatibleText++;
   else{
    if(!eligible)first=usable;
    else if(format==='numeric'?usable!==first:!Object.is(usable,first))constant=false;
    if(usable===true)trueCount++;
    if(values)values[eligible]=usable;
    frequencies?.observe(usable);
    eligible++;
   }
  }
  if((row-start+1)%SCAN_CHUNK===0){work.advance(SCAN_CHUNK);await work.check();}
 }
 work.advance((end-start)%SCAN_CHUNK);
 const isConstant=eligible>0&&constant;
 let profile=null;
 if(!overview){
  if(histogramOnly)profile=await numericHistogram(values.subarray(0,eligible),options.bins,work.check);
  else if(format==='numeric')profile=await numericProfile(values.subarray(0,eligible),options,work.check);
  else if(format==='temporal')profile=await temporalProfile(values.subarray(0,eligible),column.type,work.check);
  else if(format==='categorical')profile=await frequencies.finish(eligible,total,work.check,{details:options.detail==='distribution'});
  else{
   const fractions=count=>({count,validFraction:proportion(count,eligible),totalFraction:proportion(count,total),truncated:false});
   profile={trueCount,falseCount:eligible-trueCount,distinct:Number(trueCount>0)+Number(eligible>trueCount),otherCount:0,
    frequencies:[{value:true,...fractions(trueCount)},{value:false,...fractions(eligible-trueCount)}]};
  }
 }
 const nearConstant=profile?.nearConstant===true;
 return {id:column.id,name:column.name,type:column.type,unit:column.unit,format,total,counts,eligible,excluded:total-eligible,
  fractions:Object.fromEntries([...states.map(state=>[state,proportion(counts[state],total)]),['eligible',proportion(eligible,total)]]),
  compatibleText,constant:isConstant,nearConstant,policy:{locale:policy.numericLocale,dateFormat:policy.dateFormat,
   missingIndicators:policy.missingTokens.length,censoring:policy.recognizeCensoring},
  warnings:warnings(counts,total,eligible,{constant:isConstant,nearConstant,column,profile,compatibleText}),profile};
}

async function jointProfile(context,reader,work,alignment=false,dateX=false){
 const {dataset,kind,indices,start,end}=context;
 const columns=indices.map(index=>columnAt(dataset,reader,index));
 const dateType=columns[0].column.type;
 const validX=dateX?columns[0].format==='temporal'&&['date','datetime'].includes(dateType):columns[0].format==='numeric';
 if(kind==='pair'&&(!validX||columns[1].format!=='numeric'))
  fail('INVALID_PROFILE_TYPE','Choose two numeric measurement variables for a paired profile');
 const n=reader.shownCount(start,end),paired=kind==='pair';
 const x=paired?new Float64Array(n):null,y=paired?new Float64Array(n):null;
 const sourceIndices=alignment?new Uint32Array(n):null;
 const unitsPerRow=alignment?1:indices.length;
 const frequencies=paired?null:createFrequencyCounter();
 const exclusions={missing:0,invalid:0,censored:0,unresolved:0,compatibleText:0};
 let eligible=0;
 for(let row=start;row<end;row++){
  if(reader.hidden(row)){if((row-start+1)%SCAN_CHUNK===0){work.advance(SCAN_CHUNK*unitsPerRow);await work.check();}continue;}
  const values=indices.map(index=>reader.value(row,index));
  const marks=values.map((value,i)=>columns[i].validate(value).state);
  const reason=exclusionOrder.find(state=>marks.includes(state))??
   (paired&&values.some(value=>typeof value!=='number')?'compatibleText':null);
  if(reason)exclusions[reason]++;
  else{
   if(paired){
    x[eligible]=dateX&&dateType==='date'?values[0]*DAY_MS:values[0];y[eligible]=values[1];
    if(sourceIndices)sourceIndices[eligible]=row;
   }
   else if(!frequencies.limited){
    const key=tupleKey(values);
    if(key===null)frequencies.limit();else frequencies.observe(key);
   }
   eligible++;
  }
  if((row-start+1)%SCAN_CHUNK===0){work.advance(SCAN_CHUNK*unitsPerRow);await work.check();}
 }
 work.advance(((end-start)%SCAN_CHUNK)*unitsPerRow);
 const base={total:n,eligible,excluded:n-eligible,exclusions};
 if(paired){
  const aligned=alignment?{sourceIndices:sourceIndices.subarray(0,eligible),x:x.subarray(0,eligible),y:y.subarray(0,eligible)}:null;
  return {...base,columns:columns.map(({column})=>({id:column.id,name:column.name,unit:column.unit})),
   ...(aligned?{alignment:aligned}:{metrics:await pairStatistics(x.subarray(0,eligible),y.subarray(0,eligible),work.check)})};
 }
 const counts=await frequencies.finish(eligible,n,work.check,{limit:0,details:false});
 return {...base,limited:counts.limited,distinct:counts.distinct,groups:counts.duplicates?.groups??null,
  rows:counts.duplicates?.rows??null,extra:counts.duplicates?.extra??null};
}

function overviewOf(columns,rows){
 const counts=empty(),types=Object.create(null);
 let missingColumns=0,invalidColumns=0,constantColumns=0,completeColumns=0;
 for(const column of columns){
  for(const state of states)counts[state]+=column.counts[state];
  types[column.type]=(types[column.type]??0)+1;
  missingColumns+=Number(column.counts.missing>0);
  invalidColumns+=Number(column.counts.invalid>0||column.counts.unresolved>0);
  constantColumns+=Number(column.constant);
  completeColumns+=Number(rows>0&&column.counts.valid===rows);
 }
 const cells=rows*columns.length;
 return {rows,columnCount:columns.length,cells,counts,completeColumns,missingColumns,invalidColumns,constantColumns,types,
  validFraction:proportion(counts.valid,cells),presentFraction:proportion(cells-counts.missing,cells)};
}

export function createStatisticalProfiling(registry){
 const cache=new Map();
 let cacheUnits=0;
 function erase(key){cacheUnits-=cache.get(key).units;cache.delete(key);}
 return Object.freeze({
  async align(args,{signal,onProgress,dateX=false}={}){
   abort(signal);
   const context=normalize({...args,kind:'pair'},registry);
   const {dataset,start,end}=context;
   const work=task(end-start,signal,onProgress);
   await work.check(true);
   const pair=await jointProfile(context,datasetReader(dataset),work,true,dateX);
   work.finish();
   return {algorithmVersion:PROFILE_VERSION,validationVersion:VALIDATION_VERSION,selection:{start,end},pair};
  },
  invalidate(id){
   for(const [key,item] of cache)if(id===undefined||item.result.datasetId===id)erase(key);
  },
  async run(args,{signal,onProgress,histogramOnly=false}={}){
   abort(signal);
   const context=normalize(args,registry);
   const {dataset,kind,indices,start,end,options}=context;
   const key=JSON.stringify([PROFILE_VERSION,VALIDATION_VERSION,dataset.id,dataset.version,dataset.schemaVersion,kind,indices,start,end,options,histogramOnly]);
   const cached=cache.get(key);
   if(cached){cache.delete(key);cache.set(key,cached);return {...cached.result,cached:true};}
   const started=performance.now(),reader=datasetReader(dataset);
   const work=task((end-start)*indices.length,signal,onProgress);
   await work.check(true);
   const result={datasetId:dataset.id,version:dataset.version,schemaVersion:dataset.schemaVersion,validationVersion:VALIDATION_VERSION,
    algorithmVersion:PROFILE_VERSION,mode:'exact',kind,selection:{start,end},columns:[],
    method:{quantiles:'Hyndman–Fan type 7',eligibility:'Phase 1.5 validation and stored numeric measurements',
     duplicates:'exact scalar and tuple identity within a bounded workspace',statistics:'sample and population',
     pairing:'aligned complete pairs, average ranks for ties',detail:options.detail}};
   if(kind===DESCRIPTIVE_STATISTICS){
    const describe=index=>({index,...columnAt(dataset,reader,index)});
    result.descriptive=await describeColumns(context,reader,indices.map(describe),options.groupIndices.map(describe),work);
   }
   else if(kind==='pair'||kind==='duplicates')result[kind]=await jointProfile(context,reader,work);
   else{
    const columns=[];
    for(const index of indices)columns.push(await summarizeColumn(context,reader,index,work,kind==='overview',histogramOnly));
    if(kind==='overview')result.overview=overviewOf(columns,reader.shownCount(start,end));
    else result.columns=columns;
   }
   work.finish();
   result.durationMs=performance.now()-started;
   const units=JSON.stringify(result).length;
   const limit=kind===DESCRIPTIVE_STATISTICS?MAX_DESCRIPTIVE_RESULT_UNITS:MAX_RESULT_UNITS;
   if(units>limit)fail('OUTPUT_LIMIT','This profile contains too much output. Choose fewer variables or grouping levels.');
   if(units>MAX_CACHE_UNITS)return {...result,cached:false};
   while(cache.size>=MAX_ENTRIES||cacheUnits+units>MAX_CACHE_UNITS)erase(cache.keys().next().value);
   cache.set(key,{result,units});cacheUnits+=units;
   return {...result,cached:false};
  }
 });
}
