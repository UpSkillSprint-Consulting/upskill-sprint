import {additiveBar,barCount} from './bar-chart.mjs';
import {normalizeBarStyle} from './bar-chart-style.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const formatted=value=>Number.isFinite(value)?Number(value.toPrecision(7)).toString():'—';
const axis=(name,index)=>name+(index?index+1:'');
const csv=value=>{
 if(typeof value!=='string')return value??'';
 const safe=/^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'"+value:value;
 return '"'+safe.replaceAll('"','""')+'"';
};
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
 const stacks=new Map();
 if(!mixedUnits&&additiveBar(aggregation))for(const item of categories){
  stacks.set(item.key,stackInfo(item.entries));
 }
 if(!notice&&style.labels!=='none'&&['share','both'].includes(style.labelContent)&&!stacks.size)
  notice='Share labels require counts or sums in compatible units. Showing values.';
 return {style,layout,notice,active,selected,uncertainty,stacks};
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

export function barFigure(data,graph,width){
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const {style,layout:mode,notice,active,selected,uncertainty,stacks}=viewFor(data,graph);
 const {categories,nested,categoryLabel,groupLabel,measure,mixedUnits}=data.result;
 const horizontal=style.orientation==='horizontal',panels=['single','grid'].includes(mode),stacked=['stack','percent'].includes(mode);
 const groupLabels=nested&&style.showGroupLabels!==false,axisTitles=style.showAxisTitles!==false;
 const totals=stacked&&style.showTotals,format=labelFormat(style);
 const panelSeries=mode==='grid'?active:mode==='single'?active.filter(group=>group.key===selected):[null];
 const columns=mode==='grid'?Math.max(1,Math.min(panelSeries.length,style.columns??2,Math.floor(width/(groupLabels&&horizontal?495:330)))):1;
 const rows=Math.ceil(panelSeries.length/columns);
 const perRow=horizontal?Math.max(270,Math.min(2700,categories.length*23+125)):355;
 const height=Math.max(320,rows*perRow+55);
 const tickAngle=horizontal?0:graph.formatting?.horizontalTickAngle??(categories.length>10?45:0);
 const narrow=width<550,categoryChars=horizontal?(narrow?15:22):(narrow||columns>1?12:20);
 const tickSpace=horizontal?(narrow?112:151):tickAngle?categoryChars*7:24;
 const groupSpace=groupLabels?(horizontal?(narrow?81:112):27):0;
 const left=horizontal?tickSpace+groupSpace+(axisTitles&&groupLabels?28:0):totals?112:65;
 const right=horizontal&&totals?(narrow?102:144):38;
 width=Math.max(width,left+right+160);
 const bottom=horizontal?62:tickSpace+groupSpace+(axisTitles&&groupLabels?40:24);
 const gapX=columns>1?Math.min(.28,(horizontal?tickSpace+groupSpace+24:70)/Math.max(1,width-left-right)):0;
 const gapY=rows>1?Math.min(.7,(rows-1)*(horizontal?66:bottom+22)/Math.max(1,height-bottom-75))/(rows-1):0;
 const panelWidth=(1-gapX*(columns-1))/columns,panelHeight=(1-gapY*(rows-1))/Math.max(1,rows);
 const overrides=new Map(style.series.map(item=>[item.key,item]));
 const shared=panels&&style.shared&&!mixedUnits?sharedRange(categories):null;
 const customValueTitle=horizontal?graph.horizontalLabel:graph.verticalLabel;
 const valueLabel=mode==='percent'?'Percent of category':measure;
 const categoryTitle=(horizontal?graph.verticalLabel:graph.horizontalLabel)||[groupLabel,categoryLabel].filter(Boolean).join(' / ');
 const layout={template,width,height,barmode:stacked?'relative':'group',bargap:style.spacing??.24,
  showlegend:graph.legend&&!panels&&active.length>1,hovermode:'closest',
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
  const unit=barCount(data.request.options.aggregation)||mode==='percent'?null:mixedUnits?panel?.unit??'unit not declared':data.provenance.unit;
  const title=axisTitles?(customValueTitle||valueLabel)+(unit&&(!customValueTitle||mixedUnits)?' ('+unit+')':''):'';
  const range=mixedUnits?null:style.range;
  const countAxis={type:'linear',title:{text:escape(title)},rangemode:'tozero',automargin:true,zeroline:true,
   showgrid:(horizontal?graph.formatting?.horizontalGrid:graph.formatting?.verticalGrid)??graph.grid,
   ...(mode==='percent'?{ticksuffix:'%'}:{}),...(range||shared?{range:range??shared}:mode==='percent'?{range:[0,totals?115:105]}:{})};
  const categoryAxis={type:'linear',tickmode:'array',tickvals:ticks,ticktext:categories.map(item=>shorten(item.label,categoryChars)),
   range:horizontal?[at-.45,-.65]:[-.65,at-.45],title:{text:axisTitles&&!groupLabels?escape(categoryTitle):'',standoff:12},automargin:true,
   tickangle:tickAngle,
   showgrid:(horizontal?graph.formatting?.verticalGrid:graph.formatting?.horizontalGrid)??false,zeroline:false};
  layout[axis('xaxis',index)]={...(horizontal?countAxis:categoryAxis),domain:xd,anchor:y};
  layout[axis('yaxis',index)]={...(horizontal?categoryAxis:countAxis),domain:yd,anchor:x};
  if(panel){
   layout.annotations.push({xref:'paper',yref:'paper',x:(xd[0]+xd[1])/2,y:yd[1],yshift:7,yanchor:'bottom',
    text:escape(panel.label)+(panel.key===selected&&mode==='grid'?' · Selected':''),showarrow:false});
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
    text:'<b>'+shorten(parent.label,narrow?12:17)+'</b>',showarrow:false,font:{size:11}});
  }
  if(totals)categories.forEach((item,i)=>addTotalAnnotations(layout.annotations,{
   info:stacks.get(item.key),tick:ticks[i],horizontal,valueAxis:v,categoryAxis:c,percent:mode==='percent',format,
  }));
  if(!mixedUnits&&style.reference!==undefined)layout.shapes.push(horizontal?
   {type:'line',xref:v,yref:c+' domain',x0:style.reference,x1:style.reference,y0:0,y1:1,line:{dash:'dash',color:template.layout.font.color}}:
   {type:'line',xref:c+' domain',yref:v,x0:0,x1:1,y0:style.reference,y1:style.reference,line:{dash:'dash',color:template.layout.font.color}});
  const items=panel?[panel]:active;
  const sparse=!categories.some(item=>item.entries.filter(entry=>entry.value!==null).length>1);
  if(!stacked&&!panels&&sparse)layout.barmode='overlay';
  for(const group of items){
   const indexed=categories.flatMap((item,i)=>{
    const entry=item.entries.find(entry=>entry.key===group.key);
    if(!entry||entry.value===null)return [];
    const share=stacks.get(item.key)?.share(entry.value)??null;
    const amount=mode==='percent'?share:entry.value;
    return amount===null?[]:[{tick:ticks[i],label:item.label,parent:item.parent.label,amount,share,...entry}];
   });
   const tick=indexed.map(item=>item.tick),values=indexed.map(item=>item.amount),override=overrides.get(group.key);
   const color=override?.color??style.color??template.layout.colorway[active.indexOf(group)%template.layout.colorway.length];
   const error=indexed.map(item=>item.error??0);
   const tooltip=indexed.map(item=>[item.parent?escape(item.parent)+' / ':'',escape(item.label),formatted(item.value)+(unit?' '+escape(unit):''),item.n,
    uncertainty!=='none'&&item.error!==null&&item.error!==undefined?'<br>'+escape(uncertainty==='ci'?'95% CI':'±1 SD')+
    ' half-width: '+formatted(item.error):'',item.share!==null&&stacked?'<br>Share: '+formatted(item.share)+'%':'']);
   const dataLabels=indexed.map(item=>{
    const content=style.labelContent??'auto',value=format(item.value);
    if(item.share===null||content==='value'||content==='auto'&&mode!=='percent')return value;
    const share=format(item.share)+'%';
    return content==='both'?value+' ('+share+')':share;
   });
   traces.push({type:'bar',orientation:horizontal?'h':'v',name:escape(group.label),xaxis:x,yaxis:y,
    x:horizontal?values:tick,y:horizontal?tick:values,meta:escape(measure),customdata:tooltip,
    hovertemplate:'%{customdata[0]}%{customdata[1]}<br>%{meta}: %{customdata[2]}<br>n = %{customdata[3]}%{customdata[4]}%{customdata[5]}<extra>%{fullData.name}</extra>',
    marker:{color,line:{color:style.borderColor??template.layout.xaxis.linecolor,width:style.borderWidth??graph.overrides?.lineWidth??0}},
    opacity:override?.opacity??style.opacity??1,
    text:style.labels==='none'?undefined:dataLabels,
    textposition:style.labels==='none'?'none':style.labels,cliponaxis:false,
    ...(uncertainty!=='none'?{['error_'+valueAxis]:{type:'data',array:error,visible:true}}:{}),
   });
  }
 }
 return {traces,layout,notice};
}

export function renderBarChart(document,host,data,graph,onReady,onError,onViewChange){
 const frame=document.createElement('div'),plot=document.createElement('div'),note=document.createElement('p');
 frame.className='pp-bar-frame';plot.className='pp-bar-figure';plot.setAttribute('aria-label','Bar Chart');
 frame.append(note,plot);host.append(frame);
 const {layout,active,selected}=viewFor(data,graph);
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
 }
 let disposed=false,renderer,observer,width=0,pending=false,again=false;
 async function draw(){
  if(disposed||!renderer)return;
  if(pending){again=true;return;}
  const next=Math.max(310,Math.min(1320,frame.clientWidth||800));
  if(next===width)return;
  width=next;pending=true;
  try{
   const figure=barFigure(data,graph,width);
   note.textContent=figure.notice;note.hidden=!figure.notice;
   await renderer.react(plot,figure.traces,figure.layout,{displayModeBar:false,scrollZoom:false,responsive:false});
   if(disposed)renderer.purge(plot);else onReady?.();
  }catch(error){if(!disposed){note.textContent='The Bar Chart could not render.';note.hidden=false;onError?.(error);}}
  finally{pending=false;if(again){again=false;void draw();}}
 }
 loadPlotly(document).then(library=>{
  if(disposed)return;
  renderer=library;void draw();
  const Resize=document.defaultView.ResizeObserver;
  if(Resize){observer=new Resize(()=>void draw());observer.observe(frame);}
 }).catch(error=>{if(!disposed){note.textContent='The Bar Chart renderer could not load.';onError?.(error);}});
 return {
  dispose(){disposed=true;observer?.disconnect();if(!pending)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||pending||!renderer)throw new Error('Wait for the Bar Chart to finish rendering.');
   return renderer.toImage(plot,{format});
  },
 };
}

function barTable(data,graph){
 const {layout,stacks}=viewFor(data,graph),{categories,series,mixedUnits,measure}=data.result;
 const groups=new Map(series.map(group=>[group.key,group]));
 const error=data.request.options.uncertainty;
 const headers=['Group','Category','Series',measure,...(mixedUnits?['Unit']:[]),'Valid observations','Source observations',
  error==='ci'?'95% CI half-width':error==='sd'?'Standard deviation':'Error bar half-width',
  ...(layout==='percent'?['Share (%)']:[])];
 const rows=categories.flatMap(item=>item.entries.map(entry=>{
  const group=groups.get(entry.key);
  return [item.parent.label,item.label,group.label,entry.value,...(mixedUnits?[group.unit??'']:[]),
   entry.n,entry.rows,entry.error,...(layout==='percent'?[entry.value===null?null:stacks.get(item.key)?.share(entry.value)]:[])];
 }));
 return {headers,rows};
}
export function barChartCsv(data,graph){
 const {headers,rows}=barTable(data,graph);
 return [headers.map(csv).join(',')+'\r\n',...rows.map(row=>row.map(csv).join(',')+'\r\n')];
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
