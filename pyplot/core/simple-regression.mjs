import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';

const finite=value=>Number.isFinite(value)?value:null;

function designConditionNumber(group){
 const scale=Math.max(1,group.scaleX);
 const predictorScale=group.scaleX/scale;
 const intercept=group.n/scale/scale;
 const mean=group.x*predictorScale;
 const predictor=group.xx*predictorScale**2+group.n*mean**2;
 const cross=group.n*mean/scale;
 const largest=(intercept+predictor+Math.hypot(intercept-predictor,2*cross))/2;
 const determinantRoot=Math.sqrt(group.n*group.xx)*predictorScale/scale;
 return finite(largest/determinantRoot);
}

// D’Agostino–Pearson uses normal transforms of the moment skewness and kurtosis.
function omnibus(n,skewness,kurtosis){
 if(n<8)return null;
 const skewVariance=6*(n-2)/((n+1)*(n+3));
 const skewFourth=3*(n*n+27*n-70)*(n+1)*(n+3)/((n-2)*(n+5)*(n+7)*(n+9));
 const w=Math.sqrt(2*(skewFourth-1))-1;
 const skewZ=Math.asinh(skewness*Math.sqrt((w-1)/(2*skewVariance)))/Math.sqrt(Math.log(w)/2);
 const kurtMean=3*(n-1)/(n+1);
 const kurtVariance=24*n*(n-2)*(n-3)/((n+1)**2*(n+3)*(n+5));
 const kurtShape=6*(n*n-5*n+2)/((n+7)*(n+9))*Math.sqrt(6*(n+3)*(n+5)/(n*(n-2)*(n-3)));
 const a=6+8/kurtShape*(2/kurtShape+Math.hypot(1,2/kurtShape));
 const denominator=1+(kurtosis-kurtMean)/Math.sqrt(kurtVariance)*Math.sqrt(2/(a-4));
 const normalizer=2/(9*a);
 const kurtZ=(1-normalizer-Math.cbrt((1-2/a)/denominator))/Math.sqrt(normalizer);
 return finite(skewZ**2+kurtZ**2);
}

export function coefficientSummary(group,gradient,slope,intercept,rSquared,level){
 const {n,xx,yy,sse,scaleX,scaleY}=group,df=n-2;
 const residualScale=df>0?Math.sqrt(sse/df):null;
 const regular=residualScale>Number.EPSILON*2;
 const critical=regular?studentCritical(df,level):null;
 const coefficient=(term,estimate,se)=>{
  const standardError=finite(se);
  const t=regular&&se>0?finite(estimate/se):null;
  const half=regular&&Number.isFinite(se)?critical*se:null;
  return {term,estimate,standardError,t,p:t===null?null:studentTail(t,df),
   lower:half===null?null:finite(estimate-half),upper:half===null?null:finite(estimate+half)};
 };
 const coefficients=[
  coefficient('Intercept',intercept,df>0?scaleY*residualScale*Math.sqrt(1/n+group.x**2/xx):null),
  coefficient('Predictor',slope,df>0?residualScale/Math.sqrt(xx)*(scaleY/scaleX):null),
 ];
 const t=coefficients[1].t;
 const logLikelihood=regular?-n/2*(Math.log(2*Math.PI)+1+Math.log(sse/n)+2*Math.log(scaleY)):null;
 const modelSS=gradient*group.xy;
 return {level,df,dfModel:1,rSquared,adjustedR2:rSquared===null||df<1?null:1-(1-rSquared)*(n-1)/df,
  conditionNumber:designConditionNumber(group),
  residualSE:df>0?finite(residualScale*scaleY):null,
  f:t===null?null:finite(t*t),p:coefficients[1].p,
  logLikelihood:finite(logLikelihood),aic:regular?finite(4-2*logLikelihood):null,
  bic:regular?finite(2*Math.log(n)-2*logLikelihood):null,
  modelSS:finite(modelSS*scaleY*scaleY),residualSS:finite(sse*scaleY*scaleY),
  totalSS:finite(yy*scaleY*scaleY),coefficients,
  centerX:group.x,centerY:group.y,gradient,scaleX,scaleY,xx,residualScale,regular};
}

export async function regressionResiduals(alignment,categories,fits,checkpoint){
 const {x,y}=alignment, fitted=new Float64Array(x.length),residual=new Float64Array(x.length);
 const standardized=new Float64Array(x.length),leverage=new Float64Array(x.length),cooks=new Float64Array(x.length);
 const moments=fits.map(()=>({previous:null,differences:0,squares:0,cubes:0,fourth:0}));
 for(let i=0;i<x.length;i++){
  const index=categories?.membership[i]??0,fit=fits[index],ols=fit?.ols;
  let estimate=NaN,error=NaN,standard=NaN,h=NaN,cook=NaN;
  if(ols){
   const centered=x[i]/ols.scaleX-ols.centerX,predicted=ols.centerY+ols.gradient*centered;
   const rawResidual=(y[i]/ols.scaleY-ols.centerY)-ols.gradient*centered;
   estimate=predicted*ols.scaleY;error=rawResidual*ols.scaleY;
   h=Math.min(1,1/fit.n+centered*(centered/ols.xx));
   if(ols.regular&&h<1){
    standard=(rawResidual/ols.residualScale)/Math.sqrt(1-h);
    cook=standard**2*h/(2*(1-h));
   }
   const group=moments[index],square=rawResidual*rawResidual;
   if(group.previous!==null)group.differences+=(rawResidual-group.previous)**2;
   group.previous=rawResidual;group.squares+=square;group.cubes+=square*rawResidual;group.fourth+=square*square;
  }
  fitted[i]=finite(estimate)??NaN;residual[i]=finite(error)??NaN;standardized[i]=finite(standard)??NaN;
  leverage[i]=h;cooks[i]=finite(cook)??NaN;
  if(i%2048===2047)await checkpoint('scan');
 }
 for(const [index,fit] of fits.entries()){
  const group=moments[index];
  if(!fit.ols?.regular){if(fit.ols)fit.ols.diagnostics=null;continue;}
  const variance=group.squares/fit.n;
  const skewness=group.cubes/fit.n/(variance**1.5),kurtosis=group.fourth/fit.n/(variance*variance);
  const jb=fit.n>=3?finite(fit.n/6*(skewness**2+(kurtosis-3)**2/4)):null;
  const omnibusStatistic=omnibus(fit.n,skewness,kurtosis);
  fit.ols.diagnostics={durbinWatson:finite(group.differences/group.squares),skewness:finite(skewness),
   kurtosis:finite(kurtosis),jarqueBera:jb,jarqueBeraP:jb===null?null:Math.exp(-jb/2),
   omnibus:omnibusStatistic,omnibusP:omnibusStatistic===null?null:Math.exp(-omnibusStatistic/2)};
 }
 return {fitted,residual,standardized,leverage,cooks};
}
