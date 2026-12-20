import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickAngle,categoryTickLabels,categoryTickRoom,orderPlotlyLegend,panelColumns,plotlyLegendOptions,showChartLegend,tickText} from './adaptive-chart-format.mjs';
import {barCsvCell,barRowViewer} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {normalizeParetoStyle} from './pareto-style.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const compact=value=>Number(value.toPrecision(7)).toString();
const percent=value=>compact(value)+'%';
const axisId=(direction,index)=>direction+(index===1?'':index);
const axisKey=id=>id[0]+'axis'+id.slice(1);
const title=(text,unit)=>({text:escape(text)+(unit?' ('+escape(unit)+')':'')});

function shownPanels(data,style){
 const {panels}=data.result;
 return style.view==='single'?[panels.find(panel=>panel.key===style.group)??panels[0]]:panels;
}

export function paretoFigure(data,graph,width,requestedHeight){
 const style=normalizeParetoStyle(graph.formatting?.paretoStyle??{}),settings=adaptiveFormat(graph);
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const {font,colorway}=template.layout;
 const horizontal=style.orientation==='horizontal',share=style.measure==='share';
 const panels=shownPanels(data,style);
 const columns=panelColumns(width,panels.length,settings,2,380);
 const rows=Math.ceil(panels.length/columns),largest=Math.max(...panels.map(panel=>panel.bars.length));
 const height=Math.max(requestedHeight??rows*(horizontal?Math.min(1250,Math.max(320,largest*24+115)):350),rows*245);
 const gap=Math.min(.29,(76+(settings.panelGap??0))/width);
 const colWidth=(1-gap*(columns-1))/columns;
 const rowGap=Math.min(.7/rows,(135+(settings.panelGap??0))/height);
 const rowHeight=(1-rowGap*(rows-1))/rows;
 const valueDirection=horizontal?'x':'y',categoryDirection=horizontal?'y':'x';
 const valueTitle=(horizontal?graph.horizontalLabel:graph.verticalLabel)||(share?'Category share (%)':
  data.request.options.aggregation==='rows'?'Frequency':data.result.measure);
 const categoryTitle=(horizontal?graph.verticalLabel:graph.horizontalLabel)||data.result.categoryLabel;
 const bounds=graph.formatting?.axisBounds;
 const maxValue=share?100:Math.max(...data.result.panels.flatMap(panel=>panel.bars.map(bar=>bar.value)));
 const tickFont=settings.tickFontSize??font.size;
 const longestLabels=panels.flatMap(panel=>panel.bars.map(bar=>bar.label));
 const innerWidth=Math.max(80,(width-165)*colWidth);
 const pitch=innerWidth/largest;
 const angle=horizontal?0:graph.formatting?.horizontalTickAngle??categoryTickAngle(longestLabels,pitch,tickFont);
 const legend=[{label:valueTitle},{label:'Cumulative share'}];
 const legendStyle=plotlyLegendOptions(graph,width,style.line?legend:legend.slice(0,1));
 const layout={template,width,height,bargap:style.spacing,showlegend:showChartLegend(graph,style.line?2:1),
  legend:legendStyle,title:title(graph.title),hovermode:'closest',
  margin:{l:horizontal?122:70,r:horizontal?32:88,t:graph.title||horizontal?85:52,
   b:horizontal?67:Math.max(62,categoryTickRoom(categoryTickLabels(longestLabels,innerWidth,{angle,font:tickFont,pitch}),angle,tickFont)+29)},
  annotations:[],shapes:[],uniformtext:{minsize:9,mode:'hide'}};
 if(layout.showlegend&&legendStyle.orientation==='v')layout.margin.r+=92;
 const traces=[],groupStyles=new Map(style.groups.map(group=>[group.key,group]));
 panels.forEach((panel,index)=>{
  const axisIndex=2*index+1,primary=axisId(valueDirection,axisIndex),secondary=axisId(valueDirection,axisIndex+1);
  const category=axisId(categoryDirection,axisIndex);
  const col=index%columns,row=Math.floor(index/columns);
  const left=col*(colWidth+gap),top=1-row*(rowHeight+rowGap);
  const xd=[left,left+colWidth],yd=[top-rowHeight,top];
  const levels=panel.bars.map(bar=>bar.key),names=panel.bars.map(bar=>bar.label);
  const display=categoryTickLabels(names,horizontal?106:innerWidth,{mode:settings.labels,vertical:horizontal,angle,font:tickFont,pitch});
  const values=panel.bars.map(bar=>share?bar.share:bar.value);
  const cumulative=panel.bars.map(bar=>bar.cumulative);
  const topValue=settings.panelAxes==='independent'?Math.max(...values):maxValue;
  const maxAxis=share?100:Number.isFinite(topValue*1.12)?topValue*1.12:topValue;
  const categoryAxis={anchor:primary,type:'category',domain:horizontal?yd:xd,
   categoryorder:'array',categoryarray:levels,autorange:horizontal?'reversed':true,
   tickmode:'array',tickvals:levels,ticktext:display.map(label=>escape(label).replaceAll('\n','<br>')),
   tickangle:angle,tickfont:{size:tickFont},title:title(categoryTitle),automargin:true,
   showticklabels:settings.labels!=='hide',showgrid:Boolean(graph.formatting?.[horizontal?'horizontalGrid':'verticalGrid'])};
  const valueAxis={anchor:category,type:'linear',domain:horizontal?xd:yd,
   ...plotlyBounds(bounds?.value,[0,maxAxis]),title:{text:axisUnit(escape(valueTitle+(data.provenance.unit&&!share?' ('+data.provenance.unit+')':'')),settings,!horizontal,escape)},
   ...(share?{ticksuffix:'%'}:{}),showgrid:graph.formatting?.[horizontal?'verticalGrid':'horizontalGrid']??graph.grid};
  const cumulativeAxis={anchor:category,type:'linear',overlaying:primary,side:horizontal?'top':'right',visible:style.line||style.threshold!==null,
   ...plotlyBounds(bounds?.probability,[0,100]),title:title('Cumulative share (%)'),ticksuffix:'%',showgrid:false,zeroline:false};
  const size=horizontal?innerWidth:height*rowHeight;
  layout[axisKey(category)]=categoryAxis;
  layout[axisKey(primary)]={...valueAxis,...axisTickStyle(valueAxis,size,settings,!horizontal)};
  layout[axisKey(secondary)]={...cumulativeAxis,...axisTickStyle(cumulativeAxis,size,{tickFontSize:settings.tickFontSize},!horizontal)};
  if(panel.label)layout.annotations.push({xref:'paper',yref:'paper',x:left+.5*colWidth,y:top,
   yshift:horizontal?35:16,text:'<b>'+escape(panel.label)+'</b>',showarrow:false});
  const overrides=groupStyles.get(panel.key);
  const barColor=overrides?.barColor||style.barColor||colorway[(data.result.panels.indexOf(panel))%colorway.length];
  const lineColor=overrides?.lineColor||style.lineColor||font.color;
  const hover=panel.bars.map(bar=>[escape(bar.label)+'<br>Category total: '+compact(bar.value)+'<br>Share: '+percent(bar.share)+
   '<br>Cumulative: '+percent(bar.cumulative)+'<br>Contributing observations: '+bar.n,bar.key,bar.series]);
  const labels=style.labels==='auto'?((horizontal?height*rowHeight/panel.bars.length:pitch)>=45?'value':'none'):style.labels;
  const labelValue=bar=>tickText(bar.value,settings,compact);
  traces.push({type:'bar',orientation:horizontal?'h':'v',name:escape(valueTitle),legendgroup:'bars',showlegend:index===0,
   xaxis:horizontal?primary:category,yaxis:horizontal?category:primary,x:horizontal?values:levels,y:horizontal?levels:values,
   marker:{color:barColor,line:{width:style.barBorderWidth,color:font.color}},opacity:style.barOpacity,
   customdata:hover,hovertemplate:'%{customdata[0]}<extra></extra>',
   text:labels==='none'?undefined:panel.bars.map(bar=>labels==='both'?labelValue(bar)+' · '+percent(bar.share):
    labels==='share'||share&&style.labels==='auto'?percent(bar.share):labelValue(bar)),
   textposition:labels==='none'?'none':'auto'});
  if(style.line)traces.push({type:'scatter',mode:'lines+markers',name:'Cumulative share',legendgroup:'cumulative',
   showlegend:index===0,xaxis:horizontal?secondary:category,yaxis:horizontal?category:secondary,
   x:horizontal?cumulative:levels,y:horizontal?levels:cumulative,line:{width:style.lineWidth,color:lineColor,dash:style.dash},
   marker:{size:5,color:lineColor},customdata:hover,hovertemplate:'%{customdata[0]}<extra></extra>'});
  if(style.threshold!==null){
   const [lo,hi]=horizontal?yd:xd;
   const {threshold}=style;
   layout.shapes.push({type:'line',xref:horizontal?secondary:'paper',yref:horizontal?'paper':secondary,
    x0:horizontal?threshold:lo,x1:horizontal?threshold:hi,y0:horizontal?lo:threshold,y1:horizontal?hi:threshold,
    line:{dash:'dot',width:1,color:style.thresholdColor||lineColor}});
  }
 });
 return {layout,traces:orderPlotlyLegend(traces,graph),panels};
}

export function renderPareto(document,host,data,graph,onReady,onError,onViewChange,readRows){
 const frame=document.createElement('div'),plot=document.createElement('div'),status=document.createElement('p');
 frame.className='pp-bar-frame';plot.className='pp-bar-figure';plot.dataset.ppChartFrame='';
 plot.setAttribute('aria-label','Pareto Chart');status.setAttribute('role','status');
 frame.append(plot,status);host.append(frame);
 const style=normalizeParetoStyle(graph.formatting?.paretoStyle??{});
 const panels=shownPanels(data,style),active=new Set(panels.map(panel=>panel.key));
 if(data.result.panels.length>1&&onViewChange){
  const select=document.createElement('select'),label=document.createElement('label');
  select.append(new document.defaultView.Option('All groups',''),...data.result.panels.map(panel=>new document.defaultView.Option(panel.label,panel.key)));
  label.append(document.createTextNode('Pareto group '),select);frame.prepend(label);
  select.value=style.view==='single'?panels[0].key:'';
  select.addEventListener('change',()=>onViewChange(select.value?{view:'single',group:select.value}:{view:'grid'}));
 }
 const viewer=readRows?barRowViewer(document,frame,{result:{categories:data.result.categories.filter(item=>active.has(item.parent.key))}},data.result.series,readRows):null;
 let disposed=false,renderer,stopResize,inflight=false,queued=false,width,height,attached=false;
 async function draw(){
  if(disposed||!renderer)return;
  if(inflight){queued=true;return;}
  const nextHeight=chartHeight(frame),nextWidth=Math.max(310,Math.min(nextHeight?2400:1320,frame.clientWidth||800));
  if(nextHeight===height&&nextWidth===width)return;
  width=nextWidth;height=nextHeight;inflight=true;
  try{
   const figure=paretoFigure(data,graph,width,height);
   await renderer.react(plot,figure.traces,figure.layout,{displayModeBar:false,scrollZoom:false,responsive:false});
   if(disposed){renderer.purge(plot);return;}
   if(viewer&&!attached){
    attached=true;
    plot.on('plotly_click',event=>{
     const item=event.points[0]?.customdata;
     if(item)viewer.select(item[1],item[2]);
    });
   }
   status.textContent='';onReady?.();
  }catch(error){if(!disposed){status.textContent='The Pareto chart could not render.';onError?.(error);}}
  finally{inflight=false;if(queued){queued=false;void draw();}}
 }
 loadPlotly(document).then(library=>{
  if(disposed)return;
  renderer=library;void draw();stopResize=observeChartSize(frame,()=>void draw());
 }).catch(error=>{if(!disposed){status.textContent='The Pareto renderer could not load.';onError?.(error);}});
 return {
  dispose(){disposed=true;viewer?.dispose();stopResize?.();if(!inflight)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||inflight||!renderer)throw new Error('Wait for the Pareto chart to finish rendering.');
   return renderer.toImage(plot,{format});
  },
 };
}

const headers=['Group','Category','Category total','Share (%)','Cumulative share (%)','Contributing observations'];
export function paretoCsv(data){
 return [headers.join(','),...data.result.panels.flatMap(panel=>panel.bars.map(bar=>
  [panel.label,bar.label,bar.value,bar.share,bar.cumulative,bar.n].map(barCsvCell).join(',')))].map(row=>row+'\r\n');
}

export function renderParetoSummary(document,data,graph,host){
 const node=(tag,content)=>{const el=document.createElement(tag);el.textContent=content;return el;};
 const style=normalizeParetoStyle(graph.formatting?.paretoStyle??{});
 host.replaceChildren();
 for(const panel of shownPanels(data,style)){
  host.append(node('h3',panel.label||'Pareto summary'));
  const index=style.threshold===null?-1:panel.bars.findIndex(bar=>bar.cumulative+1e-12>=style.threshold);
  host.append(node('p','Total: '+compact(panel.total)+(index<0?'':' · '+(index+1)+' categories to reach '+percent(style.threshold)+
   ' (through '+panel.bars[index].label+').')));
  const table=node('table',''),head=node('thead',''),heading=node('tr',''),body=node('tbody','');
  heading.append(...headers.slice(1).map(label=>node('th',label)));
  head.append(heading);table.append(head,body);
  for(const bar of panel.bars){
   const row=node('tr','');
   row.append(...[bar.label,compact(bar.value),percent(bar.share),percent(bar.cumulative),bar.n].map(value=>node('td',value)));
   body.append(row);
  }
  host.append(table);
 }
}
