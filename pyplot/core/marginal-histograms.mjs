// The top trace uses the central X axis and the right trace uses the central Y axis.
// Filled SVG polygons work with both the Basic and the GL2D scatter renderer.
export function addMarginalHistograms(layout,marginals,colors){
 const traces=[];
 const top=marginals?.top?.bins.length>0,right=marginals?.right?.bins.length>0;
 if(!top&&!right)return traces;
 layout.xaxis.domain=[0,right ? .76 : 1];
 layout.yaxis.domain=[0,top ? .74 : 1];
 const countAxis={type:'linear',rangemode:'tozero',fixedrange:true,nticks:3,automargin:true,
  showgrid:false,zeroline:false,title:{text:'Count',font:{size:10}}};
 if(top)layout.yaxis2={...countAxis,domain:[.80,1],anchor:'x'};
 if(right)layout.xaxis2={...countAxis,domain:[.82,1],anchor:'y'};
 for(const [side,enabled,color] of [['top',top,colors[1]??colors[0]],['right',right,colors[2]??colors[0]]]){
  if(!enabled)continue;
  const values=[],counts=[];
  for(const {lower,upper,count} of marginals[side].bins){
   values.push(lower,lower,upper,upper,lower,null);
   counts.push(0,count,count,0,0,null);
  }
  const horizontal=side==='top';
  traces.push({type:'scatter',mode:'lines',fill:'toself',line:{color,width:1.5},opacity:.75,
   name:horizontal?'Top histogram':'Right histogram',showlegend:false,hoverinfo:'skip',
   x:horizontal?values:counts,y:horizontal?counts:values,
   xaxis:horizontal?'x':'x2',yaxis:horizontal?'y2':'y'});
 }
 return traces;
}
