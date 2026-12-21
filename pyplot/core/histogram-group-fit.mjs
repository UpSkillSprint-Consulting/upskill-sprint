import {plotlyBounds} from './chart-axis-bounds.mjs';
import {histogramDensityCurve,histogramDistributionName} from './histogram-distribution-fit.mjs';

export function histogramFit(group,bins,scale,window){
 let method,density,label;
 if(group.fit){
  if(group.fit.method!=='normal'||!group.normal)return null;
  const {mean,deviation}=group.normal,magnitude=Math.max(Math.abs(mean),deviation,
   Math.abs(bins[0]?.lower??0),Math.abs(bins.at(-1)?.upper??0));
  density={magnitude,parameters:[mean/magnitude,deviation/magnitude]};
  method=label='normal';
 }else{
  const fitted=group.distributionFit;
  if(!fitted?.density)return null;
  ({method,density}=fitted);
  label=histogramDistributionName(method);
 }
 const multiplier=scale==='percent'?100:scale==='proportion'||scale==='density'?1:group.included;
 const curve=histogramDensityCurve(method,density,bins,multiplier,scale==='density',window);
 return curve?{label,x:curve.map(point=>point[0]),values:curve.map(point=>point[1])}:null;
}

export function histogramAxes(formatting,ranges,combo=false){
 const axes=formatting?.axisBounds;
 const measurement=combo?axes?.value??formatting?.boxViolin?.range:axes?.x;
 return {
  measurement:plotlyBounds((ranges.manual?ranges.x:undefined)??measurement,ranges.manual?undefined:ranges.x),
  quantity:plotlyBounds((ranges.manual?ranges.y:undefined)??axes?.y,ranges.manual?undefined:ranges.y),
 };
}

export function histogramFitExtent(fits){
 let min=Infinity,max=-Infinity;
 for(const fit of fits)for(const value of fit.values){
  min=Math.min(min,value);max=Math.max(max,value);
 }
 return min<=max?[min,max]:null;
}

export function showHistogramFit(axis,extent){
 if(!axis.range||!extent)return axis;
 const [min,max]=axis.range;
 const [fitMin,fitMax]=extent;
 const paddedMax=fitMax*1.05;
 return {...axis,range:[
  min!==null?Math.min(min,fitMin):null,
  max!==null&&max<=fitMax?(Number.isFinite(paddedMax)?paddedMax:fitMax):max,
 ]};
}
