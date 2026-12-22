import {normalCdf} from './scatter-marginal-distributions.mjs';

export const HISTOGRAM_DISTRIBUTIONS=Object.freeze([
 ['normal','Normal'],['weibull','Weibull'],['lognormal','Lognormal'],
 ['gamma','Gamma'],['exponential','Exponential'],['laplace','Laplace'],
]);

export const histogramDistributionName=method=>HISTOGRAM_DISTRIBUTIONS.find(([key])=>key===method)?.[1];
export const HISTOGRAM_FIT_CHOICES=[['none','None'],['auto','Auto fit'],...HISTOGRAM_DISTRIBUTIONS];
const LOG_SQRT_2PI=Math.log(2*Math.PI)/2;

export function logGamma(value){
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

export function gammaShapeFromLogGap(logGap){
 return bracketedShape(shape=>Math.log(shape)-digamma(shape)-logGap);
}

export function gammaCdf(shape,x,upper=false){
 if(x<=0)return upper?1:0;
 if(!Number.isFinite(x))return upper?0:1;
 const factor=Math.exp(shape*Math.log(x)-x-logGamma(shape));
 if(x<shape+1){
  let term=1/shape,sum=term;
  for(let i=1;i<=4096;i++){
   term*=x/(shape+i);sum+=term;
   if(term<=sum*1e-13)return upper?1-factor*sum:factor*sum;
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
   if(Math.abs(delta-1)<1e-13)return upper?factor*h:1-factor*h;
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
 return {parameters:[shape,logScale],logLikelihood:logs.length*(Math.log(shape)-meanLog+shape*(meanLog-logScale)-1),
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
  const {parameters,logLikelihood,cdf}=model,k=parameters.length;
  const score=-2*logLikelihood+2*k+2*k*(k+1)/(n-k-1);
  if(!Number.isFinite(score))return;
  const probabilities=bins.map(({lower,upper})=>Math.max(0,Math.min(1,cdf(upper/magnitude)-cdf(lower/magnitude))));
  if(probabilities.every(Number.isFinite))candidates.push({method,score,probabilities,parameters});
 }
 if(wants('normal')&&m2>0){
  const sd=Math.sqrt(m2/n);
  add('normal',{parameters:[mean,sd],logLikelihood:-n*(LOG_SQRT_2PI+Math.log(sd)+.5),cdf:x=>normalCdf((x-mean)/sd)});
 }
 if(eligiblePositive){
  if(wants('weibull'))add('weibull',await weibullModel(logs,Math.log(max/magnitude),meanLog,checkpoint));
  if(wants('lognormal')&&m2Log>0){
   const sd=Math.sqrt(m2Log/n);
   add('lognormal',{parameters:[meanLog,sd],logLikelihood:-n*(LOG_SQRT_2PI+Math.log(sd)+.5+meanLog),
    cdf:x=>x<=0?0:normalCdf((Math.log(x)-meanLog)/sd)});
  }
  if(wants('gamma')){
   const logGap=Math.log(mean)-meanLog;
   const shape=gammaShapeFromLogGap(logGap);
   if(shape){
    const scale=mean/shape;
    add('gamma',{parameters:[shape,scale],logLikelihood:n*((shape-1)*meanLog-shape-logGamma(shape)-shape*Math.log(scale)),
     cdf:x=>gammaCdf(shape,x/scale)});
   }
  }
  if(wants('exponential'))add('exponential',{parameters:[mean],logLikelihood:-n*(Math.log(mean)+1),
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
  if(scale>0)add('laplace',{parameters:[median,scale],logLikelihood:-n*(Math.log(2*scale)+1),
   cdf:x=>x<median?.5*Math.exp((x-median)/scale):1-.5*Math.exp((median-x)/scale)});
 }
 candidates.sort((a,b)=>a.score-b.score);
 if(!candidates.length)return null;
 const {method,score,probabilities,parameters}=candidates[0];
 return {method,probabilities,density:{magnitude,parameters},ranking:candidates.map(candidate=>({method:candidate.method,delta:candidate.score-score}))};
}

export function validHistogramDensity(method,{magnitude,parameters}){
 if(!Number.isFinite(magnitude)||magnitude<=0||!Array.isArray(parameters)||
    parameters.length!==(method==='exponential'?1:2)||!Array.from(parameters).every(Number.isFinite))return false;
 if(method==='exponential')return parameters[0]>0;
 if(method==='weibull')return parameters[0]>0&&Number.isFinite(Math.exp(parameters[1]))&&Math.exp(parameters[1])>0;
 return parameters[1]>0&&(method!=='gamma'||parameters[0]>0);
}

function densityModel(method,[a,b]){
 switch(method){
  case 'normal':
   return {mode:a,spread:b,logPdf:x=>-.5*((x-a)/b)**2-Math.log(b)-LOG_SQRT_2PI};
  case 'laplace':
   return {mode:a,spread:b,logPdf:x=>-Math.abs(x-a)/b-Math.log(b)-Math.LN2};
  case 'lognormal':
   return {mode:Math.exp(a-b*b),spread:Math.exp(a)*b,positive:true,
    logPdf:x=>x<=0?-Infinity:-.5*((Math.log(x)-a)/b)**2-Math.log(x)-Math.log(b)-LOG_SQRT_2PI};
  case 'exponential':
   return {mode:0,spread:a,positive:true,logPdf:x=>x<0?-Infinity:-x/a-Math.log(a)};
  case 'gamma': {
   const normalizer=logGamma(a)+a*Math.log(b);
   return {mode:Math.max(0,(a-1)*b),spread:Math.sqrt(a)*b,positive:true,singular:a<1,
    logPdf:x=>x<=0?(x===0&&a===1?-Math.log(b):-Infinity):(a-1)*Math.log(x)-x/b-normalizer};
  }
  case 'weibull': {
   const scale=Math.exp(b);
   return {mode:a<=1?0:scale*(-Math.expm1(-Math.log(a)))**(1/a),spread:scale/Math.max(1,a),positive:true,singular:a<1,
    logPdf(x){
     if(x<=0)return x===0&&a===1?-b:-Infinity;
     const z=Math.log(x)-b;
     return Math.log(a)-b+(a-1)*z-Math.exp(a*z);
    }};
  }
 }
 return null;
}

// Show the PDF or scale it to expected values per full-width bin.
// Include the exact mode and sample its neighborhood separately so a narrow
// peak is visible even when other groups make the shared X range very wide.
export function histogramDensityCurve(method,density,bins,multiplier,probabilityDensity=false,window){
 if(!density||!bins.length)return null;
 const {magnitude,parameters}=density,model=densityModel(method,parameters);
 if(!model)return null;
 const originalMin=bins[0].lower/magnitude,originalMax=bins.at(-1).upper/magnitude;
 const nativeSpan=originalMax-originalMin,binWidth=nativeSpan/bins.length;
 if(!(binWidth>0&&Number.isFinite(binWidth)&&multiplier>0))return null;
 const min=window?.[0]==null?originalMin:window[0]/magnitude;
 const max=window?.[1]==null?originalMax:window[1]/magnitude;
 if(!Number.isFinite(min)||!Number.isFinite(max)||min>=max)return null;
 const resolution=256;
 const start=model.positive?Math.max(min,model.singular?Math.min(nativeSpan,model.spread)/resolution:0):min;
 if(start>max)return null;
 const nodes=new Set([start,max]);
 function sample(lower,upper,steps){
  for(let i=0;i<=steps;i++)nodes.add(lower*(1-i/steps)+upper*(i/steps));
 }
 sample(start,max,resolution);
 if(model.mode>=start&&model.mode<=max)nodes.add(model.mode);
 const localStart=Math.max(start,model.mode-6*model.spread),localEnd=Math.min(max,model.mode+6*model.spread);
 if(localStart<localEnd)sample(localStart,localEnd,128);
 const logScale=probabilityDensity?-Math.log(magnitude):Math.log(binWidth)+Math.log(multiplier);
 const points=[];
 for(const value of [...nodes].sort((a,b)=>a-b)){
  const x=value*magnitude,y=Math.exp(model.logPdf(value)+logScale);
  if(Number.isFinite(x)&&Number.isFinite(y)&&(!points.length||x>points.at(-1)[0]))points.push([x,y]);
 }
 return points.length>1?points:null;
}
