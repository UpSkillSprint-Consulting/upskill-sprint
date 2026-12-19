import {additiveBar} from './bar-chart.mjs';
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
function viewFor(data,graph){
 const style=normalizeBarStyle(graph.formatting?.barStyle??{});
 const {categories,series}=data.result,{aggregation,uncertainty}=data.request.options;
 let {layout}=style,notice='';
 if(['stack','percent'].includes(layout)&&(!additiveBar(aggregation)||
   layout==='percent'&&categories.some(item=>item.entries.some(entry=>entry.value<0)))){
  notice=layout==='percent'?'100% stacks require nonnegative counts or sums. Showing side-by-side bars.':
   'Stacks require counts or sums. Showing side-by-side bars.';
  layout='group';
 }
 const active=series.filter(group=>categories.some(item=>item.entries.some(entry=>entry.key===group.key)));
 const selected=active.find(group=>group.key===style.selected)?.key??active[0]?.key;
 const percentages=new Map();
 if(layout==='percent')for(const category of categories){
  const scale=Math.max(...category.entries.map(item=>item.value??0));
  const total=scale?category.entries.reduce((sum,item)=>sum+(item.value??0)/scale,0):0;
  percentages.set(category.key,new Map(category.entries.map(item=>[item.key,total&&item.value!==null?100*(item.value/scale)/total:null])));
 }
 return {style,layout,notice,active,selected,uncertainty,percentages};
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
 const {style,layout:mode,notice,active,selected,uncertainty,percentages}=viewFor(data,graph);
 const {categories,nested,categoryLabel,groupLabel,measure}=data.result;
 const horizontal=style.orientation==='horizontal',panels=['single','grid'].includes(mode),stacked=['stack','percent'].includes(mode);
 const panelSeries=mode==='grid'?active:mode==='single'?active.filter(group=>group.key===selected):[null];
 const columns=mode==='grid'?Math.max(1,Math.min(panelSeries.length,style.columns??2,Math.floor(width/330))):1;
 const rows=Math.ceil(panelSeries.length/columns);
 const perRow=horizontal?Math.max(270,Math.min(2700,categories.length*23+125)):335;
 const height=Math.max(320,rows*perRow+55),gapX=columns>1?(horizontal?.16:.09):0,gapY=rows>1?.11/rows:0;
 const panelWidth=(1-gapX*(columns-1))/columns,panelHeight=(1-gapY*(rows-1))/Math.max(1,rows);
 const left=horizontal?(nested?178:112):65;
 const overrides=new Map(style.series.map(item=>[item.key,item]));
 const shared=panels&&style.shared?sharedRange(categories):null;
 const valueLabel=(horizontal?graph.horizontalLabel:graph.verticalLabel)||
  (mode==='percent'?'Percent of category':measure+(!['rows','valid'].includes(data.request.options.aggregation)&&data.provenance.unit?' ('+data.provenance.unit+')':''));
 const categoryTitle=(horizontal?graph.verticalLabel:graph.horizontalLabel)||[groupLabel,categoryLabel].filter(Boolean).join(' / ');
 const layout={template,width,height,barmode:stacked?'relative':'group',bargap:style.spacing??.24,
  showlegend:graph.legend&&!panels&&active.length>1,hovermode:'closest',
  title:{text:escape(graph.title)},margin:{l:left,r:horizontal?38:24,t:graph.title?74:49,b:horizontal?62:nested?109:75},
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
  const countAxis={type:'linear',title:{text:escape(valueLabel)},rangemode:'tozero',automargin:true,zeroline:true,
   showgrid:(horizontal?graph.formatting?.horizontalGrid:graph.formatting?.verticalGrid)??graph.grid,
   ...(mode==='percent'?{ticksuffix:'%'}:{}),...(style.range||shared?{range:style.range??shared}:mode==='percent'?{range:[0,105]}:{})};
  const categoryAxis={type:'linear',tickmode:'array',tickvals:ticks,ticktext:categories.map(item=>escape(item.label)),
   range:horizontal?[at-.45,-.65]:[-.65,at-.45],title:{text:escape(categoryTitle),standoff:nested?54:12},automargin:true,
   tickangle:horizontal?0:graph.formatting?.horizontalTickAngle??(categories.length>10?45:0),
   showgrid:(horizontal?graph.formatting?.verticalGrid:graph.formatting?.horizontalGrid)??false,zeroline:false};
  layout[axis('xaxis',index)]={...(horizontal?countAxis:categoryAxis),domain:xd,anchor:y};
  layout[axis('yaxis',index)]={...(horizontal?categoryAxis:countAxis),domain:yd,anchor:x};
  if(panel){
   layout.annotations.push({xref:'paper',yref:'paper',x:(xd[0]+xd[1])/2,y:yd[1],yshift:7,yanchor:'bottom',
    text:escape(panel.label)+(panel.key===selected&&mode==='grid'?' · Selected':''),showarrow:false});
   if(panel.key===selected&&mode==='grid')layout.shapes.push({type:'rect',xref:'paper',yref:'paper',
    x0:xd[0],x1:xd[1],y0:yd[0],y1:yd[1],line:{color:template.layout.colorway[0],width:2},fillcolor:'transparent'});
  }
  if(nested)for(const parent of parents){
   const midpoint=(parent.start+parent.end)/2;
   layout.annotations.push({xref:horizontal?'paper':x,yref:horizontal?y:'paper',
    x:horizontal?xd[0]:midpoint,y:horizontal?midpoint:yd[0],
    ...(horizontal?{xshift:-101,xanchor:'right',align:'right'}:{yshift:-49,yanchor:'top'}),
    text:'<b>'+escape(parent.label)+'</b>',showarrow:false,font:{size:11}});
  }
  if(style.reference!==undefined)layout.shapes.push(horizontal?
   {type:'line',xref:v,yref:c+' domain',x0:style.reference,x1:style.reference,y0:0,y1:1,line:{dash:'dash',color:template.layout.font.color}}:
   {type:'line',xref:c+' domain',yref:v,x0:0,x1:1,y0:style.reference,y1:style.reference,line:{dash:'dash',color:template.layout.font.color}});
  const items=panel?[panel]:active;
  const sparse=!categories.some(item=>item.entries.filter(entry=>entry.value!==null).length>1);
  if(!stacked&&!panels&&sparse)layout.barmode='overlay';
  for(const group of items){
   const indexed=categories.flatMap((item,i)=>{
    const entry=item.entries.find(entry=>entry.key===group.key);
    if(!entry||entry.value===null)return [];
    const amount=mode==='percent'?percentages.get(item.key).get(group.key):entry.value;
    return amount===null?[]:[{tick:ticks[i],label:item.label,parent:item.parent.label,amount,...entry}];
   });
   const tick=indexed.map(item=>item.tick),values=indexed.map(item=>item.amount),override=overrides.get(group.key);
   const color=override?.color??style.color??template.layout.colorway[active.indexOf(group)%template.layout.colorway.length];
   const error=indexed.map(item=>item.error??0);
   const tooltip=indexed.map(item=>[item.parent?escape(item.parent)+' / ':'',escape(item.label),formatted(item.value),item.n,
    uncertainty!=='none'&&item.error!==null&&item.error!==undefined?'<br>'+escape(uncertainty==='ci'?'95% CI':'±1 SD')+
    ' half-width: '+formatted(item.error):'',mode==='percent'?'<br>Share: '+formatted(item.amount)+'%':'']);
   traces.push({type:'bar',orientation:horizontal?'h':'v',name:escape(group.label),xaxis:x,yaxis:y,
    x:horizontal?values:tick,y:horizontal?tick:values,meta:escape(measure),customdata:tooltip,
    hovertemplate:'%{customdata[0]}%{customdata[1]}<br>%{meta}: %{customdata[2]}<br>n = %{customdata[3]}%{customdata[4]}%{customdata[5]}<extra>%{fullData.name}</extra>',
    marker:{color,line:{color:style.borderColor??template.layout.xaxis.linecolor,width:style.borderWidth??graph.overrides?.lineWidth??0}},
    opacity:override?.opacity??style.opacity??1,
    text:style.labels==='none'?undefined:values.map(value=>formatted(value)+(mode==='percent'?'%':'')),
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

function tableRows(data,graph){
 const {percentages}=viewFor(data,graph);
 const labels=new Map(data.result.series.map(item=>[item.key,item.label]));
 return data.result.categories.flatMap(item=>item.entries.map(entry=>[
  item.parent.label,item.label,labels.get(entry.key),entry.value,entry.n,entry.rows,entry.error,
  percentages.get(item.key)?.get(entry.key),
 ]));
}
function tableHeaders(data,graph){
 const error=data.request.options.uncertainty;
 return ['Group','Category','Series',data.result.measure,'Valid observations','Source observations',
  error==='ci'?'95% CI half-width':error==='sd'?'Standard deviation':'Error bar half-width',
  ...(viewFor(data,graph).layout==='percent'?['Share (%)']:[])];
}
export function barChartCsv(data,graph){
 const headers=tableHeaders(data,graph);
 return [headers.map(csv).join(',')+'\r\n',...tableRows(data,graph).map(row=>row.slice(0,headers.length).map(csv).join(',')+'\r\n')];
}
export function renderBarSummary(document,data,graph,host){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 host.replaceChildren();
 const table=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody'),headers=tableHeaders(data,graph);
 const exclusions=Object.entries(data.observations.excluded).filter(([,count])=>count>0);
 for(const label of headers){const th=el('th',label);th.scope='col';heading.append(th);}
 head.append(heading);
 for(const row of tableRows(data,graph)){
  const tr=el('tr');tr.append(...row.slice(0,headers.length).map(value=>el('td',typeof value==='string'?value:formatted(value))));body.append(tr);
 }
 table.append(el('caption','Bar Chart summary'),head,body);
 const wrap=el('div');wrap.className='pp-table-scroll';wrap.append(table);
 if(exclusions.length)host.append(el('p','Excluded observations · '+exclusions.map(([label,count])=>label+' '+count).join(' · ')));
 if(data.request.options.uncertainty==='ci')host.append(el('p','Pointwise 95% t intervals assume independent observations. Groups with fewer than two values have no interval.'));
 host.append(wrap);
}
