// A finished result, frozen. Opening one never trains, scores or fills in anything. A number that could not be worked out
// is stored as null with the reason, never as zero.
import {contract,dictionary,hash,header,id,instant,integer,list,nullable,number,oneOf,record,refuse,sourceId,storedBytes,text} from './base.mjs';
import {readRuntime} from './capabilities.mjs';
import {readSource,TASKS} from './config.mjs';
import {LIMITS} from './limits.mjs';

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
/** Predictions line up with `rows`, which are positions in the projection. Classes use the codes of the target column. */
const readPredictions=record({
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
 finalTest:nullable(record({modelId:id,ledgerEntry:hash,scores:readScores})),
 modelId:nullable(id),warnings:readWarnings
});
function checked(value,at){
 if(storedBytes(value)>LIMITS.resultBytes)refuse('limit','This result is too large to store');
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
  if(item.rows.length!==item.actual.length||item.rows.length!==item.predicted.length||item.rows.length>item.total)refuse('invalid','The predictions do not line up with their rows');
  if(item.from==='final-test'&&(state!=='evaluated'||item.total!==result.rows.test))refuse('state','Held-back rows can appear only after the final test');
  if(item.from==='folds'&&item.total>result.rows.train)refuse('invalid','There are more fold predictions than training rows');
 }
 if(result.features.length>result.featuresTotal)refuse('invalid','The feature count is too small');
 return result;
}
export const readMLResult=contract('ml-result',{1:checked});
/** Whether a stored result still describes the current configuration. A stale result stays readable and unchanged. */
export const isStale=(result,currentConfigHash)=>result.config!==currentConfigHash;
/**
 * Adds the final test to a chosen result and returns a new revision. The first result is left as it was.
 * `opened` is the ledger entry that recorded the opening of the held-back rows, before any score existed.
 */
export function finishResult(result,{opened,scores,predictions,finishedAt}){
 if(result.state!=='selected')refuse('state','Only a chosen model can take the final test');
 if(opened?.event!=='opened'||opened.config!==result.config||opened.split!==result.split||opened.modelId!==result.modelId)refuse('state','The final test was not opened for this model');
 return readMLResult({...result,revision:result.revision+1,state:'evaluated',finishedAt,finalTest:{modelId:result.modelId,ledgerEntry:opened.hash,scores},
  predictions:[...result.predictions.filter(item=>item.from==='folds'),...(predictions?[{...predictions,from:'final-test'}]:[])]});
}
