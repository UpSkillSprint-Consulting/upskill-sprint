import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const QUANTILE_REGRESSION_METHOD='regression.quantile.linear';
export const QUANTILE_REGRESSION_VERSION=1;
export const DEFAULT_REGRESSION_QUANTILES=Object.freeze([.05,.1,.25,.5,.75,.9,.95]);
const errorCode='INVALID_STATISTICAL_REQUEST';
const tolerance=2e-12;

export function normalizeQuantileRegression(input){
 checkFields(input,['method','version','quantiles'],errorCode);
 const {method=QUANTILE_REGRESSION_METHOD,version=QUANTILE_REGRESSION_VERSION,quantiles=DEFAULT_REGRESSION_QUANTILES}=input;
 if(method!==QUANTILE_REGRESSION_METHOD||version!==QUANTILE_REGRESSION_VERSION||!Array.isArray(quantiles)||
   !quantiles.length||quantiles.length>24||quantiles.some(q=>!Number.isFinite(q)||q<=0||q>=1)||
   new Set(quantiles).size!==quantiles.length){
  throw new DataError(errorCode,'Enter 1–24 distinct quantiles strictly between 0 and 1.');
 }
 return {method,version,quantiles:[...quantiles].sort((a,b)=>a-b)};
}

export function parseRegressionQuantiles(text){
 const tokens=String(text).trim().split(/[\s,]+/u);
 if(tokens.some(token=>!/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token))){
  throw new DataError(errorCode,'Enter quantiles as decimals separated by commas or spaces.');
 }
 return normalizeQuantileRegression({quantiles:tokens.map(Number)});
}

const pinball=(u,q)=>u>=0?q*u:(q-1)*u;
const interpolation=(a,b,f)=>a*(1-f)+b*f;

// Profile out the intercept with an empirical quantile of y − slope*x.
// The slope derivative is an interval when the residuals tied at that quantile
// share the remaining dual weight. Its extrema assign weight in X order.
async function profile(x,y,q,slope,checkpoint){
 const values=Array.from(y,(value,i)=>({value:value-slope*x[i],x:x[i]}));
 await checkpoint('sort');
 values.sort((a,b)=>a.value-b.value||a.x-b.x);
 const budget=q*values.length;
 const intercept=values[Math.max(0,Math.ceil(budget)-1)].value;
 let first=0,last=values.length-1,gradient=0,loss=0;
 while(values[first].value<intercept)first++;
 while(values[last].value>intercept)last--;
 for(let i=0;i<values.length;i++){
  const item=values[i];
  gradient+=(i<first?1-q:-q)*item.x;
  loss+=pinball(item.value-intercept,q);
 }
 let low=gradient,high=gradient,remaining=budget-first;
 for(let i=first;i<=last&&remaining>0;i++,remaining--){
  const weight=Math.min(1,remaining);
  low+=weight*values[i].x;
  high+=weight*values[last-(i-first)].x;
 }
 return {slope,intercept,loss:loss/values.length,low,high};
}

async function fitProfile(x,y,q,checkpoint){
 let steps=0;
 const evaluate=async slope=>{steps++;return profile(x,y,q,slope,checkpoint);};
 const zero=await evaluate(0);
 const criterion=tolerance*x.length;
 const optimal=state=>state.low<=criterion&&state.high>=-criterion;
 if(optimal(zero))return {best:zero,baseline:zero.loss,steps};
 const direction=zero.high<0?1:-1;
 let edge=await evaluate(direction),distance=1;
 while(!optimal(edge)&&(direction>0?edge.high<0:edge.low>0)&&steps<64){
  distance*=2;edge=await evaluate(direction*distance);
 }
 if(optimal(edge))return {best:edge,baseline:zero.loss,steps};
 if(direction>0?edge.high<0:edge.low>0)return {best:null,baseline:zero.loss,steps};
 let left=direction>0?zero:edge,right=direction>0?edge:zero;
 let best=left.loss<=right.loss?left:right;
 while(steps<140){
  const slope=interpolation(left.slope,right.slope,.5);
  if(slope===left.slope||slope===right.slope||
    right.slope-left.slope<=tolerance*Math.max(1,Math.abs(slope)))break;
  const next=await evaluate(slope);
  if(next.loss<best.loss)best=next;
  if(optimal(next)){best=next;break;}
  if(next.high<0)left=next;else right=next;
 }
 return {best,baseline:zero.loss,steps};
}

export async function fitQuantileRegression({x,y},config,checkpoint){
 const n=x.length,{method,version,quantiles}=config;
 if(n>10000||n*quantiles.length>70000)throw new DataError('STATISTICAL_RESOURCE_LIMIT',
  'Quantile regression supports up to 10,000 eligible rows and 70,000 row–quantile combinations. Select fewer quantiles or a smaller worksheet.');
 const result={method,version,engine:'bounded bivariate quantile-loss minimization',tolerance,n,models:[]};
 const unavailable=reason=>({...result,models:quantiles.map(q=>({q,reason}))});
 if(n<3)return unavailable('At least three eligible pairs are required.');
 let xMin=Infinity,xMax=-Infinity,yScale=0;
 for(let i=0;i<n;i++){
  xMin=Math.min(xMin,x[i]);xMax=Math.max(xMax,x[i]);yScale=Math.max(yScale,Math.abs(y[i]));
 }
 if(xMin===xMax)return unavailable('The predictor must contain at least two distinct values.');
 const center=xMin/2+xMax/2,xScale=Math.max(Math.abs(xMin-center),Math.abs(xMax-center));
 yScale||=1;
 const scaledX=Float64Array.from(x,value=>(value-center)/xScale),scaledY=Float64Array.from(y,value=>value/yScale);
 if(scaledX.some(value=>!Number.isFinite(value)))return unavailable('The predictor cannot be scaled at working precision.');
 for(const q of quantiles){
  const {best,baseline,steps}=await fitProfile(scaledX,scaledY,q,checkpoint);
  if(!best){result.models.push({q,steps,reason:'The solver could not bracket the optimum.'});continue;}
  const at=value=>yScale*(best.intercept+best.slope*((value-center)/xScale));
  const endpoints=[at(xMin),at(xMax)];
  const finite=value=>Number.isFinite(value)?value:null;
  if(endpoints.some(value=>!Number.isFinite(value))){
   result.models.push({q,steps,reason:'The fitted values exceed numeric precision.'});continue;
  }
  const scaleRatio=yScale/xScale;
  const slope=best.slope===0?0:Number.isFinite(scaleRatio)&&scaleRatio>0?
   best.slope*scaleRatio:best.slope/xScale*yScale;
  result.models.push({q,steps,x:[xMin,xMax],y:endpoints,slope:finite(slope),
   intercept:finite(best.slope===0?best.intercept*yScale:at(0)),
   meanLoss:finite(best.loss*yScale),baselineLoss:finite(baseline*yScale),
   pseudoR1:baseline>0?1-best.loss/baseline:null,
   thinTail:n*Math.min(q,1-q)<5});
 }
 const successful=result.models.filter(model=>!model.reason);
 result.crossing=successful.some((model,i)=>i>0&&model.y.some((value,j)=>{
  const previous=successful[i-1].y[j];
  return value<previous-Math.max(Math.abs(value),Math.abs(previous),yScale)*tolerance;
 }));
 return result;
}
