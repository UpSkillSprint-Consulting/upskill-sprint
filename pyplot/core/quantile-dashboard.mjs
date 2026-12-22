import {DataError} from './data-error.mjs';
import {quantileTermLabel} from './quantile-model-report.mjs';
import {normalizeQuantileDashboard} from './quantile-dashboard-options.mjs';
import {projectDiagnosticPanels} from './quantile-dashboard-diagnostics.mjs';

const code='INVALID_QUANTILE_DASHBOARD';
const unavailable=(id,title,reason)=>({id,title,reason,points:[]});
const finite=value=>Number.isFinite(value)?value:null;

function termPoint(model,inference,index){
 const estimate=finite(model.coefficients?.[index]);
 const available=inference?.intervals?.[index];
 const interval=available&&estimate!==null?{lower:available.lower,upper:available.upper}:null;
 return {estimate,interval,reason:model.reason??null,intervalReason:interval?null:inference?.reason??null};
}

// The dashboard projects one Results payload. It never estimates, scores or loads data.
export function buildQuantileDashboard(data,selection={}){
 const {forestQuantile:requestedQuantile,...preferences}=selection;
 const settings=normalizeQuantileDashboard(preferences);
 const {result:{fit,terms,columns,inference,validation,scenarios,datasetPin}}=data;
 const interceptIndex=terms.findIndex(term=>term.kind==='intercept');
 const predictorIndex=terms.findIndex(term=>term.kind!=='intercept');
 const {termIndex=predictorIndex<0?interceptIndex:predictorIndex,scenarioId}=settings;
 const forestQuantile=requestedQuantile??settings.quantile??fit.models.find(({q})=>q===.5)?.q??fit.models[0]?.q;
 if(!Number.isInteger(termIndex)||termIndex<0||termIndex>=terms.length)
  throw new DataError(code,'Choose a term from the fitted model.');
 const forestModel=fit.models.find(model=>model.q===forestQuantile);
 if(!forestModel)throw new DataError(code,'Choose a quantile from the fitted model.');
 if(scenarioId!==undefined&&(!scenarios||!scenarios.rows.some(row=>row.id===scenarioId)))
  throw new DataError(code,'Choose a current scenario.');
 const inferenceByQuantile=new Map(inference?.models.map(model=>[model.q,model])??[]);
 const uncertainty=inference?{method:inference.method,confidence:inference.confidence,scope:inference.scope}:null;
 const names=terms.map(term=>quantileTermLabel(term,columns));
 function profile(id,title,index){
  if(index<0)return unavailable(id,title,'The fitted model has no intercept.');
  return {id,title,termIndex:index,term:names[index],uncertainty,
   points:fit.models.map(model=>({q:model.q,...termPoint(model,inferenceByQuantile.get(model.q),index)}))};
 }
 const forest={id:'coefficient-forest',title:'Coefficient estimates at a quantile',q:forestQuantile,uncertainty,
  points:names.map((term,index)=>({term,termIndex:index,...termPoint(forestModel,inferenceByQuantile.get(forestQuantile),index)}))};
 const scenario=scenarioId===undefined?
  scenarios?.rows.find(row=>row.status==='scored')??scenarios?.rows[0]:scenarios.rows.find(row=>row.id===scenarioId);
 const scenarioProfile=scenario?.predictions?{
  id:'scenario-profile',title:'Scenario conditional quantiles',scenarioId:scenario.id,
  crossing:scenario.crossings.map(pair=>({...pair})),range:scenario.range?{...scenario.range}:null,
  points:scenario.predictions.map(point=>({q:point.q,prediction:finite(point.value),reason:point.reason??null})),
 }:unavailable('scenario-profile','Scenario conditional quantiles',scenario?.reason??'Apply a prediction scenario first.');
 const validationPoints=validation?.pooled??[];
 function validationPanel(id,title,fields){
  if(!validation)return unavailable(id,title,'Apply model validation first.');
  return {id,title,method:validation.kind,points:validationPoints.map(metric=>({
   q:metric.q,observations:metric.observations,successfulFolds:metric.successfulFolds,
   ...Object.fromEntries(fields.map(key=>[key,finite(metric[key])])),reason:metric.reason??null,
  }))};
 }
 return {schemaVersion:1,datasetPin:{...datasetPin},panels:[
  profile('coefficient-profile','Coefficient profile',termIndex),
  profile('intercept-profile','Intercept profile',interceptIndex),
  forest,scenarioProfile,
  validationPanel('calibration','Test coverage by quantile',['strictCoverage','inclusiveCoverage']),
  validationPanel('pinball-loss','Test pinball loss by quantile',['meanLoss','baselineLoss']),
  ...projectDiagnosticPanels({...data.result,scenarioSettings:data.request?.options?.scenarios},settings,forestQuantile),
 ]};
}
