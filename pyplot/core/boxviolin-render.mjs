import {boxPlotFigure} from './boxplot-render.mjs';
import {boxViolinDensityRequest} from './boxviolin.mjs';
import {violinPlotFigure} from './violin-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisUnit} from './adaptive-chart-format.mjs';

export function boxViolinFigure(data,template,escape,formatting){
 const colors=new Map(formatting?.boxViolin?.colors?.map(({key,color})=>[key,color]));
 const box=boxPlotFigure(data,template,escape,formatting?.boxStyle,colors);
 const violin=violinPlotFigure({
  request:boxViolinDensityRequest(data.request),
  result:{...data.result,boxes:data.result.violin},
 },template,escape,formatting?.violinStyle,box.groupColors);
 const legends=new Set(box.traces.filter(trace=>trace.showlegend).map(trace=>trace.legendgroup));
 return {...box,violin,traces:[...box.traces,...violin.traces.map(trace=>{
  const legendgroup=trace.legendgroup.replace(/^violin-/,'box-');
  return {...trace,xaxis:'x2',yaxis:'y2',legendgroup,showlegend:trace.showlegend&&!legends.has(legendgroup)};
 })]};
}

export const stackBoxViolin=(width,format={})=>format.panelColumns===1||width<(format.panelMinWidth??310)*2+(format.panelGap??0);

export function boxViolinLayout(figure,base,options,escape,width){
 const adaptive=adaptiveFormat(options),stacked=stackBoxViolin(width,adaptive);
 const gutter=.1+(adaptive.panelGap??0)/Math.max(240,width);
 const x=stacked?[[0,1],[0,1]]:[[0,(1-gutter)/2],[(1+gutter)/2,1]];
 const {horizontal,violin,bands}=figure;
 const y=stacked?(bands?[[.65,1],[0,.36]]:[[.57,1],[0,.43]]):[[0,1],[0,1]];
 const custom={x:options.horizontalLabel,y:options.verticalLabel};
 const panelAxis=(axis,panel)=>{
  const source=panel===0?figure:violin;
  const measurement=horizontal?axis==='x':axis==='y';
  const here=axis==='x'?x:y,anchor=axis==='x'?'y':'x';
  const label=(panel===0&&axis==='x'&&bands)?'':custom[axis]||source.labels[axis];
  const range=measurement?options.formatting?.boxViolin?.range:undefined;
  const bounds=measurement?options.formatting?.axisBounds?.value:undefined;
  return {...base[axis+'axis'],...source.axes[axis],domain:here[panel],anchor:anchor+(panel===1?'2':''),
   title:{text:escape(measurement?axisUnit(label,adaptive,axis==='y'):label)},
   ...plotlyBounds(bounds,range),...(measurement&&panel===1?{matches:axis}:{})};
 };
 const shapes=[...base.shapes],annotations=[...base.annotations];
 for(const shape of base.shapes){
  const reassign=ref=>ref.replace(/^[xy]/,axis=>axis+'2');
  shapes.push({...shape,xref:reassign(shape.xref),yref:reassign(shape.yref)});
 }
 if(bands){
  shapes.push(...bands.shapes.map(shape=>({...shape,yref:'y domain'})));
  annotations.push(...bands.annotations.map(note=>({...note,yref:'y domain'})));
  if(custom.x)annotations.push({xref:'x domain',yref:'y domain',x:.5,y:0,
   yshift:-bands.bottom-4,text:escape(custom.x),showarrow:false});
 }
 const titles=[options.formatting?.boxStyle?.panelTitle||'Box Plot',options.formatting?.violinStyle?.panelTitle||'Violin Plot'];
 titles.forEach((title,index)=>{
  annotations.push({xref:'paper',yref:'paper',x:(x[index][0]+x[index][1])/2,y:y[index][1],
   yanchor:'bottom',yshift:9,text:escape(title),showarrow:false,font:{size:15}});
 });
 const margin={...base.margin,t:base.margin.t+26};
 if(!stacked&&bands)margin.b=Math.max(margin.b,bands.bottom+(custom.x?24:0));
 return {xaxis:panelAxis('x',0),yaxis:panelAxis('y',0),xaxis2:panelAxis('x',1),yaxis2:panelAxis('y',1),
  margin,shapes,annotations};
}
