import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';
import {escape,renderTTest} from './t-test-report.mjs';
import {DOE_TICK_FORMAT,doeReportNumber} from './doe-display.mjs';
import {plotlyBounds} from './chart-axis-bounds.mjs';
import {barCsvCell} from './bar-chart-render.mjs';
import {OPTIMIZER_NAME,OPTIMIZER_MODES} from './doe-optimizer.mjs';

const goalNames=new Map(OPTIMIZER_MODES);
const fmt=value=>typeof value==='number'?doeReportNumber(value):value??'—';
const attr=value=>escape(value).replaceAll('"','&quot;');
const boundText=(lower,upper)=>lower===null||upper===null?'—':fmt(lower)+' to '+fmt(upper);

export function optimizerFigure({request,result},graph,width,height){
 const template=createPlotlyThemeTemplate(graph.presetId,graph.overrides),field=result.domains[request.options.sensitivity];
 const categorical=typeof field.levels?.[0]==='string';
 const layout={template,width,height:height??Math.max(350,Math.round(width*.55)),showlegend:graph.legend,
  title:{text:escape(graph.title||'Response sensitivity')},paper_bgcolor:template.layout.paper_bgcolor,plot_bgcolor:template.layout.plot_bgcolor,
  margin:{l:78,r:32,t:52,b:92},legend:{orientation:'h',y:-.21},
  xaxis:{title:{text:escape(graph.horizontalLabel||field.name)},showgrid:graph.grid,
   ...(categorical?{type:'category',categoryorder:'array',categoryarray:field.levels.map(escape)}:{tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.x)})},
  yaxis:{title:{text:escape(graph.verticalLabel||'Desirability')},showgrid:graph.grid,tickformat:DOE_TICK_FORMAT,...plotlyBounds(graph.formatting?.axisBounds?.y,[0,1])}};
 const path=result.sensitivity?.values??[];
 if(!path.length)layout.annotations=[{text:'No feasible settings for the selected scenario.',x:.5,y:.5,xref:'paper',yref:'paper',showarrow:false}];
 const x=path.map(row=>categorical?escape(row.value):row.value);
 const plot=(name,get,extra={})=>({type:'scatter',mode:'lines+markers',name:escape(name),x,
  y:path.map(entry=>entry.point?get(entry.point):null),connectgaps:false,...extra});
 const hoverX=categorical?'%{x}':'%{x:.2~f}';
 const traces=[plot('Composite',row=>row.composite,{line:{width:3},hovertemplate:hoverX+'<br>Composite %{y:.2f}<extra></extra>'}),
  ...result.responses.map((response,i)=>plot(response.name,row=>row.individual[i],{
   customdata:path.map(entry=>entry.point?.predictions[i].estimate??null),
   hovertemplate:hoverX+'<br>Desirability %{y:.2f}<br>Fitted response %{customdata:.2f}<extra>%{fullData.name}</extra>',
  }))];
 const chosen=result.selected?.settings[request.options.sensitivity];
 if(chosen!==undefined)layout.shapes=[{type:'line',x0:categorical?escape(chosen):chosen,x1:categorical?escape(chosen):chosen,
  yref:'paper',y0:0,y1:1,line:{width:1,dash:'dot'}}];
 return {traces,layout};
}

function reportTables({request,result}){
 const {options}=request,{responses,domains,selected,alternatives,sensitivity,confirmation}=result;
 const inputNames=domains.map(item=>item.name);
 const tables=[
  {caption:'Response goals and saved fits',headers:['Response','Fit','Fit ID','Scale','Goal','Lower','Target','Target high','Upper','Weight','Importance','Confidence (%)'],
   rows:responses.map((response,i)=>{
    const goal=options.goals[i];
    return [response.name,response.title,response.id,response.mode,goalNames.get(goal.mode),goal.lower,goal.target,goal.targetHigh,goal.upper,
     goal.weight,goal.importance,response.confidence];
   })},
  {caption:'Factor region',headers:['Factor','Minimum','Maximum','Levels','Fixed value','Step'],
   rows:domains.map(field=>[field.name,field.min??null,field.max??null,field.levels?.join(' / ')??null,field.fixed,field.step??null])},
  {caption:'Candidate solutions',headers:['Solution','Composite',...inputNames,...responses.map(item=>'Fit · '+item.name)],
   rows:alternatives.map((row,i)=>[i+1,row.composite,...row.settings,...row.predictions.map(item=>item.estimate)])},
 ];
 if(selected){
  tables.push({caption:'Selected settings',headers:['Composite',...inputNames],rows:[[selected.composite,...selected.settings]]},
   {caption:'Selected response predictions',headers:['Response','Estimate','Desirability','Mean CI lower','Mean CI upper',
    'Individual PI lower','Individual PI upper','Goal status'],rows:responses.map((row,i)=>{
    const prediction=selected.predictions[i];
    return [row.name,prediction.estimate,selected.individual[i],...(prediction.confidence??[null,null]),...(prediction.prediction??[null,null]),
     selected.individual[i]===1?'At target':selected.individual[i]>0?'Within bounds':'At or outside an unacceptable limit'];
   })});
 }
 if(options.constraints.length)tables.push({caption:'Linear constraints',headers:['Constraint',...inputNames,'Limit','At selection','Slack','Status'],
  rows:options.constraints.map(({weights,max},i)=>{
   const value=selected?weights.reduce((sum,w,j)=>sum+(w===0?0:w*selected.settings[j]),0):null;
   const slack=value===null?null:max-value;
   return [i+1,...weights,max,value,slack,slack===null?null:Math.abs(slack)<=1e-8*Math.max(1,Math.abs(max))?'Active':'Inside'];
  })});
 if(sensitivity)tables.push({caption:'Sensitivity profile',headers:[domains[options.sensitivity].name,'Composite',...responses.map(item=>item.name)],
  rows:sensitivity.values.map(entry=>[entry.value,entry.point?.composite??null,...responses.map((_,i)=>entry.point?.predictions[i].estimate??null)])});
 if(confirmation?.matched)tables.push({caption:'Independent confirmation',headers:['Response','Runs','Trials','Observed','Observed CI lower','Observed CI upper',
  'Predicted','Observed − predicted','Observed desirability'],
  rows:confirmation.rows.map((row,i)=>[responses[i].name,row.runs,row.trials??null,row.observed,...row.interval,selected.predictions[i].estimate,row.difference,row.desirability])});
 return tables;
}
function reportMethod({request,result}){
 const method=[['Worksheet',result.name],['Source revision',request.source.version],['Worksheet ID',request.source.datasetId],['Seed',request.options.seed],
  ['Search',result.search.reason],['Settings evaluated',result.search.tried],['Feasible settings',result.search.feasible],
  ['Settings with positive desirability',result.search.acceptable]];
 if(result.sensitivity?.balance!=null)method.push(['Sensitivity balance',result.domains[result.sensitivity.balance].name]);
 if(result.key)method.push(['Selected scenario ID',result.key]);
 if(result.confirmation)method.push(['Confirmation worksheet',result.confirmation.name+' · version '+result.confirmation.version]);
 return method;
}
function summary(result){
 if(!result.search.feasible)return 'No feasible factor settings were found.';
 if(result.scenarioOutside)return 'The manual scenario is outside the shared fitted region or factor constraints.';
 if(result.allUnacceptable)return 'No searched settings satisfied every response bound.';
 return result.search.exact?'Best solution on the finite grid.':'Best solution found in the search region.';
}

export function optimizerCsv(data){
 const tables=reportTables(data);
 if(data.request.options.confirmation?.key===data.result.key&&data.request.options.confirmation){
  tables.push({caption:'Independent confirmation observations',headers:['Run',...data.result.responses.flatMap(({name,mode})=>
   mode==='continuous'?[name]:[name,mode==='probability'?name+' trials':name+' measurement count'])],
   rows:data.request.options.confirmation.rows.map((row,i)=>[i+1,...row.flatMap((value,j)=>
    data.result.responses[j].mode==='continuous'?[value]:value??[null,null])])});
 }
 return [['Response Optimizer',summary(data.result)],...reportMethod(data),[],...tables.flatMap(table=>[[table.caption],table.headers,...table.rows,[]])]
  .map(row=>row.map(barCsvCell).join(',')+'\r\n');
}
export function optimizerReportHtml(data,image){
 const cells=(row,tag)=>row.map(value=>'<'+tag+'>'+escape(fmt(value))+'</'+tag+'>').join('');
 const tables=reportTables(data).map(table=>'<table><caption>'+escape(table.caption)+'</caption><thead><tr>'+cells(table.headers,'th')+
  '</tr></thead><tbody>'+table.rows.map(row=>'<tr>'+cells(row,'td')+'</tr>').join('')+'</tbody></table>');
 const plot=typeof image==='string'&&/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(image)?
  '<img alt="Response sensitivity chart" src="'+attr(image)+'">':'';
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>Response Optimizer report</title><style>body{font:15px system-ui;margin:2rem;color:#182637}img{max-width:100%}'+
  'table{border-collapse:collapse;margin:1.6rem 0;width:100%}th,td{border:1px solid #bdc7d2;padding:.42rem;text-align:left}'+
  'caption{font-size:1.15rem;font-weight:bold;text-align:left;margin:.5rem 0}dt{font-weight:bold}dd{margin:0 0 .45rem}'+
  '@media print{body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}}</style><body><h1>Response Optimizer</h1><p>'+
  escape(summary(data.result))+'</p><dl>'+reportMethod(data).map(([label,value])=>'<dt>'+escape(label)+'</dt><dd>'+escape(value)+'</dd>').join('')+
  '</dl>'+plot+tables.join('')+'</body></html>';
}

const KEY_COLUMN='DOE scenario key';
function confirmationColumns(result){
 const settings=result.domains.map((item,i)=>({name:'Setting '+(i+1)+' · '+item.name,type:typeof item.levels?.[0]==='string'?'text':'number'}));
 const responses=result.responses.flatMap(({name,mode},i)=>{
  const title='Response '+(i+1)+' · '+name;
  return mode==='continuous'?[{name:title+' observed',type:'number'}]:mode==='probability'?
   [{name:title+' events',type:'integer'},{name:title+' trials',type:'integer'}]:
   [{name:title+' observed SD',type:'number'},{name:title+' measurement count',type:'integer'}];
 });
 const predictions=result.responses.flatMap(({name},i)=>{
  const label='Prediction '+(i+1)+' · '+name;
  return [label,label+' mean CI lower',label+' mean CI upper',label+' individual PI lower',label+' individual PI upper']
   .map(name=>({name,type:'number'}));
 });
 return [{name:'Confirmation run',type:'integer'},...settings,...responses,...predictions,{name:KEY_COLUMN,type:'text'}];
}

export function optimizerConfirmationWorksheet({request,result}){
 if(!result.selected||!result.key)throw new Error('Choose a feasible scenario before preparing confirmation runs.');
 const {selected}=result,count=result.responses.reduce((total,{mode})=>total+(mode==='continuous'?1:2),0);
 const predictions=selected.predictions.flatMap(prediction=>[prediction.estimate,...(prediction.confidence??[null,null]),...(prediction.prediction??[null,null])]);
 return {name:result.name.slice(0,88)+' · DOE confirmation',columns:confirmationColumns(result),
  rows:Array.from({length:request.options.confirmationRuns},(_,i)=>[i+1,...selected.settings,...Array(count).fill(null),...predictions,result.key]),
  source:{kind:'derived',parentDatasetId:request.source.datasetId,parentVersion:request.source.version}};
}

export function isOptimizerConfirmation({request,result},metadata){
 const columns=confirmationColumns(result);
 return Boolean(result.selected&&metadata.source.parentDatasetId===request.source.datasetId&&
  metadata.source.parentVersion===request.source.version&&metadata.rowCount>=1&&metadata.rowCount<=30&&
  metadata.columns.length===columns.length&&metadata.columns.every((column,i)=>column.name===columns[i].name));
}

export async function readOptimizerConfirmation(api,data,pin){
 const {result}=data,metadata=await api.metadata(pin);
 if(!isOptimizerConfirmation(data,metadata))throw new Error('Choose a confirmation worksheet created from this fitted experiment.');
 const page=await api.range({...pin,offset:0,limit:metadata.rowCount});
 const rows=page.rowIds.map((_,i)=>{
  const row=page.columns.map(column=>column.values[i]);
  if(row.at(-1)!==result.key||result.selected.settings.some((value,j)=>row[j+1]!==value))
   throw new Error('The confirmation worksheet settings belong to a different scenario.');
  let next=result.domains.length+1;
  return result.responses.map(({mode})=>{
   const value=row[next++];
   if(mode==='continuous')return value;
   const count=row[next++];
   if(value==null&&count==null)return null;
   if(value==null||count==null)throw new Error('Enter both the observed value and its count, or leave both blank.');
   return [value,count];
  });
 });
 return {...pin,name:metadata.name,key:result.key,rows};
}

export function renderOptimizer(document,host,data,graph,onReady,onError,actions){
 const {request,result}=data,checks=[];
 for(const response of result.responses)if(response.warning)checks.push({ok:false,name:response.name,message:response.warning});
 if(result.confirmation&&!result.confirmation.matched)checks.push({ok:false,name:'Confirmation',message:'The saved observations belong to another scenario. Select a matching confirmation worksheet.'});
 const report={...data,observations:{excluded:{}},result:{...result,conclusion:{significant:false,text:summary(result)},checks}};
 const tables=reportTables(data).map(table=>({...table,rows:table.rows.map(row=>row.map(fmt))}));
 const chart=renderTTest(document,host,report,graph,{name:OPTIMIZER_NAME,tables:{method:reportMethod(data),tables},
  figure:(w,h)=>optimizerFigure(data,graph,w,h),advice:'Desirability combines the fitted responses. Confirmation data are compared separately.',
 },{onReady,onError});
 if(!actions)return chart;
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
 const button=(text,action)=>{
  const node=el('button',text);node.type='button';node.addEventListener('click',()=>void perform(node,action));return node;
 };
 const toolbar=el('div'),status=el('span');status.setAttribute('role','status');
 let pending=false;
 async function perform(control,action){
  if(pending)return;
  pending=true;control.disabled=true;status.textContent='Working…';
  try{status.textContent=(await action())??'';}
  catch(error){status.textContent=error.message;}
  finally{pending=false;control.disabled=false;}
 }
 if(result.alternatives.length){
  const label=el('label','Candidate solution '),select=el('select');
  select.setAttribute('aria-label','Candidate solution');
  result.alternatives.forEach((point,i)=>select.append(new document.defaultView.Option((i+1)+' · '+fmt(point.composite),String(i))));
  label.append(select);toolbar.append(label,button('Use candidate settings',()=>actions.use(result.alternatives[Number(select.value)].settings)));
 }
 if(result.sensitivity){
  const {values}=result.sensitivity,field=result.domains[request.options.sensitivity],label=el('label','Sensitivity · '+field.name+' ');
  const slider=el('input'),reading=el('output'),use=button('Use sensitivity settings',()=>actions.use(values[Number(slider.value)].settings));
  Object.assign(slider,{type:'range',min:0,max:values.length-1,step:1,value:Math.max(0,values.findIndex(row=>row.value===result.selected.settings[request.options.sensitivity]))});
  slider.setAttribute('aria-label','Sensitivity setting');
  const update=()=>{
   const {value,point}=values[Number(slider.value)];
   slider.setAttribute('aria-valuetext',String(value));use.disabled=!point;
   reading.textContent=fmt(value)+' · '+(point?'Composite '+fmt(point.composite)+' · '+result.responses.map((response,i)=>
    response.name+' '+fmt(point.predictions[i].estimate)).join(' · '):'Outside the shared fitted region');
  };
  slider.addEventListener('input',update);update();label.append(slider,reading);toolbar.append(label,use);
  const comparables=el('select'),target=el('label','Confirmation worksheet ');
  const picker=actions.picker,find=button('Find confirmation worksheets',actions.list);
  comparables.setAttribute('aria-label','Confirmation worksheet');target.append(comparables);
  comparables.addEventListener('change',()=>{picker.selected=comparables.value;});
  const compare=button('Compare confirmation',()=>{
   const pin=picker.worksheets[comparables.selectedIndex];
   return actions.compare({datasetId:pin.id,version:pin.version});
  });
  picker.update=moveFocus=>{
   const {worksheets,selected}=picker;
   comparables.replaceChildren(...(worksheets??[]).map(({id,version,name})=>
    new document.defaultView.Option(name+' · v'+version,id+':'+version)));
   if(selected)comparables.value=selected;
   target.hidden=compare.hidden=!worksheets?.length;
   if(moveFocus&&!target.hidden)comparables.focus({preventScroll:true});
  };
  picker.update(false);
  toolbar.append(button('Create confirmation worksheet',actions.create),find,target,compare);
 }
 toolbar.append(status);
 host.lastElementChild?.querySelector('.pp-bar-surface')?.after(toolbar);
 return chart;
}
