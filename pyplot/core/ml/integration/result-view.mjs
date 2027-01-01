// How a saved ML result looks in PyPlot's own results area. It reads the saved result and nothing else: no training, no scoring, no worksheet
// values. What a result is worth (its state, its rows, the final test and every warning) is always there, whatever charts a person hides.
import {DEFAULT_CHART_VIEW,readMLChartView} from '../persistence/chart-view.mjs';
import {createExperimentStore} from '../persistence/experiment-store.mjs';
import {ML_EXPERIMENT} from '../persistence/result-addition.mjs';
import {refuse} from '../contracts/base.mjs';
import {addChartLook} from './chart-look.mjs';
import {addChartPicker} from './chart-picker.mjs';
import {addChart} from './chart-plot.mjs';
import {chartStates,chosenCharts,drawChart} from './charts.mjs';
import {builder,shown} from './dom.mjs';
import {createPythonDownload} from './python-export.mjs';
import {RUNTIME} from '../runtime/asset-list.mjs';

const count=(value,one,many=one+'s')=>`${value.toLocaleString('en')} ${value===1?one:many}`;
const REUSE={unused:'Final test done once, on held-back rows that this project had not used before.',
 'same-rows':'Not an independent test: the same held-back rows were already used by another final test in this project.',
 'maybe-seen':'Not an independent test: some of these held-back rows may have been used by an earlier final test in this project.'};
const EXCLUDED={filtered:'hidden by the worksheet filter','missing-target':'no target value','invalid-target':'an invalid target value',censored:'a detection limit','missing-group':'no group','missing-time':'no time','missing-weight':'no weight','invalid-weight':'an invalid weight',duplicate:'a repeated row'};
/** What must be said about a result, as {headline, warnings, facts, scores}. */
export function evaluationOf({config,data,result},{incomplete=false}={}){
 const {state,trials,selected,rows,finalTest,measure}=result,chosen=trials.find(item=>item.id===selected),failed=trials.filter(item=>item.mean.value===null).length;
 const value=({value,reason})=>value===null?`Not available: ${reason}`:shown(value);
 const headline=state==='partial'?`Stopped early after ${trials.length} of ${count(result.trialsPlanned,'combination')}. No model was chosen.`
  :state==='selected'?'A model was chosen by its fold scores. The final test has not been run for this result.':REUSE[finalTest.reuse];
 return {headline,
  warnings:[...(state==='evaluated'&&finalTest.reuse!=='unused'?['Do not report these final test scores as an independent check.']:[]),
   ...(incomplete?['Part of the record of final tests in this project is lost. Nobody can say whether other held-back rows were used before.']:[]),
   ...(failed?[`${count(failed,'combination')} could not be scored.`]:[]),...result.warnings.map(item=>item.message)],
  facts:[['Worksheet version',config.source.version],['Rows used for training',rows.train],['Rows held back for the final test',rows.test],...(rows.leftOut?[['Rows left out by the split',rows.leftOut]]:[]),
   ...data.excluded.map(item=>[`Rows left out: ${EXCLUDED[item.reason]??item.reason}`,item.count]),['Split',`${config.split.method}, ${count(config.split.folds,'fold')}, seed ${config.split.seed}`],['Combinations tried',`${trials.length} of ${result.trialsPlanned}`],
   ['Recipe',result.config.slice(0,12)],['Split identity',result.split.slice(0,12)],['Finished',result.finishedAt]],
  scores:[...(chosen?[[measure.id,`Average of ${count(config.split.folds,'fold')}`,value(chosen.mean)]]:[]),...(finalTest?.scores??[]).map(item=>[item.measure,'Final test',value(item.score)])]};
}
/**
 * Makes the view that `addResultView` takes. `features` is the one list of charts. `onReady` gets the controls for the rest of ML Studio:
 * {store, connect({session, save, history}), record(run), finalTest(id, input), python(id, input)}. `history` asks the worksheet worker for `finalTestRecord`. Until `connect` is called nothing can be trained or scored.
 */
export function createMLResultView({features,runtime=RUNTIME,onReady=()=>{}}){
 return({document,host,authorize,getOwner,themeStore,changed,sync,others})=>{
  let live=null,worksheets=null,current=null;
  const need=()=>live??refuse('state','ML Studio is not running');
  const store=createExperimentStore({session:{holdsML:id=>need().session.holdsML(id),finalTestML:input=>need().session.finalTestML(input)},save:()=>need().save(),history:record=>need().history?.(record)??{ledger:record.ledger,incomplete:record.ledgerIncomplete}});
  const {add,table,row}=builder(document),documentOf=id=>store.documents.find(item=>item.id===id);
  const attempt=action=>{try{action();return true;}catch(error){return error.message;}};
  function clear(){for(const chart of current?.charts.values()??[])chart.clear();current=null;host.replaceChildren();}
  /** Changes how the open result is shown, saves it with the project, and draws again. */
  function present(patch){
   const next=readMLChartView({...current.view,...patch}),same=JSON.stringify(next)===JSON.stringify(DEFAULT_CHART_VIEW);
   store.present(current.id,{chartView:same?null:next});current.view=next;current.preview=null;changed();draw();
  }
  const lookOf=id=>{
   const {graph,view,preview}=current,use=(target,settings)=>preview&&preview.target===target?preview.settings:settings;
   return {graph,appearance:use('',view.appearance),panel:use(id,view.panels[id]??null)};
  };
  function draw(){
   const {view,states,experiment,area,charts,picker,look}=current,{shown:items,missing}=chosenCharts(states,view);
   const wanted=new Set(items.map(item=>item.id));
   for(const [id,chart] of charts)if(!wanted.has(id)){chart.clear();chart.card.remove();charts.delete(id);}
   for(const item of items){
    const options={title:item.title,...lookOf(item.id)},known=charts.get(item.id);
    if(known){known.heading.textContent=options.panel?.title??item.title;known.redraw(options);area.append(known.card);continue;}
    const card=add(area,'section'),heading=add(card,'h4',options.panel?.title??item.title);heading.className='pp-visually-hidden';heading.id=`pp-ml-chart-${item.id}`;card.setAttribute('aria-labelledby',heading.id);card.dataset.chart=item.id;
    const {chart,reason}=drawChart(item,experiment);
    if(chart)charts.set(item.id,{card,heading,...addChart(document,card,chart,options)});
    else{heading.className='';add(card,'p',reason);charts.set(item.id,{card,heading,redraw(){},clear(){}});}
   }
   current.absent.replaceChildren();for(const item of missing)add(current.absent,'li',`${item.title}: ${item.reason}.`);
   picker.show(view);look.show(view,items);
  }
  function show(id){
   const saved=documentOf(id);if(!saved)return clear();
   const key=`${id} ${saved.experiment.result.revision} ${store.incomplete}`;if(current?.key===key)return;
   clear();
   const {experiment}=saved,evaluation=evaluationOf(experiment,{incomplete:store.incomplete}),status=add(host,'section');
   status.dataset.evaluation='';add(status,'h4','Evaluation');add(status,'p',evaluation.headline);
   if(evaluation.warnings.length){const list=add(status,'ul');list.setAttribute('aria-label','Warnings');for(const text of evaluation.warnings)add(list,'li',text);}
   const tables=row(status);tables.style.alignItems='flex-start';tables.style.gap='1rem 3rem';
   if(evaluation.scores.length)table(tables,'Scores',['Measure','From','Value'],evaluation.scores);
   table(tables,'How it was made',['What','Value'],evaluation.facts);
   const tools=add(host,'div'),states=chartStates(features.charts,{config:experiment.config,result:experiment.result});
   current={id,key,experiment,states,graph:saved.graph,view:saved.chartView??DEFAULT_CHART_VIEW,preview:null,charts:new Map(),
    picker:addChartPicker(document,tools,states,choice=>present(choice)),
    look:addChartLook(document,tools,{getOwner,authorize,themeStore,
     onPreview(target,settings){current.preview=target===null?null:{target,settings};for(const item of chosenCharts(current.states,current.view).shown)current.charts.get(item.id).redraw({title:item.title,...lookOf(item.id)});},
     onApply(target,settings){
      if(!target)return present({appearance:settings});
      const panels={...current.view.panels};if(settings)panels[target]=settings;else delete panels[target];present({panels});
     }}),absent:add(host,'ul'),area:add(host,'div')};
   current.absent.setAttribute('aria-label','Chosen charts that cannot be drawn');
   Object.assign(current.area.style,{display:'grid',gap:'1rem',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,26rem),1fr))'});
   draw();
  }
  /** Drops results whose worksheet is gone. While a final test runs this waits until it has ended. */
  const drop=()=>worksheets!==null&&attempt(()=>store.worksheets(worksheets))===true;
  const download=createPythonDownload({features,runtime,authorize,getOwner});
  onReady(Object.freeze({store,
   connect(next){live=next;},
   /** Adds one finished or stopped run and opens it. It takes one of the places for results, however many combinations it tried. */
   record(run){
    store.add(run,others());changed();sync(run.id);
    // An ordinary project may hold a worksheet whose held-back rows were used before. If nobody can answer, the status stays "unknown".
    return store.consult().then(()=>sync(),()=>{});
   },
   /** The Python files of one saved result, with its charts and look. `input` has the mode and what only the worksheet knows. */
   async python(id,input){
    const saved=documentOf(id)??refuse('state','This ML result is no longer in the project');
    return download({...input,experiment:saved.experiment,view:saved.chartView,graph:saved.graph});
   },
   async finalTest(id,input){
    try{return await store.finalTest(id,input);}
    finally{drop();sync();}
   }}));
  return {kind:ML_EXPERIMENT,label:'ML experiment',
   documents:()=>store.documents,
   open(results){clear();worksheets=null;store.open(results??undefined);},
   addTo:results=>store.addTo(results),
   remove:id=>attempt(()=>{store.remove(id);if(current?.id===id)clear();}),
   restore:id=>attempt(()=>store.putBack(id)),
   keep(ids){worksheets=ids;drop();},
   rename:(id,title)=>store.present(id,{title}),
   show,hide:clear,recolor(){if(current)draw();},
   format(){current?.look.open();}};
 };
}
