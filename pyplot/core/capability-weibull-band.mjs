import {studentCritical} from './scatter-fit-intervals.mjs';

// Log-percentile delta method using observed Weibull likelihood curvature.
// For repeated measurements the variance uses one score total per independent row.
export function weibullPercentileBand(model,values,rows){
  if(model.id!=='weibull')return {reason:'Requires a two-parameter Weibull fit.'};
  if(model.historical)return {reason:'Shape and scale are both fixed.'};
  const {scale,shape}=model.parameters;
  const freeScale=model.fixed?.scale===undefined,freeShape=model.fixed?.shape===undefined;
  const logScale=Math.log(scale);
  let aa=0,ab=0,bb=0,ma=0,mab=0,mb=0,groups=0;
  for(let i=0;i<values.length;){
    const row=rows[i];
    let sa=0,sb=0;
    do{
      // The scale score is divided by shape to keep the information matrix well scaled.
      const value=values[i++],relative=(value-scale)/scale;
      const t=shape*(Math.abs(relative)<.5?Math.log1p(relative):Math.log(value)-logScale);
      const u=Math.exp(t),delta=Math.expm1(t);
      sa+=delta;sb+=1-t*delta;
      aa+=u;ab-=delta+t*u;bb+=t*delta+t*t*u;
    }while(i<values.length&&rows[i]===row);
    ma+=sa*sa;mab+=sa*sb;mb+=sb*sb;groups++;
  }
  const clustered=groups<values.length,parameterCount=Number(freeScale)+Number(freeShape);
  const determinant=aa*bb-ab*ab;
  const stable=freeScale&&freeShape?aa>0&&bb>0&&determinant>1e-12*aa*bb:(freeScale?aa:bb)>0;
  if(groups<=parameterCount||!stable||![aa,ab,bb,ma,mab,mb].every(Number.isFinite))
    return {reason:'Too little information to estimate percentile uncertainty.'};
  const a=freeScale?(freeShape?bb/determinant:1/aa):0;
  const b=freeScale&&freeShape?-ab/determinant:0;
  const c=freeShape?(freeScale?aa/determinant:1/bb):0;
  const critical=clustered?studentCritical(groups-1,.95):1.959963984540054;
  const correction=clustered?groups/(groups-1):1;
  return {clustered,limits(probability){
    const z=Math.log(-Math.log1p(-probability)),gradientA=1/shape,gradientB=-z/shape;
    const va=a*gradientA+b*gradientB,vb=b*gradientA+c*gradientB;
    const variance=clustered?correction*(ma*va*va+2*mab*va*vb+mb*vb*vb):gradientA*va+gradientB*vb;
    const margin=critical*Math.sqrt(Math.max(0,variance)),estimate=logScale+z/shape;
    return {lo:Math.exp(estimate-margin),hi:Math.exp(estimate+margin)};
  }};
}
