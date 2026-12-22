import {distributionRankPosition} from './probability-plotting-position.mjs';
import {probabilityScore} from './distribution-fit.mjs';
import {modelCdf} from './distribution-fit.mjs';
import {regressionProbabilityBand} from './regression-probability-bands.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {orderPlotlyLegend,plotlyAdaptiveUpdate,setPlotlyAdaptiveLayout} from './adaptive-chart-format.mjs';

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
const xLabels=['Residual','Fitted value','Residual','Worksheet row'];
const yLabels=['Normal probability','Residual','Count','Residual'];
const probabilityTicks=[.01,.05,.25,.5,.75,.95,.99];
const axis=(name,i)=>name+(i===0?'':i+1);
const rankIndex=(i,n,shown)=>Math.floor(i*(n-1)/Math.max(1,shown-1));

function residualSeries(data,graph,template,view,bandNotes){
 const {alignment,categories,fits,regression}=data.result;
 const formatting=graph.formatting?.regressionStyle;
 const residual=formatting?.standardized?regression.standardized:regression.residual;
 const grouped=data.request.options.linearFit==='category';
 const groups=fits.map(()=>[]);
 for(let i=0;i<residual.length;i++)
  if(Number.isFinite(regression.residual[i]))groups[grouped?categories.membership[i]:0].push(i);
 let low=Infinity,high=-Infinity;
 for(const value of residual)if(Number.isFinite(value)){low=Math.min(low,value);high=Math.max(high,value);}
 const scale=Math.max(Math.abs(low),Math.abs(high),Number.MIN_VALUE);
 const span=high/scale-low/scale;
 const bins=span>0?formatting?.bins??Math.min(40,Math.max(5,Math.ceil(Math.sqrt(alignment.x.length)))):1;
 const width=bins===1?Math.max(1,Math.abs(low)*.1):span/bins*scale;
 const centers=Array.from({length:bins},(_,i)=>bins===1?low:
  low*(1-(i+.5)/bins)+high*((i+.5)/bins));
 const style=graph.formatting?.scatterStyle;
 return groups.flatMap((allRows,index)=>{
  const rows=allRows.filter(i=>Number.isFinite(residual[i]));
  if(!rows.length)return [];
  const group=grouped?view?.styles.find(item=>item.key===categories.keys[index]):null;
  const color=group?.markerColor??group?.color??style?.markerColor??template.layout.colorway[index%template.layout.colorway.length];
  const label=escape(fits[index].label),n=rows.length;
  const marker={color,symbol:group?.symbol??style?.symbol??'circle',size:group?.markerSize??graph.overrides.markerSize??5,
   opacity:group?.opacity??style?.opacity??.8};
  const samples=Math.min(n,displayLimit);
  const sorted=[...rows].sort((a,b)=>residual[a]-residual[b]);
  const chosen=Array.from({length:samples},(_,i)=>rows[rankIndex(i,n,samples)]);
  const ols=fits[index].ols,standardized=formatting?.standardized??false;
  const mode=formatting?.residualProbabilityView??'probability';
  const scale=standardized?1:ols?.residualSE||1;
  const probabilityPoint=(value,p)=>{
   const z=probabilityScore(normal,p);
   return mode==='qq'?[z*scale,value]:mode==='pp'?[modelCdf(normal,value/scale),p]:[value,z];
  };
  const qq=Array.from({length:samples},(_,i)=>{
   const rank=rankIndex(i,n,samples);
   return probabilityPoint(residual[sorted[rank]],distributionRankPosition(rank,rank+1,n));
  });
  const counts=Array(bins).fill(0);
  for(const row of rows){
   const fraction=(residual[row]/scale-low/scale)/span;
   counts[bins===1?0:Math.min(bins-1,Math.max(0,Math.floor(bins*fraction)))]++;
  }
  const points=(i,x,y)=>({type:'scatter',mode:'markers',x,y,marker,name:label,legendgroup:String(index),showlegend:i===0,
   xaxis:axis('x',i),yaxis:axis('y',i)});
  const traces=[points(0,qq.map(row=>row[0]),qq.map(row=>row[1])),
   points(1,chosen.map(row=>regression.fitted[row]),chosen.map(row=>residual[row])),
   {type:'bar',xaxis:'x3',yaxis:'y3',x:centers,y:counts,width,opacity:.5,marker:{color},name:label,legendgroup:String(index),showlegend:false},
   points(3,chosen.map(row=>alignment.sourceIndices[row]+1),chosen.map(row=>residual[row]))];
  if(n>2&&ols?.regular){
   const reference=[distributionRankPosition(0,1,n),distributionRankPosition(n-1,n,n)].map(p=>
    probabilityPoint(probabilityScore(normal,p)*scale,p));
   traces.push({type:'scatter',mode:'lines',x:reference.map(point=>point[0]),y:reference.map(point=>point[1]),
    showlegend:false,line:{color,dash:'dot',width:1},hoverinfo:'skip'});
   const band=regressionProbabilityBand(ols,allRows.map(i=>alignment.x[i]),allRows.map(i=>regression.leverage[i]),
    standardized,formatting?.residualProbabilityBand??'auto');
   if(band.reason)bandNotes.add(band.reason);
   if(band.points?.length>1){
    bandNotes.add(band.label);
    const outline=[...band.points.map(({hi,p})=>probabilityPoint(hi,p)),
     ...band.points.slice().reverse().map(({lo,p})=>probabilityPoint(lo,p))];
    traces.unshift({type:'scatter',mode:'lines',x:outline.map(point=>point[0]),y:outline.map(point=>point[1]),
     fill:'toself',fillcolor:color,opacity:.15,line:{width:0},showlegend:false,hoverinfo:'skip',name:band.label});
   }
  }
  return traces;
 });
}

export function createRegressionDiagnostics({document,host}){
 let plot,renderer,observer,job;
 function clear(){
  job=null;observer?.disconnect();observer=null;
  if(plot)renderer?.purge(plot);
  plot=null;renderer=null;host.hidden=true;host.replaceChildren();
 }
 function show(data,graph,view){
  clear();
  if(!data?.result?.regression)return;
  host.hidden=false;
  const heading=document.createElement('h4');
  heading.textContent='Residual diagnostics';
  const target=document.createElement('div');
  target.className='pp-regression-residuals';target.setAttribute('aria-label','Four-in-one residual diagnostics');
  const chartSize=graph.formatting?.chartSize;
  if(chartSize)target.style.width='min(100%, '+chartSize.width+'px)';
  host.append(heading,target);
  const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  const bandNotes=new Set(),traces=residualSeries(data,graph,template,view,bandNotes);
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
  const token={};job=token;plot=target;
  let loaded,width=0;
  const render=async()=>{
   const now=Math.max(302,Math.min(chartSize?2400:1200,target.clientWidth||800));
   if(now===width||job!==token)return;
   width=now;
   const stacked=width<640,rows=stacked?4:2;
   const layout={template,width,height:chartSize?Math.max(rows*150+85,chartSize.height):rows*255+40,margin:{l:62,r:32,t:56,b:54},
    showlegend:graph.legend,barmode:'overlay',annotations:[],shapes:[]};
   for(let i=0;i<4;i++){
    const col=stacked?0:i%2,row=stacked?i:Math.floor(i/2);
    const x=stacked?[0,1]:[col*.56,col*.56+.44],top=1-row/rows,y=[top-1/rows+(stacked?.15:.17),top];
    const axisLabel=label=>label==='Residual'&&graph.formatting?.regressionStyle?.standardized?'Standardized residual':label;
    layout[axis('xaxis',i)]={domain:x,anchor:axis('y',i),title:{text:axisLabel(xLabels[i])},fixedrange:true,nticks:5,
     showgrid:graph.formatting?.horizontalGrid??graph.grid};
    layout[axis('yaxis',i)]={domain:y,anchor:axis('x',i),title:{text:axisLabel(yLabels[i])},fixedrange:true,nticks:5,
     zeroline:i===1||i===3,showgrid:graph.formatting?.verticalGrid??graph.grid};
    if(i===0&&mode!=='probability'){
     layout.xaxis.title.text=mode==='qq'?'Fitted residual quantile':'Fitted probability';
     layout.yaxis.title.text=mode==='qq'?'Observed residual quantile':'Empirical probability';
     if(mode==='pp')for(const key of ['xaxis','yaxis'])Object.assign(layout[key],{range:[0,1],tickformat:'.0%'});
    }
    if(i===0&&mode==='probability'){
     layout.yaxis.tickmode='array';
     layout.yaxis.tickvals=probabilityTicks.map(p=>probabilityScore(normal,p));
     layout.yaxis.ticktext=probabilityTicks.map(p=>Math.round(100*p)+'%');
    }
    layout.annotations.push({xref:'paper',yref:'paper',x:(x[0]+x[1])/2,y:top,yanchor:'bottom',showarrow:false,text:i===0&&mode!=='probability'?(mode==='qq'?'Residual Q–Q plot':'Residual P–P plot'):headings[i]});
   }
   setPlotlyAdaptiveLayout(layout,plotlyAdaptiveUpdate(graph,layout,traces,width,layout.height));
   await loaded.react(target,orderPlotlyLegend(traces,graph),layout,{displayModeBar:false,staticPlot:false,scrollZoom:false});
   if(job!==token)loaded.purge(target);
  };
  const fail=()=>{if(job===token){loaded?.purge(target);target.textContent='Residual plots could not render. The regression summary and residual CSV are still available.';}};
  loadPlotly(document).then(async library=>{
   if(job!==token)return;
   loaded=library;renderer=library;
   await render();
   if(job!==token)return;
   const Resize=document.defaultView.ResizeObserver;
   if(Resize){observer=new Resize(()=>{void render().catch(fail);});observer.observe(host);}
  }).catch(fail);
 }
 return {clear,show,async image(){
  if(!renderer||!plot?._fullLayout)throw new Error('Wait for the residual plots to finish rendering.');
  return renderer.toImage(plot,{format:'svg'});
 }};
}
