import {distributionRankPosition} from './probability-plotting-position.mjs';
import {distributionDefinition,fitDistribution,prepareDistributionSample,probabilityFitModel} from './distribution-fit.mjs';
import {candidateQuantile,fitAdditionalCandidate} from './distribution-fit-candidates.mjs';
import {distributionSampler} from './distribution-diagnostics.mjs';
import {likelihoodPercentileLimits} from './fitted-percentile-limits.mjs';

const replicates=399;
const drawBudget=2_000_000;

export async function probabilityPercentileEnvelope(model,values,rows,checkpoint){
  const analytic=likelihoodPercentileLimits(model,values,rows);
  if(analytic){
    const count=Math.min(65,values.length);
    const points=Array.from({length:count},(_,i)=>{
      const rank=Math.round(i*(values.length-1)/Math.max(1,count-1));
      const probability=distributionRankPosition(rank,rank+1,values.length);
      return {probability,x:candidateQuantile(model,probability),...analytic.limits(probability)};
    });
    if(points.length>1&&points.every(({x,lo,hi})=>[x,lo,hi].every(Number.isFinite)&&lo<=hi))
      return {points,method:analytic.method,thresholdConditional:analytic.thresholdConditional};
  }
  return fittedPercentileEnvelope(model,values,rows,checkpoint);
}

function percentile(sorted,p){
  const index=(sorted.length-1)*p,lo=Math.floor(index),fraction=index-lo;
  return sorted[lo]*(1-fraction)+sorted[Math.ceil(index)]*fraction;
}

// Refit the selected family for each draw. Fixed parameters are held fixed.
// Sampling whole worksheet rows preserves dependence between replicate measurements.
export async function fittedPercentileEnvelope(model,values,rows,checkpoint){
  if(model.historical)return {reason:'All fit parameters are fixed.'};
  const catalog=model.family==='catalog';
  const starts=[0];
  let maxRowSize=1;
  for(let i=1;i<=rows.length;i++)if(i===rows.length||rows[i]!==rows[i-1]){
    maxRowSize=Math.max(maxRowSize,i-starts.at(-1));
    starts.push(i);
  }
  const groupCount=starts.length-1,grouped=groupCount<values.length;
  const capacity=groupCount*maxRowSize;
  const free=catalog?model.parameters.values.length:
    distributionDefinition(model.id).parameters.filter(key=>model.fixed?.[key]===undefined).length;
  if(groupCount<=free+1)return {reason:'Too few independent worksheet rows to refit this distribution.'};
  if(capacity*replicates>drawBudget)return {reason:'The sample exceeds the fitted-percentile resampling budget.'};

  const count=Math.min(65,values.length);
  const slots=Array.from({length:count},(_,i)=>{
    const rank=Math.round(i*(values.length-1)/(count-1)),probability=distributionRankPosition(rank,rank+1,values.length);
    return {probability,x:candidateQuantile(model,probability),quantiles:[]};
  });
  const sample=new Float64Array(capacity);
  const draw=grouped||catalog?null:distributionSampler(model);
  const fixed=model.id==='gamma-3'&&model.probabilityFit?{...model.fixed,threshold:model.parameters.threshold}:model.fixed;
  let seed=0x68531ca7,usable=0;
  for(let replicate=0;replicate<replicates;replicate++){
    await checkpoint();
    let length=capacity;
    if(draw){
      for(let i=0;i<sample.length;i++)sample[i]=draw();
    }else{
      length=0;
      for(let row=0;row<groupCount;row++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const source=Math.floor(seed/4294967296*groupCount);
        for(let i=starts[source];i<starts[source+1];i++)sample[length++]=values[i];
      }
    }
    const sorted=sample.subarray(0,length).sort();
    if(!Number.isFinite(sorted[0])||!Number.isFinite(sorted.at(-1)))continue;
    let fit=catalog?await fitAdditionalCandidate(await prepareDistributionSample(sorted,checkpoint),model.id,checkpoint):
      await fitDistribution(sorted,model.id,checkpoint,fixed);
    if(fit.reason)continue;
    if(model.probabilityFit)fit=probabilityFitModel(fit,length);
    usable++;
    for(const slot of slots){
      const q=candidateQuantile(fit,slot.probability);
      if(Number.isFinite(q))slot.quantiles.push(q);
    }
  }
  if(usable<.9*replicates||slots.some(({x,quantiles})=>!Number.isFinite(x)||quantiles.length<.9*replicates))
    return {reason:'Too few bootstrap refits produced finite percentiles.',replicates,usable};
  const points=slots.map(({x,probability,quantiles})=>{
    quantiles.sort((a,b)=>a-b);
    return {x,probability,lo:percentile(quantiles,.025),hi:percentile(quantiles,.975)};
  });
  return {points,grouped,replicates,usable};
}
