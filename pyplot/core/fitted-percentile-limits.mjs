import {distributionDefinition,logDensity,modelQuantile,probabilityScore} from './distribution-fit.mjs';
import {weibullPercentileBand} from './capability-weibull-band.mjs';

const critical=1.959963984540054;
const step=.001;

// Pointwise delta limits from Individual Distribution Identification.
// Use the log-percentile interval for positive families and shifted families
// with a nonnegative threshold. Minitab gives no limit formula for gamma.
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
  if(!definition||family==='gamma'||rows.some((row,i)=>i>0&&rows[i-1]===row))return null;
  const free=definition.parameters.filter(key=>model.fixed?.[key]===undefined);
  const n=values.length;
  if(!free.length||n<=free.length)return null;
  const {scale,threshold=0}=parameters;
  const logScale=definition.positive&&threshold>=0;
  if(family==='normal'||family==='lognormal'&&!free.includes('threshold')){
    return {method:'likelihood',limits(p){
      const z=probabilityScore(model,p),estimate=modelQuantile(model,p);
      const latentVariance=scale**2/n*((free.includes('location')?1:0)+(free.includes('scale')?z*z/2:0));
      const variance=family==='normal'?latentVariance:(estimate-threshold)**2*latentVariance;
      return percentileConfidenceLimits(estimate,variance,logScale);
    }};
  }
  if(family==='exponential'){
    // With an estimated threshold the sample minimum is independent of the
    // excess spacings. Their exact variances avoid differentiating at the support endpoint.
    const estimatedThreshold=free.includes('threshold'),estimatedScale=free.includes('scale');
    const thresholdVariance=estimatedThreshold?(scale/n)**2:0;
    const scaleVariance=estimatedScale?scale**2*(n-Number(estimatedThreshold))/n**2:0;
    return {method:'likelihood',limits(p){
      const score=-Math.log1p(-p);
      return percentileConfidenceLimits(threshold+scale*score,thresholdVariance+score**2*scaleVariance,logScale);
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
  return {method:'likelihood',limits(p){
    const estimate=modelQuantile(model,p),projected=[];
    for(const [i,[plus,minus]] of perturbations.entries()){
      let derivative=(modelQuantile(plus,p)-modelQuantile(minus,p))/(2*step);
      for(let j=0;j<i;j++)derivative-=factors[i][j]*projected[j];
      projected.push(derivative/factors[i][i]);
    }
    return percentileConfidenceLimits(estimate,projected.reduce((sum,value)=>sum+value*value,0),logScale);
  }};
}
