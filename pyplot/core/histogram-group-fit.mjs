import {histogramDensityCurve,histogramDistributionName} from './histogram-distribution-fit.mjs';

export function histogramFit(group,bins,scale){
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
 const curve=histogramDensityCurve(method,density,bins,multiplier,scale==='density');
 return curve?{label,x:curve.map(point=>point[0]),values:curve.map(point=>point[1])}:null;
}
