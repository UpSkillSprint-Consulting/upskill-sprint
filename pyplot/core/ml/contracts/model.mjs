// A trained model that lives in the worker. This record only points to it. A saved record never brings a model back.
import {contract,flag,hash,header,id,integer,list,nullable,oneOf,record,refuse,sourceId} from './base.mjs';
import {readRuntime} from './capabilities.mjs';
import {readSource,TASKS} from './config.mjs';
import {LIMITS} from './limits.mjs';

export const readMLModel=contract('ml-model',{1:(value,at)=>{
 const model=record({
  ...header('ml-model',1),modelId:id,epoch:integer(1),task:oneOf(TASKS),
  /** selected: trained on the training rows. all-rows: trained again on everything, so it has no test score of its own. */
  purpose:oneOf(['selected','all-rows']),
  trainedOn:record({source:readSource,config:hash,projection:hash,split:nullable(hash),rows:integer(1,LIMITS.rows)}),
  /** The result that tested this exact model. */
  testedBy:nullable(id),
  /** For an all-rows model: the result that tested the method, using an earlier model. */
  methodTestedBy:nullable(id),
  runtime:readRuntime,columns:list(record({columnId:sourceId,as:oneOf(['numeric','category'])}),{min:1,max:LIMITS.predictors}),
  can:record({score:flag,explain:flag})
 })(value,at);
 if(model.purpose==='all-rows'?model.testedBy!==null||model.trainedOn.split!==null:model.methodTestedBy!==null||model.trainedOn.split===null)refuse('state','A model trained on every row cannot claim a test score');
 return model;
}});
/** A model can be used only in the worker and session that trained it. */
export const isLive=(model,epoch)=>model.epoch===epoch;
/** Checks that new data has exactly the columns the model was trained on, in the same order. */
export function matchScoringColumns(model,columns){
 const found=list(record({columnId:sourceId,as:oneOf(['numeric','category'])}),{min:1,max:LIMITS.predictors})(columns,'columns');
 if(found.length!==model.columns.length||found.some((item,index)=>item.columnId!==model.columns[index].columnId||item.as!==model.columns[index].as))refuse('mismatch','The data does not have the columns this model needs');
 return found;
}
