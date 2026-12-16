const statistics=()=>({n:0,x:0,y:0,xx:0,yy:0,xy:0,min:Infinity,max:-Infinity});

export async function fitScatterLines(alignment,categories,checkpoint){
 const {x,y}=alignment;
 let scaleX=0,scaleY=0;
 for(let index=0;index<x.length;index++){
  scaleX=Math.max(scaleX,Math.abs(x[index]));scaleY=Math.max(scaleY,Math.abs(y[index]));
  if(index%2048===2047)await checkpoint('scan');
 }
 scaleX||=1;scaleY||=1;
 const labels=categories?.labels??['All pairs'],groups=labels.map(statistics);
 for(let index=0;index<x.length;index++){
  const group=groups[categories?.membership[index]??0],a=x[index]/scaleX,b=y[index]/scaleY;
  group.n++;
  const dx=a-group.x,dy=b-group.y;
  group.x+=dx/group.n;group.y+=dy/group.n;
  group.xx+=dx*(a-group.x);group.yy+=dy*(b-group.y);group.xy+=dx*(b-group.y);
  group.min=Math.min(group.min,x[index]);group.max=Math.max(group.max,x[index]);
  if(index%2048===2047)await checkpoint('scan');
 }
 return groups.map((group,index)=>{
  const label=labels[index],n=group.n;
  if(n<2||group.xx<=0)return {label,n,ok:false,reason:'At least two distinct X values are required.'};
  const gradient=group.xy/group.xx;
  const intercept=(group.y-gradient*group.x)*scaleY;
  const slope=gradient===0?0:gradient/scaleX*scaleY;
  const endpoints=[group.min,group.max];
  const predictions=endpoints.map(value=>(group.y+gradient*(value/scaleX-group.x))*scaleY);
  if(![slope,intercept,...predictions].every(Number.isFinite)){
   return {label,n,ok:false,reason:'The fitted coefficients or predictions exceed the supported numeric range.'};
  }
  const correlation=group.yy>0?group.xy/Math.sqrt(group.xx)/Math.sqrt(group.yy):null;
  const rSquared=correlation===null?null:Math.min(1,correlation*correlation);
  return {label,n,ok:true,slope,intercept,rSquared,x:endpoints,y:predictions};
 });
}
