import {DataError} from './data-error.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {mixtureVertices} from './doe-mixture-design.mjs';

const sum=values=>values.reduce((total,value)=>total+value,0);
const limit=18000;
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const primes=[2,3,5,7,11,13,17,19,23,29,31];
const cancelled=signal=>{if(signal?.aborted)throw new DataError('ABORTED','Response optimization cancelled.');};
const epsilon=(a,b)=>2*Number.EPSILON*Math.max(Math.abs(a),Math.abs(b));
const equal=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=epsilon(a,b):a===b;

export function desirability(value,goal){
 const {mode,lower,upper,target,targetHigh,weight}=goal;
 if(lower!==null&&value<lower||upper!==null&&value>upper)return 0;
 const ratio=mode==='maximize'?(value-lower)/(target-lower):
  mode==='minimize'?(upper-value)/(upper-target):
  value<target?(value-lower)/(target-lower):value>targetHigh?(upper-value)/(upper-targetHigh):1;
 return clamp(ratio,0,1)**weight;
}

export function desirabilityScore(predictions,goals){
 const individual=predictions.map((value,i)=>desirability(value,goals[i]));
 const importance=sum(goals.map(goal=>goal.importance));
 const composite=individual.some(value=>value===0)?0:
  Math.exp(sum(individual.map((value,i)=>goals[i].importance*Math.log(value)))/importance);
 // At zero composite, continue moving uphill toward the acceptable region.
 const shortfall=sum(goals.map(({lower,upper,target,targetHigh,mode,importance},i)=>{
  const value=predictions[i],scale=(upper??target)-(lower??target);
  const lowerBreach=lower===null?0:Math.max(0,lower-value);
  const upperBreach=upper===null?0:Math.max(0,value-upper);
  const distance=mode==='maximize'?Math.max(0,target-value):mode==='minimize'?Math.max(0,value-target):
   Math.max(0,target-value,value-targetHigh);
  const penalty=Math.min(1e12,(lowerBreach+upperBreach+distance)/Math.max(Number.MIN_VALUE,scale));
  return importance*penalty**2;
 }))/importance;
 return {individual,composite,shortfall};
}

function halton(index,base){
 let value=0,fraction=1/base;
 for(;index;index=Math.floor(index/base),fraction/=base)value+=(index%base)*fraction;
 return value;
}

export function optimizerDomains(fields,rules){
 return fields.map((field,i)=>{
  const rule=rules[i],{fixed,step,low,high}=rule;
  if(field.levels){
   if(low!==null||high!==null||step!==null||fixed!==null&&!field.levels.includes(fixed))
    throw new DataError('INVALID_STATISTICAL_REQUEST','Choose an available level for '+field.name+'.');
   return {...field,values:fixed===null?field.levels:[fixed],fixed};
  }
  const lo=low??field.min,hi=high??field.max;
  if(lo<field.min||hi>field.max||lo>hi||fixed!==null&&(typeof fixed!=='number'||fixed<lo||fixed>hi)||
     step!==null&&(step>hi-lo||lo+step===lo||hi-step===hi||!Number.isSafeInteger(Math.ceil((hi-lo)/step)+1)))
   throw new DataError('INVALID_STATISTICAL_REQUEST','Check the fixed value, range or step for '+field.name+'.');
  const last=step===null?0:Math.round((hi-lo)/step);
  const tolerance=epsilon(lo,hi);
  const count=step===null?0:(Math.abs(lo+last*step-hi)<=tolerance?last:Math.floor((hi-lo)/step))+1;
  if(fixed!==null&&step!==null&&Math.abs(fixed-(lo+Math.round((fixed-lo)/step)*step))>tolerance)
   throw new DataError('INVALID_STATISTICAL_REQUEST','The fixed value must align to the step for '+field.name+'.');
  return {...field,min:lo,max:hi,fixed,step,count,
   values:fixed!==null?[fixed]:lo===hi?[lo]:count&&count<=60?Array.from({length:count},(_,j)=>clamp(lo+j*step,lo,hi)):null};
 });
}

export function inOptimizerDomain(value,domain){
 if(domain.levels)return domain.values.includes(value);
 const tolerance=epsilon(domain.min,domain.max);
 if(domain.values)return typeof value==='number'&&domain.values.some(level=>Math.abs(value-level)<=tolerance);
 return typeof value==='number'&&value>=domain.min-tolerance&&value<=domain.max+tolerance&&
  (!domain.step||Math.abs(value-(domain.min+Math.round((value-domain.min)/domain.step)*domain.step))<=tolerance);
}

function atFraction(domain,fraction){
 if(domain.values)return domain.values[Math.min(domain.values.length-1,Math.floor(fraction*domain.values.length))];
 if(domain.step)return clamp(domain.min+domain.step*Math.min(domain.count-1,Math.floor(fraction*domain.count)),domain.min,domain.max);
 return domain.min+(domain.max-domain.min)*fraction;
}

const compare=(a,b)=>b.composite-a.composite||(a.composite===0?a.shortfall-b.shortfall:0);
function different(a,b,domains,threshold=.035){
 return a.some((value,i)=>{
  const domain=domains[i];
  return domain.values?!equal(value,b[i]):Math.abs(value-b[i])>threshold*(domain.max-domain.min);
 });
}

function seedPoints(domains,mixture,region){
 if(!mixture)return [];
 // Apply continuous fixed values and user bounds to the exact mixture polytope.
 // A stepped requirement is verified by the final evaluator, like every other candidate.
 const components=region.components.map((part,i)=>{
  const domain=domains[i];
  return {...part,low:domain.fixed??Math.max(part.low,domain.min),high:domain.fixed??Math.min(part.high,domain.max)};
 });
 try{
  const vertices=mixtureVertices({...region,components}),centroid=components.map((_,i)=>sum(vertices.map(point=>point[i]))/vertices.length);
  return [...vertices,centroid].filter(point=>point.every(Number.isFinite));
 }catch{return [];}
}

export async function optimizeResponses({domains,mixture,region,evaluate,observed,scenario,seed,signal,onProgress}){
 const seen=new Set(),best=[];
 let tried=0,feasible=0,acceptable=0;
 function search(settings){
  if(tried>=limit)return null;
  const key=JSON.stringify(settings);
  if(seen.has(key))return null;
  seen.add(key);tried++;
  const point=evaluate(settings);
  if(!point)return null;
  feasible++;if(point.composite>0)acceptable++;
  if(best.length<32||compare(point,best.at(-1))<0){
   best.push(point);best.sort(compare);if(best.length>32)best.pop();
  }
  return point;
 }
 const finite=domains.every(domain=>domain.values||domain.step);
 const cardinality=domains.reduce((size,domain)=>size*(domain.values?.length??(domain.count||Infinity)),1);
 const exact=finite&&cardinality<=7000;
 const enumerate=async(grid)=>{
  const count=grid.reduce((size,axis)=>size*axis.length,1);
  for(let ordinal=0;ordinal<count;ordinal++){
   if((ordinal&127)===0){await yieldToEventLoop();cancelled(signal);onProgress?.(ordinal,count);}
   let index=ordinal;
   search(grid.map(axis=>{const value=axis[index%axis.length];index=Math.floor(index/axis.length);return value;}));
  }
 };
 if(exact){
  await enumerate(domains.map(domain=>domain.values??Array.from({length:domain.count},(_,i)=>clamp(domain.min+domain.step*i,domain.min,domain.max))));
 }else{
  if(scenario)search(scenario);
  for(const [index,point] of observed.slice(0,1800).entries()){
   if((index&127)===0){await yieldToEventLoop();cancelled(signal);}
   search(point.map((value,i)=>domains[i].fixed??value));
  }
  const coarse=domains.map(domain=>domain.values??Array.from({length:5},(_,j)=>atFraction(domain,j/4)));
  if(coarse.reduce((size,axis)=>size*axis.length,1)<=4500&&!mixture)await enumerate(coarse);
  const vertices=seedPoints(domains,mixture,region);
  const range=1000+(domains.length*150);
  for(let i=0;i<range;i++){
   if((i&127)===0){await yieldToEventLoop();cancelled(signal);onProgress?.(i,range);}
   const index=i+1+seed%32749;
   const settings=domains.map((domain,j)=>atFraction(domain,halton(index,primes[j])));
   if(vertices.length){
    const blend=i<vertices.length?vertices[i]:null;
    const weights=vertices.map((_,j)=>-Math.log(Math.max(1e-12,halton(index+(97*j),primes[j%primes.length]))));
    const total=sum(weights);
    for(let j=0;j<mixture;j++)settings[j]=blend?.[j]??sum(vertices.map((point,k)=>point[j]*weights[k]/total));
   }else if(mixture){
    const free=domains.slice(0,mixture).findLastIndex(domain=>domain.fixed===null);
    if(free>=0)settings[free]=1-sum(settings.slice(0,mixture).filter((_,j)=>j!==free));
   }
   search(settings);
  }
  const anchors=[];
  for(const point of best)if(anchors.every(item=>different(item.settings,point.settings,domains)))anchors.push(point);
  for(const initial of (anchors.length?anchors:best).slice(0,8)){
   let current=initial;
   for(let sweep=0;sweep<25&&tried<limit;sweep++){
    await yieldToEventLoop();cancelled(signal);
    const scale=2**(-2-Math.floor(sweep/2));
    let next=current;
    for(const [i,domain] of domains.entries()){
     if(domain.fixed!==null)continue;
     const at=current.settings[i],step=domain.step?Math.max(domain.step,Math.round(scale*(domain.max-domain.min)/domain.step)*domain.step):scale*(domain.max-domain.min);
     const candidates=domain.values??[at-step,at+step,domain.min,domain.max];
     for(const raw of candidates){
      const value=domain.values?raw:domain.step?clamp(domain.min+Math.round((raw-domain.min)/domain.step)*domain.step,domain.min,domain.min+(domain.count-1)*domain.step):
       clamp(raw,domain.min,domain.max);
      if(equal(at,value))continue;
      const adjust=i<mixture?domains.slice(0,mixture).flatMap((other,j)=>i!==j&&other.fixed===null?[j]:[]):[null];
      for(const j of adjust){
       const settings=[...current.settings];settings[i]=value;
       if(j!==null)settings[j]+=at-value;
       const point=search(settings);
       if(point&&compare(point,next)<-1e-13)next=point;
      }
     }
    }
    current=next;
   }
  }
 }
 const alternatives=[];
 for(const point of best){
  if(alternatives.every(other=>different(other.settings,point.settings,domains)))alternatives.push(point);
  if(alternatives.length===5)break;
 }
 return {alternatives,exact,tried,feasible,acceptable,reason:exact?'Exhaustive finite grid':tried>=limit?'Evaluation budget':'Seeded grid and local refinement'};
}

export function sensitivityProfile(evaluate,settings,domains,index,mixture){
 const domain=domains[index],base=settings[index];
 const grid=domain.values??Array.from({length:33},(_,i)=>atFraction(domain,i/32));
 const values=[...new Set([...grid,base])];
 if(typeof base==='number')values.sort((a,b)=>a-b);
 const balances=index<mixture?domains.slice(0,mixture).flatMap((item,i)=>i!==index&&item.fixed===null?[i]:[]):[null];
 // Use a single balancing component throughout so changes represent one defined path.
 const balance=index<mixture?(balances.sort((a,b)=>settings[b]-settings[a])[0]??null):null;
 return {balance,values:values.map(value=>{
  const next=[...settings];next[index]=value;
  if(balance!==null)next[balance]+=base-value;
  const point=evaluate(next);
  return {value,settings:next,point};
 })};
}
