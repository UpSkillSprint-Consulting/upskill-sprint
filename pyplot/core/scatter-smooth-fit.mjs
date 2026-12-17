import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {scatterSampleIndex} from './scatter-design.mjs';

export const MIN_LOWESS_SPAN=.05;
export const DEFAULT_LOWESS_SPAN=.67;
export const MAX_AVERAGE_WINDOW=1000;
export const DEFAULT_AVERAGE_WINDOW=5;
const MAX_CURVE_POINTS=257;
const LOWESS_WORK_BUDGET=12_000_000;
const code='INVALID_STATISTICAL_REQUEST';

export function normalizeSmoothFit(input,categoryColumnId){
 checkFields(input,['method','scope','span','window'],code);
 const {method,scope,span,window}=input;
 if(!['all','category'].includes(scope)||scope==='category'&&!categoryColumnId){
  throw new DataError(code,'Choose an overall trendline or select a grouping column for trendlines by category.');
 }
 if(method==='lowess'&&!Object.hasOwn(input,'window')&&Number.isFinite(span)&&span>=MIN_LOWESS_SPAN&&span<=1){
  return {method,scope,span};
 }
 if(method==='moving-average'&&!Object.hasOwn(input,'span')&&Number.isInteger(window)&&window>=2&&window<=MAX_AVERAGE_WINDOW){
  return {method,scope,window};
 }
 throw new DataError(code,'Choose a LOWESS span from 5% to 100% or a moving-average window from 2 to 1,000 pairs.');
}

export const trendlineName=method=>method==='lowess'?'LOWESS':method==='moving-average'?'moving average':'linear fit';

async function sortedGroups(x,categories,checkpoint){
 const labels=categories?.labels??['All pairs'];
 const counts=new Uint32Array(labels.length),membership=categories?.membership;
 if(!membership)counts[0]=x.length;
 else for(let index=0;index<x.length;index++){
  counts[membership[index]]++;
  if(index%2048===2047)await checkpoint('scan');
 }
 const orders=Array.from(counts,count=>new Uint32Array(count)),next=new Uint32Array(labels.length);
 for(let index=0;index<x.length;index++){
  const group=membership?.[index]??0;
  orders[group][next[group]++]=index;
  if(index%2048===2047)await checkpoint('scan');
 }
 for(const order of orders){
  await checkpoint('sort');
  order.sort((a,b)=>x[a]-x[b]||a-b);
  await checkpoint('sort');
 }
 return {labels,orders};
}

const powerScale=magnitude=>magnitude?2**Math.min(1023,Math.floor(Math.log2(magnitude))):1;

function meanWindow(order,y,start,end){
 let min=Infinity,max=-Infinity;
 for(let index=start;index<end;index++){
  const value=y[order[index]];
  min=Math.min(min,value);max=Math.max(max,value);
 }
 const scale=powerScale(Math.max(Math.abs(min),Math.abs(max)));
 let sum=0,correction=0;
 for(let index=start;index<end;index++){
  const value=y[order[index]]/scale,next=sum+value;
  correction+=Math.abs(sum)>=Math.abs(value)?(sum-next)+value:(value-next)+sum;
  sum=next;
 }
 return Math.max(min,Math.min(max,((sum+correction)/(end-start))*scale));
}

async function movingAverage(order,x,y,window,checkpoint){
 const windows=order.length-window+1,shown=Math.min(MAX_CURVE_POINTS,windows);
 const curve={x:[],y:[]};
 for(let index=0;index<shown;index++){
  const start=scatterSampleIndex(index,shown,windows),end=start+window;
  curve.x.push(x[order[end-1]]);
  curve.y.push(meanWindow(order,y,start,end));
  await checkpoint('scan');
 }
 return {...curve,sampled:shown<windows};
}

async function localPrediction(order,x,y,target,left,right,span,halfScale,checkpoint){
 const offset=value=>halfScale?value/2-target/2:value-target;
 let magnitude=0;
 for(let index=left;index<right;index++){
  const row=order[index];
  if(!span||Math.abs(offset(x[row]))<span)magnitude=Math.max(magnitude,Math.abs(y[row]));
  if((index-left)%2048===2047)await checkpoint('scan');
 }
 const yScale=powerScale(magnitude);
 let weightSum=0,mx=0,my=0,variance=0,covariance=0;
 for(let index=left;index<right;index++){
  const row=order[index],u=span?offset(x[row])/span:0;
  const kernel=span?Math.max(0,1-Math.abs(u)**3):1,weight=kernel**3;
  if(weight>0){
   const response=y[row]/yScale;
   weightSum+=weight;
   const dx=u-mx,dy=response-my;
   mx+=dx*weight/weightSum;
   my+=dy*weight/weightSum;
   variance+=weight*dx*(u-mx);
   covariance+=weight*dx*(response-my);
  }
  if((index-left)%2048===2047)await checkpoint('scan');
 }
 return (variance>0?my-mx*(covariance/variance):my)*yScale;
}

async function lowess(order,x,y,fraction,limit,checkpoint){
 const n=order.length;
 const neighbors=Math.min(n,Math.max(3,Math.floor(fraction*n)));
 const shown=Math.min(n,limit),curve={x:[],y:[]};
 const halfScale=!Number.isFinite(x[order[n-1]]-x[order[0]]);
 const distance=(a,b)=>halfScale?a/2-b/2:a-b;
 let left=0,moves=0;
 for(let index=0;index<shown;index++){
  const rank=scatterSampleIndex(index,shown,n),target=x[order[rank]];
  if(curve.x.at(-1)===target)continue;
  while(left+neighbors<n&&distance(target,x[order[left]])>distance(x[order[left+neighbors]],target)){
   left++;
   if(++moves%2048===0)await checkpoint('scan');
  }
  let start=left,end=left+neighbors;
  const bandwidth=Math.max(distance(target,x[order[start]]),distance(x[order[end-1]],target));
  if(bandwidth===0){
   // Every observation exactly at the target has equal weight, including ties outside the window.
   while(start>0&&x[order[start-1]]===target){start--;if(++moves%2048===0)await checkpoint('scan');}
   while(end<n&&x[order[end]]===target){end++;if(++moves%2048===0)await checkpoint('scan');}
  }
  const prediction=await localPrediction(order,x,y,target,start,end,bandwidth,halfScale,checkpoint);
  if(!Number.isFinite(prediction))return null;
  curve.x.push(target);curve.y.push(prediction);
  await checkpoint('scan');
 }
 return {...curve,sampled:shown<n};
}

export async function fitScatterSmooth(alignment,categories,settings,checkpoint){
 const {x,y}=alignment,{labels,orders}=await sortedGroups(x,categories,checkpoint),fits=[];
 const limit=Math.max(2,Math.min(MAX_CURVE_POINTS,Math.floor(LOWESS_WORK_BUDGET/Math.max(1,x.length))));
 for(const [index,order] of orders.entries()){
  const result={label:labels[index],n:order.length,method:settings.method};
  const unavailable=reason=>fits.push({...result,ok:false,reason});
  if(settings.method==='lowess'){
   if(order.length<3||x[order[0]]===x[order.at(-1)]){
    unavailable('LOWESS requires at least three pairs and two distinct X values.');
    continue;
   }
   const curve=await lowess(order,x,y,settings.span,limit,checkpoint);
   if(curve)fits.push({...result,ok:true,span:settings.span,...curve});
   else unavailable('A LOWESS prediction exceeded the supported numeric range.');
  }else if(order.length<settings.window){
   unavailable('This series has fewer pairs than the moving-average window.');
  }else{
   const curve=await movingAverage(order,x,y,settings.window,checkpoint);
   fits.push({...result,ok:true,window:settings.window,...curve});
  }
 }
 return fits;
}
