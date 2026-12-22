import {normalCdf} from './scatter-marginal-distributions.mjs';
import {gammaCdf,gammaShapeFromLogGap,logGamma} from './histogram-distribution-fit.mjs';

const families=[
  ['normal','Normal'],['lognormal','Lognormal'],['lognormal-3','3-parameter Lognormal'],
  ['gamma','Gamma'],['gamma-3','3-parameter Gamma'],['exponential','Exponential'],
  ['exponential-2','2-parameter Exponential'],['smallest-extreme','Smallest Extreme Value'],
  ['weibull','Weibull'],['weibull-3','3-parameter Weibull'],['largest-extreme','Largest Extreme Value'],
  ['logistic','Logistic'],['loglogistic','Loglogistic'],['loglogistic-3','3-parameter Loglogistic'],
];
const hasLocation=new Set(['normal','lognormal','logistic','smallest-extreme','largest-extreme']);
const hasShape=new Set(['gamma','weibull','loglogistic']);
const realLine=new Set(['normal','logistic','smallest-extreme','largest-extreme']);
export const DISTRIBUTIONS=Object.freeze(families.map(([id,label])=>{
  const family=id.replace(/-[23]$/,'');
  const shifted=id!==family;
  const parameters=[...(hasLocation.has(family)?['location']:hasShape.has(family)?['shape']:[]),
    'scale',...(shifted?['threshold']:[])];
  return Object.freeze({id,label,family,shifted,positive:!realLine.has(family),parameters:Object.freeze(parameters)});
}));
const byId=new Map(DISTRIBUTIONS.map(model=>[model.id,model]));
export const distributionDefinition=id=>byId.get(id);
const logRootTau=Math.log(2*Math.PI)/2;
const logistic=z=>z>=0?1/(1+Math.exp(-z)):Math.exp(z)/(1+Math.exp(z));
const smallExtreme=z=>-Math.expm1(-Math.exp(z));
const softplus=z=>Math.max(z,0)+Math.log1p(Math.exp(-Math.abs(z)));

export function modelCdf(model,x){
  const {family,parameters:{location=0,scale,shape,threshold=0}}=model;
  const y=x-threshold;
  if(y<=0&&!realLine.has(family))return 0;
  const z=(y-location)/scale;
  switch(family){
    case 'normal':return normalCdf(z);
    case 'lognormal':return normalCdf((Math.log(y)-location)/scale);
    case 'gamma':return gammaCdf(shape,y/scale);
    case 'exponential':return -Math.expm1(-y/scale);
    case 'smallest-extreme':return smallExtreme(z);
    case 'largest-extreme':return Math.exp(-Math.exp(-z));
    case 'logistic':return logistic(z);
    case 'weibull':return smallExtreme(shape*(Math.log(y)-Math.log(scale)));
    case 'loglogistic':return logistic(shape*(Math.log(y)-Math.log(scale)));
  }
}

export function modelSurvival(model,x){
  const {family,parameters:{location=0,scale,shape,threshold=0}}=model;
  const y=x-threshold,z=(y-location)/scale;
  if(y<=0&&!realLine.has(family))return 1;
  switch(family){
    case 'normal':return normalCdf(-z);
    case 'lognormal':return normalCdf((location-Math.log(y))/scale);
    case 'gamma':return gammaCdf(shape,y/scale,true);
    case 'exponential':return Math.exp(-y/scale);
    case 'smallest-extreme':return Math.exp(-Math.exp(z));
    case 'largest-extreme':return -Math.expm1(-Math.exp(-z));
    case 'logistic':return logistic(-z);
    case 'weibull':return Math.exp(-Math.exp(shape*(Math.log(y)-Math.log(scale))));
    case 'loglogistic':return logistic(shape*(Math.log(scale)-Math.log(y)));
  }
}

export function modelDensity(model,x){
  if(!inDistributionSupport(model,x))return 0;
  return Math.exp(logDensity(model.family,model.parameters)(x));
}

function inverseCdf(cdf,p,low,high){
  while(cdf(high)<p&&high<1e12)high*=2;
  for(let j=0;j<48;j++){
    const mid=(low+high)/2;
    if(cdf(mid)<p)low=mid;else high=mid;
  }
  return (low+high)/2;
}

export function probabilityScore(model,p){
  const {family,parameters:{shape}}=model;
  if(!(p>0&&p<1))return p===0?-Infinity:Infinity;
  switch(family){
    case 'normal':case 'lognormal':return inverseCdf(normalCdf,p,-9,9);
    case 'gamma':return inverseCdf(x=>gammaCdf(shape,x),p,0,Math.max(2,shape*2));
    case 'largest-extreme':return -Math.log(-Math.log(p));
    case 'smallest-extreme':case 'exponential':case 'weibull':return Math.log(-Math.log1p(-p));
    case 'logistic':case 'loglogistic':return Math.log(p)-Math.log1p(-p);
  }
}

export function modelQuantile(model,p){
  const {family,parameters:{location=0,scale,shape,threshold=0}}=model;
  const score=probabilityScore(model,p);
  switch(family){
    case 'normal':case 'logistic':case 'smallest-extreme':case 'largest-extreme':return location+scale*score;
    case 'lognormal':return threshold+Math.exp(location+scale*score);
    case 'exponential':return threshold-scale*Math.log1p(-p);
    case 'gamma':return threshold+scale*score;
    case 'weibull':case 'loglogistic':return threshold+scale*Math.exp(score/shape);
  }
}

export function inDistributionSupport(model,x){
  const threshold=model.parameters.threshold??0;
  return !distributionDefinition(model.id).positive||(model.family==='exponential'?x>=threshold:x>threshold);
}

export function probabilityUsesLogX(model){
  return model.id==='gamma-3'||['lognormal','exponential','weibull','loglogistic'].includes(model.family);
}

export function probabilityX(model,x){
  if(!inDistributionSupport(model,x))return NaN;
  return probabilityUsesLogX(model)?Math.log(x-(model.parameters.threshold??0)):x;
}

// Individual Distribution Identification reports the adjusted scale for
// Normal and Lognormal, and bias-corrects the uncensored exponential endpoint.
export function probabilityFitModel(model,n){
  if(model?.probabilityModel)return model.probabilityModel;
  if(!model||model.historical||model.probabilityFit||n<2)return model;
  const parameters={...model.parameters};
  if(['normal','lognormal'].includes(model.id)&&model.fixed?.scale===undefined&&model.fixed?.location===undefined){
    parameters.scale*=Math.sqrt(n/(n-1));
  }else if(model.id==='exponential-2'&&model.fixed?.threshold===undefined&&model.fixed?.scale===undefined){
    const correction=parameters.scale/(n-1);
    parameters.threshold-=correction;
    parameters.scale+=correction;
  }else return model;
  return {...model,parameters,probabilityFit:true};
}

// Calibrate the Gamma lower endpoint at the mean rank of the sample minimum.
// Shape and scale are conditional maximum likelihood estimates at this endpoint.
export async function fitProbabilityGammaThreshold(model,sample,checkpoint){
  if(model?.id!=='gamma-3'||model.reason||model.historical||Object.keys(model.fixed??{}).length)return model;
  const {n,min,max,magnitude,data,weights}=sample;
  const low=min/magnitude,width=max/magnitude-low,target=1/(n+1);
  if(!(width>0))return model;
  async function candidate(gap){
    let sum=0,sumLog=0;
    for(let i=0;i<data.length;i++){
      const excess=(data[i]-low+gap)/width;
      sum+=weights[i]*excess/n;
      sumLog+=weights[i]*Math.log(excess)/n;
      if(i%2048===2047)await checkpoint();
    }
    const shape=gammaShapeFromLogGap(Math.log(sum)-sumLog),scale=sum*width/shape;
    if(!shape||!Number.isFinite(scale))return null;
    return {cdf:gammaCdf(shape,gap/scale),parameters:{shape,scale:scale*magnitude,threshold:min-gap*magnitude}};
  }
  let left=width*1e-7,right=width/16;
  const lower=await candidate(left);
  if(!lower||!Number.isFinite(lower.cdf)||lower.cdf>=target)return model;
  let upper=await candidate(right);
  for(let i=0;i<8&&upper?.cdf<target;i++){right*=2;upper=await candidate(right);}
  if(!upper||!(upper.cdf>=target))return model;
  for(let i=0;i<32;i++){
    await checkpoint();
    const gap=left+(right-left)/2,fit=await candidate(gap);
    if(!fit||!Number.isFinite(fit.cdf))return model;
    if(Math.abs(fit.cdf-target)<1e-9&&fit.parameters.threshold<min){
      return {...model,parameters:fit.parameters,probabilityFit:true};
    }
    if(fit.cdf<target)left=gap;else right=gap;
  }
  return model;
}

// Parameter-only work is shared by all observations in one likelihood evaluation.
export function logDensity(family,{location=0,scale,shape,threshold=0}){
  const logScale=Math.log(scale);
  switch(family){
    case 'normal':return x=>-.5*((x-location)/scale)**2-logRootTau-logScale;
    case 'lognormal':return x=>{
      const log=Math.log(x-threshold);
      return -.5*((log-location)/scale)**2-logRootTau-logScale-log;
    };
    case 'gamma':{
      const normalizer=logGamma(shape)+shape*logScale;
      return x=>{
        const y=x-threshold;
        return (shape-1)*Math.log(y)-y/scale-normalizer;
      };
    }
    case 'exponential':return x=>-(x-threshold)/scale-logScale;
    case 'weibull':{
      const constant=Math.log(shape)-logScale;
      return x=>{
        const logRatio=Math.log(x-threshold)-logScale;
        return constant+(shape-1)*logRatio-Math.exp(shape*logRatio);
      };
    }
    case 'loglogistic':{
      const logShape=Math.log(shape);
      return x=>{
        const log=Math.log(x-threshold),odds=shape*(log-logScale);
        return logShape-log-softplus(odds)-softplus(-odds);
      };
    }
    case 'smallest-extreme':return x=>{const z=(x-location)/scale;return z-Math.exp(z)-logScale;};
    case 'largest-extreme':return x=>{const z=(x-location)/scale;return -z-Math.exp(-z)-logScale;};
    case 'logistic':return x=>{const z=(x-location)/scale;return -softplus(z)-softplus(-z)-logScale;};
  }
}

async function maximize(initial,steps,evaluate,checkpoint){
  const count=initial.length;
  const item=async point=>({point,value:await evaluate(point)});
  let simplex=[await item(initial)];
  for(let i=0;i<count;i++)simplex.push(await item(initial.map((x,j)=>x+(i===j?steps[i]:0))));
  for(let step=0;step<240;step++){
    simplex.sort((a,b)=>b.value-a.value);
    const best=simplex[0],worst=simplex[count];
    if(best.value-worst.value<1e-8&&simplex.every(({point})=>point.every((x,i)=>Math.abs(x-best.point[i])<1e-4)))
      return best;
    const center=best.point.map((_,i)=>simplex.slice(0,count).reduce((sum,x)=>sum+x.point[i]/count,0));
    const candidate=async factor=>item(center.map((x,i)=>x+factor*(x-worst.point[i])));
    const reflected=await candidate(1);
    if(reflected.value>best.value){
      const expanded=await candidate(2);
      simplex[count]=expanded.value>reflected.value?expanded:reflected;
    }else if(reflected.value>simplex[count-1].value)simplex[count]=reflected;
    else{
      const contracted=await candidate(reflected.value>worst.value?.5:-.5);
      if(contracted.value>Math.max(worst.value,reflected.value))simplex[count]=contracted;
      else for(let i=1;i<=count;i++)simplex[i]=await item(best.point.map((x,j)=>(x+simplex[i].point[j])/2));
    }
    if(step%8===0)await checkpoint();
  }
  return null;
}

async function moments(data,weights,map,checkpoint){
  let mean=0,m2=0,seen=0;
  for(let i=0;i<data.length;i++){
    const weight=weights[i],x=map(data[i]),delta=x-mean;
    seen+=weight;mean+=delta*(weight/seen);m2+=weight*delta*(x-mean);
    if(i%2048===2047)await checkpoint();
  }
  return [mean,Math.sqrt(m2/seen)];
}

// A single preparation pass serves all candidate fits. Collapsing ties is exact
// because their likelihood contributions differ only by observation count.
export async function prepareDistributionSample(values,checkpoint){
  const n=values.length,min=values[0],max=values[n-1];
  const magnitude=Math.max(Math.abs(min),Math.abs(max))||1;
  const packed=new Float64Array(n),counts=new Uint32Array(n);
  let distinct=0;
  for(let i=0;i<n;i++){
    const x=values[i]/magnitude;
    if(distinct&&x===packed[distinct-1])counts[distinct-1]++;
    else{packed[distinct]=x;counts[distinct++]=1;}
    if(i%2048===2047)await checkpoint();
  }
  const data=packed.subarray(0,distinct),weights=counts.subarray(0,distinct);
  const [mean,sd]=await moments(data,weights,x=>x,checkpoint);
  return {n,min,max,magnitude,data,weights,mean,sd};
}

function originalParameters(definition,parameters,magnitude){
  const {location,scale,shape,threshold}=parameters;
  return {
    ...(location===undefined?{}:{location:definition.family==='lognormal'?location+Math.log(magnitude):location*magnitude}),
    scale:definition.family==='lognormal'?scale:scale*magnitude,
    ...(shape===undefined?{}:{shape}),
    ...(threshold===undefined?{}:{threshold:threshold*magnitude}),
  };
}

export async function fitDistribution(values,id,checkpoint=async()=>{},fixed={}){
  return fitPreparedDistribution(await prepareDistributionSample(values,checkpoint),id,checkpoint,fixed);
}

export async function fitPreparedDistribution(sample,id,checkpoint,fixed={}){
  const definition=distributionDefinition(id);
  const {family,shifted,positive,parameters:keys}=definition;
  const {n,min,max,magnitude,data,weights,mean,sd}=sample;
  const failure=reason=>({id,reason});
  const free=keys.filter(key=>!Object.hasOwn(fixed,key)),constrained=free.length!==keys.length;
  if(!n||free.length&&n<=free.length+1)return failure('Too few observations for this model.');
  if(free.length&&min===max)return failure('All eligible observations are equal.');
  if(positive&&!shifted&&(family==='exponential'?min<0:min<=0))
    return failure(family==='exponential'?'Requires nonnegative observations.':'Requires positive observations.');

  const low=data[0],width=data[data.length-1]-low;
  const known=Object.fromEntries(Object.entries(fixed).map(([key,value])=>[key,
    family==='lognormal'&&key==='location'?value-Math.log(magnitude):
      key==='shape'||family==='lognormal'&&key==='scale'?value:value/magnitude]));
  if(free.length&&!(width>0))return failure('The measurement range is below numerical resolution.');
  if(positive&&!shifted&&family!=='exponential'&&low<=0)return failure('Positive observations are outside the supported numeric range.');
  if(known.threshold!==undefined&&(family==='exponential'?fixed.threshold>min:known.threshold>=low))
    return failure('The specified threshold excludes observations from the distribution support.');
  const evaluate=async parameters=>{
    const density=logDensity(family,parameters);
    let total=0;
    for(let i=0;i<data.length;i++){
      const value=density(data[i]);
      if(!Number.isFinite(value))return -Infinity;
      total+=value*weights[i];
      if(i%2048===2047)await checkpoint();
    }
    return total;
  };
  let parameters,logLikelihood;
  if(!free.length)parameters=known;
  else if(!constrained&&family==='normal')parameters={location:mean,scale:sd};
  else if(!constrained&&!shifted&&family==='lognormal'){
    const [location,scale]=await moments(data,weights,Math.log,checkpoint);
    parameters={location,scale};
  }
  if(free.length&&family==='exponential'){
    // The shifted exponential MLE is attained at the observed minimum.
    const threshold=known.threshold??(shifted?low:0);
    parameters={scale:known.scale??(mean-threshold),...(shifted?{threshold}:{})};
  }
  if(parameters)logLikelihood=await evaluate(parameters);
  else{
    // Search shifted families only inside an identifiable range below the data.
    // A solution against either bound is reported as unstable.
    const minimumGap=width*1e-5,maximumGap=width*100;
    const estimateThreshold=free.includes('threshold');
    const seeds=estimateThreshold?[.05,.5,2]:[0];
    let winner;
    for(const distance of seeds){
      const gap=distance*width,threshold=known.threshold??(shifted?low-gap:0);
      const [average,spread]=family==='lognormal'?await moments(data,weights,x=>Math.log(x-threshold),checkpoint):[mean,sd];
      const scaleSeed=family==='gamma'?sd*sd/(mean-threshold):
        ['weibull','loglogistic'].includes(family)?mean-threshold:spread;
      const shapeSeed=family==='gamma'?((mean-threshold)/sd)**2:1.7;
      const starting=free.map(key=>key==='location'?average:key==='shape'?Math.log(shapeSeed):
        key==='scale'?Math.log(scaleSeed):Math.log(gap));
      const decode=point=>({...known,...Object.fromEntries(free.map((key,i)=>[key,key==='location'?point[i]:
        key==='threshold'?low-Math.exp(point[i]):Math.exp(point[i])]))});
      const guess=await maximize(starting,free.map(key=>key==='location'?Math.max(spread*.25,1e-8):.4),async point=>{
        const candidate=decode(point);
        if(estimateThreshold&&!(low-candidate.threshold>=minimumGap&&low-candidate.threshold<=maximumGap) ||
          free.includes('shape')&&!(candidate.shape>=.0001&&candidate.shape<=1e6) ||
          !(candidate.scale>0&&Number.isFinite(candidate.scale)))return -Infinity;
        return evaluate(candidate);
      },checkpoint);
      if(guess&&Number.isFinite(guess.value)&&(!winner||guess.value>winner.value))
        winner={parameters:decode(guess.point),value:guess.value};
    }
    if(!winner)return failure('Fit did not converge.');
    parameters=winner.parameters;logLikelihood=winner.value;
    if(estimateThreshold&&(low-parameters.threshold<minimumGap*1.03||low-parameters.threshold>maximumGap*.97))
      return failure('Estimated threshold reached the search limit. Try a known threshold or another model.');
  }
  if(!(parameters.scale>0&&Number.isFinite(logLikelihood)))return failure('Fit parameters are not numerically stable.');
  parameters={...originalParameters(definition,parameters,magnitude),...fixed};
  if(Object.values(parameters).some(value=>!Number.isFinite(value))||!(parameters.scale>0))
    return failure('Fit parameters are outside the supported numeric range.');
  const k=free.length;
  return {id,family,parameters,...(k?{aicc:-2*(logLikelihood-n*Math.log(magnitude))+2*k+2*k*(k+1)/(n-k-1)}:{historical:true}),
    ...(constrained?{fixed:{...fixed}}:{})};
}

