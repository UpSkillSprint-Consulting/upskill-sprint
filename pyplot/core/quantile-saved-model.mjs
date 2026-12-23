import {DataError} from './data-error.mjs';
import {parseDelimitedText} from './ingest/delimited-adapter.mjs';
import {MULTIVARIABLE_QUANTILE_ADAPTER as engine} from './quantile-multivariable-adapter.mjs';
import {MULTIVARIABLE_QUANTILE_METHOD,normalizeQuantileModelOptions} from './quantile-model-design.mjs';
import {QUANTILE_TRANSFORMS} from './quantile-predictor-encoding.mjs';
import {QUANTILE_MAX_SCENARIOS,scoreQuantileScenarios} from './quantile-scenarios.mjs';
import {quantileModelBinding} from './quantile-model-identity.mjs';
import {quantileContinuousTerms,quantileFactorTerms,quantileTermLayout} from './quantile-term-layout.mjs';
import {checkFields} from './validation-policy.mjs';

export const QUANTILE_MODEL_FILE_LIMIT=1024*1024;
export const QUANTILE_SCORING_FILE_LIMIT=2*1024*1024;
export const QUANTILE_SCORING_JSON_LIMIT=16*1024*1024;
const code='INVALID_SAVED_QUANTILE_MODEL';
const invalid=message=>{throw new DataError(code,message);};
const identifier=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const label=value=>typeof value==='string'&&value.length>0&&value.length<=32767;
const level=value=>label(value)||typeof value==='boolean'||Number.isFinite(value);

function matchesTerm(actual,expected){
 if(expected===null||typeof expected!=='object')return actual===expected;
 if(actual===null||typeof actual!=='object'||Array.isArray(actual))return false;
 const keys=Object.keys(expected);
 return Object.keys(actual).length===keys.length&&keys.every(key=>Object.hasOwn(actual,key)&&matchesTerm(actual[key],expected[key]));
}

export function readQuantileSavedModel(text){
 return parseFittedQuantileArtifact(text).model;
}

export function parseFittedQuantileArtifact(text){
 if(typeof text!=='string'||text.length>QUANTILE_MODEL_FILE_LIMIT)invalid('Choose a fitted model JSON file up to 1 MiB.');
 let file;
 try{file=JSON.parse(text);}catch{invalid('Choose a valid fitted model JSON file.');}
 checkFields(file,['schemaVersion','kind','source','recipe','engine','observations','model','inference','validation','presentation'],code);
 if(file.schemaVersion!==1||file.kind!=='quantile-fitted-model')invalid('This fitted model file version is unsupported.');
 const {source,recipe,model}=file;
 checkFields(file.engine,['adapter','solverVersion','packageVersion','solverRevision'],code);
 if(file.engine.adapter!==engine.id||file.engine.solverVersion!==engine.solverVersion||
  file.engine.packageVersion!==engine.packageVersion||file.engine.solverRevision!==engine.solverRevision)
  invalid('This model uses an unsupported solver version.');
 checkFields(source,['datasetId','version','datasetSchemaVersion','columnId'],code);
 if(!identifier(source.datasetId)||!identifier(source.columnId)||
  ![source.version,source.datasetSchemaVersion].every(value=>Number.isSafeInteger(value)&&value>0))
  invalid('The fitted model is missing its worksheet revision.');
 checkFields(recipe,['schemaVersion','method','methodVersion','selection','options'],code);
 if(recipe.schemaVersion!==1||recipe.method!==MULTIVARIABLE_QUANTILE_METHOD||recipe.methodVersion!==1)
  invalid('This fitted model uses an unsupported quantile regression method.');
 if(recipe.selection!==undefined){
  checkFields(recipe.selection,['start','end'],code);
  const {start,end}=recipe.selection;
  if(![start,end].every(Number.isSafeInteger)||start<0||end<=start)invalid('The fitted model has an invalid worksheet row range.');
 }
 const normalizedOptions=normalizeQuantileModelOptions(recipe.options,source.columnId);
 const {numeric,factors,quantiles,terms:options,validation}=normalizedOptions;
 const byColumn=new Map();
 const predictors=[...numeric,...factors];
 checkFields(model,['columns','terms','metadata','numericDomain','quantiles'],code);
 checkFields(model.columns,[source.columnId,...predictors,...(validation?.columnId?[validation.columnId]:[])],code);
 checkFields(model.metadata,predictors,code);
 checkFields(model.numericDomain,numeric,code);
 if(![source.columnId,...predictors].every(id=>Object.hasOwn(model.columns,id)&&label(model.columns[id])))
  invalid('The model file is missing fitted column labels.');
 for(const id of numeric){
  const coding=model.metadata[id],domain=model.numericDomain[id];
  checkFields(coding,coding?.standardize?['transform','standardize','magnitude','center','scale']:['transform','standardize'],code);
  checkFields(domain,['min','max'],code);
  if(!Object.hasOwn(QUANTILE_TRANSFORMS,coding.transform)||coding.transform!==options.continuous[id].transform||
   coding.standardize!==options.continuous[id].standardize||
   (coding.standardize&&(!Number.isFinite(coding.magnitude)||coding.magnitude<=0||!Number.isFinite(coding.center)||
    !Number.isFinite(coding.scale)||coding.scale<=0))||
   !Number.isFinite(domain.min)||!Number.isFinite(domain.max)||domain.min>domain.max)
   invalid('The model file has invalid numeric predictor coding.');
  byColumn.set(id,quantileContinuousTerms(id,options.continuous[id].degree).map(term=>({term})));
 }
 for(const id of factors){
  const coding=model.metadata[id];
  checkFields(coding,['levels','reference'],code);
  if(!Array.isArray(coding.levels)||coding.levels.length<2||coding.levels.length>engine.maxTerms||
   !coding.levels.every(level)||new Set(coding.levels).size!==coding.levels.length||
   (coding.reference!==null&&!coding.levels.includes(coding.reference)))
   invalid('The model file has invalid categorical predictor coding.');
  const treatmentCoding=options.intercept||id!==factors[0];
  const explicit=Object.hasOwn(options.categorical,id);
  const reference=treatmentCoding?(explicit?options.categorical[id]:coding.levels[0]):null;
  if((!treatmentCoding&&explicit)||coding.reference!==reference)
   invalid('The model categorical reference does not match its fitted recipe.');
  byColumn.set(id,quantileFactorTerms(id,coding.levels,reference).map(term=>({term})));
 }
 const {terms}=model;
 if(!Array.isArray(terms)||!terms.length||terms.length>engine.maxTerms||
  !Array.isArray(model.quantiles)||model.quantiles.length!==quantiles.length)
  invalid('The model file has invalid term or quantile counts.');
 let termIndex=0;
 for(const {term} of quantileTermLayout(byColumn,options.intercept,options.interactions)){
  if(termIndex>=terms.length||!matchesTerm(terms[termIndex],term))
   invalid('The fitted term order does not match its recipe.');
  termIndex++;
 }
 if(termIndex!==terms.length)invalid('The fitted term order does not match its recipe.');
 const models=model.quantiles.map((entry,i)=>{
  checkFields(entry,['q','coefficients','meanLoss','solverStatus','reason'],code);
  if(entry.q!==quantiles[i])invalid('The model file quantiles do not match its recipe.');
  if(entry.reason!==undefined){
   if(!label(entry.reason)||entry.coefficients!==undefined)invalid('Invalid unavailable quantile.');
   return {q:entry.q,reason:entry.reason};
  }
  if(!Array.isArray(entry.coefficients)||entry.coefficients.length!==terms.length||!entry.coefficients.every(Number.isFinite))
   invalid('The model file has invalid fitted coefficients.');
  return {q:entry.q,coefficients:entry.coefficients};
 });
 if(models.every(entry=>entry.reason))invalid('The model file contains no fitted quantile.');
 const binding=quantileModelBinding(file,normalizedOptions);
 return {binding,options:normalizedOptions,model:{modelId:binding.modelId,datasetPin:{datasetId:source.datasetId,version:source.version},
  columns:model.columns,terms,metadata:Object.fromEntries(predictors.map(id=>[id,model.metadata[id]])),
  numericDomain:Object.fromEntries(numeric.map(id=>[id,model.numericDomain[id]])),fit:{models}}};
}

export function readQuantileScoringCsv(text){
 if(typeof text!=='string'||text.length>QUANTILE_SCORING_FILE_LIMIT)
  throw new DataError('INVALID_QUANTILE_SCENARIO','Choose a scoring CSV up to 2 MiB.');
 const {headers,data}=parseDelimitedText(text,{delimiter:',',hasHeaders:true,limits:{rows:QUANTILE_MAX_SCENARIOS}});
 const names=headers.map(value=>value?.trim()??'');
 if(!data.length||names.some(name=>!name||name.length>128)||new Set(names).size!==names.length)
  throw new DataError('INVALID_QUANTILE_SCENARIO','Use unique, nonempty CSV column names and at least one data row.');
 return {headers:names,rows:data};
}

export function readQuantileScoringInputJson(text){
 const code='INVALID_QUANTILE_SCENARIO';
 const invalid=message=>{throw new DataError(code,message);};
 if(typeof text!=='string'||text.length>QUANTILE_SCORING_JSON_LIMIT)
  invalid('Choose a scoring-input JSON file up to 16 MiB.');
 let input;
 try{input=JSON.parse(text.replace(/^\uFEFF/,''));}
 catch{invalid('Choose a valid scoring-input JSON file exported by PyPlot.');}
 checkFields(input,['modelId','modelPin','mapping','rows','allowExtrapolation','range'],code);
 if(typeof input.modelId!=='string'||!/^sha256:[0-9a-f]{64}$/.test(input.modelId))
  invalid('This scoring input has no valid fitted-model identity. Export new scoring input from the selected model.');
 if(!Array.isArray(input.rows)||input.rows.length<1||input.rows.length>QUANTILE_MAX_SCENARIOS)
  invalid('Supply 1 to '+QUANTILE_MAX_SCENARIOS+' scenario rows.');
 for(const row of input.rows){
  checkFields(row,['id','values'],code);
  const {values}=row;
  if(!values||typeof values!=='object'||Array.isArray(values)||!Object.values(values).every(value=>
   value===null||typeof value==='string'||typeof value==='boolean'||Number.isFinite(value)))
   invalid('Scoring-input JSON rows must contain typed numbers, text, booleans, or null.');
 }
 return input;
}

function typedCell(value,coding){
 if(value==null||value==='')return null;
 if(coding.levels?.includes(value))return value;
 const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())?Number(value):NaN;
 if(!coding.levels)return Number.isFinite(numeric)?numeric:value;
 return coding.levels.find(candidate=>typeof candidate==='number'?candidate===numeric:
  typeof candidate==='boolean'&&String(candidate)===value.toLowerCase())??value;
}

export function quantileSavedScoringInput(model,csv,mapping,settings){
 const predictors=Object.keys(model.metadata);
 const indices=predictors.map(id=>csv.headers.indexOf(mapping[id]));
 if(indices.some(index=>index<0)||new Set(indices).size!==indices.length)
  throw new DataError('INVALID_QUANTILE_SCENARIO','Map every predictor to a distinct scoring CSV column.');
 return {...settings,modelId:model.modelId,modelPin:model.datasetPin,mapping,rows:csv.rows.map((row,i)=>({
  id:String(i+1),values:Object.fromEntries(predictors.map((id,j)=>[mapping[id],typedCell(row[indices[j]],model.metadata[id])])),
 }))};
}

export function scoreQuantileSavedInput(model,input){
 const scored=scoreQuantileScenarios(model,input);
 return {request:{options:{scenarios:{range:input.range}}},result:{columns:model.columns,scenarios:{
  ...scored,predictors:Object.keys(model.metadata),quantiles:model.fit.models.map(({q})=>q),
  rows:scored.rows.map((row,i)=>({...row,values:Object.fromEntries(Object.entries(input.mapping)
   .map(([id,name])=>[id,input.rows[i].values[name]]))})),
 }}};
}
