import {normalCdf} from './scatter-marginal-distributions.mjs';

export const HISTOGRAM_DISTRIBUTIONS=Object.freeze([
 ['normal','Normal'],['weibull','Weibull'],['lognormal','Lognormal'],
 ['gamma','Gamma'],['exponential','Exponential'],['laplace','Laplace'],
]);

export const histogramDistributionName=method=>HISTOGRAM_DISTRIBUTIONS.find(([key])=>key===method)?.[1];
export const HISTOGRAM_FIT_CHOICES=[['none','None'],['auto','Auto fit'],...HISTOGRAM_DISTRIBUTIONS];
const LOG_SQRT_2PI=Math.log(2*Math.PI)/2;

function logGamma(value){
 if(value<.5)return Math.log(Math.PI/Math.sin(Math.PI*value))-logGamma(1-value);
 const z=value-1,t=z+7.5;
 const coefficients=[676.5203681218851,-1259.1392167224028,771.3234287776531,-176.6150291621406,
  12.507343278686905,-.13857109526572012,9.984369578019572e-6,1.5056327351493116e-7];
 const sum=coefficients.reduce((total,coefficient,i)=>total+coefficient/(z+i+1),.9999999999998099);
 return LOG_SQRT_2PI+(z+.5)*Math.log(t)-t+Math.log(sum);
}

function digamma(value){
 let correction=0;
 while(value<8){correction-=1/value;value++;}
 const inverse=1/value,square=inverse*inverse;
 return correction+Math.log(value)-inverse/2-square*(1/12-square*(1/120-square/252));
}

function gammaCdf(shape,x){
 if(x<=0)return 0;
 if(!Number.isFinite(x))return 1;
 const factor=Math.exp(shape*Math.log(x)-x-logGamma(shape));
 if(x<shape+1){
  let term=1/shape,sum=term;
  for(let i=1;i<=4096;i++){
   term*=x/(shape+i);sum+=term;
   if(term<=sum*1e-13)return factor*sum;
  }
 }else{
  const tiny=1e-300;
  let b=x+1-shape,c=1/tiny,d=1/b,h=d;
  for(let i=1;i<=4096;i++){
   const a=i*(shape-i);
   b+=2;
   d=a*d+b;c=b+a/c;
   if(Math.abs(d)<tiny)d=tiny;
   if(Math.abs(c)<tiny)c=tiny;
   d=1/d;
   const delta=d*c;
   h*=delta;
   if(Math.abs(delta-1)<1e-13)return 1-factor*h;
  }
 }
 return NaN;
}

function bracketedShape(score){
 let low=.0001,high=1e6;
 if(!(score(low)>0&&score(high)<0))return null;
 for(let i=0;i<44;i++){
  const middle=Math.sqrt(low*high);
  if(score(middle)>0)low=middle;else high=middle;
 }
 return Math.sqrt(low*high);
}

async function weibullModel(logs,maxLog,meanLog,checkpoint){
 let low=.0001,high=1e6;
 async function weighted(shape){
  let weights=0,weightedLog=0;
  for(let i=0;i<logs.length;i++){
   const delta=logs[i]-maxLog,weight=Math.exp(shape*delta);
   weights+=weight;weightedLog+=weight*delta;
   if(i%8192===8191)await checkpoint();
  }
  return {score:1/shape+meanLog-maxLog-weightedLog/weights,logMeanWeight:Math.log(weights/logs.length)};
 }
 if(!((await weighted(low)).score>0&&(await weighted(high)).score<0))return null;
 for(let i=0;i<32;i++){
  const middle=Math.sqrt(low*high);
  if((await weighted(middle)).score>0)low=middle;else high=middle;
  await checkpoint();
 }
 const shape=Math.sqrt(low*high);
 const {logMeanWeight}=await weighted(shape);
 const logScale=maxLog+logMeanWeight/shape;
 return {parameters:2,logLikelihood:logs.length*(Math.log(shape)-meanLog+shape*(meanLog-logScale)-1),
  cdf:x=>x<=0?0:-Math.expm1(-Math.exp(shape*(Math.log(x)-logScale)))};
}

// Candidate likelihoods use the same rescaled observations. The common
// change-of-units term cancels in every AICc difference.
export async function fitHistogramDistribution(values,bins,choice,checkpoint=async()=>{}){
 const n=values.length;
 if(n<(choice==='auto'?5:4))return null;
 let magnitude=0,min=Infinity,max=-Infinity;
 for(let i=0;i<n;i++){
  const value=values[i];
  magnitude=Math.max(magnitude,Math.abs(value));min=Math.min(min,value);max=Math.max(max,value);
  if(i%8192===8191)await checkpoint();
 }
 if(min===max)return null;
 const eligiblePositive=min>0&&min/magnitude>0;
 const wants=method=>choice==='auto'||choice===method;
 const logs=eligiblePositive&&wants('weibull')?new Float64Array(n):null;
 let mean=0,m2=0,meanLog=0,m2Log=0;
 for(let i=0;i<n;i++){
  const x=values[i]/magnitude,delta=x-mean;
  mean+=delta/(i+1);m2+=delta*(x-mean);
  if(eligiblePositive){
   const log=Math.log(x),difference=log-meanLog;
   meanLog+=difference/(i+1);m2Log+=difference*(log-meanLog);
   if(logs)logs[i]=log;
  }
  if(i%8192===8191)await checkpoint();
 }
 const candidates=[];
 function add(method,model){
  if(!model)return;
  const {parameters:k,logLikelihood,cdf}=model;
  const score=-2*logLikelihood+2*k+2*k*(k+1)/(n-k-1);
  if(!Number.isFinite(score))return;
  const probabilities=bins.map(({lower,upper})=>Math.max(0,Math.min(1,cdf(upper/magnitude)-cdf(lower/magnitude))));
  if(probabilities.every(Number.isFinite))candidates.push({method,score,probabilities});
 }
 if(wants('normal')&&m2>0){
  const sd=Math.sqrt(m2/n);
  add('normal',{parameters:2,logLikelihood:-n*(LOG_SQRT_2PI+Math.log(sd)+.5),cdf:x=>normalCdf((x-mean)/sd)});
 }
 if(eligiblePositive){
  if(wants('weibull'))add('weibull',await weibullModel(logs,Math.log(max/magnitude),meanLog,checkpoint));
  if(wants('lognormal')&&m2Log>0){
   const sd=Math.sqrt(m2Log/n);
   add('lognormal',{parameters:2,logLikelihood:-n*(LOG_SQRT_2PI+Math.log(sd)+.5+meanLog),
    cdf:x=>x<=0?0:normalCdf((Math.log(x)-meanLog)/sd)});
  }
  if(wants('gamma')){
   const logGap=Math.log(mean)-meanLog;
   const shape=bracketedShape(k=>Math.log(k)-digamma(k)-logGap);
   if(shape){
    const scale=mean/shape;
    add('gamma',{parameters:2,logLikelihood:n*((shape-1)*meanLog-shape-logGamma(shape)-shape*Math.log(scale)),
     cdf:x=>gammaCdf(shape,x/scale)});
   }
  }
  if(wants('exponential'))add('exponential',{parameters:1,logLikelihood:-n*(Math.log(mean)+1),
   cdf:x=>x<=0?0:-Math.expm1(-x/mean)});
 }
 if(wants('laplace')){
  values.sort();
  const median=(values[(n-1)>>>1]/magnitude+values[n>>>1]/magnitude)/2;
  let distance=0;
  for(let i=0;i<n;i++){
   distance+=Math.abs(values[i]/magnitude-median);
   if(i%8192===8191)await checkpoint();
  }
  const scale=distance/n;
  if(scale>0)add('laplace',{parameters:2,logLikelihood:-n*(Math.log(2*scale)+1),
   cdf:x=>x<median?.5*Math.exp((x-median)/scale):1-.5*Math.exp((median-x)/scale)});
 }
 candidates.sort((a,b)=>a.score-b.score);
 if(!candidates.length)return null;
 const {method,score,probabilities}=candidates[0];
 return {method,probabilities,ranking:candidates.map(candidate=>({method:candidate.method,delta:candidate.score-score}))};
}
