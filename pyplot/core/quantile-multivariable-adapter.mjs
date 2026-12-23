import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const MULTIVARIABLE_QUANTILE_ADAPTER=Object.freeze({
 id:'highs-quantile-lp-v1',packageVersion:'1.15.4',solverVersion:'1.15.1',solverRevision:'04024d7',
 maxRows:2000,maxTerms:16,maxRowQuantiles:14000,minQuantile:.001,maxQuantile:.999,
});
const code='INVALID_STATISTICAL_REQUEST';
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const norm=column=>Math.sqrt(dot(column,column));
const magnitude=column=>column.reduce((max,value)=>Math.max(max,Math.abs(value)),0);
const objectiveTolerance=2e-7;
const asset=new URL('../../vendor/highs-1.15.4/highs.mjs',import.meta.url);
let runtime;

function loadRuntime(){
 runtime??=import(asset.href).then(async({default:load})=>{
  const highs=await load();
  if(highs.version.string!==MULTIVARIABLE_QUANTILE_ADAPTER.solverVersion||
     highs.version.gitHash!==MULTIVARIABLE_QUANTILE_ADAPTER.solverRevision)
   throw new DataError('QUANTILE_RUNTIME_UNAVAILABLE','The quantile solver version does not match the qualified runtime.');
  return highs;
 }).catch(error=>{
  runtime=undefined;
  if(error instanceof DataError)throw error;
  throw new DataError('QUANTILE_RUNTIME_UNAVAILABLE','The local quantile solver could not load.');
 });
 return runtime;
}

function checkRank(columns){
 const basis=[];
 for(const original of columns){
  const candidate=original.slice(),initial=norm(original);
  for(let pass=0;pass<2;pass++)for(const vector of basis){
   const projection=dot(candidate,vector);
   for(let i=0;i<candidate.length;i++)candidate[i]-=projection*vector[i];
  }
  const remaining=norm(candidate);
  if(!(remaining>1e-9*initial))
   throw new DataError('QUANTILE_RANK_DEFICIENT','The model terms are linearly dependent at working precision.');
  basis.push(Float64Array.from(candidate,value=>value/remaining));
 }
}

export function validateMultivariableQuantileInput(input){
 checkFields(input,['design','response','quantiles'],code);
 const {design,response,quantiles}=input,limits=MULTIVARIABLE_QUANTILE_ADAPTER;
 if(!Array.isArray(design)||design.length<1||design.length>limits.maxTerms||
    !(response instanceof Float64Array)||!Array.isArray(quantiles)||quantiles.length<1||quantiles.length>24||
    Array.from(quantiles).some(value=>!Number.isFinite(value)||value<limits.minQuantile||value>limits.maxQuantile)||
    new Set(quantiles).size!==quantiles.length)
  throw new DataError(code,'Supply a typed numeric design and distinct quantiles from .001 through .999.');
 const n=response.length;
 if(n>limits.maxRows||n*quantiles.length>limits.maxRowQuantiles)
  throw new DataError('STATISTICAL_RESOURCE_LIMIT','The multivariable quantile request exceeds its qualified fit budget.');
 if(n<=design.length||response.some(value=>!Number.isFinite(value))||
    Array.from(design).some(column=>!(column instanceof Float64Array)||column.length!==n||column.some(value=>!Number.isFinite(value))))
  throw new DataError(code,'The response and design must be finite, aligned, and have more rows than terms.');
}

function makeDesign(design,response){
 const scales=design.map(magnitude),yScale=magnitude(response)||1;
 const columns=design.map((column,j)=>Float64Array.from(column,value=>value/(scales[j]||1)));
 checkRank(columns);
 const n=response.length,p=columns.length,numCols=p+2*n;
 const starts=new Int32Array(numCols+1),indices=new Int32Array((p+2)*n),values=new Float64Array(indices.length);
 let next=0;
 for(const [col,column] of columns.entries()){
  starts[col]=next;
  for(let i=0;i<n;i++)if(column[i]!==0){indices[next]=i;values[next++]=column[i];}
 }
 for(let j=0;j<2*n;j++){
  starts[p+j]=next;indices[next]=j%n;values[next++]=j<n?1:-1;
 }
 starts[numCols]=next;
 const scaledResponse=Float64Array.from(response,value=>value/yScale);
 const lower=new Float64Array(numCols);lower.fill(-Infinity,0,p);
 const upper=new Float64Array(numCols);upper.fill(Infinity);
 return {columns,scales,yScale,scaledResponse,p,n,lp:{
  numCols,numRows:n,colLower:lower,colUpper:upper,rowLower:scaledResponse,rowUpper:scaledResponse,
  matrix:{format:'csc',numRows:n,numCols,starts,indices:indices.subarray(0,next),values:values.subarray(0,next)},
 }};
}

function solve(highs,problem,q){
 const {columns,scales,yScale,scaledResponse,p,n,lp}=problem;
 const colCost=new Float64Array(lp.numCols);
 // Use the sum inside HiGHS to keep tail weights above its tiny-coefficient cutoff.
 colCost.fill(q,p,p+n);colCost.fill(1-q,p+n);
 return highs.withModel(model=>{
  model.options.set({output_flag:false,solver:'simplex',time_limit:3,
   primal_feasibility_tolerance:1e-9,dual_feasibility_tolerance:1e-9});
  model.passModel({...lp,colCost});
  const run=model.run();
  if(run.modelStatus!==highs.constants.modelStatus.optimal)
   return {q,reason:'The multivariable quantile solver did not reach an optimum.',solverStatus:run.modelStatus};
  const solution=model.getSolution().colValue;
  const beta=solution.slice(0,p),coefficients=Array.from(beta,(value,j)=>{
   if(value===0)return 0;
   const ratio=yScale/scales[j];
   return Number.isFinite(ratio)&&ratio>0?value*ratio:value*yScale/scales[j];
  });
  let loss=0;
  for(let i=0;i<n;i++){
   let fitted=0;
   for(let j=0;j<p;j++)fitted+=columns[j][i]*beta[j];
   const residual=scaledResponse[i]-fitted;
   loss+=Math.max(q*residual,(q-1)*residual);
  }
  const objective=model.getObjectiveValue();
  if(coefficients.some(value=>!Number.isFinite(value))||!Number.isFinite(loss*yScale)||
     !Number.isFinite(objective)||Math.abs(loss-objective)>objectiveTolerance*Math.max(1,Math.abs(objective))){
   return {q,reason:'The solver result failed its numeric consistency check.',solverStatus:run.modelStatus};
  }
  return {q,coefficients,meanLoss:loss/n*yScale,solverStatus:run.modelStatus};
 });
}

// Data preparation remains the responsibility of the pinned worksheet worker.
// The adapter receives complete numeric columns and never parses code or LP text.
export async function fitMultivariableQuantiles(input,{checkpoint=()=>{}}={}){
 validateMultivariableQuantileInput(input);
 const problem=makeDesign(input.design,input.response);
 const highs=await loadRuntime();
 const models=[];
 for(const q of [...input.quantiles].sort((a,b)=>a-b)){
  await checkpoint();
  models.push(solve(highs,problem,q));
 }
 return {adapter:MULTIVARIABLE_QUANTILE_ADAPTER.id,solver:highs.version.string,
  rows:problem.n,terms:problem.p,models};
}
