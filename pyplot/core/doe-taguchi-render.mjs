import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {escape,renderTTest} from './t-test-report.mjs';
import {DOE_TICK_FORMAT,doeReportNumber as format,doeDisplayText} from './doe-display.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {TAGUCHI_ARRAYS,TAGUCHI_NAME} from './doe-taguchi-design.mjs';
import {TAGUCHI_METRICS,TAGUCHI_REFERENCE,TAGUCHI_STATIC} from './doe-taguchi.mjs';

const nameOf=new Map(TAGUCHI_METRICS);
const mean=values=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;

export function taguchiFigure({request,result},graph,width,height){
 const options=request.options,metric=options.metric,name=nameOf.get(metric),template=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const traces=[],layout={template,width,height:height??Math.max(340,Math.round(width*.53)),showlegend:graph.legend,
  paper_bgcolor:template.layout.paper_bgcolor,plot_bgcolor:template.layout.plot_bgcolor,margin:{l:70,r:32,t:54,b:87}};
 const axes=(title,x,y)=>{
  layout.title={text:escape(graph.title||title)};
  layout.xaxis={title:{text:escape(graph.horizontalLabel||x)},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.x)};
  layout.yaxis={title:{text:escape(graph.verticalLabel||y)},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.y)};
 };
 if(options.view==='interactions'){
  const [a,b]=options.pairs[options.interaction];axes('Taguchi interaction effects',result.names[a],name);
  layout.xaxis.type='category';
  result.levels[b].forEach((level,j)=>{
   const y=result.levels[a].map((_,i)=>mean(result.runs.filter(group=>group.indices[a]===i&&group.indices[b]===j&&group[metric]!==null).map(group=>group[metric])));
   traces.push({type:'scatter',mode:'lines+markers',name:escape(result.names[b]+' = '+doeDisplayText(level)),x:result.levels[a].map(value=>escape(value)),y,
    hovertemplate:'%{x}<br>%{y:.2f}<extra>%{fullData.name}</extra>'});
  });
 }else if(options.view==='residuals'){
  axes('Taguchi residuals versus fitted','Fitted '+name,'Residual');
  const rows=result.models.find(model=>model.metric===metric)?.rows??[];
  traces.push({type:'scatter',mode:'markers',x:rows.map(row=>row.fit),y:rows.map(row=>row.residual),
   customdata:rows.map(row=>[row.rows[0]]),hovertemplate:'First worksheet row %{customdata[0]}<br>Residual %{y:.2f}<extra></extra>'});
  layout.shapes=[{type:'line',xref:'paper',x0:0,x1:1,y0:0,y1:0,line:{dash:'dot'}}];
 }else if(options.view==='signal'){
  axes('Dynamic Taguchi signal response','Signal',result.response);
  for(const group of result.runs.slice(0,32)){
   const name=escape('Control run '+(group.control??group.id)+(group.replicate==null?'':' · replicate '+group.replicate));
   const x=[...new Set(group.points.map(point=>point.signal))].sort((a,b)=>a-b);
   traces.push({type:'scatter',mode:group.slope===null?'markers':'lines+markers',name,x,
    y:x.map(signal=>group.slope===null?mean(group.points.filter(point=>point.signal===signal).map(point=>point.y)):group.intercept+group.slope*signal),
    customdata:x.map(()=>[group.rows[0]]),
    hovertemplate:'Signal %{x:.2f}<br>Response %{y:.2f}<br>First worksheet row %{customdata[0]}<extra>%{fullData.name}</extra>'});
  }
 }else{
  axes('Taguchi main effects','Control factor and level',name);
  const ticks=[],labels=[];
  let offset=0;
  for(const row of result.tables[metric]){
   const x=row.entries.map((entry,i)=>offset+i);ticks.push(...x);labels.push(...row.entries.map(entry=>escape(row.factor)+'<br>'+escape(doeDisplayText(entry.level))));
   offset+=row.entries.length+1;
   traces.push({type:'scatter',mode:'lines+markers',name:escape(row.factor),x,y:row.entries.map(entry=>entry.value),
    text:row.entries.map(entry=>escape(doeDisplayText(entry.level))),hovertemplate:'Level %{text}<br>%{y:.2f}<extra>%{fullData.name}</extra>'});
  }
  Object.assign(layout.xaxis,{tickmode:'array',tickvals:ticks,ticktext:labels});
 }
 if(!traces.some(trace=>trace.y.some(Number.isFinite)))layout.annotations=[{text:'This statistic is unavailable for the current data and model.',
  x:.5,y:.5,xref:'paper',yref:'paper',showarrow:false}];
 return {traces,layout};
}

function reportTables({request,result}){
 const {options}=request,names=result.names;
 const out=Object.entries(result.tables).map(([key,rows])=>({caption:'Response table · '+nameOf.get(key),
  headers:['Factor','Level','Average','Runs','Delta','Rank'],rows:rows.flatMap(row=>row.entries.map((entry,i)=>
   [row.factor,entry.level,entry.value,entry.n,i===0?row.delta:null,i===0?row.rank:null]))}));
 const model=result.models.find(model=>model.metric===options.metric);
 if(model?.anova)out.push({caption:'ANOVA · '+nameOf.get(options.metric),headers:['Source','DF','Adjusted SS','Adjusted MS','F','P'],
  rows:[...model.anova.map(term=>[term.name,term.df,term.ss,term.ms,term.f,term.p]),['Residual error',model.df,model.error,model.ms,null,null]]});
 if(model?.coefficients)out.push({caption:'Coefficients · '+nameOf.get(options.metric),headers:['Term','Estimate','SE','P','CI lower','CI upper'],
  rows:model.coefficients.map(term=>[term.name,term.estimate,term.se,term.p,...term.ci])});
 out.push({caption:'Prediction and independent confirmation',headers:['Statistic','Predicted','CI lower','CI upper','Confirmed','Confirmed − predicted'],
  rows:result.predictions.map(row=>{
   const observed=result.confirmation?.[row.metric]??null;
   return [nameOf.get(row.metric),row.value,...row.ci,observed,observed===null||!result.comparable?null:observed-row.value];
  })});
 out.push({caption:'Control run summaries',headers:['Control run','Replicate',...names,'First worksheet row','Measurements','Noise conditions','Signal levels',
  'S/N (dB)',result.mode==='dynamic'?'Slope':'Mean','SD','Log SD','Data note'],
  rows:result.runs.map(group=>[group.control??group.id,group.replicate,...group.factors,group.rows[0],group.n,group.noiseConditions,group.signalLevels,
   group.sn,result.mode==='dynamic'?group.slope:group.mean,group.sd,group.logSd,group.reason])});
 return out;
}

export function taguchiCsv(data){
 const sections=reportTables(data);
 sections.push({caption:'Prediction settings',headers:['Source ID','Source version',...data.result.names],
  rows:[[data.request.source.datasetId,data.request.source.version,...data.result.settings]]});
 if(data.request.options.confirm.length)sections.push({caption:'Independent confirmation observations',
  headers:data.result.mode==='dynamic'?['Signal','Response']:['Response'],rows:data.request.options.confirm});
 return sections.flatMap(table=>[[table.caption],table.headers,...table.rows,[]]).map(row=>row.map(barCsvCell).join(',')+'\r\n');
}

export function taguchiConfirmationWorksheet({request,result},fitId){
 if(!result.predictions.length)throw new Error('Fit a model with an estimable prediction before creating a confirmation worksheet.');
 const dynamic=result.mode==='dynamic',predicted=new Map(result.predictions.map(row=>[row.metric,row.value]));
 const noiseRows=result.noiseArray?TAGUCHI_ARRAYS[result.noiseArray].rows.map(row=>result.noiseColumns.map((column,i)=>result.noiseLevels[i][row[column-1]])):[[]];
 const planned=dynamic?result.signals.flatMap(signal=>noiseRows.map(noise=>[signal,null,...noise])):
  result.noiseArray?noiseRows.map(noise=>[null,...noise]):Array.from({length:3},()=>[null]);
 const observations=request.options.confirm.length?request.options.confirm.map(row=>[...row,...result.noiseNames.map(()=>null)]):planned;
 const {confirm,view,interaction,...modelOptions}=request.options;
 const dataColumns=[
  ...(dynamic?[{name:'Signal',type:'number'}]:[]),{name:'Confirmation response',type:'number'},
  ...result.noiseNames.map((name,i)=>({name:'Noise: '+name,type:typeof result.noiseLevels[i][0]==='number'?'number':'text'})),
  ...result.names.map((name,i)=>({name:'Setting: '+name,type:typeof result.settings[i]==='number'?'number':typeof result.settings[i]==='boolean'?'boolean':'text'})),
  ...[...predicted.keys()].map(metric=>({name:'Predicted '+nameOf.get(metric),type:'number'})),
  {name:'Source fit ID',type:'text'},{name:'Source worksheet version',type:'integer'},{name:'Source fit settings',type:'text'},
 ];
 const specification=JSON.stringify(modelOptions);
 return {name:'Taguchi confirmation',columns:dataColumns,rows:observations.map(row=>[...row,...result.settings,...predicted.values(),fitId,request.source.version,specification]),
  source:{kind:'derived',parentDatasetId:request.source.datasetId,parentVersion:request.source.version}};
}

export function renderTaguchi(document,host,data,graph,onReady,onError,onRow,store){
 const {result,request}=data,options=request.options,display=reportTables(data).map(table=>({...table,
  rows:(table.caption==='Control run summaries'?table.rows.slice(0,100):table.rows).map(row=>row.map((value,i)=>{
   if(typeof value!=='number')return value??'—';
   const label=table.headers[i];
   if(label==='P'&&value<.005)return '<0.01';
   return ['DF','Runs','Rank','First worksheet row','Control run','Replicate','Measurements','Noise conditions','Signal levels'].includes(label)?String(value):format(value);
  }))}));
 const model=result.models.find(item=>item.metric===options.metric),unavailable=result.runs.filter(group=>group.reason).length;
 const checks=[];
 if(unavailable)checks.push({ok:false,name:'Signal-to-noise',message:unavailable+' control runs have an undefined result. See the data notes.'});
 if(model?.reason||model?.df===0)checks.push({ok:false,name:'ANOVA',message:model.reason??'The model is saturated. Error-based tests and intervals are unavailable.'});
 if(result.confirmation?.reason)checks.push({ok:false,name:'Confirmation',message:result.confirmation.reason});
 if(!result.comparable)checks.push({ok:false,name:'Confirmation coverage',message:'Collect confirmation responses at all signal levels to compare with the prediction.'});
 const report={...data,observations:{excluded:{missing:result.excluded.missing,invalid:result.excluded.invalid,missingGroup:result.excluded.roles}},
  result:{...result,conclusion:{significant:false,text:result.runs.length+' control runs analyzed · '+result.response},checks}};
 const method=[['Design',result.array??'Custom worksheet'],['Response',result.mode],['Worksheet version',request.source.version],
  ['S/N convention',options.mode==='static'?new Map(TAGUCHI_STATIC).get(options.sn):options.adjusted?'Adjusted slope² / MSE':'Slope² / MSE'],
  ...(options.mode==='dynamic'?[['Slope fit',new Map(TAGUCHI_REFERENCE).get(options.reference)]]:[]),
  ['Prediction settings',result.names.map((name,i)=>name+' = '+doeDisplayText(result.settings[i])).join(' · ')],
  ['Confidence level',doeDisplayText(options.confidence)+'%'],...(result.confirmation?[['Independent confirmation measurements',result.confirmation.n]]:[])];
 const view=renderTTest(document,host,report,graph,{
  name:TAGUCHI_NAME,figure:(width,height)=>taguchiFigure(data,graph,width,height),tables:{tables:display,method},columnOf:()=>request.source.columnId,
  limited:result.runs.length>100?'Showing the first 100 control runs. CSV includes every run.':options.view==='signal'&&result.runs.length>32?'Showing signal fits for the first 32 control runs.':null,
  withoutGroup:'rows with missing roles',advice:'Each control run has equal weight in its response tables and fitted models. Confirmation measurements are analyzed independently.',
 },{onReady,onError,onRow});
 if(!store||!result.predictions.length)return view;
 const actions=document.createElement('div'),button=document.createElement('button'),status=document.createElement('span');
 button.type='button';button.textContent='Create confirmation worksheet';status.setAttribute('role','status');actions.append(button,status);
 host.lastElementChild?.querySelector('.pp-ttest-details')?.before(actions);
 button.addEventListener('click',async ()=>{
  button.disabled=true;status.textContent='Creating confirmation worksheet…';
  try{await store();status.textContent='Confirmation worksheet created.';}
  catch(error){status.textContent=error.message;}
  finally{button.disabled=false;}
 });
 return view;
}
