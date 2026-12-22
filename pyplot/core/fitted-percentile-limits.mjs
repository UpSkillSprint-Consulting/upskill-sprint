import {distributionDefinition,logDensity,modelQuantile,probabilityScore} from './distribution-fit.mjs';
import {weibullPercentileBand} from './capability-weibull-band.mjs';

const critical=1.959963984540054;
const step=.001;

// Pointwise delta limits from Individual Distribution Identification.
// Use the log-percentile interval for positive families and shifted families
// with a nonnegative threshold. The published Gamma example uses linear bounds.
export function percentileConfidenceLimits(estimate,variance,logScale){
  const margin=critical*Math.sqrt(variance);
  if(!logScale)return {lo:estimate-margin,hi:estimate+margin};
  const center=Math.log(estimate),halfWidth=margin/estimate;
  return {lo:Math.exp(center-halfWidth),hi:Math.exp(center+halfWidth)};
}

export function likelihoodPercentileLimits(model,values,rows){
  if(model.historical)return null;
  if(model.id==='weibull'){
    const result=weibullPercentileBand(model,values,rows);
    return result.limits?{...result,method:result.clustered?'row-adjusted likelihood':'likelihood'}:null;
  }
  const definition=distributionDefinition(model.id),{family,parameters}=model;
  if(!definition||rows.some((row,i)=>i>0&&rows[i-1]===row))return null;
  // The threshold is held fixed when its uncertainty cannot be estimated
  // regularly, as in the published shifted exponential and gamma examples.
  const thresholdConditional=['exponential-2','gamma-3'].includes(model.id)&&model.fixed?.threshold===undefined;
  const free=definition.parameters.filter(key=>model.fixed?.[key]===undefined&&!(thresholdConditional&&key==='threshold'));
  const n=values.length;
  if(!free.length||n<=free.length)return null;
  const {scale,threshold=0}=parameters;
  const logScale=definition.positive&&family!=='gamma'&&threshold>=0;
  const limitsFor=(estimate,variance)=>{
    const bounds=percentileConfidenceLimits(estimate,variance,logScale);
    return definition.positive?{...bounds,lo:Math.max(threshold,bounds.lo)}:bounds;
  };
  if(family==='normal'||family==='lognormal'&&!free.includes('threshold')){
    return {method:'likelihood',limits(p){
      const z=probabilityScore(model,p),estimate=modelQuantile(model,p);
      const latentVariance=scale**2/n*((free.includes('location')?1:0)+(free.includes('scale')?z*z/2:0));
      const variance=family==='normal'?latentVariance:(estimate-threshold)**2*latentVariance;
      return limitsFor(estimate,variance);
    }};
  }
  if(family==='exponential'){
    return {method:'likelihood',thresholdConditional,limits(p){
      const score=-Math.log1p(-p);
      return limitsFor(threshold+scale*score,(score*scale)**2/n);
    }};
  }
  const thresholdGap=free.includes('threshold')?values.reduce((min,x)=>Math.min(min,x),Infinity)-threshold:0;
  if(free.includes('threshold')&&!(thresholdGap>0))return null;
  const modelAt=offsets=>({...model,parameters:{...parameters,...Object.fromEntries(free.map((key,i)=>{
    const offset=offsets[i],value=parameters[key];
    if(key==='shape'||key==='scale')return [key,value*Math.exp(offset)];
    const unit=key==='threshold'?thresholdGap:scale;
    return [key,value+unit*offset];
  }))}});
  const at=(i,j,first,second=0)=>modelAt(free.map((_,k)=>k===i?first:k===j?second:0));
  const density=fit=>logDensity(family,fit.parameters);
  const baseline=density(model);
  const perturbations=free.map((_,i)=>[at(i,-1,step),at(i,-1,-step)]);
  const curvature=(i,j)=>{
    const [plus,minus]=perturbations[i].map(density);
    let terms;
    if(i!==j)terms=[[step,step],[step,-step],[-step,step],[-step,-step]]
      .map(([a,b])=>density(at(i,j,a,b)));
    let sum=0;
    for(const x of values){
      sum+=i===j?(baseline(x)-plus(x))+(baseline(x)-minus(x)):
        (terms[1](x)-terms[0](x))+(terms[2](x)-terms[3](x));
    }
    return sum/(step*step*(i===j?1:4));
  };
  // Solve against the Cholesky factors of the observed information.
  const factors=free.map(()=>free.map(()=>0));
  for(let i=0;i<free.length;i++)for(let j=0;j<=i;j++){
    let entry=curvature(i,j);
    for(let k=0;k<j;k++)entry-=factors[i][k]*factors[j][k];
    if(!Number.isFinite(entry)||i===j&&!(entry>1e-10))return null;
    factors[i][j]=i===j?Math.sqrt(entry):entry/factors[j][j];
  }
  return {method:'likelihood',thresholdConditional,limits(p){
    const estimate=modelQuantile(model,p),projected=[];
    for(const [i,[plus,minus]] of perturbations.entries()){
      let derivative=(modelQuantile(plus,p)-modelQuantile(minus,p))/(2*step);
      for(let j=0;j<i;j++)derivative-=factors[i][j]*projected[j];
      projected.push(derivative/factors[i][i]);
    }
    return limitsFor(estimate,projected.reduce((sum,value)=>sum+value*value,0));
  }};
}
