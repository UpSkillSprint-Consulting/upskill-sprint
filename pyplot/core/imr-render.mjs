import {pictureButton} from './light-picture.mjs';
import {RUN_CHART} from './run-chart.mjs';
import {runChartRows,runPointColumns,runSummaryColumns,renderRunChartReport} from './run-chart-report.mjs';
import {MEDIAN_R,XBAR_S,subgroupLocationName,subgroupStatisticName,controlChartName,isPagedControlChart,isSubgroupChart} from './xbar-r.mjs';
import {C_CHART,NP_CHART,P_CHART,isBinomialChart,isDefectChart,isSizedDefectChart,pChartDisplayBoundError} from './c-chart.mjs';
import {IMR_RULES,imrRowRanges} from './imr.mjs';
import {IMR_SAVED_ZOOM_LIMIT,NP_DIAGNOSTIC_BASELINES,imrZoomChanges,normalizeImrStyle,normalizeNpDiagnosticBaseline} from './imr-style.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickAngle,plotlyLegendOptions,showChartLegend,tickText} from './adaptive-chart-format.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {createPlotlyThemeTemplate,markColor} from './plotly-theme-adapter.mjs';
import {P_DIAGNOSTIC_PLOT_METHODS,U_DIAGNOSTIC_PERCENTAGES,U_DIAGNOSTIC_TICKS,pChartDiagnostic,pDiagnosticPlotScore} from './u-chart-diagnostic.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const label=panel=>panel.measurement+(panel.group?' · '+panel.group:'');
const finite=Number.isFinite;

function controlChartFormat(graph){
 const format=adaptiveFormat(graph);
 return {...format,decimals:Math.min(format.decimals??2,2)};
}

function controlChartNumber(value,format){
 if(value===null)return 'Unavailable';
 const magnitude=Math.abs(value);
 if(magnitude>=1e7||magnitude>0&&magnitude<.5*10**-format.decimals)
  return value.toExponential(format.decimals);
 return tickText(value,{...format,decimals:Number.isInteger(value)?0:format.decimals});
}

function chartValue(value,format,percent){
 return percent&&value!==null?controlChartNumber(value*100,format)+'%':controlChartNumber(value,format);
}

export function imrSourceRows(stage,index,chart,span,signal){
 const start=signal?.start??index,end=signal?.end??index;
 if(stage.points[index]?.members)
  return [...new Set(stage.points.slice(start,end+1).flatMap(point=>point.members.map(member=>member.row)))];
 const points=stage.points.slice(Math.max(0,start-(chart==='mr'?span-1:0)),end+1);
 return (signal?.skipMissing?points.filter(point=>point.value!==null):points).map(point=>point.row);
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
const subgroupColumns=[['Subgroup','text'],['Subgroup size','number'],['Worksheet rows','text'],
 ['Minimum source','text'],['Maximum source','text']];
const rules=Array.from({length:8},(_,index)=>['I test '+(index+1),'number'])
 .concat(Array.from({length:4},(_,index)=>['MR test '+(index+1),'number']));
const countStageColumns=[['Baseline samples','number'],['Historical mean used','number'],['Stage start row','number'],
 ['Center line','number'],['LCL','number'],['UCL','number']];
const countPointColumns=[['Included in baseline selection','number'],['Defects plotted','number'],
 ...Array.from({length:4},(_,index)=>['Test '+(index+1),'number'])];
const rateStageColumns=[['Baseline samples','number'],['Historical rate used','number'],['Stage start row','number'],
 ['Center line','number'],['Baseline defects','number'],['Baseline exposure','number'],
 ['Observed / expected variation (%)','number'],['Diagnostic lower limit (%)','number'],
 ['Diagnostic upper limit (%)','number'],['Diagnostic decision','text']];
const ratePointColumns=[['Included in baseline selection','number'],['Defect count','number'],['Subgroup size','number'],
 ['Defects per unit','number'],['LCL','number'],['UCL','number'],['Point sigma','number']];
const coreRow=(panel,stage,index,point)=>[panel.measurement,panel.group,stage.label,index+1,point?.row??null,point?.position??null,point?.stamp??null];
const stageRow=(stage,subgroup,sChart)=>[stage.estimationCount,stage.estimatedRanges,...(sChart?[]:[stage.nelsonOmitted]),Number(stage.historicalMean),
 Number(stage.historicalSigma),stage.sigma,stage.lambda,stage.startRow,subgroup?stage.guideSigma:stage.i.scale,
 stage.extendedFallback==='standard'?'Standard limits fallback':stage.extendedFallback==='unavailable'?'Limits unavailable':null,
 stage.boxCoxFit?.estimate??null,stage.boxCoxFit?.lower??null,stage.boxCoxFit?.upper??null];
const pointRow=(stage,point,index,options)=>[Number(point.estimate),point.raw,point.value,point.range,
 (point.i??stage.i).center,(point.i??stage.i).lower,(point.i??stage.i).upper,
 (point.mr??stage.mr).center,(point.mr??stage.mr).lower,(point.mr??stage.mr).upper,
 point.range===null?null:imrSourceRows(stage,index,'mr',options.span).join(' ')];
function subgroupRow(point){
 const members=point.members;
 let low=null,high=null;
 for(const member of members){
  if(!low||member.value<low.value)low=member;
  if(!high||member.value>high.value)high=member;
 }
 const memberLabel=member=>member?member.name+' · row '+member.row:null;
 return [point.subgroup,point.n,[...new Set(members.map(member=>member.row))].join(' '),memberLabel(low),memberLabel(high)];
}
const ruleFlags=(signals,configured,total,value,limits)=>Array.from({length:total},(_,index)=>
 value!==null&&configured.some(rule=>rule.id===index+1)&&
 (limits.scale>0||index===0&&limits.lower!==null&&limits.upper!==null)?
  Number(signals.some(rule=>rule.id===index+1)):null);

function* imrRows(data,{part='points',signals=false}={}){
 const {options,method}=data.request,subgroup=isSubgroupChart(method),sChart=method===XBAR_S;
 if(method===RUN_CHART){yield* runChartRows(data,part==='stages'||signals);return;}
 for(const panel of data.result.panels)for(const [phase,stage] of panel.stages.entries()){
  if(isDefectChart(method)){
   const rate=isSizedDefectChart(method);
   const values=[stage.estimationCount,Number(stage.historicalMean),stage.startRow,stage.i.center,
    ...(rate?[stage.totalDefects,stage.totalExposure,stage.diagnostic?.ratio??null,
     stage.diagnostic?.lower??null,stage.diagnostic?.upper??null,stage.diagnostic?.decision??null]:[stage.i.lower,stage.i.upper])];
   if(part==='stages')yield [...coreRow(panel,stage,phase),...values];
   else for(const point of stage.points){
    if(signals&&!point.iSignals.length)continue;
    const flags=Array.from({length:4},(_,index)=>point.value!==null&&stage.i.center!==null&&
     options.individualRules.some(rule=>rule.id===index+1)?Number(point.iSignals.some(rule=>rule.id===index+1)):null);
    const measured=rate?[point.raw,point.exposure,point.value,point.i.lower,point.i.upper,point.i.scale,...(method===NP_CHART?[point.i.center]:[])]:[point.value];
    yield [...coreRow(panel,stage,phase,point),...values,Number(point.estimate&&point.value!==null),...measured,...flags];
   }
   continue;
  }
  if(part==='stages'){yield [...coreRow(panel,stage,phase),...stageRow(stage,subgroup,sChart)];continue;}
  for(const [index,point] of stage.points.entries()){
   if(signals&&!point.iSignals.length&&!point.mrSignals.length)continue;
   yield [...coreRow(panel,stage,phase,point),...stageRow(stage,subgroup,sChart),...pointRow(stage,point,index,options),
    ...(subgroup?subgroupRow(point):[]),
    ...ruleFlags(point.iSignals,options.individualRules,8,point.value,point.i??stage.i)
     .map((flag,index)=>options.extended!=='off'&&index>0?null:flag),
    ...ruleFlags(point.mrSignals,options.rangeRules,4,point.range,point.mr??stage.mr)];
  }
 }
}
function columnsFor(part,method){
 if(method===RUN_CHART)return part==='stages'?runSummaryColumns:runPointColumns;
 if(isSizedDefectChart(method)){
  const points=[...ratePointColumns,...(method===NP_CHART?[['Point center line','number']]:[]),...countPointColumns.slice(2)];
  const columns=[...coreColumns,...rateStageColumns,...(part==='stages'?[]:points)];
  return isBinomialChart(method)?columns.map(([name,type])=>[({
   'Historical rate used':'Historical proportion used','Baseline defects':'Baseline defectives','Baseline exposure':'Baseline units inspected',
   'Defect count':'Defective count','Defects per unit':method===NP_CHART?'Defective count plotted':'Proportion defective',
   'Center line':method===NP_CHART?'Stage baseline proportion':'Center line',
  })[name]??name,type]):columns;
 }
 if(method===C_CHART)return [...coreColumns,...countStageColumns,...(part==='stages'?[]:countPointColumns)];
 const subgroup=isSubgroupChart(method),sChart=method===XBAR_S,spread=sChart?'S':'Range';
 const points=subgroup?pointColumns.map(([name,type])=>[
  name.replace('Individual plotted',subgroupStatisticName(method)).replace('Individuals',subgroupLocationName(method)).replace('Moving range',spread)
   .replace('MR source rows',spread+' source rows').replace('S plotted','Subgroup standard deviation'),type]):pointColumns;
 const tests=subgroup?rules.map(([label,type])=>[label.replace(/^I test/,subgroupLocationName(method)+' test').replace(/^MR test/,sChart?'S test':'R test'),type]):rules;
 const stage=subgroup?stageColumns.filter(([name])=>!sChart||name!=='Ranges omitted by Nelson').map(([name,type])=>[
  name.replace('Historical mean used',method===MEDIAN_R?'Historical median used':'Historical mean used').replace('Individuals guide sigma','Combined sigma').replace('Individuals limit status',subgroupLocationName(method)+' limit status')
   .replace('Box-Cox approximate 95%','Box-Cox 95%')
   .replace('Baseline rows',sChart?'Baseline observations':'Baseline rows')
   .replace('Baseline ranges',sChart?'Baseline standard deviations':'Baseline ranges'),type]):stageColumns;
 return part==='stages'?[...coreColumns,...stage]:
  [...coreColumns,...stage,...points,...(subgroup?subgroupColumns:[]),...tests];
}
export function imrCsv(data,signals=false){
 const encode=row=>row.map(barCsvCell).join(',')+'\r\n';
 return [encode(columnsFor(data.request.method===RUN_CHART&&signals?'stages':'points',data.request.method).map(([name])=>name)),...Array.from(imrRows(data,{signals}),encode)];
}

export function imrWorksheet(data,part){
 const {datasetId,version}=data.request.source;
 const method=data.request.method,prefix=isDefectChart(method)?controlChartName(method):
  isSubgroupChart(method)?controlChartName(method).replace(' Chart',''):'I-MR';
 return {name:prefix+(part==='stages'?' stage estimates':part==='signals'?' signals':' point statistics'),
  columns:columnsFor(method===RUN_CHART&&part==='signals'?'stages':part,method).map(([name,type])=>({name,type})),
  rows:Array.from(imrRows(data,{part,signals:part==='signals'})),
  source:{kind:'derived',parentDatasetId:datasetId,parentVersion:version}};
}

function domainFor(panels,key,showMeasurements){
 let min=Infinity,max=-Infinity;
 const update=value=>{if(finite(value)){min=Math.min(min,value);max=Math.max(max,value);}};
 for(const panel of panels)for(const stage of panel.stages){
  for(const value of [stage[key].lower,stage[key].upper,stage[key].center])update(value);
  for(const point of stage.points){
   update(point[key==='i'?'value':'range']);
   if(showMeasurements)for(const member of point.members)update(member.value);
   if(point[key])for(const value of [point[key].lower,point[key].center,point[key].upper])update(value);
  }
 }
 if(!finite(min))return undefined;
 const padding=(max-min||Math.abs(max)||1)*.06;
 return [key==='mr'?Math.max(0,min-padding):min-padding,max+padding];
}

function subgroupPages(panel,last,split,count){
 const maximum=panel.stages.at(-1)?.points.at(-1)?.position??0;
 const minimum=last?Math.max(1,maximum-last+1):1;
 const stages=split==='stage'?panel.stages.filter(stage=>stage.points.at(-1).position>=minimum):[];
 const size=split==='count'?Math.max(1,Math.ceil((maximum-minimum+1)/count)):stages.length||1;
 return {
  size,
  at(index){
   if(stages.length){
    const stage=stages[index];
    return {start:Math.max(minimum,stage.points[0].position),end:stage.points.at(-1).position,label:stage.label};
   }
   return {start:split==='count'?minimum+index*count:minimum,
    end:split==='count'?Math.min(maximum,minimum+(index+1)*count-1):maximum};
  },
  indexOf(position){
   if(position<minimum||position>maximum)return -1;
   if(stages.length)return stages.findIndex(stage=>position<=stage.points.at(-1).position);
   return split==='count'?Math.floor((position-minimum)/count):0;
  },
 };
}

function displayedStages(panel,{start,end}){
 return panel.stages.map((stage,index)=>{
  const first=stage.points[0].position;
  const stop=end-first+1;
  return {...stage,index,shown:stop>0?stage.points.slice(Math.max(0,start-first),stop):[]};
 })
  .filter(stage=>stage.shown.length);
}

function subgroupLines(traces,stage,key,x,y,style,color,options,annotate,rate,method,formatted){
 const display=options[key==='i'?'individualBounds':'rangeBounds'];
 const bound=(point,which)=>{
  const fitted=point[key][which],cutoff=display[which];
  if(fitted===null||cutoff===null)return fitted;
  if(isBinomialChart(method)&&(which==='lower'?cutoff>point[key].center:cutoff<point[key].center))return fitted;
  return which==='lower'?Math.max(fitted,cutoff):Math.min(fitted,cutoff);
 };
 const guide=(name,get,stroke,dash,fill=false,width=style.guideWidth)=>{
  const xx=[],yy=[],hover=[];
  const showHover=method===NP_CHART&&name!=='Sigma guide';
  const stageLabel=showHover?escape(stage.label):'';
  const add=(position,value,label)=>{
   xx.push(position);yy.push(value);
   if(showHover)hover.push(stageLabel+' · '+label+': '+formatted(value));
  };
  let previous,lastLabel=name;
  for(const point of stage.shown){
   const value=get(point);
   const label=name==='LCL'&&value!==point[key].lower?'LB':name==='UCL'&&value!==point[key].upper?'UB':name;
   if(value!==previous||!xx.length)add(point.position-.5,value,label);
   if(showHover)add(point.position,value,label);
   previous=value;
   lastLabel=label;
  }
  if(!yy.some(Number.isFinite)&&!fill)return;
  add(stage.shown.at(-1).position+.5,previous,lastLabel);
  traces.push({type:'scatter',mode:'lines',xaxis:x,yaxis:y,x:xx,y:yy,connectgaps:false,
   line:{color:stroke,dash,width,shape:'hv'},name,showlegend:false,
   ...(showHover?{customdata:hover,hovertemplate:'%{customdata}<extra></extra>'}:{hoverinfo:'skip'}),
   ...(fill?{fill:'tonexty',fillcolor:'rgba(68,115,150,0.12)'}:{})});
 };
 const limitColor=which=>rate&&style[which+'LimitColor']||color.limit;
 if(method!==RUN_CHART&&style.limits)for(const [which,name] of [['lower','LCL'],['upper','UCL']]){
  guide(name,point=>bound(point,which),limitColor(which),rate&&style[which+'LimitDash']||style.limitDash,
   which==='upper'&&style.shade,rate?style[which+'LimitWidth']??style.guideWidth:style.guideWidth);
 }
 if(style.center)guide(method===RUN_CHART?'Median':'CL',point=>point[key].center,color.center,style.centerDash);
 for(const k of options.sigmaGuides)for(const sign of [-1,1])guide('Sigma guide',point=>{
  const {center,scale}=point[key],value=center+sign*k*scale;
  return center!==null&&scale>0&&(key==='i'&&!rate||value>=0)&&(value<=(method===NP_CHART?(options.limitsSize??point.exposure):method===P_CHART?1:Infinity))?value:null;
 },color.stage,'dot');
 const point=stage.shown.at(-1);
 if(style.center)annotate(method===RUN_CHART?'Median':'CL',point[key].center,color.center);
 if(method!==RUN_CHART&&style.limits)for(const [which,name,capped] of [['lower','LCL','LB'],['upper','UCL','UB']]){
  const value=bound(point,which);
  annotate(value===point[key][which]?name:capped,value,limitColor(which));
 }
}

export function imrFigure(data,graph,width,height,selection=null,chart=null){
 const {options,method}=data.request,subgroup=isSubgroupChart(method),runChart=method===RUN_CHART;
 const runLabel=options.statistic==='median'?'Subgroup median':'Subgroup mean';
 const sChart=method===XBAR_S,proportion=method===P_CHART,countScale=method===NP_CHART,binomial=isBinomialChart(method),rate=isSizedDefectChart(method),defectChart=isDefectChart(method);
 const firstName=defectChart?controlChartName(method):subgroup?subgroupLocationName(method)+' Chart':'Individuals Chart';
 const spreadName=sChart?'S':subgroup?'Range':'Moving Range',secondName=spreadName+' Chart';
 const spreadLabel=sChart?'Subgroup standard deviation':subgroup?'Subgroup range':'Moving range';
 const style=normalizeImrStyle(graph.formatting?.imr??{}),format=controlChartFormat(graph);
 const percent=proportion&&style.proportionScale!=='proportion';
 const rateLabel=countScale?'Defective count':proportion?(percent?'Percent defective':'Proportion defective'):'Defects per unit';
 const formatted=value=>chartValue(value,format,percent);
 const panels=data.result.panels;
 const panel=panels[Math.min(style.stream,panels.length-1)];
 if(!panel)return null;
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const [primary,secondary]=template.layout.colorway;
 const split=isPagedControlChart(method)?style.split??'off':'off',count=style.splitCount??25;
 const pages=subgroupPages(panel,options.last,split,count);
 const page=Math.min(style.splitPage??0,pages.size-1);
 const stages=displayedStages(panel,pages.at(page));
 const small=width<660,side=!defectChart&&!chart&&style.layout==='side'&&!small;
 const keys=defectChart||runChart?['i']:chart?[chart]:style.layout==='individual'?['i']:style.layout==='range'?['mr']:['i','mr'];
 const one=keys.length===1,heightNeeded=one?345:side?390:570;
 const exactHeight=height??heightNeeded;
 const visible=fallback=>markColor(fallback,template.layout.plot_bgcolor);
 const color={i:style.individualColor||primary,mr:style.rangeColor||secondary,signal:style.signalColor||visible('#c63a45'),
  center:style.centerColor||template.layout.font.color,limit:style.limitColor||visible('#a54b49'),stage:style.stageColor||'#8193a3'};
 const lastPoint=stages.at(-1)?.shown.at(-1);
 const latestAlarm=lastPoint&&keys.some(key=>lastPoint[key==='i'?'iSignals':'mrSignals'].length);
 const chartTitle=chart==='i'?firstName:chart==='mr'?secondName:controlChartName(method);
 const title=escape(graph.title&&chart?graph.title+' · '+chartTitle:graph.title||chartTitle+' · '+label(panel));
 const showMeasurements=(method===MEDIAN_R||runChart)&&options.showSubgroupObservations;
 const legendItems=[{label:'Observations'},{label:'Signals'},...(showMeasurements&&keys.includes('i')?[{label:'Subgroup measurements'}]:[])];
 const layout={template,width,height:exactHeight,showlegend:showChartLegend(graph,legendItems.length),
  legend:plotlyLegendOptions(graph,width,legendItems),
  title:{text:title+(style.subtitle?'<br><sup>'+escape(style.subtitle)+'</sup>':'')},
  margin:{l:76,r:108,t:86,b:style.footnote?89:67},hovermode:'x unified',hoversubplots:'axis',
  annotations:[],shapes:[],uirevision:['imr',style.stream,style.layout,split,count,page].join('-'),
  ...(style.alert&&latestAlarm?{plot_bgcolor:'rgba(217,120,95,0.22)'}:{})};
 const traces=[];
 const bounds=graph.formatting?.axisBounds;
 const allShown=stages.flatMap(stage=>stage.shown);
 const tickStep=Math.max(1,Math.ceil(allShown.length/Math.max(2,Math.floor(width/(side?125:90)))));
 const tickPoints=allShown.filter((point,index)=>index%tickStep===0);
 const stamps=tickPoints.map(point=>point.stamp||String(point.position));
 const stampAngle=graph.formatting?.horizontalTickAngle===null||graph.formatting?.horizontalTickAngle===undefined?-categoryTickAngle(stamps,side?width/(2*stamps.length):width/stamps.length):-graph.formatting.horizontalTickAngle;
 const xRange=[stages[0]?.shown[0]?.position-.5||.5,(lastPoint?.position??1)+.5];
 const linkedPanels=style.sharedY?panels.filter(item=>item.unit===panel.unit&&(!panel.stages.some(stage=>finite(stage.lambda))||
   item.columnId===panel.columnId&&item.stages.every(stage=>stage.lambda===panel.stages[0].lambda))):[];
 const axisLabel=graph.horizontalLabel||(data.result.stampLabels.length?data.result.stampLabels.join(' / '):defectChart?'Sample':'Observation');
 for(const [slot,key] of keys.entries()){
  const tail=slot===0?'':'2',x=side?'x'+tail:'x',y='y'+tail;
  const xDomain=side?(slot===0?[0,.44]:[.56,1]):[0,1];
  const yDomain=one||side?[0,1]:slot===0?[.57,1]:[0,.43];
  const plottedKey=key==='i'?'value':'range',signalKey=key==='i'?'iSignals':'mrSignals';
  const mode=style.connect&&style.markers?'lines+markers':style.connect?'lines':'markers';
  const titleY=key==='i'?(graph.verticalLabel||(rate?rateLabel:defectChart?'Defects per sample':runChart?runLabel:subgroup?subgroupStatisticName(method):panel.measurement)):style.rangeLabel||spreadLabel;
  const transformed=panel.stages.some(stage=>finite(stage.lambda));
  const xSettings={...plotlyBounds(bounds?.x,xRange),domain:xDomain,anchor:side?y:one?'y':'y2',
   title:{text:escape(axisLabel)},showgrid:graph.formatting?.verticalGrid??graph.grid,
   ...(data.result.stampLabels.length?{tickmode:'array',tickvals:tickPoints.map(point=>point.position),ticktext:stamps.map(escape),tickangle:stampAngle}:{})};
  if(side&&slot)xSettings.matches='x';
  layout['xaxis'+(side?tail:'')]={...xSettings,...axisTickStyle(xSettings,width*(xDomain[1]-xDomain[0]),format)};
  const dataDomain=domainFor(linkedPanels.length?linkedPanels:[panel],key,showMeasurements&&key==='i');
  const yAxis={...plotlyBounds(bounds?.[key==='i'?'y':'secondary'],linkedPanels.length?dataDomain:undefined),
   domain:yDomain,anchor:x,title:{text:axisUnit(escape(titleY+(transformed?' (Box-Cox)':panel.unit?' ('+panel.unit+')':'')),format,true,escape)},
   showgrid:graph.formatting?.horizontalGrid??graph.grid,zeroline:false};
  const axisMagnitude=Math.max(0,...(yAxis.range??dataDomain??[]).filter(finite).map(Math.abs));
  const axisScientific=axisMagnitude>=1e7||axisMagnitude>0&&axisMagnitude<10**-format.decimals;
  const yTicks=axisTickStyle(yAxis,exactHeight*(yDomain[1]-yDomain[0]),format,true);
  const [axisMin,axisMax]=yAxis.range?.every(finite)?yAxis.range:dataDomain??[0,1];
  layout['yaxis'+tail]={...yAxis,...yTicks,
   ...((method===C_CHART||countScale)&&!axisScientific?{tick0:0,dtick:Math.max(1,Math.ceil(yTicks.dtick??(axisMax-axisMin)/6))}:{}),
   tickformat:percent?'.'+format.decimals+'~%':(format.grouping==='grouped'&&!axisScientific?',':'')+'.'+
    ((method===C_CHART||countScale)&&!axisScientific?0:format.decimals)+(axisScientific?'~e':'~f')};
  if(!one)layout.annotations.push({xref:'paper',yref:'paper',x:xDomain[0],y:yDomain[1],xanchor:'left',yanchor:'bottom',
   text:key==='i'?(subgroup?subgroupLocationName(method):'Individuals'):spreadName,showarrow:false,yshift:7});
  const guide=(start,end,value,stroke,dash,width=style.guideWidth)=>layout.shapes.push({type:'line',xref:x,yref:y,x0:start,x1:end,
   y0:value,y1:value,line:{color:stroke,dash,width}});
  for(const [phase,stage] of stages.entries()){
   const start=stage.shown[0].position-.5,end=stage.shown.at(-1).position+.5;
   const limitLabels=new Map();
   const annotateLimit=(name,value,stroke)=>{
    if(value===null||!style.labels||(!options.allStageLabels&&phase!==stages.length-1))return;
    const existing=limitLabels.get(value);
    if(existing)existing.names.push(name);
    else limitLabels.set(value,{names:[name],stroke});
   };
   if(subgroup||rate)subgroupLines(traces,stage,key,x,y,style,color,options,annotateLimit,rate,method,formatted);
   else{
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
    annotateLimit(name,value,stroke);
   }
   if(limit.scale!==null&&limit.scale>0)for(const k of options.sigmaGuides)for(const sign of [-1,1]){
    const value=limit.center+sign*k*limit.scale;
    if(!defectChart&&key==='i'||value>=0)guide(start,end,value,color.stage,'dot');
   }
   }
   for(const [value,{names,stroke}] of limitLabels){
    const label=names.join(' / ');
    const displayed=formatted(value);
    layout.annotations.push({xref:x,yref:y,x:end,y:value,text:label+' '+displayed,
     showarrow:false,xanchor:'right',xshift:-5,
     bgcolor:layout.plot_bgcolor??template.layout.plot_bgcolor,borderpad:2,font:{color:stroke,size:10}});
   }
   if(options.stageColumnId&&style.stages){
    if(phase)layout.shapes.push({type:'line',xref:x,yref:y+' domain',x0:start,x1:start,y0:0,y1:1,line:{color:color.stage,dash:style.stageDash}});
    layout.annotations.push({xref:x,yref:y+' domain',x:(start+end)/2,y:1,text:escape(stage.label),showarrow:false,
     yanchor:'top',font:{size:10,color:color.stage}});
   }
   const points=stage.shown;
   const hover=point=>[stage.index,point.position-stage.points[0].position,(subgroup?'Subgroup '+escape(point.subgroup)+' · n='+point.n:defectChart?'Sample '+point.position+' · worksheet row '+point.row:'Row '+point.row)+(point.stamp&&(!subgroup||point.stamp!==point.subgroup)?' · '+escape(point.stamp):''),
    point[signalKey].length?'Tests '+point[signalKey].map(test=>test.id).join(', '):'',formatted(point[plottedKey]),
    rate?(binomial?'Defectives: ':'Defects: ')+controlChartNumber(point.raw,format)+
     (binomial?' · Inspected: ':' · Exposure: ')+controlChartNumber(point.exposure,format)+
     '<br>LCL: '+formatted(point.i.lower)+' · UCL: '+formatted(point.i.upper):''];
   if(showMeasurements&&key==='i'){
    const measurements=points.flatMap(point=>runChart&&point.n<2?[]:point.members.map(member=>({point,member})));
    if(measurements.length)traces.push({type:measurements.length>6000?'scattergl':'scatter',mode:'markers',xaxis:x,yaxis:y,
     x:measurements.map(({point})=>point.position),y:measurements.map(({member})=>member.value),
     customdata:measurements.map(({point,member})=>[stage.index,point.position-stage.points[0].position,
      escape(member.name),member.row,formatted(member.value)]),meta:key,
     name:'Subgroup measurements',legendgroup:'subgroup-measurements',showlegend:!traces.some(trace=>trace.legendgroup==='subgroup-measurements'),
     marker:{color:runChart?style.rangeColor||color.stage:color.i,size:Math.max(3,style.markerSize*.65),opacity:style.opacity*.4},
     hovertemplate:'%{customdata[2]} · row %{customdata[3]}<br>%{customdata[4]}<extra>Measurement</extra>'});
   }
   const xValues=points.map(point=>point.position),values=points.map(point=>point[plottedKey]);
   traces.push({type:points.length>6000?'scattergl':'scatter',mode,connectgaps:false,xaxis:x,yaxis:y,x:xValues,y:values,
    name:key==='i'?(rate?rateLabel:defectChart?'Defects':runChart?runLabel:subgroup?subgroupStatisticName(method):'Individual value'):spreadLabel,legendgroup:key,showlegend:phase===0,opacity:style.opacity,
    line:{color:color[key],width:graph.overrides.lineWidth??style.lineWidth},marker:{color:color[key],size:graph.overrides.markerSize??style.markerSize,opacity:style.markers?1:0},
    customdata:points.map(hover),meta:key,hovertemplate:'%{customdata[2]}<br>%{customdata[4]}'+(rate?'<br>%{customdata[5]}':'')+'<extra>%{fullData.name}</extra>'});
   const flagged=points.filter(point=>point[signalKey].length);
   if(flagged.length)traces.push({type:'scatter',mode:flagged.length<=100?'markers+text':'markers',xaxis:x,yaxis:y,
    x:flagged.map(point=>point.position),y:flagged.map(point=>point[plottedKey]),customdata:flagged.map(hover),meta:key,
    text:flagged.map(point=>String(point[signalKey][0].id)),textposition:'top center',textfont:{color:color.signal},
    name:'Special-cause signal',legendgroup:'signals',showlegend:!traces.some(trace=>trace.legendgroup==='signals'),
    marker:{color:color.signal,size:style.markerSize+3,symbol:'diamond'},
    hovertemplate:'%{customdata[2]}<br>%{customdata[4]}<br>%{customdata[3]}'+(binomial?'<br>%{customdata[5]}':'')+'<extra>Signal</extra>'});
   const selected=selection&&stage.index===selection.stageIndex?points.filter(point=>point[plottedKey]!==null&&
    (selection.run?selection.run.has(point.position):point.position===selection.position)):[];
   if(selected.length)traces.push({type:'scatter',mode:'markers',xaxis:x,yaxis:y,
    x:selected.map(point=>point.position),y:selected.map(point=>point[plottedKey]),showlegend:false,hoverinfo:'skip',
    marker:{symbol:'circle-open',color:color.signal,size:style.markerSize+9,line:{width:2}}});
  }
  if(key==='i')for(const [name,value] of [['Target',style.target],['LSL',style.lsl],['USL',style.usl]]){
   if(value===null)continue;
   guide(...xRange,value,template.layout.font.color,'dashdot');
   layout.annotations.push({xref:x,yref:y,x:xRange[0],y:value,text:name,showarrow:false,xanchor:'left',yanchor:'bottom'});
  }
  if(key==='i')for(const value of style.referenceYs??[])
   guide(...xRange,value,color.stage,'dot');
  for(const value of style.referenceXs??[])
   layout.shapes.push({type:'line',xref:x,yref:y+' domain',x0:value,x1:value,y0:0,y1:1,line:{color:color.stage,dash:'dot'}});
  if(style.event!==null){
   layout.shapes.push({type:'line',xref:x,yref:y+' domain',x0:style.event,x1:style.event,y0:0,y1:1,line:{color:color.stage,dash:'dash'}});
   if(style.eventLabel)layout.annotations.push({xref:x,yref:y+' domain',x:style.event,y:0,text:escape(style.eventLabel),showarrow:false,yanchor:'bottom'});
  }
 }
 if(style.footnote)layout.annotations.push({xref:'paper',yref:'paper',x:0,y:0,yshift:-63,text:escape(style.footnote),showarrow:false,xanchor:'left'});
 return {traces,layout,panel};
}

export function renderImr(document,host,data,graph,loadRenderer,{onReady,onError,onRows,onStore,onStream,onPanelSize,onChartView}){
 const node=(tag,label)=>{const element=document.createElement(tag);if(label!=null)element.textContent=label;return element;};
 const {method}=data.request,subgroup=isSubgroupChart(method),sChart=method===XBAR_S,proportion=method===P_CHART,countScale=method===NP_CHART,binomial=isBinomialChart(method);
 const rate=isSizedDefectChart(method),defectChart=isDefectChart(method),runChart=method===RUN_CHART;
 const paged=isPagedControlChart(method),name=controlChartName(method);
 const firstName=defectChart||runChart?controlChartName(method):subgroup?subgroupLocationName(method)+' chart':'Individuals chart',spreadName=sChart?'S':subgroup?'Range':'Moving Range';
 const secondName=spreadName+' chart';
 const wrapper=node('section'),toolbar=node('div'),details=node('section'),report=node('section'),status=node('p');
 wrapper.className='pp-imr-result';toolbar.className='pp-imr-toolbar';
 status.setAttribute('role','status');status.className='pp-imr-status';
 details.setAttribute('aria-label','Selected observation');details.setAttribute('aria-live','polite');
 const style=normalizeImrStyle(graph.formatting?.imr??{});
 const separate=!defectChart&&!runChart&&style.layout==='separate';
 const plots=(separate?['i','mr']:[null]).map(key=>{
  const plot=node('div');
  plot.className='pp-imr-canvas';plot.dataset.ppChartFrame='';
  plot.setAttribute('role','region');
  plot.setAttribute('aria-label',key==='i'||defectChart||runChart?firstName:key==='mr'?secondName:subgroup?subgroupLocationName(method)+' and '+spreadName+' charts':'Individuals and Moving Range charts');
  return {key,plot,container:plot};
 });
 const activeIndex=Math.min(style.stream,data.result.panels.length-1);
 const panel=data.result.panels[activeIndex];
 if(!panel){
  const empty=node('p','No worksheet observations match the selected rows.');
  host.append(empty);return {dispose(){empty.remove();}};
 }
 const split=paged?style.split??'off':'off',count=style.splitCount??25;
 const pages=subgroupPages(panel,data.request.options.last,split,count);
 let page=Math.min(style.splitPage??0,pages.size-1),zoom=style.zoom??[];
 const zoomId=key=>[style.stream,style.layout,split,split==='count'?count:0,page,key??'pair'].join('/');
 const figureGraph=()=>page===(style.splitPage??0)?graph:{
  ...graph,formatting:{...graph.formatting,imr:{...style,splitPage:page}},
 };
 let updatePaging=()=>{};
 if(split!=='off'){
  const paging=node('div'),previous=node('button','Previous chart page'),next=node('button','Next chart page');
  const position=node('output');
  position.setAttribute('aria-live','polite');
  previous.type=next.type='button';
  updatePaging=()=>{
   const {start,end,label}=pages.at(page);
   previous.disabled=page===0;next.disabled=page===pages.size-1;
   position.textContent='Page '+(page+1)+' of '+pages.size+(label?' · '+label:'')+' · Subgroup positions '+start+'–'+end;
  };
  previous.addEventListener('click',()=>changePage(page-1));
  next.addEventListener('click',()=>changePage(page+1));
  paging.append(previous,position,next);toolbar.append(paging);updatePaging();
 }
 function changePage(next,fromSignal=false){
  if(next<0||next>=pages.size||next===page)return;
  page=next;
  brushed.hidden=true;
  if(!fromSignal){selected=null;details.replaceChildren();}
  updatePaging();
  onChartView?.({splitPage:page});
  if(!fromSignal)void draw(true);
 }
 const brushed=node('div');
 const brushedRows=node('input');
 if(paged){
  const caption=node('label','Brushed worksheet rows ');
  brushedRows.readOnly=true;
  brushedRows.setAttribute('aria-label','Brushed worksheet rows');
  brushedRows.addEventListener('focus',()=>brushedRows.select());
  caption.append(brushedRows);
  brushed.append(caption,node('p','Use these rows in Matching worksheet rows under Edit analysis to include or exclude the selection.'));
  brushed.hidden=true;report.append(brushed);
 }
 if(subgroup&&separate)for(const entry of plots){
  const {key,plot}=entry,sizeKey=key==='i'?'meanSize':'rangeSize';
  const panelName=key==='i'?subgroupLocationName(method):spreadName;
  delete plot.dataset.ppChartFrame;
  plot.dataset.ppSubgroupChartFrame='';
  const canvas=node('div');
  canvas.append(plot);
  const sizing=createChartSizingView(document,canvas,(_active,size)=>onPanelSize?.(sizeKey,size),
   {frameSelector:'[data-pp-subgroup-chart-frame]',label:'Resize '+panelName+' chart'});
  const section=node('section');
  section.append(sizing.controls,sizing.viewport);
  sizing.controls.querySelector('summary').textContent=panelName+' chart size';
  entry.container=section;entry.canvas=canvas;entry.sizing=sizing;
  sizing.load(key,style[sizeKey]);
 }
 if(data.result.panels.length>1&&onStream){
  const select=node('select');select.setAttribute('aria-label','View measurement and stream');
  select.append(...data.result.panels.map((item,index)=>new document.defaultView.Option(label(item),index,false,index===activeIndex)));
  select.addEventListener('change',()=>onStream(Number(select.value)));
  toolbar.append(select);
 }
 if(onStore){
  const format=node('select');format.setAttribute('aria-label',defectChart?controlChartName(method)+' worksheet output':'I-MR worksheet output');
  format.append(...(runChart?[['points','Point statistics'],['stages','Randomness summary']]:[['points','Point statistics'],['stages','Stage estimates'],['signals','Signal rows']]).map(([id,label])=>new document.defaultView.Option(label,id)));
  const output=node('button','Store in worksheet');output.type='button';
  output.addEventListener('click',async()=>{
   output.disabled=true;
   try{await onStore(format.value);status.textContent=name+' results stored in a new worksheet.';}
   catch(error){status.textContent=error.message;}
   finally{output.disabled=false;}
  });
  toolbar.append(format,output);
 }
 const format=controlChartFormat(graph),num=value=>controlChartNumber(value,format);
 const percent=proportion&&style.proportionScale!=='proportion';
 const formatted=value=>chartValue(value,format,percent);
 const stageReport=node('details'),stageSummary=node('summary','Stage estimates and control limits');
 const stagesTable=node('table'),thead=node('thead'),head=node('tr');
 // The table scrolls sideways when it is narrow, so the arrow keys need to reach it.
 stagesTable.tabIndex=0;stagesTable.setAttribute('aria-label','Stage estimates and control limits');
 const showLambdaInterval=!defectChart&&panel.stages.some(stage=>stage.boxCoxFit!==null);
 const headings=['Stage','Start row','Baseline observations',sChart?'Baseline standard deviations':'Baseline ranges',...(!subgroup?['Nelson omissions']:[]),(method===MEDIAN_R?'Median source':'Mean source'),'Sigma source',
  'Within σ',subgroup?'Combined σ':'Individuals guide σ','λ'];
 if(showLambdaInterval)headings.push('Estimated λ',subgroup?'95% λ interval':'Approximate 95% λ interval');
 for(const heading of defectChart?['Stage','Start row','Baseline samples',binomial?'Proportion source':rate?'Rate source':'Mean source',countScale?'Baseline proportion':'Center line',
  ...(rate?[binomial?'Baseline defectives':'Baseline defects',binomial?'Baseline units inspected':'Baseline exposure',
   'Observed / expected variation (%)']:['LCL','UCL'])]:
  [...headings,...(subgroup?[...['CL','LCL','UCL'].map((key,index)=>(index?'Example ':'')+subgroupLocationName(method)+' '+key),...['CL','LCL','UCL'].map(key=>'Example '+(sChart?'S':'R')+' '+key)]:['I CL','I LCL','I UCL','MR CL','MR LCL','MR UCL'])])
  head.append(node('th',heading));
 thead.append(head);stagesTable.append(thead);
 const tbody=node('tbody');
 for(const stage of panel.stages){
  const row=node('tr');
  const {boxCoxFit}=stage;
  const lower=boxCoxFit?.lower??null,upper=boxCoxFit?.upper??null;
  let lambdaInterval='Unavailable';
  if(lower!==null&&upper!==null)lambdaInterval=num(lower)+' to '+num(upper);
  else if(lower!==null)lambdaInterval='Lower '+num(lower)+' (upper unavailable)';
  else if(upper!==null)lambdaInterval='Upper '+num(upper)+' (lower unavailable)';
  else if(sChart&&Math.abs(boxCoxFit?.estimate)===5)
   lambdaInterval='Unavailable. Estimated λ reached the search boundary at '+num(boxCoxFit.estimate)+'.';
  const values=defectChart?[stage.label,stage.startRow,stage.estimationCount,stage.historicalMean?'Historical':'Estimated',
   chartValue(stage.i.center,format,percent||countScale),...(rate?[num(stage.totalDefects),num(stage.totalExposure),num(stage.diagnostic?.ratio??null)]:
    [num(stage.i.lower),num(stage.i.upper)])]:[stage.label,stage.startRow,stage.estimationCount,stage.estimatedRanges,...(!subgroup?[stage.nelsonOmitted]:[]),
   stage.historicalMean?'Historical':'Estimated',stage.historicalSigma?'Historical':'Estimated',num(stage.sigma),num(subgroup?stage.guideSigma:stage.i.scale),num(stage.lambda),
   ...(showLambdaInterval?[num(boxCoxFit?.estimate??null),lambdaInterval]:[]),
   num(stage.i.center),num(stage.i.lower),num(stage.i.upper),num(stage.mr.center),num(stage.mr.lower),num(stage.mr.upper)];
  row.append(...values.map(value=>node('td',value)));
  tbody.append(row);
 }
 stagesTable.append(tbody);stageReport.append(stageSummary,stagesTable);
 if(rate){
  const prefix=method.replace('-','_').toUpperCase()+'_';
  const notes={PRELIMINARY_BASELINE:'A stage uses fewer than 20 baseline subgroups. Treat its estimated limits as preliminary.',
   LOW_EXPECTED_COUNT:binomial?'At least one subgroup has fewer than 0.5 expected defective or nondefective units. Interpret its binomial limits with care.':
    'At least one subgroup has fewer than 0.5 expected defects. Interpret its Poisson limits with care.',
   LIMITS_UNAVAILABLE:'A stage has no usable baseline. Select a baseline or enter a historical '+(binomial?'defective proportion.':'defect rate.'),
   MISSING_EXPOSURE:binomial?'Subgroups with missing sizes appear as gaps.':'Subgroups with missing exposure appear as gaps.',
   FIXED_SIZE_VARIATION:'Actual subgroup sizes differ by more than 25% of the largest size. Review the assumed size used for straight limits.'};
  for(const [warning,message] of Object.entries(notes))if(data.warnings.includes(prefix+warning))report.append(node('p',message));
  if(binomial&&panel.stages.some(stage=>pChartDisplayBoundError(stage,data.request.options.individualBounds,countScale)))
   report.append(node('p','Display bounds that cross a stage center line were ignored. Edit analysis to adjust the bounds.'));
 }else if(defectChart){
  if(data.warnings.includes('C_CHART_PRELIMINARY_BASELINE'))
   report.append(node('p','A stage uses fewer than 20 baseline samples for estimation. Treat its control limits as preliminary.'));
  if(data.warnings.includes('C_CHART_LOW_MEAN'))
   report.append(node('p','A stage averages fewer than 0.5 defects per sample. For low counts, assess the inspection exposure and precision before interpreting signals.'));
  if(data.warnings.includes('C_CHART_LIMITS_UNAVAILABLE'))
   report.append(node('p','A stage has no usable baseline counts. Select a baseline or enter a historical mean to calculate its limits.'));
 }
 if(sChart){
  let small=0,singletons=0;
  for(const stage of panel.stages)for(const {n} of stage.points){
   if(n>=2&&n<=8)small++;
   if(n===1)singletons++;
  }
  if(small||singletons){
   const guidance=node('div');
   guidance.setAttribute('role','status');
   if(small)guidance.append(node('p',small+' charted '+(small===1?'subgroup has':'subgroups have')+
    ' 2–8 readings. Use Xbar–R for subgroups of this size. Xbar–S is recommended for 9 or more.'));
   if(singletons)guidance.append(node('p',singletons+' charted '+(singletons===1?'subgroup has':'subgroups have')+
    ' one reading and no S point. Use I-MR for a series of individual readings.'));
   wrapper.append(guidance);
  }
 }
 if(subgroup&&!sChart&&!runChart&&method!==MEDIAN_R&&panel.stages.some(stage=>stage.points.some(point=>point.n>8)))
  report.append(node('p','Some subgroups contain more than eight readings. Consider an Xbar–S chart for larger subgroups.'));
 if(subgroup&&!sChart&&!runChart&&panel.stages.some(stage=>stage.points.some(point=>point.n===1)))
  report.append(node('p',method===MEDIAN_R?'Singletons are shown without Median–R limits and are excluded from the baseline.':'Subgroups with one reading have a mean but no '+(sChart?'standard deviation.':'range.')));
 if(!defectChart&&!runChart&&panel.stages.some(stage=>!stage.historicalSigma&&stage.estimationCount<(sChart?60:subgroup?
  (stage.estimationCount/Math.max(1,stage.estimatedRanges)<=2?100:
   stage.estimationCount/Math.max(1,stage.estimatedRanges)<=3?80:
   stage.estimationCount/Math.max(1,stage.estimatedRanges)<=5?70:60):100)))
  report.append(node('p',sChart?'An estimated stage has fewer than 60 baseline observations. Its limits are preliminary.':
   'An estimated stage has fewer than 100 baseline observations. Its limits are preliminary.'));
 if(!defectChart&&!runChart&&panel.stages.some(stage=>stage.sigma===null))
  report.append(node('p',subgroup?'At least one stage has too few usable subgroups to estimate control limits.':'At least one stage has too few valid moving ranges to estimate control limits.'));
 if(panel.stages.some(stage=>stage.sigma===0))
  report.append(node('p','An estimated stage has zero short-term variation. Run and zone rules are unavailable for that stage.'));
 const sizeWarnings=panel.stages.filter(stage=>stage.subgroupSizeWarning);
 if(sizeWarnings.length){
  const warning=node('div');
  warning.setAttribute('role','status');
  warning.append(node('p','Actual subgroup sizes differ by more than 25% in these stages. Use actual sizes for control limits to avoid changing special-cause signals.'));
  const list=node('ul');
  for(const {label,startRow,subgroupSizeWarning:{min,max}} of sizeWarnings)
   list.append(node('li',label+' (worksheet row '+startRow+'). Actual sizes '+min+'–'+max+'. Assumed size '+data.request.options.limitsSize+'.'));
  warning.append(list);wrapper.append(warning);
 }
 const fallback=panel.stages.filter(stage=>stage.extendedFallback);
 if(fallback.length){
  const warning=node('div');
  warning.setAttribute('role','status');
  warning.append(node('p','Extended limits could not be calculated for these stages.'));
  const list=node('ul');
  for(const stage of fallback){
   const detail=stage.extendedFallback==='standard'?subgroup?'Showing standard Xbar limits.':'Showing standard Individuals limits.':subgroup?'Xbar limits are unavailable.':'Individuals limits are unavailable.';
   list.append(node('li',stage.label+' (worksheet row '+stage.startRow+'). '+detail));
  }
  warning.append(list);wrapper.append(warning);
 }
 if(!runChart)report.append(stageReport);
 const signals=[];
 for(const [stageIndex,stage] of panel.stages.entries())for(const [index,point] of stage.points.entries()){
  for(const [chart,key] of [['i','iSignals'],['mr','mrSignals']])if(point[key].length)signals.push({stageIndex,index,chart,point});
 }
 let selected=null,library=null,disposed=false,drawing=false,pending=false,attached=false,actualWidth,actualHeight,dimensions;
 const resizeObservers=[];
 function selectPoint(stageIndex,index,chart,run=null){
  const stage=panel.stages[stageIndex],point=stage?.points[index];
  if(!point)return;
  if(split!=='off')changePage(pages.indexOf(point.position),true);
  selected={stageIndex,index,chart,position:point.position,run};
  const flags=point[chart==='i'?'iSignals':'mrSignals'];
   const title=node('h4',runChart?(run?'Selected run starting at subgroup ':'Subgroup ')+point.subgroup:defectChart?(countScale?'Defective count':proportion?(percent?'Percent defective':'Proportion defective'):rate?'Defects per unit':'Defects')+' · Sample '+point.position:subgroup?(chart==='i'?subgroupStatisticName(method):sChart?'Subgroup standard deviation':'Subgroup range')+' · Subgroup '+point.subgroup:
   (chart==='i'?'Individual value':'Moving range')+' · Observation '+point.position);
  const readout=node('p',stage.label+' · '+formatted(point[chart==='i'?'value':'range'])+(subgroup?' · n = '+point.n:point.stamp?' · '+point.stamp:''));
  if(rate)readout.append(node('span',(binomial?' · Defectives: ':' · Defects: ')+num(point.raw)+
   (binomial?' · Inspected: ':' · Exposure: ')+num(point.exposure)+
   ' · CL: '+formatted(point.i.center)+' · LCL: '+formatted(point.i.lower)+' · UCL: '+formatted(point.i.upper)));
  const rows=node('div');rows.className='pp-imr-toolbar';
  const rowButton=(row,columnId=panel.columnId,label='Worksheet row '+row)=>{
   const button=node('button',label);button.type='button';
   button.addEventListener('click',()=>onRows?.({...data.request.source,columnId},row));
   return button;
  };
  const showRows=(parent,items,makeRow)=>{
   let offset=0;
   const more=node('button','Show more worksheet rows');more.type='button';
   const tail=node(parent.tagName==='UL'?'li':'span');tail.append(more);
   const append=()=>{
    tail.remove();
    parent.append(...items.slice(offset,offset+100).map(makeRow));
    offset+=100;
    if(offset<items.length)parent.append(tail);
   };
   more.addEventListener('click',append);append();
  };
  if(onRows){
   const related=run?[...new Set(stage.points.filter(item=>run.has(item.position)).flatMap(item=>item.members.map(member=>member.row)))]:
    imrSourceRows(stage,index,chart,data.request.options.span);
   showRows(rows,related,row=>rowButton(row));
  }
  if(subgroup&&point.members.length){
   const members=node('details'),summary=node('summary','Subgroup measurements');
   const showExtremes=chart==='mr'&&!sChart;
   let low=Infinity,high=-Infinity;
   if(showExtremes)for(const {value} of point.members){low=Math.min(low,value);high=Math.max(high,value);}
   const list=node('ul');
   showRows(list,point.members,member=>{
    const role=!showExtremes?'':member.value===low&&member.value===high?' · Minimum and maximum':
     member.value===low?' · Minimum':member.value===high?' · Maximum':'';
    const label=member.name+' · row '+member.row+role;
    const item=node('li');
    item.append(onRows?rowButton(member.row,member.columnId,label):node('span',label),node('span',' · '+num(member.value)));
    return item;
   });
   members.append(summary,list);rows.append(members);
  }
  const ruleList=node('ul');
  for(const flag of flags){
   const item=node('li','Test '+flag.id+' · '+IMR_RULES[flag.id-1]);
   if(onRows){
    const related=node('details');related.append(node('summary','Contributing rows'));
    showRows(related,imrSourceRows(stage,index,chart,data.request.options.span,flag),row=>rowButton(row));
    item.append(related);
   }
   ruleList.append(item);
  }
  details.replaceChildren(title,readout,rows,ruleList);
  void draw(true);
 }
 if(runChart&&data.request.options.testReport)report.append(renderRunChartReport(document,panel,data.request.options,(stage,positions)=>{
  const index=panel.stages[stage].points.findIndex(point=>point.position===positions[0]);
  selectPoint(stage,index,'i',new Set(positions));
 }));
 if(!runChart&&data.request.options.testReport){
  const findings=node('details'),summary=node('summary','Special-cause signals · '+signals.length);
  const list=node('ol'),pageSize=50;
  const previous=node('button','Previous signals'),next=node('button','Next signals'),position=node('span');
  let offset=0;
  const refresh=()=>{
   list.replaceChildren(...signals.slice(offset,offset+pageSize).map(({stageIndex,index,chart,point})=>{
    const item=node('li'),button=node('button',(defectChart?(countScale?'NP':name[0]):chart==='i'?(subgroup?subgroupLocationName(method):'I'):(sChart?'S':subgroup?'R':'MR'))+
     (defectChart?' · Sample '+point.position:subgroup?' · Subgroup '+point.subgroup:' · Row '+point.row)+' · Tests '+point[chart==='i'?'iSignals':'mrSignals'].map(signal=>signal.id).join(', '));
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
 const diagnostic=rate?node('details'):null;
 const diagnosticPlot=rate?node('div'):null;
 const diagnosticStatus=rate?node('p'):null;
 const diagnosticStage=rate?node('select'):null;
 const diagnosticMethod=binomial?node('select'):null;
 let diagnosticBaseline=style.diagnosticBaseline??{mode:'chart',rows:''};
 const diagnosticCache=new Map();
 let diagnosticAttached=false;
 if(diagnostic){
  diagnosticPlot.setAttribute('role','region');
  diagnosticPlot.setAttribute('aria-label',binomial?'Binomial probability plot':'Poisson probability plot');
  diagnosticStatus.setAttribute('aria-live','polite');
  const picker=node('label','Diagnostic stage ');
  diagnosticStage.setAttribute('aria-label','Diagnostic stage');
  diagnosticStage.append(...panel.stages.map((stage,index)=>
   new document.defaultView.Option(stage.label+' · Row '+stage.startRow,index)));
  if(binomial)diagnosticStage.value=String(Math.max(0,panel.stages.findIndex(stage=>stage.startRow===style.diagnosticStageRow)));
  picker.append(diagnosticStage);
  picker.hidden=panel.stages.length===1;
  diagnostic.append(node('summary',name+' Diagnostic'),picker);
  if(diagnosticMethod){
   const label=node('label','Diagnostic plot-point method ');
   diagnosticMethod.setAttribute('aria-label','Diagnostic plot-point method');
   diagnosticMethod.append(...P_DIAGNOSTIC_PLOT_METHODS.map(([value,text])=>new document.defaultView.Option(text,value)));
   diagnosticMethod.value=style.diagnosticPlotMethod??'normal-scores';
   label.append(diagnosticMethod);
   diagnostic.append(label,node('p','The plot-point method changes marker positions. The dispersion fit uses normal scores.'));
   diagnosticMethod.addEventListener('change',()=>{
    onChartView?.({diagnosticPlotMethod:diagnosticMethod.value});
    void draw(true);
   });
  }
  if(countScale){
   const baseline=node('fieldset'),mode=node('select'),rows=node('input');
   baseline.append(node('legend','Diagnostic baseline'));
   mode.setAttribute('aria-label','Diagnostic baseline source');
   mode.append(...NP_DIAGNOSTIC_BASELINES.map(([key,text])=>new document.defaultView.Option(text,key)));
   mode.value=diagnosticBaseline.mode;
   const modeLabel=node('label','Baseline source ');
   modeLabel.append(mode);
   rows.type='text';
   rows.maxLength=2000;
   rows.value=diagnosticBaseline.rows;
   rows.setAttribute('aria-label','Diagnostic worksheet rows');
   const rowsLabel=node('label','Worksheet rows ');
   rowsLabel.append(rows);
   const syncRows=()=>{rowsLabel.hidden=!['include','omit'].includes(mode.value);};
   syncRows();
   mode.addEventListener('change',syncRows);
   const apply=node('button','Apply diagnostic baseline'),notice=node('p');
   apply.type='button';
   notice.setAttribute('aria-live','polite');
   apply.addEventListener('click',()=>{
    try{diagnosticBaseline=normalizeNpDiagnosticBaseline({mode:mode.value,rows:rows.value});}
    catch(error){notice.textContent=error.message;return;}
    notice.textContent='';
    rows.value=diagnosticBaseline.rows;
    diagnosticCache.clear();
    onChartView?.({diagnosticBaseline});
    void draw(true);
   });
   baseline.append(modeLabel,rowsLabel,apply,node('p','Use source worksheet rows such as 3 12:15. This applies only to the diagnostic in the selected stage.'),notice);
   diagnostic.append(baseline);
  }
  diagnostic.append(diagnosticStatus,diagnosticPlot);
  let opened=binomial&&Boolean(style.diagnosticOpen);
  diagnostic.open=opened;
  diagnostic.addEventListener('toggle',()=>{
   if(disposed)return;
   if(binomial&&diagnostic.open!==opened){
    opened=diagnostic.open;
    onChartView?.({diagnosticOpen:opened});
   }
   if(diagnostic.open)void draw(true);
  });
  diagnosticStage.addEventListener('change',()=>{
   if(binomial)onChartView?.({diagnosticStageRow:panel.stages[Number(diagnosticStage.value)].startRow});
   void draw(true);
  });
  report.append(diagnostic);
 }
 async function drawDiagnostic(width){
  if(!diagnostic?.open)return;
  const stage=panel.stages[Number(diagnosticStage.value)];
  if(countScale&&diagnosticBaseline.mode!=='chart'&&!diagnosticCache.has(stage.startRow)){
   const {mode,rows}=diagnosticBaseline;
   const ranges=imrRowRanges(rows);
   diagnosticCache.set(stage.startRow,pChartDiagnostic(stage.points,point=>
    mode==='all'||(mode==='include')===ranges.some(([start,end])=>point.row>=start&&point.row<=end)));
  }
  const analysis=countScale&&diagnosticBaseline.mode!=='chart'?diagnosticCache.get(stage.startRow):stage.diagnostic;
  diagnosticPlot.hidden=!analysis;
  if(!analysis){
   diagnosticStatus.textContent='The diagnostic requires at least four usable baseline subgroups and a positive '+(binomial?'defective':'defect')+' count.';
   return;
  }
  const {ratio,lower,upper,decision,points,fit,baseline}=analysis;
  const laney='Laney '+(binomial?'P':'U')+'′ chart.';
  const message={over:'Overdispersion. Consider a '+laney,under:'Underdispersion. Consider a '+laney,
   expected:'The observed variation is within the reference limits.',unavailable:'The middle half has insufficient variation to fit a line.'};
  const limits=upper===null?'Lower reference limit: '+num(lower)+'%. An upper limit is unavailable at this defect rate.':
   '95% reference limits: '+num(lower)+'% to '+num(upper)+'%.';
  diagnosticStatus.textContent='Observed / expected variation: '+(ratio===null?'Unavailable':num(ratio)+'%')+
   ' · '+limits+' '+baseline+' baseline subgroups. '+(decision==='unavailable'&&ratio!==null?'':message[decision]);
  const diagnosticFigure=()=>{
  const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  const traces=[{
   type:points.length>3000?'scattergl':'scatter',mode:'markers',name:'Baseline subgroups',
   x:points.map(point=>point.transformed),
   y:points.map(point=>diagnosticMethod?pDiagnosticPlotScore(point,baseline,diagnosticMethod.value):point.score),
   customdata:points.map(point=>point.row),
   marker:{color:template.layout.colorway[0],size:6},
   hovertemplate:'Worksheet row %{customdata}<br>Transformed count %{x:.2f}<extra></extra>',
  }];
  if(fit){
   const x=[points[0].transformed,points.at(-1).transformed];
   traces.push({type:'scatter',mode:'lines',name:'Middle 50% fit',x,
    y:x.map(value=>fit.y+(value-fit.x)*fit.slope),line:{color:markColor('#a54b49',template.layout.plot_bgcolor)},hoverinfo:'skip'});
  }
  return {traces,layout:{template,width,height:350,margin:{l:68,r:24,t:36,b:58},
   xaxis:{title:{text:binomial?'Transformed defective count':'Transformed defect count'}},
   yaxis:{title:{text:'Normal probability (%)'},tickvals:U_DIAGNOSTIC_TICKS,ticktext:U_DIAGNOSTIC_PERCENTAGES.map(String)}}};
  };
  const drawn=diagnosticFigure(),filename=method+'-diagnostic',picture=pictureButton(document,library,diagnosticFigure,{filename});
  await library.react(diagnosticPlot,drawn.traces,drawn.layout,{displaylogo:false,scrollZoom:false,toImageButtonOptions:{filename},
   ...(picture?{modeBarButtonsToRemove:['toImage'],modeBarButtonsToAdd:[picture]}:{})});
  if(!disposed&&!diagnosticAttached&&onRows){
   diagnosticAttached=true;
   diagnosticPlot.on('plotly_click',event=>{
    const row=event.points[0]?.customdata;
    if(Number.isSafeInteger(row))onRows({...data.request.source,columnId:panel.columnId},row);
   });
  }
 }
 wrapper.prepend(toolbar);wrapper.append(...plots.map(({container})=>container),status,details,report);host.append(wrapper);
 const purge=()=>{
  plots.forEach(({plot})=>library?.purge(plot));
  if(diagnosticPlot?.data)library?.purge(diagnosticPlot);
 };
 async function draw(force=false){
  if(!library||disposed)return;
  if(drawing){pending=true;return;}
  const width=Math.max(240,Math.min(2400,wrapper.clientWidth||820)),height=chartHeight(host);
  const sizes=plots.map(({canvas})=>[canvas?Math.max(240,Math.min(2400,canvas.clientWidth||width)):width,
   canvas?chartHeight(canvas)??height:height]);
  const nextDimensions=JSON.stringify(sizes);
  if(!force&&nextDimensions===dimensions)return;
  dimensions=nextDimensions;actualWidth=width;actualHeight=height;drawing=true;
  try{
   for(const [index,entry] of plots.entries()){
    const {key,plot}=entry;
    const [plotWidth,plotHeight]=sizes[index];
    const currentView=zoomId(key);
    const figure=imrFigure(data,figureGraph(),plotWidth,plotHeight,selected,key);
    const filename=key==='i'?(subgroup?subgroupLocationName(method).toLowerCase()+'-chart':'individuals-chart'):(sChart?'s-chart':subgroup?'range-chart':'moving-range-chart');
    const picture=pictureButton(document,library,(w,h)=>imrFigure(data,figureGraph(),w,h,selected,key),{filename:key?filename:method+'-chart'});
    await library.react(plot,figure.traces,figure.layout,{displayModeBar:true,displaylogo:false,scrollZoom:false,responsive:false,
     ...(picture?{modeBarButtonsToRemove:['toImage'],modeBarButtonsToAdd:[picture]}:{}),
     ...(key?{toImageButtonOptions:{filename}}:{})});
    if(disposed)return;
    if(paged){
     entry.view=currentView;
     const saved=zoom.find(item=>item.id===currentView);
     if(saved){
      const updates=Object.fromEntries(Object.entries(saved.axes)
       .filter(([axis,range])=>figure.layout[axis]&&range.some((value,index)=>value!==plot._fullLayout?.[axis]?.range?.[index]))
       .map(([axis,range])=>[axis+'.range',range]));
      if(Object.keys(updates).length)await library.relayout(plot,updates);
     }
    }
   }
   if(!attached){
    attached=true;
    for(const {plot} of plots)plot.on('plotly_click',event=>{
     const point=event.points.find(item=>Array.isArray(item.customdata));
     if(point)selectPoint(point.customdata[0],point.customdata[1],point.data.meta);
    });
   if(paged)for(const entry of plots){
    const {plot}=entry;
    plot.on('plotly_relayout',event=>{
     if(disposed||drawing||!entry.view)return;
     const changes=imrZoomChanges(event);
     if(!Object.keys(changes).length)return;
     const previous=zoom.find(item=>item.id===entry.view)?.axes??{};
     const axes=Object.fromEntries(Object.entries({...previous,...changes}).filter(([,range])=>range!==null));
     if(JSON.stringify(previous)===JSON.stringify(axes))return;
     zoom=zoom.filter(item=>item.id!==entry.view);
     if(Object.keys(axes).length)zoom=[...zoom,{id:entry.view,axes}].slice(-IMR_SAVED_ZOOM_LIMIT);
     onChartView?.({zoom});
    });
    const showRows=event=>{
     const rows=new Set();
     for(const {customdata} of event?.points??[]){
      if(!Array.isArray(customdata))continue;
      const point=panel.stages[customdata[0]]?.points[customdata[1]];
      if(defectChart&&point?.value!=null)rows.add(point.row);
      else for(const member of point?.members??[])rows.add(member.row);
     }
     const ranges=[];
     for(const row of [...rows].sort((a,b)=>a-b)){
      if(ranges.at(-1)?.[1]===row-1)ranges.at(-1)[1]=row;
      else ranges.push([row,row]);
     }
     brushedRows.value=ranges.map(([start,end])=>start===end?String(start):start+':'+end).join(' ');
     brushed.hidden=!rows.size;
    };
    plot.on('plotly_selected',showRows);
    plot.on('plotly_deselect',()=>showRows(null));
   }
   }
   await drawDiagnostic(width);
   if(!disposed)onReady?.();
  }catch(error){if(!disposed){status.textContent=name+' could not be drawn.';onError?.(error);}}
  finally{drawing=false;if(disposed)purge();else if(pending){pending=false;void draw(true);}}
 }
 loadRenderer({webgl:panel.stages.some(stage=>stage.points.length>6000||
  data.request.options.showSubgroupObservations&&stage.points.reduce((total,point)=>total+point.n,0)>6000)}).then(renderer=>{
  if(disposed)return;
  library=renderer;void draw();resizeObservers.push(observeChartSize(wrapper,()=>void draw()));
  for(const {canvas} of plots)if(canvas)resizeObservers.push(observeChartSize(canvas,()=>void draw()));
 }).catch(error=>{if(!disposed)onError?.(error);});
 return {
  dispose(){
   disposed=true;resizeObservers.forEach(stop=>stop());
   for(const {sizing} of plots)sizing?.destroy();
   if(!drawing)purge();wrapper.remove();
  },
  async image(format){
   if(!library||drawing||disposed)throw new Error('Wait for the chart to finish drawing.');
   if(!separate)return library.toImage(plots[0].plot,{format});
   const {traces,layout}=imrFigure(data,figureGraph(),actualWidth,actualHeight,selected);
   return library.toImage({data:traces,layout},{format});
  },
 };
}
