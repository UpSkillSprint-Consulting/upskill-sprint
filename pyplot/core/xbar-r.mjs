import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {modelQuantile} from './distribution-fit.mjs';
import {C_CHART_NAME,NP_CHART,NP_CHART_NAME,P_CHART,P_CHART_NAME,U_CHART,U_CHART_NAME,isDefectChart} from './c-chart.mjs';
import {IMR,IMR_NAME,normalizeImrOptions,imrColumns,imrRowRanges,imrRangeConstants,imrSignals,
 roundControlChartLambda,UNAVAILABLE_BOX_COX,stageLabel,stageInput,stageOverride} from './imr.mjs';

import {RUN_CHART,RUN_CHART_NAME,runChartStage} from './run-chart.mjs';

export const MEDIAN_R='median-r';
export const MEDIAN_R_NAME='Median–R Chart';
// ISO 7870-2:2013, table 4. Three-sigma factors relative to the expected subgroup range.
const medianRangeFactors=[null,null,1.880,1.187,.796,.691,.548,.508,.433,.412,.362];
export const subgroupLocationName=kind=>kind===MEDIAN_R?'Median':'Xbar';
export const subgroupStatisticName=kind=>kind===MEDIAN_R?'Subgroup median':'Subgroup mean';
export const XBAR_R='xbar-r';
export const XBAR_R_NAME='Xbar–R Chart';
export const XBAR_S='xbar-s';
export const XBAR_S_NAME='Xbar–S Chart';
export const isSubgroupChart=kind=>kind===XBAR_R||kind===XBAR_S||kind===MEDIAN_R||kind===RUN_CHART;
export const isPagedControlChart=kind=>kind===XBAR_S||kind===MEDIAN_R||kind===RUN_CHART||isDefectChart(kind);
export const isControlChart=kind=>kind===IMR||isDefectChart(kind)||isSubgroupChart(kind);
export const controlChartName=kind=>kind===NP_CHART?NP_CHART_NAME:kind===P_CHART?P_CHART_NAME:kind===U_CHART?U_CHART_NAME:
 kind===RUN_CHART?RUN_CHART_NAME:kind===MEDIAN_R?MEDIAN_R_NAME:isDefectChart(kind)?C_CHART_NAME:kind===XBAR_S?XBAR_S_NAME:kind===XBAR_R?XBAR_R_NAME:IMR_NAME;
const fail=message=>{throw new DataError('INVALID_XBAR_R_OPTIONS',message);};
const normal={family:'normal',parameters:{location:0,scale:1}};
const normalQuantile=p=>modelQuantile(normal,p);
const inRanges=(ranges,row)=>ranges.some(([start,end])=>row>=start&&row<=end);
const conditionOps={eq:(a,b)=>a===b,ne:(a,b)=>a!==b,lt:(a,b)=>a<b,le:(a,b)=>a<=b,gt:(a,b)=>a>b,ge:(a,b)=>a>=b};

export function normalizeXbarOptions(input,columnId,kind){
 const runChart=kind===RUN_CHART,sChart=kind===XBAR_S,defaultEstimator=sChart?'sbar':'rbar',maximum=sChart?500000:kind===MEDIAN_R?10:100;
 const {layout='long',subgroupColumnId=null,subgroupSize=runChart?1:sChart?10:5,limitsSize=null,estimator=defaultEstimator,unbias=true,showSubgroupObservations=runChart,...remaining}=input;
 const {statistic='mean',alpha=.05,...common}=remaining;
 if(runChart&&(!['mean','median'].includes(statistic)||!Number.isFinite(alpha)||alpha<=0||alpha>=1))
  fail('Choose a subgroup statistic and a significance level between 0 and 1.');
 if(!runChart&&(Object.hasOwn(remaining,'statistic')||Object.hasOwn(remaining,'alpha')))fail('Choose valid subgroup options.');
 if(!['long','wide'].includes(layout)||![defaultEstimator,'pooled'].includes(estimator)||typeof unbias!=='boolean'||
    !Number.isInteger(subgroupSize)||subgroupSize<(runChart?1:2)||subgroupSize>maximum||
    limitsSize!==null&&(!Number.isInteger(limitsSize)||limitsSize<2||limitsSize>maximum))
  fail('Choose a subgroup layout, estimator and subgroup sizes from '+(runChart?1:2)+' to '+maximum+'.');
 if(common.method!==undefined&&common.method!=='average'||common.nelson||common.span!==undefined&&common.span!==2)
  fail('Choose a subgroup estimator for '+controlChartName(kind)+'.');
 if(typeof showSubgroupObservations!=='boolean'||showSubgroupObservations&&kind!==MEDIAN_R&&!runChart)
  fail('Choose valid subgroup observation settings.');
 if(kind===MEDIAN_R&&((common.boxCox??'off')!=='off'||(common.extended??'off')!=='off'||common.stageLambda?.length))
  fail('Median–R uses standard Shewhart limits on the original measurements.');
 const base=normalizeImrOptions(common,columnId,sChart&&layout==='wide'?500:12);
 if(runChart&&(limitsSize!==null||base.boxCox!=='off'||base.extended!=='off'||base.stageLambda.length||
  base.stageHistorical.length||base.historical.mean!==null||base.historical.sigma!==null||
  base.estimateMode!=='all'||base.sigmaGuides.length))fail('Run Chart uses the median of the selected sequence.');
 if(kind===MEDIAN_R&&layout==='wide'&&base.measurements.length>maximum)
  fail('Choose at most 10 measurement columns for Median–R.');
 if(!base.measurements.length||layout==='wide'&&base.measurements.length<2)
  fail('Choose at least one measurement column, or at least two columns for subgroups across rows.');
 if(subgroupColumnId!==null&&(typeof subgroupColumnId!=='string'||!subgroupColumnId.trim()||
    base.measurements.includes(subgroupColumnId)||base.groupColumnId===subgroupColumnId))
  fail('Choose a separate subgroup ID column.');
 return {...base,layout,subgroupColumnId:layout==='long'?subgroupColumnId:null,subgroupSize,limitsSize,estimator,unbias,...((kind===MEDIAN_R||runChart)?{showSubgroupObservations}:{}),...(runChart?{statistic,alpha}:{})};
}

export function xbarColumns(dataset,request){
 const columns=imrColumns(dataset,request);
 const subgroupId=request.options.subgroupColumnId;
 const index=dataset.columns.findIndex(column=>column.id===subgroupId);
 if(subgroupId&&index<0)fail('The subgroup ID column is missing from the pinned worksheet.');
 return {...columns,subgroup:index<0?null:{index,col:dataset.columns[index]}};
}

function moments(values,sChart,medianChart){
 let average=0,ss=0,minimum=Infinity,maximum=-Infinity;
 for(const [index,value] of values.entries()){
  const delta=value-average;
  average+=delta/(index+1);
  ss+=delta*(value-average);
  minimum=Math.min(minimum,value);maximum=Math.max(maximum,value);
 }
 const n=values.length;
 if(sChart&&!Number.isFinite(ss))fail('The values are too large to calculate subgroup variation.');
 let location=n?average:null;
 if(medianChart&&n){
  if(n>10)fail('Median–R supports subgroups of at most 10 eligible readings.');
  const sorted=values.toSorted((a,b)=>a-b),mid=Math.floor(n/2);
  location=n%2?sorted[mid]:sorted[mid-1]/2+sorted[mid]/2;
 }
 return {n,value:location,range:n>1?(sChart?Math.sqrt(Math.max(0,ss)/(n-1)):maximum-minimum):null,ss};
}

function weightedMean(groups){
 let n=0,average=0;
 for(const group of groups){
  n+=group.n;average+=(group.value-average)*group.n/n;
 }
 return n?average:null;
}

function c4(degrees){
 if(degrees>=100)return 1-1/(4*degrees)+1/(32*degrees**2)+5/(128*degrees**3);
 const n=degrees+1,odd=n%2;
 let result=odd?Math.sqrt(Math.PI)/2:Math.sqrt(2/Math.PI);
 for(let k=odd?3:2;k<n;k+=2)result*=k/Math.sqrt(k*k-1);
 return result;
}

function estimateSigma(subgroups,options){
 const valid=subgroups.filter(point=>point.n>1);
 if(!valid.length)return null;
 if(options.estimator==='pooled'){
  const df=valid.reduce((total,point)=>total+point.n-1,0);
  const sum=valid.reduce((total,point)=>total+point.ss,0);
  return Math.sqrt(sum/df)/(options.unbias?c4(df):1);
 }
 if(options.estimator==='sbar'&&!options.unbias)
  return valid.reduce((sum,point)=>sum+point.range,0)/valid.length;
 let sum=0,weights=0;
 for(const point of valid){
  const {center,scale}=subgroupDispersion(point.n,options.estimator==='sbar',true);
  const weight=(center/scale)**2;
  sum+=weight*(point.range/center);
  weights+=weight;
 }
 return sum/weights;
}

function subgroupDispersion(size,sChart,unbias){
 if(!sChart){
  const {d2,d3}=imrRangeConstants(size);
  return {center:d2,scale:d3};
 }
 const center=c4(size-1),scale=Math.sqrt(1-center*center);
 return unbias?{center,scale}:{center:1,scale:scale/center};
}

function subgroupLambdaInterval(score,count,round){
 const points=[];
 const sample=lambda=>{
  const point={lambda,sd:score(lambda)};
  points.push(point);
  return point;
 };
 const ratio=(Math.sqrt(5)-1)/2;
 let lower=sample(-5),upper=sample(5);
 let left=sample(upper.lambda-ratio*(upper.lambda-lower.lambda));
 let right=sample(lower.lambda+ratio*(upper.lambda-lower.lambda));
 // For extreme data, start with a finite bracket around the log transform.
 while(!Number.isFinite(left.sd)&&!Number.isFinite(right.sd)&&upper.lambda-lower.lambda>1e-4){
  lower=left;upper=right;
  left=sample(upper.lambda-ratio*(upper.lambda-lower.lambda));
  right=sample(lower.lambda+ratio*(upper.lambda-lower.lambda));
 }
 while(upper.lambda-lower.lambda>1e-4){
  if(left.sd<=right.sd){
   upper=right;right=left;
   left=sample(upper.lambda-ratio*(upper.lambda-lower.lambda));
  }else{
   lower=left;left=right;
   right=sample(lower.lambda+ratio*(upper.lambda-lower.lambda));
  }
 }
 const best=points.reduce((a,b)=>b.sd<a.sd?b:a);
 const {lambda:estimate,sd}=best;
 if(!Number.isFinite(sd)||sd===0)return UNAVAILABLE_BOX_COX;
 if(Math.abs(estimate)===5)return {lambda:estimate,estimate,lower:null,upper:null};
 // Desktop Minitab's displayed limits cross the line segments between sampled
 // standard deviations rather than the continuous pooled objective.
 const cutoff=sd*Math.exp(3.841458820694124/(2*count));
 points.sort((a,b)=>a.lambda-b.lambda);
 const crossing=(point,neighbor)=>{
  if(!Number.isFinite(point.sd)||!Number.isFinite(neighbor.sd))return null;
  return point.lambda+(neighbor.lambda-point.lambda)*(cutoff-point.sd)/(neighbor.sd-point.sd);
 };
 const first=points.findIndex(point=>point.sd<=cutoff);
 const last=points.findLastIndex(point=>point.sd<=cutoff);
 const lo=first>0?crossing(points[first],points[first-1]):null;
 const hi=last<points.length-1?crossing(points[last],points[last+1]):null;
 const lambda=round&&(lo!==null||hi!==null)?roundControlChartLambda(estimate,lo??-5,hi??5):estimate;
 return {lambda,estimate,lower:lo,upper:hi};
}

function pooledBoxCox(baseline,round){
 // A singleton contributes to the geometric mean but has no within-subgroup degrees of freedom.
 const groups=baseline.filter(point=>point.estimate&&point.members.length>0)
  .map(point=>point.members.map(member=>Math.log(member.raw)));
 const count=groups.reduce((n,values)=>n+values.length,0),df=count-groups.length;
 if(df<1)return UNAVAILABLE_BOX_COX;
 let total=0;
 for(const group of groups)for(const log of group)total+=log;
 const center=total/count;
 const standardized=groups.map(group=>group.map(log=>log-center));
 const score=lambda=>{
  let ss=0;
  for(const group of standardized){
   let average=0;
   for(const [index,log] of group.entries()){
    const value=lambda===0?log:Math.expm1(lambda*log)/lambda;
    const delta=value-average;
    average+=delta/(index+1);ss+=delta*(value-average);
   }
  }
  return Number.isFinite(ss)?Math.sqrt(ss/df):Infinity;
 };
 return subgroupLambdaInterval(score,count,round);
}

function extendedEstimates(baseline,sampleMean,sigma,options){
 if(options.extended==='off'||sigma===null||sampleMean===null||!baseline.length)return null;
 const n=baseline.reduce((sum,point)=>sum+point.n,0),k=baseline.length;
 const withinSS=baseline.reduce((sum,point)=>sum+point.ss,0);
 const betweenSS=baseline.reduce((sum,point)=>sum+point.n*(point.value-sampleMean)**2,0);
 const coefficient=k>1?(n-baseline.reduce((sum,point)=>sum+point.n*point.n,0)/n)/(k-1):0;
 const between=coefficient>0&&n>k?Math.sqrt(Math.max(0,(betweenSS/(k-1)-withinSS/(n-k))/coefficient)):0;
 const withinCut=normalQuantile(1-options.alphaWithin/2);
 if(options.extended==='between-within')
  return {between,withinCut,offset:normalQuantile(1-options.alphaBetween/2)*between};
 const sorted=[...baseline].sort((a,b)=>a.value-b.value);
 return {between,withinCut,min:weightedMean(sorted.slice(0,options.extremeCount)),
  max:weightedMean(sorted.slice(-options.extremeCount))};
}

function pointLimits(n,center,sigma,extended,options,meanK,rangeK,sChart,medianChart){
 const size=options.limitsSize??n;
 const scale=sigma===null||!size?null:medianChart?
  (n>=2?sigma*(medianRangeFactors[size]*imrRangeConstants(size).d2/3):null):sigma/Math.sqrt(size);
 const i={center,scale,lower:null,upper:null};
 if(scale!==null&&center!==null){
  if(extended){
   const within=extended.withinCut*scale;
   const between=extended.offset??0;
   i.scale=Math.hypot(scale,extended.between);
   i.lower=(extended.min??center)-within-between;
   i.upper=(extended.max??center)+within+between;
  }else{
   i.lower=center-meanK*scale;i.upper=center+meanK*scale;
  }
 }
 const mr={center:null,scale:null,lower:null,upper:null};
 if(size>=2&&n>=2&&sigma!==null){
  const spread=subgroupDispersion(size,sChart,options.unbias);
  mr.center=spread.center*sigma;mr.scale=spread.scale*sigma;
  mr.lower=Math.max(0,mr.center-rangeK*mr.scale);mr.upper=mr.center+rangeK*mr.scale;
 }
 if([...Object.values(i),...Object.values(mr)].some(value=>value!==null&&!Number.isFinite(value)))
  fail('The values are too large to calculate finite control limits.');
 return {i,mr};
}

function finishStage(phase,options,sharedBoxCox,sChart,medianChart){
 const override=stageOverride(options.stageLambda,phase);
 const fixed=override?.lambda??(options.boxCox==='manual'?options.lambda:null);
 const boxCoxFit=fixed===null?
  (options.boxCox==='auto-stage'?pooledBoxCox(phase.points,options.roundLambda):sharedBoxCox):null;
 const lambda=options.boxCox==='off'?null:fixed??boxCoxFit?.lambda??null;
 const points=phase.points.map(point=>{
  const members=point.members.map(member=>({...member,value:lambda===null?member.raw:lambda===0?Math.log(member.raw):member.raw**lambda}));
  if(members.some(member=>!Number.isFinite(member.value)))fail('The Box-Cox transformation overflowed.');
  return {...point,members,...moments(members.map(member=>member.value),sChart,medianChart)};
 });
 const baseline=points.filter(point=>point.estimate&&point.n>=(medianChart?2:1));
 // Median–R uses an equally weighted mean of the subgroup medians.
 const sampleMean=medianChart&&baseline.length?baseline.reduce((center,point,index)=>
  center*(index/(index+1))+point.value/(index+1),0):weightedMean(baseline);
 const history=stageOverride(options.stageHistorical,phase);
 const historicalMean=history?.mean??options.historical.mean,historicalSigma=history?.sigma??options.historical.sigma;
 const center=historicalMean??sampleMean,sigma=historicalSigma??estimateSigma(baseline,options);
 const extended=extendedEstimates(baseline,sampleMean,sigma,options);
 const meanK=options.individualRules.find(rule=>rule.id===1)?.k??3;
 const rangeK=options.rangeRules.find(rule=>rule.id===1)?.k??3;
 for(const point of points)Object.assign(point,pointLimits(point.n,center,sigma,extended,options,meanK,rangeK,sChart,medianChart));
 const meanRules=options.extended==='off'?options.individualRules:options.individualRules.filter(rule=>rule.id===1);
 const iSignals=imrSignals(points.map(point=>medianChart&&point.n<2?null:point.value),points.map(point=>point.i),meanRules);
 const mrSignals=imrSignals(points.map(point=>point.range),points.map(point=>point.mr),options.rangeRules);
 for(const [index,point] of points.entries())Object.assign(point,{iSignals:iSignals[index],mrSignals:mrSignals[index]});
 let minSize=Infinity,maxSize=0;
 if(options.limitsSize!==null)for(const {n} of points){
  if(n>0){minSize=Math.min(minSize,n);maxSize=Math.max(maxSize,n);}
 }
 const subgroupSizeWarning=maxSize-minSize>maxSize*.25?{min:minSize,max:maxSize}:null;
 const i=points.find(point=>point.i.lower!==null)?.i??points[0].i;
 const mr=points.find(point=>point.mr.lower!==null)?.mr??points[0].mr;
 return {label:phase.label,startRow:phase.startRow,lambda,boxCoxFit,sigma,
  guideSigma:extended?Math.hypot(sigma,extended.between):sigma,
  extendedFallback:options.extended==='off'||extended?null:i.lower===null?'unavailable':'standard',
  estimationCount:baseline.reduce((total,point)=>total+point.n,0),
  estimatedRanges:baseline.filter(point=>point.n>=2).length,nelsonOmitted:0,subgroupSizeWarning,
  historicalMean:historicalMean!==null,historicalSigma:historicalSigma!==null,i,mr,points};
}

export async function computeXbar(dataset,request,{signal,onProgress}={}){
 const sChart=request.method===XBAR_S,medianChart=request.method===MEDIAN_R,name=controlChartName(request.method);
 const columns=xbarColumns(dataset,request),options=request.options,reader=datasetReader(dataset);
 const {measurements,group,stage,subgroup,stamps,condition}=columns;
 const start=request.selection?.start??0,end=request.selection?.end??reader.rowCount;
 if(reader.shownCount(start,end)*measurements.length>500000)fail('Select no more than 500,000 row and measurement combinations.');
 const read=(row,column)=>column?reader.value(row,column.index):null;
 const rows=imrRowRanges(options.rows),baseline=imrRowRanges(options.estimateRows);
 const validators=measurements.map(({col,index})=>createObservationValidator(col,col.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
 const stageType=stage?.col.type,firstMarkers=new Set(stage&&options.stageStart==='first'?
  options.stageValues.map(value=>stageInput(value,stageType)):[]);
 const overrides=entries=>stage?entries.map(entry=>({...entry,stage:stageInput(entry.stage,stageType)})):[];
 const stageOptions={...options,stageHistorical:overrides(options.stageHistorical),
  stageLambda:options.boxCox==='off'?[]:overrides(options.stageLambda)};
 for(const entries of [stageOptions.stageHistorical,stageOptions.stageLambda]){
  const targets=entries.map(entry=>JSON.stringify([entry.stage,entry.startRow??null]));
  if(new Set(targets).size!==targets.length)fail('Use one override per stage and starting worksheet row.');
 }
 const conditionValue=condition&&isScatterMeasurement(condition.col)?Number(options.condition.value):options.condition?.value;
 if(condition&&isScatterMeasurement(condition.col)&&(!options.condition.value.trim()||!Number.isFinite(conditionValue)))
  fail('Enter a numeric worksheet row condition.');
 const streams=new Map(),foundMarkers=new Set(),validStages=new Set();
 const wide=options.layout==='wide';
 for(let row=start;row<end;row++){
  if((row-start)%2048===0){
   onProgress?.(row-start,end-start);await yieldToEventLoop();
   if(signal?.aborted)throw new DataError('ABORTED',name+' calculation cancelled.');
  }
  if(reader.hidden(row))continue;
  const sourceRow=row+1,streamKey=read(row,group),marker=stageLabel(read(row,stage),stageType);
  let stream=streams.get(streamKey);
  if(!stream){
   if(streams.size>=100)fail('Select no more than 100 streams.');
   stream={label:group?String(streamKey??'Missing group'):'',stages:[],seen:new Set()};
   streams.set(streamKey,stream);
  }
  if(firstMarkers.has(marker))foundMarkers.add(marker);
  const id=read(row,subgroup);
  if(subgroup&&id===null)fail('Choose a subgroup ID for worksheet row '+sourceRow+'.');
  let phase=stream.stages.at(-1);
  if(!phase||stage&&(options.stageStart==='change'?phase.label!==marker:firstMarkers.has(marker)&&!stream.seen.has(marker))){
   const previous=phase?.groups.at(-1);
   if(!wide&&previous&&(subgroup?Object.is(previous.id,id):previous.rows<options.subgroupSize))
    fail('The stage starting at worksheet row '+sourceRow+' splits the subgroup starting at row '+previous.row+
     '. Start the stage at a subgroup boundary.');
   if(stream.stages.length>=100)fail('Select no more than 100 stages per stream.');
   phase={label:stage?marker:'All observations',startRow:sourceRow,groups:[]};
   stream.stages.push(phase);stream.seen.add(marker);
  }
  let bucket=phase.groups.at(-1);
  if(!bucket||wide||(subgroup?!Object.is(bucket.id,id):bucket.rows===options.subgroupSize)){
   bucket={row:sourceRow,id,rows:0,include:false,stamp:stamps.map(column=>String(read(row,column)??'')).join(' / '),
    series:Array.from({length:wide?1:measurements.length},()=>[])};
   phase.groups.push(bucket);
  }
  bucket.rows++;
  const found=inRanges(rows,sourceRow)||Boolean(condition&&conditionOps[options.condition.operator](read(row,condition),conditionValue));
  if(options.rowMode!=='all'&&(options.rowMode==='include'?!found:found))continue;
  bucket.include=true;
  for(const [index,column] of measurements.entries()){
   const raw=read(row,column);
   if(!Number.isFinite(raw)||validators[index](raw).state!=='valid')continue;
   if(options.boxCox!=='off'&&raw<=0)fail('Box-Cox requires positive values. Check worksheet row '+sourceRow+'.');
   bucket.series[wide?0:index].push({row:sourceRow,columnId:column.col.id,name:column.col.name,raw});
  }
 }
 for(const marker of firstMarkers)if(!foundMarkers.has(marker))fail('No worksheet stage matches “'+marker+'”.');
 const panels=[];
 for(const stream of streams.values()){
  let position=0,subgroupIndex=0;
  const labeledPhases=stream.stages.map(phase=>({...phase,groups:phase.groups.flatMap(bucket=>{
   subgroupIndex++;
   if(!bucket.include&&!options.leaveGaps)return [];
   position++;
   const estimate=bucket.include&&(options.estimateMode==='all'||
    (options.estimateMode==='include'?inRanges(baseline,subgroupIndex):!inRanges(baseline,subgroupIndex)));
   return [{...bucket,position,estimate,subgroupIndex}];
  })})).filter(phase=>phase.groups.length);
  if(baseline.some(([,last])=>last>subgroupIndex))fail('A baseline subgroup number exceeds the length of a selected stream.');
  for(const phase of labeledPhases){
   validStages.add(JSON.stringify([phase.label,null]));
   validStages.add(JSON.stringify([phase.label,phase.startRow]));
  }
  for(const [index,{col}] of (wide?measurements.slice(0,1):measurements).entries()){
   const phaseList=labeledPhases.map(phase=>({label:phase.label,startRow:phase.startRow,points:phase.groups.map(bucket=>({
    row:bucket.row,position:bucket.position,subgroup:String(bucket.id??bucket.subgroupIndex),
    stamp:bucket.stamp||String(bucket.id??bucket.subgroupIndex),estimate:bucket.estimate,members:bucket.series[index],raw:null,
   }))}));
   if(!phaseList.length)continue;
   const fit=options.boxCox==='auto'?pooledBoxCox(phaseList.flatMap(phase=>phase.points),options.roundLambda):null;
   const stages=phaseList.map(phase=>request.method===RUN_CHART?runChartStage(phase,stageOptions):
    finishStage(phase,stageOptions,fit,sChart,medianChart));
   panels.push({measurement:wide?'Subgroup measurements':col.name,columnId:col.id,unit:col.unit??'',group:stream.label,stages});
  }
 }
 for(const entry of [...stageOptions.stageHistorical,...stageOptions.stageLambda]){
  if(!validStages.has(JSON.stringify([entry.stage,entry.startRow??null])))fail('No chart stage matches “'+entry.stage+'” and its starting row.');
 }
 if(signal?.aborted)throw new DataError('ABORTED',name+' calculation cancelled.');
 onProgress?.(end-start,end-start);
 const warnings=[];
 if(!panels.length)warnings.push('NO_ELIGIBLE_OBSERVATIONS');
 const warningPrefix=medianChart?'MEDIAN_R':sChart?'XBAR_S':'XBAR_R';
 if(panels.some(panel=>panel.stages.some(phase=>phase.subgroupSizeWarning)))warnings.push(warningPrefix+'_ASSUMED_SUBGROUP_SIZE_SPREAD');
 if(panels.some(panel=>panel.stages.some(phase=>phase.extendedFallback)))warnings.push(warningPrefix+'_EXTENDED_LIMIT_FALLBACK');
 return {schemaVersion:1,request,result:{panels,stampLabels:stamps.length?stamps.map(({col})=>col.name):['Subgroup']},
  observations:{included:panels.reduce((total,panel)=>total+panel.stages.reduce((n,phase)=>n+phase.points.reduce((k,point)=>k+point.n,0),0),0)},
  warnings};
}
