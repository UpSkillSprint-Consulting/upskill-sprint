import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {fitHistogramDistribution} from './histogram-distribution-fit.mjs';
import {binIndex,histogramCategoryKey,MAX_HISTOGRAM_GROUPS,normalizeHistogramOptions} from './histogram-groups.mjs';
import {histogramEdges} from './profile-numeric.mjs';
import {checkFields} from './validation-policy.mjs';

export const BOX_HISTOGRAM='box-histogram';
export const BOX_HISTOGRAM_NAME='Box Plot + Histogram';
export const boxHistogramGroup=({primary,secondary})=>secondary??primary;

export function normalizeBoxHistogramOptions(input,column){
 const code='INVALID_STATISTICAL_REQUEST';
 if(!input||typeof input!=='object'||Array.isArray(input))throw new DataError(code,'Choose valid Box Plot + Histogram settings.');
 const {histogram={},...box}=input;
 checkFields(histogram,['bins','scale','display','fit','panelTitle','boxShare'],code);
 const {bins=null,display='overlay',panelTitle='',boxShare=24}=histogram;
 if(bins!==null&&(!Number.isInteger(bins)||bins<1||bins>80))throw new DataError(code,'Choose 1 to 80 histogram bins or leave blank for automatic bins.');
 if(!['overlay','side-by-side'].includes(display))throw new DataError(code,'Choose overlay or side-by-side bars.');
 if(typeof panelTitle!=='string'||panelTitle.length>80||/[<>]/.test(panelTitle)||!Number.isInteger(boxShare)||boxShare<15||boxShare>55)
  throw new DataError(code,'Enter a plain histogram title and a box panel size from 15 to 55 percent.');
 return {...normalizeBoxPlotOptions({orientation:'horizontal',...box},column),
  histogram:{...normalizeHistogramOptions(histogram),bins,display,panelTitle:panelTitle.trim(),boxShare}};
}

export function computeBoxHistogram(dataset,request,control){
 const {bins,fit}=request.options.histogram;
 return computeBoxPlot(dataset,request,control,undefined,async({records,checkpoint})=>{
  const byKey=new Map();
  let min=Infinity,max=-Infinity,total=0;
  for(const record of records.values()){
   if(!record.values.length)continue;
   const group=boxHistogramGroup(record);
   if(!byKey.has(group.key))byKey.set(group.key,{group,parts:[],included:0});
   const entry=byKey.get(group.key);
   entry.parts.push(record.values);
   entry.included+=record.values.length;
   total+=record.values.length;
   for(let i=0;i<record.values.length;i++){
    min=Math.min(min,record.values[i]);max=Math.max(max,record.values[i]);
    if(i%2048===2047)await checkpoint();
   }
  }
  if(byKey.size>MAX_HISTOGRAM_GROUPS)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Choose up to '+MAX_HISTOGRAM_GROUPS+' histogram groups.');
  const edges=total?histogramEdges(min,max,total,bins):[];
  const sharedBins=edges.slice(1).map((upper,index)=>({lower:edges[index],upper,count:0}));
  const magnitude=Math.max(Math.abs(min),Math.abs(max))||1;
  const groups=[];
  for(const {group,parts,included} of byKey.values()){
   const counts=Array(sharedBins.length).fill(0),values=fit?new Float64Array(included):null;
   let n=0,mean=0,m2=0;
   for(const part of parts)for(const value of part){
    const i=binIndex(edges,value);
    counts[i]++;sharedBins[i].count++;
    const scaled=value/magnitude,delta=scaled-mean;
    if(values)values[n]=value;
    mean+=delta/++n;m2+=delta*(scaled-mean);
    if(n%2048===0)await checkpoint();
   }
   const center=mean*magnitude,deviation=n>1?Math.sqrt(Math.max(0,m2/(n-1)))*magnitude:0;
   const normal=Number.isFinite(center)&&Number.isFinite(deviation)&&deviation>0?{mean:center,deviation}:null;
   groups.push({key:histogramCategoryKey(BOX_HISTOGRAM,group.key),boxKey:group.key,label:group.label,included,counts,normal,
    ...(values?{distributionFit:await fitHistogramDistribution(values,sharedBins,fit,checkpoint)}:{})});
   await checkpoint();
  }
  return {histogram:{bins:sharedBins},groups};
 });
}
