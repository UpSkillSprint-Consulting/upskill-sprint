import {adaptiveFormat,axisUnit,categoryTickAngle,chartLabel,panelColumns,pointDisplay,orderPlotlyLegend,
 plotlyAdaptiveUpdate,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {CHART_SIZE_EVENT,chartHeight,observeChartSize} from './chart-sizing.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {DAY_MS} from './temporal.mjs';
import {timeSeriesValue,timeSeriesPanelKey,timeTickRanges} from './time-series.mjs';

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
   panels.push({sizeKey:timeSeriesPanelKey(id,column.id),name:[name,column.name].filter(Boolean).join(' · '),primary:column,traces:matching.filter(trace=>trace.index===index)});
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

export function percentOfSeriesRange(value,[min,max]){
 if(value===null)return null;
 if(min===max)return 0;
 const span=max-min;
 return Number.isFinite(span)?100*((value-min)/span):100*((value/2-min/2)/(max/2-min/2));
}

function measurementRanges(traces){
 const ranges=new Map();
 for(const trace of traces){
  const key=JSON.stringify([trace.facetId,trace.index]);
  if(!ranges.has(key))ranges.set(key,[Infinity,-Infinity]);
  const range=ranges.get(key);
  for(const {y} of trace.points)if(y!==null){range[0]=Math.min(range[0],y);range[1]=Math.max(range[1],y);}
 }
 return ranges;
}

const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function calendarTier(time,unit){
 const date=new Date(time),iso=date.toISOString(),year=date.getUTCFullYear(),month=date.getUTCMonth();
 switch(unit){
  case 'year':return [year,String(year)];
  case 'quarter':{const q=Math.floor(month/3)+1;return [year*4+q,'Q'+q];}
  case 'month':return [year*12+month,months[month]];
  case 'week':{const monday=Math.floor(time/DAY_MS)-(date.getUTCDay()+6)%7;return [monday,new Date(monday*DAY_MS).toISOString().slice(0,10)];}
  case 'day':return [iso.slice(0,10),String(date.getUTCDate())];
  case 'hour':return [iso.slice(0,13),iso.slice(11,13)+':00'];
  case 'minute':return [iso.slice(0,16),iso.slice(11,16)];
  default:return [iso.slice(0,19),iso.slice(11,19)];
 }
}

export function timeSeriesAxisTicks(timeline,o,limit){
 const levels=o.clock==='stamp'?o.stamp.length:1+o.calendarLevels.length;
 const specs=[{start:o.tickStart,step:o.tickStep,positions:o.tickPositions},...o.outerTicks];
 const selectors=Array.from({length:levels},(_,i)=>{
  const {start,step,positions}=specs[i]??{};
  const ranges=timeTickRanges(positions??'');
  return ranges.length?at=>ranges.some(([a,b,stride])=>at>=a&&at<=b&&(at-a)%stride===0):
   start!==null&&start!==undefined||step!==null&&step!==undefined?at=>at>=(start??1)&&(at-(start??1))%(step??1)===0:null;
 });
 const entries=[...timeline.values()].sort((a,b)=>a.x-b.x),previous=new Array(levels),positions=new Array(levels).fill(0);
 const stride=Math.max(1,Math.ceil(entries.length/limit)),ticks=[];
 for(const [index,point] of entries.entries()){
  const tiers=o.clock==='stamp'?point.stamps.map(label=>[label,label??'']):
   o.clock==='calendar'?[o.unit,...o.calendarLevels].map(unit=>calendarTier(point.x,unit)):[[point.x,String(point.x)]];
  const labels=new Array(levels).fill('');
  for(let level=levels-1;level>=0;level--){
   const tier=tiers[level];
   if(!tier)continue;
   const key=JSON.stringify(tiers.slice(level).map(([key])=>key));
   const boundary=key!==previous[level];previous[level]=key;
   if(boundary)positions[level]++;
   const selector=selectors[level];
   const chosen=level===0?(selector?(point.positions??[point.position]).some(selector):index%stride===0):
    boundary&&(selector?.(positions[level])??true);
   if(chosen)labels[level]=tier[1];
  }
  if(labels.some(Boolean))ticks.push({x:point.x,labels});
 }
 // Keep tick payload bounded on dense worksheets, including requests for every tick.
 const reduce=Math.max(1,Math.ceil(ticks.length/250));
 return ticks.filter((_,i)=>i%reduce===0);
}

function transformed(points,scale,range){
 if(scale==='original')return points;
 if(scale==='log')return points.map(point=>point.y!==null&&point.y<=0?{...point,y:null}:point);
 const baseline=points.find(point=>point.y!==null)?.y;
 return points.map(point=>({...point,raw:point.y,y:scale==='percent-range'?percentOfSeriesRange(point.y,range):
  point.y===null||!baseline?null:100*point.y/baseline}));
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
  if(!y.has(key))y.set(key,options.scale==='percent-range'?[0,100]:[Infinity,-Infinity]);
  const limits=y.get(key),base=trace.points.find(point=>point.y!==null)?.y;
  for(const point of trace.points){
   const {x:time,y:value}=point;
   if(shareX)extend(x,time);
   if(value===null)continue;
   if(shareY&&options.scale!=='percent-range'&&(options.scale!=='log'||value>0)&&(options.scale!=='percent'||base)){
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
 for(const [key,limits] of y){const padded=options.scale==='percent-range'?[-5,105]:pad(limits,options.scale==='log');if(padded)y.set(key,padded);else y.delete(key);}
 return {x:rangeFor(pad(x),result.timeType),y};
}

function makeFigure(data,graph,panels,{width,height,ranges,sharedRange,visible,commonScales,seriesRanges}){
 const {result,request:{options:o}}=data,adaptive=adaptiveFormat(graph);
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),foreign=graph.formatting?.axisBounds??{};
 const axes=graph.formatting??{},palette=template.layout.colorway,ink=template.layout.font.color;
 const style=new Map(o.styles.map(item=>[item.key,item])),legendNames=new Set(),traces=[],annotations=[],shapes=[];
 const allGroups=new Map(result.groups.map(([id],index)=>[id,index]));
 const cols=panelColumns(width,panels.length,o.columns&&!adaptive.panelColumns?{...adaptive,panelColumns:o.columns}:adaptive,2,270);
 const rows=Math.ceil(panels.length/cols),panelGap=adaptive.panelGap??20;
 const margin={l:width<450?53:71,r:o.secondary?72:27,t:graph.title||o.subtitle?74:panels.some(p=>p.name)?45:32,b:(o.footnote?94:75)+14*Math.max(o.stamp.length-1,o.calendarLevels.length)};
 const layout={template,width,height,margin,annotations,shapes,hovermode:'closest',dragmode:'zoom',
  ...(panels.length>1?{hoverdistance:35}:{}),
  ...(graph.title||o.subtitle?{title:{text:[graph.title,o.subtitle].filter(Boolean).map(esc).join('<br>'),x:.03,xanchor:'left'}}:{})};
 if(o.footnote)annotations.push({xref:'paper',yref:'paper',x:0,y:0,yshift:-margin.b+12,showarrow:false,text:esc(o.footnote),xanchor:'left',yanchor:'bottom'});
 const tickAxes=new Map();
 const customTicks=o.clock==='stamp'||['index','calendar'].includes(o.clock)&&(o.tickStart!==null||o.tickStep!==null||o.tickPositions||o.calendarLevels.length);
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
  ...(['percent','percent-range'].includes(o.scale)?{ticksuffix:'%',title:{text:o.scale==='percent-range'?'Percent of range':'Percent of first value'}}:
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
   ...plotlyBounds(ranges?.[ya]??yRange(foreign.y,panel.primary),o.scale==='percent-range'?[-5,105]:
    commonScales?.y.get(shareKey)?.map(value=>o.scale==='log'?Math.log10(value):yCoordinate(value,panel.primary)))};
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
  const timeline=new Map();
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
   const valueRange=seriesRanges.get(JSON.stringify([trace.facetId,trace.index]));
   if(customTicks)for(const point of trace.points){
    const previous=timeline.get(point.x);
    if(!previous)timeline.set(point.x,point);
    else if(previous.position!==point.position){
     const positions=previous.positions??[previous.position];
     if(!positions.includes(point.position))timeline.set(point.x,{...previous,positions:[...positions,point.position]});
    }
   }
   const adjusted=transformed(trace.points,o.scale,valueRange),points=sampled(adjusted,pointLimit.limit);
   visible.set(trace.key,new Set(points.filter(p=>p.y!==null).map(p=>p.row)));
   const traceX=[],traceY=[],hover=[],labels=[],pointPositions=[];
   let previous=null;
   for(const point of points){
    if(previous!==null&&point.segment!==previous){
     traceX.push(null);traceY.push(null);hover.push(null);labels.push('');
    }
    previous=point.segment;
    if(point.y===null&&o.bridgeMissing)continue;
    const at=coord(point.x,result.timeType),value=yCoordinate(point.y,series);
    traceX.push(at);traceY.push(value);
    const raw=pointValue(point.raw??point.y,series.type);
    const percentage=['percent','percent-range'].includes(o.scale)&&point.y!==null?format.format(point.y)+'%':'';
    hover.push([point.row,series.id,esc(raw)+(percentage?' · '+percentage:''),esc(point.stamps.some(Boolean)?point.stamps.join(' / '):date?String(at).replace('T',' ').replace('.000Z',' UTC'):at)]);
    const label=o.labelMode==='row'?point.row:o.labelMode==='column'?point.label:o.labelMode==='value'?(percentage||pointValue(point.y,series.type)):'';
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
      o.scale==='percent-range'?percentOfSeriesRange(y,valueRange):o.scale==='log'&&y<=0?null:yCoordinate(y,series)),line:{color,width:2,dash:'dashdot'}});
   }
  }
  if(customTicks&&timeline.size)tickAxes.set(xa,{timeline,length:cellX*(width-margin.l-margin.r)});
 });
 const update=plotlyAdaptiveUpdate({...graph,legendTitle:graph.legendTitle||result.groupNames.join(' / ')},layout,traces,width,height);
 setPlotlyAdaptiveLayout(layout,update);
 for(const [key,{timeline,length}] of tickAxes){
  const font=adaptive.tickFontSize??template.layout.font.size,labels=adaptive.labels??'auto';
  const ticks=timeSeriesAxisTicks(timeline,o,labels==='all'?250:Math.max(4,Math.floor(length/(font*3))));
  const pitch=length/Math.max(1,ticks.length),angle=axes.horizontalTickAngle??categoryTickAngle(ticks.map(tick=>tick.labels.join('\n')),pitch,font);
  const budget=Math.max(4,Math.floor((angle===0?pitch:120)/(font*.62)));
  Object.assign(layout[key],{tickmode:'array',tickvals:ticks.map(tick=>coord(tick.x,result.timeType)),
   ticktext:ticks.map(tick=>tick.labels.map(label=>esc(chartLabel(label,budget,labels)).replaceAll('\n','<br>')||'&#160;').join('<br>')),
   tickangle:angle});
 }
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
 const sizeByKey=new Map(view?.sizeKeys?.map((key,i)=>[key,view.sizes[i]])??[]);
 if(separate&&!view?.sizeKeys)view?.sizes?.forEach((size,i)=>{if(size&&allPanels[i])sizeByKey.set(allPanels[i].sizeKey,size);});
 function persist(){
  const sizes=[...sizeByKey.entries()];
  onView?.({sharedRange,panels:cards.map(card=>({...card.ranges})),sizes:sizes.map(([,size])=>size),sizeKeys:sizes.map(([key])=>key)});
 }
 const cards=panels.map((panel,i)=>{
  const card=node('section'),plot=node('div');
  const title=panel.length===1&&panel[0].name?panel[0].name:'Time Series Plot';
  card.className='pp-time-series-card';plot.setAttribute('aria-label',title===panel[0]?.name?title+' time series':title);
  const item={panels:panel,card,plot,ranges:{...view?.panels?.[i]},attached:false,size:sizeByKey.get(panel[0]?.sizeKey)??null};
  if(separate){
   const canvas=node('div');
   const sizing=createChartSizingView(document,canvas,(_id,size)=>{
    item.size=size;
    const key=panel[0].sizeKey;
    sizeByKey.delete(key);
    if(size)sizeByKey.set(key,size);
    if(sizeByKey.size>72)sizeByKey.delete(sizeByKey.keys().next().value);
    persist();
   },{label:'Resize '+title+' chart'});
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
  if(options.scale==='percent-range'&&[...seriesRanges.values()].some(([min,max])=>min===max))notes.push('Constant measurements are shown at 0% because their range is zero.');
  warning.textContent=notes.join(' ');warning.hidden=!notes.length;
 }
 const commonScales=sharedPanelScales(data,graph);
 const seriesRanges=options.scale==='percent-range'?measurementRanges(data.result.traces):new Map();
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
    const {traces,layout}=makeFigure(data,graph,card.panels,{width:plotWidth,height:plotHeight,ranges:card.ranges,sharedRange,visible:next,commonScales,seriesRanges});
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
     {width,height,ranges:cards.length===1?cards[0].ranges:{},sharedRange,visible:new Map(),commonScales,seriesRanges});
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
