import {fitDistribution,inDistributionSupport,modelCdf,modelQuantile} from './distribution-fit.mjs';

export const DIAGNOSTIC_REPLICATES=199;
export const DIAGNOSTIC_DRAW_BUDGET=250000;
export const FIT_TESTS=Object.freeze({ad:'Anderson–Darling',ks:'Kolmogorov–Smirnov',cvm:'Cramér–von Mises'});

// This seeded generator makes repeated chart calculations reproducible.
export function distributionSampler(model){
  let seed=0x61e25b9d;
  const uniform=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return (seed+.5)/4294967296;
  };
  const normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
  const {family,parameters:{location,scale,shape,threshold=0}}=model;
  if(family==='normal')return ()=>location+scale*normal();
  if(family==='lognormal')return ()=>threshold+Math.exp(location+scale*normal());
  if(family==='gamma'){
    const d=(shape<1?shape+1:shape)-1/3,c=1/Math.sqrt(9*d);
    return ()=>{
      for(;;){
        const z=normal(),root=1+c*z;
        if(root<=0)continue;
        const v=root**3,u=uniform();
        if(Math.log(u)<z*z/2+d*(1-v+Math.log(v)))
          return threshold+scale*d*v*(shape<1?uniform()**(1/shape):1);
      }
    };
  }
  return ()=>modelQuantile(model,uniform());
}

function testStatistic(sample,model,test){
  const n=sample.length;
  let value=test==='cvm'?1/(12*n):0;
  for(let i=0;i<n;i++){
    if(!inDistributionSupport(model,sample[i]))return NaN;
    const cdf=modelCdf(model,sample[i]);
    if(test==='ks'){
      value=Math.max(value,(i+1)/n-cdf,cdf-i/n);
    }else if(test==='cvm'){
      value+=(cdf-(i+.5)/n)**2;
    }else{
      const p=Math.min(1-1e-15,Math.max(1e-15,cdf));
      value+=(2*i+1)*Math.log(p)+(2*n-2*i-1)*Math.log1p(-p);
    }
  }
  return test==='ad'?Math.max(0,-n-value/n):value;
}

export async function distributionDiagnostics(values,model,ad,{percentile,level,test='ad'},checkpoint){
  if(!model||ad===null)return {reason:'A valid fit and observations within its support are required.'};
  if(values.length*DIAGNOSTIC_REPLICATES>DIAGNOSTIC_DRAW_BUDGET)
    return {reason:'This group exceeds the diagnostic resampling budget.'};
  for(let i=1;i<values.length;i++){
    if(values[i]===values[i-1])return {reason:'Repeated measurements require a rounding model for a continuous goodness-of-fit test.'};
  }
  const observed=test==='ad'?ad:testStatistic(values,model,test);
  if(!Number.isFinite(observed))return {reason:'The goodness-of-fit statistic could not be calculated.'};
  const draw=distributionSampler(model),sample=new Float64Array(values.length),quantiles=[];
  let usable=0,exceeded=0;
  for(let replicate=0;replicate<DIAGNOSTIC_REPLICATES;replicate++){
    await checkpoint();
    for(let i=0;i<sample.length;i++)sample[i]=draw();
    sample.sort();
    if(!Number.isFinite(sample[0])||!Number.isFinite(sample.at(-1)))continue;
    const refit=model.historical?model:await fitDistribution(sample,model.id,checkpoint,model.fixed);
    if(refit.reason)continue;
    const statistic=testStatistic(sample,refit,test);
    if(!Number.isFinite(statistic))continue;
    usable++;
    if(statistic>=observed)exceeded++;
    if(percentile!=null&&!model.historical){
      const value=modelQuantile(refit,percentile/100);
      if(Number.isFinite(value))quantiles.push(value);
    }
  }
  if(usable<Math.ceil(.9*DIAGNOSTIC_REPLICATES))return {reason:'Too few simulated samples produced valid fits.',usable,replicates:DIAGNOSTIC_REPLICATES};
  const result={test,statistic:observed,pValue:(exceeded+1)/(usable+1),usable,replicates:DIAGNOSTIC_REPLICATES};
  if(percentile!=null&&!model.historical){
    if(quantiles.length<Math.ceil(.9*DIAGNOSTIC_REPLICATES)){
      result.intervalReason='Too few simulated percentiles were finite.';
    }else{
      quantiles.sort((a,b)=>a-b);
      const tail=(1-level)/2;
      const at=p=>{
        const index=p*(quantiles.length-1),lower=Math.floor(index),fraction=index-lower;
        return quantiles[lower]*(1-fraction)+quantiles[Math.ceil(index)]*fraction;
      };
      result.interval={low:at(tail),high:at(1-tail),level,percentile};
    }
  }
  return result;
}
