import {barCsvCell,barRowViewer} from './bar-chart-render.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {scatterGuideLayout} from './scatter-guides.mjs';
import {fusionToolbar} from './scatter-fusion-render.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisTickStyle,axisUnit,categoryTickLabels,orderPlotlyLegend,plotlyLegendOptions,showChartLegend} from './adaptive-chart-format.mjs';
import {TORNADO_NAME,tornadoImpact} from './tornado.mjs';
import {normalizeTornadoStyle,sideNames} from './tornado-style.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const plain=value=>Number.isFinite(value)?Number(value.toPrecision(7)).toString():'—';
const FADED=.3;

export function tornadoLabel(value,{decimals,grouping=false,compact=false,prefix='',suffix=''}={}){
 if(!Number.isFinite(value))return '—';
 const size=Math.abs(value),[unit,letter]=compact?[[1e9,'B'],[1e6,'M'],[1e3,'k']].find(([limit])=>size>=limit)??[1,'']:[1,''];
 const digits=decimals===undefined?{maximumSignificantDigits:7}:{minimumFractionDigits:decimals,maximumFractionDigits:decimals};
 const huge=size/unit>=1e12||decimals===undefined&&size>0&&size<1e-6;
 const number=new Intl.NumberFormat('en-US',{...digits,useGrouping:grouping,...(huge?{notation:'scientific'}:{})}).format(size/unit);
 // A value that rounds to zero has no sign.
 return (value<0&&/[1-9]/.test(number)?'-':'')+prefix+number+letter+suffix;
}

/** The rows, colors and label text shared by the chart, the table and the export. */
function tornadoView(data,graph){
 const style=normalizeTornadoStyle(graph.formatting?.tornadoStyle??{}),{result}=data,{options}=data.request;
 const {categories,series,mirror,baseline,twoSided,scale}=result,template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const palette=template.layout.colorway,percent=scale!=='value',correlation=options.layout==='correlation';
 const single=style.colorBy==='single'||style.colorBy===undefined&&!twoSided;
 const left=style.leftColor??palette[0],right=single?left:style.rightColor??palette[1%palette.length];
 const names=[style.leftTitle??(twoSided?series[0]?.label:sideNames(baseline)[0])??'Left',style.rightTitle??(twoSided?series[1]?.label:sideNames(baseline)[1])??'Right'];
 const format={decimals:style.labelDecimals??(percent?1:correlation?2:undefined),grouping:style.grouping,compact:style.compact,
  prefix:style.prefix,suffix:style.suffix??(percent?'%':'')};
 const largest=style.highlight&&new Set([...categories].filter(row=>row.impact!==null&&!row.other).sort((a,b)=>b.impact-a.impact).slice(0,style.highlight).map(row=>row.key));
 const content=mirror?'value':style.labelContent??'value';
 const label=value=>{
  if(content==='change')return tornadoLabel(value-baseline,format);
  if(content==='percent')return baseline===0?tornadoLabel(value,format):tornadoLabel(100*(value-baseline)/Math.abs(baseline),{decimals:style.labelDecimals??1,suffix:'%'});
  return tornadoLabel(value,format);
 };
 const bars=categories.flatMap((row,index)=>row.entries.filter(entry=>Number.isFinite(entry.value)).map(entry=>{
  const side=twoSided?series.findIndex(group=>group.key===entry.key):Number(entry.value>=baseline);
  const others=row.entries.filter(other=>other!==entry&&Number.isFinite(other.value));
  // Both bars on one side of the baseline overlap. The shorter one goes on top.
  const covered=!mirror&&others.some(other=>(other.value-baseline)*(entry.value-baseline)>0&&
   (Math.abs(other.value-baseline)>Math.abs(entry.value-baseline)));
  return {row,index,entry,side,covered,faded:Boolean(largest&&!largest.has(row.key)),label:label(entry.value)};
 }));
 return {style,template,bars,names,colors:[left,right],single,categories,series,mirror,baseline,twoSided,percent,correlation};
}

export function tornadoFigure(data,graph,width,requestedHeight=graph.formatting?.chartSize?.height){
 const view=tornadoView(data,graph),{style,template,bars,names,colors,single,categories,mirror,baseline,twoSided}=view;
 const adaptive=adaptiveFormat(graph),font=adaptive.tickFontSize??template.layout.font.size,labelMode=adaptive.labels??'auto';
 const formatting=graph.formatting,unit=data.provenance.unit,count=categories.length;
 const position=style.categoryPosition==='center'&&!mirror?'left':style.categoryPosition??'left';
 const longest=Math.max(0,...categories.map(row=>[...row.label].length));
 const labelSpace=labelMode==='hide'?16:Math.min(Math.max(48,longest*font*.6+18),width*(width<550?.32:.3));
 // Names above the bars, one line each: the sides, the baseline, then the reference lines.
 const headings=Boolean(style.headings),baselineLabel=style.showBaseline===false?'':style.baselineLabel??'';
 const labelledGuides=(style.guides??[]).some(guide=>guide.label),lines=[headings,baselineLabel,labelledGuides].filter(Boolean).length;
 const legendEntries=single?[]:names,showlegend=showChartLegend(graph,twoSided&&single?1:legendEntries.length);
 const legend=plotlyLegendOptions(graph,width,legendEntries);
 const margin={l:position==='left'?labelSpace+(graph.verticalLabel!==''||position==='left'?22:0):28,r:position==='right'?labelSpace+22:28,
  t:(graph.title?70:38)+lines*18,b:64};
 const height=requestedHeight?Math.max(240,requestedHeight):Math.max(320,Math.min(2700,count*30+margin.t+margin.b+(showlegend&&legend.orientation==='h'?40:0)));
 const plotWidth=Math.max(140,width-margin.l-margin.r-(showlegend&&legend.orientation==='v'?120:0));
 const gap=mirror&&position==='center'?Math.min(.4,labelSpace/plotWidth):0;
 const outside=(style.labels??'auto')==='auto'||style.labels==='outside';
 const textRoom=outside?Math.max(0,...bars.map(bar=>[...bar.label].length))*template.layout.font.size*.62+12:6;
 const reach=[0,1].map(side=>Math.max(0,...bars.filter(bar=>mirror?true:(bar.entry.value>=baseline?1:0)===side).map(bar=>Math.abs(bar.entry.value-(mirror?0:baseline)))));
 const guides=(style.guides??[]).map(guide=>({...guide,axis:'x'}));
 for(const guide of guides)for(const value of guide.kind==='band'?[guide.from,guide.to]:[guide.value]){
  if(mirror)reach[0]=reach[1]=Math.max(reach[0],Math.abs(value));
  else reach[Number(value>=baseline)]=Math.max(reach[Number(value>=baseline)],Math.abs(value-baseline));
 }
 const bounds=formatting?.axisBounds?.value;
 // The axis title names the measured column. A percent or a correlation names itself.
 const title=axisUnit(graph.horizontalLabel||data.result.measure+(unit&&!adaptive.xUnit?' ('+unit+')':''),adaptive,false);
 const valueAxis=(range,length)=>{
  const axis={type:'linear',showgrid:formatting?.horizontalGrid??graph.grid,zeroline:false,automargin:true,
   tickangle:formatting?.horizontalTickAngle??'auto',autotickangles:[0,45,90],
   ...(style.prefix&&style.prefix!=='$'?{tickprefix:escape(style.prefix)}:{}),...((style.suffix??(view.percent?'%':''))?{ticksuffix:escape(style.suffix??'%')}:{}),...range};
  Object.assign(axis,axisTickStyle(axis,length,adaptive,false));
  // The number format puts a minus sign before the dollar sign.
  if(style.compact&&!axis.tickformat)axis.tickformat='~s';
  if(style.prefix==='$')axis.tickformat='$'+(axis.tickformat??'~g');
  if(labelMode==='hide')axis.showticklabels=false;
  return axis;
 };
 const layout={template,width,height,barmode:'overlay',showlegend,legend:{...legend,...(legend.orientation==='h'&&legend.y<0?{y:-(56/Math.max(120,height-margin.t-margin.b))}:{})},
  hovermode:'closest',dragmode:'zoom',title:{text:escape(graph.title)},margin,annotations:[],shapes:[],uniformtext:{minsize:8,mode:style.labels==='inside'?'hide':false}};
 const half=(1-gap)/2;
 if(mirror){
  const largest=Math.max(...reach)||1,pixels=Math.max(60,plotWidth*half);
  const max=bounds?.[1]??largest/Math.max(.35,1-textRoom/pixels),min=Math.max(0,bounds?.[0]??0);
  const [low,high]=min<max?[min,max]:[0,max];
  layout.xaxis={...valueAxis({range:[high,low],autorange:false},pixels),domain:[0,half],anchor:'y'};
  layout.xaxis2={...valueAxis({range:[low,high],autorange:false},pixels),domain:[1-half,1],anchor:'y'};
 }else{
  const span=reach[0]+reach[1]||1,sides=reach.map(value=>value>0),share=sides.filter(Boolean).length||1;
  const pad=span*textRoom*share/Math.max(80,plotWidth-textRoom*share)/share;
  const automatic=[baseline-reach[0]-(sides[0]?pad:span*.02),baseline+reach[1]+(sides[1]?pad:span*.02)];
  layout.xaxis={...valueAxis(plotlyBounds(bounds,automatic),plotWidth),domain:[0,1],anchor:'y'};
 }
 const pitch=(height-margin.t-margin.b)/Math.max(1,count);
 const ticktext=categoryTickLabels(categories.map(row=>row.label),labelSpace,{mode:labelMode,vertical:true,font,pitch})
  .map(label=>label.split('\n').map(escape).join('<br>'));
 layout.yaxis={type:'linear',tickmode:'array',tickvals:categories.map((_,index)=>index),ticktext,range:[count-.45,-.55],
  showticklabels:labelMode!=='hide'&&position!=='center',side:position==='right'?'right':'left',
  ...(mirror&&position==='right'?{anchor:'x2'}:{anchor:'x'}),...(adaptive.tickFontSize?{tickfont:{size:font}}:{}),
  title:{text:position==='center'?'':escape(axisUnit(graph.verticalLabel||data.result.categoryLabel,adaptive,true)),standoff:10},
  showgrid:false,zeroline:false,automargin:true};
 if(style.rowLines)for(let row=1;row<count;row++)layout.shapes.push({type:'line',xref:'paper',x0:0,x1:1,yref:'y',y0:row-.5,y1:row-.5,layer:'below',
  line:{color:template.layout.yaxis?.gridcolor??template.layout.font.color,width:1}});
 if(position==='center'&&labelMode!=='hide')ticktext.forEach((text,index)=>{
  if(text)layout.annotations.push({xref:'paper',yref:'y',x:.5,y:index,text,showarrow:false,...(adaptive.tickFontSize?{font:{size:font}}:{})});
 });
 layout.annotations.push({xref:'paper',yref:'paper',x:.5,y:0,yshift:-34,yanchor:'top',text:escape(title),showarrow:false,
  font:{size:template.layout.xaxis?.title?.font?.size??template.layout.font.size}});
 const center=mirror?[{xref:'x',x:0,name:0},{xref:'x2',x:0,name:1}]:[{xref:'x',x:baseline,name:0},{xref:'x',x:baseline,name:1}];
 if(headings)for(const {xref,x,name} of center){
  layout.annotations.push({xref,x,yref:'paper',y:1,yanchor:'bottom',yshift:4,xanchor:name?'left':'right',xshift:name?10:-10,showarrow:false,
   text:'<b>'+escape(names[name])+'</b>',font:{color:style.labelColor==='match'?colors[name]:template.layout.font.color,size:template.layout.font.size+1}});
 }
 if(style.showBaseline!==false){
  const line={color:style.baselineColor??template.layout.font.color,width:1.5};
  for(const {xref,x} of gap?center:[center[1]])layout.shapes.push({type:'line',xref,x0:x,x1:x,yref:'paper',y0:0,y1:1,line});
  if(baselineLabel)layout.annotations.push({...(gap?{xref:'paper',x:.5}:{xref:center[1].xref,x:center[1].x}),yref:'paper',y:1,yanchor:'bottom',
   yshift:headings?22:4,showarrow:false,text:escape(baselineLabel)});
 }
 for(const xAxis of mirror?['x','x2']:['x']){
  const overlay=scatterGuideLayout(guides,template.layout.font.color,escape,{xAxis,yAxis:'y'});
  layout.shapes.push(...overlay.shapes);layout.annotations.push(...(xAxis==='x'&&mirror?[]:overlay.annotations.map(item=>({...item,xanchor:'center',yanchor:'bottom',yshift:4+18*(lines-1)}))));
 }
 // Plotly puts the label of an empty bar on the right, so the left side gets its own label.
 const empty=bar=>bar.side===0&&bar.entry.value===(mirror?0:baseline);
 if(outside)for(const bar of bars.filter(empty))layout.annotations.push({xref:'x',x:mirror?0:baseline,yref:'y',y:bar.index,xanchor:'right',xshift:-6,
  showarrow:false,text:escape(bar.label),font:{color:style.labelColor==='match'?colors[0]:template.layout.font.color}});
 const trace=(items,side,top=false)=>{
  const color=colors[side],name=single&&!twoSided?data.result.measure:names[side];
  const textposition=style.labels==='none'?'none':outside?'outside':'inside';
  return {type:'bar',orientation:'h',name:escape(name),legendgroup:'side-'+side,showlegend:!top,xaxis:mirror&&side?'x2':'x',yaxis:'y',
   width:1-(style.spacing??.22),y:items.map(bar=>bar.index),...(mirror?{x:items.map(bar=>bar.entry.value)}:{base:items.map(()=>baseline),x:items.map(bar=>bar.entry.value-baseline)}),
   customdata:items.map(({row,entry})=>{
    const value=tornadoLabel(entry.value,{grouping:true,prefix:style.prefix,suffix:style.suffix??(view.percent?'%':'')});
    return [['<b>'+escape(row.label)+'</b>',escape(name)+': '+escape(value)+(unit?' '+escape(unit):''),
     ...(entry.amount===undefined?[]:['Amount: '+plain(entry.amount)]),
     ...(!mirror&&baseline!==0?['Change from baseline: '+plain(entry.value-baseline)]:[]),
     ...(twoSided&&row.impact!==null?[(mirror?'Both sides: ':'Total spread: ')+plain(row.impact)]:[]),
     (view.correlation?'Complete pairs: ':'Valid observations: ')+entry.n].join('<br>'),row.key,entry.key];
   }),
   hovertemplate:'%{customdata[0]}<extra></extra>',
   marker:{color,opacity:items.map(bar=>(style.opacity??1)*(bar.faded?FADED:1)),
    line:{color:style.borderColor??template.layout.xaxis.linecolor??color,width:style.borderWidth??graph.overrides?.lineWidth??0}},
   text:items.map(bar=>outside&&empty(bar)?'':'\u00a0'+escape(bar.label)+'\u00a0'),textposition,insidetextanchor:'end',textangle:0,cliponaxis:false,constraintext:'inside',
   ...(style.labelColor==='match'&&outside?{textfont:{color}}:outside?{textfont:{color:template.layout.font.color}}:{})};
 };
 const traces=[0,1].map(side=>bars.filter(bar=>bar.side===side&&!bar.covered)).flatMap((items,side)=>items.length||twoSided&&names[side]&&data.result.series[side]?[trace(items,side)]:[]);
 // Single-colored one-sided bars share one legend entry.
 if(single&&!twoSided)traces.slice(1).forEach(item=>{item.showlegend=false;});
 for(const side of [0,1]){
  const covered=bars.filter(bar=>bar.side===side&&bar.covered);
  if(covered.length)traces.push(trace(covered,side,true));
 }
 return {traces:orderPlotlyLegend(traces,graph),layout,notice:data.result.notices.join(' ')};
}

export function renderTornado(document,host,data,graph,onReady,onError,readRows){
 const el=tag=>document.createElement(tag);
 const frame=el('div'),plot=el('div'),note=el('p'),surface=el('div');
 frame.className='pp-bar-frame';plot.className='pp-tornado-figure';plot.setAttribute('role','region');plot.setAttribute('aria-label',TORNADO_NAME);
 plot.dataset.ppChartFrame='';surface.className='pp-bar-surface';surface.append(plot);frame.append(note,surface);host.append(frame);
 const {categories,series,twoSided}=data.result;
 // The combined Other bar has no single set of source rows.
 const viewer=readRows&&data.request.options.layout!=='correlation'?barRowViewer(document,frame,
  {...data,result:{...data.result,categories:categories.filter(row=>!row.other)}},twoSided?series:series.map(group=>({...group})),readRows):null;
 let disposed=false,renderer,stopResize,width=0,height,pending=false,again=false,attached=false;
 async function draw(){
  if(disposed||!renderer)return;
  if(pending){again=true;return;}
  const nextHeight=chartHeight(frame),next=Math.max(300,Math.min(nextHeight?2400:1320,frame.clientWidth||800));
  if(next===width&&nextHeight===height)return;
  width=next;height=nextHeight;pending=true;
  try{
   const figure=tornadoFigure(data,graph,width,height);
   note.textContent=figure.notice;note.hidden=!figure.notice;
   await renderer.react(plot,figure.traces,figure.layout,{...fusionToolbar(),displayModeBar:true,responsive:false});
   if(disposed){renderer.purge(plot);return;}
   if(viewer&&!attached){
    attached=true;
    plot.on('plotly_click',event=>{const item=event.points[0]?.customdata;if(item)viewer.select(item[1],item[2]);});
   }
   onReady?.();
  }catch(error){if(!disposed){note.textContent='The Tornado Chart could not render.';note.hidden=false;onError?.(error);}}
  finally{pending=false;if(again){again=false;void draw();}}
 }
 loadPlotly(document).then(library=>{
  if(disposed)return;
  renderer=library;void draw();
  stopResize=observeChartSize(frame,()=>void draw());
 }).catch(error=>{if(!disposed){note.textContent='The Tornado Chart renderer could not load.';onError?.(error);}});
 return {
  dispose(){disposed=true;viewer?.dispose();stopResize?.();if(!pending)renderer?.purge(plot);frame.remove();},
  async image(format){
   if(disposed||pending||!renderer)throw new Error('Wait for the Tornado Chart to finish rendering.');
   return renderer.toImage(plot,{format,width:plot._fullLayout.width,height:plot._fullLayout.height});
  },
 };
}

function tornadoTable(data){
 const {categories,series,mirror,baseline,twoSided,measure,scale,categoryLabel}=data.result,correlation=data.request.options.layout==='correlation';
 const ranked=new Map([...categories].filter(row=>row.impact!==null&&!row.other).sort((a,b)=>b.impact-a.impact).map((row,index)=>[row.key,index+1]));
 const groups=twoSided?series:series.slice(0,1),amounts=scale!=='value';
 const headers=[categoryLabel,...groups.flatMap(group=>[(twoSided?group.label:measure)+(amounts?' (%)':''),...(amounts?[group.label+' amount']:[]),
   (twoSided?group.label+' ':'')+(correlation?'complete pairs':'valid observations')]),
  correlation?'Absolute correlation':mirror?'Both sides together':baseline===0&&!twoSided?'Distance from 0':'Total spread','Impact rank'];
 const rows=categories.map(row=>[row.label,...groups.flatMap(group=>{
  const entry=row.entries.find(item=>item.key===group.key);
  return [entry?.value??null,...(amounts?[entry?.amount??null]:[]),entry?.n??0];
 }),row.impact,ranked.get(row.key)??null]);
 return {headers,rows};
}
export function tornadoCsv(data){
 const {headers,rows}=tornadoTable(data);
 return [headers.map(barCsvCell).join(',')+'\r\n',...rows.map(row=>row.map(barCsvCell).join(',')+'\r\n')];
}
export function renderTornadoSummary(document,data,host){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 host.replaceChildren();
 const {headers,rows}=tornadoTable(data),{baseline,mirror,twoSided,notices}=data.result;
 const table=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody'),wrap=el('div');
 for(const label of headers){const th=el('th',label);th.scope='col';heading.append(th);}
 for(const row of rows){const tr=el('tr');tr.append(...row.map(value=>el('td',typeof value==='string'?value:value===null?'—':plain(value))));body.append(tr);}
 head.append(heading);table.append(el('caption',TORNADO_NAME+' summary'),head,body);wrap.className='pp-table-scroll';wrap.append(table);
 if(!mirror&&baseline!==0)host.append(el('p','Baseline: '+plain(baseline)+'.'));
 for(const notice of notices)host.append(el('p',notice));
 if(data.request.options.layout==='correlation')host.append(el('p','A correlation shows how strongly two columns move together. It does not show that one causes the other.'));
 const exclusions=Object.entries(data.observations.excluded).filter(([,count])=>count>0);
 if(exclusions.length)host.append(el('p','Excluded observations · '+exclusions.map(([label,count])=>label+' '+count).join(' · ')));
 host.append(wrap);
}
