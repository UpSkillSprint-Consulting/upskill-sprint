import {DataError} from './data-error.mjs';
import {encodeQuantilePredictors} from './quantile-predictor-encoding.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_QUANTILE_SCENARIO';
const fail=message=>{throw new DataError(code,message);};
export const QUANTILE_MAX_SCENARIOS=1000;
const maxScenarios=QUANTILE_MAX_SCENARIOS;
const nonEmpty=value=>typeof value==='string'&&value.length>0&&value.length<=128;
const isCrossing=(lower,upper)=>lower-upper>16*Number.EPSILON*Math.max(Math.abs(lower),Math.abs(upper));

function centralRange(predictions,coverage,crossings){
 const tail=(1-coverage)/2;
 const find=target=>predictions.find(({q})=>Math.abs(q-target)<=1e-12);
 const lower=find(tail),upper=find(1-tail);
 if(lower?.value==null||upper?.value==null)
  return {coverage,lower:null,upper:null,reason:'Both fitted endpoint quantiles are required.'};
 if(isCrossing(lower.value,upper.value)||crossings.some(({from,to})=>from>=lower.q&&to<=upper.q))
  return {coverage,lower:null,upper:null,reason:'The fitted quantiles cross within this range.'};
 const coincident=lower.value>upper.value?lower.value/2+upper.value/2:null;
 return {coverage,lower:coincident??lower.value,upper:coincident??upper.value,lowerQuantile:lower.q,upperQuantile:upper.q};
}

function normalizeRange(range){
 if(range===undefined)return;
 checkFields(range,['kind','coverage'],code);
 const {kind,coverage}=range;
 if(!['central','lower','upper'].includes(kind)||!Number.isFinite(coverage)||coverage<=0||coverage>=1)
  fail('Choose a central range or one-sided limit and a coverage between zero and one.');
 return {kind,coverage};
}

function predictionRange(predictions,range,crossings){
 const {kind,coverage}=range;
 if(kind==='central')return {kind,...centralRange(predictions,coverage,crossings)};
 const target=kind==='lower'?1-coverage:coverage;
 const point=predictions.find(({q})=>Math.abs(q-target)<=1e-12);
 return {kind,coverage,lower:kind==='lower'?point?.value??null:null,upper:kind==='upper'?point?.value??null:null,
  ...(point?.value==null?{reason:'The fitted endpoint quantile is required.'}:{[kind+'Quantile']:point.q})};
}

// Scores the existing fitted model without re-estimating its transformations or coefficients.
export function scoreQuantileScenarios(model,input){
 checkFields(input,['modelId','modelPin','mapping','rows','allowExtrapolation','coverage','range'],code);
 if(input.modelId!==model.modelId)
  fail('The scoring input does not match this fitted model. Export new scoring input from the selected model.');
 const {modelPin,mapping,rows,allowExtrapolation=false,coverage}=input;
 checkFields(modelPin,['datasetId','version'],code);
 if(modelPin.datasetId!==model.datasetPin.datasetId||modelPin.version!==model.datasetPin.version)
  fail('The requested worksheet revision does not match the fitted model.');
 if(typeof allowExtrapolation!=='boolean'||coverage!==undefined&&input.range!==undefined||
    coverage!==undefined&&(!Number.isFinite(coverage)||coverage<=0||coverage>=1))
  fail('Choose a valid range coverage and extrapolation preference.');
 const range=normalizeRange(input.range??(coverage===undefined?undefined:{kind:'central',coverage}));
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
   if(previous&&isCrossing(previous.value,point.value))
    crossings.push({from:previous.q,to:point.q});
   previous=point;
  }
  return {id,status:predictions.some(point=>point.value!==null)?'scored':'unavailable',predictions,crossings,
   extrapolation:extra,...(range?{range:predictionRange(predictions,range,crossings)}:{})};
 });
 return {modelPin:{...modelPin},rangeKind:'conditional-quantile-range',rows:scored};
}

const gridKeys={
 observed:['columnId','mode'],count:['columnId','mode','min','max','count'],
 step:['columnId','mode','min','max','step'],custom:['columnId','mode','values'],
};

export function normalizeQuantileScenarios(input,numeric,factors){
 checkFields(input,['grid','fixed','range','allowExtrapolation'],code);
 const {grid,fixed={},allowExtrapolation=false}=input;
 if(typeof allowExtrapolation!=='boolean')fail('Choose a valid extrapolation preference.');
 let sweep;
 if(grid!==undefined){
  if(!Object.hasOwn(gridKeys,grid?.mode))fail('Choose an observed, point count, step or custom grid.');
  checkFields(grid,gridKeys[grid.mode],code);
  const {columnId,mode,min,max,count,step,values}=grid;
  if(!numeric.includes(columnId))fail('Choose a fitted numeric predictor to vary.');
  if(['count','step'].includes(mode)&&(!Number.isFinite(min)||!Number.isFinite(max)||!(min<max)))
   fail('Enter finite grid bounds with minimum below maximum.');
  if(mode==='count'&&(!Number.isInteger(count)||count<2||count>maxScenarios))
   fail('Enter 2 to '+maxScenarios+' grid points.');
  if(mode==='step'&&(!Number.isFinite(step)||step<=0||min+step<=min||
     !Number.isFinite(max-min)||(max-min)/step>=maxScenarios))
   fail('Enter a positive grid step that generates at most '+maxScenarios+' points.');
  if(mode==='custom'&&(!Array.isArray(values)||values.length<1||values.length>maxScenarios||
     new Set(values).size!==values.length||Array.from(values).some(value=>!Number.isFinite(value))))
   fail('Enter up to '+maxScenarios+' distinct finite grid values.');
  sweep=mode==='custom'?{columnId,mode,values:[...values]}:{...grid};
 }
 const remaining=[...numeric,...factors].filter(id=>id!==sweep?.columnId);
 checkFields(fixed,remaining,code);
 const holds=Object.fromEntries(remaining.map(id=>{
  const setting=Object.hasOwn(fixed,id)?fixed[id]:{mode:numeric.includes(id)?'median':'reference'};
  checkFields(setting,['mode','value'],code);
  const {mode,value}=setting,isNumeric=numeric.includes(id);
  const validValue=isNumeric?Number.isFinite(value):typeof value==='boolean'||Number.isFinite(value)||nonEmpty(value);
  if(!(isNumeric?['mean','median','custom']:['reference','custom']).includes(mode)||
     (mode==='custom'?!validValue:Object.hasOwn(setting,'value')))
   fail('Choose a compatible setting for each held predictor.');
  return [id,mode==='custom'?{mode,value}:{mode}];
 }));
 const range=normalizeRange(input.range);
 return {...(sweep?{grid:sweep}:{}),fixed:holds,allowExtrapolation,...(range?{range}:{})};
}

export function scenarioProfiles(numeric,valuesByColumn){
 return Object.fromEntries(numeric.map(id=>{
  const values=[...valuesByColumn.get(id)].sort((a,b)=>a-b);
  const length=values.length,scale=Math.max(Math.abs(values[0]),Math.abs(values[length-1]))||1;
  const center=Math.floor(length/2);
  const mean=values.reduce((sum,value)=>sum+(value/scale)/length,0);
  return [id,{mean:Math.max(-1,Math.min(1,mean))*scale,
   median:length%2?values[center]:values[center-1]/2+values[center]/2,observed:[...new Set(values)]}];
 }));
}

function gridValues(grid,profile){
 if(!grid)return [null];
 const {mode,min,max,count,step,values}=grid;
 if(mode==='custom')return values;
 if(mode==='observed'){
  if(profile.observed.length>maxScenarios)fail('There are more than '+maxScenarios+' distinct observed values. Choose a bounded grid.');
  return profile.observed;
 }
 const size=mode==='count'?count:Math.floor((max-min)/step+8*Number.EPSILON*maxScenarios)+1;
 if(size>maxScenarios)fail('The grid step generates too many scenario rows.');
 const points=Array.from({length:size},(_,i)=>{
  if(mode==='step')return Math.min(max,min+i*step);
  const r=i/(count-1);
  return (1-r)*min+r*max;
 });
 if(new Set(points).size!==size)fail('The selected bounds and spacing cannot produce distinct grid values at working precision.');
 return points;
}

export function scoreQuantileGrid(model,settings){
 const numeric=Object.keys(model.numericDomain),factors=Object.keys(model.metadata).filter(id=>!Object.hasOwn(model.numericDomain,id));
 const {grid,fixed,allowExtrapolation,range}=normalizeQuantileScenarios(settings,numeric,factors);
 const held=Object.fromEntries(Object.entries(fixed).map(([id,entry])=>{
  if(entry.mode==='custom')return [id,entry.value];
  if(entry.mode==='reference')return [id,model.metadata[id].reference??model.metadata[id].levels[0]];
  return [id,model.profiles[id][entry.mode]];
 }));
 const rows=gridValues(grid,grid&&model.profiles[grid.columnId]).map((value,i)=>({
  id:String(i+1),values:grid?{...held,[grid.columnId]:value}:held,
 }));
 const predictors=Object.keys(model.metadata);
 const mapping=Object.fromEntries(predictors.map(id=>[id,id]));
 const scored=scoreQuantileScenarios(model,{modelPin:model.datasetPin,mapping,rows,allowExtrapolation,range});
 return {...scored,predictors,quantiles:model.fit.models.map(model=>model.q),
  rows:scored.rows.map((row,i)=>({...row,values:rows[i].values}))};
}
