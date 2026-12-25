import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {modelQuantile} from './distribution-fit.mjs';
import {DAY_MS,isTemporalValue,parseIsoDate,parseIsoDatetime} from './temporal.mjs';

export const IMR='i-mr';
export const IMR_NAME='I-MR Chart';
export const IMR_RULES=[
 'Outside control limits','Points on one side of the center line','Increasing or decreasing trend',
 'Alternating increases and decreases','Beyond 2 sigma on the same side','Beyond 1 sigma on the same side',
 'Inside the 1 sigma zone','Outside the 1 sigma zone',
];
export const IMR_RULE_DEFAULTS=[3,9,6,14,2,4,15,8];
export const IMR_EXTENDED_DEFAULTS={alphaWithin:.0026997960632602,alphaBetween:.1336144025377162,extremeCount:3};
const code='INVALID_IMR_OPTIONS';
const fail=message=>{throw new DataError(code,message);};
const mean=values=>values.reduce((average,value,index)=>average+(value-average)/(index+1),0);
const finite=Number.isFinite;
const probability=value=>finite(value)&&value>=1e-10&&value<1;
const numeric=(value,name)=>{
 if(value!=null&&!finite(value))fail('Enter a finite '+name+'.');
 return value??null;
};
const text=(value,max=200)=>typeof value==='string'&&value.length<=max;
const id=value=>text(value,4096)&&value.trim().length>0;
const ids=(value,max)=>Array.isArray(value)&&value.length<=max&&value.every(id)&&new Set(value).size===value.length;

export function stageLabel(value,type){
 if(value==null)return 'Missing stage';
 if(type==='date')return new Date(value*DAY_MS).toISOString().split('T')[0];
 if(type==='datetime')return new Date(value).toISOString();
 return String(value);
}

export function stageInput(value,type){
 if(!['date','datetime'].includes(type)||value==='Missing stage')return value;
 try{
  const number=/^-?\d+$/.test(value)?Number(value):type==='date'?parseIsoDate(value):parseIsoDatetime(value);
  if(!isTemporalValue(number,type))throw new RangeError();
  return stageLabel(number,type);
 }catch{
  fail(type==='date'?'Choose a worksheet stage date or enter it as YYYY-MM-DD.':
   'Choose a worksheet stage date and time or enter a full ISO timestamp with an offset.');
 }
}

// Harter range constants and the published large-window approximations.
const d2=[null,1.693,2.059,2.326,2.534,2.704,2.847,2.970,3.078,3.173,3.258,3.336,3.407,3.472,3.532,3.588,3.640,3.689,3.735,3.778,3.819,3.858,3.895,3.931,3.964,3.997,4.027,4.057,4.086,4.113,4.139,4.165,4.189,4.213,4.236,4.259,4.280,4.301,4.322,4.341,4.361,4.379,4.398,4.415,4.433,4.450,4.466,4.482,4.498];
const d3=[null,.8884,.8798,.8641,.8480,.8332,.8198,.8078,.7971,.7873,.7785,.7704,.7630,.7562,.7499,.7441,.7386,.7335,.7287,.7242,.7199,.7159,.7121,.7084];
const d4=[null,1.588,1.978,2.257,2.472,2.645,2.791,2.915,3.024,3.121,3.207,3.285,3.356,3.422,3.482,3.538,3.591,3.640,3.686,3.730,3.771,3.811,3.847,3.883];
export function imrRangeConstants(w){
 if(w===2)return {d2:2/Math.sqrt(Math.PI),d3:Math.sqrt(2-4/Math.PI),d4:.9538725524089398};
 return {d2:d2[w-2]??3.4873+.0250141*w-.00009823*w*w,
  d3:d3[w-2]??.80818-.0051871*w+.00005098*w*w-.00000019*w**3,
  d4:d4[w-2]??2.88606+.051313*w-.00049243*w*w+.00000188*w**3};
}

export function imrRowRanges(value){
 if(!text(value,2000))fail('Enter worksheet row numbers or ranges, such as 3 12:15.');
 return value.trim().split(/[\s,]+/).filter(Boolean).map(token=>{
  const match=/^(\d+)(?::(\d+))?$/.exec(token);
  const first=Number(match?.[1]),last=Number(match?.[2]??first);
  if(!Number.isSafeInteger(first)||first<1||!Number.isSafeInteger(last)||last<first)
   fail('Enter worksheet row numbers or ranges, such as 3 12:15.');
  return [first,last];
 });
}

function normalizeRules(value,maximum){
 if(!Array.isArray(value)||value.length>maximum)fail('Choose supported control chart rules.');
 const seen=new Set();
 return value.map(rule=>{
  checkFields(rule,['id','k'],code);
  const {id:number,k}=rule;
  if(!Number.isInteger(number)||number<1||number>maximum||seen.has(number)||!finite(k)||k<=0||k>200||
    number!==1&&(!Number.isInteger(k)||k<(number===4?3:number<=6?2:1)))
   fail('Enter a valid threshold or run length for each enabled rule.');
  seen.add(number);return {id:number,k};
 }).sort((a,b)=>a.id-b.id);
}

function normalizeHistorical(value){
 checkFields(value,['mean','sigma'],code);
 const location=numeric(value.mean,'historical mean'),sigma=numeric(value.sigma,'historical sigma');
 if(sigma!==null&&sigma<=0)fail('Historical sigma must be positive.');
 return {mean:location,sigma};
}

export function normalizeImrOptions(input,columnId,maxMeasurements=12){
 checkFields(input,['measurements','groupColumnId','stageColumnId','stageStart','stageValues','stampColumnIds',
  'rowMode','rows','leaveGaps','condition','estimateMode','estimateRows','method','span','nelson','historical','stageHistorical',
  'boxCox','lambda','stageLambda','roundLambda','extended','alphaWithin','alphaBetween','extremeCount','individualRules','rangeRules',
  'sigmaGuides','individualBounds','rangeBounds','last','allStageLabels','testReport'],code);
 const {measurements=[columnId],groupColumnId=null,stageColumnId=null,stageStart='change',stageValues=[],
  stampColumnIds=[],rowMode='all',rows='',leaveGaps=false,condition=null,estimateMode='all',estimateRows='',
  method='average',span=2,nelson=false,historical={},stageHistorical=[],boxCox='off',lambda=.5,stageLambda=[],roundLambda=true,
  extended='off',alphaWithin=IMR_EXTENDED_DEFAULTS.alphaWithin,alphaBetween=IMR_EXTENDED_DEFAULTS.alphaBetween,
  extremeCount=IMR_EXTENDED_DEFAULTS.extremeCount,
  individualRules=[{id:1,k:3}],rangeRules=[{id:1,k:3}],sigmaGuides=[],individualBounds={},rangeBounds={},
  last=null,allStageLabels=false,testReport=true}=input;
 if(!ids(measurements,maxMeasurements)||measurements[0]!==columnId||!ids(stampColumnIds,3)||
    [groupColumnId,stageColumnId].some(value=>value!==null&&(!id(value)||measurements.includes(value)))||
    !['change','first'].includes(stageStart)||!Array.isArray(stageValues)||stageValues.length>100||
    stageValues.some(value=>!text(value)||!value.trim())||new Set(stageValues).size!==stageValues.length||
    stageColumnId&&stageStart==='first'&&!stageValues.length)fail('Choose valid measurement, stamp, group and stage columns.');
 if(!['all','include','exclude'].includes(rowMode)||!['all','include','omit'].includes(estimateMode)||
    !['average','median'].includes(method)||!Number.isInteger(span)||span<2||span>100||
    ![leaveGaps,nelson,allStageLabels,testReport,roundLambda].every(value=>typeof value==='boolean')||nelson&&method!=='average')
  fail('Choose valid row policies and a moving range span from 2 to 100. Nelson screening uses the average estimator.');
 imrRowRanges(rows);imrRowRanges(estimateRows);
 if(condition!==null){
  checkFields(condition,['columnId','operator','value'],code);
  if(!id(condition.columnId)||!['eq','ne','lt','le','gt','ge'].includes(condition.operator)||!text(condition.value))
   fail('Enter a worksheet column, comparison and value.');
 }
 if(!['off','manual','auto','auto-stage'].includes(boxCox)||!finite(lambda)||Math.abs(lambda)>5||
    !['off','between-within','min-max'].includes(extended)||!probability(alphaWithin)||!probability(alphaBetween)||
    !Number.isInteger(extremeCount)||extremeCount<1||extremeCount>100000)
  fail('Check the transformation and extended-limit settings.');
 const base=normalizeHistorical(historical);
 function stageValuesFor(entries,keys,normalize){
  if(!Array.isArray(entries)||entries.length>100)fail('Enter up to 100 stage overrides.');
  const targets=new Set();
  return entries.map(entry=>{
   checkFields(entry,['stage','startRow',...keys],code);
   const {stage,startRow=null}=entry;
   if(!text(stage)||!stage.trim()||startRow!==null&&(!Number.isSafeInteger(startRow)||startRow<1))
    fail('Enter a stage label and, optionally, its starting worksheet row.');
   const target=JSON.stringify([stage,startRow]);
   if(targets.has(target))fail('Use a unique stage label and starting row for each override.');
   targets.add(target);
   return {stage,...(startRow===null?{}:{startRow}),...normalize(entry)};
  });
 }
 const history=stageValuesFor(stageHistorical,['mean','sigma'],({mean,sigma})=>normalizeHistorical({mean,sigma}));
 const lambdas=stageValuesFor(stageLambda,['lambda'],entry=>{
  if(!finite(entry.lambda)||Math.abs(entry.lambda)>5)fail('Box-Cox lambda must be between −5 and 5.');
  return {lambda:entry.lambda};
 });
 if(boxCox!=='off'&&[base,...history].some(entry=>entry.mean!==null||entry.sigma!==null))
  fail('Choose either Box-Cox or historical parameters.');
 if(!Array.isArray(sigmaGuides)||sigmaGuides.length>12||sigmaGuides.some(value=>!finite(value)||value<=0||value>50)||
    last!==null&&(!Number.isInteger(last)||last<1||last>500000))fail('Enter valid sigma guides and display window.');
 const bounds=(value,nonnegative)=>{
  checkFields(value,['lower','upper'],code);
  const lower=numeric(value.lower,'lower control limit bound'),upper=numeric(value.upper,'upper control limit bound');
  if(lower!==null&&upper!==null&&lower>=upper||nonnegative&&(lower<0||upper!==null&&upper<=0))
   fail('Check the order and units of the displayed control limit bounds.');
  return {lower,upper};
 };
 return {measurements:[...measurements],groupColumnId,stageColumnId,stageStart,stageValues:[...stageValues],
  stampColumnIds:[...stampColumnIds],rowMode,rows,leaveGaps,condition:condition?{...condition}:null,estimateMode,estimateRows,
  method,span,nelson,historical:base,stageHistorical:history,boxCox,lambda,stageLambda:lambdas,roundLambda,
  extended,alphaWithin,alphaBetween,extremeCount,individualRules:normalizeRules(individualRules,8),rangeRules:normalizeRules(rangeRules,4),
  sigmaGuides:[...new Set(sigmaGuides)].sort((a,b)=>a-b),individualBounds:bounds(individualBounds,false),
  rangeBounds:bounds(rangeBounds,true),last,allStageLabels,testReport};
}

export function imrColumns(dataset,{source,options,selection}){
 if(dataset.schemaVersion!==source.datasetSchemaVersion||selection?.end>dataset.rowCount)fail('Open the pinned worksheet revision.');
 const positions=new Map(dataset.columns.map((col,index)=>[col.id,{col,index}]));
 function column(key,measurement=false){
  if(key===null)return null;
  const found=positions.get(key);
  if(!found||measurement&&!isScatterMeasurement(found.col))fail('Choose compatible columns from the pinned worksheet.');
  return found;
 }
 for(const value of [options.rows,options.estimateRows]){
  if(imrRowRanges(value).some(([,end])=>end>dataset.rowCount))fail('A worksheet row number exceeds the pinned worksheet.');
 }
 return {measurements:options.measurements.map(key=>column(key,true)),group:column(options.groupColumnId),
  stage:column(options.stageColumnId),stamps:options.stampColumnIds.map(key=>column(key)),
  condition:column(options.condition?.columnId??null)};
}

const inRanges=(ranges,row)=>ranges.some(([first,last])=>row>=first&&row<=last);
const conditionOps={eq:(a,b)=>a===b,ne:(a,b)=>a!==b,lt:(a,b)=>a<b,le:(a,b)=>a<=b,gt:(a,b)=>a>b,ge:(a,b)=>a>=b};
const normal={family:'normal',parameters:{location:0,scale:1}};
const normalQuantile=p=>modelQuantile(normal,p);

function windowRanges(values,span){
 return values.map((value,index)=>{
  if(value===null||index<span-1)return null;
  let minimum=value,maximum=value;
  for(let i=index-span+1;i<index;i++){
   const earlier=values[i];
   if(earlier===null)return null;
   minimum=Math.min(minimum,earlier);maximum=Math.max(maximum,earlier);
  }
  return maximum-minimum;
 });
}

function optimalLambda(points,span,round){
 const logs=points.map(({raw,estimate})=>estimate&&raw!==null?Math.log(raw):null);
 const eligible=logs.filter(value=>value!==null);
 const unavailable=UNAVAILABLE_BOX_COX;
 if(eligible.length<2||eligible.every(value=>value===eligible[0]))return unavailable;
 const center=mean(eligible);
 const lows=[],highs=[];
 for(let end=span-1;end<logs.length;end++){
  let low=Infinity,high=-Infinity;
  for(let index=end;index>end-span;index--){
   const log=logs[index];
   if(log===null){low=Infinity;break;}
   low=Math.min(low,log);high=Math.max(high,log);
  }
  if(low!==Infinity){lows.push(low-center);highs.push(high-center);}
 }
 if(!lows.length)return unavailable;
 const score=lambda=>{
  let total=0;
  for(let index=0;index<lows.length;index++){
   const low=lows[index],range=highs[index]-low;
   if(range===0)continue;
   if(lambda===0){total+=range;continue;}
   const scale=Math.abs(lambda),edge=lambda>0?highs[index]:low;
   total+=Math.exp(lambda*edge)*(-Math.expm1(-scale*range))/scale;
  }
  return total/lows.length;
 };
 return controlChartBoxCox(score,eligible.length,round);
}

export const UNAVAILABLE_BOX_COX=Object.freeze({lambda:1,estimate:null,lower:null,upper:null});

export function roundControlChartLambda(estimate,lower,upper){
 const candidates=[-5,-4,-3,-2,-1,-.5,0,.5,1,2,3,4,5];
 return candidates.filter(value=>value>=lower&&value<=upper)
  .sort((a,b)=>Math.abs(a-estimate)-Math.abs(b-estimate)||b-a)[0]??estimate;
}

export function controlChartBoxCox(score,count,round){
 const unavailable=UNAVAILABLE_BOX_COX;
 let lo=-5,hi=5;
 for(let i=0;i<25;i++){
  const left=lo+(hi-lo)/3,right=hi-(hi-lo)/3;
  if(score(left)<score(right))hi=right;else lo=left;
 }
 const best=(lo+hi)/2;
 const minimum=score(best);
 if(!finite(minimum)||minimum===0)return unavailable;
 // Profile approximation on the standardized moving-range scale.
 // Minitab publishes its rounding rule and example endpoints, but not its cutoff calculation.
 const cutoff=minimum*Math.exp(3.841458820694124/(2*count));
 const bound=edge=>{
  if(score(edge)<=cutoff)return edge;
  let inside=best,outside=edge;
  for(let i=0;i<23;i++){
   const mid=(inside+outside)/2;
   if(score(mid)<=cutoff)inside=mid;else outside=mid;
  }
  return inside;
 };
 const lower=bound(-5),upper=bound(5);
 return {lambda:round?roundControlChartLambda(best,lower,upper):best,estimate:best,lower,upper};
}

function extendedI(values,sigma,center,sampleMean,options){
 const {span,extended,alphaWithin,alphaBetween,extremeCount}=options;
 if(extended==='off'||sigma===null||center===null)return null;
 const blocks=[];
 let last=[];
 for(const value of [...values,null]){
  if(value===null||last.length===span){
   if(last.length)blocks.push(last);
   last=[];
  }
  if(value!==null)last.push(value);
 }
 if(!blocks.length)return null;
 const means=blocks.map(block=>({n:block.length,value:mean(block)}));
 const within=normalQuantile(Math.exp(Math.log1p(-alphaWithin/2)/span))*sigma;
 const n=means.reduce((total,block)=>total+block.n,0),k=blocks.length;
 const betweenSum=means.reduce((total,block)=>total+block.n*(block.value-sampleMean)**2,0);
 const withinSum=blocks.reduce((total,block,index)=>total+block.reduce((sum,value)=>sum+(value-means[index].value)**2,0),0);
 const coefficient=k>1?(n-means.reduce((sum,block)=>sum+block.n**2,0)/n)/(k-1):0;
 const between=coefficient>0&&n>k?Math.sqrt(Math.max(0,(betweenSum/(k-1)-withinSum/(n-k))/coefficient)):0;
 const scale=Math.hypot(sigma,between);
 if(extended==='min-max'){
  const sorted=means.sort((a,b)=>a.value-b.value);
  const location=items=>items.reduce((total,{n,value})=>total+n*value,0)/items.reduce((total,{n})=>total+n,0);
  return {lower:location(sorted.slice(0,extremeCount))-within,upper:location(sorted.slice(-extremeCount))+within,scale};
 }
 const distance=within+normalQuantile(1-alphaBetween/2)*between;
 return {lower:center-distance,upper:center+distance,scale};
}

function ruleMatches(test,window,lower,upper,value){
 switch(test.id){
 case 1:return value<lower||value>upper;
 case 2:return window.every(v=>v>0)||window.every(v=>v<0);
 case 3:return window.every((v,i)=>!i||v>window[i-1])||window.every((v,i)=>!i||v<window[i-1]);
 case 4:return window.every((v,i)=>i===0||(i===1?v!==window[0]:(v-window[i-1])*(window[i-1]-window[i-2])<0));
 case 5:
 case 6:{
  const threshold=test.id===5?2:1;
  return window.filter(v=>v>threshold).length>=test.k||window.filter(v=>v< -threshold).length>=test.k;
 }
 case 7:return window.every(v=>Math.abs(v)<=1);
 case 8:return window.every(v=>Math.abs(v)>1);
 default:return false;
 }
}

export function imrSignals(values,limits,rules,{countRuns=false,pointRuns=false,skipMissingDirections=false}={}){
 const at=index=>Array.isArray(limits)?limits[index]:limits;
 const z=values.map((value,index)=>{
  const {center,scale}=at(index);
  return value===null||center===null||scale===null?null:countRuns?value-center:scale===0?0:(value-center)/scale;
 });
 const observed=skipMissingDirections&&rules.some(test=>test.id===3||test.id===4)?[]:null;
 return values.map((value,index)=>{
  if(z[index]===null)return [];
  observed?.push(index);
  const {scale,lower,upper}=at(index);
  return rules.flatMap(test=>{
   if(scale===0&&!countRuns&&test.id!==1)return [];
   // Desktop count charts can count successive directions instead of observations.
   const countDirections=countRuns&&[3,4].includes(test.id);
   const length=test.id===1?1:test.k+([5,6].includes(test.id)||countDirections&&!pointRuns?1:0);
   const positions=countDirections?observed:null;
   const end=positions?.length??index+1;
   if(end<length)return [];
   const start=end-length;
   const window=positions?positions.slice(start,end).map(position=>values[position]):(countDirections?values:z).slice(start,end);
   if(window.some(v=>v===null)||!ruleMatches(test,window,lower,upper,value))return [];
   const first=positions?positions[start]:start;
   return [{id:test.id,start:first,end:index,...(positions&&index-first+1>length?{skipMissing:true}:{})}];
  });
 });
}

export function stageOverride(entries,{label,startRow}){
 return entries.find(entry=>entry.stage===label&&entry.startRow===startRow)??
  entries.find(entry=>entry.stage===label&&entry.startRow===undefined);
}

function processStage(stage,options,sharedLambda){
 const {points,label,startRow}=stage,{span,boxCox,method,nelson}=options;
 const fixed=stageOverride(options.stageLambda,stage)?.lambda??(boxCox==='manual'?options.lambda:null);
 const boxCoxFit=fixed!==null?null:boxCox==='auto-stage'?optimalLambda(points,span,options.roundLambda):sharedLambda;
 const lambda=boxCox==='off'?null:fixed??boxCoxFit?.lambda??null;
 const values=points.map(({raw})=>raw===null||lambda===null?raw:lambda===0?Math.log(raw):raw**lambda);
 if(values.some(value=>value!==null&&!finite(value)))fail('The selected Box-Cox transformation overflowed.');
 const estimation=values.map((value,index)=>points[index].estimate?value:null);
 const baseline=estimation.filter(value=>value!==null);
 const ranges=windowRanges(values,span);
 const estimates=windowRanges(estimation,span).filter(value=>value!==null);
 if(!estimates.every(finite))fail('The measurement range is too large to calculate finite control limits.');
 const constants=imrRangeConstants(span);
 const firstAverage=estimates.length?mean(estimates):null;
 const nelsonCutoff=nelson&&firstAverage!==null?firstAverage*(1+3*constants.d3/constants.d2):Infinity;
 const retained=estimates.filter(value=>value<=nelsonCutoff);
 const stageHistory=stageOverride(options.stageHistorical,stage);
 const sampleMean=baseline.length?mean(baseline):null;
 const center=stageHistory?.mean??options.historical.mean??sampleMean;
 let rangeAverage=null;
 if(retained.length){
  if(method==='median'){
   retained.sort((a,b)=>a-b);
   const mid=Math.floor(retained.length/2);
   rangeAverage=(retained.length%2?retained[mid]:(retained[mid-1]+retained[mid])/2)/constants.d4;
  }else rangeAverage=mean(retained)/constants.d2;
 }
 const historicalSigma=stageHistory?.sigma??options.historical.sigma;
 const sigma=historicalSigma??rangeAverage;
 const iK=options.individualRules.find(rule=>rule.id===1)?.k??3;
 const mrK=options.rangeRules.find(rule=>rule.id===1)?.k??3;
 const ext=extendedI(estimation,sigma,center,sampleMean,options);
 const i={center,scale:ext?.scale??sigma,lower:ext?.lower??(center!==null&&sigma!==null?center-iK*sigma:null),
  upper:ext?.upper??(center!==null&&sigma!==null?center+iK*sigma:null)};
 const extendedFallback=options.extended!=='off'&&!ext?
  (i.lower===null?'unavailable':'standard'):null;
 const rangeCenter=sigma===null?null:sigma*constants.d2,rangeScale=sigma===null?null:sigma*constants.d3;
 const mr={center:rangeCenter,scale:rangeScale,lower:rangeCenter===null?null:Math.max(0,rangeCenter-mrK*rangeScale),
  upper:rangeCenter===null?null:rangeCenter+mrK*rangeScale};
 if([...Object.values(i),...Object.values(mr),...ranges].some(value=>value!==null&&!finite(value)))
  fail('The measurement range is too large to calculate finite control limits.');
 const iRules=options.extended==='off'?options.individualRules:options.individualRules.filter(test=>test.id===1);
 const iSignals=imrSignals(values,i,iRules),mrSignals=imrSignals(ranges,mr,options.rangeRules);
 return {label,startRow,lambda,boxCoxFit,sigma,extendedFallback,estimationCount:baseline.length,
  estimatedRanges:retained.length,nelsonOmitted:estimates.length-retained.length,
  historicalMean:stageHistory?.mean!=null||options.historical.mean!==null,historicalSigma:historicalSigma!==null,
  i,mr,points:points.map((point,index)=>({...point,value:values[index],range:ranges[index],iSignals:iSignals[index],mrSignals:mrSignals[index]}))};
}

export async function collectOrderedControlData(dataset,request,{signal,onProgress}={},validatePoint){
 const {measurements,group,stage,stamps,condition}=imrColumns(dataset,request);
 const reader=datasetReader(dataset),options=request.options;
 const read=(row,column)=>column?reader.value(row,column.index):null;
 const selected=imrRowRanges(options.rows),estimated=imrRowRanges(options.estimateRows);
 const validMeasurement=measurements.map(({col,index})=>createObservationValidator(col,col.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
 const start=request.selection?.start??0,end=request.selection?.end??reader.rowCount;
 if(reader.shownCount(start,end)*measurements.length>500000)fail('Select up to 500,000 row and measurement combinations.');
 const groups=new Map(),panels=[];
 const stageType=stage?.col.type;
 const stageStarts=new Set(stage&&options.stageStart==='first'?options.stageValues.map(value=>stageInput(value,stageType)):[]);
 const foundMarkers=new Set();
 const stageTargets=new Set();
 const normalizeOverrides=entries=>{
  const seen=new Set();
  return stage?entries.map(entry=>{
   const label=stageInput(entry.stage,stageType),target=JSON.stringify([label,entry.startRow??null]);
   if(seen.has(target))fail('Use one override per stage and starting row.');
   seen.add(target);
   return {...entry,stage:label};
  }):[];
 };
 const stageOptions={...options,stageHistorical:normalizeOverrides(options.stageHistorical),
  stageLambda:!options.boxCox||options.boxCox==='off'?[]:normalizeOverrides(options.stageLambda)};
 const conditionValue=condition&&isScatterMeasurement(condition.col)?Number(options.condition.value):options.condition?.value;
 if(condition&&isScatterMeasurement(condition.col)&&(!options.condition.value.trim()||!finite(conditionValue)))
  fail('Enter a numeric row condition for the measurement column.');
 for(let row=start;row<end;row++){
  if((row-start)%2048===0){
   onProgress?.(row-start,end-start);
   await yieldToEventLoop();
   if(signal?.aborted)throw new DataError('ABORTED','Control chart calculation cancelled.');
  }
  if(reader.hidden(row))continue;
  const sourceRow=row+1,groupValue=read(row,group),stageValue=read(row,stage);
  const found=inRanges(selected,sourceRow)||Boolean(condition&&conditionOps[options.condition.operator](read(row,condition),conditionValue));
  const included=options.rowMode==='all'||(options.rowMode==='include'?found:!found);
  let current=groups.get(groupValue);
  if(!current){
   if(groups.size>=100)fail('Select up to 100 independent streams.');
   current={label:group?String(groupValue??'Missing group'):'',labelSeen:new Set(),stages:[]};
   groups.set(groupValue,current);
  }
  const marker=stageLabel(stageValue,stageType);
  if(stageStarts.has(marker))foundMarkers.add(marker);
  const previous=current.stages.at(-1);
  const newStage=!previous||stage&&(options.stageStart==='change'?previous.marker!==marker:
   stageStarts.has(marker)&&!current.labelSeen.has(marker));
  if(newStage){
   if(current.stages.length>=100)fail('Select up to 100 stages per stream.');
   current.labelSeen.add(marker);
   current.stages.push({marker,label:stage?marker:'All observations',startRow:sourceRow,series:measurements.map(()=>[])});
  }
  const phase=current.stages.at(-1);
  if(!included&&!options.leaveGaps)continue;
  if(stage&&!phase.series[0].length){
   stageTargets.add(JSON.stringify([phase.label,null]));
   stageTargets.add(JSON.stringify([phase.label,phase.startRow]));
  }
  const baseline=options.estimateMode==='all'||(options.estimateMode==='include'?
   inRanges(estimated,sourceRow):!inRanges(estimated,sourceRow));
  const stamp=stamps.map(column=>String(read(row,column)??'')).join(' / ');
  for(const [index,column] of measurements.entries()){
   const value=read(row,column);
   if(included&&value!==null)validatePoint?.(value,row,column,current,reader);
   const raw=included&&finite(value)&&validMeasurement[index](value).state==='valid'?value:null;
   if(options.boxCox&&options.boxCox!=='off'&&raw!==null&&raw<=0)fail('Box-Cox requires positive measurements. Check worksheet row '+sourceRow+'.');
   phase.series[index].push({row:sourceRow,stamp,raw,estimate:included&&baseline});
  }
 }
 for(const marker of stageStarts)if(!foundMarkers.has(marker))fail('Stage start value “'+marker+'” is missing from the selected worksheet rows.');
 for(const entry of [...stageOptions.stageHistorical,...stageOptions.stageLambda]){
  if(!stageTargets.has(JSON.stringify([entry.stage,entry.startRow??null])))
   fail('No chart stage matches “'+entry.stage+'”'+(entry.startRow?' starting at worksheet row '+entry.startRow:'')+'. Check the stage column, start rule, and row selection.');
 }
 for(const stream of groups.values())for(const [index,{col}] of measurements.entries()){
  const stageList=stream.stages.map(({label,startRow,series})=>({label,startRow,points:series[index]})).filter(phase=>phase.points.length);
  if(!stageList.length)continue;
  let position=0;
  for(const phase of stageList){
   for(const point of phase.points)point.position=++position;
  }
  panels.push({measurement:col.name,columnId:col.id,unit:col.unit??'',group:stream.label,stages:stageList});
 }
 if(signal?.aborted)throw new DataError('ABORTED','Control chart calculation cancelled.');
 onProgress?.(end-start,end-start);
 return {panels,stageOptions,stampLabels:stamps.map(({col})=>col.name)};
}

export async function computeImr(dataset,request,context){
 const {panels,stageOptions,stampLabels}=await collectOrderedControlData(dataset,request,context);
 const {options}=request;
 for(const panel of panels){
  const lambda=options.boxCox==='auto'?optimalLambda(panel.stages.flatMap(phase=>[...phase.points,{raw:null,estimate:false}]),options.span,options.roundLambda):null;
  panel.stages=panel.stages.map(phase=>processStage(phase,stageOptions,lambda));
 }
 return {schemaVersion:1,request,result:{panels,stampLabels},
  observations:{included:panels.reduce((sum,panel)=>sum+panel.stages.reduce((count,phase)=>count+phase.points.filter(point=>point.value!==null).length,0),0)},
  warnings:panels.length?(panels.some(panel=>panel.stages.some(phase=>phase.extendedFallback))?
   ['IMR_EXTENDED_LIMIT_FALLBACK']:[]):['NO_ELIGIBLE_OBSERVATIONS']};
}
