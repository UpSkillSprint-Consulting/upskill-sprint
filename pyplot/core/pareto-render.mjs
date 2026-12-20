import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickAngle,categoryTickLabels,categoryTickRoom,orderPlotlyLegend,panelColumns,plotlyLegendOptions,showChartLegend,tickText} from './adaptive-chart-format.mjs';
import {barCsvCell,barRowViewer} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {normalizeParetoStyle} from './pareto-style.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const compact=value=>value==null?'—':Number(value.toPrecision(7)).toString();
const percent=value=>value==null?'—':compact(value)+'%';
export function paretoCutoffRank(panel,threshold,prior=false){
 if(threshold===null||!(prior?panel.priorTotal:panel.total))return null;
 if(threshold===0)return 0;
 return panel.ranked.findIndex(bar=>bar[prior?'priorCumulative':'cumulative']+1e-12>=threshold)+1;
}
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
 const {font,colorway}=template.layout,{comparison}=data.result;
 const allPanels=data.result.panels,selected=allPanels.find(panel=>panel.key===style.group)?.key??allPanels[0].key;
 const groupStyles=new Map(style.groups.map(group=>[group.key,group]));
 const priorName=comparison?.prior,currentName=comparison?.current;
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
 const maxValue=share?100:Math.max(...allPanels.flatMap(panel=>panel.bars.map(bar=>Math.max(bar.value,bar.prior??0))));
 const tickFont=settings.tickFontSize??font.size;
 const longestLabels=panels.flatMap(panel=>panel.bars.map(bar=>bar.label));
 const innerWidth=Math.max(80,(width-165)*colWidth);
 const pitch=innerWidth/largest;
 const angle=horizontal?0:graph.formatting?.horizontalTickAngle??categoryTickAngle(longestLabels,pitch,tickFont);
 const lineLabel=name=>name?name+' cumulative':'Cumulative share';
 const legend=[{label:currentName??valueTitle},...(comparison?[{label:priorName}]:[])];
 if(style.line)legend.push({label:lineLabel(currentName)},...(comparison?[{label:lineLabel(priorName)}]:[]));
 const legendStyle=plotlyLegendOptions(graph,width,legend);
 const layout={template,width,height,barmode:'group',bargap:style.spacing,showlegend:showChartLegend(graph,legend.length),
  legend:legendStyle,title:title(graph.title),hovermode:'closest',
  margin:{l:horizontal?122:70,r:horizontal?32:88,t:graph.title||horizontal?85:52,
   b:horizontal?67:Math.max(62,categoryTickRoom(categoryTickLabels(longestLabels,innerWidth,{angle,font:tickFont,pitch}),angle,tickFont)+29)},
  annotations:[],shapes:[],uniformtext:{minsize:9,mode:'hide'}};
 if(layout.showlegend&&legendStyle.orientation==='v')layout.margin.r+=92;
 const traces=[];
 const cumulativeGuides=style.guides.some(guide=>guide.axis==='x');
 panels.forEach((panel,index)=>{
  const overrides=groupStyles.get(panel.key),cutoffRank=paretoCutoffRank(panel,style.threshold);
  const selectedPanel=allPanels.length>1&&panel.key===selected;
  const manualBounds=settings.panelAxes==='independent'?{...bounds,...overrides?.bounds}:bounds;
  const axisIndex=2*index+1,primary=axisId(valueDirection,axisIndex),secondary=axisId(valueDirection,axisIndex+1);
  const category=axisId(categoryDirection,axisIndex);
  const col=index%columns,row=Math.floor(index/columns);
  const left=col*(colWidth+gap),top=1-row*(rowHeight+rowGap);
  const xd=[left,left+colWidth],yd=[top-rowHeight,top];
  const levels=panel.bars.map(bar=>bar.key),names=panel.bars.map(bar=>bar.label);
  const display=categoryTickLabels(names,horizontal?106:innerWidth,{mode:settings.labels,vertical:horizontal,angle,font:tickFont,pitch});
  const values=panel.bars.map(bar=>share?bar.share:bar.value);
  const cumulative=panel.bars.map(bar=>bar.cumulative);
  const priorValues=comparison?panel.bars.map(bar=>share?bar.priorShare:bar.prior):[];
  const topValue=settings.panelAxes==='independent'?Math.max(...values,...priorValues):maxValue;
  const maxAxis=share?100:Number.isFinite(topValue*1.12)?topValue*1.12:topValue;
  const categoryAxis={anchor:primary,type:'category',domain:horizontal?yd:xd,
   categoryorder:'array',categoryarray:levels,autorange:horizontal?'reversed':true,
   tickmode:'array',tickvals:levels,ticktext:display.map(label=>escape(label).replaceAll('\n','<br>')),
   tickangle:angle,tickfont:{size:tickFont},title:title(categoryTitle),automargin:true,
   showticklabels:settings.labels!=='hide',showgrid:Boolean(graph.formatting?.[horizontal?'horizontalGrid':'verticalGrid'])};
  const valueAxis={anchor:category,type:'linear',domain:horizontal?xd:yd,
   ...plotlyBounds(manualBounds?.value,[0,maxAxis]),title:{text:axisUnit(escape(valueTitle+(data.provenance.unit&&!share?' ('+data.provenance.unit+')':'')),settings,!horizontal,escape)},
   ...(share?{ticksuffix:'%'}:{}),showgrid:graph.formatting?.[horizontal?'verticalGrid':'horizontalGrid']??graph.grid};
  const cumulativeAxis={anchor:category,type:'linear',overlaying:primary,side:horizontal?'top':'right',visible:style.line||style.threshold!==null||cumulativeGuides,
   ...plotlyBounds(manualBounds?.probability,[0,100]),title:title('Cumulative share (%)'),ticksuffix:'%',showgrid:false,zeroline:false};
  const size=horizontal?innerWidth:height*rowHeight;
  layout[axisKey(category)]=categoryAxis;
  layout[axisKey(primary)]={...valueAxis,...axisTickStyle(valueAxis,size,settings,!horizontal)};
  layout[axisKey(secondary)]={...cumulativeAxis,...axisTickStyle(cumulativeAxis,size,{tickFontSize:settings.tickFontSize},!horizontal)};
  if(panel.label)layout.annotations.push({xref:'paper',yref:'paper',x:left+.5*colWidth,y:top,
   yshift:horizontal?35:16,text:'<b>'+escape(overrides?.title||panel.label)+(selectedPanel?' · Selected':'')+'</b>',showarrow:false});
  if(selectedPanel&&style.view==='grid')layout.shapes.push({type:'rect',xref:(horizontal?primary:category)+' domain',yref:(horizontal?category:primary)+' domain',
   x0:0,x1:1,y0:0,y1:1,line:{color:font.color,width:2},layer:'above'});
  const barColor=overrides?.barColor||style.barColor||colorway[(data.result.panels.indexOf(panel))%colorway.length];
  const lineColor=overrides?.lineColor||style.lineColor||font.color;
  const priorColor=overrides?.priorColor||style.priorColor||colorway.find(color=>color!==barColor)||font.color;
  const hover=panel.bars.map((bar,index)=>{
   const info={category:escape(bar.label),group:panel.label?'Group: '+escape(panel.label):'',
    rank:'Rank: '+(bar.rolled?(index+1)+'–'+(index+bar.rolled):index+1),
    value:(comparison?escape(currentName)+' total: ':'Category total: ')+compact(bar.value),share:'Share: '+percent(bar.share),
    cumulative:'Cumulative: '+percent(bar.cumulative),observations:'Contributing observations: '+bar.n+(comparison?' current, '+bar.priorN+' prior':''),
    prior:comparison?escape(priorName)+' total: '+compact(bar.prior):'',
    priorShare:comparison?'Prior share: '+percent(bar.priorShare):'',priorCumulative:comparison?'Prior cumulative: '+percent(bar.priorCumulative):'',
    change:comparison?'Change from prior: '+compact(bar.value-bar.prior):''};
   return [style.hoverFields.map(key=>info[key]).filter(Boolean).join('<br>'),bar.key,bar.series];
  });
  const labelMode=overrides?.labels??style.labels;
  const barPitch=(horizontal?height*rowHeight/panel.bars.length:pitch)/(comparison?2:1);
  const labels=labelMode==='auto'?(barPitch>=45?'value':'none'):labelMode;
  const textPosition=labels==='none'?'none':overrides?.labelPosition??style.labelPosition;
  const lineWidth=overrides?.lineWidth??style.lineWidth,dash=overrides?.dash??style.dash;
  const barWidth=overrides?.barBorderWidth??style.barBorderWidth,borderColor=overrides?.barBorderColor||style.barBorderColor||font.color;
  function bars(prior=false){
   const amounts=prior?priorValues:values,color=prior?priorColor:barColor;
   const cutoff=prior?paretoCutoffRank(panel,style.threshold,true):cutoffRank;
   const border=panel.bars.map((bar,index)=>index<cutoff?Math.max(1.5,barWidth):barWidth);
   const text=labels==='none'?undefined:panel.bars.map(bar=>{
    const value=tickText(prior?bar.prior:bar.value,settings,compact),portion=percent(prior?bar.priorShare:bar.share);
    return labels==='both'?value+' · '+portion:labels==='share'||share&&labelMode==='auto'?portion:value;
   });
   return {type:'bar',orientation:horizontal?'h':'v',name:escape((prior?priorName:currentName)??valueTitle),
    legendgroup:prior?'prior-bars':'bars',offsetgroup:prior?'prior':'current',showlegend:index===0,
    xaxis:horizontal?primary:category,yaxis:horizontal?category:primary,x:horizontal?amounts:levels,y:horizontal?levels:amounts,
    marker:{color,line:{width:border,color:borderColor}},opacity:overrides?.barOpacity??style.barOpacity,
    customdata:hover,hovertemplate:'%{customdata[0]}<extra></extra>',text,textposition:textPosition};
  }
  function cumulativeLine(prior=false){
   const values=prior?panel.bars.map(bar=>bar.priorCumulative):cumulative,color=prior?priorColor:lineColor;
   return {type:'scatter',mode:'lines+markers',name:escape(lineLabel(prior?priorName:currentName)),
    legendgroup:prior?'prior-cumulative':'cumulative',showlegend:index===0,
    xaxis:horizontal?secondary:category,yaxis:horizontal?category:secondary,
    x:horizontal?values:levels,y:horizontal?levels:values,line:{width:lineWidth,color,dash:prior&&dash==='solid'?'dash':dash},
    marker:{size:5,color},customdata:hover,hovertemplate:'%{customdata[0]}<extra></extra>'};
  }
  traces.push(bars());
  if(comparison)traces.push(bars(true));
  if(style.line){traces.push(cumulativeLine());if(comparison)traces.push(cumulativeLine(true));}
  for(const axis of ['y','x']){
   const along=axis==='y'?primary:secondary;
   const guides=style.guides.filter(guide=>guide.axis===axis).map(guide=>({...guide,axis:valueDirection}));
   const overlay=scatterGuideLayout(guides,font.color,escape,{xAxis:horizontal?along:category,yAxis:horizontal?category:along});
   layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);
  }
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
 const frame=document.createElement('div'),plot=document.createElement('div'),status=document.createElement('p'),surface=document.createElement('div');
 frame.className='pp-bar-frame';plot.className='pp-bar-figure';plot.dataset.ppChartFrame='';
 plot.setAttribute('aria-label','Pareto Chart');status.setAttribute('role','status');
 surface.className='pp-bar-surface';surface.append(plot);frame.append(surface,status);host.append(frame);
 const style=normalizeParetoStyle(graph.formatting?.paretoStyle??{});
 const panels=shownPanels(data,style),active=new Set(panels.map(panel=>panel.key));
 const panelButtons=[];
 if(data.result.panels.length>1&&onViewChange){
  const select=document.createElement('select'),label=document.createElement('label');
  select.setAttribute('aria-label','Pareto group');
  select.append(new document.defaultView.Option('All groups',''),...data.result.panels.map(panel=>new document.defaultView.Option(panel.label,panel.key)));
  label.append(document.createTextNode('Pareto group '),select);frame.prepend(label);
  select.value=style.view==='single'?panels[0].key:'';
  select.addEventListener('change',()=>onViewChange(select.value?{view:'single',group:select.value}:{view:'grid'}));
  if(style.view==='grid')for(const panel of panels){
   const actions=document.createElement('div');actions.className='pp-bar-panel-open';actions.hidden=true;
   const selected=panel.key===(data.result.panels.find(item=>item.key===style.group)??panels[0]).key;
   for(const [label,view] of [['Select','grid'],['Open','single']]){
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.setAttribute('aria-label',label+' '+panel.label);button.dataset.paretoPanel=panel.key;
    button.dataset.paretoAction=view;
    if(view==='grid')button.setAttribute('aria-pressed',String(selected));
    button.addEventListener('click',()=>onViewChange({view,group:panel.key}));actions.append(button);
   }
   surface.append(actions);panelButtons.push(actions);
  }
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
   if(panelButtons.length){
    const full=plot._fullLayout,{l,t,w,h}=full._size;
    panelButtons.forEach((actions,index)=>{
     const axis=2*index+1,right=full[axisKey(axisId('x',axis))].domain[1],top=full[axisKey(axisId('y',axis))].domain[1];
     actions.style.left=l+w*right+'px';actions.style.top=t+h*(1-top)+'px';actions.hidden=false;
    });
   }
   if(viewer&&!attached){
    attached=true;
    plot.on('plotly_click',event=>{
     const point=event.points[0];
     if(!point?.customdata)return;
     const period=data.result.comparison?(point.fullData.legendgroup.startsWith('prior-')?'prior':'current'):undefined;
     viewer.select(point.customdata[1],point.customdata[2],period);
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
  displayedCsv(){
   if(!plot.data)return null;
   const visible=group=>plot.data.some(trace=>trace.legendgroup===group&&trace.visible!==false&&trace.visible!=='legendonly');
   return paretoCsv(data,{graph,displayed:true,current:visible('bars'),prior:visible('prior-bars')});
  },
  dispose(){disposed=true;viewer?.dispose();stopResize?.();if(!inflight)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||inflight||!renderer)throw new Error('Wait for the Pareto chart to finish rendering.');
   return renderer.toImage(plot,{format});
  },
 };
}

const headers=['Group','Category','Category total','Share (%)','Cumulative share (%)','Contributing observations'];
const comparisonHeaders=['Prior total','Prior share (%)','Prior cumulative share (%)','Prior contributing observations','Change from prior','Change from prior (%)'];
const changePercent=bar=>{
 const change=bar.prior>0?100*((bar.value-bar.prior)/bar.prior):NaN;
 return Number.isFinite(change)?change:null;
};
const sheetCells=(bar,current,prior,format,percentFormat)=>[
 ...(current?[format(bar.value),percentFormat(bar.share),percentFormat(bar.cumulative),bar.n]:[]),
 ...(prior?[format(bar.prior),percentFormat(bar.priorShare),percentFormat(bar.priorCumulative),bar.priorN]:[]),
 ...(current&&prior?[format(bar.value-bar.prior),percentFormat(changePercent(bar))]:[]),
];
function columnHeadings(current,prior){
 return [...headers.slice(0,2),...(current?headers.slice(2):[]),...(prior?comparisonHeaders.slice(0,4):[]),
  ...(current&&prior?comparisonHeaders.slice(4):[])];
}
const csvLine=row=>row.map(barCsvCell).join(',')+'\r\n';
export function paretoCsv(data,{graph,displayed=false,current=true,prior=Boolean(data.result.comparison)}={}){
 const panels=displayed?shownPanels(data,normalizeParetoStyle(graph?.formatting?.paretoStyle??{})):data.result.panels;
 const columns=[...columnHeadings(current,prior),'Rank start','Rank end'];
 if(!current&&!prior)return [csvLine(columns)];
 const identity=value=>value;
 return [csvLine(columns),...panels.flatMap(panel=>(displayed?panel.bars:panel.ranked).map((bar,index)=>csvLine([
  panel.label,bar.label,...sheetCells(bar,current,prior,identity,identity),index+1,index+(bar.rolled??1),
 ])))];
}

export const paretoRowsHeader=csvLine(['Source row','Group','Category','Period','Source column','Contribution']);
export const paretoRowsCsv=rows=>rows.map(row=>csvLine([row.row,row.group,row.category,row.period,row.column,row.value]));

function cutoffText(panel,threshold,prior){
 const rank=paretoCutoffRank(panel,threshold,prior);
 if(rank===null)return '';
 const bar=panel.ranked[rank-1];
 return rank+' '+(rank===1?'category':'categories')+' to reach '+percent(threshold)+(bar?' (through '+bar.label+
  (panel.bars.some(item=>item.rolled)&&rank>=panel.bars.length?', included in Other':'')+').':'.');
}

export function renderParetoSummary(document,data,graph,host){
 const node=(tag,content)=>{const el=document.createElement(tag);el.textContent=content;return el;};
 const style=normalizeParetoStyle(graph.formatting?.paretoStyle??{}),{comparison}=data.result;
 const overrides=new Map(style.groups.map(group=>[group.key,group]));
 host.replaceChildren();
 if(comparison)host.append(node('p',comparison.current+' vs '+comparison.prior+' · Ranked by '+comparison[comparison.rank]+
  '. Change percentage is available when the prior total is positive and the percentage is finite.'));
 for(const panel of shownPanels(data,style)){
  host.append(node('h3',overrides.get(panel.key)?.title||panel.label||'Pareto summary'));
  const cutoff=cutoffText(panel,style.threshold,false),priorCutoff=comparison&&cutoffText(panel,style.threshold,true);
  host.append(node('p',(comparison?comparison.current+' total: ':'Total: ')+compact(panel.total)+(cutoff?' · '+cutoff:'')));
  if(comparison)host.append(node('p',comparison.prior+' total: '+compact(panel.priorTotal)+(priorCutoff?' · '+priorCutoff:'')));
  const table=node('table',''),head=node('thead',''),heading=node('tr',''),body=node('tbody','');
  for(const label of columnHeadings(true,Boolean(comparison)).slice(1)){
   const th=node('th',label);th.scope='col';heading.append(th);
  }
  head.append(heading);table.append(head,body);
  for(const bar of panel.bars){
   const row=node('tr','');
   row.append(...[bar.label,...sheetCells(bar,true,Boolean(comparison),compact,percent)].map(value=>node('td',value)));
   body.append(row);
  }
  host.append(table);
 }
}
