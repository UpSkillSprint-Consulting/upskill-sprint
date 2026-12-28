import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {fTail} from './anova-distributions.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {normalizeTaguchiPairs,TAGUCHI_HEADERS,TAGUCHI_RUN_CAP,TAGUCHI_VERSION,taguchiSchedule,taguchiTerms} from './doe-taguchi-design.mjs';

export const TAGUCHI_STATIC=[['smaller','Smaller is better'],['larger','Larger is better'],
 ['nominal-variance','Nominal: variance only'],['nominal-mean','Nominal: mean and variance'],['nominal-adjusted','Nominal: adjusted mean and variance']];
export const TAGUCHI_METRICS=[['sn','Signal-to-noise ratio (dB)'],['mean','Mean'],['slope','Slope'],
 ['sd','Standard deviation'],['logSd','Natural log of standard deviation']];
export const TAGUCHI_REFERENCE=[['free','Fit the intercept'],['fixed','Through a fixed reference point'],['average','Through average response at reference signal']];
const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const real=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const id=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
const sum=items=>items.reduce((total,value)=>total+value,0);
const avg=items=>sum(items)/items.length;
const dot=(a,b)=>sum(a.map((value,i)=>value*b[i]));
const isChoice=(list,value)=>list.some(([key])=>key===value);
const finite=value=>Number.isFinite(value)?value:null;
const same=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);

export function normalizeTaguchiOptions(input,columnId){
 checkFields(input,['columnIds','factors','responses','controlId','noiseId','replicateId','signalId','mode','sn','reference','signalReference',
  'responseReference','adjusted','pairs','metric','confidence','scenario','confirm','view','interaction'], 'INVALID_STATISTICAL_REQUEST');
 const mode=input.mode??'static',responses=input.responses,factors=input.factors;
 if(!['static','dynamic'].includes(mode)||!Array.isArray(responses)||responses.length<1||responses.length>16||responses[0]!==columnId||
    !Array.isArray(factors)||factors.length<1||factors.length>8)invalid('Choose 1 to 8 control factors and 1 to 16 numeric response columns.');
 const controlId=input.controlId??null,noiseId=input.noiseId??null,replicateId=input.replicateId??null,signalId=input.signalId??null;
 if((mode==='dynamic')!==Boolean(signalId)||(replicateId&&!controlId))invalid('Dynamic analysis requires a signal column. A replicate column requires a control run ID.');
 const used=[...responses,...factors,...[controlId,noiseId,replicateId,signalId].filter(value=>value!==null)];
 if(used.some(value=>!id(value))||new Set(used).size!==used.length||!Array.isArray(input.columnIds)||!same(used,input.columnIds))
  invalid('Choose a distinct worksheet column for every role.');
 const sn=input.sn??'smaller',metric=input.metric??'sn',reference=input.reference??'free',confidence=input.confidence??95;
 if(!isChoice(TAGUCHI_STATIC,sn)||!isChoice(TAGUCHI_REFERENCE,reference)||!isChoice(TAGUCHI_METRICS,metric)||
    (mode==='dynamic'?metric==='mean':metric==='slope')||(mode==='static'&&reference!=='free')||
    !(confidence>50&&confidence<100)||typeof confidence!=='number')invalid('Check the statistic, confidence level, and reference options for this design.');
 const signalReference=input.signalReference??null,responseReference=input.responseReference??null;
 if((reference!=='free'&&!real(signalReference))||(reference==='fixed'&&!real(responseReference))||
    (reference==='free'&&signalReference!==null)||(reference!=='fixed'&&responseReference!==null))
  invalid('Enter the numeric reference signal and, for a fixed point, its response.');
 if(input.adjusted!==undefined&&typeof input.adjusted!=='boolean')invalid('Choose whether to use adjusted dynamic S/N.');
 const pairs=normalizeTaguchiPairs(input.pairs??[],factors.length);
 const view=input.view??'effects',interaction=input.interaction??0;
 if(!['effects','interactions','residuals','signal'].includes(view)||!Number.isInteger(interaction)||interaction<0||
    (view==='interactions'&&interaction>=pairs.length)||(view==='signal'&&mode!=='dynamic'))invalid('Choose a plot available for this design.');
 const scenario=input.scenario??null,confirm=input.confirm??[];
 if(scenario!==null&&(!Array.isArray(scenario)||scenario.length!==factors.length||scenario.some(value=>!real(value)&&
    (typeof value!=='string'||!value.trim()||value.length>80))))invalid('Enter one prediction level per factor.');
 if(!Array.isArray(confirm)||confirm.length>256||confirm.some(row=>!Array.isArray(row)||row.length!==(mode==='dynamic'?2:1)||row.some(value=>!real(value))))
  invalid('Enter up to 256 independent numeric confirmation observations.');
 return {columnIds:used,responses:[...responses],factors:[...factors],controlId,noiseId,replicateId,signalId,mode,sn,reference,
  signalReference,responseReference,adjusted:mode==='dynamic'&&Boolean(input.adjusted),pairs,metric,confidence,
  scenario:scenario?[...scenario]:null,confirm:confirm.map(row=>[...row]),view,interaction};
}

export function taguchiColumns(dataset,request){
 const {options,source}=request,indices=new Map(options.columnIds.map(id=>[id,dataset.columns.findIndex(column=>column.id===id)]));
 if(dataset.schemaVersion!==source.datasetSchemaVersion||[...indices.values()].some(index=>index<0))invalid('The source schema or selected columns have changed.');
 if([...options.responses,...[options.signalId].filter(Boolean)].some(id=>!['number','integer'].includes(dataset.columns[indices.get(id)].type)))
  invalid('Response and signal columns must be numeric.');
 if(options.factors.some(id=>!['number','integer','text','category','boolean'].includes(dataset.columns[indices.get(id)].type)))
  invalid('Control factors must contain discrete numeric, text, or Boolean levels.');
 return indices;
}

export function taguchiMetrics(points,options){
 const y=points.map(point=>point.y),n=y.length,mean=avg(y),s2=n>1?sum(y.map(value=>(value-mean)**2))/(n-1):null;
 let sd=s2===null?null:Math.sqrt(s2),sn=null,slope=null,intercept=null,mse=null,reason='';
 if(options.mode==='dynamic'){
  const signal=points.map(point=>point.signal),free=options.reference==='free',fixed=options.reference==='fixed';
  const ref=free?avg(signal):options.signalReference;
  const atReference=points.filter(point=>point.signal===ref);
  const yRef=free?mean:fixed?options.responseReference:avg(atReference.map(point=>point.y));
  const centered=signal.map(value=>value-ref),r=dot(centered,centered),df=n-(fixed?1:2);
  sd=null;
  if(new Set(signal).size<2||!(r>0))reason='At least two distinct signal levels are required.';
  else if(!Number.isFinite(yRef))reason='The reference signal has no observed response.';
  else{
   slope=finite(dot(centered,y.map(value=>value-yRef))/r);
   intercept=finite(yRef-slope*ref);
   if(df<1)reason='No residual degrees of freedom.';
   else{
    const residuals=y.map((value,i)=>(value-yRef)-slope*centered[i]);
    mse=sum(residuals.map(value=>value**2))/df;
    if(mse<=1e-28*Math.max(...y.map(value=>value**2),Number.MIN_VALUE))mse=0;
    sd=Math.sqrt(mse);
    const ratio=slope**2/mse-(options.adjusted?1/r:0);
    sn=finite(10*Math.log10(ratio));
    if(mse===0)reason='The signal fit has zero residual variance.';
    else if(sn===null)reason=options.adjusted?'Adjusted signal-to-noise is undefined for this fit.':'Signal-to-noise is undefined for this fit.';
   }
  }
 }else{
  if(options.sn==='smaller')sn=finite(-10*Math.log10(avg(y.map(value=>value**2))));
  else if(options.sn==='larger'){
   if(y.every(value=>value>0))sn=finite(-10*Math.log10(avg(y.map(value=>1/value**2))));
   else reason='Larger-is-better requires strictly positive responses.';
  }else if(options.sn==='nominal-variance')sn=finite(-10*Math.log10(s2));
  else if(y.every(value=>value>=0))sn=finite(10*Math.log10(mean**2/s2-(options.sn==='nominal-adjusted'?1/n:0)));
  else reason='Mean-based nominal S/N requires nonnegative responses.';
  if(sn===null&&!reason)reason=s2===null&&options.sn.startsWith('nominal')?'Nominal S/N requires repeated measurements.':'Signal-to-noise is undefined for this group.';
 }
 return {n,signalLevels:options.mode==='dynamic'?new Set(points.map(point=>point.signal)).size:null,
  sn,mean:options.mode==='static'?mean:null,slope,intercept,sd,logSd:sd>0?finite(Math.log(sd)):null,mse,reason};
}

function rankTable(groups,levels,names,metric){
 const columns=levels.map((values,i)=>{
  const entries=values.map((level,j)=>{
   const rows=groups.filter(group=>group.indices[i]===j&&group[metric]!==null);
   return {level,n:rows.length,value:rows.length?avg(rows.map(group=>group[metric])):null};
  });
  const observed=entries.map(row=>row.value).filter(value=>value!==null);
  return {factor:names[i],entries,delta:observed.length===entries.length?Math.max(...observed)-Math.min(...observed):null};
 });
 const ordered=columns.map(row=>row.delta).filter(value=>value!==null).sort((a,b)=>b-a);
 return columns.map(row=>({...row,rank:row.delta===null?null:ordered.findIndex(value=>Math.abs(value-row.delta)<=1e-12*Math.max(1,Math.abs(value)))+1}));
}

function fitMetric(groups,levels,names,options,metric){
 const applicable=groups.filter(group=>group[metric]!==null);
 const counts=levels.map(list=>list.length),terms=['Intercept',...names,...options.pairs.map(([a,b])=>names[a]+' × '+names[b])];
 const width=taguchiTerms(counts.map(()=>0),counts,options.pairs).map(part=>part.length);
 const basis=indices=>taguchiTerms(indices,counts,options.pairs).flat();
 if(applicable.length<sum(width))return {metric,reason:'Too few usable control runs for these terms.'};
 const rows=applicable.map(group=>basis(group.indices)),center=avg(applicable.map(group=>group[metric]));
 const y=applicable.map(group=>group[metric]-center),full=leastSquares(rows,y);
 if(!full)return {metric,reason:'Some model terms are aliased or lack usable observations.'};
 const residuals=rows.map((row,i)=>y[i]-dot(row,full.beta)),df=y.length-full.beta.length,error=dot(residuals,residuals);
 const ms=df>0?error/df:null,estimable=ms>1e-24*Math.max(dot(y,y),Number.MIN_VALUE);
 const anova=terms.slice(1).map((name,i)=>{
  const term=i+1,start=sum(width.slice(0,term)),dof=width[term];
  const reduced=leastSquares(rows.map(row=>row.filter((_,index)=>index<start||index>=start+dof)),y);
  const ss=Math.max(0,dot(full.projected,full.projected)-dot(reduced.projected,reduced.projected));
  const f=estimable?ss/dof/ms:null;
  return {name,df:dof,ss,ms:ss/dof,f,p:f===null?null:fTail(f,dof,df)};
 });
 const labels=levels.map((list,i)=>list.slice(0,-1).map(level=>names[i]+' = '+level));
 const keys=['Intercept',...labels.flat(),...options.pairs.flatMap(([a,b])=>labels[a].flatMap(x=>labels[b].map(y=>x+' × '+y)))];
 const critical=estimable?studentCritical(df,options.confidence/100):null;
 const coefficients=keys.map((name,i)=>{
  const estimate=full.beta[i]+(i===0?center:0);
  const se=estimable?Math.sqrt(ms*full.leverage(keys.map((_,j)=>Number(i===j)))):null;
  return {name,estimate,se,p:se>0?studentTail(estimate/se,df):null,
   ci:se===null?[null,null]:[estimate-critical*se,estimate+critical*se]};
 });
 const predict=indices=>{
  const row=basis(indices),value=center+dot(row,full.beta),se=estimable?Math.sqrt(ms*full.leverage(row)):null;
  const half=se===null?null:critical*se;
  return {value,ci:half===null?[null,null]:[value-half,value+half]};
 };
 return {metric,df,error,ms,anova,coefficients,predict,rows:applicable.map((group,i)=>
  ({id:group.id,rows:group.rows,fit:center+dot(rows[i],full.beta),residual:residuals[i]}))};
}

function generatedTaguchi(dataset,original,options){
 const design=dataset.source.doe;
 if(!design)return null;
 if(design.version!==TAGUCHI_VERSION||!original)invalid('Choose a Taguchi design or an ordinary worksheet.');
 const {runs}=taguchiSchedule(design),n=TAGUCHI_HEADERS.length,f=design.factors.length;
 const ids=original.columns.map(column=>column.id);
 const noiseStart=n+f,signalIndex=noiseStart+design.noise.length,responseIndex=signalIndex+Number(Boolean(design.signal));
 if(dataset.rowCount!==runs.length||!same(options.factors,ids.slice(n,noiseStart))||options.controlId!==ids[3]||
    options.replicateId!==ids[5]||options.noiseId!==ids[4]||options.signalId!==(design.signal?ids[signalIndex]:null)||
    options.responses.length!==1||options.responses[0]!==ids[responseIndex]||JSON.stringify(options.pairs)!==JSON.stringify(design.pairs))
  invalid('Use the generated design roles and interaction assignments.');
 const before=datasetReader(original),indices=ids.slice(0,responseIndex).map(id=>dataset.columns.findIndex(column=>column.id===id));
 if(indices.some(index=>index<0))invalid('A generated design column is missing.');
 const expected=new Map(runs.map((run,i)=>[before.rowId(i),[run.id,run.order,run.standard,run.control,run.noise,run.replicate,
  ...run.factors,...run.noiseLevels,...(design.signal?[run.signal]:[])]]));
 return {indices,expected,levels:design.factors.map(item=>item.levels),design};
}

export async function computeTaguchi(dataset,request,{original,signal,onProgress}={}){
 const options=request.options;
 if(request.selection||dataset.rowCount>TAGUCHI_RUN_CAP)invalid('Analyze a complete Taguchi worksheet of up to '+TAGUCHI_RUN_CAP+' rows.');
 const indices=taguchiColumns(dataset,request),reader=datasetReader(dataset),generated=generatedTaguchi(dataset,original,options);
 const name=id=>dataset.columns[indices.get(id)].name,names=options.factors.map(name);
 const validate=options.responses.map(id=>{
  const i=indices.get(id),column=dataset.columns[i];
  return createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(i));
 });
 const groups=new Map(),levels=generated?.levels??names.map(()=>[]);
 const excluded={roles:0,missing:0,invalid:0};
 for(let i=0;i<dataset.rowCount;i++){
  if(i%128===0){await yieldToEventLoop();if(signal?.aborted)invalid('Taguchi analysis cancelled.','ABORTED');onProgress?.(i,dataset.rowCount);}
  const get=id=>reader.value(i,indices.get(id));
  if(generated){
   const planned=generated.expected.get(reader.rowId(i));
   if(!planned||!same(planned,generated.indices.map(index=>reader.value(i,index))))invalid('A generated run ID or planned factor setting has changed.');
  }
  const factors=options.factors.map(get),control=options.controlId?get(options.controlId):null;
  const replicate=options.replicateId?get(options.replicateId):null,noise=options.noiseId?get(options.noiseId):null;
  const x=options.signalId?get(options.signalId):null;
  if(factors.some(value=>value===null||value===undefined||value==='')||(options.controlId&&control==null)||
     (options.replicateId&&replicate==null)||(options.noiseId&&noise==null)||(options.signalId&&!real(x))){
   excluded.roles++;continue;
  }
  if(!generated)factors.forEach((value,j)=>{if(!levels[j].includes(value))levels[j].push(value);});
  if(levels.some(list=>list.length>16))invalid('Taguchi control factors must have at most 16 levels.');
  const key=JSON.stringify(options.controlId?[control,replicate]:factors);
  const group=groups.get(key)??{id:groups.size+1,control,replicate,factors,points:[],rows:[],noise:new Set()};
  if(!same(group.factors,factors))invalid('One control run ID and replicate contains different control settings.');
  let contributed=false;
  options.responses.forEach((id,j)=>{
   const raw=get(id);
   if(raw===null||raw===undefined||raw==='')excluded.missing++;
   else{
    if(validate[j](raw).state!=='valid'||!real(raw)){excluded.invalid++;return;}
    group.points.push({signal:x,y:raw});group.noise.add(JSON.stringify([noise,j]));contributed=true;
   }
  });
  if(contributed)group.rows.push(i+1);
  groups.set(key,group);
 }
 if(levels.some(list=>list.length<2))invalid('Each control factor needs at least two observed levels.','STATISTICAL_INSUFFICIENT_DATA');
 if(!generated)levels.forEach(list=>list.sort((a,b)=>typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b))));
 const summaries=[...groups.values()].filter(group=>group.points.length).map(group=>{
  const {points,noise,...detail}=group;
  return {...detail,indices:group.factors.map((value,i)=>levels[i].indexOf(value)),noiseConditions:noise.size,...taguchiMetrics(points,options),
   ...(options.view==='signal'?{points}: {})};
 });
 if(!summaries.length)invalid('No eligible response measurements.','STATISTICAL_INSUFFICIENT_DATA');
 const metrics=TAGUCHI_METRICS.filter(([key])=>options.mode==='static'?key!=='slope':key!=='mean').map(([key])=>key);
 const tables=Object.fromEntries(metrics.map(metric=>[metric,rankTable(summaries,levels,names,metric)]));
 const termCount=taguchiTerms(levels.map(()=>0),levels.map(list=>list.length),options.pairs).flat().length;
 if(termCount>96)invalid('The model exceeds 96 coefficients. Use fewer levels or interactions.');
 const models=metrics.map(metric=>fitMetric(summaries,levels,names,options,metric));
 const preferred=tables[options.metric].map(row=>{
  const values=row.entries.filter(entry=>entry.value!==null);
  const lower=options.metric==='sd'||options.metric==='logSd';
  return values.reduce((best,entry)=>!best||(lower?entry.value<best.value:entry.value>best.value)?entry:best,null)?.level??row.entries[0].level;
 });
 const settings=options.scenario??preferred,scenario=settings.map((value,i)=>levels[i].findIndex(level=>level===value||String(level)===String(value)));
 if(scenario.some(index=>index<0))invalid('A prediction setting is outside the observed factor levels.');
 const predictions=models.filter(model=>model.predict).map(model=>({metric:model.metric,...model.predict(scenario)}));
 const fittedSettings=scenario.map((index,i)=>levels[i][index]);
 const signals=generated?.design.signal?.levels??(options.signalId?[...new Set([...groups.values()].flatMap(group=>group.points.map(point=>point.signal)))].sort((a,b)=>a-b):[]);
 const confirmSignals=options.mode==='dynamic'?new Set(options.confirm.map(row=>row[0])):null;
 if(confirmSignals&&[...confirmSignals].some(signal=>!signals.includes(signal)))invalid('Use the '+(generated?'planned':'observed')+' signal levels for confirmation.');
 const confirmation=options.confirm.length?taguchiMetrics(options.confirm.map(row=>({signal:options.mode==='dynamic'?row[0]:null,y:row.at(-1)})),options):null;
 const comparable=!confirmation||!confirmSignals||confirmSignals.size===signals.length;
 const noisePlan=generated?.design.noise??[];
 return {request,result:{response:options.responses.map(name).join(', '),array:generated?.design.array??null,mode:options.mode,names,levels,
  runs:summaries,tables,models:models.map(({predict,...model})=>model),settings:fittedSettings,predictions,confirmation,comparable,excluded,signals,
  noiseNames:noisePlan.map(item=>item.name),noiseArray:generated?.design.outer??null,noiseColumns:noisePlan.map(item=>item.column),
  noiseLevels:noisePlan.map(item=>item.levels)}};
}
