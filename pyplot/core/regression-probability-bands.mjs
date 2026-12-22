import {distributionRankPosition} from './probability-plotting-position.mjs';
import {probabilityScore} from './distribution-fit.mjs';
import {distributionSampler} from './distribution-diagnostics.mjs';
import {gammaCdf} from './histogram-distribution-fit.mjs';

const standard={family:'normal',parameters:{location:0,scale:1}};
const replicationCount=199;
const rankProbability=(rank,n)=>distributionRankPosition(rank,rank+1,n);

function chiSquareQuantile(df,p){
  let a=0,b=2*df+128;
  for(let i=0;i<60;i++){
    const middle=(a+b)/2;
    if(gammaCdf(df/2,middle/2)<p)a=middle;else b=middle;
  }
  return (a+b)/2;
}

export function regressionProbabilityBand(ols,predictor,leverage,standardized,mode){
  const scale=ols?.residualSE,n=predictor.length;
  if(!ols?.regular||!(scale>0)||n<3)return {reason:'A fit with positive residual variation is required.'};
  if(mode==='none')return {points:[]};
  if(mode==='auto')mode=standardized?'reference':'fitted';
  const included=predictor.map((_,i)=>i).filter(i=>!standardized||leverage[i]<1);
  const count=Math.min(65,included.length);
  const ranks=Array.from({length:count},(_,i)=>Math.round(i*(included.length-1)/Math.max(1,count-1)));
  if(mode==='fitted'){
    if(standardized)return {reason:'Fitted scale intervals are available for raw residuals. Standardized residuals have unit scale.'};
    const lo=scale*Math.sqrt(ols.df/chiSquareQuantile(ols.df,.975));
    const hi=scale*Math.sqrt(ols.df/chiSquareQuantile(ols.df,.025));
    return {label:'95% fitted normal percentile confidence band',points:ranks.map(rank=>{
      const p=rankProbability(rank,n),z=probabilityScore(standard,p);
      return {p,lo:Math.min(z*lo,z*hi),hi:Math.max(z*lo,z*hi)};
    })};
  }
  if(n*replicationCount>1_000_000)return {reason:'The residual group exceeds the reference-band simulation budget.'};
  const draws=ranks.map(()=>[]);
  const design=predictor.map(x=>(x/ols.scaleX-ols.centerX)/Math.sqrt(ols.xx));
  const sample=new Float64Array(n),ordered=new Float64Array(included.length),random=distributionSampler(standard);
  for(let replicate=0;replicate<replicationCount;replicate++){
    let mean=0,projection=0;
    for(let i=0;i<n;i++){const u=random();sample[i]=u;mean+=u/n;projection+=design[i]*u;}
    let squares=0;
    for(let i=0;i<n;i++){const u=sample[i]-mean-projection*design[i];sample[i]=u;squares+=u*u;}
    const residualSD=Math.sqrt(squares/ols.df);
    for(const [i,row] of included.entries()){
      ordered[i]=standardized?sample[row]/(residualSD*Math.sqrt(1-leverage[row])):scale*sample[row];
    }
    ordered.sort();
    for(const [i,rank] of ranks.entries())draws[i].push(ordered[rank]);
  }
  return {label:'95% pointwise normal residual reference band',points:ranks.map((rank,i)=>{
    const sample=draws[i].sort((a,b)=>a-b);
    return {p:rankProbability(rank,included.length),lo:sample[4],hi:sample[194]};
  })};
}
