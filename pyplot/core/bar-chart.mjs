import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {isHistogramCategory,histogramCategoryKey} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {numericProfile,percentile} from './profile-numeric.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {critical95} from './scatter-fit-intervals.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const BAR_CHART='bar-chart';
export const BAR_MAX_SERIES=12;
export const BAR_MAX_CATEGORIES=2000;
export const BAR_ROW_PAGE=50;
export const BAR_AGGREGATIONS=Object.freeze([
 ['rows','Count rows'],['valid','Count valid values'],['sum','Sum'],['mean','Mean'],
 ['median','Median'],['min','Minimum'],['max','Maximum'],['sampleStdDev','Sample standard deviation'],['percentile','Percentile'],
]);
export const BAR_SORTS=Object.freeze([
 ['source','Worksheet order'],['label','Category name'],['descending','Highest value first'],['ascending','Lowest value first'],
]);
export const additiveBar=aggregation=>['rows','valid','sum'].includes(aggregation);
export const barCount=aggregation=>aggregation==='rows'||aggregation==='valid';
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};
const limit=message=>{throw new DataError('STATISTICAL_RESOURCE_LIMIT',message);};
const validId=id=>typeof id==='string'&&id.length<=4096&&Boolean(id.trim());
const finite=value=>Number.isFinite(value)?value:null;

export function normalizeBarOptions(input,columnId){
 checkFields(input,['layout','columnIds','category','thenBy','series','aggregation','percentile','uncertainty','sort','filter','top','other','rankColumn',
  'excludedCategories','categoryOrder','categoryCatalog','drilldown'],'INVALID_STATISTICAL_REQUEST');
 const {layout='category',columnIds=[],category=null,thenBy=null,series=null,aggregation='sum',
  percentile:p=50,uncertainty='none',sort='source',filter='',top=null,other=false,rankColumn=null,
  excludedCategories=[],categoryOrder=[],categoryCatalog=false,drilldown=null}=input;
 const wide=layout==='columns';
 if(!['category','columns'].includes(layout)||!BAR_AGGREGATIONS.some(([key])=>key===aggregation)||
    !Array.isArray(columnIds)||columnIds.length>(wide?BAR_MAX_SERIES:1)||
    (aggregation==='rows'?(wide||columnIds.length!==0):!columnIds.length)||
    (!wide&&!category)||(wide&&series)||(thenBy&&!category)||[category,thenBy,series].some(id=>id!==null&&!validId(id)))
  invalid('Choose compatible category, series and numeric value columns.');
 const roles=[...columnIds,...[category,thenBy,series].filter(Boolean)];
 if(!roles.every(validId)||new Set(roles).size!==roles.length||(columnIds[0]??category)!==columnId)
  invalid('Each role needs a distinct worksheet column.');
 if(rankColumn!==null&&(!wide||!columnIds.includes(rankColumn)))invalid('Rank by one of the selected value columns.');
 for(const keys of [excludedCategories,categoryOrder]){
  if(!Array.isArray(keys)||keys.length>BAR_MAX_CATEGORIES||new Set(keys).size!==keys.length||
     !keys.every(key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key)))invalid('Choose valid Bar Chart categories.');
 }
 if(typeof categoryCatalog!=='boolean'||categoryCatalog&&drilldown!==null)invalid('Choose one Bar Chart preview.');
 if(drilldown!==null){
  checkFields(drilldown,['category','series','offset'],'INVALID_STATISTICAL_REQUEST');
  if(typeof drilldown.category!=='string'||!/^[a-f0-9]{64}(-remainder)?$/.test(drilldown.category)||
     typeof drilldown.series!=='string'||!/^[a-f0-9]{64}$/.test(drilldown.series)||
     !Number.isSafeInteger(drilldown.offset)||drilldown.offset<0)invalid('Choose a valid bar and row page.');
 }
 if(!Number.isFinite(p)||p<0||p>100||!['none','ci','sd'].includes(uncertainty)||
    uncertainty!=='none'&&aggregation!=='mean'||!BAR_SORTS.some(([key])=>key===sort)||
    typeof filter!=='string'||filter.length>160||top!==null&&(!Number.isInteger(top)||top<1||top>100)||
    typeof other!=='boolean'||other&&top===null)
  invalid('Choose valid aggregation, uncertainty, filter and category limits.');
 return {layout,columnIds:[...columnIds],category,thenBy,series,aggregation,percentile:p,uncertainty,sort,filter:filter.trim(),top,other,
  ...(rankColumn?{rankColumn}:{}),...(excludedCategories.length?{excludedCategories:[...excludedCategories]}:{}),
  ...(categoryOrder.length?{categoryOrder:[...categoryOrder]}:{}),...(categoryCatalog?{categoryCatalog}:{}),
  ...(drilldown?{drilldown:{...drilldown}}:{})};
}

export function barChartColumns(dataset,request){
 const {options,source,selection}=request,reader=datasetReader(dataset);
 const columns=new Map(dataset.columns.map((column,index)=>[column.id,{column,index}]));
 const get=(id,test)=>{
  if(id===null)return null;
  const item=columns.get(id);
  if(!item||!test(item.column))invalid('The saved Bar Chart columns are unavailable on this worksheet revision.');
  return {...item,validate:createObservationValidator(item.column,item.column.validationPolicy??dataset.validationPolicy,reader.storedType(item.index))};
 };
 if(dataset.schemaVersion!==source.datasetSchemaVersion||selection?.end>dataset.rowCount)
  invalid('Choose a valid source revision for the Bar Chart.');
 const values=options.columnIds.map(id=>get(id,isScatterMeasurement));
 const units=new Set(values.map(item=>item.column.unit??null)),mixedUnits=!barCount(options.aggregation)&&units.size>1;
 if(options.layout==='columns'&&!options.categoryCatalog&&!options.rankColumn&&mixedUnits&&
    (options.top!==null||['ascending','descending'].includes(options.sort)))
  invalid('These value columns have different units. Choose one value column to rank categories.');
 return {reader,values,units,mixedUnits,categories:[options.category,options.thenBy,options.series].map(id=>get(id,isHistogramCategory))};
}

export async function computeBarChart(dataset,request,{signal,onProgress}={},{nonnegative=false}={}){
 const options=request.options,{reader,values,categories,units,mixedUnits}=barChartColumns(dataset,request);
 const [primary,nested,series]=categories,wide=options.layout==='columns',rowCount=options.aggregation==='rows';
 const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
 const buckets=new Map(),seriesKeys=new Map(),outerKeys=new Map();
 const hidden=new Set(options.excludedCategories),order=new Map(options.categoryOrder?.map((key,index)=>[key,index]));
 const catalog=options.categoryCatalog,drill=options.drilldown;
 const inputs=rowCount?[null]:values,query=options.filter.toLowerCase();
 const excluded={missing:0,invalid:0,unresolved:0,censored:0,missingGroup:0,filtered:0};
 let last=-Infinity,position=start,cells=0,included=0;
 async function checkpoint(){
  if(signal?.aborted)throw new DataError('ABORTED','Bar Chart cancelled.');
  if(performance.now()-last>=8){
   onProgress?.(position-start,end-start);await yieldToEventLoop();last=performance.now();
   if(signal?.aborted)throw new DataError('ABORTED','Bar Chart cancelled.');
  }
 }
 function level(item){
  if(!item)return '';
  const raw=reader.value(position,item.index),value=item.validate(raw);
  return value.state==='valid'&&raw!==''?(value.interpreted??raw):null;
 }
 function identity(cache,raw,label){
  if(!cache.has(raw))cache.set(raw,{key:histogramCategoryKey('bar-chart',raw),label:String(label)});
  return cache.get(raw);
 }
 for(position=start;position<end;position++){
  if((position-start)%1024===0)await checkpoint();
  const a=level(primary),b=level(nested),s=level(series);
  if(a==null||b==null||s==null){excluded.missingGroup+=inputs.length;continue;}
  for(const input of inputs){
   const parent=nested?a:'',child=nested?b:primary?a:input?.column.name??'All rows';
   if(query&&![parent,child,s].some(value=>String(value).toLowerCase().includes(query))){excluded.filtered++;continue;}
   const identityInput=JSON.stringify([parent,primary?child:input?.column.id??child]);
   let bucket=buckets.get(identityInput);
   if(!bucket){
    if(buckets.size>=BAR_MAX_CATEGORIES)limit('The Bar Chart has too many categories. Filter the categories or worksheet first.');
    const key=histogramCategoryKey('bar-category',identityInput);
    bucket={key,label:String(child),parent:identity(outerKeys,parent,parent),series:new Map()};
    buckets.set(identityInput,bucket);
   }
   if(catalog||hidden.has(bucket.key)){excluded.filtered++;continue;}
   const seriesId=wide?input.column.id:series?s:parent;
   const seriesLabel=wide?input.column.name:series?s:parent||'Values';
   const group=identity(seriesKeys,seriesId,seriesLabel);
   if(wide&&mixedUnits)group.unit=input.column.unit??null;
   if(!bucket.series.has(group.key)){
    if(++cells>6000)limit('Filter the worksheet to fewer category and series combinations.');
    const traceRows=drill?.series===group.key&&(drill.category===bucket.key||drill.category===bucket.parent.key+'-remainder');
    bucket.series.set(group.key,{columnId:input?.column.id,values:[],rows:0,sourceRows:traceRows?[]:null});
   }
   const entry=bucket.series.get(group.key);entry.rows++;
   if(!nonnegative||rowCount)entry.sourceRows?.push(position);
   if(rowCount){included++;continue;}
   const observation=input.validate(reader.value(position,input.index));
   if(observation.state==='valid'&&Number.isFinite(observation.interpreted)){
    if(nonnegative&&observation.interpreted<0)invalid('Pareto weights must be nonnegative. Filter negative values or choose Count rows.');
    if(nonnegative)entry.sourceRows?.push(position);
    entry.values.push(observation.interpreted);included++;
   }else excluded[observation.state==='valid'?'invalid':observation.state]++;
  }
 }
 await checkpoint();
 if(catalog)return {schemaVersion:1,request,result:{categoryCatalog:[...buckets.values()].map(({key,label,parent})=>({key,label,parent}))}};
 const aggregation=options.aggregation;
 async function summarize(entries,showUncertainty=false){
  let rows=0,n=0;
  for(const entry of entries){rows+=entry.rows;n+=entry.values.length;}
  if(aggregation==='rows'||aggregation==='valid')return {value:aggregation==='rows'?rows:n,n:rowCount?rows:n,rows};
  if(!n)return {value:null,n,rows};
  const sample=new Float64Array(n);
  let offset=0;
  for(const entry of entries){sample.set(entry.values,offset);offset+=entry.values.length;}
  let value,error=null;
  if(aggregation==='median'||aggregation==='percentile'){
   sample.sort();await checkpoint();
   value=finite(percentile(sample,aggregation==='median'?.5:options.percentile/100));
  }else{
   const {metrics}=await numericProfile(sample,{detail:'summary'},checkpoint);
   value=metrics[aggregation].value;
   if(showUncertainty&&options.uncertainty!=='none'&&n>1){
    const sd=metrics.sampleStdDev.value;
    if(Number.isFinite(sd))error=finite(options.uncertainty==='sd'?sd:sd*(critical95(n-1)/Math.sqrt(n)));
   }
  }
  return {value,n,rows,error};
 }
 const parents=new Map(),display=[];
 for(const bucket of buckets.values()){
  if(!bucket.series.size)continue;
  const key=bucket.parent.key;
  if(!parents.has(key))parents.set(key,[]);
  parents.get(key).push(bucket);
  if(options.top!==null||['ascending','descending'].includes(options.sort))
   bucket.rank=(await summarize([...bucket.series.values()].filter(entry=>!options.rankColumn||entry.columnId===options.rankColumn))).value;
 }
 const ordered=(a,b)=>(order.get(a.key)??Infinity)-(order.get(b.key)??Infinity)||0;
 const grouped=[...parents.values()];
 const firstOrdered=group=>group.reduce((first,item)=>Math.min(first,order.get(item.key)??Infinity),Infinity);
 if(order.size)grouped.sort((a,b)=>firstOrdered(a)-firstOrdered(b)||0);
 for(const group of grouped){
  const rank=(a,b,descending)=>a.rank===null?Number(b.rank!==null):b.rank===null?-1:descending?b.rank-a.rank:a.rank-b.rank;
  const ranked=options.top===null?null:new Set([...group].sort((a,b)=>rank(a,b,true)).slice(0,options.top));
  const kept=ranked?group.filter(bucket=>ranked.has(bucket)):[...group];
  if(options.sort==='label')kept.sort((a,b)=>a.label.localeCompare(b.label));
  else if(options.sort==='ascending'||options.sort==='descending')kept.sort((a,b)=>rank(a,b,options.sort==='descending'));
  if(order.size)kept.sort(ordered);
  display.push(...kept);
  if(options.other&&kept.length<group.length){
   const included=new Set(kept),parent=group[0].parent,remainder=new Map();
   for(const bucket of group){
    if(included.has(bucket))continue;
    for(const [key,entry] of bucket.series){
     if(!remainder.has(key))remainder.set(key,[]);
     remainder.get(key).push(entry);
    }
   }
   display.push({key:parent.key+'-remainder',label:'Other (remaining categories)',parent,series:remainder});
  }
 }
 if(display.length>120)limit('Show up to 120 categories. Use Top N or filter the chart.');
 const visibleKeys=new Set(display.flatMap(bucket=>[...bucket.series.keys()]));
 if(visibleKeys.size>BAR_MAX_SERIES)limit('Choose at most 12 displayed series. Filter the worksheet or choose a different series column.');
 if(drill){
  const bucket=display.find(item=>item.key===drill.category);
  const sample=bucket?.series.get(drill.series),group=[...seriesKeys.values()].find(item=>item.key===drill.series);
  if(!sample||!group)invalid('That bar is unavailable in the current result.');
  const entries=Array.isArray(sample)?sample:[sample];
  const positions=entries.flatMap(entry=>entry.sourceRows??[]).sort((a,b)=>a-b);
  const input=values.find(item=>item.column.id===entries[0].columnId);
  const rows=positions.slice(drill.offset,drill.offset+BAR_ROW_PAGE).map(position=>{
   if(!input)return {row:position+1};
   const value=input.validate(reader.value(position,input.index));
   return {row:position+1,value:value.state==='valid'?value.interpreted:null,state:value.state};
  });
  return {schemaVersion:1,request,result:{drilldown:{label:[bucket.parent.label,bucket.label,group.label].filter(Boolean).join(' / '),
   column:input?.column.name??null,rows,total:positions.length,offset:drill.offset}}};
 }
 const result=[];
 for(const bucket of display){
  const entries=[];
  for(const [key,sample] of bucket.series){
   const stats=await summarize(Array.isArray(sample)?sample:[sample],true);
   entries.push({key,...stats});
  }
  result.push({key:bucket.key,label:bucket.label,parent:bucket.parent,entries});
 }
 const label=BAR_AGGREGATIONS.find(([id])=>id===aggregation)[1];
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit:!barCount(aggregation)&&units.size===1?[...units][0]:null},
  observations:{total:(end-start)*inputs.length,included,excluded},warnings:included?[]:['NO_ELIGIBLE_OBSERVATIONS'],
  result:{categories:result,series:[...seriesKeys.values()].filter(group=>visibleKeys.has(group.key)),mixedUnits,nested:Boolean(nested),measure:aggregation==='percentile'?label+' '+options.percentile:label,
   categoryLabel:(nested??primary)?.column.name??'Worksheet column',groupLabel:nested?primary.column.name:null}};
}
