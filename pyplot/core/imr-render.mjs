import {IMR_RULES} from './imr.mjs';
import {normalizeImrStyle} from './imr-style.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickAngle,plotlyLegendOptions,showChartLegend,tickText} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const label=panel=>panel.measurement+(panel.group?' · '+panel.group:'');
const finite=Number.isFinite;

export function imrSourceRows(stage,index,chart,span,signal){
 const start=signal?.start??index,end=signal?.end??index;
 return stage.points.slice(Math.max(0,start-(chart==='mr'?span-1:0)),end+1).map(point=>point.row);
}

const coreColumns=[
 ['Measurement','text'],['Stream','text'],['Stage','text'],['Stage number','number'],['Source row','number'],['Observation','number'],['Stamp','text'],
];
const stageColumns=[['Baseline rows','number'],['Baseline ranges','number'],['Ranges omitted by Nelson','number'],
 ['Historical mean used','number'],['Historical sigma used','number'],['Within sigma','number'],['Box-Cox lambda','number'],
 ['Stage start row','number'],['Individuals guide sigma','number'],['Individuals limit status','text'],
 ['Estimated Box-Cox lambda','number'],['Box-Cox approximate 95% lower','number'],['Box-Cox approximate 95% upper','number']];
const pointColumns=[['Included in baseline selection','number'],['Raw measurement','number'],['Individual plotted','number'],['Moving range plotted','number'],
 ['Individuals center','number'],['Individuals LCL','number'],['Individuals UCL','number'],
 ['Moving range center','number'],['Moving range LCL','number'],['Moving range UCL','number'],['MR source rows','text']];
const rules=Array.from({length:8},(_,index)=>['I test '+(index+1),'number'])
 .concat(Array.from({length:4},(_,index)=>['MR test '+(index+1),'number']));
const coreRow=(panel,stage,index,point)=>[panel.measurement,panel.group,stage.label,index+1,point?.row??null,point?.position??null,point?.stamp??null];
const stageRow=stage=>[stage.estimationCount,stage.estimatedRanges,stage.nelsonOmitted,Number(stage.historicalMean),
 Number(stage.historicalSigma),stage.sigma,stage.lambda,stage.startRow,stage.i.scale,
 stage.extendedFallback==='standard'?'Standard limits fallback':stage.extendedFallback==='unavailable'?'Limits unavailable':null,
 stage.boxCoxFit?.estimate??null,stage.boxCoxFit?.lower??null,stage.boxCoxFit?.upper??null];
const pointRow=(stage,point,index,options)=>[Number(point.estimate),point.raw,point.value,point.range,
 stage.i.center,stage.i.lower,stage.i.upper,stage.mr.center,stage.mr.lower,stage.mr.upper,
 point.range===null?null:imrSourceRows(stage,index,'mr',options.span).join(' ')];
const ruleFlags=(signals,configured,total,available)=>Array.from({length:total},(_,index)=>
 available&&configured.some(rule=>rule.id===index+1)?Number(signals.some(rule=>rule.id===index+1)):null);

function* imrRows(data,{part='points',signals=false}={}){
 const {options}=data.request;
 for(const panel of data.result.panels)for(const [phase,stage] of panel.stages.entries()){
  if(part==='stages'){yield [...coreRow(panel,stage,phase),...stageRow(stage)];continue;}
  for(const [index,point] of stage.points.entries()){
   if(signals&&!point.iSignals.length&&!point.mrSignals.length)continue;
   yield [...coreRow(panel,stage,phase,point),...stageRow(stage),...pointRow(stage,point,index,options),
    ...ruleFlags(point.iSignals,options.individualRules,8,point.value!==null&&stage.i.scale>0)
     .map((flag,index)=>options.extended!=='off'&&index>0?null:flag),
    ...ruleFlags(point.mrSignals,options.rangeRules,4,point.range!==null&&stage.mr.scale>0)];
  }
 }
}
const columnsFor=part=>part==='stages'?[...coreColumns,...stageColumns]:[...coreColumns,...stageColumns,...pointColumns,...rules];
export function imrCsv(data,signals=false){
 const encode=row=>row.map(barCsvCell).join(',')+'\r\n';
 return [encode(columnsFor('points').map(([name])=>name)),...Array.from(imrRows(data,{signals}),encode)];
}

export function imrWorksheet(data,part){
 const {datasetId,version}=data.request.source;
 return {name:part==='stages'?'I-MR stage estimates':part==='signals'?'I-MR signals':'I-MR point statistics',
  columns:columnsFor(part).map(([name,type])=>({name,type})),
  rows:Array.from(imrRows(data,{part,signals:part==='signals'})),
  source:{kind:'derived',parentDatasetId:datasetId,parentVersion:version}};
}

function domainFor(panels,key){
 let min=Infinity,max=-Infinity;
 const update=value=>{if(finite(value)){min=Math.min(min,value);max=Math.max(max,value);}};
 for(const panel of panels)for(const stage of panel.stages){
  for(const value of [stage[key].lower,stage[key].upper,stage[key].center])update(value);
  for(const point of stage.points)update(point[key==='i'?'value':'range']);
 }
 if(!finite(min))return undefined;
 const padding=(max-min||Math.abs(max)||1)*.06;
 return [key==='mr'?Math.max(0,min-padding):min-padding,max+padding];
}

function displayedStages(panel,last){
 const maximum=panel.stages.at(-1)?.points.at(-1)?.position??0;
 const minimum=last?Math.max(1,maximum-last+1):1;
 return panel.stages.map((stage,index)=>({...stage,index,shown:stage.points.filter(point=>point.position>=minimum)}))
  .filter(stage=>stage.shown.length);
}

export function imrFigure(data,graph,width,height,selection=null,chart=null){
 const {options}=data.request;
 const style=normalizeImrStyle(graph.formatting?.imr??{}),format=adaptiveFormat(graph);
 const panels=data.result.panels;
 const panel=panels[Math.min(style.stream,panels.length-1)];
 if(!panel)return null;
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const [primary,secondary]=template.layout.colorway;
 const stages=displayedStages(panel,options.last);
 const small=width<660,side=!chart&&style.layout==='side'&&!small;
 const keys=chart?[chart]:style.layout==='individual'?['i']:style.layout==='range'?['mr']:['i','mr'];
 const one=keys.length===1,heightNeeded=one?345:side?390:570;
 const exactHeight=height??heightNeeded;
 const color={i:style.individualColor||primary,mr:style.rangeColor||secondary,signal:style.signalColor||'#c63a45',
  center:style.centerColor||template.layout.font.color,limit:style.limitColor||'#a54b49',stage:style.stageColor||'#8193a3'};
 const lastPoint=stages.at(-1)?.shown.at(-1);
 const latestAlarm=lastPoint&&keys.some(key=>lastPoint[key==='i'?'iSignals':'mrSignals'].length);
 const chartTitle=chart==='i'?'Individuals Chart':chart==='mr'?'Moving Range Chart':'I-MR Chart';
 const title=escape(graph.title&&chart?graph.title+' · '+chartTitle:graph.title||chartTitle+' · '+label(panel));
 const layout={template,width,height:exactHeight,showlegend:showChartLegend(graph,2),
  legend:plotlyLegendOptions(graph,width,[{label:'Observations'},{label:'Signals'}]),
  title:{text:title+(style.subtitle?'<br><sup>'+escape(style.subtitle)+'</sup>':'')},
  margin:{l:76,r:108,t:86,b:style.footnote?89:67},hovermode:'x unified',hoversubplots:'axis',
  annotations:[],shapes:[],uirevision:'imr-'+style.stream+'-'+style.layout,
  ...(style.alert&&latestAlarm?{plot_bgcolor:'rgba(217,120,95,0.22)'}:{})};
 const traces=[];
 const bounds=graph.formatting?.axisBounds;
 const allShown=stages.flatMap(stage=>stage.shown);
 const tickStep=Math.max(1,Math.ceil(allShown.length/Math.max(2,Math.floor(width/(side?125:90)))));
 const tickPoints=allShown.filter((point,index)=>index%tickStep===0);
 const stamps=tickPoints.map(point=>point.stamp||String(point.position));
 const stampAngle=graph.formatting?.horizontalTickAngle===null||graph.formatting?.horizontalTickAngle===undefined?-categoryTickAngle(stamps,side?width/(2*stamps.length):width/stamps.length):-graph.formatting.horizontalTickAngle;
 const xRange=[stages[0]?.shown[0]?.position-.5||.5,(lastPoint?.position??1)+.5];
 const linkedPanels=style.sharedY?panels.filter(item=>item.unit===panel.unit&&(!panel.stages.some(stage=>stage.lambda!==null)||
   item.columnId===panel.columnId&&item.stages.every(stage=>stage.lambda===panel.stages[0].lambda))):[];
 const axisLabel=graph.horizontalLabel||(data.result.stampLabels.length?data.result.stampLabels.join(' / '):'Observation');
 for(const [slot,key] of keys.entries()){
  const tail=slot===0?'':'2',x=side?'x'+tail:'x',y='y'+tail;
  const xDomain=side?(slot===0?[0,.44]:[.56,1]):[0,1];
  const yDomain=one||side?[0,1]:slot===0?[.57,1]:[0,.43];
  const plottedKey=key==='i'?'value':'range',signalKey=key==='i'?'iSignals':'mrSignals';
  const mode=style.connect&&style.markers?'lines+markers':style.connect?'lines':'markers';
  const titleY=key==='i'?(graph.verticalLabel||panel.measurement):style.rangeLabel||'Moving range';
  const transformed=panel.stages.some(stage=>stage.lambda!==null);
  const xSettings={...plotlyBounds(bounds?.x,xRange),domain:xDomain,anchor:side?y:one?'y':'y2',
   title:{text:escape(axisLabel)},showgrid:graph.formatting?.verticalGrid??graph.grid,
   ...(data.result.stampLabels.length?{tickmode:'array',tickvals:tickPoints.map(point=>point.position),ticktext:stamps.map(escape),tickangle:stampAngle}:{})};
  if(side&&slot)xSettings.matches='x';
  layout['xaxis'+(side?tail:'')]={...xSettings,...axisTickStyle(xSettings,width*(xDomain[1]-xDomain[0]),format)};
  const yAxis={...plotlyBounds(bounds?.[key==='i'?'y':'secondary'],linkedPanels.length?domainFor(linkedPanels,key):undefined),
   domain:yDomain,anchor:x,title:{text:axisUnit(escape(titleY+(transformed?' (Box-Cox)':panel.unit?' ('+panel.unit+')':'')),format,true,escape)},
   showgrid:graph.formatting?.horizontalGrid??graph.grid,zeroline:false};
  layout['yaxis'+tail]={...yAxis,...axisTickStyle(yAxis,exactHeight*(yDomain[1]-yDomain[0]),format,true)};
  if(!one)layout.annotations.push({xref:'paper',yref:'paper',x:xDomain[0],y:yDomain[1],xanchor:'left',yanchor:'bottom',
   text:key==='i'?'Individuals':'Moving Range',showarrow:false,yshift:7});
  const guide=(start,end,value,stroke,dash,width=style.guideWidth)=>layout.shapes.push({type:'line',xref:x,yref:y,x0:start,x1:end,
   y0:value,y1:value,line:{color:stroke,dash,width}});
  for(const [phase,stage] of stages.entries()){
   const start=stage.shown[0].position-.5,end=stage.shown.at(-1).position+.5;
   const limit=stage[key],bound=options[key==='i'?'individualBounds':'rangeBounds'];
   const low=limit.lower!==null&&bound.lower!==null&&limit.lower<bound.lower?bound.lower:limit.lower;
   const high=limit.upper!==null&&bound.upper!==null&&limit.upper>bound.upper?bound.upper:limit.upper;
   const lines=[];
   if(style.center&&limit.center!==null)lines.push(['CL',limit.center,color.center,style.centerDash]);
   if(style.limits&&low!==null&&high!==null){
    lines.push([low===limit.lower?'LCL':'LB',low,color.limit,style.limitDash],[high===limit.upper?'UCL':'UB',high,color.limit,style.limitDash]);
    if(style.shade&&low<high)layout.shapes.push({type:'rect',xref:x,yref:y,x0:start,x1:end,y0:low,y1:high,
     fillcolor:color[key],opacity:.09,line:{width:0},layer:'below'});
   }
   for(const [name,value,stroke,dash] of lines){
    guide(start,end,value,stroke,dash);
    if(style.labels&&(options.allStageLabels||phase===stages.length-1))layout.annotations.push({xref:x,yref:y,x:end,y:value,
     text:name+' '+tickText(value,format,n=>String(Number(n.toFixed(2)))),showarrow:false,xanchor:phase===stages.length-1?'left':'right',font:{color:stroke,size:10}});
   }
   if(limit.scale!==null&&limit.scale>0)for(const k of options.sigmaGuides)for(const sign of [-1,1]){
    const value=limit.center+sign*k*limit.scale;
    if(key==='i'||value>=0)guide(start,end,value,color.stage,'dot');
   }
   if(options.stageColumnId&&style.stages){
    if(phase)layout.shapes.push({type:'line',xref:x,yref:y+' domain',x0:start,x1:start,y0:0,y1:1,line:{color:color.stage,dash:style.stageDash}});
    layout.annotations.push({xref:x,yref:y+' domain',x:(start+end)/2,y:1,text:escape(stage.label),showarrow:false,
     yanchor:'top',font:{size:10,color:color.stage}});
   }
   const points=stage.shown;
   const hover=point=>[stage.index,point.position-stage.points[0].position,'Row '+point.row+(point.stamp?' · '+escape(point.stamp):''),
    point[signalKey].length?'Tests '+point[signalKey].map(test=>test.id).join(', '):''];
   const xValues=points.map(point=>point.position),values=points.map(point=>point[plottedKey]);
   traces.push({type:points.length>6000?'scattergl':'scatter',mode,connectgaps:false,xaxis:x,yaxis:y,x:xValues,y:values,
    name:key==='i'?'Individual value':'Moving range',legendgroup:key,showlegend:phase===0,opacity:style.opacity,
    line:{color:color[key],width:graph.overrides.lineWidth??style.lineWidth},marker:{color:color[key],size:graph.overrides.markerSize??style.markerSize,opacity:style.markers?1:0},
    customdata:points.map(hover),meta:key,hovertemplate:'%{customdata[2]}<br>%{y:.6g}<extra>%{fullData.name}</extra>'});
   const flagged=points.filter(point=>point[signalKey].length);
   if(flagged.length)traces.push({type:'scatter',mode:flagged.length<=100?'markers+text':'markers',xaxis:x,yaxis:y,
    x:flagged.map(point=>point.position),y:flagged.map(point=>point[plottedKey]),customdata:flagged.map(hover),meta:key,
    text:flagged.map(point=>String(point[signalKey][0].id)),textposition:'top center',textfont:{color:color.signal},
    name:'Special-cause signal',legendgroup:'signals',showlegend:!traces.some(trace=>trace.legendgroup==='signals'),
    marker:{color:color.signal,size:style.markerSize+3,symbol:'diamond'},
    hovertemplate:'%{customdata[2]}<br>%{y:.6g}<br>%{customdata[3]}<extra>Signal</extra>'});
   const selected=selection&&stage.index===selection.stageIndex?points.find(point=>point.position===selection.position):null;
   if(selected&&selected[plottedKey]!==null)traces.push({type:'scatter',mode:'markers',xaxis:x,yaxis:y,
    x:[selected.position],y:[selected[plottedKey]],showlegend:false,hoverinfo:'skip',
    marker:{symbol:'circle-open',color:color.signal,size:style.markerSize+9,line:{width:2}}});
  }
  if(key==='i')for(const [name,value] of [['Target',style.target],['LSL',style.lsl],['USL',style.usl]]){
   if(value===null)continue;
   guide(...xRange,value,template.layout.font.color,'dashdot');
   layout.annotations.push({xref:x,yref:y,x:xRange[0],y:value,text:name,showarrow:false,xanchor:'left',yanchor:'bottom'});
  }
  if(style.event!==null){
   layout.shapes.push({type:'line',xref:x,yref:y+' domain',x0:style.event,x1:style.event,y0:0,y1:1,line:{color:color.stage,dash:'dash'}});
   if(style.eventLabel)layout.annotations.push({xref:x,yref:y+' domain',x:style.event,y:0,text:escape(style.eventLabel),showarrow:false,yanchor:'bottom'});
  }
 }
 if(style.footnote)layout.annotations.push({xref:'paper',yref:'paper',x:0,y:0,yshift:-63,text:escape(style.footnote),showarrow:false,xanchor:'left'});
 return {traces,layout,panel};
}

export function renderImr(document,host,data,graph,loadRenderer,{onReady,onError,onRows,onStore,onStream}){
 const node=(tag,label)=>{const element=document.createElement(tag);if(label!=null)element.textContent=label;return element;};
 const wrapper=node('section'),toolbar=node('div'),details=node('section'),report=node('section'),status=node('p');
 wrapper.className='pp-imr-result';toolbar.className='pp-imr-toolbar';
 status.setAttribute('role','status');status.className='pp-imr-status';
 details.setAttribute('aria-label','Selected observation');details.setAttribute('aria-live','polite');
 const style=normalizeImrStyle(graph.formatting?.imr??{});
 const separate=style.layout==='separate';
 const plots=(separate?['i','mr']:[null]).map(key=>{
  const plot=node('div');
  plot.className='pp-imr-canvas';plot.dataset.ppChartFrame='';
  plot.setAttribute('role','region');
  plot.setAttribute('aria-label',key==='i'?'Individuals chart':key==='mr'?'Moving Range chart':'Individuals and Moving Range charts');
  return {key,plot};
 });
 const activeIndex=Math.min(style.stream,data.result.panels.length-1);
 const panel=data.result.panels[activeIndex];
 if(!panel){
  const empty=node('p','No worksheet observations match the selected rows.');
  host.append(empty);return {dispose(){empty.remove();}};
 }
 if(data.result.panels.length>1&&onStream){
  const select=node('select');select.setAttribute('aria-label','View measurement and stream');
  select.append(...data.result.panels.map((item,index)=>new document.defaultView.Option(label(item),index,false,index===activeIndex)));
  select.addEventListener('change',()=>onStream(Number(select.value)));
  toolbar.append(select);
 }
 if(onStore){
  const format=node('select');format.setAttribute('aria-label','I-MR worksheet output');
  format.append(...[['points','Point statistics'],['stages','Stage estimates'],['signals','Signal rows']].map(([id,label])=>new document.defaultView.Option(label,id)));
  const output=node('button','Store in worksheet');output.type='button';
  output.addEventListener('click',async()=>{
   output.disabled=true;
   try{await onStore(format.value);status.textContent='I-MR results stored in a new worksheet.';}
   catch(error){status.textContent=error.message;}
   finally{output.disabled=false;}
  });
  toolbar.append(format,output);
 }
 const num=value=>value===null?'Unavailable':tickText(value,adaptiveFormat(graph),n=>String(Number(n.toFixed(2))));
 const stageReport=node('details'),stageSummary=node('summary','Stage estimates and control limits');
 const stagesTable=node('table'),thead=node('thead'),head=node('tr');
 const showLambdaInterval=panel.stages.some(stage=>stage.boxCoxFit!==null);
 const headings=['Stage','Start row','Baseline rows','Baseline ranges','Nelson omissions','Mean source','Sigma source',
  'Within σ','Individuals guide σ','λ'];
 if(showLambdaInterval)headings.push('Estimated λ','Approximate 95% λ interval');
 for(const heading of [...headings,'I CL','I LCL','I UCL','MR CL','MR LCL','MR UCL'])
  head.append(node('th',heading));
 thead.append(head);stagesTable.append(thead);
 const tbody=node('tbody');
 for(const stage of panel.stages){
  const row=node('tr');
  const {boxCoxFit}=stage;
  const lambdaInterval=boxCoxFit?.lower!=null?num(boxCoxFit.lower)+' to '+num(boxCoxFit.upper):'Unavailable';
  row.append(...[stage.label,stage.startRow,stage.estimationCount,stage.estimatedRanges,stage.nelsonOmitted,
   stage.historicalMean?'Historical':'Estimated',stage.historicalSigma?'Historical':'Estimated',num(stage.sigma),num(stage.i.scale),num(stage.lambda),
   ...(showLambdaInterval?[num(boxCoxFit?.estimate??null),lambdaInterval]:[]),
   num(stage.i.center),num(stage.i.lower),num(stage.i.upper),num(stage.mr.center),num(stage.mr.lower),num(stage.mr.upper)]
   .map(value=>node('td',value)));
  tbody.append(row);
 }
 stagesTable.append(tbody);stageReport.append(stageSummary,stagesTable);
 if(panel.stages.some(stage=>stage.estimationCount<100&&!stage.historicalSigma))
  report.append(node('p','An estimated stage has fewer than 100 baseline observations. Its limits are preliminary.'));
 if(panel.stages.some(stage=>stage.sigma===null))
  report.append(node('p','At least one stage has too few valid moving ranges to estimate control limits.'));
 if(panel.stages.some(stage=>stage.sigma===0))
  report.append(node('p','An estimated stage has zero short-term variation. Run and zone rules are unavailable for that stage.'));
 const fallback=panel.stages.filter(stage=>stage.extendedFallback);
 if(fallback.length){
  const warning=node('div');
  warning.setAttribute('role','status');
  warning.append(node('p','Extended limits could not be calculated for these stages.'));
  const list=node('ul');
  for(const stage of fallback){
   const detail=stage.extendedFallback==='standard'?'Showing standard Individuals limits.':'Individuals limits are unavailable.';
   list.append(node('li',stage.label+' (worksheet row '+stage.startRow+'). '+detail));
  }
  warning.append(list);wrapper.append(warning);
 }
 report.append(stageReport);
 const signals=[];
 for(const [stageIndex,stage] of panel.stages.entries())for(const [index,point] of stage.points.entries()){
  for(const [chart,key] of [['i','iSignals'],['mr','mrSignals']])if(point[key].length)signals.push({stageIndex,index,chart,point});
 }
 let selected=null,library=null,disposed=false,drawing=false,pending=false,stopResize,attached=false,actualWidth,actualHeight;
 function selectPoint(stageIndex,index,chart){
  const stage=panel.stages[stageIndex],point=stage?.points[index];
  if(!point)return;
  selected={stageIndex,index,chart,position:point.position};
  const flags=point[chart==='i'?'iSignals':'mrSignals'];
  const title=node('h4',(chart==='i'?'Individual value':'Moving range')+' · Observation '+point.position);
  const readout=node('p',stage.label+' · '+num(point[chart==='i'?'value':'range'])+(point.stamp?' · '+point.stamp:''));
  const rows=node('div');rows.className='pp-imr-toolbar';
  const rowButton=row=>{
   const button=node('button','Worksheet row '+row);button.type='button';
   button.addEventListener('click',()=>onRows?.({...data.request.source,columnId:panel.columnId},row));
   return button;
  };
  if(onRows)rows.append(...imrSourceRows(stage,index,chart,data.request.options.span).map(rowButton));
  const ruleList=node('ul');
  for(const flag of flags){
   const item=node('li','Test '+flag.id+' · '+IMR_RULES[flag.id-1]);
   if(onRows){
    const related=node('details');related.append(node('summary','Contributing rows'),...imrSourceRows(stage,index,chart,data.request.options.span,flag).map(rowButton));item.append(related);
   }
   ruleList.append(item);
  }
  details.replaceChildren(title,readout,rows,ruleList);
  void draw(true);
 }
 if(data.request.options.testReport){
  const findings=node('details'),summary=node('summary','Special-cause signals · '+signals.length);
  const list=node('ol'),pageSize=50;
  const previous=node('button','Previous signals'),next=node('button','Next signals'),position=node('span');
  let offset=0;
  const refresh=()=>{
   list.replaceChildren(...signals.slice(offset,offset+pageSize).map(({stageIndex,index,chart,point})=>{
    const item=node('li'),button=node('button',(chart==='i'?'I':'MR')+' · Row '+point.row+' · Tests '+point[chart==='i'?'iSignals':'mrSignals'].map(signal=>signal.id).join(', '));
    button.type='button';button.addEventListener('click',()=>selectPoint(stageIndex,index,chart));item.append(button);return item;
   }));
   previous.disabled=offset===0;next.disabled=offset+pageSize>=signals.length;
   position.textContent=signals.length?(offset+1)+'–'+Math.min(offset+pageSize,signals.length)+' of '+signals.length:'No rule failures.';
  };
  previous.type=next.type='button';
  previous.addEventListener('click',()=>{offset-=pageSize;refresh();});
  next.addEventListener('click',()=>{offset+=pageSize;refresh();});
  findings.append(summary,position,list,previous,next);refresh();report.append(findings);
 }
 wrapper.prepend(toolbar);wrapper.append(...plots.map(({plot})=>plot),status,details,report);host.append(wrapper);
 const purge=()=>plots.forEach(({plot})=>library?.purge(plot));
 async function draw(force=false){
  if(!library||disposed)return;
  if(drawing){pending=true;return;}
  const width=Math.max(240,Math.min(2400,wrapper.clientWidth||820)),height=chartHeight(host);
  if(!force&&actualWidth===width&&actualHeight===height)return;
  actualWidth=width;actualHeight=height;drawing=true;
  try{
   for(const {key,plot} of plots){
    const figure=imrFigure(data,graph,width,height,selected,key);
    const filename=key==='i'?'individuals-chart':'moving-range-chart';
    await library.react(plot,figure.traces,figure.layout,{displayModeBar:true,displaylogo:false,scrollZoom:false,responsive:false,
     ...(key?{toImageButtonOptions:{filename}}:{})});
    if(disposed)return;
   }
   if(!attached){
    attached=true;
    for(const {plot} of plots)plot.on('plotly_click',event=>{
     const point=event.points.find(item=>Array.isArray(item.customdata));
     if(point)selectPoint(point.customdata[0],point.customdata[1],point.data.meta);
    });
   }
   onReady?.();
  }catch(error){if(!disposed){status.textContent='I-MR Chart could not be drawn.';onError?.(error);}}
  finally{drawing=false;if(disposed)purge();else if(pending){pending=false;void draw(true);}}
 }
 loadRenderer({webgl:Boolean(panel.stages.some(stage=>stage.points.length>6000))}).then(renderer=>{
  if(disposed)return;
  library=renderer;void draw();stopResize=observeChartSize(wrapper,()=>void draw());
 }).catch(error=>{if(!disposed)onError?.(error);});
 return {
  dispose(){disposed=true;stopResize?.();if(!drawing)purge();wrapper.remove();},
  async image(format){
   if(!library||drawing||disposed)throw new Error('Wait for the chart to finish drawing.');
   if(!separate)return library.toImage(plots[0].plot,{format});
   const {traces,layout}=imrFigure(data,graph,actualWidth,actualHeight,selected);
   return library.toImage({data:traces,layout},{format});
  },
 };
}
