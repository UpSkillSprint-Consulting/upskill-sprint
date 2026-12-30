// A finished result, frozen. Opening one never trains, scores or fills in anything. A number that could not be worked out
// is stored as null with the reason, never as zero.
import {checkBytes,contract,dictionary,fingerprint,hash,header,id,instant,integer,list,nullable,number,oneOf,record,refuse,sourceId,storedBytes,text} from './base.mjs';
import {readRuntime} from './capabilities.mjs';
import {readSource,TASKS} from './config.mjs';
import {LIMITS} from './limits.mjs';
import {closeFinalTest,openEntry,REUSE} from './ledger.mjs';

/**
 * partial: stopped early, so nothing is chosen. selected: chosen by fold scores only. evaluated: the held-back rows were used once.
 */
export const RESULT_STATES=Object.freeze(['partial','selected','evaluated']);
export const readWarnings=list(record({code:id,message:text(500)}),{max:LIMITS.warnings});
const score=record({value:nullable(number()),reason:nullable(text(300))});
const readScore=(value,at)=>{
 const result=score(value,at);
 return (result.value===null)===(result.reason!==null)?result:refuse('invalid',`${at} needs either a value or a reason why there is none`);
};
const plainSetting=(value,at)=>['boolean','number','string'].includes(typeof value)&&(typeof value!=='number'||Number.isFinite(value))&&String(value).length<=100?value:refuse('invalid',`${at} is not a setting`);
const readTrial=record({
 id,settings:dictionary(dictionary(plainSetting,{max:LIMITS.settings}),{max:LIMITS.steps*3+2}),
 folds:list(readScore,{min:1,max:LIMITS.folds}),mean:readScore,seconds:number(0)
});
/** Predictions line up with `rows`, which are positions in the projection. Classes use the codes of the target column. `total` counts all of them, so a shortened list is visible. */
const readPredictions=(value,at)=>{
 const item=readPredictionSet(value,at);
 return item.rows.length===item.actual.length&&item.rows.length===item.predicted.length&&item.rows.length<=item.total?item:refuse('invalid',`${at}: the predictions do not line up with their rows`);
};
const readPredictionSet=record({
 from:oneOf(['folds','final-test']),total:integer(1,LIMITS.rows),rows:list(integer(0,LIMITS.rows-1),{min:1,max:LIMITS.rows,unique:true}),
 actual:list(number(),{min:1,max:LIMITS.rows}),predicted:list(number(),{min:1,max:LIMITS.rows})
});
const readScores=list(record({measure:id,score:readScore}),{min:1,max:20});
/** What the worker returns after a final test. */
export const readFinalTest=Object.freeze({modelId:id,ledgerEntry:hash,scores:readScores,predictions:readPredictions});
const readSnapshot=record({
 ...header('ml-result',1),resultId:id,revision:integer(1),runId:id,state:oneOf(RESULT_STATES),finishedAt:instant,
 source:readSource,task:oneOf(TASKS),config:hash,projection:hash,split:hash,runtime:readRuntime,
 rows:record({train:integer(1,LIMITS.rows),test:integer(1,LIMITS.rows),leftOut:integer(0,LIMITS.rows)}),
 measure:record({id,better:oneOf(['lower','higher'])}),
 trials:list(readTrial,{max:LIMITS.candidates}),trialsPlanned:integer(1,LIMITS.candidates),selected:nullable(id),
 /** Each column the model saw, and the worksheet columns it came from. */
 features:list(record({name:text(600),from:list(sourceId,{min:1,max:LIMITS.predictors,unique:true})}),{max:LIMITS.encodedFeatures}),featuresTotal:integer(0),
 predictions:list(readPredictions,{max:2}),
 /** `reuse` repeats what the ledger knew when the rows were opened. Only "unused" may be called an independent test. */
 finalTest:nullable(record({modelId:id,ledgerEntry:hash,reuse:oneOf(REUSE),scores:readScores})),
 modelId:nullable(id),warnings:readWarnings
});
function checked(value,at){
 checkBytes(value,LIMITS.resultBytes,'The result');
 const result=readSnapshot(value,at),{state,trials,selected,finalTest}=result;
 if(new Set(trials.map(trial=>trial.id)).size!==trials.length||trials.length>result.trialsPlanned)refuse('invalid','The combinations do not add up');
 if(new Set(trials.map(trial=>trial.folds.length)).size>1)refuse('invalid','Every combination must use the same folds');
 for(const {folds,mean} of trials){
  const usable=folds.every(item=>item.value!==null);
  if(usable!==(mean.value!==null))refuse('invalid','An average needs a score from every fold');
  const average=usable&&folds.reduce((sum,item)=>sum+item.value/folds.length,0);
  if(usable&&Math.abs(average-mean.value)>1e-9*Math.max(1,...folds.map(item=>Math.abs(item.value))))refuse('invalid','An average does not match its fold scores');
 }
 if(state==='partial'){
  if(selected!==null||result.modelId!==null)refuse('state','A run that stopped early has no chosen model');
 }else{
  const winner=trials.find(trial=>trial.id===selected);
  if(trials.length!==result.trialsPlanned||!winner||winner.mean.value===null||result.modelId===null)refuse('state','A chosen model needs every planned combination, and a score');
  const direction=result.measure.better==='lower'?1:-1;
  if(trials.some(trial=>trial.mean.value!==null&&direction*(trial.mean.value-winner.mean.value)<0))refuse('invalid','The chosen combination does not have the best average score');
 }
 if((state==='evaluated')!==(finalTest!==null))refuse('state','Only an evaluated result can have final test scores');
 if(finalTest&&finalTest.modelId!==result.modelId)refuse('state','The final test must use the chosen model');
 if(new Set(result.predictions.map(item=>item.from)).size!==result.predictions.length)refuse('invalid','A set of predictions is included twice');
 for(const item of result.predictions){
  if(item.from==='final-test'&&(state!=='evaluated'||item.total!==result.rows.test))refuse('state','Held-back rows can appear only after the final test');
  if(item.from==='folds'&&item.total>result.rows.train)refuse('invalid','There are more fold predictions than training rows');
 }
 if(result.features.length>result.featuresTotal)refuse('invalid','The feature count is too small');
 if(new Set(result.features.map(item=>item.name)).size!==result.features.length)refuse('invalid','A feature is listed twice');
 if(finalTest&&new Set(finalTest.scores.map(item=>item.measure)).size!==finalTest.scores.length)refuse('invalid','A final test score is listed twice');
 if(storedBytes(result)>LIMITS.resultBytes)refuse('limit','This result is too large to store');
 return result;
}
export const readMLResult=contract('ml-result',{1:checked});
/** Whether a stored result still describes the current configuration. A stale result stays readable and unchanged. */
export const isStale=(result,currentConfigHash)=>result.config!==currentConfigHash;
/**
 * Adds the final test to a chosen result. Returns {result, ledger}: a new revision, and the ledger with this test closed.
 * Save both together; ML06 owns that step. The test must be the open one in `ledger`, for exactly this model and data.
 * `context` is the run context of the chosen result. The scores are checked against its held-back rows again here.
 */
export function finishResult(result,{ledger,event,context,finishedAt}){
 const chosen=readMLResult(result);
 if(chosen.state!=='selected')refuse('state','Only a chosen model can take the final test');
 const opened=openEntry(ledger);
 if(!opened)refuse('state','No final test is open');
 if(opened.config!==chosen.config||opened.split!==chosen.split||opened.modelId!==chosen.modelId||opened.source.datasetId!==chosen.source.datasetId||opened.source.version!==chosen.source.version)refuse('state','The open final test belongs to another model');
 if(event?.type!=='tested'||event.modelId!==opened.modelId||event.ledgerEntry!==opened.hash)refuse('state','These scores are not from the open final test');
 if(!context||context.testRows!==opened.testRows)refuse('state','The open final test covers other rows');
 context.checkResult(chosen,{runId:chosen.runId,resultBytes:LIMITS.resultBytes,complete:true});
 context.checkFinalTest(event);
 if(Date.parse(finishedAt)<Date.parse(opened.at))refuse('invalid','A final test cannot finish before it was opened');
 const finished=readMLResult({...chosen,revision:chosen.revision+1,state:'evaluated',finishedAt,
  finalTest:{modelId:opened.modelId,ledgerEntry:opened.hash,reuse:opened.reuse,scores:event.scores},
  predictions:[...chosen.predictions.filter(item=>item.from==='folds'),event.predictions]});
 return Object.freeze({result:finished,ledger:closeFinalTest(ledger,{at:finishedAt,result:fingerprint(finished)})});
}
