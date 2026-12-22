import {DataError} from './data-error.mjs';
import {encodeQuantilePredictors} from './quantile-model-design.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_QUANTILE_SCENARIO';
const fail=message=>{throw new DataError(code,message);};
const maxScenarios=1000;
const nonEmpty=value=>typeof value==='string'&&value.length>0&&value.length<=128;

function centralRange(predictions,coverage,crossings){
 const tail=(1-coverage)/2;
 const find=target=>predictions.find(({q})=>Math.abs(q-target)<=1e-12);
 const lower=find(tail),upper=find(1-tail);
 if(lower?.value==null||upper?.value==null)
  return {coverage,lower:null,upper:null,reason:'Both fitted endpoint quantiles are required.'};
 if(lower.value>upper.value||crossings.some(({from,to})=>from>=lower.q&&to<=upper.q))
  return {coverage,lower:null,upper:null,reason:'The fitted quantiles cross within this range.'};
 return {coverage,lower:lower.value,upper:upper.value,lowerQuantile:lower.q,upperQuantile:upper.q};
}

// Scores the existing fitted model without re-estimating its transformations or coefficients.
export function scoreQuantileScenarios(model,input){
 checkFields(input,['modelPin','mapping','rows','allowExtrapolation','coverage'],code);
 const {modelPin,mapping,rows,allowExtrapolation=false,coverage}=input;
 checkFields(modelPin,['datasetId','version'],code);
 if(modelPin.datasetId!==model.datasetPin.datasetId||modelPin.version!==model.datasetPin.version)
  fail('The requested worksheet revision does not match the fitted model.');
 if(typeof allowExtrapolation!=='boolean'||
    coverage!==undefined&&(!Number.isFinite(coverage)||coverage<=0||coverage>=1))
  fail('Choose a valid range coverage and extrapolation preference.');
 if(!Array.isArray(rows)||!rows.length||rows.length>maxScenarios)
  fail('Supply 1 to '+maxScenarios+' scenario rows.');
 const predictors=Object.keys(model.metadata);
 checkFields(mapping,predictors,code);
 const keys=predictors.map(id=>Object.hasOwn(mapping,id)?mapping[id]:undefined);
 if(keys.some(key=>!nonEmpty(key))||new Set(keys).size!==keys.length)
  fail('Map each fitted predictor to a distinct scenario column.');
 const seen=new Set();
 const scored=Array.from(rows,row=>{
  checkFields(row,['id','values'],code);
  checkFields(row.values,keys,code);
  const {id,values}=row;
  if(!nonEmpty(id)||seen.has(id))fail('Scenario row identifiers must be distinct nonempty strings.');
  seen.add(id);
  const read=column=>Object.hasOwn(values,mapping[column])?values[mapping[column]]:undefined;
  const missing=predictors.find(column=>read(column)==null||read(column)==='');
  if(missing)return {id,status:'unavailable',reason:'A fitted predictor is missing.',columnId:missing};
  const extra=[];
  for(const [columnId,{min,max}] of Object.entries(model.numericDomain)){
   const value=read(columnId);
   if(!Number.isFinite(value))return {id,status:'unavailable',reason:'A numeric predictor requires a finite number.',columnId};
   if(value<min||value>max)extra.push({columnId,value,min,max});
  }
  const encoded=encodeQuantilePredictors(model.terms,model.metadata,read);
  if(encoded.reason){
   const {reason,columnId}=encoded;
   return {id,status:'unavailable',reason,...(columnId?{columnId}:{})};
  }
  if(extra.length&&!allowExtrapolation)
   return {id,status:'unavailable',reason:'Numeric predictors exceed the fitted data range.',extrapolation:extra};
  const predictions=model.fit.models.map(({q,coefficients,reason})=>{
   if(reason)return {q,value:null,reason};
   const value=encoded.values.reduce((sum,feature,i)=>sum+feature*coefficients[i],0);
   return Number.isFinite(value)?{q,value}:{q,value:null,reason:'Prediction exceeds numerical precision.'};
  });
  const crossings=[];
  let previous;
  for(const point of predictions){
   if(point.value===null)continue;
   if(previous&&previous.value-point.value>16*Number.EPSILON*Math.max(Math.abs(previous.value),Math.abs(point.value)))
    crossings.push({from:previous.q,to:point.q});
   previous=point;
  }
  return {id,status:predictions.some(point=>point.value!==null)?'scored':'unavailable',predictions,crossings,
   extrapolation:extra,...(coverage===undefined?{}:{range:centralRange(predictions,coverage,crossings)})};
 });
 return {modelPin:{...modelPin},rangeKind:'conditional-quantile-range',rows:scored};
}
