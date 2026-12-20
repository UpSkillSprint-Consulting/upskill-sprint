import {additiveBar,barCount,BAR_ROW_PAGE} from './bar-chart.mjs';
import {normalizeBarStyle} from './bar-chart-style.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickAngle,categoryTickLabels,categoryTickRoom,chartLabel,orderPlotlyLegend,panelColumns,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const formatted=value=>Number.isFinite(value)?Number(value.toPrecision(7)).toString():'—';
const axis=(name,index)=>name+(index?index+1:'');
export const barCsvCell=value=>{
 if(typeof value!=='string')return value??'';
 const safe=/^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;
 return '"'+safe.replaceAll('"','""')+'"';
};
function barBaselines(data,baseline){
 const {categories}=data.result,{layout,category}=data.request.options;
 if(!baseline)return new Map();
 const valueOf=item=>item.entries.find(entry=>entry.key===baseline.key)?.value??null;
 const overall=layout==='columns'&&!category?categories.map(valueOf).find(value=>value!==null):undefined;
 return new Map(categories.map(item=>[item.key,overall??valueOf(item)]));
}
function stackInfo(entries){
 const values=entries.filter(entry=>Number.isFinite(entry.value));
 const scale=Math.max(0,...values.map(entry=>Math.abs(entry.value)));
 const parts={positive:0,negative:0};
 for(const {value} of values)if(scale)parts[value<0?'negative':'positive']+=value/scale;
 const amount=value=>value<0?parts.negative:parts.positive;
 return {positive:parts.positive*scale,negative:parts.negative*scale,hasValue:values.length>0,
  share:value=>value===0?(scale?0:null):scale&&amount(value)?100*(value/scale)/amount(value):null};
}

function viewFor(data,graph){
 const style=normalizeBarStyle(graph.formatting?.barStyle??{});
 const {categories,series,mixedUnits}=data.result,{aggregation,uncertainty}=data.request.options;
 let {layout}=style,notice='';
 if(mixedUnits){
  notice='Value columns have different units. Each panel uses its own value axis.';
  if(!['grid','single'].includes(layout))layout='grid';
 }else if(['stack','percent'].includes(layout)&&(!additiveBar(aggregation)||
   layout==='percent'&&categories.some(item=>item.entries.some(entry=>entry.value<0)))){
  notice=layout==='percent'?'100% stacks require nonnegative counts or sums. Showing side-by-side bars.':
   'Stacks require counts or sums. Showing side-by-side bars.';
  layout='group';
 }
 const active=series.filter(group=>categories.some(item=>item.entries.some(entry=>entry.key===group.key)));
 const selected=active.find(group=>group.key===style.selected)?.key??active[0]?.key;
 const baseline=active.find(group=>group.key===style.baseline),requested=style.comparison??'none';
 const comparison=baseline&&!mixedUnits?requested:'none';
 const baselineValues=barBaselines(data,baseline);
 if(requested!=='none'&&comparison==='none')notice+=(notice?' ':'')+'Baseline comparisons require a visible series with compatible units.';
 if(comparison!=='none'){
  if(['stack','percent'].includes(layout))layout='group';
  if(categories.some(item=>{
   const value=baselineValues.get(item.key);
   return value==null||comparison==='percent'&&value===0;
  }))notice+=(notice?' ':'')+'Categories with a missing baseline are omitted. Percent change also requires a nonzero baseline.';
 }
 const stacks=new Map();
 if(!mixedUnits&&additiveBar(aggregation))for(const item of categories){
  stacks.set(item.key,stackInfo(item.entries));
 }
 if(!notice&&style.labels!=='none'&&['share','both'].includes(style.labelContent)&&!stacks.size)
  notice='Share labels require counts or sums in compatible units. Showing values.';
 return {style,layout,notice,active,selected,uncertainty,stacks,baseline,comparison,baselineValues};
}

function compareValue(value,baseline,comparison){
 if(comparison==='none')return value;
 if(value==null||baseline==null||comparison==='percent'&&baseline===0)return null;
 const change=comparison==='percent'?100*(value/Math.abs(baseline)-Math.sign(baseline)):value-baseline;
 return Number.isFinite(change)?change:null;
}

function labelFormat(style){
 const decimals=style.labelDecimals;
 const options=decimals===undefined?{maximumSignificantDigits:7}:
  {minimumFractionDigits:decimals,maximumFractionDigits:decimals};
 const format=new Intl.NumberFormat('en-US',{...options,useGrouping:style.labelGrouping??false});
 const compact=new Intl.NumberFormat('en-US',{...options,notation:'scientific'});
 return value=>{
  if(!Number.isFinite(value))return '—';
  const magnitude=Math.abs(value);
  return magnitude>=1e12||decimals===undefined&&magnitude>0&&magnitude<1e-6?
   compact.format(value):format.format(value===0?0:value);
 };
}

function shorten(label,limit){
 const letters=Array.from(label);
 return escape(letters.length>limit?letters.slice(0,limit-1).join('')+'…':label);
}

function addTotalAnnotations(annotations,{info,tick,horizontal,valueAxis,categoryAxis,percent,format}){
 if(!info?.hasValue)return;
 const label=(amount,position,side)=>{
  if(!Number.isFinite(amount))return;
  annotations.push({xref:horizontal?valueAxis:categoryAxis,yref:horizontal?categoryAxis:valueAxis,showarrow:false,
   text:(side==='negative'?'Negative total: ':side==='positive'?'Positive total: ':'Total: ')+format(amount),
   x:horizontal?position:tick,y:horizontal?tick:position,
   ...(horizontal?{xanchor:'left',xshift:5}:
    {yanchor:position<0?'top':'bottom',yshift:position<0?-5:5}),
  });
 };
 const split=info.positive>0&&info.negative<0;
 if(info.positive>0||info.negative===0)label(info.positive,percent?(info.positive>0?100:0):info.positive,split?'positive':null);
 if(info.negative<0)label(info.negative,info.negative,split?'negative':null);
}

function sharedRange(categories){
 let low=0,high=0;
 for(const item of categories)for(const entry of item.entries){
  if(entry.value===null)continue;
  const lower=entry.value-(entry.error??0),upper=entry.value+(entry.error??0);
  if(Number.isFinite(lower))low=Math.min(low,lower);
  if(Number.isFinite(upper))high=Math.max(high,upper);
 }
 if(low===high)return [0,1];
 const pad=Math.max(Math.abs(low),Math.abs(high))*.07;
 return [low<0&&Number.isFinite(low-pad)?low-pad:low,high>0&&Number.isFinite(high+pad)?high+pad:high];
}

export function barFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height){
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const {style,layout:mode,notice,active,selected,uncertainty,stacks,baseline,comparison,baselineValues}=viewFor(data,graph);
 const {categories,nested,categoryLabel,groupLabel,measure,mixedUnits}=data.result;
 const horizontal=style.orientation==='horizontal',panels=['single','grid'].includes(mode),stacked=['stack','percent'].includes(mode);
 const adaptive=adaptiveFormat(graph),labelMode=adaptive.labels??'auto';
 const groupLabels=nested&&style.showGroupLabels!==false&&labelMode!=='hide',axisTitles=style.showAxisTitles!==false;
 const totals=stacked&&style.showTotals,format=labelFormat(style);
 const panelSeries=mode==='grid'?active:mode==='single'?active.filter(group=>group.key===selected):[null];
 const columns=mode==='grid'?panelColumns(width,panelSeries.length,adaptive,style.columns??2,groupLabels&&horizontal?495:330):1;
 const rows=Math.ceil(panelSeries.length/columns);
 const perRow=horizontal?Math.max(270,Math.min(2700,categories.length*23+125)):355;
 const height=requestedHeight?Math.max(requestedHeight,rows*145+80):Math.max(320,rows*perRow+55);
 const narrow=width<550,sideLabels=narrow?112:151;
 const groupSpace=groupLabels?(horizontal?(narrow?81:112):27):0;
 const left=horizontal?sideLabels+groupSpace+(axisTitles&&groupLabels?28:0):totals?112:65;
 const right=horizontal&&totals?(narrow?102:144):38;
 width=Math.max(width,left+right+160);
 const showlegend=(!panels||adaptive.legend==='show')&&showChartLegend(graph,mode==='single'?panelSeries.length:active.length);
 const legend=plotlyLegendOptions(graph,width,active);
 const font=adaptive.tickFontSize??template.layout.font.size;
 const legendWidth=showlegend&&legend.orientation==='v'?Math.min(width*.3,32+template.layout.font.size*.62*
  active.reduce((length,series)=>Math.max(length,Array.from(series.label).length),0)):0;
 const innerWidth=Math.max(160,width-left-Math.max(right,legendWidth));
 const gapX=columns>1?Math.min(.28,((horizontal?sideLabels+groupSpace+24:70)+(adaptive.panelGap??0))/Math.max(1,width-left-right)):0;
 const panelWidth=(1-gapX*(columns-1))/columns;
 const labelData=categories.map(item=>item.label);
 const availableWidth=innerWidth*panelWidth;
 const nestedGaps=nested?Math.max(0,new Set(categories.map(item=>item.parent.key)).size-1)*(style.groupGap??.7):0;
 const pitch=availableWidth/Math.max(1,categories.length+nestedGaps+.1);
 const tickAngle=horizontal?0:graph.formatting?.horizontalTickAngle??categoryTickAngle(labelData,pitch,font);
 const categoryLabels=categoryTickLabels(labelData,horizontal?sideLabels:availableWidth,
  {mode:labelMode,vertical:horizontal,angle:tickAngle,font,pitch});
 const tickSpace=horizontal?sideLabels:labelMode==='hide'?0:categoryTickRoom(categoryLabels,tickAngle,font);
 const bottom=horizontal?62:tickSpace+groupSpace+(axisTitles&&groupLabels?40:24);
 const gapY=rows>1?Math.min(.7,(rows-1)*((horizontal?66:bottom+22)+(adaptive.panelGap??0))/Math.max(1,height-bottom-75))/(rows-1):0;
 const panelHeight=(1-gapY*(rows-1))/Math.max(1,rows);
 const overrides=new Map(style.series.map(item=>[item.key,item]));
 const shareAxes=adaptive.panelAxes?adaptive.panelAxes==='shared':style.shared;
 const shared=panels&&shareAxes&&!mixedUnits?sharedRange(comparison==='none'?categories:
  categories.map(item=>({entries:item.entries.map(entry=>({value:compareValue(entry.value,baselineValues.get(item.key),comparison)}))}))):null;
 const customValueTitle=horizontal?graph.horizontalLabel:graph.verticalLabel;
 const valueLabel=comparison==='difference'?'Difference from '+baseline.label:comparison==='percent'?'Percent change from '+baseline.label:
  mode==='percent'?'Percent of category':measure;
 const categoryTitle=(horizontal?graph.verticalLabel:graph.horizontalLabel)||[groupLabel,categoryLabel].filter(Boolean).join(' / ');
 const layout={template,width,height,barmode:stacked?'relative':'group',bargap:style.spacing??.24,
  showlegend,legend,hovermode:'closest',
  title:{text:escape(graph.title)},margin:{l:left,r:right,t:graph.title?84:totals&&!horizontal?68:49,b:bottom},
  annotations:[],shapes:[],uniformtext:{minsize:9,mode:'hide'}};
 const ticks=[],parents=[];
 let at=0,last;
 for(const item of categories){
  if(nested&&last!==item.parent.key){
   if(last!==undefined)at+=style.groupGap??.7;
   parents.push({label:item.parent.label,start:at,end:at});last=item.parent.key;
  }
  ticks.push(at);
  if(nested)parents.at(-1).end=at;
  at++;
 }
 const traces=[];
 const valueAxis=horizontal?'x':'y',catAxis=horizontal?'y':'x';
 for(const [index,panel] of panelSeries.entries()){
  const col=index%columns,row=Math.floor(index/columns);
  const xd=[col*(panelWidth+gapX),col*(panelWidth+gapX)+panelWidth];
  const top=1-row*(panelHeight+gapY),yd=[top-panelHeight,top];
  const x=axis('x',index),y=axis('y',index),v=axis(valueAxis,index),c=axis(catAxis,index);
  const originalUnit=barCount(data.request.options.aggregation)?null:
   mixedUnits?panel?.unit??'unit not declared':data.provenance.unit;
  const unit=mode==='percent'||comparison==='percent'?null:originalUnit;
  const panelStyle=overrides.get(panel?.key);
  const customUnit=adaptive[horizontal?'xUnit':'yUnit'];
  const title=axisTitles?axisUnit((customValueTitle||valueLabel)+(!customUnit&&unit&&(!customValueTitle||mixedUnits)?' ('+unit+')':''),adaptive,!horizontal):'';
  const range=panel&&!shareAxes?panelStyle?.range??(mixedUnits?null:style.range):mixedUnits?null:style.range;
  const bounds=!mixedUnits&&!(panel&&!shareAxes&&panelStyle?.range)?graph.formatting?.axisBounds?.value:undefined;
  const countAxis={type:'linear',title:{text:escape(title)},rangemode:'tozero',automargin:true,zeroline:true,
   showgrid:(horizontal?graph.formatting?.horizontalGrid:graph.formatting?.verticalGrid)??graph.grid,
   ...(horizontal?{tickangle:graph.formatting?.horizontalTickAngle??'auto',autotickangles:[0,45,90]}:{}),
   ...(mode==='percent'||comparison==='percent'?{ticksuffix:'%'}:{}),
   ...plotlyBounds(bounds,range??shared??(mode==='percent'?[0,totals?115:105]:null))};
  const observed=adaptive[horizontal?'xStep':'yStep']?sharedRange(categories):null;
  const tickRange=countAxis.range?.every(Number.isFinite)?countAxis.range:observed;
  Object.assign(countAxis,axisTickStyle(tickRange?{...countAxis,range:tickRange}:countAxis,
   horizontal?width*panelWidth:height*panelHeight,adaptive,!horizontal));
  if(labelMode==='hide')countAxis.showticklabels=false;
  const categoryAxis={type:'linear',tickmode:'array',tickvals:ticks,ticktext:categoryLabels.map(label=>label.split('\n').map(escape).join('<br>')),
   showticklabels:labelMode!=='hide',
   ...(adaptive.tickFontSize?{tickfont:{size:adaptive.tickFontSize}}:{}),
   range:horizontal?[at-.45,-.65]:[-.65,at-.45],title:{text:axisTitles&&!groupLabels?escape(categoryTitle):'',standoff:12},automargin:true,
   tickangle:tickAngle,
   showgrid:(horizontal?graph.formatting?.verticalGrid:graph.formatting?.horizontalGrid)??false,zeroline:false};
  layout[axis('xaxis',index)]={...(horizontal?countAxis:categoryAxis),domain:xd,anchor:y};
  layout[axis('yaxis',index)]={...(horizontal?categoryAxis:countAxis),domain:yd,anchor:x};
  if(panel){
   layout.annotations.push({xref:'paper',yref:'paper',x:(xd[0]+xd[1])/2,y:yd[1],yshift:7,yanchor:'bottom',
    text:escape(panelStyle?.title??panel.label)+(panel.key===selected&&mode==='grid'?' · Selected':''),showarrow:false});
   if(panel.key===selected&&mode==='grid')layout.shapes.push({type:'rect',xref:'paper',yref:'paper',
    x0:xd[0],x1:xd[1],y0:yd[0],y1:yd[1],line:{color:template.layout.colorway[0],width:2},fillcolor:'transparent'});
  }
  if(groupLabels&&axisTitles&&categoryTitle.trim()){
   layout.annotations.push({xref:'paper',yref:'paper',x:horizontal?xd[0]:(xd[0]+xd[1])/2,y:horizontal?(yd[0]+yd[1])/2:yd[0],
    ...(horizontal?{xshift:-(tickSpace+groupSpace+11),textangle:-90}:{yshift:-(tickSpace+groupSpace+8),yanchor:'top'}),
    text:shorten(categoryTitle,horizontal?35:56),showarrow:false});
  }
  if(groupLabels)for(const parent of parents){
   const midpoint=(parent.start+parent.end)/2;
   layout.annotations.push({xref:horizontal?'paper':x,yref:horizontal?y:'paper',
    x:horizontal?xd[0]:midpoint,y:horizontal?midpoint:yd[0],
    ...(horizontal?{xshift:-tickSpace,xanchor:'right',align:'right'}:{yshift:-(tickSpace+8),yanchor:'top'}),
    text:'<b>'+chartLabel(parent.label,narrow?12:17,labelMode).split('\n').map(escape).join('<br>')+'</b>',showarrow:false,font:{size:11}});
  }
  if(totals)categories.forEach((item,i)=>addTotalAnnotations(layout.annotations,{
   info:stacks.get(item.key),tick:ticks[i],horizontal,valueAxis:v,categoryAxis:c,percent:mode==='percent',format,
  }));
  if(!mixedUnits){
   const guides=style.guides??(style.reference===undefined?[]:
    [{axis:'y',kind:'line',value:style.reference,label:'',color:null,width:1,dash:'dash'}]);
   const overlay=scatterGuideLayout(horizontal?guides.map(guide=>({...guide,axis:'x'})):guides,
    template.layout.font.color,escape,{xAxis:x,yAxis:y});
   layout.shapes.push(...overlay.shapes);layout.annotations.push(...overlay.annotations);
  }
  const items=panel?[panel]:active;
  const sparse=!categories.some(item=>item.entries.filter(entry=>entry.value!==null).length>1);
  if(!stacked&&!panels&&sparse)layout.barmode='overlay';
  for(const group of items){
   const indexed=categories.flatMap((item,i)=>{
    const entry=item.entries.find(entry=>entry.key===group.key);
    if(!entry||entry.value===null)return [];
    const share=stacks.get(item.key)?.share(entry.value)??null;
    const baselineValue=baselineValues.get(item.key);
    const amount=mode==='percent'?share:compareValue(entry.value,baselineValue,comparison);
    return amount===null?[]:[{tick:ticks[i],categoryKey:item.key,label:item.label,parent:item.parent.label,amount,share,baselineValue,...entry}];
   });
   const tick=indexed.map(item=>item.tick),values=indexed.map(item=>item.amount),override=overrides.get(group.key);
   const color=override?.color??style.color??template.layout.colorway[active.indexOf(group)%template.layout.colorway.length];
   const error=indexed.map(item=>item.error??0);
   const hoverFields=style.hoverFields??['category','value','count','error',...(stacked?['share']:[]),'baseline'];
   const tooltip=indexed.map(item=>{
    const content={
     category:escape([item.parent,item.label].filter(Boolean).join(' / ')),
     value:escape(measure)+': '+formatted(item.value)+(originalUnit?' '+escape(originalUnit):''),
     count:'Valid observations: '+item.n,rows:'Source rows: '+item.rows,excluded:'Excluded observations: '+(item.rows-item.n),
     error:uncertainty!=='none'&&item.error!=null?(uncertainty==='ci'?'95% CI':'±1 SD')+' half-width: '+formatted(item.error):'',
     share:item.share===null?'':'Share: '+formatted(item.share)+'%',
     baseline:comparison==='none'?'':escape(valueLabel)+': '+formatted(item.amount)+(comparison==='percent'?'%':''),
    };
    return [hoverFields.map(key=>content[key]).filter(Boolean).join('<br>'),item.categoryKey,group.key];
   });
   const dataLabels=indexed.map(item=>{
    const content=style.labelContent??'auto',value=format(comparison==='none'?item.value:item.amount)+(comparison==='percent'?'%':'');
    if(comparison!=='none')return value;
    if(item.share===null||content==='value'||content==='auto'&&mode!=='percent')return value;
    const share=format(item.share)+'%';
    return content==='both'?value+' ('+share+')':share;
   });
   const configuredLabels=override?.labels??style.labels;
   const barSpace=horizontal?(height-layout.margin.t-bottom)*panelHeight:((width-left-right)*panelWidth);
   const labelCapacity=barSpace/Math.max(1,categories.length*(stacked||panel?1:active.length));
   const labels=configuredLabels==='auto'?(labelCapacity>=(horizontal?25:48)&&(!stacked||active.length<=3)?'inside':'none'):configuredLabels;
   traces.push({type:'bar',orientation:horizontal?'h':'v',name:escape(override?.title??group.label),xaxis:x,yaxis:y,
    x:horizontal?values:tick,y:horizontal?tick:values,meta:escape(measure),customdata:tooltip,
    hovertemplate:'%{customdata[0]}<extra>%{fullData.name}</extra>',
    marker:{color,line:{color:override?.borderColor??style.borderColor??template.layout.xaxis.linecolor,
     width:override?.borderWidth??style.borderWidth??graph.overrides?.lineWidth??0}},
    opacity:override?.opacity??style.opacity??1,
    text:labels==='none'?undefined:dataLabels,
    textposition:labels==='none'?'none':labels,cliponaxis:false,
    ...(uncertainty!=='none'&&comparison==='none'?{['error_'+valueAxis]:{type:'data',array:error,visible:true}}:{}),
   });
  }
 }
 return {traces:orderPlotlyLegend(traces,graph),layout,notice};
}

export function barRowViewer(document,frame,data,active,readRows){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const controls=el('details'),picker=el('select'),output=el('div'),status=el('p');
 const button=(label,click)=>{
  const node=el('button',label);node.type='button';node.addEventListener('click',click);return node;
 };
 controls.append(el('summary','View contributing rows'));
 picker.setAttribute('aria-label','Bar');
 const label=el('label','Bar ');label.append(picker);
 const choices=new Map(),groups=new Map(active.map(group=>[group.key,group.label]));
 for(const item of data.result.categories)for(const entry of item.entries){
  if(!groups.has(entry.key)||entry.value===null)continue;
  const key=item.key+'|'+entry.key;
  choices.set(key,{category:item.key,series:entry.key});
  picker.append(new document.defaultView.Option([item.parent.label,item.label,groups.get(entry.key)].filter(Boolean).join(' / '),key));
 }
 let task,period;
 async function load(offset){
  const target=choices.get(picker.value);
  if(!target)return;
  task?.abort();
  const controller=new AbortController();task=controller;
  status.textContent='Loading source worksheet rows…';output.replaceChildren();
  try{
   const {result:{drilldown}}=await readRows({...target,offset,...(period?{period}:{})},controller.signal);
   if(task!==controller)return;
   const {rows,total,column,showSourceColumn,showPeriod}=drilldown;
   status.textContent=rows.length?'Showing '+(offset+1)+'–'+(offset+rows.length)+' of '+total+' source rows.':'No source rows on this page.';
   const table=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody');
   for(const name of ['Source row',...(showPeriod?['Period']:[]),...(showSourceColumn?['Source column']:[]),...(column?[column,'Value status']:[])]){
    const th=el('th',name);th.scope='col';heading.append(th);
   }
   head.append(heading);table.append(el('caption',drilldown.label),head,body);
   for(const item of rows){
    const row=el('tr');row.append(el('td',String(item.row)));
    if(showPeriod)row.append(el('td',item.period));
    if(showSourceColumn)row.append(el('td',item.column));
    if(column)row.append(el('td',formatted(item.value)),el('td',item.state));
    body.append(row);
   }
   const previous=button('Previous source rows',()=>void load(Math.max(0,offset-BAR_ROW_PAGE)));
   const next=button('Next source rows',()=>void load(offset+BAR_ROW_PAGE));
   previous.disabled=offset===0;next.disabled=offset+rows.length>=total;
   output.append(table,previous,next);
  }catch(error){if(task===controller)status.textContent=error.message;}
 }
 const show=button('Show source rows',()=>{period=undefined;void load(0);});show.disabled=!choices.size;
 picker.addEventListener('change',()=>{task?.abort();task=null;period=undefined;output.replaceChildren();status.textContent='';});
 status.setAttribute('role','status');controls.append(label,show,status,output);frame.append(controls);
 return {
  select(category,series,selectedPeriod){
   const key=category+'|'+series;
   if(!choices.has(key))return;
   picker.value=key;period=selectedPeriod;controls.open=true;void load(0);
  },
  dispose(){task?.abort();task=null;},
 };
}

export function renderBarChart(document,host,data,graph,onReady,onError,onViewChange,readRows){
 const frame=document.createElement('div'),plot=document.createElement('div'),note=document.createElement('p'),surface=document.createElement('div');
 frame.className='pp-bar-frame';plot.className='pp-bar-figure';plot.setAttribute('aria-label','Bar Chart');
 plot.dataset.ppChartFrame='';
 surface.className='pp-bar-surface';surface.append(plot);
 frame.append(note,surface);host.append(frame);
 const {layout,active,selected}=viewFor(data,graph);
 const panelButtons=[];
 if(onViewChange&&['grid','single'].includes(layout)&&active.length>1){
  const label=document.createElement('label'),picker=document.createElement('select');
  picker.setAttribute('aria-label','Displayed bar group');
  label.append(document.createTextNode('Displayed bar group '),picker);
  picker.replaceChildren(...active.map(group=>new document.defaultView.Option(group.label,group.key)));
  picker.value=selected;
  picker.addEventListener('change',()=>onViewChange({selected:picker.value}));
  frame.prepend(label);
  const button=document.createElement('button');button.type='button';
  button.textContent=layout==='grid'?'Open selected group':'Show all panels';
  button.addEventListener('click',()=>onViewChange({selected:picker.value,layout:layout==='grid'?'single':'grid'}));
  frame.insertBefore(button,note);
  if(layout==='grid'){
   for(const group of active){
    const open=document.createElement('button');open.type='button';open.textContent='Open';
    open.className='pp-bar-panel-open';open.hidden=true;
    open.setAttribute('aria-label','Open '+group.label);
    open.addEventListener('click',()=>onViewChange({selected:group.key,layout:'single'}));surface.append(open);
    panelButtons.push(open);
   }
  }
 }
 const viewer=readRows?barRowViewer(document,frame,data,layout==='single'?active.filter(group=>group.key===selected):active,readRows):null;
 let disposed=false,renderer,stopResize,width=0,height,pending=false,again=false;
 let clickAttached=false;
 async function draw(){
  if(disposed||!renderer)return;
  if(pending){again=true;return;}
  const nextHeight=chartHeight(frame);
  const next=Math.max(310,Math.min(nextHeight?2400:1320,frame.clientWidth||800));
  if(next===width&&nextHeight===height)return;
  width=next;height=nextHeight;pending=true;
  try{
   const figure=barFigure(data,graph,width,height);
   note.textContent=figure.notice;note.hidden=!figure.notice;
   await renderer.react(plot,figure.traces,figure.layout,{displayModeBar:false,scrollZoom:false,responsive:false});
   if(!disposed&&panelButtons.length){
    const full=plot._fullLayout;
    const {l,t,w,h}=full._size;
    panelButtons.forEach((button,index)=>{
     const right=full[axis('xaxis',index)].domain[1],top=full[axis('yaxis',index)].domain[1];
     button.style.left=l+w*right+'px';
     button.style.top=t+h*(1-top)+'px';
     button.hidden=false;
    });
   }
   if(!disposed&&viewer&&!clickAttached){
    clickAttached=true;
    plot.on('plotly_click',event=>{
     const item=event.points[0]?.customdata;
     if(item)viewer.select(item[1],item[2]);
    });
   }
   if(disposed)renderer.purge(plot);else onReady?.();
  }catch(error){if(!disposed){note.textContent='The Bar Chart could not render.';note.hidden=false;onError?.(error);}}
  finally{pending=false;if(again){again=false;void draw();}}
 }
 loadPlotly(document).then(library=>{
  if(disposed)return;
  renderer=library;void draw();
  stopResize=observeChartSize(frame,()=>void draw());
 }).catch(error=>{if(!disposed){note.textContent='The Bar Chart renderer could not load.';onError?.(error);}});
 return {
  dispose(){disposed=true;viewer?.dispose();stopResize?.();if(!pending)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||pending||!renderer)throw new Error('Wait for the Bar Chart to finish rendering.');
   return renderer.toImage(plot,{format});
  },
 };
}

function barTable(data,graph){
 const {layout,stacks,baseline,comparison,baselineValues}=viewFor(data,graph),{categories,series,mixedUnits,measure}=data.result;
 const groups=new Map(series.map(group=>[group.key,group]));
 const error=data.request.options.uncertainty;
 const headers=['Group','Category','Series',measure,...(mixedUnits?['Unit']:[]),'Valid observations','Source observations',
  error==='ci'?'95% CI half-width':error==='sd'?'Standard deviation':'Error bar half-width',
  ...(layout==='percent'?['Share (%)']:[]),...(comparison==='none'?[]:
   ['Baseline value',comparison==='percent'?'Percent change from '+baseline.label:'Difference from '+baseline.label])];
 const rows=categories.flatMap(item=>item.entries.map(entry=>{
  const group=groups.get(entry.key);
  const baselineValue=baselineValues.get(item.key)??null;
  return [item.parent.label,item.label,group.label,entry.value,...(mixedUnits?[group.unit??'']:[]),
   entry.n,entry.rows,entry.error,...(layout==='percent'?[entry.value===null?null:stacks.get(item.key)?.share(entry.value)]:[]),
   ...(comparison==='none'?[]:[baselineValue,compareValue(entry.value,baselineValue,comparison)])];
 }));
 return {headers,rows};
}
export function barChartCsv(data,graph){
 const {headers,rows}=barTable(data,graph);
 return [headers.map(barCsvCell).join(',')+'\r\n',...rows.map(row=>row.map(barCsvCell).join(',')+'\r\n')];
}
export function renderBarSummary(document,data,graph,host){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 host.replaceChildren();
 const table=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody'),{headers,rows}=barTable(data,graph);
 const exclusions=Object.entries(data.observations.excluded).filter(([,count])=>count>0);
 for(const label of headers){const th=el('th',label);th.scope='col';heading.append(th);}
 head.append(heading);
 for(const row of rows){
  const tr=el('tr');tr.append(...row.map(value=>el('td',typeof value==='string'?value:formatted(value))));body.append(tr);
 }
 table.append(el('caption','Bar Chart summary'),head,body);
 const wrap=el('div');wrap.className='pp-table-scroll';wrap.append(table);
 if(exclusions.length)host.append(el('p','Excluded observations · '+exclusions.map(([label,count])=>label+' '+count).join(' · ')));
 if(data.request.options.uncertainty==='ci')host.append(el('p','Pointwise 95% t intervals assume independent observations. Groups with fewer than two values have no interval.'));
 host.append(wrap);
}
