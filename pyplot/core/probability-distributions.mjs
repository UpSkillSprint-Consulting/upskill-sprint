import {gammaCdf,logGamma} from './histogram-distribution-fit.mjs';

const clamp=value=>Math.max(0,Math.min(1,value));
const square=value=>value*value;
const logistic=value=>value>=0?1/(1+Math.exp(-value)):Math.exp(value)/(1+Math.exp(value));
const keep=value=>Math.abs(value)<1e-300?(value<0?-1e-300:1e-300):value;
const logBeta=(a,b)=>logGamma(a)+logGamma(b)-logGamma(a+b);
const choose=(n,k)=>logGamma(n+1)-logGamma(k+1)-logGamma(n-k+1);

function gammaLower(a,x){
 if(x<=0)return 0;
 if(x===Infinity)return 1;
 if(x>=a+1)return clamp(1-gammaUpper(a,x));
 const direct=gammaCdf(a,x);
 if(Number.isFinite(direct))return direct;
 let term=1,sum=1;
 for(let i=1;i<=65536;i++){
  term*=x/(a+i);
  sum+=term;
  if(term<=sum*1e-15)return clamp(Math.exp(a*Math.log(x)-x-logGamma(a+1))*sum);
 }
 throw new RangeError('The gamma tail did not converge for these parameters.');
}

function gammaUpper(a,x){
 if(x<=0)return 1;
 if(x===Infinity)return 0;
 if(x<a+1)return 1-gammaLower(a,x);
 let b=x+1-a,c=1e300,d=1/keep(b),h=d;
 for(let i=1;i<=4096;i++){
  const term=i*(a-i);
  b+=2;d=1/keep(b+term*d);c=keep(b+term/c);
  const delta=d*c;h*=delta;
  if(Math.abs(delta-1)<1e-13)return clamp(Math.exp(a*Math.log(x)-x-logGamma(a))*h);
 }
 throw new RangeError('The gamma tail did not converge for these parameters.');
}

function betaLower(a,b,x){
 if(x<=0)return 0;
 if(x>=1)return 1;
 if(x>(a+1)/(a+b+2))return 1-betaLower(b,a,1-x);
 let c=1,d=1/keep(1-(a+b)*x/(a+1)),h=d;
 for(let i=1;i<=4096;i++){
  const m=2*i;
  for(const value of [i*(b-i)*x/((a+m-1)*(a+m)),-(a+i)*(a+b+i)*x/((a+m)*(a+m+1))]){
   d=1/keep(1+value*d);c=keep(1+value/c);h*=d*c;
  }
  if(Math.abs(d*c-1)<1e-13)return clamp(Math.exp(a*Math.log(x)+b*Math.log1p(-x)-logBeta(a,b))*h/a);
 }
 throw new RangeError('The beta tail did not converge for these parameters.');
}

export function betaQuantile(a,b,probability){
 let low=0,high=1;
 for(let i=0;i<52;i++){
  const middle=(low+high)/2;
  if(betaLower(a,b,middle)<probability)low=middle;else high=middle;
 }
 return (low+high)/2;
}

function continuous(pdf,cdf,sf,low=-Infinity,high=Infinity){
 return {pdf,cdf,sf,low,high,discrete:false};
}
const normalTail=z=>gammaUpper(.5,z*z/2)/2;
function normal(location,scale){
 const z=x=>(x-location)/scale;
 return continuous(x=>Math.exp(-square(z(x))/2)/(Math.sqrt(2*Math.PI)*scale),
  x=>z(x)<0?normalTail(z(x)):1-normalTail(z(x)),x=>z(x)>=0?normalTail(z(x)):1-normalTail(z(x)));
}
function positiveGamma(shape,scale,threshold){
 const z=x=>(x-threshold)/scale;
 return continuous(x=>x<threshold?0:x===threshold?(shape<1?Infinity:shape===1?1/scale:0):
  Math.exp((shape-1)*Math.log(z(x))-z(x)-logGamma(shape))/scale,
  x=>gammaLower(shape,z(x)),x=>gammaUpper(shape,z(x)),threshold);
}
function positiveWeibull(shape,scale,threshold){
 const z=x=>(x-threshold)/scale;
 return continuous(x=>x<threshold?0:x===threshold?(shape<1?Infinity:shape===1?1/scale:0):
  Math.exp(Math.log(shape/scale)+(shape-1)*Math.log(z(x))-z(x)**shape),
  x=>x<=threshold?0:-Math.expm1(-(z(x)**shape)),x=>x<=threshold?1:Math.exp(-(z(x)**shape)),threshold);
}
function lognormal(location,scale,threshold){
 const base=normal(location,scale);
 return continuous(x=>x>threshold?base.pdf(Math.log(x-threshold))/(x-threshold):0,
  x=>x>threshold?base.cdf(Math.log(x-threshold)):0,x=>x>threshold?base.sf(Math.log(x-threshold)):1,threshold);
}
function loglogistic(shape,scale,threshold){
 const z=x=>shape*(Math.log(x-threshold)-Math.log(scale));
 return continuous(x=>x<threshold?0:x===threshold?(shape<1?Infinity:shape===1?1/scale:0):
  shape*logistic(z(x))*logistic(-z(x))/(x-threshold),
  x=>x>threshold?logistic(z(x)):0,x=>x>threshold?logistic(-z(x)):1,threshold);
}
const exponential=(scale,threshold)=>positiveWeibull(1,scale,threshold);
function extremes(location,scale,largest){
 const z=x=>(x-location)/scale;
 const e=x=>Math.exp((largest?-1:1)*z(x));
 const lower=x=>Math.exp(-e(x)),upper=x=>-Math.expm1(-e(x));
 return continuous(x=>Number.isFinite(e(x))?e(x)*Math.exp(-e(x))/scale:0,largest?lower:upper,largest?upper:lower);
}
function triangular(a,m,b){
 const left=x=>x<=a?0:x>=b?1:x<=m&&m>a?square(x-a)/((b-a)*(m-a)):1-square(b-x)/((b-a)*(b-m));
 const right=x=>x>=b?0:x<=a?1:x>=m&&b>m?square(b-x)/((b-a)*(b-m)):1-square(x-a)/((b-a)*(m-a));
 return continuous(x=>x<a||x>b?0:x===m?2/(b-a):x<m?2*(x-a)/((b-a)*(m-a)):2*(b-x)/((b-a)*(b-m)),left,right,a,b);
}
function discrete(pdf,cdf,sf,low,high=Infinity){
 return {pdf:x=>Number.isInteger(x)&&x>=low&&x<=high?pdf(x):0,
  cdf:x=>x<low?0:x>=high?1:clamp(cdf(Math.floor(x))),
  sf:x=>x<low?1:x>=high?0:clamp(sf(Math.floor(x))),low,high,discrete:true};
}
function binomial(n,p){
 if(p===0||p===1||n===0)return finiteMass([[p===1?n:0,1]]);
 return discrete(k=>Math.exp(choose(n,k)+k*Math.log(p)+(n-k)*Math.log1p(-p)),
  k=>betaLower(n-k,k+1,1-p),k=>betaLower(k+1,n-k,p),0,n);
}
function finiteMass(entries){
 const combined=new Map();let total=0;
 for(const [x,p] of entries){
  if(!Number.isFinite(x)||!Number.isFinite(p)||p<0||p>1)throw new RangeError('Enter finite values with probabilities from 0 to 1.');
  if(p>0)combined.set(x,(combined.get(x)??0)+p);
  total+=p;
 }
 if(Math.abs(total-1)>1e-8||!combined.size)throw new RangeError('Custom probabilities must add to 1.');
 const points=[...combined.keys()].sort((a,b)=>a-b),prefix=[0],suffix=Array(points.length+1).fill(0);
 for(const x of points){combined.set(x,combined.get(x)/total);prefix.push(prefix.at(-1)+combined.get(x));}
 for(let i=points.length-1;i>=0;i--)suffix[i]=suffix[i+1]+combined.get(points[i]);
 return {discrete:true,points,low:points[0],high:points.at(-1),pdf:x=>combined.get(x)??0,
  cdf:x=>clamp(prefix[boundary(points,x,true)]),sf:x=>clamp(suffix[boundary(points,x,true)])};
}
function hypergeometric(population,successes,draws){
 const low=Math.max(0,draws+successes-population),high=Math.min(successes,draws);
 if(high-low>10000)throw new RangeError('The hypergeometric support may contain up to 10,001 values.');
 const logs=Array.from({length:high-low+1},(_,i)=>choose(successes,low+i)+choose(population-successes,draws-low-i));
 const max=Math.max(...logs),weights=logs.map(x=>Math.exp(x-max)),sum=weights.reduce((a,b)=>a+b,0);
 return finiteMass(weights.map((p,i)=>[low+i,p/sum]));
}
const positive=(label,value=1)=>({label,value,min:0,exclusive:true});
const probability=(label,value=.5,exclusive=false)=>({label,value,min:0,max:1,exclusive});
const integer=(label,value,min=0)=>({label,value,min,max:1e7,integer:true});
const number=(label,value=0)=>({label,value});
const loc=number('Location'),scale=positive('Scale'),shape=positive('Shape'),threshold=number('Threshold');
const df=positive('Degrees of freedom',5);
const table=[
 ['normal','Normal',[number('Mean'),positive('Standard deviation')],normal],
 ['student-t','Student’s t',[df],v=>{
  const tail=x=>betaLower(v/2,.5,v/(v+x*x))/2;
  return continuous(x=>Math.exp(logGamma((v+1)/2)-logGamma(v/2)-Math.log(v*Math.PI)/2-((v+1)/2)*Math.log1p(x*x/v)),
   x=>x<0?tail(x):1-tail(x),x=>x<0?1-tail(x):tail(x));
 }],
 ['f','F',[positive('Numerator degrees of freedom',5),positive('Denominator degrees of freedom',10)],(d1,d2)=>{
  const a=d1/2,b=d2/2;
  return continuous(x=>x<0?0:x===0?(a<1?Infinity:a===1?1:0):
   Math.exp(a*Math.log(d1/d2)+(a-1)*Math.log(x)-(a+b)*Math.log1p(d1/d2*x)-logBeta(a,b)),
   x=>x<=0?0:betaLower(a,b,1/(1+d2/(d1*x))),x=>x<=0?1:betaLower(b,a,1/(1+d1*x/d2)),0);
 }],
 ['chi-square','Chi-square',[df],v=>positiveGamma(v/2,2,0)],
 ['uniform','Uniform',[number('Minimum'),number('Maximum',1)],(a,b)=>{
  ordered(a,b);return continuous(x=>x>=a&&x<=b?1/(b-a):0,x=>clamp((x-a)/(b-a)),x=>clamp((b-x)/(b-a)),a,b);
 }],
 ['beta','Beta',[positive('Alpha',2),positive('Beta',2)],(a,b)=>continuous(x=>{
  if(x<0||x>1)return 0;
  if(x===0)return a<1?Infinity:a===1?b:0;
  if(x===1)return b<1?Infinity:b===1?a:0;
  return Math.exp((a-1)*Math.log(x)+(b-1)*Math.log1p(-x)-logBeta(a,b));
 },x=>betaLower(a,b,x),x=>betaLower(b,a,1-x),0,1)],
 ['cauchy','Cauchy',[loc,scale],(a,b)=>{
  const tail=x=>Math.atan2(b,Math.abs(x-a))/Math.PI;
  return continuous(x=>1/(Math.PI*b*(1+square((x-a)/b))),x=>x<a?tail(x):1-tail(x),x=>x<a?1-tail(x):tail(x));
 }],
 ['exponential','Exponential',[scale],s=>exponential(s,0)],
 ['exponential-2','2-parameter Exponential',[scale,threshold],exponential],
 ['gamma','Gamma',[shape,scale],(a,b)=>positiveGamma(a,b,0)],
 ['gamma-3','3-parameter Gamma',[shape,scale,threshold],positiveGamma],
 ['laplace','Laplace',[loc,scale],(a,b)=>{
  const tail=x=>Math.exp(-Math.abs(x-a)/b)/2;
  return continuous(x=>tail(x)/b,x=>x<a?tail(x):1-tail(x),x=>x<a?1-tail(x):tail(x));
 }],
 ['largest-extreme','Largest Extreme Value',[loc,scale],(a,b)=>extremes(a,b,true)],
 ['smallest-extreme','Smallest Extreme Value',[loc,scale],(a,b)=>extremes(a,b,false)],
 ['logistic','Logistic',[loc,scale],(a,b)=>{
  const z=x=>(x-a)/b;
  return continuous(x=>logistic(z(x))*logistic(-z(x))/b,x=>logistic(z(x)),x=>logistic(-z(x)));
 }],
 ['loglogistic','Loglogistic',[shape,scale],(a,b)=>loglogistic(a,b,0)],
 ['loglogistic-3','3-parameter Loglogistic',[shape,scale,threshold],loglogistic],
 ['lognormal','Lognormal',[number('Log-space mean'),positive('Log-space standard deviation')],(a,b)=>lognormal(a,b,0)],
 ['lognormal-3','3-parameter Lognormal',[number('Log-space mean'),positive('Log-space standard deviation'),threshold],lognormal],
 ['triangular','Triangular',[number('Minimum'),number('Mode',.5),number('Maximum',1)],(a,m,b)=>{
  ordered(a,b);if(m<a||m>b)throw new RangeError('The mode must be between the minimum and maximum.');return triangular(a,m,b);
 }],
 ['weibull','Weibull',[shape,scale],(a,b)=>positiveWeibull(a,b,0)],
 ['weibull-3','3-parameter Weibull',[shape,scale,threshold],positiveWeibull],
 ['bernoulli','Bernoulli',[probability('Success probability')],p=>binomial(1,p)],
 ['binomial','Binomial',[integer('Trials',10),probability('Success probability')],binomial],
 ['geometric','Geometric (trials to first success)',[probability('Success probability',.5,true)],p=>{
  const q=Math.log1p(-p);return p===1?finiteMass([[1,1]]):
   discrete(k=>p*Math.exp((k-1)*q),k=>-Math.expm1(k*q),k=>Math.exp(k*q),1);
 }],
 ['negative-binomial','Negative Binomial (failures before target successes)',[integer('Target successes',5,1),probability('Success probability',.5,true)],(r,p)=>
  p===1?finiteMass([[0,1]]):discrete(k=>Math.exp(choose(k+r-1,k)+r*Math.log(p)+k*Math.log1p(-p)),
   k=>betaLower(r,k+1,p),k=>betaLower(k+1,r,1-p),0)],
 ['hypergeometric','Hypergeometric',[integer('Population',50,1),integer('Successes in population',15),integer('Draws',10)],(n,k,m)=>{
  if(k>n||m>n)throw new RangeError('Successes and draws cannot exceed the population.');return hypergeometric(n,k,m);
 }],
 ['integer-uniform','Integer Uniform',[integer('Minimum integer',1,-1e7),integer('Maximum integer',6,-1e7)],(a,b)=>{
  if(a>b)throw new RangeError('The minimum integer cannot exceed the maximum.');
  const n=b-a+1;return discrete(()=>1/n,k=>(k-a+1)/n,k=>(b-k)/n,a,b);
 }],
 ['poisson','Poisson',[{label:'Mean rate',value:4,min:0,max:1e7}],a=>a===0?finiteMass([[0,1]]):
  discrete(k=>Math.exp(k*Math.log(a)-a-logGamma(k+1)),k=>gammaUpper(k+1,a),k=>gammaLower(k+1,a),0)],
 ['custom-discrete','Custom Discrete',[],(_,{weights})=>finiteMass(weights)],
];
function ordered(a,b){
 if(!(a<b)||!Number.isFinite(b-a))throw new RangeError('The maximum must exceed the minimum by a finite amount.');
}
export const DISTRIBUTION_CATALOG=Object.freeze(table.map(([id,label,parameters])=>Object.freeze({
 id,label,parameters:Object.freeze(parameters.map(parameter=>Object.freeze({...parameter}))),
})));
const definitions=new Map(table.map(entry=>[entry[0],entry]));

export function createProbabilityModel(id,values=[],weights=[]){
 const definition=definitions.get(id);
 if(!definition||values.length!==definition[2].length)throw new RangeError('Choose a distribution and enter all its parameters.');
 for(const [i,param] of definition[2].entries()){
  const value=values[i];
  if(!Number.isFinite(value)||Math.abs(value)>1e100||param.integer&&!Number.isSafeInteger(value)||
   value<(param.min??-Infinity)||value>(param.max??Infinity)||param.exclusive&&value===param.min)
   throw new RangeError('Enter a valid '+param.label.toLowerCase()+'.');
 }
 if(id==='custom-discrete'){
  if(!Array.isArray(weights)||weights.length>10000)throw new RangeError('Enter up to 10,000 value–probability pairs.');
 }
 const model=id==='custom-discrete'?definition[3](null,{weights}):definition[3](...values);
 return {...model,id,label:definition[1],values:[...values]};
}

export function boundary(values,x,inclusive){
 let low=0,high=values.length;
 while(low<high){
  const mid=low+Math.floor((high-low)/2);
  if(values[mid]<x||inclusive&&values[mid]===x)low=mid+1;else high=mid;
 }
 return low;
}
export function probabilityQuantile(model,p){
 if(!Number.isFinite(p)||p<0||p>1)throw new RangeError('Enter a probability between 0 and 1.');
 if(p===0)return model.low;
 if(p===1)return model.high;
 const useSurvival=!model.discrete&&p>.5;
 const below=x=>{
  const value=useSurvival?model.sf(x):model.cdf(x);
  if(!Number.isFinite(value))throw new RangeError('The cumulative probability could not be evaluated.');
  return useSurvival?value>1-p:value<p;
 };
 if(model.points){
  let low=0,high=model.points.length-1;
  while(low<high){const mid=Math.floor((low+high)/2);if(below(model.points[mid]))low=mid+1;else high=mid;}
  return model.points[low];
 }
 let lo=Number.isFinite(model.low)?model.low:-1,hi=Number.isFinite(model.high)?model.high:Math.max(1,lo+1);
 for(let i=0;i<1024&&below(hi)&&hi!==model.high;i++){hi=hi*2+1;if(!Number.isFinite(hi))return Infinity;}
 for(let i=0;i<1024&&!below(lo)&&lo!==model.low;i++){lo=lo*2-1;if(!Number.isFinite(lo))return -Infinity;}
 if(model.discrete&&Math.max(Math.abs(lo),Math.abs(hi))>Number.MAX_SAFE_INTEGER)throw new RangeError('The integer quantile is outside the supported range.');
 for(let i=0;i<1200;i++){
  const mid=lo/2+hi/2;
  if(model.discrete){const m=Math.floor(mid);if(m>=hi)return hi;if(below(m))lo=m+1;else hi=m;}
  else {if(mid===lo||mid===hi)break;if(below(mid))lo=mid;else hi=mid;}
 }
 return hi;
}

export function probabilityRegion(model,mode,a,b){
 const operations=['left','right','between','outside'];
 if(!operations.includes(mode)||!Number.isFinite(a)||(['between','outside'].includes(mode)&&(!Number.isFinite(b)||a>b)))
  throw new RangeError('Enter valid cutoffs in ascending order.');
 if(mode==='left')return model.cdf(a);
 if(mode==='right')return model.sf(a);
 const below=model.cdf(a),above=model.sf(b);
 if(mode==='outside')return clamp(below+above);
 return clamp(below>.5?model.sf(a)-above:model.cdf(b)-below);
}

export function empiricalDistributions(values,groups){
 const buckets=new Map(),pooled={label:'All rows',values:[],total:0};
 for(let index=0;index<values.length;index++){
  const key=groups?.[index]??null;
  let bucket=buckets.get(key);
  if(groups&&!bucket){
   if(buckets.size>=100)throw new RangeError('Select a grouping column with up to 100 observed groups.');
   bucket={label:key===null||key===''?'(Missing group)':String(key),values:[],total:0};buckets.set(key,bucket);
  }
  pooled.total++;if(bucket)bucket.total++;
  const value=values[index];
  if(typeof value==='number'&&Number.isFinite(value)){pooled.values.push(value);if(bucket)bucket.values.push(value);}
 }
 return [pooled,...buckets.values()].map(group=>{
  const points=group.values.sort((a,b)=>a-b),n=points.length;
  return {...group,points,n,missing:group.total-n,discrete:true,low:points[0],high:points.at(-1),
   pdf:x=>n?(boundary(points,x,true)-boundary(points,x,false))/n:NaN,
   cdf:x=>n?boundary(points,x,true)/n:NaN,sf:x=>n?(n-boundary(points,x,true))/n:NaN};
 });
}

let lastCriticalProbability,lastCritical;

export function empiricalConfidenceInterval(successes,n,level=.95,side='two-sided'){
 if(!Number.isSafeInteger(n)||n<=0||!Number.isSafeInteger(successes)||successes<0||successes>n)return null;
 if(!(level>0&&level<1))throw new RangeError('Enter a confidence level between 0 and 100%.');
 const probability=side==='two-sided'?(1+level)/2:level;
 if(probability!==lastCriticalProbability){
  lastCritical=probabilityQuantile(normal(0,1),probability);
  lastCriticalProbability=probability;
 }
 const z=lastCritical,p=successes/n;
 const weight=z*z/n,center=(p+weight/2)/(1+weight);
 const radius=z*Math.sqrt(p*(1-p)/n+weight/(4*n))/(1+weight);
 return [side==='upper'?null:successes===0?0:clamp(center-radius),side==='lower'?null:successes===n?1:clamp(center+radius)];
}

export function specificationTails(model,lower,upper){
 const below=lower===null?0:model.points&&model.n!==undefined?
  boundary(model.points,lower,false)/model.n:
  clamp(model.cdf(lower)-(model.discrete?model.pdf(lower):0));
 const above=upper===null?0:model.sf(upper);
 return {below,above,outside:clamp(below+above)};
}
