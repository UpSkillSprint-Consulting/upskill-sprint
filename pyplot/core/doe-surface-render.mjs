import {escape} from './t-test-report.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {DOE_TICK_FORMAT,doeNumberText} from './doe-display.mjs';

function contour(grid,heights){
 const lines=[];
 for(const height of heights){
  const x=[],y=[];
  for(let i=0;i<grid.y.length-1;i++)for(let j=0;j<grid.x.length-1;j++){
   const cell=[[grid.x[j],grid.y[i],grid.z[i][j]],[grid.x[j+1],grid.y[i],grid.z[i][j+1]],
    [grid.x[j+1],grid.y[i+1],grid.z[i+1][j+1]],[grid.x[j],grid.y[i+1],grid.z[i+1][j]]];
   if(cell.some(point=>point[2]===null))continue;
   const crossing=[];
   for(const [k,a] of cell.entries()){
    const b=cell[(k+1)%4];
    if((a[2]<height)===(b[2]<height))continue;
    const t=(height-a[2])/(b[2]-a[2]);
    crossing.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);
   }
   // Pair ambiguous saddle intersections according to the bilinear cell center.
   if(crossing.length===4&&(cell[0][2]<height)!==(cell.reduce((sum,point)=>sum+point[2]/4,0)<height))crossing.unshift(crossing.pop());
   for(let p=0;p<crossing.length;p+=2){
    x.push(crossing[p][0],crossing[p+1][0],null);
    y.push(crossing[p][1],crossing[p+1][1],null);
   }
  }
  lines.push({type:'scatter',mode:'lines',x,y,showlegend:false,line:{color:'rgba(70,70,70,.6)',width:1},
   hovertemplate:'Fitted level '+doeNumberText(height)+'<extra></extra>'});
 }
 return lines;
}

export function surfaceFigure(data,graph,width,height,spatial){
 const {request,result}=data,grid=result.surfaceGrid,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const [xName,yName]=request.options.surfaceView.axes.map(index=>result.factors[index].name);
 const label=result.mode?'Event probability':result.response;
 const layout={template,width,height:height??Math.round(width*.63),showlegend:graph.legend,
  title:{text:escape(graph.title||(spatial?'Response surface':'Response surface contour'))},
  margin:{l:72,r:45,t:55,b:62},paper_bgcolor:template.layout.paper_bgcolor,plot_bgcolor:template.layout.plot_bgcolor};
 const axis=(label,bounds)=>({title:{text:escape(label)},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(bounds)});
 const xAxis=axis(graph.horizontalLabel||xName,graph.formatting?.axisBounds?.x);
 const yAxis=axis(graph.verticalLabel||yName,graph.formatting?.axisBounds?.y);
 const zAxis=axis(label,graph.formatting?.axisBounds?.value);
 const colorbar={title:{text:escape(label)},tickformat:DOE_TICK_FORMAT};
 const traces=[];
 if(!grid?.range){
  layout.xaxis=xAxis;layout.yaxis=yAxis;
  layout.annotations=[{text:'No supported predictions at these held settings',xref:'paper',yref:'paper',x:.5,y:.5,showarrow:false}];
  return {traces,layout};
 }
 const {x,y,z,observations,range:[min,max]}=grid;
 const pointLayer={
  type:spatial?'scatter3d':'scatter',mode:'markers',name:'Observed runs in slice',
  x:observations.map(point=>point.x),y:observations.map(point=>point.y),
  customdata:observations.map(point=>[point.row,point.z]),
  marker:{symbol:'circle-open',color:template.layout.font?.color??'#555',size:spatial?4:8,line:{width:1}},
  hovertemplate:'Worksheet row %{customdata[0]}<br>Observed %{customdata[1]:.2f}<extra></extra>',
 };
 if(spatial){
  layout.scene={xaxis:xAxis,yaxis:yAxis,zaxis:zAxis};
  traces.push({type:'surface',x,y,z,colorbar,connectgaps:false,hovertemplate:'%{x:.2f}, %{y:.2f}<br>Fitted %{z:.2f}<extra></extra>'},
   {...pointLayer,z:observations.map(point=>point.z)});
 }else{
  layout.xaxis=xAxis;layout.yaxis=yAxis;
  const samples=y.flatMap((yy,i)=>x.flatMap((xx,j)=>z[i][j]===null?[]:[{x:xx,y:yy,z:z[i][j]}]));
  traces.push({type:'scatter',mode:'markers',name:'Fitted grid',showlegend:false,
   x:samples.map(row=>row.x),y:samples.map(row=>row.y),customdata:samples.map(row=>row.z),
   marker:{size:Math.max(5,Math.min(width,height??width*.63)/32),symbol:'square',
    color:samples.map(row=>row.z),colorscale:'Viridis',showscale:true,colorbar},
   hovertemplate:'%{x:.2f}, %{y:.2f}<br>Fitted %{customdata:.2f}<extra></extra>'},
   ...(max>min?contour(grid,Array.from({length:9},(_,i)=>min+(max-min)*(i+1)/10)):[]),pointLayer);
 }
 return {traces,layout};
}
