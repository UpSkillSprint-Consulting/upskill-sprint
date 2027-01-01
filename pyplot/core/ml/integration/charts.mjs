// The chart seam. A slice describes its charts as data and gives each one a function that turns a saved result into numbers to draw.
// Nothing here trains, scores, reads the worksheet or asks the ML worker.
import {contract,flag,header,id,integer,list,nullable,number,oneOf,record,refuse,text} from '../contracts/base.mjs';
import {TASKS} from '../contracts/config.mjs';
import {LIMITS} from '../contracts/limits.mjs';
import {MAX_CHARTS} from '../persistence/chart-view.mjs';

/** The groups of the chart list, in this order. A group without charts is left out. */
export const CHART_GROUPS=Object.freeze({performance:'Model performance',errors:'Residuals and errors',validation:'Validation',model:'Model-specific diagnostics',effects:'Feature effects',pipeline:'Pipeline diagnostics',tuning:'Tuning and comparison'});
/** What a chart needs from the saved result, and what to say when it is not there. */
export const CHART_NEEDS=Object.freeze({
 'fold-scores':{met:input=>input.trials.length>0,reason:'This run has no fold scores'},
 'selected-model':{met:input=>input.selected!==null,reason:'This run stopped before a model was chosen'},
 'fold-predictions':{met:input=>input.foldPredictions!==null,reason:'No fold predictions were saved with this result'},
 'final-test':{met:input=>input.finalTest!==null,reason:'Available after the final test. The held-back rows are not shown before it'},
 'final-test-predictions':{met:input=>input.finalTest?.predictions!=null,reason:'Available after the final test. The held-back rows are not shown before it'},
 'several-trials':{met:input=>input.trials.length>1,reason:'Only one combination was tried'}
});
export const readChartEntry=record({
 id,version:integer(1,1000),title:text(120),group:oneOf(Object.keys(CHART_GROUPS)),order:integer(0,1000),recommended:flag,
 tasks:list(oneOf(TASKS),{min:1,max:2,unique:true}),
 /** Only for results of these models, or null for any. */
 models:nullable(list(id,{min:1,max:100,unique:true})),
 needs:list(oneOf(Object.keys(CHART_NEEDS)),{max:Object.keys(CHART_NEEDS).length,unique:true}),
 /** Null when the saved result has everything. Else the chart needs its own calculation, which a person must start; choosing the chart never does. */
 extra:nullable(record({what:text(200),cost:text(200)}))
});
const MAX_POINTS=LIMITS.rows,MAX_SERIES=30;
const axis=record({title:text(200),type:oneOf(['number','category'])});
const readSeries=record({name:text(120),
 type:oneOf(['points','line','bars']),
 /** "reference" is a fixed guide, such as the line of perfect agreement. A theme never makes it look like data. */
 role:oneOf(['data','reference']),
 x:list((value,at)=>typeof value==='string'?text(200)(value,at):number()(value,at),{max:MAX_POINTS}),
 /** Null is a value that could not be worked out. It leaves a gap and is named in the table. */
 y:list(nullable(number()),{max:MAX_POINTS})});
/** The numbers of one chart. Whoever makes it cannot send code, markup or settings for the drawing library. */
export const readChart=contract('ml-chart',{1:(value,at)=>{
 const chart=record({...header('ml-chart',1),x:axis,y:axis,series:list(readSeries,{min:1,max:MAX_SERIES}),notes:list(text(400),{max:10})})(value,at);
 const kind=chart.x.type==='number'?'number':'string';
 for(const {x,y,name} of chart.series)if(x.length!==y.length||x.some(item=>typeof item!==kind))refuse('invalid',`The series "${name}" does not fit the axes`);
 if(new Set(chart.series.map(item=>item.name)).size!==chart.series.length)refuse('invalid','Two series share a name');
 if(chart.y.type!=='number')refuse('invalid','The vertical axis must hold numbers');
 if(chart.series.reduce((sum,item)=>sum+item.x.length,0)>MAX_POINTS*2)refuse('limit','This chart has too many points');
 return chart;
}});
const inputs=new WeakMap();
/** A copy that nobody can change. Lists of numbers are the bulk of it, and they are only copied and closed. */
function sealed(value){
 if(value===null||typeof value!=='object')return value;
 return Object.freeze(Array.isArray(value)?value.map(sealed):Object.fromEntries(Object.entries(value).map(([key,item])=>[key,sealed(item)])));
}
/**
 * All that a chart may see: a part of the saved result, copied and frozen all the way down, so no chart can change what another one or the
 * evaluation reads. It is made once for each result. The held-back rows are not in it, nor which rows they are, until the final test is done.
 * `rows` in the predictions are positions among the used rows, never worksheet labels.
 */
export function chartInput({config,result}){
 const made=inputs.get(result);if(made)return made;
 const folds=result.predictions.find(item=>item.from==='folds')??null,tested=result.predictions.find(item=>item.from==='final-test')??null;
 const input=sealed({state:result.state,task:config.task,model:config.pipeline.model.method,measure:result.measure,trials:result.trials,trialsPlanned:result.trialsPlanned,selected:result.selected,
  // Only a finished final test has this part, and the held-back rows are nowhere else.
  features:result.features,featuresTotal:result.featuresTotal,foldPredictions:folds,finalTest:result.finalTest&&{scores:result.finalTest.scores,reuse:result.finalTest.reuse,predictions:tested}});
 inputs.set(result,input);return input;
}
/** The function that makes each listed chart. It is kept here, so that `drawChart` is the only way to it. */
const makers=new WeakMap(),origins=new WeakMap();
/** Called by the feature list for each chart that passed its checks. */
export function listChart(entry,modes,make){const chart=Object.freeze({entry,modes});makers.set(chart,make);return chart;}
const fits=({entry},{task,pipeline})=>entry.tasks.includes(task)&&(entry.models===null||entry.models.includes(pipeline.model.method));
/**
 * What can be said about one chart for one result, or without a result in a plan. Drawing here needs proof for the browser: for the drawing of
 * saved numbers, or for the chart's own calculation (`uses` says which). A chart that is proved only as a Python file is "local-only": it can be
 * chosen for the export, and is not drawn here.
 */
function stateOf(chart,{config,result}){
 const {entry,modes}=chart;
 const {id,title,group,recommended,extra}=entry,uses=extra?'calculation':'saved-numbers',local=modes.script.evidence!==null&&modes.notebook.evidence!==null,browser=modes.browser.evidence!==null;
 const item=(status,reason=null)=>({id,title,group,recommended,status,reason,extra,uses,mode:browser&&local?'browser-and-local':local?'local-only':'not-qualified'});
 // Checked again for every drawing: a state that was made for one model or task may not be used for another (ML06-P3-04).
 if(!fits(chart,config))return item('unavailable',entry.tasks.includes(config.task)?'This chart is not for this kind of model':'This chart is not for this kind of target');
 const unproved=`${extra?'Its own calculation is':'Drawing these saved numbers is'} not proved in the browser: ${modes.browser.reason}`;
 if(!browser&&!local)return item('unavailable',unproved);
 if(!result)return item('planned',browser?'Drawn once there is a result':`Local only, so it can be in the Python files and is not drawn here. ${unproved}`);
 const input=chartInput({config,result}),missing=entry.needs.map(name=>CHART_NEEDS[name]).find(need=>!need.met(input));
 if(missing)return item('unavailable',missing.reason);
 if(!browser)return item('local-only',unproved);
 return extra?item('needs-extra',`${extra.what}. This is a separate calculation: ${extra.cost}`):item('available');
}
/**
 * Every chart that fits the task and model, in order: available, needs-extra, local-only or unavailable, with the reason. Without a result
 * (`config` alone) a chart is "planned", and nothing is drawn. `charts` comes from the feature list.
 */
export function chartStates(charts,{config,result=null}){
 const groups=Object.keys(CHART_GROUPS);if(charts.some(chart=>!makers.has(chart)))refuse('invalid','A chart must come from the feature list');
 return charts.filter(chart=>fits(chart,config))
  .sort((a,b)=>groups.indexOf(a.entry.group)-groups.indexOf(b.entry.group)||a.entry.order-b.entry.order||(a.entry.id<b.entry.id?-1:1))
  .map(chart=>{const state=Object.freeze(stateOf(chart,{config,result}));origins.set(state,chart);return state;});
}
/** The charts to draw now, in order, and the chosen ones that cannot be drawn. */
export function chosenCharts(states,view){
 const usable=states.filter(item=>item.status==='available');
 if(view.choice!=='custom')return {shown:usable.filter(item=>view.choice==='all'||item.recommended).slice(0,MAX_CHARTS),missing:[]};
 const known=new Map(states.map(item=>[item.id,item])),shown=[],missing=[];
 for(const id of view.charts){
  const item=known.get(id);
  if(item?.status==='available')shown.push(item);
  else missing.push({id,title:item?.title??id,reason:item?.reason??'This release of PyPlot does not have this chart, or it does not fit this result'});
 }
 return {shown,missing};
}
/**
 * The charts for a Python file, from the states of a plan: {included, left}. A chart goes in when it was chosen, is proved in both kinds of file and
 * has its Python. Every other chosen chart is named with its reason.
 */
export function exportedCharts(states,view,{python}){
 const known=new Map(states.map(item=>[item.id,item])),wanted=view.choice==='custom'?view.charts:states.filter(item=>view.choice==='all'||item.recommended).map(item=>item.id),included=[],left=[];
 for(const id of wanted){
  const state=known.get(id),chart=origins.get(state);
  if(!chart)left.push({id,reason:'This release of PyPlot does not have this chart, or it does not fit this analysis'});
  else if(state.mode==='not-qualified')left.push({id,reason:`Not proved as a Python file: ${chart.modes.script.reason??chart.modes.notebook.reason}`});
  else if(chart.entry.extra||!python.charts.has(id))left.push({id,reason:'It has no Python version yet'});
  else included.push({entry:chart.entry,title:state.title});
 }
 return {included,left};
}
/**
 * Makes the numbers of one chart, for a state that `chartStates` returned. Whether it may be drawn is worked out again for exactly this result, so
 * neither an altered state nor one of another result gets past the check. A chart that fails says so, and is never replaced by a guess.
 */
export function drawChart(state,experiment){
 const chart=origins.get(state);if(!chart)return {chart:null,reason:'This chart does not come from the feature list'};
 const {status,reason}=stateOf(chart,experiment);if(status!=='available')return {chart:null,reason};
 try{return {chart:readChart(makers.get(chart)(chartInput(experiment))),reason:null};}
 catch(error){return {chart:null,reason:`This chart could not be made: ${error.message}`};}
}
