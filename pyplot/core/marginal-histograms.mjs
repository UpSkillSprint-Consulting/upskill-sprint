import {marginalMeasure} from './scatter-marginal-options.mjs';

// The top trace uses the central X axis and the right trace uses the central Y axis.
// Filled SVG polygons work with both the Basic and the GL2D scatter renderer.
export function addMarginalHistograms(layout,marginals,colors,secondaryAxis=false){
 const traces=[];
 const hasPlot=marginal=>Boolean(marginal?.box||marginal?.fit||marginal?.bins?.some(bin=>bin.height!==null));
 const top=hasPlot(marginals?.top),right=hasPlot(marginals?.right);
 if(!top&&!right)return traces;
 layout.xaxis.domain=[0,right?(secondaryAxis ? .66 : .76):1];
 layout.yaxis.domain=[0,top ? .74 : 1];
 const perpendicular=(side,options)=>({type:'linear',rangemode:'tozero',fixedrange:true,nticks:3,automargin:true,
  showgrid:false,zeroline:false,...options,...(marginals[side].box?
   {range:[0,1],showticklabels:false}:
   {title:{text:marginalMeasure(marginals[side].mode),font:{size:10}},
    ...(marginals[side].mode==='cumulative-proportion'?{range:[0,1.05]}:{})})});
 if(top)layout.yaxis2=perpendicular('top',{domain:[.80,1],anchor:'x'});
 if(right)layout.xaxis2=perpendicular('right',{domain:[secondaryAxis ? .84 : .82,1],anchor:'y'});
 for(const [side,enabled,color] of [['top',top,colors[1]??colors[0]],['right',right,colors[2]??colors[0]]]){
  if(!enabled)continue;
  const marginal=marginals[side],horizontal=side==='top';
  const name=horizontal?'Top':'Right';
  const trace=(values,counts,settings)=>({
   type:'scatter',mode:'lines',showlegend:false,hoverinfo:'skip',
   x:horizontal?values:counts,y:horizontal?counts:values,
   xaxis:horizontal?'x':'x2',yaxis:horizontal?'y2':'y',...settings,
  });
  if(marginal.box){
   const {q1,median,q3,lowerWhisker,upperWhisker,points,outliers,mean}=marginal.box;
   const line={color,width:1.5};
   traces.push(trace([q1,q1,q3,q3,q1],[.25,.75,.75,.25,.25],{name:name+' box plot',line,fill:'toself',opacity:.65}));
   traces.push(trace([lowerWhisker,q1,null,q3,upperWhisker,null,median,median,null,lowerWhisker,lowerWhisker,null,upperWhisker,upperWhisker],
    [.5,.5,null,.5,.5,null,.25,.75,null,.35,.65,null,.35,.65],{name:name+' box whiskers and median',line}));
   if(points?.length)traces.push(trace(points,points.map(()=>.13),
    {mode:'markers',name:name+' box observations',marker:{color,size:4,opacity:.65}}));
   if(outliers?.length)traces.push(trace(outliers,outliers.map(()=>.5),
    {mode:'markers',name:name+' box outliers',marker:{color,size:7,symbol:'circle-open'}}));
   if(Number.isFinite(mean))traces.push(trace([mean],[.5],
    {mode:'markers',name:name+' box mean',marker:{color:layout.template.layout.font.color,size:8,symbol:'diamond'}}));
   continue;
  }
  const values=[],counts=[];
  const cumulative=marginal.mode?.startsWith('cumulative');
  let previous=0;
  for(const {lower,upper,count,height=count} of marginal.bins){
   if(height===null)continue;
   if(cumulative){
    values.push(lower,upper,upper);
    counts.push(previous,previous,height);
    previous=height;
   }else{
    values.push(lower,lower,upper,upper,lower,null);
    counts.push(0,height,height,0,0,null);
   }
  }
  if(values.length)traces.push(trace(values,counts,
   {...(cumulative?{}:{fill:'toself'}),line:{color,width:1.5},opacity:.75,name:name+' histogram'}));
  if(marginal.fit)traces.push(trace(marginal.fit.curve.map(point=>point[0]),marginal.fit.curve.map(point=>point[1]),
   {name:name+' normal fit',line:{color:layout.template.layout.font.color,width:2}}));
 }
 return traces;
}
