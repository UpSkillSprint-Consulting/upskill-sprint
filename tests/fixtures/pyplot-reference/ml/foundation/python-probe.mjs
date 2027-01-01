// The ML04 test model with its Python version. It shows how a slice adds Python files, and is not part of the product.
import {call,use} from '../../../../../pyplot/core/ml/integration/python-code.mjs';
import {makeRunContext} from '../../../../../pyplot/core/ml/contracts/run-context.mjs';
import {readMLCapabilities} from '../../../../../pyplot/core/ml/contracts/capabilities.mjs';
import {readMLResult} from '../../../../../pyplot/core/ml/contracts/result.mjs';
import {RUNTIME} from '../../../../../pyplot/core/ml/runtime/asset-list.mjs';
import {createExperimentStore} from '../../../../../pyplot/core/ml/persistence/experiment-store.mjs';
import {makeSavedExperiment} from '../../../../../pyplot/core/ml/persistence/saved-experiment.mjs';
import {probeManifest} from '../runtime/ridge-manifest.mjs';
import {GRAPH} from './results.mjs';
import {NO_RANDOM,withModes} from './probe-feature.mjs';

const ran='scripts/pyplot-ml-foundation-python.mjs',proof={evidence:ran,reason:null};
/** Proved in the browser by ML04, and as both Python files by the check named here. */
export const LOCAL_MODES={browser:{evidence:'tests/fixtures/pyplot-reference/ml/runtime/evidence.json',reason:null},script:proof,notebook:proof};
const spaced=([low,high],count)=>Array.from({length:count},(_,index)=>index===0?low:index===count-1?high:low*(high/low)**(index/(count-1)));
const agreement=(source,name)=>`actual, predicted = run[${source}]["actual"], run[${source}]["predicted"]
ends = [min(actual + predicted), max(actual + predicted)]
return chart(axis("Actual"), axis("Predicted"), [series("${name}", "points", "data", actual, predicted), series("Perfect agreement", "line", "reference", ends, ends)])`;
export const PYTHON={
 steps:{
  'fill-number':({setting})=>call('sklearn.impute','SimpleImputer',{strategy:setting('strategy')}),
  standardize:()=>call('sklearn.preprocessing','StandardScaler'),
  'fill-category':({setting})=>call('sklearn.impute','SimpleImputer',{strategy:'constant',fill_value:setting('label')}),
  'one-hot':({fixed})=>{const rare=fixed('minRows')>1;return call('sklearn.preprocessing','OneHotEncoder',{handle_unknown:rare?'infrequent_if_exist':'ignore',min_frequency:rare?fixed('minRows'):null,sparse_output:!fixed('dense')});},
  ridge:({setting})=>call('sklearn.linear_model','Ridge',{alpha:setting('alpha'),tol:1e-12})
 },
 measures:{rmse:use('sklearn.metrics','root_mean_squared_error'),mae:use('sklearn.metrics','mean_absolute_error'),r2:use('sklearn.metrics','r2_score')},
 /** The engine of ML04 tries evenly spaced values. It has no random search, so none is offered here; ML15 owns that. */
 candidates:{ridge:{grid:({pipeline:{model},search})=>spaced(model.tune.alpha,search.candidates).map(alpha=>({[model.id]:{alpha}}))}},
 charts:{
  'probe-agreement':agreement('"fold_predictions"','Training rows, predicted by folds that did not see them'),
  'probe-final-agreement':`run = {"final": run["final_test"]["predictions"]}\n`+agreement('"final"','Held-back rows'),
  'probe-residuals':`actual, predicted = run["fold_predictions"]["actual"], run["fold_predictions"]["predicted"]
return chart(axis("Predicted"), axis("Actual minus predicted"), [
    series("Training rows", "points", "data", predicted, [one - other for one, other in zip(actual, predicted)]),
    series("Zero", "line", "reference", [min(predicted), max(predicted)], [0, 0])])`,
  'probe-fold-scores':`folds = next(item for item in run["trials"] if item["id"] == run["selected"])["folds"]
return chart(axis("Fold", "category"), axis(run["measure"]["id"]), [series("Chosen model", "bars", "data", [f"Fold {place}" for place in range(1, len(folds) + 1)], [item["value"] for item in folds])])`,
  'probe-alpha':`trials = sorted(run["trials"], key=lambda item: item["settings"]["model"]["alpha"])
return chart(axis("Penalty"), axis("Average " + run["measure"]["id"]), [series("Combinations", "points", "data", [item["settings"]["model"]["alpha"] for item in trials], [item["mean"]["value"] for item in trials])])`}};
export const PROBE_LOCAL={...withModes(LOCAL_MODES,copy=>{copy.searches.find(item=>item.search==='random').modes=structuredClone(NO_RANDOM);}),python:PYTHON};

const manifest=readMLCapabilities(probeManifest(RUNTIME)),good=value=>({value,reason:null});
/** A finished run with the numbers from planned-split.json, which ordinary Python made. `state` is partial, selected or evaluated. */
export async function referenceRun({config,projection,split,report},planned,state='evaluated'){
 const context=makeRunContext({config,projection,split,manifest}),target=projection.columns.find(column=>column.columnId===config.roles.target).values,partial=state==='partial',list=partial?planned.trials.slice(0,2):planned.trials;
 const trials=list.map(({alpha,folds,mean},index)=>({id:'trial-'+(index+1),settings:{model:{alpha}},folds:folds.map(good),mean:good(mean),seconds:.1})),rows=[...split.holdout.train];
 const result=readMLResult({kind:'ml-result',schemaVersion:1,resultId:'reference',revision:1,runId:'reference',state:partial?'partial':'selected',finishedAt:'2026-12-31T10:00:00.000Z',source:config.source,task:config.task,...context.hashes,runtime:context.runtime,rows:context.rows,
  measure:context.measure,trials,trialsPlanned:planned.trials.length,selected:partial?null:trials.find(item=>item.settings.model.alpha===planned.best).id,features:[],featuresTotal:0,predictions:partial?[]:[{from:'folds',total:rows.length,rows,actual:rows.map(row=>target[row]),predicted:planned.foldPredictions}],finalTest:null,modelId:partial?null:'model-1',warnings:[]});
 const store=createExperimentStore({save:async()=>{},session:{holdsML:()=>true,finalTestML:({ledger})=>({done:Promise.resolve({status:'tested',event:{type:'tested',modelId:'model-1',ledgerEntry:ledger.entries.at(-1).hash,scores:context.measures.map(measure=>({measure,score:good(planned.finalTest[measure])})),
  predictions:{from:'final-test',total:split.holdout.test.length,rows:[...split.holdout.test],actual:Array.from(split.holdout.test,row=>target[row]),predicted:planned.finalTest.predicted}}})})}});
 store.add({id:'ml-1',title:'Reference',graph:GRAPH,experiment:makeSavedExperiment({config,projection,split,rowReasons:report.rowReasons,result})});
 if(state==='evaluated'){const outcome=await store.finalTest('ml-1',{context,confirmed:'unused',runId:'final',limits:{seconds:60,resultBytes:2e6}});if(outcome.status!=='evaluated')throw Error(outcome.message);}
 return store.documents[0].experiment;
}
/** Plain CSV, as another program would write it. */
export const csvOf=(lines,delimiter=',')=>lines.map(line=>line.map(value=>{const text=value===null?'':String(value);return /[",;\r\n]/.test(text)?`"${text.replaceAll('"','""')}"`:text;}).join(delimiter)).join('\n')+'\n';
