import {adaptiveFormat,axisUnit,panelColumns,pointDisplay,orderPlotlyLegend,
 plotlyAdaptiveUpdate,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {CHART_SIZE_EVENT,chartHeight,observeChartSize} from './chart-sizing.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {imrRowRanges} from './imr.mjs';
import {timeSeriesValue} from './time-series.mjs';

const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const format=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const axis=(axisName,i)=>axisName+(i?i+1:'');
const coord=(value,type)=>['date','time'].includes(type)?new Date(value).toISOString():value;
const rangeFor=(range,type)=>(range?.map(value=>value===null||type==='date'&&Math.abs(value)>8640000000000000?null:coord(value,type)));
const pointValue=(value,type)=>value===null?'':type==='number'||type==='integer'?format.format(value):timeSeriesValue(value,type);
const keyOf=({index,groupId})=>JSON.stringify([index,groupId]);

export function timeSeriesPanels(data){
 const {result:{series,facets,traces},request:{options:o}}=data;
 const panels=[];
 for(const [id,name] of facets){
  const matching=traces.filter(trace=>trace.facetId===id);
  if(o.layout==='overlay'){
   panels.push({name,traces:matching,primary:series.find(column=>column.id!==o.secondary)});
  }else for(const [index,column] of series.entries()){
   panels.push({name:[name,column.name].filter(Boolean).join(' · '),primary:column,traces:matching.filter(trace=>trace.index===index)});
  }
 }
 return panels;
}

function sampled(points,max){
 if(points.length<=max)return points;
 const groups=Math.max(1,Math.floor(max/4)),step=Math.ceil(points.length/groups),selected=[];
 for(let i=0;i<points.length;i+=step){
  const end=Math.min(points.length,i+step);
  let min=i,max=i,gap=-1,breakAt=-1;
  for(let j=i;j<end;j++){
   if(points[j].y===null){if(gap<0)gap=j;}
   else{
    if(points[min].y===null||points[j].y<points[min].y)min=j;
    if(points[max].y===null||points[j].y>points[max].y)max=j;
   }
   if(j>i&&points[j].segment!==points[j-1].segment&&breakAt<0)breakAt=j;
  }
  for(const index of [...new Set([i,min,max,gap,breakAt,end-1])].filter(index=>index>=i).sort((a,b)=>a-b))selected.push(points[index]);
 }
 return selected;
}

function transformed(points,scale){
 if(scale==='original')return points;
 if(scale==='log')return points.map(point=>point.y!==null&&point.y<=0?{...point,y:null}:point);
 const baseline=points.find(point=>point.y!==null)?.y;
 return points.map(point=>({...point,raw:point.y,y:point.y===null||!baseline?null:100*point.y/baseline}));
}

export function timeSeriesCsv(data,shown){
 const {result}=data;
 const rows=[['Series','Panel','Group','Source row','Time','Value',...result.stampNames,'Data label'].map(barCsvCell).join(',')+'\r\n'];
 let block='';
 for(const trace of result.traces){
  const series=result.series[trace.index];
  const selected=shown?.get(trace.key);
  for(const p of trace.points){
   if(p.y===null||(shown&&!selected?.has(p.row)))continue;
   const x=result.timeType==='date'?coord(p.x,'date'):result.timeType==='time'?timeSeriesValue(p.x,'time'):p.x;
   const y=['date','datetime','time'].includes(series.type)?timeSeriesValue(p.y,series.type):p.y;
   block+=[series.name,trace.facetName,trace.groupName,p.row,x,y,...p.stamps,p.label??'']
    .map(barCsvCell).join(',')+'\r\n';
   if(block.length>=65536){rows.push(block);block='';}
  }
 }
 rows.push(block);return rows;
}

function sharedPanelScales(data,graph){
 const {result,request:{options}}=data,override=adaptiveFormat(graph).panelAxes;
 const shareX=override?override==='shared':options.sharedX,shareY=override?override==='shared':options.sharedY;
 const x=[Infinity,-Infinity],y=new Map();
 const extend=(limits,value)=>{limits[0]=Math.min(limits[0],value);limits[1]=Math.max(limits[1],value);};
 for(const trace of result.traces){
  const column=result.series[trace.index],key=JSON.stringify([options.scale,column.type,column.unit]);
  if(!y.has(key))y.set(key,[Infinity,-Infinity]);
  const limits=y.get(key),base=trace.points.find(point=>point.y!==null)?.y;
  for(const point of trace.points){
   const {x:time,y:value}=point;
   if(shareX)extend(x,time);
   if(value===null)continue;
   if(shareY&&(options.scale!=='log'||value>0)&&(options.scale!=='percent'||base)){
    extend(limits,options.scale==='percent'?100*value/base:value);
   }
  }
 }
 const pad=([min,max],log=false)=>{
  if(!Number.isFinite(min)||!Number.isFinite(max))return null;
  if(log){const factor=Math.exp(Math.min(2,.06*Math.log(max/min)||.06));return [min/factor,max*factor];}
  const gap=(max-min)*.06||Math.max(1,Math.abs(min)*.02);
  return [min-gap,max+gap];
 };
 for(const [key,limits] of y){const padded=pad(limits,options.scale==='log');if(padded)y.set(key,padded);else y.delete(key);}
 return {x:rangeFor(pad(x),result.timeType),y};
}

function makeFigure(data,graph,panels,{width,height,ranges,sharedRange,visible,commonScales}){
 const {result,request:{options:o}}=data,adaptive=adaptiveFormat(graph);
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),foreign=graph.formatting?.axisBounds??{};
 const axes=graph.formatting??{},palette=template.layout.colorway,ink=template.layout.font.color;
 const style=new Map(o.styles.map(item=>[item.key,item])),legendNames=new Set(),traces=[],annotations=[],shapes=[],categories={};
 const allGroups=new Map(result.groups.map(([id],index)=>[id,index]));
 const cols=panelColumns(width,panels.length,o.columns&&!adaptive.panelColumns?{...adaptive,panelColumns:o.columns}:adaptive,2,270);
 const rows=Math.ceil(panels.length/cols),panelGap=adaptive.panelGap??20;
 const margin={l:width<450?53:71,r:o.secondary?72:27,t:graph.title||o.subtitle?74:panels.some(p=>p.name)?45:32,b:o.footnote?94:75};
 const layout={template,width,height,margin,annotations,shapes,hovermode:'closest',dragmode:'zoom',
  ...(panels.length>1?{hoverdistance:35}:{}),
  ...(graph.title||o.subtitle?{title:{text:[graph.title,o.subtitle].filter(Boolean).map(esc).join('<br>'),x:.03,xanchor:'left'}}:{})};
 if(o.footnote)annotations.push({xref:'paper',yref:'paper',x:0,y:0,yshift:-margin.b+12,showarrow:false,text:esc(o.footnote),xanchor:'left',yanchor:'bottom'});
 const xGap=cols>1?Math.min(.12,(panelGap+52)/Math.max(1,width-margin.l-margin.r)):0;
 const yGap=rows>1?Math.min(.16,(panelGap+62)/Math.max(1,height-margin.t-margin.b)):0;
 const cellX=(1-(cols-1)*xGap)/cols,cellY=Math.max(.02,(1-(rows-1)*yGap)/rows);
 const guides=[...o.guides,...(axes.guides??[]),...(axes.referenceLine?[{kind:'line',axis:'y',...axes.referenceLine,color:null,width:2,dash:'dash'}]:[])];
 const pointLimit=pointDisplay(adaptive,Math.max(80,Math.floor(18000/Math.max(1,result.traces.length))),
  Infinity,width*height/Math.max(1,result.traces.length));
 const shared=adaptive.panelAxes===undefined?null:adaptive.panelAxes==='shared';
 const xShared=shared??o.sharedX,yShared=shared??o.sharedY;
 const date=['date','time'].includes(result.timeType),clockOnly=result.timeType==='time'||o.clock==='calendar'&&/^\d{2}:/.test(o.start);
 const valueAxis=(series,isSecondary=false)=>({
  type:o.scale==='log'?'log':'linear',automargin:true,showgrid:!isSecondary&&(axes.verticalGrid??graph.grid),
  ...(o.scale==='percent'?{ticksuffix:'%',title:{text:'Percent of first value'}}:
   {title:{text:axisUnit(esc(isSecondary?series.name:graph.verticalLabel||(panels.length===1&&o.layout==='overlay'&&result.series.length>1?
    'Value':series?.name??'Value')),adaptive,true,esc)}}),
  ...(o.scale==='original'&&series&&['date','datetime'].includes(series.type)?{type:'date'}:{})
 });
 const yCoordinate=(y,series)=>y===null?null:o.scale==='original'&&['date','datetime'].includes(series.type)?
  coord(series.type==='date'?y*86400000:y,'date'):y;
 const yRange=(bounds,column)=>o.scale==='log'?bounds?.map(value=>value>0?Math.log10(value):null):
  o.scale==='original'&&['date','datetime'].includes(column?.type)?bounds?.map(value=>value===null?null:yCoordinate(value,column)):bounds;
 const sharedYAxes=new Map();
 panels.forEach((panel,i)=>{
  const x=axis('x',i),y=axis('y',i),secondary=axis('y',panels.length+i);
  const xa=axis('xaxis',i),ya=axis('yaxis',i),sa=axis('yaxis',panels.length+i);
  const left=(i%cols)*(cellX+xGap),top=1-Math.floor(i/cols)*(cellY+yGap);
  const xRanges=ranges?.[xa]??sharedRange;
  const xTitle=axisUnit(esc(graph.horizontalLabel||result.timeName),adaptive,false,esc);
  layout[xa]={type:date?'date':'linear',domain:[left,left+cellX],anchor:y,automargin:true,title:{text:xTitle},
   ...(clockOnly?{tickformat:'%H:%M:%S'}:{}),showgrid:axes.horizontalGrid??graph.grid,showspikes:o.linked,spikemode:'across',spikesnap:'cursor',spikedash:'dot',spikecolor:ink,
   ...(o.linked&&xShared?{}:xShared&&i?{matches:'x'}:{}),
   ...plotlyBounds(xRanges??rangeFor(foreign.x,result.timeType),commonScales?.x)};
  const shareKey=JSON.stringify([o.scale,panel.primary?.type,panel.primary?.unit]);
  const partner=sharedYAxes.get(shareKey);
  if(!partner)sharedYAxes.set(shareKey,y);
  layout[ya]={...valueAxis(panel.primary),domain:[top-cellY,top],anchor:x,...(yShared&&partner?{matches:partner}:{}),
   ...plotlyBounds(ranges?.[ya]??yRange(foreign.y,panel.primary),commonScales?.y.get(shareKey)?.map(value=>o.scale==='log'?Math.log10(value):yCoordinate(value,panel.primary)))};
  const secondarySeries=result.series.find(series=>series.id===o.secondary);
  if(secondarySeries&&o.layout==='overlay')layout[sa]={...valueAxis(secondarySeries,true),anchor:x,overlaying:y,side:'right',
   ...plotlyBounds(ranges?.[sa]??yRange(foreign.secondary,secondarySeries))};
  if(panel.name)annotations.push({xref:x+' domain',yref:y+' domain',x:0,y:1,yshift:11,showarrow:false,
   text:esc(panel.name),xanchor:'left',yanchor:'bottom'});
  if(o.emptyGroups&&result.groupNames.length)for(const [groupId,groupName] of result.groups){
   if(panel.traces.some(trace=>trace.groupId===groupId))continue;
   const index=result.series.indexOf(panel.primary);
   const key=keyOf({index,groupId});
   if(legendNames.has(key))continue;
   legendNames.add(key);
   traces.push({type:'scatter',mode:'lines',xaxis:x,yaxis:y,x:[null],y:[null],name:esc(groupName+' (empty)'),
    line:{color:palette[(allGroups.get(groupId)??0)%palette.length]},hoverinfo:'skip',showlegend:true});
  }
  if(!panel.traces.length)annotations.push({xref:x+' domain',yref:y+' domain',x:.5,y:.5,showarrow:false,text:'No eligible observations'});
  const guideData=scatterGuideLayout(guides,ink,esc,{xAxis:x,yAxis:y});
  for(const shape of guideData.shapes){
   if(date&&shape.xref===x){shape.x0=coord(shape.x0,'date');shape.x1=coord(shape.x1,'date');}
   shapes.push(shape);
  }
  for(const label of guideData.annotations){
   if(date&&label.xref===x)label.x=coord(label.x,'date');
   annotations.push(label);
  }
  const stamps=new Map();
  for(const trace of panel.traces){
   const series=result.series[trace.index],group=trace.groupName,name=[series.name,group].filter(Boolean).join(' · '),legendKey=keyOf(trace);
   const settings={};
   for(const key of ['All','all',series.name,group,name]){
    const overrides=style.get(key);
    if(overrides)for(const [attribute,value] of Object.entries(overrides))if(attribute!=='key'&&value!==null&&value!=='')settings[attribute]=value;
   }
   const color=settings.color??palette[(trace.index*Math.max(1,result.groups.length)+(allGroups.get(trace.groupId)??0))%palette.length];
   const line={color,width:settings.width??graph.overrides?.lineWidth??2,
    dash:settings.dash??(['solid','dash','dot','dashdot'][trace.index%4]),shape:o.line==='step'?'hv':'linear'};
   const targetY=o.layout==='overlay'&&series.id===o.secondary?secondary:y;
   const target={type:'scatter',xaxis:x,yaxis:targetY,legendgroup:legendKey,name:esc(name)};
   const adjusted=transformed(trace.points,o.scale),points=sampled(adjusted,pointLimit.limit);
   visible.set(trace.key,new Set(points.filter(p=>p.y!==null).map(p=>p.row)));
   const traceX=[],traceY=[],hover=[],labels=[],pointPositions=[];
   let previous=null;
   for(const point of points){
    if(previous!==null&&point.segment!==previous){
     traceX.push(null);traceY.push(null);hover.push(null);labels.push('');
    }
    previous=point.segment;
    if(o.clock==='stamp'&&point.stamps.some(Boolean))stamps.set(point.x,point.stamps.map(s=>s??'').join(' / '));
    if(point.y===null&&o.bridgeMissing)continue;
    const at=coord(point.x,result.timeType),value=yCoordinate(point.y,series);
    traceX.push(at);traceY.push(value);
    const raw=pointValue(point.raw??point.y,series.type);
    hover.push([point.row,series.id,esc(raw),esc(point.stamps.some(Boolean)?point.stamps.join(' / '):date?String(at).replace('T',' ').replace('.000Z',' UTC'):at)]);
    const label=o.labelMode==='row'?point.row:o.labelMode==='column'?point.label:o.labelMode==='value'?pointValue(point.y,series.type):'';
    labels.push(point.y===null||label===null?'':esc(label));
    if(point.y!==null)pointPositions.push([at,value]);
   }
   const textLabels=o.labelMode!=='none'&&adaptive.labels!=='hide'&&(adaptive.labels!==undefined||points.length<=Math.max(12,width/28));
   const mode=[o.line!=='none'?'lines':null,o.markers?'markers':null,textLabels?'text':null].filter(Boolean).join('+')||'none';
   traces.push({...target,mode,x:traceX,y:traceY,customdata:hover,text:textLabels?labels:undefined,
    textposition:'top center',opacity:settings.opacity??pointLimit.opacity??(pointLimit.factor===1?1:.76),connectgaps:false,showlegend:!legendNames.has(legendKey),
    line,marker:{color,size:settings.size??pointLimit.size??(graph.overrides?.markerSize??6)*pointLimit.factor,symbol:settings.symbol??'circle'},
    hovertemplate:'%{customdata[3]}<br>%{customdata[2]}<br>Worksheet row %{customdata[0]}<extra>%{fullData.name}</extra>'});
   legendNames.add(legendKey);
   if(o.projection){
    const horizontal=o.projectDirection==='horizontal';
    const base=horizontal?coord(o.projectBase,result.timeType):yCoordinate(o.projectBase,series);
    traces.push({...target,mode:'lines',showlegend:false,hoverinfo:'skip',line:{color,width:1},opacity:.42,
     x:pointPositions.flatMap(([x])=>[x,horizontal?base:x,null]),y:pointPositions.flatMap(([,y])=>[y,horizontal?y:base,null])});
   }
   for(const curve of trace.smooth??[]){
    const baseline=trace.points.find(point=>point.y!==null)?.y;
    traces.push({...target,name:esc(name+' LOWESS'),mode:'lines',showlegend:false,hoverinfo:'skip',
     x:curve.x.map(x=>coord(x,result.timeType)),y:curve.y.map(y=>o.scale==='percent'?baseline?100*y/baseline:null:
      o.scale==='log'&&y<=0?null:yCoordinate(y,series)),line:{color,width:2,dash:'dashdot'}});
   }
  }
  if(stamps.size){
   const explicit=imrRowRanges(o.tickPositions),tickStart=o.tickStart??1,tickStep=o.tickStep??1;
   const candidates=[...stamps].sort(([a],[b])=>a-b).filter(([i])=>explicit.length?explicit.some(([a,b])=>i>=a&&i<=b):i>=tickStart&&(i-tickStart)%tickStep===0);
   const step=Math.max(1,Math.ceil(candidates.length/250));
   const ticks=candidates.filter((_,i)=>i%step===0);
   categories[xa]={values:ticks.map(([i])=>i),labels:ticks.map(([,label])=>label),escape:esc};
  }
 });
 const update=plotlyAdaptiveUpdate({...graph,legendTitle:graph.legendTitle||result.groupNames.join(' / ')},layout,traces,width,height,{categories});
 setPlotlyAdaptiveLayout(layout,update);
 if(!layout.showlegend&&o.emptyGroups&&result.groups.length>1)layout.showlegend=adaptive.legend!=='hide';
 orderPlotlyLegend(traces,graph);
 return {traces,layout};
}

export function renderTimeSeries(document,host,data,graph,loadRenderer,{onReady,onError,onRow,view,onView}){
 const node=(tag,label)=>{const el=document.createElement(tag);if(label)el.textContent=label;return el;};
 const frame=node('div'),toolbar=node('div'),grid=node('div'),inspector=node('output'),jump=node('button','Go to worksheet row');
 const warning=node('p'),{options}=data.request,allPanels=timeSeriesPanels(data);
 const separate=options.layout==='separate',panels=separate?allPanels.map(panel=>[panel]):[allPanels];
 if(!separate)grid.dataset.ppChartFrame='';
 frame.className='pp-time-series-frame';grid.className='pp-time-series-grid';
 toolbar.className='pp-time-series-inspector';inspector.setAttribute('role','status');jump.type='button';jump.hidden=true;
 toolbar.append(inspector,jump);frame.append(grid,warning,toolbar);host.append(frame);
 let selected=null,disposed=false,renderer,stopResize,rendering=false,queued=false,updating=false,sharedRange=view?.sharedRange;
 let dimensions='',visible=new Map(),crosshairs=[];
 function persist(){
  onView?.({sharedRange,panels:cards.map(card=>({...card.ranges})),sizes:cards.map(card=>card.size??null)});
 }
 const cards=panels.map((panel,i)=>{
  const card=node('section'),plot=node('div');
  const title=panel.length===1&&panel[0].name?panel[0].name:'Time Series Plot';
  card.className='pp-time-series-card';plot.setAttribute('aria-label',title===panel[0]?.name?title+' time series':title);
  const item={panels:panel,card,plot,ranges:{...view?.panels?.[i]},attached:false,size:view?.sizes?.[i]??null};
  if(separate){
   const canvas=node('div');
   const sizing=createChartSizingView(document,canvas,(_id,size)=>{item.size=size;persist();},{label:'Resize '+title+' chart'});
   plot.dataset.ppChartFrame='';canvas.append(plot);
   card.append(sizing.controls,sizing.viewport);
   card.classList.add('pp-time-series-separate');
   canvas.addEventListener(CHART_SIZE_EVENT,()=>void draw());
   item.sizing=sizing;item.canvas=canvas;
  }else card.append(plot);
  grid.append(card);return item;
 });
 cards.forEach((item,i)=>item.sizing?.load(String(i),item.size));
 jump.addEventListener('click',()=>{if(selected)onRow?.({...data.request.source,columnId:selected[1]},selected[0]);});
 function announce(point){
  if(!point?.[0])return;
  selected=point;inspector.textContent='Worksheet row '+point[0]+' · '+String(point[3]).replaceAll('&amp;','&')+' · '+point[2];
  jump.hidden=!onRow;
 }
 function limitWarning(){
  const shown=new Map();
  for(const trace of data.result.traces){
   if(!shown.has(trace.index))shown.set(trace.index,new Set());
   for(const row of visible.get(trace.key)??[])shown.get(trace.index).add(row);
  }
  const count=[...shown.values()].reduce((sum,rows)=>sum+rows.size,0);
  const notes=[];
  if(count<data.observations.included&&!data.warnings.includes('TIME_SERIES_NONPOSITIVE')&&!data.warnings.includes('TIME_SERIES_ZERO_BASE'))notes.push('Showing '+count+' of '+data.observations.included+' eligible observations. Full data CSV includes all eligible observations.');
  if(data.observations.missingTimes)notes.push(data.observations.missingTimes+' rows have missing or invalid timestamps.');
  if(data.warnings.includes('TIME_SERIES_NONPOSITIVE'))notes.push('Nonpositive measurements are hidden on the log scale.');
  if(data.warnings.includes('TIME_SERIES_ZERO_BASE'))notes.push('A series with a zero starting value cannot be indexed to a percentage.');
  warning.textContent=notes.join(' ');warning.hidden=!notes.length;
 }
 const commonScales=sharedPanelScales(data,graph);
 const config={displayModeBar:true,displaylogo:false,responsive:false,scrollZoom:false,
  modeBarButtons:[['zoom2d','pan2d','select2d','lasso2d'],['zoomIn2d','zoomOut2d','autoScale2d','resetScale2d']]};
 async function linkRange(source,event){
  if(updating||disposed||rendering)return;
  const reset=Object.keys(event).some(key=>/^xaxis\d*\.autorange$/.test(key)&&event[key]===true);
  let next;
  for(const key of Object.keys(source.plot._fullLayout)){
   if(!/^xaxis\d*$/.test(key))continue;
   const range=event[key+'.range']??[event[key+'.range[0]'],event[key+'.range[1]']];
   if(range.every(value=>value!==undefined)){source.ranges[key]=range;next??=range;}
   if(event[key+'.autorange'])delete source.ranges[key];
  }
  for(const key of Object.keys(source.plot._fullLayout)){
   if(!/^yaxis\d*$/.test(key))continue;
   const range=event[key+'.range']??[event[key+'.range[0]'],event[key+'.range[1]']];
   if(range.every(value=>value!==undefined))source.ranges[key]=range;
   if(event[key+'.autorange'])delete source.ranges[key];
  }
  if(!options.linked||!(adaptiveFormat(graph).panelAxes?adaptiveFormat(graph).panelAxes==='shared':options.sharedX)||!reset&&!next){persist();return;}
  sharedRange=reset?undefined:next;updating=true;
  try{
   await Promise.all(cards.filter(card=>card.attached).map(card=>{
    const update={};
    for(const axis of Object.keys(card.plot._fullLayout).filter(key=>/^xaxis\d*$/.test(key))){
     delete card.ranges[axis];
     Object.assign(update,reset?{[axis+'.autorange']:true}:{[axis+'.range']:next,[axis+'.autorange']:false});
    }
    return renderer.relayout(card.plot,update);
   }));
  }finally{updating=false;}
  persist();
 }
 function clearCursors(){crosshairs.forEach(line=>line.remove());crosshairs=[];}
 function bind(card){
  card.attached=true;
  card.plot.on('plotly_click',event=>announce(event.points[0]?.customdata));
  card.plot.on('plotly_selected',event=>{
   const points=event?.points?.filter(point=>point.customdata?.[0])??[];
   if(points.length===1)announce(points[0].customdata);
   else if(points.length){inspector.textContent=new Set(points.map(point=>point.customdata[0])).size+' worksheet rows selected.';jump.hidden=true;}
  });
  card.plot.on('plotly_relayout',event=>void linkRange(card,event).catch(onError));
  card.plot.on('plotly_hover',event=>{
   if(!options.linked||!event.points[0]?.customdata)return;
   const point=event.points[0];announce(point.customdata);clearCursors();
   for(const target of cards)if(target.attached){
    const layout=target.plot._fullLayout;
    for(const [key,x] of Object.entries(layout).filter(([key])=>/^xaxis\d*$/.test(key))){
     const y=layout['yaxis'+key.slice(5)],pixel=x.d2p(point.x);
     if(!y||!Number.isFinite(pixel)||pixel<0||pixel>x._length)continue;
     const line=node('span');line.className='pp-time-series-cursor';
     const offset=target.plot.getBoundingClientRect().top-target.card.getBoundingClientRect().top;
     Object.assign(line.style,{left:x._offset+pixel+'px',top:offset+y._offset+'px',height:y._length+'px',color:layout.font.color});
     line.setAttribute('aria-hidden','true');target.card.append(line);crosshairs.push(line);
    }
   }
  });
  card.plot.on('plotly_unhover',clearCursors);
 }
 async function draw(){
  if(disposed||!renderer)return;
  if(rendering){queued=true;return;}
  const width=Math.max(240,Math.min(chartHeight(frame)?2400:1360,frame.clientWidth||900)),manual=chartHeight(frame);
  const settings=adaptiveFormat(graph),gap=settings.panelGap??16;
  const columns=separate?panelColumns(width,cards.length,options.columns&&!settings.panelColumns?{...settings,panelColumns:options.columns}:settings,1,275):1;
  const custom=cards.map(card=>card.canvas?.hasAttribute('data-pp-sized')?
   [Number.parseInt(card.canvas.style.getPropertyValue('--pp-chart-width'),10),chartHeight(card.plot)]:null);
  const key=JSON.stringify([width,manual,columns,custom]);
  if(key===dimensions)return;
  dimensions=key;rendering=true;clearCursors();
  grid.style.width=width+'px';grid.style.gap=gap+'px';grid.style.gridTemplateColumns='repeat('+columns+', minmax(0,1fr))';
  const cardWidth=Math.floor((width-(columns-1)*gap)/columns);
  const rows=Math.ceil(cards.length/columns);
  const height=separate?manual?Math.max(185,Math.floor((manual-(rows-1)*gap)/rows)):Math.max(290,Math.min(550,Math.round(cardWidth*.58))):
   Math.max(allPanels.length>1?245*Math.ceil(allPanels.length/panelColumns(width,allPanels.length,settings,2,270)):230,
    manual??Math.min(580,Math.max(315,Math.round(width*.57))));
  const next=new Map();
  try{
   for(const [i,card] of cards.entries()){
    if(disposed)break;
    const [plotWidth,plotHeight]=custom[i]??[cardWidth,height];
    const {traces,layout}=makeFigure(data,graph,card.panels,{width:plotWidth,height:plotHeight,ranges:card.ranges,sharedRange,visible:next,commonScales});
    await renderer.react(card.plot,traces,layout,config);
    if(disposed){renderer.purge(card.plot);break;}
    if(!card.attached)bind(card);
   }
   if(!disposed){visible=next;limitWarning();onReady?.();}
  }catch(error){if(!disposed)onError?.(error);}
  finally{rendering=false;if(queued){queued=false;void draw();}}
 }
 loadRenderer().then(library=>{
  if(disposed)return;
  renderer=library;stopResize=observeChartSize(frame,()=>void draw());void draw();
 }).catch(error=>{if(!disposed)onError?.(error);});
 return {
  displayedCsv:()=>timeSeriesCsv(data,visible),
  dispose(){disposed=true;stopResize?.();for(const card of cards){card.sizing?.destroy();if(card.attached)renderer?.purge(card.plot);}frame.remove();},
  async image(format,legend){
   if(disposed||rendering||!renderer)throw new Error('Wait for the Time Series Plot to finish rendering.');
   if(cards.length===1&&(!legend||legend==='auto'))return renderer.toImage(cards[0].plot,{format});
   const plot=node('div');
   try{
    const width=grid.clientWidth||960,height=Math.max(grid.clientHeight,250),{traces,layout}=makeFigure(data,graph,allPanels,
     {width,height,ranges:cards.length===1?cards[0].ranges:{},sharedRange,visible:new Map(),commonScales});
    if(legend==='hide'||legend==='include')layout.showlegend=false;
    await renderer.newPlot(plot,traces,layout,{staticPlot:true});
    return await renderer.toImage(plot,{format,width,height});
   }finally{renderer.purge(plot);}
  }
 };
}

export function renderTimeSeriesSummary(document,data,target){
 const node=(tag,label)=>{const element=document.createElement(tag);if(label)element.textContent=label;return element;};
 const {result,observations,request:{options}}=data;
 const table=node('table'),head=node('thead'),body=node('tbody');
 const totals=node('p',observations.included+' eligible measurements · '+observations.excluded+' excluded rows · '+
  observations.missingTimes+' rows without a valid timestamp');
 const header=node('tr');
 for(const label of ['Series',...(options.facets.length?['Panel']:[]),...(options.groups.length?['Group']:[]),'N','Minimum','Maximum','Mean']){
  const cell=node('th',label);cell.scope='col';header.append(cell);
 }
 head.append(header);table.append(node('caption','Time series by group and panel'),head,body);
 for(const trace of result.traces){
  const series=result.series[trace.index];let min=Infinity,max=-Infinity,n=0,mean=0;
  for(const {y} of trace.points){
   if(y===null)continue;
   min=Math.min(min,y);max=Math.max(max,y);n++;mean+=y/n-mean/n;
  }
  const row=node('tr');
  for(const value of [series.name,...(options.facets.length?[trace.facetName]:[]),...(options.groups.length?[trace.groupName]:[]),
   String(n),pointValue(min,series.type),pointValue(max,series.type),
   ['date','datetime','time'].includes(series.type)?'—':format.format(mean)])row.append(node('td',value));
  body.append(row);
 }
 target.append(totals,table);
}
