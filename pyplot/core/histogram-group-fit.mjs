import {histogramBarHeight} from './histogram-groups.mjs';

// Standard normal CDF approximation. Use symmetry to avoid subtracting
// nearly identical probabilities in the right tail.
function lowerTail(z){
 const x=Math.abs(z),t=1/(1+.2316419*x);
 return .3989422804014327*Math.exp(-x*x/2)*t*
  (.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
}

export function histogramNormalFit(group,bins,scale){
 if(group.fit?.method!=='normal'||!group.normal||!bins.length)return null;
 const {mean,deviation}=group.normal;
 const standardized=value=>{
  const delta=value-mean;
  return Number.isFinite(delta)?delta/deviation:value/deviation-mean/deviation;
 };
 return bins.map(({lower,upper})=>{
  const a=standardized(lower),b=standardized(upper);
  const left=lowerTail(a),right=lowerTail(b);
  const probability=a>=0?left-right:b<=0?right-left:1-left-right;
  return histogramBarHeight(Math.max(0,probability)*group.included,group.included,scale);
 });
}
