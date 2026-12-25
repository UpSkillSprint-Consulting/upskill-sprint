import {applyFusionSizeKey,fusionSizeKey} from './scatter-fusion-key.mjs';
import {applyFusionFrame,fusionToolbar} from './scatter-fusion-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {defaultScatterStyle,mergeScatterCategories,scatterSampleIndex,scatterSeriesOrder,SCATTER_DUAL_AXIS_LIMIT,SCATTER_SVG_LIMIT} from './scatter-design.mjs';
import {formatScatterX,scatterTimeLayout} from './scatter-axes.mjs';
import {DEFAULT_FRAME_MS,indexScatterFrames} from './scatter-frames.mjs';
import {MAX_EPOCH_MS} from './temporal.mjs';
import {chartHeight,observeChartSize} from './chart-sizing.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {adaptiveFormat,axisUnit,orderPlotlyLegend,panelColumns,plotlyAdaptiveUpdate,pointDisplay,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';

const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const suffix=index=>index===0?'':String(index+1);

function extent(arrays,date=false){
 let min=Infinity,max=-Infinity;
 for(const array of arrays)for(const value of array){min=Math.min(min,value);max=Math.max(max,value);}
 if(!Number.isFinite(min))return {};
 const difference=max-min;
 const margin=min===max?(date?43_200_000:(Math.abs(min)*.05||1)):Number.isFinite(difference)?difference*.06:0;
 const low=Number.isFinite(min-margin)?min-margin:min,high=Number.isFinite(max+margin)?max+margin:max;
 return {range:date?[Math.max(-MAX_EPOCH_MS,low),Math.min(MAX_EPOCH_MS,high)].map(value=>formatScatterX(value,'datetime')):[low,high]};
}

const MIN_FACET_PANEL_HEIGHT=190;

function facetsLayout(input,labels,columns,secondary,theme,rowGap,panelHeight){
 const layout={...input,annotations:[],showlegend:secondary&&input.showlegend};
 delete layout.xaxis;delete layout.yaxis;
 const rows=Math.ceil(labels.length/columns),gapX=secondary ? .18 : .12;
 const innerHeight=rows*panelHeight+(rows-1)*rowGap;
 labels.forEach((label,index)=>{
  const column=index%columns,row=Math.floor(index/columns);
  const xDomain=[column/columns,(column+1-gapX)/columns];
  const top=row*(panelHeight+rowGap);
  const yDomain=[1-(top+panelHeight)/innerHeight,1-top/innerHeight];
  const x='x'+suffix(index),y='y'+suffix(index),right='y'+suffix(labels.length+index);
  layout['xaxis'+suffix(index)]={...input.xaxis,anchor:y,domain:xDomain};
  layout['yaxis'+suffix(index)]={...input.yaxis,anchor:x,domain:yDomain};
  if(secondary)layout['yaxis'+suffix(labels.length+index)]={...input.yaxis3,anchor:x,overlaying:y,side:'right'};
  layout.annotations.push({xref:'paper',yref:'paper',x:(xDomain[0]+xDomain[1])/2,y:yDomain[1],
   yanchor:'bottom',yshift:6,text:escape(label),showarrow:false,font:{color:theme.layout.font.color}});
 });
 return layout;
}

function sampleFacets(series,positions,limit){
 const count=positions?.length??series.alignment.x.length;
 if(!series.categories||count<=limit)return positions;
 const members=series.categories.membership,counts=new Uint32Array(series.categories.keys.length);
 for(let index=0;index<count;index++)counts[members[positions?.[index]??index]]++;
 const groups=counts.filter(size=>size>0).length;
 const quota=counts.map(size=>size?Math.min(size,1+Math.floor((limit-groups)*size/count)):0);
 const seen=new Uint32Array(quota.length),taken=new Uint32Array(quota.length),sample=[];
 for(let index=0;index<count;index++){
  const position=positions?.[index]??index,member=members[position],rank=seen[member]++;
  if(taken[member]===quota[member])continue;
  const next=quota[member]===1?0:scatterSampleIndex(taken[member],quota[member],counts[member]);
  if(rank===next){sample.push(position);taken[member]++;}
 }
 return sample;
}

export function createScatterPresentation({document,host,scatter,options,makeTraces,loadRenderer,onError,onReady}){
 const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
 const interactive=Boolean(scatter.fusion);
 const settings=options.formatting?.presentation??{},style=options.formatting?.scatterStyle??defaultScatterStyle();
 const group=element('div');group.className='pp-presentation';
 const category=mergeScatterCategories(scatter.categories,scatter.secondary?.categories);
 const facets=Boolean(settings.facetColumns&&category?.keys.length);
 const keys=facets?scatterSeriesOrder(category.keys,style.seriesOrder):[];
 const labels=keys.map(key=>category.labels[category.keys.indexOf(key)]);
 const secondary=scatter.secondary,frames=scatter.frames,count=frames?.times.length??0;
 const primaryFrames=count?indexScatterFrames(frames.primary.membership,count):[];
 const secondaryFrames=count&&secondary?indexScatterFrames(frames.secondary.membership,count):[];
 const cap=secondary?SCATTER_DUAL_AXIS_LIMIT:SCATTER_SVG_LIMIT,adaptive=adaptiveFormat(options);
 const plot=element('div');plot.className='pp-result-plot pp-presentation-plot pp-scatter-plot'+(facets?' pp-scatter-facets':'');plot.inert=!interactive;
 if(interactive){plot.setAttribute('role','region');plot.setAttribute('aria-label','Scatter & Bubble Fusion presentation chart');}
 else plot.setAttribute('aria-hidden','true');
 plot.dataset.ppChartFrame='';
 const xLabel=axisUnit(options.horizontalLabel||scatter.xLabel,adaptive,false),yLabel=axisUnit(options.verticalLabel||scatter.yLabel,adaptive,true);
 const axes=element('p','X: '+xLabel+'. Y: '+yLabel+(secondary?'. Secondary Y: '+secondary.yLabel:'')+'.');
 axes.className='pp-note';
 const description=element('p','Presentation views show the scatter series. Marginals, guides, fits, error bars, custom point hover, point selection, and the X range slider are available in the standard view.');
 description.className='pp-note';
 const sampling=element('p');sampling.className='pp-note';sampling.hidden=true;
 group.append(axes,description,sampling);
 if(facets){
  const panelList=element('ul');panelList.setAttribute('aria-label','Facet panels');
  for(const label of labels)panelList.append(element('li',label));
  group.append(panelList);
 }
 if(frames&&!count)group.append(element('p','No eligible pairs have an animation time.'));
 const controls=element('div');controls.className='pp-frame-controls';controls.setAttribute('role','group');
 controls.setAttribute('aria-label','Time animation');
 const button=text=>{const item=element('button',text);item.type='button';return item;};
 const previous=button('Previous frame'),play=button('Play animation'),next=button('Next frame');
 const frameLabel=element('label','Frame '),slider=element('input'),status=element('p');
 Object.assign(slider,{type:'range',min:1,max:Math.max(1,count),value:1,step:1});
 status.setAttribute('role','status');
 frameLabel.append(slider);controls.append(previous,play,next,frameLabel,status);
 if(count)group.append(controls);
 group.append(plot);host.append(group);

 let active=true,ready=false,renderer,timer,stopResize,playing=false,index=0,ticket=0;
 let pending=Promise.resolve(),width=0,height=0;
 let soughtHeight;
 const theme=createPlotlyThemeTemplate(options.presetId,options.overrides);
 const formatting=options.formatting;
 const fontSize=theme.layout.font.size;
 // Budget separately for the upper panel's tick labels and axis title,
 // and the next panel's title. Wrapped date ticks can occupy two lines.
 const tickRoom=fontSize*(formatting?.horizontalTickAngle===90?9:formatting?.horizontalTickAngle===45?6:3);
 const rowGap=Math.ceil(tickRoom+fontSize*3+40)+(adaptive.panelGap??0);
 const xRange=extent([scatter.alignment.x,...(secondary?[secondary.alignment.x]:[])],Boolean(scatter.dateType));
 const yRange=extent([scatter.alignment.y]),secondRange=secondary?extent([secondary.alignment.y]):null;
 const dateAxis=scatter.dateType?scatterTimeLayout(formatting?.timeAxis,scatter.dateType):{};
 const bounds=formatting?.axisBounds;
 const base={
  template:theme,title:{text:escape(options.title)},showlegend:options.legend,
  margin:{l:54,r:secondary?54:24,t:facets||options.title?50:18,
   b:facets?Math.max(52,Math.ceil(tickRoom+fontSize*1.5)):52},
  xaxis:{title:{text:escape(xLabel)},showgrid:formatting?.horizontalGrid??options.grid,automargin:true,
   type:'linear',...xRange,...dateAxis,fixedrange:!interactive,rangeslider:{visible:false},
   ...(scatter.dateType?{}:plotlyBounds(bounds?.x,xRange.range)),
   ...(formatting?.horizontalTickAngle!=null?{tickangle:formatting.horizontalTickAngle}:{})},
  yaxis:{title:{text:escape(yLabel)},showgrid:formatting?.verticalGrid??options.grid,automargin:true,
   type:'linear',...plotlyBounds(bounds?.y,yRange.range),fixedrange:!interactive},
  ...(secondary?{yaxis3:{title:{text:escape(secondary.yLabel)},overlaying:'y',side:'right',fixedrange:!interactive,automargin:true,
   type:'linear',...plotlyBounds(bounds?.secondary,secondRange.range)}}:{}),
 };
 function frameTitle(at){
  const type=frames.interval==='exact'?frames.type:'date';
  return formatScatterX(frames.times[at],type);
 }
 function showFrame(at,pairs,raw){
  sampling.hidden=pairs>=raw;
  sampling.textContent=sampling.hidden?'':'Showing '+pairs.toLocaleString()+' of '+raw.toLocaleString()+' eligible pairs as a display sample.';
  if(!count)return;
  slider.setAttribute('aria-valuetext',frameTitle(at));
  status.textContent='Frame '+(at+1)+' of '+count+' · '+frameTitle(at)+' · '+raw.toLocaleString()+' eligible pairs.';
 }
 function updateControls(){
  slider.value=String(index+1);slider.disabled=!ready||count<2;
  const atStart=index===0,atEnd=index>=count-1;
  // Keep keyboard focus on the step button when it reaches a boundary.
  previous.disabled=!ready;next.disabled=!ready;
  previous.setAttribute('aria-disabled',String(!ready||atStart));
  next.setAttribute('aria-disabled',String(!ready||atEnd));
  play.disabled=!ready||count<2;play.textContent=playing?'Pause animation':'Play animation';
  // Continuous playback remains visible. Announce the resulting frame when paused.
  status.setAttribute('aria-busy',String(playing));
 }
 function stop(){playing=false;document.defaultView.clearTimeout(timer);updateControls();}
 function schedule(){
  document.defaultView.clearTimeout(timer);
  if(!active||!playing)return;
  if(index>=count-1){stop();return;}
  timer=document.defaultView.setTimeout(()=>seek(index+1),settings.frameMs??DEFAULT_FRAME_MS);
 }
 function draw(){
  const at=index,current=++ticket;
  document.defaultView.clearTimeout(timer);
  pending=pending.then(async()=>{
   if(!active||current!==ticket)return;
   width=plot.clientWidth;
   const columns=facets?panelColumns(width,labels.length,adaptive,settings.facetColumns,240):1;
   const rows=Math.ceil(labels.length/columns);
   const panelWidth=(width-base.margin.l-base.margin.r)/columns*(secondary ? .82 : .88);
   soughtHeight=chartHeight(plot);
   const reserved=(rows-1)*rowGap+base.margin.t+base.margin.b;
   const panelHeight=soughtHeight?Math.max(MIN_FACET_PANEL_HEIGHT,Math.round((soughtHeight-reserved)/rows)):
    Math.max(MIN_FACET_PANEL_HEIGHT,Math.round(panelWidth/1.5));
   height=facets?rows*panelHeight+(rows-1)*rowGap+base.margin.t+base.margin.b:plot.clientHeight;
   if(facets)plot.style.height=height+'px';
   const layout={...(facets?facetsLayout(base,labels,columns,Boolean(secondary),theme,rowGap,panelHeight):base),width,height,
    ...(interactive?{dragmode:'zoom',uirevision:'fusion-presentation'}:{})};
   const positions=count?primaryFrames[at]:null,otherPositions=count?secondaryFrames[at]:null;
   const display=pointDisplay(adaptive,cap,positions?.length??scatter.alignment.x.length,width*height);
   const primaryLimit=display.limit;
   const sample=facets?sampleFacets(scatter,positions,primaryLimit):positions;
   const all=[...makeTraces(scatter,theme,style,primaryLimit,sample,display)];
   if(secondary)all.push(...makeTraces({...secondary,dateType:scatter.dateType,secondaryAxis:true},theme,style,primaryLimit,
    facets?sampleFacets(secondary,otherPositions,primaryLimit):otherPositions,display));
   const traces=all.map(({pointCount,legendrank,...trace})=>{
    if(!facets)return {...trace,legendrank,type:'scatter'};
    const second=trace.yaxis==='y3',series=second?secondary:scatter;
    const panel=keys.indexOf(series.categories.keys[legendrank-(second?100:0)]);
    return {...trace,type:'scatter',legendrank,xaxis:'x'+suffix(panel),yaxis:'y'+suffix(second?labels.length+panel:panel)};
   });
   // Keep both axes mounted when a particular frame has no points on one of them.
   const panels=facets?labels.length:1;
   for(let panel=0;panel<panels;panel++){
    const xaxis='x'+suffix(panel),yaxis='y'+suffix(panel);
    const axisIds=secondary?[yaxis,facets?'y'+suffix(panels+panel):'y3']:[yaxis];
    for(const axis of axisIds){
     if(!traces.some(trace=>(trace.xaxis??'x')===xaxis&&(trace.yaxis??'y')===axis)){
      traces.push({type:'scatter',x:[null],y:[null],xaxis,yaxis:axis,showlegend:false,hoverinfo:'skip'});
     }
    }
   }
   if(facets&&adaptive.panelAxes==='independent'){
    for(const [key,axis] of Object.entries(layout)){
     if(!/^[xy]axis\d*$/.test(key))continue;
     const requested=options.formatting?.axisBounds?.[key[0]];
     delete axis.range;delete axis.autorange;
     Object.assign(axis,plotlyBounds(requested));
    }
   }
   if(interactive){
    applyFusionFrame(layout,scatter.fusion.settings,theme);
    if(!facets){
     const legendCount=new Set(traces.filter(trace=>trace.showlegend!==false&&trace.name).map(trace=>trace.name)).size;
     const key=fusionSizeKey(scatter,options,theme,escape,{width,height,margin:base.margin,legendCount,secondary:Boolean(secondary)});
     applyFusionSizeKey(layout,{margin:base.margin,shapes:[],annotations:[]},key,height);
    }
   }
   setPlotlyAdaptiveLayout(layout,plotlyAdaptiveUpdate(options,layout,traces,width,height));
   await renderer.react(plot,orderPlotlyLegend(traces,options),layout,interactive?fusionToolbar():{staticPlot:true,displayModeBar:false});
   if(!active){renderer.purge(plot);return;}
   if(current!==ticket)return;
   const pairs=all.reduce((total,trace)=>total+(trace.pointCount??trace.x.length),0);
   const raw=(positions?.length??scatter.alignment.x.length)+(otherPositions?.length??secondary?.alignment.x.length??0);
   showFrame(at,pairs,raw);
   if(!ready){ready=true;onReady?.();}
   updateControls();schedule();
  }).catch(()=>{if(active){stop();onError();}});
  return pending;
 }
 function seek(at){index=at;updateControls();draw();}
 slider.addEventListener('input',()=>{
  const at=Number(slider.value)-1;
  stop();seek(at);
 });
 previous.addEventListener('click',()=>{if(index>0){stop();seek(index-1);}});
 next.addEventListener('click',()=>{if(index<count-1){stop();seek(index+1);}});
 play.addEventListener('click',()=>{
  if(playing){stop();return;}
  playing=true;updateControls();
  if(index===count-1)seek(0);else schedule();
 });
 updateControls();
 const initialized=Promise.resolve().then(async()=>{
  renderer=await loadRenderer();
  if(!active)return;
  await draw();
  if(active)stopResize=observeChartSize(plot,()=>{
   if(active&&plot.clientWidth&&(plot.clientWidth!==width||chartHeight(plot)!==soughtHeight||!facets&&plot.clientHeight!==height))draw();
  });
 }).catch(()=>{if(active)onError();});
 return {
  async image(format){
   await initialized;await pending;
   if(!active||!ready)throw new Error('Wait for the chart to finish rendering.');
   stop();
   const scale=Math.max(1,640/width,400/height);
   return renderer.toImage(plot,{format,width:Math.round(width*scale),height:Math.round(height*scale)});
  },
  dispose(){active=false;stop();stopResize?.();group.remove();if(ready)renderer.purge(plot);},
 };
}
