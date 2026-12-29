import {barCsvCell} from './bar-chart-render.mjs';
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {escape,renderTTest} from './t-test-report.mjs';
import {DOE_TICK_FORMAT,doeReportNumber as shown,doeDisplayText} from './doe-display.mjs';
import {FACTORIAL_NAME} from './doe-design.mjs';
import {surfaceFigure} from './doe-surface-render.mjs';
import {supportsWebGL} from './plotly-renderer.mjs';
import {SPLIT_PLOT_METHODS} from './doe-split-plot.mjs';
import {dispersionMode} from './doe-response.mjs';
import {FACTORIAL_DIAGNOSTICS} from './doe-factorial.mjs';
import {createProbabilityModel,probabilityQuantile} from './probability-distributions.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';

const probability=value=>value!==null&&value<.005?'<0.01':shown(value);

const normal=createProbabilityModel('normal',[0,1]);
const quantile=probability=>probabilityQuantile(normal,probability);

function diagnosticPanels(data,colors){
 const {request,result}=data,[first,second]=colors,rows=[...result.residuals].sort((a,b)=>a.order-b.order);
 const scatter=(x,y,points=rows,mode='markers')=>({type:'scatter',mode,marker:{color:second},
  x:points.map(x),y:points.map(y),customdata:points.map(row=>[row.row]),
  hovertemplate:'Worksheet row %{customdata[0]}<br>'+(points.length&&typeof x(points[0])==='number'?'%{x:.2~f}':'%{x}')+'<br>%{y:.2~f}<extra></extra>'});
 const valid=rows.filter(row=>row.standardized!==null);
 const signed=result.coefficients.filter(item=>Number.isFinite(item.effect)&&Number.isFinite(item.t));
 const factorIndex=Math.max(0,request.options.factors.findIndex(({id})=>id===request.options.diagnosticFactor));
 const factor=result.factors[factorIndex];
 const guide=(value=0)=>({guide:{type:'horizontal',value}});
 const unavailable=' · unavailable for this model';
 return (request.options.diagnostics??['fits']).map(key=>{
  const name=FACTORIAL_DIAGNOSTICS.find(([id])=>id===key)[1];
  let axes,traces,settings={};
  if(key==='whole-plots'){
   axes=['Whole plot','Mean residual'];traces=[scatter(row=>String(row.block)+' / '+String(row.plot),row=>row.residual,result.wholePlots)];
   settings={...guide(),categories:result.wholePlots.map(row=>String(row.block)+' / '+String(row.plot))};
  }
  if(key==='fits'){axes=['Fitted '+result.response,'Residual'];traces=[scatter(row=>row.fit,row=>row.residual)];settings=guide();}
  if(key==='order'){axes=['Run order','Residual'];traces=[scatter(row=>row.order,row=>row.residual,rows,'lines+markers')];settings=guide();}
  if(key==='factor'){axes=[factor.name,'Residual'];traces=[scatter(row=>String(row.settings[factorIndex]),row=>row.residual)];
   settings={...guide(),categories:factor.levels.map(String)};}
  if(key==='observed'){
   const limits=[Math.min(...rows.flatMap(row=>[row.fit,row.value])),Math.max(...rows.flatMap(row=>[row.fit,row.value]))];
   axes=['Fitted '+result.response,'Observed '+result.response];traces=[scatter(row=>row.fit,row=>row.value)];
   settings={guide:{type:'diagonal',limits}};
  }
  if(key==='qq'){
   const ordered=[...valid].sort((a,b)=>a.standardized-b.standardized||a.row-b.row);
   const scores=new Map(ordered.map((row,i)=>[row.row,quantile((i+.625)/(ordered.length+.25))]));
   axes=['Expected normal quantile','Standardized residual'];traces=ordered.length?[scatter(row=>scores.get(row.row),row=>row.standardized,ordered)]:[];
   if(ordered.length)settings={guide:{type:'diagonal',limits:[scores.get(ordered[0].row),scores.get(ordered.at(-1).row)]}};
  }
  if(key==='histogram'){axes=['Residual','Count'];traces=[{type:'histogram',x:rows.map(row=>row.residual),marker:{color:second}}];}
  if(key==='leverage'){axes=['Leverage','Standardized residual'];traces=valid.length?[scatter(row=>row.leverage,row=>row.standardized,valid)]:[];settings=guide();}
  if(key==='cooks'){axes=['Run order','Cook’s distance'];traces=valid.length?[scatter(row=>row.order,row=>row.cook,valid)]:[];settings=guide(4/rows.length);}
  if(key==='pareto'){
   const ranked=[...signed].sort((a,b)=>Math.abs(a.t)-Math.abs(b.t));
   axes=['Absolute t statistic','Term'];traces=ranked.length?[{type:'bar',orientation:'h',x:ranked.map(item=>Math.abs(item.t)),
    y:ranked.map(item=>item.term),text:ranked.map(item=>escape(item.name)),marker:{color:first}}]:[];
  }
  if(key==='normal-effects'||key==='half-normal'){
   const half=key==='half-normal',value=item=>half?Math.abs(item.effect):item.effect;
   const ranked=[...signed].sort((a,b)=>value(a)-value(b));
   axes=[half?'Expected half-normal quantile':'Expected normal quantile',half?'Absolute effect':'Effect'];
   traces=ranked.length?[{type:'scatter',mode:'markers',
    x:ranked.map((_,i)=>quantile((half ? .5 : 0)+(half ? .5 : 1)*(i+.5)/ranked.length)),y:ranked.map(value),
    text:ranked.map(item=>escape(item.name)),marker:{color:first}}]:[];
  }
  return {name:name+(traces.length?'':unavailable),axes,traces,...settings};
 });
}

function figure(data,graph,width,height){
 const result=data.result,theme=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const [color]=theme.layout.colorway,terms=result.coefficients.filter(item=>Number.isFinite(item.effect))
  .sort((a,b)=>Math.abs(a.effect)-Math.abs(b.effect));
 const hasIntervals=terms.every(item=>item.high!==null);
 const omnibus=(result.anova??[]).filter(item=>!['block','curvature'].includes(item.key)&&item.f!==null).sort((a,b)=>a.f-b.f);
 const main=terms.length?{name:'Factorial effects',axes:[graph.horizontalLabel||'Effect','Model term'],traces:[{
   type:'bar',orientation:'h',x:terms.map(item=>item.effect),y:terms.map(item=>item.term),
   text:terms.map(item=>escape(item.name+(result.splitPlot?' · '+item.stratum:''))),hovertemplate:'%{text}<br>Effect %{x:.2f}<extra></extra>',marker:{color:result.splitPlot?
     terms.map(item=>item.stratum==='Whole plot'?color:theme.layout.colorway[1]):color},
   ...(hasIntervals?{error_x:{type:'data',array:terms.map(item=>2*(item.high-item.estimate)),visible:true}}:{}),
  }]}:{name:'Factorial term tests'+(omnibus.length?'':' · unavailable for this model'),axes:['Adjusted F statistic','Model term'],
   traces:[{type:'bar',orientation:'h',x:omnibus.map(item=>item.f),y:omnibus.map(item=>item.key),
    text:omnibus.map(item=>escape(item.name)),hovertemplate:'%{text}<br>F %{x:.2f}<extra></extra>',marker:{color}}]};
 const panels=[result.mode?likelihoodPanel(result,color):main,...diagnosticPanels(data,theme.layout.colorway)];
 const columns=width<640||panels.length===1?1:2,rows=Math.ceil(panels.length/columns);
 const layout={template:theme,width,height:height??Math.max(420,rows*285),showlegend:false,
  paper_bgcolor:theme.layout.paper_bgcolor,plot_bgcolor:theme.layout.plot_bgcolor,
  title:{text:escape(graph.title||(result.splitPlot?'Split-plot effects and diagnostics':result.mode?'Factorial response diagnostics':'Factorial effects and diagnostics'))},margin:{l:64,r:28,t:72,b:58},
  annotations:[],shapes:[]};
 const traces=[];
 panels.forEach(({name,axes,traces:parts,guide,categories},i)=>{
  const suffix=i?String(i+1):'',x='x'+suffix,y='y'+suffix;
  const column=i%columns,row=Math.floor(i/columns),gap=.14/columns,verticalGap=.28/rows;
  const xDomain=[column/columns+gap/2,(column+1)/columns-gap/2];
  const yDomain=[1-(row+1)/rows+verticalGap/2,1-row/rows-verticalGap/2];
  layout['xaxis'+suffix]={domain:xDomain,anchor:y,title:{text:escape(axes[0])},showgrid:graph.grid,
   ...(categories?{type:'category',categoryorder:'array',categoryarray:categories}:{tickformat:DOE_TICK_FORMAT}),
   ...plotlyBounds(i===0?graph.formatting?.axisBounds?.value:i===1?graph.formatting?.axisBounds?.x:null)};
  layout['yaxis'+suffix]={domain:yDomain,anchor:x,title:{text:escape(i&&graph.verticalLabel&&axes[1]==='Residual'?graph.verticalLabel:axes[1])},
   showgrid:i>0&&graph.grid,...(i===0?{}:{tickformat:DOE_TICK_FORMAT}),...plotlyBounds(i===1?graph.formatting?.axisBounds?.y:null)};
  layout.annotations.push({text:escape(name),showarrow:false,xref:'paper',yref:'paper',x:(xDomain[0]+xDomain[1])/2,
   y:yDomain[1],yanchor:'bottom',yshift:6,font:{size:12}});
  traces.push(...parts.map(part=>({...part,xaxis:x,yaxis:y})));
  if(guide){
   const line={dash:'dot',width:1};
   layout.shapes.push(guide.type==='horizontal'?{type:'line',xref:x+' domain',yref:y,x0:0,x1:1,y0:guide.value,y1:guide.value,line}:
    {type:'line',xref:x,yref:y,x0:guide.limits[0],x1:guide.limits[1],y0:guide.limits[0],y1:guide.limits[1],line});
  }
 });
 return {traces,layout};
}

export function factorialCsv({result,request}){
 const surfaceRows=surfaceTable({result,request});
 const surfaceCsv=surfaceRows?[ [surfaceRows.caption],surfaceRows.headers,...surfaceRows.rows,[] ].map(row=>row.map(barCsvCell).join(',')+'\r\n'):[];
 if(result.mode||result.splitPlot)return (result.splitPlot?splitPlotTables(result):likelihoodTables(result,request)).flatMap(table=>[
  [table.caption],table.headers,...table.rows,[],
 ]).map(row=>row.map(barCsvCell).join(',')+'\r\n').concat(surfaceCsv);
 const line=row=>row.map(value=>barCsvCell(value)).join(',')+'\r\n';
 return [
  line(['Worksheet row','Run ID','Run order','Block','Observed','Fitted','Residual','Leverage','Standardized residual','Cook’s distance',
   ...result.factors.map(factor=>factor.name)]),
  ...result.residuals.map(row=>line([row.row,row.run,row.order,row.block,row.value,row.fit,row.residual,row.leverage,
   row.standardized,row.cook,...row.settings])),
  '\r\n',line(['Term','Effect','Coefficient','SE','T','P','CI lower','CI upper']),
  ...result.coefficients.map(item=>line([item.name,item.effect,item.estimate,item.se,item.t,item.p,item.low,item.high])),
  '\r\n',line(['Source','DF','Adj SS','Adj MS','F','P']),
  ...[{name:'Model',...result.model},...result.anova,{name:'Error',...result.error},
   {name:'Lack of fit',...result.lof},{name:'Pure error',...result.pure},{name:'Total',...result.total}]
   .map(item=>line([item.name,item.df,item.ss,item.ms,item.f,item.p])),
  '\r\n',line(['Factor','Level','Fitted mean','CI lower','CI upper']),
  ...result.means.map(item=>line([item.factor,item.level,item.estimate,item.lower,item.upper])),
  ...(result.scenario?['\r\n',line(predictionHeaders(result)),line(predictionValues(result.scenario))]:[]),
  ...(result.responseSurface&&result.curvature?[line(['Joint curvature F','P']),line([result.curvature.f,result.curvature.p])]:[]),
  ...surfaceCsv,
  ...(result.screeningAliases?.length?['\r\n',line(['Term','Compared term','Correlation']),
   ...result.screeningAliases.map(({first,second,correlation})=>line([first,second,correlation]))]:[]),
 ];
}

const predictionHeaders=result=>[...result.factors.map(({name})=>name),'Fitted response',
 'Mean CI lower','Mean CI upper','Prediction interval lower','Prediction interval upper','Observed runs at settings',
 ...(result.responseSurface?['Design support']:[])];
const predictionValues=scenario=>[...scenario.settings,scenario.estimate,...scenario.confidence,...scenario.prediction,scenario.observed,...(scenario.outside===undefined?[]:[scenario.outside?'Outside supported region':'Within supported region'])];

function surfaceTable({request,result}){
 const grid=result.surfaceGrid;if(!grid)return null;
 const names=request.options.surfaceView.axes.map(i=>result.factors[i].name);
 return {caption:'Response-surface grid',headers:[...names,result.mode?'Event probability':'Fitted '+result.response,'Design support'],
  rows:grid.y.flatMap((y,i)=>grid.x.map((x,j)=>[x,y,grid.z[i][j],grid.z[i][j]===null?'Outside supported region':'Within supported region']))};
}

function surfaceSlice(document,data,graph){
 const view=data.request.options.surfaceView,grid=data.result.surfaceGrid;
 const spatial=Boolean(view?.plot==='3d'&&grid?.range&&supportsWebGL(document));
 const notes=view?[['Surface axes',view.axes.map(i=>data.result.factors[i].name).join(' × ')],
  ['Held settings',view.held.flatMap((value,i)=>value===null?[]:[data.result.factors[i].name+' = '+(typeof value==='number'?shown(value):value)]).join(' · ')||'None'],
  ...(view.plot==='3d'&&!spatial?[['View','Contour fallback for this browser or slice.']]:[])]:[];
 const chart=view?{figure:(width,height)=>surfaceFigure(data,graph,width,height,spatial),spatial}:{};
 const summary=grid?.range?{caption:'Fitted range of the displayed slice',
  headers:['Grid result',...view.axes.map(i=>data.result.factors[i].name),'Fitted value'],
  rows:grid.extrema.map(({x,y,value},i)=>[i?'Maximum':'Minimum',shown(x),shown(y),shown(value)])}:null;
 return {notes,chart,summary};
}

export function renderFactorial(document,host,data,graph,onReady,onError,onRow){
 if(data.result.splitPlot)return renderSplitPlot(document,host,data,graph,{onReady,onError,onRow});
 if(data.result.mode)return renderLikelihood(document,host,data,graph,{onReady,onError,onRow});
 const {result,request}=data,analysis=[
  {key:'model',name:'Model',...result.model},...result.anova,
  {key:'error',name:'Error',...result.error},...(result.pure.df?[{key:'lof',name:'Lack of fit',...result.lof},{key:'pure',name:'Pure error',...result.pure}]:[]),
  {key:'total',name:'Total',...result.total},
 ];
 const slice=surfaceSlice(document,data,graph);
 const tables=[
  {caption:result.responseSurface?'Response-surface coefficients':'Factorial coefficients',headers:['Term','Effect','Coefficient','SE','T','P','CI lower','CI upper'],
   rows:result.coefficients.map(item=>[item.name,shown(item.effect),shown(item.estimate),shown(item.se),shown(item.t),probability(item.p),shown(item.low),shown(item.high)])},
  {caption:'Adjusted analysis of variance',headers:['Source','DF','Adj SS','Adj MS','F','P'],
   rows:analysis.map(item=>[item.name,item.df,shown(item.ss),shown(item.ms),shown(item.f),probability(item.p??null)])},
 ];
 if(result.scenario)tables.push({caption:'Prediction from this fit',headers:predictionHeaders(result),
  rows:[predictionValues(result.scenario).map((value,i)=>i>=result.factors.length&&i<result.factors.length+5?shown(value):value)]});
 if(result.curvature)tables.push({caption:'Joint curvature test',headers:['DF','Adjusted SS','F','P'],
  rows:[[result.curvature.df,shown(result.curvature.ss),shown(result.curvature.f),probability(result.curvature.p)]]});
 if(slice.summary)tables.push(slice.summary);
 if(result.means.length)tables.push({caption:'Fitted main-effect means',headers:['Factor','Level','Fitted mean','CI lower','CI upper'],
  rows:result.means.map(item=>[item.factor,item.level,shown(item.estimate),shown(item.lower),shown(item.upper)])});
 if(result.aliases?.blockAliases?.length)tables.push({caption:'Block confounding · resolution '+result.aliases.resolutionWithBlocks,
  headers:['Block contrast','Confounded factorial terms'],rows:result.aliases.blockAliases.map(({term,aliases})=>
   [term,aliases.map(alias=>(alias.sign<0?'−':'+')+alias.term).join(' ')])});
 if(result.screeningAliases?.length)tables.push({caption:'Screening partial aliases among eligible runs',
  headers:['Term','Compared term','Correlation'],rows:result.screeningAliases.map(({first,second,correlation})=>[first,second,shown(correlation)])});
 if(result.aliases?.resolution)tables.push({caption:'Defining aliases',headers:['Term','Aliases'],
  rows:result.aliases.terms.map(item=>[item.term,item.aliases.map(alias=>(alias.sign<0?'−':'+')+alias.term).join(' ')])});
 const report={...data,observations:{excluded:result.excluded},result:{...result,
  conclusion:{significant:false,text:result.used+' of '+result.plannedRuns+' runs analyzed · '+result.response},
  checks:[...(result.warning?[{ok:false,name:'Inference',message:result.warning}]:[]),
   ...(result.scenario?.outside?[{ok:false,name:'Prediction',message:'This scenario is outside the supported design region. It is an extrapolation.'}]:[]),
   ...(result.scenario?.observed===0&&!result.responseSurface?[{ok:false,name:'Prediction',message:'No eligible observation has this combination. The estimate relies on the selected model terms.'}]:[])]}};
 return renderTTest(document,host,report,graph,{
  name:result.responseSurface?'Response Surface':FACTORIAL_NAME,figure:(width,height)=>figure(data,graph,width,height),...slice.chart,
  tables:{tables,method:[['Model',request.options.family==='general'?'Least squares with sum-to-zero factor contrasts':request.options.family==='screening'?
    'Plackett–Burman screening with coded two-level factors':request.options.family==='definitive'?
    'Definitive screening with coded linear and selected quadratic terms':result.responseSurface?
    'Second-order response surface with coded continuous factors and optional categorical contrasts':'Least squares with coded two-level factors'],
   ['Source',result.response+' · worksheet version '+request.source.version],...slice.notes,
   ['Factor coding',result.factors.map(({name,levels})=>name+' ('+levels.map(doeDisplayText).join(', ')+')').join(' · ')],
   ...(result.responseSurface?[]:[['Fitted means','Factors and blocks are weighted equally.']]),
   ...(result.scenario?[['Prediction','Average across fitted blocks. Intervals assume independent errors with constant variance.']]:[]),
   ['Confidence level',doeDisplayText(request.options.confidence)+'%'],
   ['R²',result.rSquared===null?'—':shown(100*result.rSquared)+'%'],['Adjusted R²',result.adjustedRSquared===null?'—':shown(100*result.adjustedRSquared)+'%'],
   ['Predicted R²',result.predictedRSquared===null?'—':shown(100*result.predictedRSquared)+'%']]},
  advice:'Inspect the residuals for structure and unequal variation before interpreting the effects.',
  columnOf:()=>request.source.columnId,
 },{onReady,onError,onRow});
}

function splitPlotTables(result){
 const tables=[
  {caption:'Split-plot coefficients',headers:['Term','Error stratum','Effect','Coefficient','SE','DF','T','P','CI lower','CI upper'],
   rows:result.coefficients.map(row=>[row.name,row.stratum,row.effect,row.estimate,row.se,row.df,row.t,row.p,row.low,row.high])},
  {caption:'Split-plot error strata',headers:['Stratum','Residual DF','Residual SS','Residual MS','Variance component'],
   rows:[['Whole plot',result.wholeDF,result.wholeMS===null?null:result.wholeDF*result.wholeMS,result.wholeMS,result.wholeVariance],
    ['Subplot',result.subplotDF,result.method==='reml'?null:result.subplotDF*result.subplotMS,
     result.method==='reml'?null:result.subplotMS,result.subplotMS]]},
  {caption:'Whole plots',headers:['Worksheet row','Block','Whole plot','Subplots used','Observed mean','Fitted mean','Mean residual'],
   rows:result.wholePlots.map(row=>[row.row,row.block,row.plot,row.count,row.mean,row.fit,row.residual])},
  {caption:'Observed and fitted runs',headers:['Worksheet row','Run ID','Run order','Block','Whole plot','Subplot',
   ...result.factors.map(({name})=>name),'Observed','Fitted','Residual'],
   rows:[...result.residuals].sort((a,b)=>a.order-b.order).map(row=>[row.row,row.run,row.order,row.block,row.wholePlot,row.subplot,
    ...row.settings,row.value,row.fit,row.residual])},
 ];
 if(result.method!=='reml')tables.splice(1,0,{caption:'Adjusted split-plot term tests',
  headers:['Term','Error stratum','Term DF','Adjusted SS','Denominator DF','F','P'],
  rows:result.coefficients.filter(row=>row.effect!==null).map(row=>[row.name,row.stratum,1,row.adjustedSS,row.df,row.t===null?null:row.t**2,row.p])});
 if(result.scenario)tables.splice(2,0,{caption:'Prediction from this fit',
  headers:[...result.factors.map(({name})=>name),'Fitted response','Mean CI lower','Mean CI upper','New whole plot PI lower','New whole plot PI upper'],
  rows:[[...result.scenario.settings,result.scenario.estimate,...result.scenario.confidence,...result.scenario.prediction]]});
 if(result.aliases?.resolution)tables.push({caption:'Defining aliases',headers:['Term','Aliases'],
  rows:result.aliases.terms.map(item=>[item.term,item.aliases.map(alias=>(alias.sign<0?'−':'+')+alias.term).join(' ')])});
 return tables;
}

function renderSplitPlot(document,host,data,graph,callbacks){
 const {result,request}=data;
 const exact=new Set(['Worksheet row','Run ID','Run order','Block','Whole plot','Subplot','Subplots used','DF','Residual DF','Term DF','Denominator DF']);
 const tables=splitPlotTables(result).map(table=>({...table,rows:table.rows.map(row=>row.map((value,i)=>
  value===null?'—':typeof value!=='number'||exact.has(table.headers[i])&&Number.isInteger(value)?value:table.headers[i]==='P'?probability(value):shown(value)))}));
 const report={...data,observations:{excluded:result.excluded},result:{...result,
  conclusion:{significant:false,text:result.used+' of '+result.plannedRuns+' runs analyzed · '+result.wholePlots.length+' of '+
   result.plannedWholePlots+' whole plots · '+result.response},
  checks:result.warning?[{ok:false,name:'Variance components',message:result.warning}]:[]}};
 return renderTTest(document,host,report,graph,{
  name:'Split-plot Analysis',figure:(width,height)=>figure(data,graph,width,height),tables:{tables,method:[
   ['Model',SPLIT_PLOT_METHODS[result.method]],['Confidence level',doeDisplayText(request.options.confidence)+'%'],
   ['Worksheet version',request.source.version],
   ['Hard-to-change factors',request.options.splitPlot.hardFactors.map(index=>result.factors[index].name).join(', ')],
   ['Inference',result.method==='balanced'?'Whole-plot and subplot effects use their own residual mean square and degrees of freedom.':
    result.method==='ems'?'Subplot tests use within-plot residual degrees of freedom. Whole-plot standard errors combine the expected mean squares from both strata, with approximate degrees of freedom.':
     result.method==='strata'?'Subplot tests use within-plot residual degrees of freedom. Whole-plot contrasts and predictions use approximate degrees of freedom and whole-plot mean-scale error.':
     'Approximate Wald tests use whole-plot residual degrees of freedom for hard-only terms and the smaller stratum degrees of freedom for subplot terms.'],
   ['Prediction','Averages fixed block contrasts. Prediction intervals are approximate for one future observation in a new whole plot.'],
  ]},
  advice:'Whole-plot diagnostics show mean residuals by experimental unit. Select a plotted value to locate its source run.',
  columnOf:()=>request.source.columnId,
 },callbacks);
}

function likelihoodPanel(result,color){
 const dispersion=dispersionMode(result.mode),label=dispersion?'standard deviation':'probability';
 return {name:'Observed versus fitted '+label,axes:['Fitted '+label,'Observed '+label],traces:[{
  type:'scatter',mode:'markers',x:result.diagnostics.map(row=>row.fit),y:result.diagnostics.map(row=>row.observed),
  customdata:result.diagnostics.map(row=>[row.row]),marker:{color},
  hovertemplate:'Worksheet row %{customdata[0]}<br>Fitted %{x:.2~f}<br>Observed %{y:.2~f}<extra></extra>',
 }]};
}

function likelihoodTables(result,request){
 const dispersion=dispersionMode(result.mode),s=result.fitSummary;
 const tables=[
  {caption:'Model coefficients',headers:['Term','Coefficient','SE','Z','P','CI lower','CI upper',dispersion?'SD ratio':'Odds ratio'],
   rows:result.coefficients.map(row=>[row.name,row.estimate,row.se,row.z,row.p,row.low,row.high,
    Number.isFinite(row.ratio)?row.ratio:null])},
  {caption:'Goodness of fit',headers:['Groups','Residual DF','Deviance','Pearson chi-square','Pearson / DF','Approximate deviance P'],
   rows:[[s.groups,s.df,s.deviance,s.chiSquare,s.dispersionRatio,s.approximateP]]},
 ];
 if(!dispersion)tables.push({caption:'Response totals',headers:['Events','Trials','Event definition'],
  rows:[[s.events,s.trials,result.mode==='binary'?String(request.options.responseOptions.event):'Worksheet event counts']]});
 if(result.scenario)tables.push({caption:'Prediction from this fit',
  headers:[...result.factors.map(({name})=>name),dispersion?'Fitted SD':'Event probability','CI lower','CI upper',...(result.responseSurface?['Design support']:[])],
  rows:[[...result.scenario.settings,result.scenario.estimate,...result.scenario.confidence,
   ...(result.responseSurface?[result.scenario.outside?'Outside supported region':'Within supported region']:[])]]});
 if(result.curvature)tables.push({caption:'Joint curvature likelihood-ratio test',headers:['DF','Deviance difference','P'],
  rows:[[result.curvature.df,result.curvature.deviance,result.curvature.p]]});
 if(dispersion)tables.push({caption:'Measurement groups',headers:['Source rows','Block','Count','Mean','Observed SD','Used'],
  rows:result.measurementGroups.map(row=>[row.sourceRows.join(', '),row.block,row.n,row.mean,row.value,row.n>=2?'Yes':'No'])});
 tables.push({caption:'Fitted values and residuals',headers:['Worksheet row','Run ID','Block','Count',
  ...(!dispersion?['Events']:[]),'Observed','Fitted','CI lower','CI upper','Deviance residual','Pearson residual','Leverage'],
  rows:result.diagnostics.map(row=>[row.row,row.run,row.block,row.n,...(!dispersion?[row.value]:[]),row.observed,row.fit,
   ...row.interval,row.residual,row.pearson,row.leverage])});
 return tables;
}

function renderLikelihood(document,host,data,graph,callbacks){
 const {result,request}=data,dispersion=dispersionMode(result.mode);
 const name=result.responseSurface?'Binary Response Surface':dispersion?'Factorial Variability Analysis':'Factorial Binary Response';
 const slice=surfaceSlice(document,data,graph);
 const tables=likelihoodTables(result,request).map(table=>({...table,rows:table.rows.map(row=>row.map((value,i)=>{
  if(value===null)return '—';
  if(typeof value!=='number'||['Worksheet row','Run ID','Block','Count','Events','Trials','Groups','Residual DF','DF'].includes(table.headers[i]))return value;
  return ['P','Approximate deviance P'].includes(table.headers[i])?probability(value):shown(value);
 }))}));
 if(slice.summary)tables.push(slice.summary);
 const plots={...data,result:{...result,anova:[],residuals:result.diagnostics.map(row=>
  ({...row,value:row.observed,standardized:null,cook:null}))}};
 const report={...data,observations:{excluded:result.excluded},result:{...result,
  conclusion:{significant:false,text:name+' · '+result.response+' · '+result.diagnostics.length+' fitted rows or groups'},
  checks:[...(result.warning?[{ok:false,name:'Goodness of fit',message:result.warning}]:[]),
   ...(result.scenario?.outside?[{ok:false,name:'Prediction',message:'This scenario is outside the supported design region. It is an extrapolation.'}]:[])]}};
 return renderTTest(document,host,report,graph,{
  name,figure:(width,height)=>figure(plots,graph,width,height),...slice.chart,
  tables:{tables,method:[['Model',dispersion?'Normal-theory likelihood for sample variances, with a log variance link':'Binomial likelihood with a logit link'],
   ['Worksheet version',request.source.version],['Confidence level',doeDisplayText(request.options.confidence)+'%'],...slice.notes,
   ['Prediction',dispersion?'Fitted process SD and its confidence interval':'Estimated event probability and its confidence interval'],
   ['Block setting','Predictions use zero block contrast on the model scale.']]},
  advice:dispersion?'Measure the same response in each group under consistent conditions. Replicate mode pools rows at identical settings within a block.':
   'Goodness of fit combines identical model predictor patterns, including blocks. Confidence intervals refer to event probabilities.',
  columnOf:()=>request.source.columnId,
 },callbacks);
}
