import {modelQuantile} from './distribution-fit.mjs';

const normal={family:'normal',parameters:{location:0,scale:1}};
const score=p=>modelQuantile(normal,p);

export const P_DIAGNOSTIC_PLOT_METHODS=Object.freeze([
 ['normal-scores','Normal scores (Blom)'],['median-rank','Median rank (Benard)'],
 ['mean-rank','Mean rank (Herd–Johnson)'],['hazen','Modified Kaplan–Meier (Hazen)'],['kaplan-meier','Kaplan–Meier'],
]);

export function pDiagnosticPlotScore(point,count,method){
 const {rank}=point;
 switch(method){
 case 'median-rank':return score((rank-.3)/(count+.4));
 case 'mean-rank':return score(rank/(count+1));
 case 'hazen':return score((rank-.5)/count);
 case 'kaplan-meier':return score(rank===count?1-.1/count:rank/count);
 default:return point.score;
 }
}

// Minitab's U Chart Diagnostic uses the Freeman–Tukey transform and Blom normal scores.
export const uChartDiagnostic=points=>attributeDiagnostic(points,false);
export const pChartDiagnostic=(points,include)=>attributeDiagnostic(points,true,include);

function attributeDiagnostic(points,proportion,include=point=>point.estimate){
 const baseline=points.filter(point=>point.value!==null&&include(point));
 const n=baseline.length;
 const totalDefects=baseline.reduce((sum,point)=>sum+point.raw,0);
 if(n<4||totalDefects===0)return null;
 const meanExposure=baseline.reduce((sum,point)=>sum+point.exposure/n,0);
 const pooled=totalDefects/meanExposure/n;
 const sorted=baseline.map(({row,value,raw,exposure})=>{
  const adjusted=(proportion?raw/exposure:value)*meanExposure;
  const transformed=proportion?Math.asin(Math.sqrt((adjusted+.375)/(meanExposure+.75))):
   Math.sqrt(adjusted)+Math.sqrt(adjusted+1);
  return {row,transformed};
 }).sort((a,b)=>a.transformed-b.transformed);
 if(!Number.isFinite(sorted.at(-1).transformed))return null;
 for(let start=0;start<n;){
  let end=start+1;
  while(end<n&&sorted[end].transformed===sorted[start].transformed)end++;
  const averageRank=(start+end+1)/2;
  const normalScore=score((averageRank-.375)/(n+.25));
  for(let index=start;index<end;index++)sorted[index].score=normalScore;
  start=end;
 }
 const quartile=p=>{
  const position=(n+1)*p-1,index=Math.floor(position);
  return sorted[index].transformed+(position-index)*(sorted[index+1].transformed-sorted[index].transformed);
 };
 const q1=quartile(.25),q3=quartile(.75);
 let count=0,xMean=0,yMean=0,xx=0,xy=0;
 for(const point of sorted){
  const x=point.transformed,y=point.score;
  point.inFit=x>=q1&&x<=q3;
  if(!point.inFit)continue;
  const dx=x-xMean,dy=y-yMean;
  count++;
  xMean+=dx/count;yMean+=dy/count;
  xx+=dx*(x-xMean);xy+=dx*(y-yMean);
 }
 const slope=xy/xx;
 const fit=slope>0&&Number.isFinite(slope)?{x:xMean,y:yMean,slope}:null;
 const observedRatio=fit?100/slope*(proportion?2*Math.sqrt(meanExposure):1):null;
 const ratio=Number.isFinite(observedRatio)?observedRatio:null;
 const lower=60,upperLimit=100*Math.exp(proportion?.185+5.62/n+.274/(meanExposure*pooled):
  .182+5.75/n+.195/(totalDefects/n));
 const upper=Number.isFinite(upperLimit)?upperLimit:null;
 const stride=Math.ceil(n/5000);
 const pointsForPlot=[];
 for(let index=0;index<n;index+=stride){
  const point=sorted[index];
  pointsForPlot.push(proportion?{...point,rank:index+1}:point);
 }
 if((n-1)%stride!==0)pointsForPlot.push(proportion?{...sorted.at(-1),rank:n}:sorted.at(-1));
 return {baseline:n,fit,ratio,lower,upper,points:pointsForPlot,
  decision:ratio===null?'unavailable':ratio<lower?'under':upper===null?'unavailable':ratio>upper?'over':'expected'};
}

export const U_DIAGNOSTIC_PERCENTAGES=[1,5,10,25,50,75,90,95,99];
export const U_DIAGNOSTIC_TICKS=U_DIAGNOSTIC_PERCENTAGES.map(percent=>score(percent/100));
