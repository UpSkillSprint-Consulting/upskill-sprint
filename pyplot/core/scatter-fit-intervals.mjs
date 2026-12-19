import {pearsonPValue} from './correlation-heatmap.mjs';

export const SCATTER_FIT_INTERVALS=Object.freeze([
 ['', 'Fit line only'],['confidence','95% confidence interval (CI)'],
 ['prediction','95% prediction interval (PI)'],['both','Both 95% intervals (CI and PI)'],
]);
export const REGRESSION_INTERVALS=Object.freeze([
 ['', 'Fit line only'],['confidence','Confidence interval (CI)'],
 ['prediction','Prediction interval (PI)'],['both','Both intervals (CI and PI)'],
]);

export const usesScatterFitPresentation=options=>Boolean(options.fitIntervals||options.fitEquation||options.fitRSquared);

// Integrate the Student t density using t = sqrt(df) * tan(theta).
// For larger df, the normal-quantile expansion avoids a long recurrence.
export function critical95(df){
 if(df>64){
  const z=1.959963984540054,q=z*z;
  return z*(1+(q+1)/(4*df)+(5*q*q+16*q+3)/(96*df**2)+
   (3*q**3+19*q*q+17*q-15)/(384*df**3));
 }
 function integral(theta){
  const sin=Math.sin(theta),cos=Math.cos(theta),power=df-1;
  let result=power%2?sin:theta;
  for(let k=2+power%2;k<=power;k+=2)result=(sin*cos**(k-1)+(k-1)*result)/k;
  return result;
 }
 const target=.95*integral(Math.PI/2);
 let low=0,high=16;
 for(let i=0;i<46;i++){
  const mid=(low+high)/2;
  if(integral(Math.atan(mid/Math.sqrt(df)))<target)low=mid;
  else high=mid;
 }
 return (low+high)/2;
}

export function studentTail(t,df){
 if(!Number.isFinite(t))return Math.abs(t)===Infinity?0:null;
 return pearsonPValue(Math.abs(t)/Math.hypot(t,Math.sqrt(df)),df+2);
}

export function studentCritical(df,level){
 let low=0,high=2;
 while(studentTail(high,df)>1-level)high*=2;
 for(let i=0;i<48;i++){
  const middle=(low+high)/2;
  if(studentTail(middle,df)>1-level)low=middle;else high=middle;
 }
 return (low+high)/2;
}

export function scatterFitIntervals(group,gradient,mode,level){
 const {n,xx,scaleX,scaleY,min,max,sse}=group;
 if(n<3)return {intervalReason:'At least three eligible pairs are required for fit intervals.'};
 const multiplier=(level===undefined?critical95(n-2):studentCritical(n-2,level))*Math.sqrt(sse/(n-2));
 const x=[],intervals={};
 if(mode!=='prediction')intervals.confidence={lower:[],upper:[]};
 if(mode!=='confidence')intervals.prediction={lower:[],upper:[]};
 const positions=Array.from({length:81},(_,index)=>min*(1-index/80)+max*(index/80));
 positions.push(Math.max(min,Math.min(max,group.x*scaleX)));
 for(const value of [...new Set(positions)].sort((a,b)=>a-b)){
  const centered=value/scaleX-group.x,estimate=group.y+gradient*centered;
  const leverage=1/n+centered*(centered/xx);
  x.push(value);
  for(const [kind,{lower,upper}] of Object.entries(intervals)){
   const spread=multiplier*Math.sqrt(leverage+(kind==='prediction'?1:0));
   const bounds=[(estimate-spread)*scaleY,(estimate+spread)*scaleY];
   if(!bounds.every(Number.isFinite))return {intervalReason:'The fit interval exceeds the supported numeric range.'};
   lower.push(bounds[0]);upper.push(bounds[1]);
  }
 }
 return {intervals:{x,...intervals},...(level===undefined?{}:{intervalLevel:level})};
}
