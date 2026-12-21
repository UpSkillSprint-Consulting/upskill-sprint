import {axisUnit,adaptiveFormat} from './adaptive-chart-format.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {boxPlotFigure} from './boxplot-render.mjs';
import {histogramAppearanceFor} from './histogram-appearance.mjs';
import {histogramFit} from './histogram-group-fit.mjs';
import {histogramBarHeight,histogramBinWidth,histogramScaleLabel} from './histogram-scale.mjs';
import {histogramDistributionName} from './histogram-distribution-fit.mjs';

export function boxHistogramSeries(data){
 const {scale,display}=data.request.options.histogram;
 const bins=data.result.histogram.bins;
 return data.result.groups.map((group,paletteIndex)=>({...group,name:group.label,paletteIndex:group.paletteIndex??paletteIndex,histogram:{scale,display},
  points:bins.map((bin,i)=>({...bin,count:histogramBarHeight(group.counts[i],group.included,scale,bin)}))}));
}

export function boxHistogramFigure(data,template,escape,options,ranges){
 const styles=data.groupStyles??[];
 const display=data.groupDisplay??data.request.options.histogram.display;
 const scale=data.request.options.histogram.scale;
 const colors=new Map(options.formatting?.boxViolin?.colors?.map(({key,color})=>[key,color]));
 const series=boxHistogramSeries(data).map(group=>{
  const style=styles.find(entry=>entry.key===group.key);
  const color=style?.color??colors.get(group.boxKey)??template.layout.colorway[group.paletteIndex%template.layout.colorway.length];
  colors.set(group.boxKey,color);
  return {...group,...style,color};
 });
 const box=boxPlotFigure(data,template,escape,options.formatting?.boxStyle,colors);
 const measure=box.horizontal?'x':'y',quantity=box.horizontal?'y':'x';
 const xy=(values,heights)=>({[measure]:values,[quantity]:heights,xaxis:'x2',yaxis:'y2'});
 const bars=[],fits=[];
 const adjacent=display==='side-by-side'&&series.length>1;
 for(const [index,group] of series.entries()){
  const appearance=histogramAppearanceFor(group,options);
  const name=escape(group.label),legendgroup='box-'+group.boxKey;
  const widths=group.points.map(histogramBinWidth),centers=group.points.map(({lower,upper})=>lower/2+upper/2);
  const spacing=1-(appearance.barSpacing??0)/100;
  const slotWidths=widths.map(width=>adjacent?width*.9/series.length:width);
  const barWidths=slotWidths.map(width=>width*spacing);
  if(appearance.layers!=='fit')bars.push({
   ...xy(centers,group.points.map(point=>point.count)),type:'bar',name,legendgroup,showlegend:false,width:barWidths,
   ...(box.horizontal?{}:{orientation:'h'}),
   ...(adjacent?{offset:slotWidths.map((width,i)=>index*width-widths[i]*.45+(width-barWidths[i])/2)}:{}),
   opacity:group.opacity??appearance.barOpacity??(series.length>1&&!adjacent ? .55 : 1),
   marker:{color:appearance.barColor??group.color,line:{color:appearance.barBorderColor??group.color,width:appearance.barBorderWidth??0}},
   customdata:group.points.map(({lower,upper})=>[lower,upper]),
   hovertemplate:'%{customdata[0]:.8~g} to %{customdata[1]:.8~g}<br>%{'+quantity+':.6~g}<extra>'+name+'</extra>',
  });
  const fit=appearance.layers==='bars'?null:histogramFit(group,group.points,scale);
  if(fit)fits.push({...xy(fit.x,fit.values),type:'scatter',mode:'lines',name:name+' · '+escape(fit.label),legendgroup,showlegend:false,
   line:{color:appearance.fitColor??group.color,width:appearance.fitWidth??2.5,dash:appearance.fitDash??'solid',simplify:false}});
 }
 const bounds=options.formatting?.axisBounds;
 const shared=options.formatting?.boxViolin?.range;
 const independent=ranges.manual?ranges.x:undefined;
 const valueRange=independent?plotlyBounds(independent):shared?plotlyBounds(shared):
  bounds?.value?plotlyBounds(bounds.value):ranges.x?plotlyBounds(ranges.x):{};
 return {...box,traces:[...box.traces,...bars,...fits],valueRange,
  histogramRange:plotlyBounds(ranges.manual?ranges.y??bounds?.y:bounds?.y??ranges.y),scale,measure,quantity,
  boxShare:data.request.options.histogram.boxShare/100,histogramTitle:data.request.options.histogram.panelTitle};
}

export function boxHistogramLayout(figure,base,options,escape){
 const {horizontal,measure,quantity,bands}=figure;
 const adaptive=adaptiveFormat(options);
 const gap=.1,share=figure.boxShare;
 const histogramDomain=horizontal?[0,1-share-gap]:[share+gap,1];
 const boxDomain=horizontal?[1-share,1]:[0,share];
 const shared={type:'linear',...figure.valueRange};
 const label={text:escape(axisUnit(options.horizontalLabel||figure.labels[measure],adaptive,!horizontal))};
 const boxAxis={...base[quantity+'axis'],...figure.axes[quantity],domain:boxDomain,anchor:measure,showgrid:false,
  title:{text:escape(figure.labels[quantity])}};
 const histogramAxis={...base[quantity+'axis'],type:'linear',domain:histogramDomain,anchor:measure+'2',rangemode:'tozero',
  title:{text:escape(options.verticalLabel||histogramScaleLabel(figure.scale,true))},
  ...figure.histogramRange,...(figure.scale==='percent'?{ticksuffix:'%'}:{})};
 const shapes=base.shapes.map(shape=>({...shape,
  xref:shape.xref?.replace(/^x/,'x2'),yref:shape.yref?.replace(/^y/,'y2')}));
 const annotations=base.annotations.map(note=>({...note,
  xref:note.xref?.replace(/^x/,'x2'),yref:note.yref?.replace(/^y/,'y2')}));
 for(const shape of base.shapes){
  if(shape[measure+'ref']===measure&&shape[quantity+'ref']===quantity+' domain')shapes.push(shape);
 }
 if(bands){
  shapes.push(...bands.shapes);annotations.push(...bands.annotations);
  boxAxis.title={text:''};
 }
 const boxTitle=options.formatting?.boxStyle?.panelTitle;
 if(boxTitle)annotations.push({xref:'paper',yref:'paper',x:horizontal ? .5 : share/2,
  y:1,yanchor:'bottom',showarrow:false,text:escape(boxTitle)});
 if(figure.histogramTitle)annotations.push({xref:'paper',yref:'paper',x:horizontal ? .5 : (histogramDomain[0]+1)/2,
  y:histogramDomain[1],yanchor:'bottom',showarrow:false,text:escape(figure.histogramTitle)});
 return {
  [measure+'axis']:{...base[measure+'axis'],...shared,domain:[0,1],anchor:quantity,zeroline:false,showticklabels:false,title:{text:''}},
  [measure+'axis2']:{...base[measure+'axis'],...shared,domain:[0,1],anchor:quantity+'2',matches:measure,title:label,showticklabels:true},
  [quantity+'axis']:boxAxis,[quantity+'axis2']:histogramAxis,
  margin:{...base.margin,...(boxTitle||!horizontal&&figure.histogramTitle?{t:base.margin.t+18}:{}),...(bands?{b:Math.max(base.margin.b,bands.bottom)}:{})},
  shapes,annotations,barmode:'overlay',
 };
}

export function boxHistogramSummary(document,data,host){
 const series=boxHistogramSeries(data);
 const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:7});
 function table(title,headers,rows){
  const table=document.createElement('table');
  table.createCaption().textContent=title;
  const head=table.createTHead().insertRow();
  for(const label of headers){
   const cell=document.createElement('th');cell.scope='col';cell.textContent=label;head.append(cell);
  }
  const body=table.createTBody();
  for(const values of rows){
   const row=body.insertRow();
   for(const value of values)row.insertCell().textContent=typeof value==='number'?number.format(value):String(value??'Unavailable');
  }
  host.append(table);
 }
 if(data.request.options.histogram.fit)table('Histogram fit rankings',['Group','Distribution','ΔAICc'],
  series.flatMap(group=>group.distributionFit?.ranking?.map(item=>[group.label,histogramDistributionName(item.method),item.delta])??
   [[group.label,'No eligible fit',null]]));
 table('Histogram bins',['Group','Lower edge','Upper edge',histogramScaleLabel(data.request.options.histogram.scale,series.length>1)],
  series.flatMap(group=>group.points.map(bin=>[group.label,bin.lower,bin.upper,bin.count])));
}
