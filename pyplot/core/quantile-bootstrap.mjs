import {DataError} from './data-error.mjs';
import {fitMultivariableQuantiles,validateMultivariableQuantileInput} from './quantile-multivariable-adapter.mjs';
import {checkFields} from './validation-policy.mjs';

const method='pairs-percentile-v1';
const requestError='INVALID_STATISTICAL_REQUEST';
const maximumWork=2_000_000;

function randomGenerator(seed){
 let state=seed;
 return ()=>{
  state=(state+0x6d2b79f5)>>>0;
  let bits=Math.imul(state^(state>>>15),state|1);
  bits^=bits+Math.imul(bits^(bits>>>7),bits|61);
  return ((bits^(bits>>>14))>>>0)/0x100000000;
 };
}

function empiricalPercentile(sorted,probability){
 const position=(sorted.length-1)*probability;
 const lower=Math.floor(position),upper=Math.ceil(position),fraction=position-lower;
 return (1-fraction)*sorted[lower]+fraction*sorted[upper];
}

// Resample complete observations as pairs in the original design's coding and scale.
// A checkpoint lets a caller report completed draws and interrupt between solves.
export async function bootstrapQuantileCoefficients(input,options={},{signal,onProgress}={}){
 checkFields(options,['draws','confidence','seed'],requestError);
 const {draws=199,confidence=.95,seed=5489}=options;
 if(!Number.isSafeInteger(draws)||draws<199||draws>999||
    ![.9,.95,.99].includes(confidence)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||
    draws*(1-confidence)/2<4)
  throw new DataError(requestError,'Choose valid bootstrap settings with at least four draws in each confidence tail.');
 validateMultivariableQuantileInput(input);
 const {design,response,quantiles}=input;
 const rowCount=response.length;
 if(draws*rowCount*design.length*quantiles.length>maximumWork)
  throw new DataError('STATISTICAL_RESOURCE_LIMIT','This bootstrap exceeds its fit budget. Reduce draws, terms, quantiles or eligible rows.');
 const checkpoint=()=>{
  if(signal?.aborted)throw new DataError('ABORTED','Quantile bootstrap cancelled.');
 };
 checkpoint();
 const original=await fitMultivariableQuantiles(input,{checkpoint});
 const samples=original.models.map(model=>({
  model,estimates:design.map(()=>[]),singular:0,unsolved:0,
 }));
 const rng=randomGenerator(seed),indices=new Uint32Array(rowCount);
 const resampledDesign=design.map(()=>new Float64Array(rowCount)),resampledResponse=new Float64Array(rowCount);
 for(let draw=0;draw<draws&&samples.some(sample=>!sample.model.reason);draw++){
  checkpoint();
  for(let i=0;i<rowCount;i++)indices[i]=Math.floor(rng()*rowCount);
  for(const [j,column] of design.entries()){
   for(let i=0;i<rowCount;i++)resampledDesign[j][i]=column[indices[i]];
  }
  for(let i=0;i<rowCount;i++)resampledResponse[i]=response[indices[i]];
  try{
   const replicate=await fitMultivariableQuantiles({design:resampledDesign,response:resampledResponse,quantiles},{checkpoint});
   for(const [i,model] of replicate.models.entries()){
    const sample=samples[i];
    if(sample.model.reason)continue;
    if(model.reason){sample.unsolved++;continue;}
    for(const [term,value] of model.coefficients.entries())sample.estimates[term].push(value);
   }
  }catch(error){
   if(error.code!=='QUANTILE_RANK_DEFICIENT')throw error;
   for(const sample of samples)if(!sample.model.reason)sample.singular++;
  }
  onProgress?.({completed:draw+1,total:draws});
 }
 checkpoint();
 const tail=(1-confidence)/2;
 const models=samples.map(({model,estimates,singular,unsolved})=>{
  const successful=estimates[0].length;
  const counts={successful,singular,unsolved};
  if(model.reason)return {q:model.q,counts,intervals:null,reason:model.reason};
  if(successful<Math.ceil(.9*draws)||successful*tail<4)
   return {q:model.q,counts,intervals:null,reason:'Too few successful resamples for the requested confidence level.'};
  const intervals=estimates.map(values=>{
   values.sort((a,b)=>a-b);
   return {lower:empiricalPercentile(values,tail),upper:empiricalPercentile(values,1-tail)};
  });
  return {q:model.q,counts,intervals};
 });
 return {method,draws,confidence,seed,scope:'pointwise',coding:'original-design',models};
}
