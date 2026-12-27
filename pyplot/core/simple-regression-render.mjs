import {distributionRankPosition} from './probability-plotting-position.mjs';
import {modelCdf,probabilityScore} from './distribution-fit.mjs';
import {regressionProbabilityBand} from './regression-probability-bands.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {adaptiveFormat,orderPlotlyLegend,panelColumns,plotlyAdaptiveUpdate,pointDisplay,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {histogramFit,histogramFitExtent,showHistogramFit} from './histogram-group-fit.mjs';
import {extendedResidualTraces,RESIDUAL_PANELS} from './residual360.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {createChartSizingView} from './chart-sizing-view.mjs';
import {RESIDUAL360_COLUMNS} from './residual360-options.mjs';

const normal={family:'normal',parameters:{location:0,scale:1}};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const displayLimit=800;

const csvLabel=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(value)?"'":"")+value.replaceAll('"','""')+'"';
export async function regressionResidualCsv(data,current=()=>true){
 const {alignment,categories,fits,regression}=data.result,grouped=data.request.options.linearFit==='category';
 const parts=['source_row,group,predictor,response,fitted,residual,standardized_residual,leverage,cooks_distance\r\n'];
 let chunk='';
 for(let i=0;i<alignment.x.length;i++){
  const group=csvLabel(fits[grouped?categories.membership[i]:0].label);
  const values=[alignment.x[i],alignment.y[i],regression.fitted[i],regression.residual[i],
   regression.standardized[i],regression.leverage[i],regression.cooks[i]];
  chunk+=[alignment.sourceIndices[i]+1,group,...values.map(value=>Number.isFinite(value)?value:'')].join(',')+'\r\n';
  if(chunk.length>=65536){
   parts.push(chunk);chunk='';
   await yieldToEventLoop();
   if(!current())throw new Error('The active result changed during export.');
  }
 }
 if(chunk)parts.push(chunk);
 return parts;
}

const headings=['Normal probability plot of residuals','Residuals versus fitted values','Histogram of residuals','Residuals versus observation order'];
const probabilityTicks=[.01,.05,.25,.5,.75,.95,.99];
const axis=(name,i)=>name+(i===0?'':i+1);
const rankIndex=(i,n,shown)=>Math.floor(i*(n-1)/Math.max(1,shown-1));

export function residualSeries(data,graph,template,view,bandNotes,panels,dashboard){
 const {alignment,categories,fits,regression}=data.result;
 const formatting=graph.formatting?.regressionStyle;
 const residual=formatting?.standardized?regression.standardized:regression.residual;
 const grouped=data.request.options.linearFit==='category';
 const settings=formatting?.dashboard??{};
 const adaptive=dashboard?adaptiveFormat(graph):{};
 const show=new Set(panels.map(([key])=>key));
 const source=Float64Array.from(alignment.sourceIndices,value=>value+1);
 const scaleLocation=dashboard&&show.has('scale')?Float64Array.from(regression.standardized,value=>Math.sqrt(Math.abs(value))):null;
 const groups=fits.map(()=>[]);
 for(let i=0;i<residual.length;i++)
  if(Number.isFinite(regression.residual[i]))groups[grouped?categories.membership[i]:0].push(i);
 let low=Infinity,high=-Infinity;
 for(const value of residual)if(Number.isFinite(value)){low=Math.min(low,value);high=Math.max(high,value);}
 const histogramScale=Math.max(Math.abs(low),Math.abs(high),Number.MIN_VALUE);
 const span=high/histogramScale-low/histogramScale;
 const bins=span>0?formatting?.bins??Math.min(40,Math.max(5,Math.ceil(Math.sqrt(alignment.x.length)))):1;
 const width=bins===1?Math.max(1,Math.abs(low)*.1):span/bins*histogramScale;
 const centers=Array.from({length:bins},(_,i)=>bins===1?low:
  low*(1-(i+.5)/bins)+high*((i+.5)/bins));
 const histogramBins=show.has('histogram')?centers.map(center=>({lower:center-width/2,upper:center+width/2})):[];
 const style=graph.formatting?.scatterStyle;
 return groups.flatMap((allRows,index)=>{
  if(dashboard&&grouped&&view?.mode==='single'&&view.selected!==categories.keys[index])return [];
  if(!allRows.length)return [];
  const rows=allRows.filter(i=>Number.isFinite(residual[i]));
  if(!dashboard&&!rows.length)return [];
  const group=grouped?view?.styles.find(item=>item.key===categories.keys[index]):null;
  const color=group?.markerColor??group?.color??style?.markerColor??template.layout.colorway[index%template.layout.colorway.length];
  const label=escape(dashboard&&group?.title?group.title:fits[index].label),n=rows.length;
  const display=pointDisplay(adaptive,displayLimit,allRows.length,320*200);
  const marker={color,symbol:group?.symbol??style?.symbol??'circle',
   size:group?.markerSize??adaptive.pointSize??(graph.overrides.markerSize??5)*(dashboard?display.factor:1),
   opacity:group?.opacity??adaptive.pointOpacity??style?.opacity??.8};
  const limit=adaptive.density==='light'?350:adaptive.density==='full'?1600:displayLimit;
  const sample=values=>Array.from({length:Math.min(values.length,limit)},(_,i)=>
   values[rankIndex(i,values.length,Math.min(values.length,limit))]);
  const samples=Math.min(n,limit),chosen=sample(rows);
  const seriesLine={color:group?.lineColor??group?.color??formatting?.lineColor??color,
   width:group?.lineWidth??formatting?.lineWidth??1.2,dash:group?.dash??formatting?.lineDash??'solid'};
  const ols=fits[index].ols,standardized=formatting?.standardized??false;
  const mode=formatting?.residualProbabilityView??'probability';
  const scale=standardized?1:ols?.residualSE||1;
  const probabilityPoint=(value,p)=>{
   const z=probabilityScore(normal,p);
   return mode==='qq'?[z*scale,value]:mode==='pp'?[modelCdf(normal,value/scale),p]:[value,z];
  };
  const sorted=show.has('probability')?[...rows].sort((a,b)=>residual[a]-residual[b]):[];
  const rankedRows=sample(sorted);
  const qq=rankedRows.map((row,i)=>{
   const rank=rankIndex(i,n,samples);
   return probabilityPoint(residual[row],distributionRankPosition(rank,rank+1,n));
  });
  const counts=Array(bins).fill(0);
  for(const row of rows){
   const fraction=(residual[row]/histogramScale-low/histogramScale)/span;
   counts[bins===1?0:Math.min(bins-1,Math.max(0,Math.floor(bins*fraction)))]++;
  }
  const points=(x,y,sourceRows,hover='X %{x:.5g}<br>Y %{y:.5g}')=>({type:'scatter',mode:'markers',x,y,marker,name:label,legendgroup:String(index),
   ...(dashboard?{customdata:sourceRows.map(i=>source[i]),hovertemplate:'Worksheet row %{customdata}<br>'+
    hover+'<extra>%{fullData.name}</extra>'}:{})});
  const point=(selected,xs,ys)=>points(selected.map(i=>xs[i]),selected.map(i=>ys[i]),selected);
  const probability=points(qq.map(row=>row[0]),qq.map(row=>row[1]),rankedRows,
   mode==='pp'?'Fitted %{x:.2%}<br>Empirical %{y:.2%}':mode==='probability'?'Residual %{x:.5g}<br>Probability %{text:.2%}':undefined);
  if(dashboard&&mode==='probability')probability.text=rankedRows.map((_,i)=>{
   const rank=rankIndex(i,n,samples);
   return distributionRankPosition(rank,rank+1,n);
  });
  const byPanel={
   probability:[probability],
   fitted:[point(chosen,regression.fitted,residual)],
   histogram:n?[{type:'bar',x:centers,y:counts,width,opacity:group?.opacity??settings.barOpacity??.5,marker:{color},name:label,legendgroup:String(index)}]:[],
   order:[{...point(chosen,source,residual),...(dashboard&&settings.connect!==false?{mode:'lines+markers',line:seriesLine}:{})}],
   ...(dashboard?extendedResidualTraces(data,{allRows,chosen:sample(allRows),residual,point,fit:fits[index],settings,show,
    marker,label,seriesLine,
    scale:scaleLocation,source}):{}),
  };
  if(dashboard&&show.has('histogram')&&n&&settings.histogramFit!==false&&ols?.regular&&high>low){
   const curve=histogramFit({fit:{method:'normal'},normal:{mean:0,deviation:scale},included:n},
    histogramBins,'count',settings.axes?.histogram?.x);
   if(curve)byPanel.histogram.push({type:'scatter',mode:'lines',x:curve.x,y:curve.values,
    line:{...seriesLine,color:settings.guideColor??seriesLine.color},hoverinfo:'skip'});
  }
  if(show.has('probability')&&n>2&&ols?.regular){
   const reference=[distributionRankPosition(0,1,n),distributionRankPosition(n-1,n,n)].map(p=>
    probabilityPoint(probabilityScore(normal,p)*scale,p));
   if(!dashboard||settings.guides!==false)byPanel.probability.push({type:'scatter',mode:'lines',
    x:reference.map(point=>point[0]),y:reference.map(point=>point[1]),
    showlegend:false,line:{color:settings.guideColor??seriesLine.color,dash:'dot',width:1},hoverinfo:'skip'});
   const band=regressionProbabilityBand(ols,allRows.map(i=>alignment.x[i]),allRows.map(i=>regression.leverage[i]),
    standardized,formatting?.residualProbabilityBand??'auto');
   if(band.reason)bandNotes.add(band.reason);
   if(band.points?.length>1){
    bandNotes.add(band.label);
    const outline=[...band.points.map(({hi,p})=>probabilityPoint(hi,p)),
     ...band.points.slice().reverse().map(({lo,p})=>probabilityPoint(lo,p))];
    byPanel.probability.unshift({type:'scatter',mode:'lines',x:outline.map(point=>point[0]),y:outline.map(point=>point[1]),
     fill:'toself',fillcolor:color,opacity:.15,line:{width:0},showlegend:false,hoverinfo:'skip',name:band.label});
   }
  }
  let legend=false;
  return panels.flatMap(([key],i)=>(byPanel[key]??[]).filter(trace=>trace.x.length).map(trace=>{
   const showlegend=!legend&&trace.name===label;
   if(showlegend)legend=true;
   return {...trace,...(dashboard?{legendgroup:String(index)}:{}),showlegend,xaxis:axis('x',i),yaxis:axis('y',i)};
  }));
 });
}

export function createRegressionDiagnostics({document,host,loadRenderer=()=>loadPlotly(document)}){
 let plot,renderer,job,exportFigure;
 let stopGrid;
 const charts=[];
 function clear(){
  job=null;
  stopGrid?.();stopGrid=null;
  for(const chart of charts.splice(0)){
   chart.stop?.();chart.sizing?.destroy();renderer?.purge(chart.element);
  }
  plot=null;renderer=null;exportFigure=null;host.hidden=true;host.replaceChildren();
 }
 function show(data,graph,view,{dashboard=false,onReady,onError,jumpToWorksheetRow,onDashboardChange}={}){
  clear();
  if(!data?.result?.regression)return;
  host.hidden=false;
  const heading=document.createElement('h4');
  heading.textContent=dashboard?'Residual360':'Residual diagnostics';
  const target=document.createElement('div');
  target.className='pp-regression-residuals';target.setAttribute('role','group');target.setAttribute('aria-label',dashboard?'Residual360 dashboard':'Four-in-one residual diagnostics');
  const chartSize=graph.formatting?.chartSize;
  if(!dashboard&&chartSize)target.style.width='min(100%, '+chartSize.width+'px)';
  host.append(heading,target);
  const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  const settings=graph.formatting?.regressionStyle?.dashboard??{};
  const separate=dashboard&&settings.view==='separate';
  const adaptive=adaptiveFormat(graph);
  const columnKey=separate?'separateColumns':'columns';
  const preferredColumns=settings[columnKey]??1;
  const columnsFor=(width,count)=>panelColumns(width,count,{...adaptive,panelColumns:preferredColumns},1,240);
  if(dashboard){
   const controls=document.createElement('div');controls.className='pp-residual360-view';
   function select(label,items,key,current){
    const wrapper=document.createElement('label'),input=document.createElement('select');
    wrapper.textContent=label+' ';input.setAttribute('aria-label',label);
    for(const [value,text] of items){
     const option=document.createElement('option');option.value=value;option.textContent=text;input.append(option);
    }
    input.value=current;input.disabled=!onDashboardChange;
    input.addEventListener('change',()=>onDashboardChange?.({[key]:key==='view'?input.value:Number(input.value)}));
    wrapper.append(input);controls.append(wrapper);
   }
   select('Display diagnostics',[['matrix','Matrix'],['separate','Separate plots']],'view',separate?'separate':'matrix');
   select('Plots per row',RESIDUAL360_COLUMNS.map(count=>[count,count]),columnKey,preferredColumns);
   target.before(controls);
  }
  const panels=dashboard?RESIDUAL_PANELS.filter(([id])=>!settings.panels||settings.panels.includes(id)):RESIDUAL_PANELS.slice(0,4);
  const bandNotes=new Set(),traces=residualSeries(data,graph,template,view,bandNotes,panels,dashboard);
  const histogramIndex=panels.findIndex(([id])=>id==='histogram'),histogramBounds=settings.axes?.histogram?.y;
  const histogramRange=dashboard&&histogramIndex>=0&&histogramBounds?showHistogramFit(plotlyBounds(histogramBounds),
   histogramFitExtent(traces.filter(trace=>trace.xaxis===axis('x',histogramIndex)&&trace.mode==='lines')
    .map(trace=>({values:trace.y})))):null;
  if(dashboard){
   if(panels.some(([id])=>id==='acf'))bandNotes.add('ACF follows usable worksheet order within each fit. Dashed bounds are approximate white-noise guides.');
   if(panels.some(([id])=>id==='cook')&&settings.guides!==false)bandNotes.add(settings.cookLimit===undefined?
    'Cook’s distance guide uses 4/n for each fit.':'Cook’s distance uses the configured guide.');
   if(data.result.alignment.x.length>displayLimit)bandNotes.add('Dense panels display sampled points. Fits, histogram counts and ACF use all usable rows.');
   if(histogramRange?.range.some((value,index)=>value!==histogramBounds[index]))
    bandNotes.add('The residual histogram scale expands to keep the normal fit visible.');
  }
  if(bandNotes.size){
   const note=document.createElement('p');note.className='pp-note';note.textContent=[...bandNotes].join(' · ');host.append(note);
  }
  const mode=graph.formatting?.regressionStyle?.residualProbabilityView??'probability';
  if(!traces.length){
   target.textContent=graph.formatting?.regressionStyle?.standardized?
    'Standardized residuals require a fit with positive residual variance and leverage below one.':
    'A fitted model is required to plot residuals.';
   return;
  }
  const token={};job=token;
  const rowLookup=dashboard&&jumpToWorksheetRow?document.createElement('form'):null;
  let rowInput,rowButton,selectRow;
  if(rowLookup){
   const {alignment,categories,regression}=data.result;
   const label=document.createElement('label');
   label.textContent='Inspect worksheet row ';
   rowInput=document.createElement('input');
   Object.assign(rowInput,{type:'number',min:1,step:1,required:true});
   label.append(rowInput);
   rowButton=document.createElement('button');rowButton.type='submit';rowButton.disabled=true;
   rowButton.textContent='Go to worksheet row';
   const lookupStatus=document.createElement('p');lookupStatus.setAttribute('role','status');
   selectRow=row=>{
    rowInput.value=String(row);rowButton.disabled=false;rowButton.textContent='Go to worksheet row '+row;
    lookupStatus.textContent='';
   };
   rowInput.addEventListener('input',()=>{
    rowButton.disabled=!rowInput.validity.valid;
    rowButton.textContent='Go to worksheet row';
    lookupStatus.textContent='';
   });
   rowLookup.addEventListener('submit',event=>{
    event.preventDefault();
    const row=rowInput.valueAsNumber,index=alignment.sourceIndices.indexOf(row-1);
    const single=data.request.options.linearFit==='category'&&view?.mode==='single';
    if(index<0||!Number.isFinite(regression.residual[index])||
      single&&categories.keys[categories.membership[index]]!==view.selected){
     lookupStatus.textContent='Enter a worksheet row included in the displayed fit.';
     return;
    }
    jumpToWorksheetRow({...data.request.source,columnId:data.request.source.yColumnId},row);
   });
   rowLookup.append(label,rowButton,lookupStatus);target.before(rowLookup);
  }
  const figure=(plotPanels,plotTraces,width,manualHeight,{single=false,separateExport=false}={})=>{
   const columns=single?1:dashboard?columnsFor(width,plotPanels.length):width<640?1:2;
   const rows=Math.ceil(plotPanels.length/columns);
   const automaticHeight=single?Math.max(300,Math.round(width*9/16)):separateExport?rows*360+40:rows*255+40;
   const height=manualHeight==null?automaticHeight:dashboard?manualHeight:Math.max(rows*180+85,manualHeight);
   const layout={template,width,height,margin:{l:62,r:32,t:56,b:54},
    showlegend:graph.legend,barmode:'overlay',annotations:[],shapes:[],...(dashboard?{uirevision:'residual360'}:{})};
   if(dashboard&&graph.title&&!single)layout.title={text:escape(graph.title)};
   for(const [i,[id,heading,xLabel,yLabel]] of plotPanels.entries()){
    const col=i%columns,row=Math.floor(i/columns),gap=columns>1?.095+(adaptive.panelGap??12)/width:0,share=(1-gap*(columns-1))/columns;
    const left=col*(share+gap);
    const x=[left,left+share],top=1-row/rows,y=[single?0:top-.68/rows,top];
    const axisLabel=label=>label==='Residual'&&graph.formatting?.regressionStyle?.standardized?'Standardized residual':label;
    const panel=settings.axes?.[id]??{};
    layout[axis('xaxis',i)]={domain:x,anchor:axis('y',i),title:{text:escape(panel.xTitle||(id==='predictor'?data.xColumn?.name:null)||axisLabel(xLabel))},fixedrange:!dashboard,nticks:5,
     showgrid:graph.formatting?.horizontalGrid??graph.grid};
    layout[axis('yaxis',i)]={domain:y,anchor:axis('x',i),title:{text:escape(panel.yTitle||axisLabel(yLabel))},fixedrange:!dashboard,nticks:5,
     zeroline:['fitted','order','leverage','acf','predictor'].includes(id)&&settings.guides!==false,showgrid:graph.formatting?.verticalGrid??graph.grid};
    if(id==='probability'&&mode!=='probability'){
     layout[axis('xaxis',i)].title.text=mode==='qq'?'Fitted residual quantile':'Fitted probability';
     layout[axis('yaxis',i)].title.text=mode==='qq'?'Observed residual quantile':'Empirical probability';
     if(mode==='pp')for(const key of ['xaxis','yaxis'])Object.assign(layout[axis(key,i)],{range:[0,1],tickformat:'.0%'});
    }
    if(id==='probability'&&mode==='probability'){
     const vertical=layout[axis('yaxis',i)];
     vertical.tickmode='array';
     vertical.tickvals=probabilityTicks.map(p=>probabilityScore(normal,p));
     vertical.ticktext=probabilityTicks.map(p=>Math.round(100*p)+'%');
    }
    const coordinate=(value,key)=>id!=='probability'||mode==='qq'||mode==='probability'&&key==='x'?value:
     mode==='pp'?value>=0&&value<=100?value/100:null:
      value>0&&value<100?probabilityScore(normal,value/100):null;
    for(const key of ['x','y']){
     const targetAxis=layout[axis(key+'axis',i)];
     if(panel[key+'Title'])targetAxis.title.text=escape(panel[key+'Title']);
     if(panel[key]){
      const bounds=panel[key].map(value=>value===null?null:coordinate(value,key));
      if(bounds.some(value=>value!==null))Object.assign(targetAxis,plotlyBounds(bounds));
     }
     const guide=panel[key+'Guide'];
     const position=guide===undefined?null:coordinate(guide,key);
     if(position!==null){
      const elseAxis=key==='x'?'y':'x';
      layout.shapes.push({type:'line',[key+'ref']:axis(key,i),[elseAxis+'ref']:axis(elseAxis,i)+' domain',
       [key+'0']:position,[key+'1']:position,[elseAxis+'0']:0,[elseAxis+'1']:1,
       line:{color:settings.guideColor??template.layout.font.color,width:1,dash:'dash'}});
     }
    }
    if(histogramRange&&id==='histogram')Object.assign(layout[axis('yaxis',i)],histogramRange);
    const title=id==='probability'&&mode!=='probability'?(mode==='qq'?'Residual Q–Q plot':'Residual P–P plot'):
     dashboard?heading:headings[i];
    layout.annotations.push({xref:'paper',yref:'paper',x:(x[0]+x[1])/2,xanchor:'center',y:top,yanchor:'bottom',showarrow:false,text:escape(panel.title||title)});
    if(dashboard&&!plotTraces.some(trace=>trace.xaxis===axis('x',i)&&trace.x.some(Number.isFinite))){
     layout.annotations.push({xref:'paper',yref:'paper',x:(x[0]+x[1])/2,xanchor:'center',y:(y[0]+y[1])/2,showarrow:false,
      text:'Unavailable for this fit'});
    }
   }
   setPlotlyAdaptiveLayout(layout,plotlyAdaptiveUpdate(graph,layout,plotTraces,width,height));
   return {data:orderPlotlyLegend(plotTraces,graph),layout};
  };
  const config=dashboard?{displaylogo:false,displayModeBar:'hover',scrollZoom:false,modeBarButtons:[
   ['zoom2d','pan2d','select2d','lasso2d'],['zoomIn2d','zoomOut2d','autoScale2d','resetScale2d'],
  ]}:{displayModeBar:false,staticPlot:false,scrollZoom:false};
  const getWidth=element=>Math.max(dashboard?180:302,Math.min(2400,element.clientWidth||800));
  const register=(element,measure,plotPanels,plotTraces,sizing,sizeTarget=element)=>{
   const state={element,sizing,sizeTarget};charts.push(state);
   let size,bound=false,updating=false,pending=false;
   state.render=async library=>{
    if(updating){pending=true;return;}
    if(job!==token)return;
    const dims=measure();
    if(size&&dims.every((value,index)=>value===size[index]))return;
    size=dims;updating=true;
    try{
     const {data,layout}=figure(plotPanels,plotTraces,...dims,{single:separate});
     await library.react(element,data,layout,config);
     if(job!==token)library.purge(element);
     else if(rowLookup&&!bound){
      bound=true;
      element.on('plotly_click',event=>{
       const row=event.points.find(point=>Number.isInteger(point.customdata))?.customdata;
       if(row)selectRow(row);
      });
     }
    }finally{
     updating=false;
     if(pending){pending=false;void state.render(library).catch(fail);}
    }
   };
  };
  if(separate){
   target.removeAttribute('aria-label');target.classList.add('pp-residual360-separate');
   const resizeGrid=()=>{
    target.style.setProperty('--pp-residual360-columns',columnsFor(getWidth(target),panels.length));
   };
   if(adaptive.panelGap!==undefined)target.style.gap=adaptive.panelGap+'px';
   stopGrid=observeChartSize(target,resizeGrid);resizeGrid();
   const groupNames=new Map(traces.filter(trace=>trace.showlegend).map(trace=>[trace.legendgroup,trace.name]));
   const panelSizes={...settings.panelSizes};
   for(const [index,panel] of panels.entries()){
    const [id,title]=panel,card=document.createElement('section'),canvas=document.createElement('div'),element=document.createElement('div');
    const label=settings.axes?.[id]?.title||title;
    card.setAttribute('aria-label',label);element.dataset.ppChartFrame='';element.setAttribute('aria-label',label+' chart');
    canvas.append(element);target.append(card);
    const sizing=createChartSizingView(document,canvas,(key,size)=>{
     if(size)panelSizes[key]=size;
     else delete panelSizes[key];
     onDashboardChange?.({panelSizes:{...panelSizes}});
    });
    card.append(sizing.controls,sizing.viewport);sizing.load(id,panelSizes[id]);
    const seen=new Set();
    const ownTraces=traces.filter(trace=>trace.xaxis===axis('x',index)).map(trace=>{
     const group=trace.legendgroup,showlegend=!seen.has(group)&&groupNames.has(group)&&trace.name===groupNames.get(group);
     if(showlegend)seen.add(group);
     return {...trace,xaxis:'x',yaxis:'y',showlegend};
    });
    register(element,()=>[getWidth(canvas),chartHeight(element)], [panel],ownTraces,sizing,canvas);
   }
   exportFigure=()=>figure(panels,traces,getWidth(target),null,{separateExport:true});
  }else{
   if(dashboard)target.dataset.ppChartFrame='';
   plot=target;
   register(target,()=>[getWidth(target),dashboard?chartHeight(target):chartSize?.height],panels,traces);
  }
  const fail=()=>{
   if(job!==token)return;
   for(const chart of charts){chart.stop?.();chart.sizing?.destroy();renderer?.purge(chart.element);}
   target.textContent='Residual plots could not render. The regression summary and residual CSV are still available.';onError?.();
  };
  loadRenderer().then(async library=>{
   if(job!==token)return;
   renderer=library;
   for(const chart of charts.slice()){
    if(job!==token)return;
    await chart.render(library);
    if(job!==token)return;
    chart.stop=observeChartSize(chart.sizeTarget,()=>void chart.render(library).catch(fail));
    void chart.render(library).catch(fail);
   }
   onReady?.();
  }).catch(fail);
 }
 return {clear,show,async image(format='svg'){
  if(!renderer)throw new Error('Wait for the residual plots to finish rendering.');
  if(exportFigure){
   const figure=exportFigure();
   return renderer.toImage(figure,{format,width:figure.layout.width,height:figure.layout.height});
  }
  if(!plot?._fullLayout)throw new Error('Wait for the residual plots to finish rendering.');
  const {width,height}=plot._fullLayout;
  return renderer.toImage(plot,{format,width,height});
 }};
}
