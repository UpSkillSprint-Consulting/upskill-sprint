import {probabilityScore} from './distribution-fit.mjs';
import {loadPlotly} from './plotly-renderer.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

const normal={family:'normal',parameters:{}};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const number=value=>Number.isFinite(value)?Number(value.toPrecision(7)).toString():'—';
const metrics=[
 ['R-squared','rSquared'],['Adjusted R-squared','adjustedR2'],['Residual standard error','residualSE'],
 ['Model degrees of freedom','dfModel'],['Residual degrees of freedom','df'],
 ['F-statistic','f'],['Model p-value','p'],['Log-likelihood','logLikelihood'],['AIC','aic'],['BIC','bic'],
 ['Design condition number','conditionNumber'],
];
const diagnosticMetrics=[
 ['Durbin–Watson','durbinWatson'],['Residual skewness','skewness'],['Residual kurtosis','kurtosis'],
 ['Jarque–Bera','jarqueBera'],['Jarque–Bera approximate p-value','jarqueBeraP'],
 ['Omnibus normality statistic','omnibus'],['Omnibus approximate p-value','omnibusP'],
];
const coefficientColumns=['Term','Estimate','Standard error','t','p-value','Lower CI','Upper CI'];
const coefficientRow=(row,data)=>[row.term==='Predictor'?data.xColumn.name:row.term,
 row.estimate,row.standardError,row.t,row.p,row.lower,row.upper].map(item=>typeof item==='string'?item:number(item));
const displayLimit=800;

function modelRows(fit,data){
 const ols=fit.ols;
 return [
  ['Eligible observations',fit.n],
  ...metrics.map(([key,field])=>[key,number(ols[field])]),
  ...diagnosticMetrics.map(([key,field])=>[key,number(ols.diagnostics?.[field])]),
  ['Response',data.yColumn.name],['Predictor',data.xColumn.name],
  ['Covariance','Ordinary least squares, nonrobust'],
 ];
}
function anovaRows(fit){
 const {df,modelSS,residualSS,totalSS,f,p}=fit.ols;
 return [
  ['Regression',1,number(modelSS),number(modelSS),number(f),number(p)],
  ['Residual',df,number(residualSS),number(df>0&&residualSS!==null?residualSS/df:null),'—','—'],
  ['Total',fit.n-1,number(totalSS),'—','—','—'],
 ];
}
const anovaColumns=['Source','DF','Sum of squares','Mean square','F','p-value'];
function unavailable(fit){
 return fit.reason??(!fit.ols.regular?'Inference is unavailable with fewer than three observations or effectively zero residual variation.':null);
}
const assumptions='Intervals are pointwise. Classical tests and intervals assume independent errors with constant variance and normally distributed errors for exact small-sample inference. Residual order uses worksheet order. Normality p-values are approximate and can be unreliable in small samples.';

export function regressionSummaryText(data){
 const lines=['Simple Linear Regression','Method: ordinary least squares with intercept',
  'Source: '+data.request.source.datasetId+' · version '+data.request.source.version,
  'Fit scope: '+(data.request.options.linearFit==='category'?'Separate models by group':'Pooled model'),
  'Eligible pairs: '+data.observations.included+' of '+data.observations.total,assumptions];
 const exclusions=Object.entries(data.observations.excluded).filter(([,n])=>n);
 for(const [reason,n] of exclusions)lines.push('Excluded '+reason+': '+n);
 for(const fit of data.result.fits){
  lines.push('',fit.label);
  const warning=unavailable(fit);
  if(warning)lines.push(warning);
  if(!fit.ok)continue;
  lines.push(...modelRows(fit,data).map(row=>row.join('\t')),
   '',number(fit.ols.level*100)+'% coefficient confidence intervals',
   coefficientColumns.join('\t'),...fit.ols.coefficients.map(row=>coefficientRow(row,data).join('\t')),
   '',anovaColumns.join('\t'),...anovaRows(fit).map(row=>row.join('\t')));
 }
 return lines.join('\r\n')+'\r\n';
}

export function renderRegressionSummary(document,data,host){
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const table=(title,columns,rows)=>{
  const node=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody');
  for(const label of columns){const th=el('th',label);th.scope='col';heading.append(th);}
  head.append(heading);
  for(const values of rows){
   const row=el('tr'),key=el('th',values[0]);key.scope='row';row.append(key);
   values.slice(1).forEach(value=>row.append(el('td',value)));body.append(row);
  }
  node.append(el('caption',title),head,body);return node;
 };
 host.append(el('h4','Ordinary least squares summary'),el('p',assumptions));
 for(const fit of data.result.fits){
  host.append(el('h5',fit.label));
  const warning=unavailable(fit);
  if(warning)host.append(el('p',warning));
  if(!fit.ok)continue;
  host.append(table('Model fit',['Statistic','Value'],modelRows(fit,data)),
   table(number(fit.ols.level*100)+'% coefficient confidence intervals',coefficientColumns,fit.ols.coefficients.map(row=>coefficientRow(row,data))),
   table('Analysis of variance',anovaColumns,anovaRows(fit)));
 }
}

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

function residualSeries(data,graph,template,view){
 const {alignment,categories,fits,regression}=data.result;
 const formatting=graph.formatting?.regressionStyle;
 const residual=formatting?.standardized?regression.standardized:regression.residual;
 const grouped=data.request.options.linearFit==='category';
 const groups=fits.map(()=>[]);
 for(let i=0;i<residual.length;i++)
  if(Number.isFinite(residual[i]))groups[grouped?categories.membership[i]:0].push(i);
 let low=Infinity,high=-Infinity;
 for(const value of residual)if(Number.isFinite(value)){low=Math.min(low,value);high=Math.max(high,value);}
 const scale=Math.max(Math.abs(low),Math.abs(high),Number.MIN_VALUE);
 const span=high/scale-low/scale;
 const bins=span>0?formatting?.bins??Math.min(40,Math.max(5,Math.ceil(Math.sqrt(alignment.x.length)))):1;
 const width=bins===1?Math.max(1,Math.abs(low)*.1):span/bins*scale;
 const centers=Array.from({length:bins},(_,i)=>bins===1?low:
  low*(1-(i+.5)/bins)+high*((i+.5)/bins));
 const style=graph.formatting?.scatterStyle;
 return groups.flatMap((rows,index)=>{
  if(!rows.length)return [];
  const group=grouped?view?.styles.find(item=>item.key===categories.keys[index]):null;
  const color=group?.markerColor??group?.color??style?.markerColor??template.layout.colorway[index%template.layout.colorway.length];
  const label=escape(fits[index].label),n=rows.length;
  const marker={color,symbol:group?.symbol??style?.symbol??'circle',size:group?.markerSize??graph.overrides.markerSize??5,
   opacity:group?.opacity??style?.opacity??.8};
  const samples=Math.min(n,displayLimit);
  const sorted=[...rows].sort((a,b)=>residual[a]-residual[b]);
  const chosen=Array.from({length:samples},(_,i)=>rows[rankIndex(i,n,samples)]);
  const qq=Array.from({length:samples},(_,i)=>{
   const rank=rankIndex(i,n,samples);
   return [residual[sorted[rank]],probabilityScore(normal,(rank+.625)/(n+.25))];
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
  if(n>2&&qq[0][0]!==qq.at(-1)[0]){
   const [a,b]=[.25,.75].map(p=>residual[sorted[Math.round(p*(n-1))]]);
   if(a!==b){
    const slope=(probabilityScore(normal,.75)-probabilityScore(normal,.25))/(b-a);
    const x=[qq[0][0],qq.at(-1)[0]],y=x.map(value=>probabilityScore(normal,.25)+(value-a)*slope);
    if(y.every(Number.isFinite))traces.push({type:'scatter',mode:'lines',x,y,showlegend:false,line:{color,dash:'dot',width:1},hoverinfo:'skip'});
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
  if(!data?.result.regression)return;
  host.hidden=false;
  const heading=document.createElement('h4');
  heading.textContent='Residual diagnostics';
  const target=document.createElement('div');
  target.className='pp-regression-residuals';target.setAttribute('aria-label','Four-in-one residual diagnostics');
  host.append(heading,target);
  const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
  const traces=residualSeries(data,graph,template,view);
  if(!traces.length){
   target.textContent=graph.formatting?.regressionStyle?.standardized?
    'Standardized residuals require a fit with positive residual variance and leverage below one.':
    'A fitted model is required to plot residuals.';
   return;
  }
  const token={};job=token;plot=target;
  let loaded,width=0;
  const render=async()=>{
   const now=Math.max(302,Math.min(1200,target.clientWidth||800));
   if(now===width||job!==token)return;
   width=now;
   const stacked=width<640,rows=stacked?4:2;
   const layout={template,width,height:rows*255+40,margin:{l:62,r:32,t:56,b:54},
    showlegend:graph.legend,barmode:'overlay',annotations:[],shapes:[]};
   for(let i=0;i<4;i++){
    const col=stacked?0:i%2,row=stacked?i:Math.floor(i/2);
    const x=stacked?[0,1]:[col*.56,col*.56+.44],top=1-row/rows,y=[top-1/rows+(stacked?.15:.17),top];
    const axisLabel=label=>label==='Residual'&&graph.formatting?.regressionStyle?.standardized?'Standardized residual':label;
    layout[axis('xaxis',i)]={domain:x,anchor:axis('y',i),title:{text:axisLabel(xLabels[i])},fixedrange:true,nticks:5,
     showgrid:graph.formatting?.horizontalGrid??graph.grid};
    layout[axis('yaxis',i)]={domain:y,anchor:axis('x',i),title:{text:axisLabel(yLabels[i])},fixedrange:true,nticks:5,
     zeroline:i===1||i===3,showgrid:graph.formatting?.verticalGrid??graph.grid};
    if(i===0){
     layout.yaxis.tickvals=probabilityTicks.map(p=>probabilityScore(normal,p));
     layout.yaxis.ticktext=probabilityTicks.map(p=>Math.round(100*p)+'%');
    }
    layout.annotations.push({xref:'paper',yref:'paper',x:(x[0]+x[1])/2,y:top,yanchor:'bottom',showarrow:false,text:headings[i]});
   }
   await loaded.react(target,traces,layout,{displayModeBar:false,staticPlot:false,scrollZoom:false});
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
