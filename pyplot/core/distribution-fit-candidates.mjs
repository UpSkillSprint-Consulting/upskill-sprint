import {distributionDiagnostics} from './distribution-diagnostics.mjs';
import {createProbabilityModel,DISTRIBUTION_CATALOG,probabilityQuantile} from './probability-distributions.mjs';
import {distributionDefinition,inDistributionSupport,modelCdf,modelQuantile,probabilityScore,probabilityX,prepareDistributionSample} from './distribution-fit.mjs';

const closedForm=new Set(['uniform','laplace','bernoulli','poisson','geometric','integer-uniform']);
const numerical=new Set(['beta','chi-square','student-t','f','cauchy','triangular','binomial','negative-binomial']);
const discreteIds=new Set(['bernoulli','poisson','geometric','integer-uniform','binomial','negative-binomial']);
const catalog=new Map(DISTRIBUTION_CATALOG.map(item=>[item.id,item.label]));
export const fitComparisonCandidates=Object.freeze(DISTRIBUTION_CATALOG.map(item=>item.id));
export const fitCandidateName=id=>catalog.get(id);
const modelCache=new WeakMap();
function probabilityModel(model){
  let cached=modelCache.get(model);
  if(!cached){cached=createProbabilityModel(model.id,model.parameters.values);modelCache.set(model,cached);}
  return cached;
}
export const candidateCdf=(model,x)=>model.family==='catalog'?probabilityModel(model).cdf(x):modelCdf(model,x);
export const candidateQuantile=(model,p)=>model.family==='catalog'?probabilityQuantile(probabilityModel(model),p):modelQuantile(model,p);
const standardNormal={family:'normal',parameters:{location:0,scale:1}};
export const candidateScore=(model,p)=>probabilityScore(model.family==='catalog'?standardNormal:model,p);
export const candidateX=(model,x)=>model.family==='catalog'?x:probabilityX(model,x);
export const candidateSupport=(model,x)=>model.family==='catalog'?
  (!model.discrete||Number.isSafeInteger(x))&&x>=probabilityModel(model).low&&x<=probabilityModel(model).high:
  inDistributionSupport(model,x);

export async function fitAdditionalCandidate(prepared,id,checkpoint){
  const unavailable=reason=>({id,reason});
  if(!closedForm.has(id)&&!numerical.has(id)){
    return unavailable(id==='custom-discrete'?'Requires a user-supplied probability for each value.':
      id==='hypergeometric'?'Requires known population size and sampling design.':
      'Automatic parameter estimation is unavailable.');
  }
  const {n,min,max,magnitude,data,weights,mean}=prepared;
  const continuous=!discreteIds.has(id);
  if(!continuous){
    for(let i=0;i<data.length;i++){
      // The preparation scales observations. Recover the integer lattice within roundoff.
      const x=data[i]*magnitude;
      if(Math.abs(x-Math.round(x))>Math.min(.001,Math.abs(x)*Number.EPSILON*2)||
         !Number.isSafeInteger(Math.round(x)))return unavailable('Requires integer observations.');
      if(i%2048===2047)await checkpoint();
    }
    if(id==='bernoulli'&&(min<0||max>1)||['poisson','binomial','negative-binomial'].includes(id)&&min<0||id==='geometric'&&min<1)
      return unavailable('Observations are outside this distribution’s support.');
  }
  if(id==='beta'&&(min<=0||max>=1)||['chi-square','f'].includes(id)&&min<=0)
    return unavailable('Observations must lie strictly inside this distribution’s support.');
  if(min===max)return unavailable('All eligible observations are equal.');
  if(numerical.has(id))return fitNumericalCandidate(prepared,id,continuous,checkpoint);
  let values;
  if(id==='laplace'){
    let left,right,rank=0;
    for(let i=0;i<data.length;i++){
      rank+=weights[i];
      if(left===undefined&&rank>Math.floor((n-1)/2))left=data[i];
      if(rank>Math.floor(n/2)){right=data[i];break;}
      if(i%2048===2047)await checkpoint();
    }
    const center=(left+right)/2;
    let deviation=0;
    for(let i=0;i<data.length;i++){
      deviation+=Math.abs(data[i]-center)*(weights[i]/n);
      if(i%2048===2047)await checkpoint();
    }
    values=[center*magnitude,deviation*magnitude];
  }else if(id==='uniform'||id==='integer-uniform')values=[min,max];
  else if(id==='geometric')values=[1/(mean*magnitude)];
  else values=[mean*magnitude];
  const k=values.length;
  if(n<=k+1)return unavailable('Too few observations for this model.');
  if(min===max)return unavailable('All eligible observations are equal.');
  const definition={id,family:'catalog',parameters:{values},discrete:!continuous};
  try{
    const model=probabilityModel(definition);
    let logLikelihood=0;
    for(let i=0;i<data.length;i++){
      const x=data[i]*magnitude;
      logLikelihood+=weights[i]*Math.log(model.pdf(continuous?Math.max(min,Math.min(max,x)):Math.round(x)));
      if(i%2048===2047)await checkpoint();
    }
    const aicc=2*k-2*logLikelihood+2*k*(k+1)/(n-k-1);
    if(Number.isFinite(aicc))return {...definition,aicc,logLikelihood};
  }catch(error){
    if(!(error instanceof RangeError))throw error;
  }
  return unavailable('This fit is outside the supported numerical range.');
}

async function scoreCandidate(prepared,id,values,continuous,checkpoint){
  let model;
  try{model=createProbabilityModel(id,values);}
  catch(error){if(error instanceof RangeError)return -Infinity;throw error;}
  const {data,weights,magnitude,min,max}=prepared;
  let score=0;
  for(let i=0;i<data.length;i++){
    const x=Math.max(min,Math.min(max,data[i]*magnitude));
    const p=model.pdf(continuous?x:Math.round(x));
    if(!(p>0&&Number.isFinite(p)))return -Infinity;
    score+=weights[i]*Math.log(p);
    if(i%2048===2047)await checkpoint();
  }
  return Number.isFinite(score)?score:-Infinity;
}

async function fitNumericalCandidate(prepared,id,continuous,checkpoint){
  const {n,min,max,magnitude,mean,sd}=prepared;
  if(prepared.data.length>20000)return {id,reason:'This numerical fit supports up to 20,000 distinct observations.'};
  const average=mean*magnitude,spread=sd*magnitude,range=max-min;
  if(!Number.isFinite(range)||!Number.isFinite(spread)||n<4)return {id,reason:'Insufficient observations or variation for numerical fitting.'};
  const positive=value=>Math.exp(value);
  // Search in log space for positive parameters. Candidate-specific bounds
  // prevent numerical searches from reporting a boundary as a fitted MLE.
  const limits=[-10,13];
  const specs={
    beta:{start:[0,0],bounds:[limits,limits],decode:p=>p.map(positive)},
    'chi-square':{start:[Math.log(Math.max(.01,average))],bounds:[limits],decode:p=>p.map(positive)},
    'student-t':{start:[Math.log(5)],bounds:[limits],decode:p=>p.map(positive)},
    f:{start:[Math.log(5),Math.log(10)],bounds:[limits,limits],decode:p=>p.map(positive)},
    cauchy:{start:[0,0],bounds:[[-3,3],[-12,5]],decode:([center,scale])=>[average+center*range,spread*positive(scale)]},
    triangular:{start:[-4,0,-4],bounds:[[-18,2],[-9,9],[-18,2]],decode:([left,mode,right])=>
      [min-range*positive(left),min+range/(1+Math.exp(-mode)),max+range*positive(right)]},
    binomial:{start:[Math.log(Math.max(1,max*.2))],bounds:[[-4,Math.log(1e7)]],decode:([size])=>{
      const trials=Math.min(1e7,max+Math.round(positive(size)));
      return [trials,Math.min(1,average/trials)];
    }},
    'negative-binomial':{start:[Math.log(5)],bounds:[[-4,Math.log(1e7)]],decode:([size])=>{
      const count=Math.min(1e7,Math.max(1,Math.round(positive(size))));
      return [count,count/(count+average)];
    }},
  };
  const {start,bounds,decode}=specs[id],k=continuous?start.length:2;
  if(n<=k+1)return {id,reason:'Too few observations for this model.'};
  let position=start.map((value,i)=>Math.max(bounds[i][0],Math.min(bounds[i][1],value)));
  let likelihood=await scoreCandidate(prepared,id,decode(position),continuous,checkpoint);
  let step=2;
  for(let iteration=0;iteration<44&&step>1e-4;iteration++){
    await checkpoint();
    let improved=false;
    for(let i=0;i<position.length;i++){
      const origin=position[i];
      for(const direction of [-1,1]){
        const next=position.slice(),[lower,upper]=bounds[i];
        next[i]=Math.max(lower,Math.min(upper,origin+direction*step));
        if(next[i]===position[i])continue;
        const score=await scoreCandidate(prepared,id,decode(next),continuous,checkpoint);
        if(score>likelihood+1e-9){position=next;likelihood=score;improved=true;}
      }
    }
    if(!improved)step/=2;
  }
  const values=decode(position);
  if(id==='binomial'||id==='negative-binomial'){
    // Check neighboring integer shape values after the log-space search.
    const lower=Math.max(id==='binomial'?max:1,values[0]-8),upper=Math.min(1e7,values[0]+8);
    for(let count=lower;count<=upper;count++){
      const guess=[count,id==='binomial'?average/count:count/(count+average)];
      const score=await scoreCandidate(prepared,id,guess,continuous,checkpoint);
      if(score>likelihood+1e-9){values[0]=guess[0];values[1]=guess[1];likelihood=score;}
    }
  }
  const boundary=position.some((value,i)=>bounds[i].some(edge=>Math.abs(value-edge)<1e-5));
  if(!Number.isFinite(likelihood)||step>1e-4||boundary&&id!=='binomial'&&id!=='negative-binomial'||
     !continuous&&values[0]===1e7)return {id,reason:'No stable interior maximum was found within the numerical search range.'};
  return {id,family:'catalog',parameters:{values},discrete:!continuous,logLikelihood:likelihood,
    aicc:2*k-2*likelihood+2*k*(k+1)/(n-k-1)};
}
export async function describeCandidate(values,model,checkpoint){
  if(model.reason||model.discrete)return model;
  const n=values.length;
  let statistic=0;
  for(let i=0;i<n;i++){
    if(!candidateSupport(model,values[i]))return model;
    const cdf=candidateCdf(model,values[i]);
    if(!Number.isFinite(cdf))return model;
    const p=Math.min(1-1e-15,Math.max(1e-15,cdf));
    statistic+=(2*i+1)*Math.log(p)+(2*n-2*i-1)*Math.log1p(-p);
    if(i%2048===2047)await checkpoint();
  }
  return {...model,ad:Math.max(0,-n-statistic/n)};
}

export function candidateComparisonSets(ranking){
  return [ranking.filter(item=>!item.reason&&!item.discrete),ranking.filter(item=>!item.reason&&item.discrete)];
}



async function discreteKs(values,model,checkpoint){
  let maximum=0;
  for(let start=0;start<values.length;){
    const x=values[start];
    let end=start+1;
    while(end<values.length&&values[end]===x)end++;
    const lower=candidateCdf(model,x-1),upper=candidateCdf(model,x);
    if(!Number.isFinite(lower)||!Number.isFinite(upper))return NaN;
    maximum=Math.max(maximum,Math.abs(start/values.length-lower),Math.abs(end/values.length-upper));
    if(Math.floor(start/2048)!==Math.floor(end/2048))await checkpoint();
    start=end;
  }
  return maximum;
}

export async function compareCandidateGoodnessOfFit(values,model,checkpoint){
  if(distributionDefinition(model.id))return distributionDiagnostics(values,model,model.ad??null,{level:.95,test:'ad'},checkpoint);
  const test=model.discrete?'ks':'ad',replicates=99;
  if(values.length*replicates>100000||numerical.has(model.id)&&values.length>400)
    return {test,reason:'This group exceeds the goodness-of-fit resampling budget.'};
  if(!model.discrete&&values.some((value,index)=>index>0&&value===values[index-1]))
    return {test,reason:'Repeated measurements require a rounding model for a continuous goodness-of-fit test.'};
  const statistic=model.discrete?await discreteKs(values,model,checkpoint):model.ad;
  if(!Number.isFinite(statistic))return {test,reason:'A goodness-of-fit statistic is unavailable.'};
  const sample=new Float64Array(values.length);
  let seed=0x736ff749,usable=0,exceeded=0;
  for(let run=0;run<replicates;run++){
    await checkpoint();
    for(let i=0;i<sample.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      sample[i]=candidateQuantile(model,(seed+.5)/4294967296);
    }
    sample.sort();
    if(!Number.isFinite(sample[0])||!Number.isFinite(sample.at(-1)))continue;
    const fit=await fitAdditionalCandidate(await prepareDistributionSample(sample,checkpoint),model.id,checkpoint);
    if(fit.reason)continue;
    const candidate=model.discrete?await discreteKs(sample,fit,checkpoint):(await describeCandidate(sample,fit,checkpoint)).ad;
    if(!Number.isFinite(candidate))continue;
    usable++;
    if(candidate>=statistic-1e-12)exceeded++;
  }
  return usable>=Math.ceil(.9*replicates)?{test,statistic,usable,replicates,pValue:(exceeded+1)/(usable+1)}:
    {test,reason:'Too few bootstrap samples produced valid fits.',usable,replicates};
}
