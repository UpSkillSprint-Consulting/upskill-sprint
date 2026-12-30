// What one run was asked to do, kept on the page so that every answer can be compared with it.
// A matching hash shows that the worker had the right question. It does not show that the answer is right, so the contents are checked too.
import {canonical,refuse,storedBytes} from './base.mjs';
import {sameRuntime,settingProblem} from './capabilities.mjs';
import {configHash,stepsOf} from './config.mjs';
import {testRowsHash} from './ledger.mjs';
import {projectionFingerprint} from './projection.mjs';
import {splitFingerprint} from './split-plan.mjs';

const different=what=>refuse('mismatch',`The answer does not match the request: ${what}`);
/**
 * Build this from checked parts before the arrays are moved to the worker, because moving empties them.
 * The context keeps its own copies, so later changes to the caller's arrays cannot reach it.
 */
export function makeRunContext({config,projection,split,manifest}){
 const target=projection.columns.find(column=>column.columnId===config.roles.target),values=target.codes??target.values;
 if(values.length!==projection.rowCount)refuse('state','Build the run context before the data is moved');
 const actual=Array.from(values);
 const measure=manifest.measures.find(item=>item.id===config.measure),methods=new Map(manifest.methods.map(item=>[item.id,item]));
 const tuned=new Map(stepsOf(config).filter(step=>Object.keys(step.tune).length).map(step=>[step.id,{ranges:step.tune,settings:methods.get(step.method).settings}]));
 const context={
  hashes:Object.freeze({config:configHash(config),projection:projectionFingerprint(projection),split:splitFingerprint(split)}),
  source:config.source,task:config.task,runtime:manifest.runtime,measure:Object.freeze({id:measure.id,better:measure.better}),
  measures:Object.freeze(manifest.measures.filter(item=>item.task===config.task).map(item=>item.id)),
  folds:split.folds.length,candidates:config.search.candidates,predictors:Object.freeze(config.roles.predictors.map(item=>item.columnId)),
  rows:Object.freeze({train:split.holdout.train.length,test:split.holdout.test.length,leftOut:projection.rowCount-split.holdout.train.length-split.holdout.test.length}),
  testRows:testRowsHash(projection,split),encodedCells:methods.get(config.pipeline.model.method).limits.encodedCells
 };
 const parts={folds:new Set(split.folds.flatMap(fold=>[...fold.check])),'final-test':new Set(split.holdout.test)},classes=target.levels?.length??0;
 // Held in closures, not on the record, so nothing outside can change them.
 const checkPredictions=item=>{
  const part=parts[item.from];
  if(item.total!==part.size)different('the number of predictions');
  if(item.rows.some(row=>!part.has(row)))different(item.from==='folds'?'a fold prediction for a row that no fold checks':'a final test prediction for a row that was not held back');
  if(item.actual.some((value,index)=>value!==actual[item.rows[index]]))different('the actual values');
  if(classes&&item.predicted.some(value=>!Number.isInteger(value)||value<1||value>classes))different('a predicted class that does not exist');
 };
 const checkResult=(result,{runId,resultBytes,complete})=>{
  if(result.runId!==runId)different('the run');
  if(['config','projection','split'].some(key=>result[key]!==context.hashes[key]))different('the data or configuration');
  if(result.source.datasetId!==context.source.datasetId||result.source.version!==context.source.version)different('the worksheet version');
  if(result.task!==context.task)different('the kind of target');
  if(!sameRuntime(result.runtime,context.runtime))different('the runtime or a package version');
  if(result.measure.id!==context.measure.id||result.measure.better!==context.measure.better)different('the measure or its direction');
  if(['train','test','leftOut'].some(key=>result.rows[key]!==context.rows[key]))different('the row counts');
  if(result.trialsPlanned!==context.candidates)different('the number of combinations');
  if(result.trials.some(trial=>trial.folds.length!==context.folds))different('the number of folds');
  // A finished run has chosen a model. A stopped run has not. Neither has seen the held-back rows.
  if(result.state!==(complete?'selected':'partial'))different('the state of the run');
  if(new Set(result.trials.map(trial=>canonical(trial.settings))).size!==result.trials.length)different('a combination that was tried twice');
  for(const {settings} of result.trials){
   if(Object.keys(settings).length!==tuned.size)different('the tuned steps');
   for(const [step,values] of Object.entries(settings)){
    const wanted=tuned.get(step);
    if(!wanted||Object.keys(values).sort().join()!==Object.keys(wanted.ranges).sort().join())different('the tuned settings');
    for(const [key,value] of Object.entries(values))if(settingProblem(wanted.settings[key],value)||value<wanted.ranges[key][0]||value>wanted.ranges[key][1])different('a setting outside its range');
   }
  }
  if(result.features.some(item=>item.from.some(columnId=>!context.predictors.includes(columnId))))different('a feature from a column that is not a predictor');
  if(result.featuresTotal*context.rows.train>context.encodedCells)refuse('limit','The encoded table was larger than this model allows');
  result.predictions.forEach(checkPredictions);
  if(storedBytes(result)>resultBytes)refuse('limit',`The result is larger than the ${resultBytes} bytes requested`);
  return result;
 };
 const checkFinalTest=event=>{
  if(event.predictions.from!=='final-test')different('the kind of predictions');
  // Fold predictions may be shortened to save room. Held-back rows may not: leaving some out could hide bad ones.
  if(event.predictions.rows.length!==parts['final-test'].size)different('a held-back row without a prediction');
  checkPredictions(event.predictions);
  const names=event.scores.map(item=>item.measure);
  if(new Set(names).size!==names.length||!names.includes(context.measure.id)||names.some(name=>!context.measures.includes(name)))different('the final test measures');
  return event;
 };
 return Object.freeze({...context,checkResult,checkFinalTest});
}
