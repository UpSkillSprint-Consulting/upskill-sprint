// Distribution Shadowing: how far a fitted curve has to slide for a chosen percentage to fall outside the
// specification limits. The curve keeps its shape and spread. The data and the original fit are never changed.
import {logGamma} from './histogram-distribution-fit.mjs';
import {probabilityQuantile} from './probability-distributions.mjs';

export const SHADOW_TAILS=Object.freeze([['lower','Lower tail'],['upper','Upper tail'],['combined','Combined tails']]);
export const MAX_SHADOW_SOLUTIONS=6;
const EULER=.5772156649015329;
const none={mean:NaN,sd:NaN};
const spread=(mean,variance)=>({mean,sd:variance>=0?Math.sqrt(variance):NaN});
const gammaOf=x=>Math.exp(logGamma(x));
const weibull=(shape,scale,threshold=0)=>{const g=gammaOf(1+1/shape);return spread(threshold+scale*g,scale*scale*Math.max(0,gammaOf(1+2/shape)-g*g));};
const lognormal=(location,scale,threshold=0)=>{
 const mean=Math.exp(location+scale*scale/2);return {mean:threshold+mean,sd:mean*Math.sqrt(Math.expm1(scale*scale))};
};
const loglogistic=(shape,scale,threshold=0)=>{
 if(shape<=1)return none;
 const b=Math.PI/shape,mean=scale*b/Math.sin(b);
 return spread(threshold+mean,shape>2?scale*scale*2*b/Math.sin(2*b)-mean*mean:NaN);
};
const gamma=(shape,scale,threshold=0)=>spread(threshold+shape*scale,shape*scale*scale);
// Every continuous distribution of the catalog. A discrete one only takes separate values, so it cannot slide by any amount.
const moments={
 normal:(mean,sd)=>({mean,sd}),'student-t':v=>v>1?spread(0,v>2?v/(v-2):NaN):none,
 f:(a,b)=>b>2?spread(b/(b-2),b>4?2*b*b*(a+b-2)/(a*(b-2)**2*(b-4)):NaN):none,
 'chi-square':v=>spread(v,2*v),uniform:(a,b)=>spread((a+b)/2,(b-a)**2/12),beta:(a,b)=>spread(a/(a+b),a*b/((a+b)**2*(a+b+1))),
 cauchy:()=>none,exponential:scale=>spread(scale,scale*scale),'exponential-2':(scale,threshold)=>spread(threshold+scale,scale*scale),
 gamma,'gamma-3':gamma,laplace:(location,scale)=>spread(location,2*scale*scale),
 'largest-extreme':(location,scale)=>spread(location+EULER*scale,(Math.PI*scale)**2/6),
 'smallest-extreme':(location,scale)=>spread(location-EULER*scale,(Math.PI*scale)**2/6),
 logistic:(location,scale)=>spread(location,(Math.PI*scale)**2/3),loglogistic,'loglogistic-3':loglogistic,lognormal,'lognormal-3':lognormal,
 triangular:(a,m,b)=>spread((a+m+b)/3,(a*a+m*m+b*b-a*m-a*b-m*b)/18),weibull,'weibull-3':weibull,
};
export const canShadow=id=>Object.hasOwn(moments,id);
/** Mean and standard deviation. Either is NaN when the distribution has none, as for Cauchy. */
export function modelMoments(model){return canShadow(model.id)?moments[model.id](...model.values):none;}
export function shiftModel(model,shift){
 return {...model,pdf:x=>model.pdf(x-shift),cdf:x=>model.cdf(x-shift),sf:x=>model.sf(x-shift),low:model.low+shift,high:model.high+shift};
}
/** The share outside each limit. A limit that is not set has none. */
export function tailsOf(model,lower,upper){
 const below=lower===null?0:model.cdf(lower),above=upper===null?0:model.sf(upper),total=Math.min(1,below+above);
 return {below,above,total,yield:1-total};
}

// Sliding the curve by d is the same as sliding the limits by -d, so u = LSL - d is the only unknown. The total outside
// a window of fixed width falls to a smallest value and rises again, once for each peak of the curve.
function combined(model,lower,upper,target){
 const width=upper-lower,outside=u=>model.cdf(u)+model.sf(u+width);
 const marks=[];
 for(let i=1;i<=9;i++)marks.push(10**-i,1-10**-i);
 for(let i=1;i<240;i++)marks.push(i/240);
 const places=marks.map(p=>probabilityQuantile(model,p)).filter(Number.isFinite);
 const start=Math.min(...places)-width,end=Math.max(...places),middle=probabilityQuantile(model,.02)-width,far=probabilityQuantile(model,.98);
 const grid=[start,end,...places,...places.map(x=>x-width)];
 for(let i=0;i<=1200;i++)grid.push(middle+(far-middle)*i/1200);
 const xs=[...new Set(grid)].sort((a,b)=>a-b),points=xs.map(u=>({u,y:outside(u)}));
 const lows=[];
 for(let i=1;i<points.length-1;i++){
  if(points[i].y>points[i-1].y||points[i].y>points[i+1].y)continue;
  let a=points[i-1].u,b=points[i+1].u;
  const ratio=(Math.sqrt(5)-1)/2;
  let c=b-ratio*(b-a),d=a+ratio*(b-a),yc=outside(c),yd=outside(d);
  for(let step=0;step<90&&b-a>Number.EPSILON*(Math.abs(a)+Math.abs(b));step++){
   if(yc<=yd){b=d;d=c;yd=yc;c=b-ratio*(b-a);yc=outside(c);}else{a=c;c=d;yc=yd;d=a+ratio*(b-a);yd=outside(d);}
  }
  const best=[{u:(a+b)/2,y:outside((a+b)/2)},points[i]].sort((p,q)=>p.y-q.y)[0];
  lows.push(best);
 }
 const all=[...points,...lows].sort((a,b)=>a.u-b.u),least=all.reduce((a,b)=>b.y<a.y?b:a);
 // Along a flat stretch, as for a uniform curve wider than the limits, take the place nearest the present one.
 const flat=all.filter(point=>point.y-least.y<=1e-12).reduce((a,b)=>Math.abs(b.u-lower)<Math.abs(a.u-lower)?b:a);
 const minimum={share:flat.y,shift:lower-flat.u};
 if(target<flat.y-1e-9)return {shifts:[],minimum};
 if(target<=flat.y+1e-9)return {shifts:[minimum.shift],minimum};
 const shifts=[];
 for(let i=1;i<all.length;i++){
  let a=all[i-1],b=all[i];
  if((a.y-target)*(b.y-target)>0||a.y===target)continue;
  const falling=a.y>b.y;let low=a.u,high=b.u;
  for(let step=0;step<200;step++){
   const mid=(low+high)/2;
   if(mid===low||mid===high)break;
   if(outside(mid)>target===falling)low=mid;else high=mid;
  }
  shifts.push(lower-(low+high)/2);
 }
 const scale=Math.abs(far-middle);
 return {minimum,shifts:shifts.sort((a,b)=>a-b).filter((shift,i)=>!i||shift-shifts[i-1]>scale*1e-9).slice(0,MAX_SHADOW_SOLUTIONS)};
}

/**
 * Every shift that puts `target` (a share between 0 and 1) outside the limits, from left to right.
 * No solutions comes with `minimum`, the smallest share that can be reached and where.
 */
export function solveShadow(model,{tail,target,lower,upper}){
 if(!canShadow(model.id))throw new RangeError('Distribution Shadowing needs a continuous distribution. '+model.label+' only takes separate values, so it cannot slide by any amount.');
 if(!(target>0&&target<1))throw new RangeError('Enter a target nonconformance above 0% and below 100%.');
 if(lower===null&&upper===null)throw new RangeError('Enter a lower or an upper specification limit.');
 if(lower!==null&&upper!==null&&!(lower<upper))throw new RangeError('The lower specification limit must be less than the upper limit.');
 if(tail==='lower'&&lower===null)throw new RangeError('The lower tail needs a lower specification limit.');
 if(tail==='upper'&&upper===null)throw new RangeError('The upper tail needs an upper specification limit.');
 let shifts,minimum=null;
 if(tail==='combined'&&lower!==null&&upper!==null)({shifts,minimum}=combined(model,lower,upper,target));
 // With one limit the total is that one tail.
 else if(tail==='lower'||tail==='combined'&&upper===null)shifts=[lower-probabilityQuantile(model,target)];
 else shifts=[upper-probabilityQuantile(model,1-target)];
 if(!shifts.every(Number.isFinite))throw new RangeError('The shift could not be calculated for this distribution.');
 const {mean}=modelMoments(model);
 return {minimum:minimum&&{...minimum,mean:mean+minimum.shift},
  solutions:shifts.map(shift=>({shift,mean:mean+shift,tails:tailsOf(shiftModel(model,shift),lower,upper)}))};
}
export function pickSolution(solutions,choice){
 return solutions[Number(choice)-1]??solutions.reduce((best,item)=>!best||Math.abs(item.shift)<Math.abs(best.shift)?item:best,null);
}
export const direction=shift=>shift<0?'Left':shift>0?'Right':'No shift';

/** Equal bins over the data, as in PyPlot's Histogram: Sturges unless a number is given. */
export function shadowBins(points,requested=null){
 const n=points.length,min=points[0],max=points[n-1];
 if(!(max>min))return [];
 const count=requested??Math.ceil(Math.log2(n))+1,width=(max-min)/count,counts=Array(count).fill(0);
 for(const x of points)counts[Math.min(count-1,Math.floor((x-min)/width))]++;
 return counts.map((value,i)=>({lower:min+i*width,upper:i===count-1?max:min+(i+1)*width,count:value,density:value/(n*width)}));
}
/** Enough decimals for the spread of the data, so that a wall of 0.312 does not read as 0.31. */
export function shadowPlaces(sd,fallback=2){return Number.isFinite(sd)&&sd>0?Math.max(2,Math.min(8,2-Math.floor(Math.log10(sd)))):fallback;}
