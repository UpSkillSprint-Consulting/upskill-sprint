import {compileAnalysisPlan,PROVIDER_VERSION} from './analysis-data-contract.mjs';
import {buildEligibility,executionCheckpoint,projectionReader,scopeRows} from './analysis-data-projection.mjs';
import {DataError} from './data-error.mjs';
import {MULTIVARIABLE_QUANTILE_ADAPTER as LIMITS} from './quantile-multivariable-adapter.mjs';
import {runMultivariableQuantiles} from './quantile-multivariable-client.mjs';
import {DEFAULT_REGRESSION_QUANTILES} from './quantile-regression.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeQuantileBootstrap} from './quantile-bootstrap.mjs';
import {normalizeQuantileValidation} from './quantile-holdout.mjs';
import {evaluateQuantileModel,quantileValidationColumn} from './quantile-model-validation.mjs';
import {encodeQuantilePredictors,QUANTILE_TRANSFORMS as continuous} from './quantile-predictor-encoding.mjs';
import {normalizeQuantileScenarios,scenarioProfiles,scoreQuantileGrid} from './quantile-scenarios.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';

const code='INVALID_QUANTILE_DESIGN';
const fail=message=>{throw new DataError(code,message);};
const roleKeys=['response','continuousPredictor','categoricalPredictor'];
const validLevel=value=>typeof value==='string'||typeof value==='boolean'||Number.isFinite(value);
export const MULTIVARIABLE_QUANTILE_METHOD='regression.quantile.multivariable';
export const QUANTILE_MODEL='quantile-model';
export const QUANTILE_MODEL_NAME='Quantile Regression';

const worksheetSelection=request=>{
 const {source,options}=request;
 return {schemaVersion:1,analysisSchemaVersion:1,analysisId:'regression',
  datasetPin:{datasetId:source.datasetId,version:source.version},
  roles:{response:[source.columnId],continuousPredictor:options.numeric,categoricalPredictor:options.factors}};
};

export function validateQuantileModelSource(registry,request){
 const {source,selection}=request;
 const dataset=registry.get(source.datasetId,source.version);
 if(dataset.schemaVersion!==source.datasetSchemaVersion||selection?.end>dataset.rowCount)
  fail('The model source revision, schema or row range is unavailable.');
 const plan=compileAnalysisPlan(registry,{providerSchemaVersion:PROVIDER_VERSION,selection:worksheetSelection(request)});
 if(plan.errors.length)fail(plan.errors[0].message);
 if(request.options.validation)quantileValidationColumn(dataset,request.options.validation);
}

export function normalizeQuantileModelOptions(input,responseId){
 checkFields(input,['numeric','factors','terms','quantiles','inference','validation','scenarios'],code);
 const {numeric=[],factors=[],terms={},quantiles=DEFAULT_REGRESSION_QUANTILES}=input;
 if(!Array.isArray(numeric)||!Array.isArray(factors)||numeric.length+factors.length<1||
    numeric.length+factors.length>LIMITS.maxTerms||Array.from([...numeric,...factors]).some(id=>
     typeof id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(id))||
    new Set([responseId,...numeric,...factors]).size!==1+numeric.length+factors.length)
  fail('Assign distinct worksheet columns to the response and predictor roles.');
 if(!Array.isArray(quantiles)||!quantiles.length||quantiles.length>24||new Set(quantiles).size!==quantiles.length||
    Array.from(quantiles).some(q=>!Number.isFinite(q)||q<LIMITS.minQuantile||q>LIMITS.maxQuantile))
  fail('Choose 1 to 24 distinct quantiles from .001 through .999.');
 const model=normalizeTerms(terms,numeric,factors);
 const validation=input.validation===undefined?undefined:normalizeQuantileValidation(input.validation);
 if(validation?.columnId===responseId)fail('Choose a validation column distinct from the response.');
 return {numeric:[...numeric],factors:[...factors],quantiles:[...quantiles].sort((a,b)=>a-b),
  terms:{intercept:model.intercept,continuous:model.numeric,categorical:{...model.references},interactions:model.pairs},
  ...(input.inference===undefined?{}:{inference:normalizeQuantileBootstrap(input.inference)}),
  ...(validation?{validation}:{}),
  ...(input.scenarios===undefined?{}:{scenarios:normalizeQuantileScenarios(input.scenarios,numeric,factors)})};
}

function normalizeTerms(input,numbers,factors){
 checkFields(input,['intercept','continuous','categorical','interactions'],code);
 const {intercept=true,continuous:specs={},categorical:references={},interactions=[]}=input;
 checkFields(specs,numbers,code);
 checkFields(references,factors,code);
 if(typeof intercept!=='boolean'||!Array.isArray(interactions)||interactions.length>LIMITS.maxTerms||
    Object.values(references).some(value=>!validLevel(value)))fail('Choose supported intercept, reference level and interaction settings.');
 const numeric=Object.fromEntries(numbers.map(id=>{
  const settings=Object.hasOwn(specs,id)?specs[id]:{};
  checkFields(settings,['transform','standardize','degree'],code);
  const {transform='identity',standardize=false,degree=1}=settings;
  if(!Object.hasOwn(continuous,transform)||typeof standardize!=='boolean'||![1,2,3].includes(degree))
   fail('Choose Identity, Log or Square root, and a polynomial degree from 1 to 3.');
  return [id,{transform,standardize,degree}];
 }));
 const keys=new Set(),predictors=new Set([...numbers,...factors]);
 const pairs=Array.from(interactions,pair=>{
  if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||Array.from(pair).some(id=>!predictors.has(id)))
   fail('Each interaction needs two distinct selected predictors.');
  const key=JSON.stringify([...pair].sort());
  if(keys.has(key))fail('Each interaction can be included only once.');
  keys.add(key);
  return [...pair];
 });
 return {intercept,numeric,references,pairs};
}

function numericColumns(values,definition,id){
 const {transform,standardize,degree}=definition;
 const transformed=Float64Array.from(values,continuous[transform]);
 if(transformed.some(value=>!Number.isFinite(value)))fail('A predictor is outside the selected transformation domain.');
 const magnitude=transformed.reduce((max,value)=>Math.max(max,Math.abs(value)),0)||1;
 const center=standardize?transformed.reduce((sum,value)=>sum+(value/magnitude)/values.length,0):0;
 const scale=standardize?Math.sqrt(transformed.reduce((sum,value)=>sum+(value/magnitude-center)**2/values.length,0)):1;
 if(scale===0)fail('A standardized predictor must vary across eligible rows.');
 const basis=standardize?Float64Array.from(transformed,value=>(value/magnitude-center)/scale):transformed;
 const columns=Array.from({length:degree},(_,i)=>({
  term:{kind:'continuous',columnId:id,degree:i+1},values:Float64Array.from(basis,value=>value**(i+1)),
 }));
 return {columns,metadata:{transform,standardize,...(standardize?{magnitude,center,scale}:{})}};
}

function factorColumns(values,id,reference,intercept){
 const levels=[...new Set(values)];
 if(levels.length<2||levels.length>LIMITS.maxTerms||levels.some(value=>!validLevel(value)))
  fail('Each categorical predictor needs two to sixteen eligible levels.');
 if(reference!==undefined&&!levels.includes(reference))fail('The selected reference level has no eligible observations.');
 // With an intercept, use treatment coding. Without one, use full indicators
 // for the first factor and treatment coding for subsequent factors.
 const baseline=intercept?(reference??levels[0]):null;
 if(reference!==undefined&&baseline===null)fail('The first categorical predictor uses all levels when the intercept is off.');
 const columns=levels.filter(level=>level!==baseline).map(level=>({
  term:{kind:'indicator',columnId:id,level},values:Float64Array.from(values,value=>Number(value===level)),
 }));
 return {columns,metadata:{levels,reference:baseline}};
}

// Reuses worksheet resolution and common-case eligibility. The returned
// matrix is internal worker data and carries exact source-row lineage.
async function readQuantileModelRows(registry,input,{signal,onProgress}={}){
 checkFields(input,['selection','rowSelection','terms'],code);
 const {selection,rowSelection,terms={}}=input;
 checkFields(selection,['schemaVersion','analysisSchemaVersion','analysisId','datasetPin','roles'],code);
 if(selection.analysisId!=='regression')fail('Select regression worksheet roles.');
 checkFields(selection.roles,roleKeys,code);
 const plan=compileAnalysisPlan(registry,{providerSchemaVersion:PROVIDER_VERSION,selection:{...selection,
  policies:{missingValues:'listwise-complete',invalidValues:'exclude-and-report',censoredValues:'exclude-and-report'}},rowSelection});
 if(plan.errors.length)fail(plan.errors[0].message);
 const {response:[responseId],continuousPredictor:numbers=[],categoricalPredictor:factors=[]}=plan.specification.roles;
 const config=normalizeTerms(terms,numbers,factors),checkpoint=executionCheckpoint(signal);
 await checkpoint();
 const candidates=await scopeRows(plan,checkpoint),get=projectionReader(plan);
 const [{rows,eligible,excluded,primaryReasons}]=await buildEligibility(plan,candidates,get,checkpoint,onProgress);
 if(eligible>LIMITS.maxRows)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Select at most 2,000 eligible worksheet rows.');
 if(!eligible)fail('The worksheet selection has no complete rows.');
 const values=new Map([responseId,...numbers,...factors].map(id=>[id,Array.from(rows,row=>get(row,id).value)]));
 return {datasetPin:plan.specification.datasetPin,sourceIndices:rows,rowIds:Array.from(rows,row=>plan.reader.rowId(row)),
  counts:{total:candidates.length,eligible,excluded,primaryReasons},values,numbers,factors,config,responseId};
}

async function fitQuantileDesign(raw,positions,checkpoint){
 const {numbers,factors,config,responseId}=raw;
 const eligible=positions.length,read=id=>Array.from(positions,position=>raw.values.get(id)[position]);
 if(!eligible)fail('The worksheet selection has no training rows.');
 const result=[],byColumn=new Map(),metadata=new Map();
 const add=column=>{
  if(result.length>=LIMITS.maxTerms)fail('The expanded design exceeds 16 terms.');
  if(column.values.some(value=>!Number.isFinite(value)))fail('A model term exceeds numeric precision.');
  result.push(column);
 };
 if(config.intercept)add({term:{kind:'intercept'},values:new Float64Array(eligible).fill(1)});
 for(const id of [...numbers,...factors]){
  await checkpoint();
  const values=read(id);
  const entry=Object.hasOwn(config.numeric,id)?numericColumns(values,config.numeric[id],id):
   factorColumns(values,id,Object.hasOwn(config.references,id)?config.references[id]:undefined,config.intercept||id!==factors[0]);
  metadata.set(id,entry.metadata);
  byColumn.set(id,entry.columns);
  for(const column of entry.columns)add(column);
 }
 for(const [first,second] of config.pairs)for(const left of byColumn.get(first))for(const right of byColumn.get(second)){
  add({term:{kind:'interaction',left:left.term,right:right.term},
   values:Float64Array.from(left.values,(value,i)=>value*right.values[i])});
 }
 if(eligible<=result.length)fail('The model needs more complete worksheet rows than expanded terms.');
 await checkpoint();
 return {
  terms:result.map(column=>column.term),
  metadata:Object.fromEntries(metadata),
  design:result.map(column=>column.values),response:Float64Array.from(read(responseId)),
 };
}

const allPositions=raw=>Array.from(raw.sourceIndices,(_,i)=>i);
const modelLineage=({datasetPin,sourceIndices,rowIds,counts})=>({datasetPin,sourceIndices,rowIds,counts});

export async function prepareQuantileModelDesign(registry,input,{signal,onProgress}={}){
 const raw=await readQuantileModelRows(registry,input,{signal,onProgress});
 return {...modelLineage(raw),...await fitQuantileDesign(raw,allPositions(raw),executionCheckpoint(signal))};
}

export async function computeQuantileModel(registry,request,{signal,onProgress,run=runMultivariableQuantiles}={}){
 const {source,selection,options}=request;
 const rowSelection=selection?{mode:'range',offset:selection.start,count:selection.end-selection.start}:undefined;
 const raw=await readQuantileModelRows(registry,{selection:worksheetSelection(request),
  rowSelection,terms:options.terms},{signal,onProgress:options.inference||options.validation?undefined:onProgress});
 const checkpoint=executionCheckpoint(signal);
 const dataset=registry.get(source.datasetId,source.version);
 const validation=options.validation?await evaluateQuantileModel({dataset,raw,settings:options.validation,quantiles:options.quantiles,
  fitTraining:positions=>fitQuantileDesign(raw,positions,checkpoint),encode:encodeQuantilePredictors,run,signal,checkpoint,
  onProgress:options.inference?undefined:onProgress}):null;
 const {design,response,terms,metadata}=await fitQuantileDesign(raw,allPositions(raw),checkpoint);
 const {counts,...lineage}=modelLineage(raw);
 const designInput={design,response,quantiles:options.quantiles};
 const output=await run(designInput,{signal,inference:options.inference,onProgress});
 const {fit,inference}=options.inference?output:{fit:output};
 if(fit.models.every(model=>model.reason))
  throw new DataError('QUANTILE_SOLVER_ERROR',fit.models[0].reason);
 const columns=Object.fromEntries(dataset.columns.filter(column=>[source.columnId,...options.numeric,...options.factors,options.validation?.columnId]
  .includes(column.id)).map(({id,name})=>[id,name]));
 const numericDomain=Object.fromEntries(raw.numbers.map(id=>{
  const values=raw.values.get(id);
  return [id,{min:Math.min(...values),max:Math.max(...values)}];
 }));
 const profiles=scenarioProfiles(raw.numbers,raw.values);
 const values=Object.fromEntries([...raw.numbers,...raw.factors].map(id=>[id,raw.values.get(id)]));
 const fitted=fit.models.map(model=>model.reason?null:Float64Array.from(response,(_,position)=>
  design.reduce((sum,feature,i)=>sum+feature[position]*model.coefficients[i],0)));
 const simple=terms.length===2&&terms[0].kind==='intercept'&&terms[1].kind==='continuous'&&terms[1].degree===1&&
  metadata[terms[1].columnId].transform==='identity';
 const ols=simple?(await fitScatterLines({x:values[terms[1].columnId],y:response},null,()=>checkpoint(),'confidence'))[0]:null;
 const result={...lineage,terms,metadata,numericDomain,profiles,columns,fit,
  diagnostics:{actual:response,values,fitted,ols},
  ...(inference?{inference}:{}),...(validation?{validation}:{})};
 if(options.scenarios)result.scenarios=scoreQuantileGrid(result,options.scenarios);
 return {schemaVersion:1,request,observations:counts,result};
}
