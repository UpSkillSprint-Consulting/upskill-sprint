import {scatterFitIntervals} from './scatter-fit-intervals.mjs';
import {coefficientSummary} from './simple-regression.mjs';

const statistics=()=>({n:0,x:0,y:0,xx:0,yy:0,xy:0,scaleX:0,scaleY:0,min:Infinity,max:-Infinity,sse:0});

function rescaleSlope(gradient,scaleX,scaleY){
 if(gradient===0)return 0;
 const ratio=scaleY/scaleX;
 if(Number.isFinite(ratio)&&ratio>0)return gradient*ratio;
 const adjusted=gradient*scaleY/scaleX;
 return Number.isFinite(adjusted)&&adjusted!==0?adjusted:gradient/scaleX*scaleY;
}

export async function fitScatterLines(alignment,categories,checkpoint,intervalMode,regression,intervalLevel=regression?.level){
 const {x,y}=alignment;
 const labels=categories?.labels??['All pairs'],groups=labels.map(statistics);
 for(let index=0;index<x.length;index++){
  const group=groups[categories?.membership[index]??0];
  group.scaleX=Math.max(group.scaleX,Math.abs(x[index]));group.scaleY=Math.max(group.scaleY,Math.abs(y[index]));
  if(index%2048===2047)await checkpoint('scan');
 }
 for(const group of groups){group.scaleX||=1;group.scaleY||=1;}
 for(let index=0;index<x.length;index++){
  const group=groups[categories?.membership[index]??0],a=x[index]/group.scaleX,b=y[index]/group.scaleY;
  group.n++;
  const dx=a-group.x,dy=b-group.y;
  group.x+=dx/group.n;group.y+=dy/group.n;
  group.xx+=dx*(a-group.x);group.yy+=dy*(b-group.y);group.xy+=dx*(b-group.y);
  group.min=Math.min(group.min,x[index]);group.max=Math.max(group.max,x[index]);
  if(index%2048===2047)await checkpoint('scan');
 }
 if(intervalMode||regression){
  const gradients=groups.map(group=>group.xx>0?group.xy/group.xx:0);
  for(let index=0;index<x.length;index++){
   const member=categories?.membership[index]??0,group=groups[member];
   const residual=(y[index]/group.scaleY-group.y)-gradients[member]*(x[index]/group.scaleX-group.x);
   group.sse+=residual*residual;
   if(index%2048===2047)await checkpoint('scan');
  }
 }
 return groups.map((group,index)=>{
  const label=labels[index],{n,scaleX,scaleY}=group;
  if(n<2||group.xx<=0)return {label,n,ok:false,reason:'At least two distinct X values are required.'};
  const gradient=group.xy/group.xx;
  const intercept=(group.y-gradient*group.x)*scaleY;
  const slope=rescaleSlope(gradient,scaleX,scaleY);
  const endpoints=[group.min,group.max];
  const predictions=endpoints.map(value=>(group.y+gradient*(value/scaleX-group.x))*scaleY);
  if(![slope,intercept,...predictions].every(Number.isFinite)){
   return {label,n,ok:false,reason:'The fitted coefficients or predictions exceed the supported numeric range.'};
  }
  const correlation=group.yy>0?group.xy/Math.sqrt(group.xx)/Math.sqrt(group.yy):null;
  const rSquared=correlation===null?null:Math.min(1,correlation*correlation);
  return {label,n,ok:true,slope,intercept,rSquared,x:endpoints,y:predictions,
   ...(intervalMode?scatterFitIntervals(group,gradient,intervalMode,intervalLevel):{}),
   ...(regression?{ols:coefficientSummary(group,gradient,slope,intercept,rSquared,regression.level)}:{})};
 });
}
