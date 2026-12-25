import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {createSha256} from './sha256.mjs';
import {histogramEdges} from './profile-numeric.mjs';
import {isScatterCategory,isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {fitHistogramDistribution,histogramDistributionName} from './histogram-distribution-fit.mjs';
import {HISTOGRAM_SCALES} from './histogram-scale.mjs';

export const MAX_HISTOGRAM_GROUPS=12;
export const isHistogramCategory=column=>isScatterCategory(column)||['number','integer'].includes(column.type);
const fail=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
export function histogramCategoryKey(source,value){
 const digest=createSha256();
 digest.update(new TextEncoder().encode(JSON.stringify([source,value])));
 return digest.hex();
}
const validId=id=>typeof id==='string'&&id.length<=4096&&Boolean(id.trim());
const fields=(object,keys)=>checkFields(object,keys,'INVALID_STATISTICAL_REQUEST');

export function normalizeHistogramOptions({bins,grouping,scale,display,fit}){
 const options={bins};
 if(grouping!==undefined){
  if(grouping?.kind==='columns'){
   fields(grouping,['kind','columnIds']);
   const {columnIds}=grouping;
   if(!Array.isArray(columnIds)||columnIds.length<2||columnIds.length>MAX_HISTOGRAM_GROUPS||
      !Array.from(columnIds).every(validId)||new Set(columnIds).size!==columnIds.length)
    fail('Choose two to '+MAX_HISTOGRAM_GROUPS+' different measurement columns.');
   options.grouping={kind:'columns',columnIds:[...columnIds]};
  }else{
   fields(grouping,['kind','columnId']);
   if(grouping.kind!=='category'||!validId(grouping.columnId))fail('Choose a worksheet group column.');
   options.grouping={kind:'category',columnId:grouping.columnId};
  }
 }
 if(scale!==undefined&&!HISTOGRAM_SCALES.some(([value])=>value===scale))fail('Choose a supported histogram Y-axis scale.');
 if(display!==undefined&&!['overlay','side-by-side'].includes(display))fail('Choose overlay or side-by-side bars.');
 if(scale&&scale!=='count')options.scale=scale;
 if(options.grouping&&display==='overlay')options.display=display;
 if(fit!==undefined&&fit!=='none'&&fit!=='auto'&&!histogramDistributionName(fit))fail('Choose a supported histogram fit.');
 if(fit&&fit!=='none')options.fit=fit;
 return options;
}

export function histogramGroupColumns(dataset,request){
 const {columnId,datasetSchemaVersion}=request.source,{grouping}=request.options;
 const lookup=new Map(dataset.columns.map((column,index)=>[column.id,{column,index}]));
 const values=(grouping?.kind==='columns'?grouping.columnIds:[columnId]).map(id=>lookup.get(id));
 const category=grouping?.kind==='category'?lookup.get(grouping.columnId):null;
 if(dataset.schemaVersion!==datasetSchemaVersion||values.some(item=>!item||!isScatterMeasurement(item.column))||
    grouping?.kind==='category'&&(!category||!isHistogramCategory(category.column)||category.column.id===columnId))
  fail('Choose compatible measurement and group columns from this worksheet.','INVALID_STATISTICAL_MEASUREMENT');
 const unit=values[0].column.unit??null;
 if(values.some(item=>(item.column.unit??null)!==unit))
  fail('Choose measurement columns with the same units.','INVALID_STATISTICAL_MEASUREMENT');
 return {values,category,unit};
}

export function binIndex(edges,value){
 let lower=0,upper=edges.length-1;
 while(upper-lower>1){
  const mid=(lower+upper)>>>1;
  if(value<edges[mid])upper=mid;
  else lower=mid;
 }
 return lower;
}

// Fit-enabled requests retain eligible measurements for exact likelihoods.
export async function computeHistogramGroups(dataset,request,{signal,onProgress}){
 const {values,category,unit}=histogramGroupColumns(dataset,request);
 const {bins,fit,grouping}=request.options,reader=datasetReader(dataset);
 const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
 const total=reader.shownCount(start,end)*values.length;
 const excluded={missing:0,invalid:0,censored:0,unresolved:0,compatibleText:0,missingGroup:0};
 const groups=[],byLabel=new Map(),moments=new Map();
 const fitInputs=new Map();
 const addGroup=(label,key)=>{
  if(groups.length>=MAX_HISTOGRAM_GROUPS)
   fail('Choose a group column with at most '+MAX_HISTOGRAM_GROUPS+' groups.','STATISTICAL_RESOURCE_LIMIT');
  const group={key,label:String(label).slice(0,160),included:0,counts:[]};
  groups.push(group);moments.set(group,{count:0,mean:0,m2:0});
  return group;
 };
 const validate=({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
 const validateCategory=category?validate(category):null;
 const measurements=values.map(item=>({...item,check:validate(item),group:category?null:addGroup(item.column.name,histogramCategoryKey('column',item.column.id))}));
 let included=0,min=Infinity,max=-Infinity,scanned=0,lastYield=-Infinity;
 const checkpoint=async()=>{
  const now=performance.now();
  if(now-lastYield>=8){await yieldToEventLoop();lastYield=performance.now();onProgress?.(scanned,total*2);}
  if(signal?.aborted)fail('Histogram computation cancelled.','ABORTED');
 };
 let edges,fitScale;
 async function scan(tally){
  for(let row=start;row<end;row++){
   if(reader.hidden(row)){if((row-start)%2048===2047)await checkpoint();continue;}
   let rowGroup;
   if(category){
    const raw=reader.value(row,category.index);
    if(raw===null||raw===''||validateCategory(raw).state!=='valid'){
     if(!tally)excluded.missingGroup++;
    }else{
     rowGroup=byLabel.get(raw);
     if(!rowGroup){rowGroup=addGroup(raw,histogramCategoryKey(category.column.id,raw));byLabel.set(raw,rowGroup);}
    }
   }
   if(!category||rowGroup)for(const {index,check,group} of measurements){
    const value=reader.value(row,index),state=check(value).state,series=rowGroup??group;
    if(state==='valid'&&Number.isFinite(value)){
     if(tally){
      series.counts[binIndex(edges,value)]++;
      const moment=moments.get(series),normalized=value/fitScale,delta=normalized-moment.mean;
      if(fit)fitInputs.get(series)[moment.count]=value;
      moment.mean+=delta/++moment.count;
      moment.m2+=delta*(normalized-moment.mean);
     }
     else {series.included++;included++;min=Math.min(min,value);max=Math.max(max,value);}
    }else if(!tally)excluded[state==='valid'?'compatibleText':state]++;
   }
   scanned+=measurements.length;
   if((row-start)%2048===2047)await checkpoint();
  }
  await checkpoint();
 }
 await scan(false);
 edges=included?histogramEdges(min,max,included,bins):[];
 fitScale=Math.max(Math.abs(min),Math.abs(max))||1;
 const pooled=edges.slice(1).map((upper,index)=>({lower:edges[index],upper,count:0}));
 for(const group of groups){
  group.counts=Array(pooled.length).fill(0);
  if(fit)fitInputs.set(group,new Float64Array(group.included));
 }
 if(included)await scan(true);
 for(const group of groups){
  group.counts.forEach((count,index)=>{pooled[index].count+=count;});
  const {count,mean,m2}=moments.get(group);
  const center=mean*fitScale,deviation=count>1?Math.sqrt(Math.max(0,m2/(count-1)))*fitScale:0;
  group.normal=Number.isFinite(center)&&Number.isFinite(deviation)&&deviation>0?{mean:center,deviation}:null;
  if(fit){
   group.distributionFit=await fitHistogramDistribution(fitInputs.get(group),pooled,fit,checkpoint);
   fitInputs.delete(group);
  }
 }
 onProgress?.(total*2,total*2);
 const histogram=included?{method:min===max?'constant':bins===null?'sturges':'fixed-count',bins:pooled}:
  {method:null,bins:[],reason:'NO_ELIGIBLE_OBSERVATIONS'};
 const result={histogram,...(grouping?{groups}:{distributionFit:groups[0].distributionFit})};
 if(!grouping)delete excluded.missingGroup;
 return {unit,selection:{start,end},observations:{total,included,excluded},result};
}
