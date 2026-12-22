import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {planQuantileValidation,scoreQuantileHoldout} from './quantile-holdout.mjs';
import {isScatterCategory,isScatterDate,isScatterMeasurement} from './scatter-design.mjs';
import {createObservationValidator} from './validation-values.mjs';

export function quantileValidationColumn(dataset,settings){
 if(!settings.columnId)return;
 const index=dataset.columns.findIndex(column=>column.id===settings.columnId);
 const column=dataset.columns[index],group=['group','group-kfold'].includes(settings.kind);
 if(!column||!(group?isScatterCategory(column):isScatterMeasurement(column)||isScatterDate(column)))
  throw new DataError('INVALID_QUANTILE_HOLDOUT','The selected group or order column is unavailable or has changed type.');
 return {index,column,group};
}

function validationRows(dataset,raw,settings){
 const selected=quantileValidationColumn(dataset,settings);
 const reader=datasetReader(dataset);
 const validator=selected&&createObservationValidator(selected.column,
  selected.column.validationPolicy??dataset.validationPolicy,reader.storedType(selected.index));
 return raw.rowIds.map((rowId,i)=>{
  const sourceIndex=raw.sourceIndices[i];
  const row={rowId,sourceRow:sourceIndex+1};
  if(selected){
   const stored=reader.value(sourceIndex,selected.index),cell=validator(stored);
   if(cell.state==='valid'){
    if(selected.group)row.group=selected.column.type==='boolean'?cell.interpreted:stored;
    else row.time=cell.interpreted;
   }
  }
  return row;
 });
}

function poolMetrics(metrics,q){
 const observations=metrics.reduce((sum,metric)=>sum+metric.observations,0);
 if(!observations)return {q,observations,successfulFolds:0,reason:'No fold produced a score for this quantile.'};
 const mean=key=>metrics.reduce((sum,metric)=>sum+(metric.observations/observations)*metric[key],0);
 const meanLoss=mean('meanLoss'),baselineLoss=mean('baselineLoss'),improvement=1-meanLoss/baselineLoss;
 return {q,observations,successfulFolds:metrics.length,meanLoss,baselineLoss,
  improvement:baselineLoss>0&&Number.isFinite(improvement)?improvement:null,
  strictCoverage:mean('strictCoverage'),inclusiveCoverage:mean('inclusiveCoverage'),
  ties:metrics.reduce((sum,metric)=>sum+metric.ties,0)};
}

export async function evaluateQuantileModel({dataset,raw,settings,quantiles,fitTraining,encode,run,signal,checkpoint,onProgress}){
 const rows=validationRows(dataset,raw,settings);
 const plan=planQuantileValidation(rows,settings);
 const work=plan.reduce((sum,split)=>sum+split.train.length,0)*quantiles.length;
 if(work>150_000)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Validation exceeds the fit budget. Reduce rows, quantiles, folds or repeats.');
 const positions=new Map(rows.map(({rowId},i)=>[rowId,i]));
 const response=raw.values.get(raw.responseId),folds=[];
 for(const split of plan){
  await checkpoint(true);
  const train=split.train.map(id=>positions.get(id)),test=split.test.map(id=>positions.get(id));
  const membership=Object.fromEntries(['train','test','gap'].map(key=>[key,split[key].map(id=>rows[positions.get(id)].sourceRow)]));
  const fold={repeat:split.repeat,fold:split.fold,membership,excluded:[],metrics:[]};
  try{
   const fitted=await fitTraining(train);
   const eligible=[];
   for(const position of test){
    const encoded=encode(fitted.terms,fitted.metadata,id=>raw.values.get(id)[position]);
    if(encoded.reason)fold.excluded.push({row:rows[position].sourceRow,reason:encoded.reason,columnId:encoded.columnId});
    else eligible.push({position,values:encoded.values});
   }
   if(!eligible.length)fold.reason='No test row could be encoded from this fold’s training data.';
   else{
    const fit=await run({design:fitted.design,response:fitted.response,quantiles},{signal});
    const observed=Float64Array.from(eligible,({position})=>response[position]);
    fold.predictionPositions=Uint16Array.from(eligible,({position})=>position);
    fold.predictions=[];
    fold.metrics=fit.models.map(model=>{
     if(model.reason){fold.predictions.push(null);return {q:model.q,reason:model.reason};}
     const predicted=Float64Array.from(eligible,({values})=>values.reduce((sum,value,i)=>sum+value*model.coefficients[i],0));
     fold.predictions.push(predicted);
     try{return scoreQuantileHoldout(model.q,fitted.response,observed,predicted);}
     catch(error){
      if(error.code!=='INVALID_QUANTILE_HOLDOUT')throw error;
      return {q:model.q,reason:error.message};
     }
    });
   }
  }catch(error){
   if(!['INVALID_QUANTILE_DESIGN','QUANTILE_RANK_DEFICIENT'].includes(error.code))throw error;
   fold.reason=error.message;
  }
  if(fold.reason)fold.metrics=quantiles.map(q=>({q,reason:fold.reason}));
  folds.push(fold);
  onProgress?.(folds.length,plan.length);
 }
 return {kind:settings.kind,folds,pooled:quantiles.map((q,i)=>poolMetrics(
  folds.map(fold=>fold.metrics[i]).filter(metric=>!metric.reason),q))};
}
