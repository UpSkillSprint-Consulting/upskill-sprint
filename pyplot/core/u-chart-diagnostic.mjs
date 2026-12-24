import {modelQuantile} from './distribution-fit.mjs';

const normal={family:'normal',parameters:{location:0,scale:1}};
const score=p=>modelQuantile(normal,p);

// Minitab's U Chart Diagnostic uses the Freeman–Tukey transform and Blom normal scores.
export function uChartDiagnostic(points){
 const baseline=points.filter(point=>point.estimate&&point.value!==null);
 const n=baseline.length;
 const totalDefects=baseline.reduce((sum,point)=>sum+point.raw,0);
 if(n<4||totalDefects===0)return null;
 const meanExposure=baseline.reduce((sum,point)=>sum+point.exposure/n,0);
 const sorted=baseline.map(({row,value})=>{
  const adjusted=value*meanExposure;
  return {row,transformed:Math.sqrt(adjusted)+Math.sqrt(adjusted+1)};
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
 const ratio=fit?100/slope:null;
 const lower=60,upperLimit=100*Math.exp(.182+5.75/n+.195/(totalDefects/n));
 const upper=Number.isFinite(upperLimit)?upperLimit:null;
 const stride=Math.ceil(n/5000);
 const pointsForPlot=stride===1?sorted:sorted.filter((_,index)=>index%stride===0||index===n-1);
 return {baseline:n,fit,ratio,lower,upper,points:pointsForPlot,
  decision:ratio===null?'unavailable':ratio<lower?'under':upper===null?'unavailable':ratio>upper?'over':'expected'};
}

export const U_DIAGNOSTIC_PERCENTAGES=[1,5,10,25,50,75,90,95,99];
export const U_DIAGNOSTIC_TICKS=U_DIAGNOSTIC_PERCENTAGES.map(percent=>score(percent/100));
