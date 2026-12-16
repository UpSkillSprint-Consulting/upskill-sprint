import {numericHistogram,numericProfile,percentile} from './profile-numeric.mjs';

export async function computeScatterMarginal(values,type,checkpoint,bins=null){
 if(!values.length)return {method:null,bins:[],reason:'NO_ELIGIBLE_OBSERVATIONS',...(type==='histogram'?{}:{type})};
 if(type==='box'){
  await checkpoint('sort');
  values.sort();
  await checkpoint('sort');
  const q1=percentile(values,.25),median=percentile(values,.5),q3=percentile(values,.75);
  const span=q3-q1,lower=q1-1.5*span,upper=q3+1.5*span;
  let lowerWhisker=median,upperWhisker=median,below=0,above=0;
  for(let index=0;index<values.length;index++){
   const value=values[index];
   if(value<lower)below++;
   else if(value>upper)above++;
   else{
    if(index===below)lowerWhisker=value;
    upperWhisker=value;
   }
   if(index%2048===2047)await checkpoint('scan');
  }
  return {type,box:{q1,median,q3,lowerWhisker,upperWhisker,below,above}};
 }
 const {histogram}=await numericHistogram(values,bins,checkpoint);
 if(type==='histogram')return histogram;
 const {metrics}=await numericProfile(values,{detail:'summary'},checkpoint);
 const mean=metrics.mean.value,deviation=metrics.sampleStdDev.value;
 const {lower:min,upper:firstUpper}=histogram.bins[0],max=histogram.bins.at(-1).upper;
 if(!Number.isFinite(mean)||!Number.isFinite(deviation)||deviation<=0||firstUpper===min){
  return {...histogram,type,fit:null};
 }
 const scale=Math.max(Math.abs(min),Math.abs(max));
 const relativeDeviation=deviation/scale,binWidth=(firstUpper/scale-min/scale)/relativeDeviation;
 const multiplier=values.length*binWidth/Math.sqrt(2*Math.PI);
 if(!Number.isFinite(multiplier)||multiplier<=0)return {...histogram,type,fit:null};
 const curve=Array.from({length:81},(_,index)=>{
  const fraction=index/80;
  const value=min*(1-fraction)+max*fraction;
  const z=(value/scale-mean/scale)/relativeDeviation;
  return [value,multiplier*Math.exp(-.5*z*z)];
 });
 return {...histogram,type,fit:{mean,deviation,curve}};
}
