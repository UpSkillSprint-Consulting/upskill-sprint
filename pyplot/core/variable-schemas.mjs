import {TYPES} from './dataset.mjs';
import {PAIR_PRESENTATIONS} from './variable-pairing.mjs';

import {createAnalysisToolRegistry} from './analysis-tool-registry.mjs';

export const VARIABLE_SCHEMA_VERSION=1;
export const VERSION=VARIABLE_SCHEMA_VERSION;
export const MAX_ROLE_COLUMNS=32;
const NUMBER_TYPES=['number','integer'];
const TEMPORAL_TYPES=['date','time','datetime','duration'];
const CATEGORY_TYPES=['text','boolean','integer','number'];
const MEASUREMENT_LEVELS=['interval','ratio','numeric'];
const CATEGORY_LEVELS=['nominal','ordinal','identifier'];
const ALL_LEVELS=[...MEASUREMENT_LEVELS,...CATEGORY_LEVELS,'temporal','unknown'];
const PAIR_MODES=['one-to-one','one-to-many','many-to-one','all-combinations','corresponding','custom'];
const MISSING_POLICIES=['exclude-incomplete','listwise-complete','reject','prepared'];
const INVALID_POLICIES=['exclude-and-report','reject','prepared'];
const CENSORED_POLICIES=['exclude-and-report','reject'];
const ORDER_POLICIES=['source-order','derived-order','column-order'];

function deepFreeze(value){
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const property of Object.values(value))deepFreeze(property);
  Object.freeze(value);
 }
 return value;
}

function role(id,label,help,{acceptedTypes=TYPES,acceptedMeasurementLevels=ALL_LEVELS,max=1,constraint=null,checks=[],advanced=false}={}){
 return [id,deepFreeze({id,label,description:help,help,acceptedTypes,acceptedMeasurementLevels,min:0,max,
  required:false,ordered:max>1,allowDuplicates:false,constraint,checks:constraint?[constraint,...checks]:checks,advanced,
  compatiblePolicies:{missingValues:MISSING_POLICIES,invalidValues:INVALID_POLICIES,censoredValues:CENSORED_POLICIES},
  consumerContract:'Use the ordered column IDs from the confirmed dataset pin.'})];
}
const measurement={acceptedTypes:NUMBER_TYPES,acceptedMeasurementLevels:MEASUREMENT_LEVELS,max:MAX_ROLE_COLUMNS};
const categorical={acceptedTypes:CATEGORY_TYPES,acceptedMeasurementLevels:CATEGORY_LEVELS,checks:['category-cardinality']};
const keys={acceptedTypes:[...CATEGORY_TYPES,...TEMPORAL_TYPES],max:4,checks:['category-cardinality']};
const times={acceptedTypes:TEMPORAL_TYPES,acceptedMeasurementLevels:['temporal'],checks:['duplicate-time']};
const order={acceptedTypes:[...NUMBER_TYPES,...TEMPORAL_TYPES],acceptedMeasurementLevels:[...MEASUREMENT_LEVELS,'temporal','ordinal'],max:4};
const count={...measurement,max:1,constraint:'nonnegative-integer'};
const positive={...measurement,max:1,constraint:'positive'};
const roleDefinitions=new Map([
 role('x','X variables','Select numeric or temporal variables for the horizontal axis.',{...measurement,
  acceptedTypes:[...NUMBER_TYPES,...TEMPORAL_TYPES],acceptedMeasurementLevels:[...MEASUREMENT_LEVELS,'temporal']}),
 role('y','Y variables','Select numeric measurement variables for the vertical axis.',measurement),
 role('group','Group','Assign one or more group identifiers in the intended order.',{...keys,acceptedTypes:[...keys.acceptedTypes,'mixed']}),
 role('colour','Colour','Choose a variable for numeric, categorical, or ordered category colour.',{
  acceptedTypes:[...CATEGORY_TYPES,...TEMPORAL_TYPES],advanced:true}),
 role('size','Size','Select a nonnegative numeric measurement for size.',{...measurement,max:1,constraint:'nonnegative',advanced:true}),
 role('symbol','Symbol','Select a categorical variable for the marker symbol.',{...categorical,advanced:true}),
 role('facet','Facet','Choose ordered categorical variables for panel groups.',{...categorical,max:2,advanced:true}),
 role('facetRow','Facet row','Select a category variable for panel rows.',{...categorical,advanced:true}),
 role('facetColumn','Facet column','Select a category variable for panel columns.',{...categorical,advanced:true}),
 role('weight','Weight','Select a numeric weight and declare the weighting interpretation.',{
  ...measurement,max:1,constraint:'nonnegative',checks:['total-weight'],advanced:true}),
 role('frequency','Frequency','Assign the nonnegative integer number of observations represented by a row.',{
  ...count,checks:['total-frequency'],advanced:true}),
 role('time','Time','Select a canonical temporal field and review duplicate times.',times),
 role('subgroup','Subgroup','Assign an explicit identifier shared by observations in a subgroup.',{...keys,max:1}),
 role('label','Label','Assign an observation label. Text and identifiers are accepted.',{advanced:true}),
 role('tooltip','Tooltip','Choose the variables and order for future tooltip values.',{max:12,advanced:true}),
 role('measurement','Measurement','Select numeric variables whose values will be analyzed.',measurement),
 role('response','Response','Select the numeric outcome for the future analysis.',{...measurement,max:1}),
 role('continuousPredictor','Continuous predictor','Select numeric predictors for the future analysis.',measurement),
 role('categoricalPredictor','Categorical predictor','Select categorical predictors for the future analysis.',{...categorical,max:12}),
 role('factor','Factor','Choose categorical factors for a future analysis.',{...categorical,max:8}),
 role('covariate','Covariate','Select numerical covariates to carry into a future model.',{...measurement,max:12,advanced:true}),
 role('order','Observation order','Choose ordered numeric or temporal keys without modifying stored row order.',order),
 role('stage','Stage','Select a stage identifier for observations from different process periods.',{...keys,max:1}),
 role('block','Block','Select variables identifying experimental or observation blocks.',{...keys,advanced:true}),
 role('sampleSize','Sample size','Select the positive integer number of units examined in each sample.',{...count,constraint:'positive-integer'}),
 role('defectiveCount','Defective count','Select the number of defective units, at most the sample size.',count),
 role('defectCount','Defect count','Select the nonnegative integer number of individual defects.',count),
 role('exposure','Exposure','Select a positive numeric measure of exposure, such as area or time.',positive),
 role('opportunity','Opportunity count','Select the positive integer number of opportunities or inspected units.',{
  ...count,constraint:'positive-integer'}),
 role('eventSpacing','Event spacing','Select positive interval or opportunity spacing recorded before analysis.',{
  acceptedTypes:['number','integer','duration'],acceptedMeasurementLevels:[...MEASUREMENT_LEVELS,'temporal'],constraint:'positive'}),
 role('eventTime','Event time','Select a canonical date or timestamp for each event.',{
  ...times,acceptedTypes:['date','datetime','time']}),
 role('identifier','Identifier','Select identifying fields to carry into the future consumer contract.',{max:4,advanced:true})
]);
const publicRoles=Object.freeze([...roleDefinitions.values()]);
export function listRoles(){return publicRoles;}
export const getRole=id=>roleDefinitions.get(id)??null;

const alias=id=>roleDefinitions.get(id).label;
function withRole(id,min=0,max=getRole(id).max,settings={}){
 const base=getRole(id);
 return {...base,label:alias(id),min,max,required:min>0,companion:false,...settings};
}
const group=withRole('group',0,4,{companion:true});
const facet=withRole('facet',0,2,{companion:true});
const weight=withRole('weight',0,1,{companion:true});
const frequency=withRole('frequency',0,1,{companion:true});
const countOrder=withRole('order',0,3,{companion:true});
function cross(kind,...roles){return {kind,roles};}
function schema(id,label,description,roles,overrides={}){
 return [id,deepFreeze({id,version:VARIABLE_SCHEMA_VERSION,label,description,help:description,roles,
  pairingModes:['none'],missingPolicies:[...MISSING_POLICIES],invalidPolicies:[...INVALID_POLICIES],censoredPolicies:[...CENSORED_POLICIES],
  observationOrderPolicies:[...ORDER_POLICIES],orderPolicies:[...ORDER_POLICIES],conflicts:[],requireOneOf:[],crossRole:[],options:{},
  consumerContract:'Accept a confirmed version-1 selection and pass it to the future analysis data provider.',...overrides,
  requiredRoles:roles.filter(role=>role.required).map(role=>role.id),
  optionalRoles:roles.filter(role=>!role.required).map(role=>role.id)})];
}
const builtIns=[
 schema('scatter','Scatter','Assign axes, grouping, and graphical variables for a scatter selection.',[
  withRole('x',1),withRole('y',1),group,withRole('colour'),withRole('size',0,1,{companion:true}),
  withRole('symbol'),facet,withRole('facetRow',0,1,{companion:true}),withRole('facetColumn',0,1,{companion:true}),
  withRole('label'),withRole('tooltip')
 ],{pairingModes:PAIR_MODES,missingPolicies:[...MISSING_POLICIES,'pairwise-complete'],
  conflicts:[['x','y'],['facetRow','facetColumn']],crossRole:[cross('colour-mode','colour')],
  options:{colourModes:['categorical','continuous','ordered'],presentations:PAIR_PRESENTATIONS}}),
 schema('histogram','Histogram','Assign one or more numeric measurements. Frequency describes how many observations a row represents.',[
  withRole('measurement',1),group,frequency
 ],{missingPolicies:[...MISSING_POLICIES,'preserve']}),
 schema('box-plot','Box plot','Select one or more numeric measurements and optional categories for a box plot.',[
  withRole('measurement',1),withRole('factor',0,3,{label:'Category',companion:true}),group,facet,
  withRole('facetRow',0,1,{companion:true}),withRole('facetColumn',0,1,{companion:true})
 ],{conflicts:[['facetRow','facetColumn']]}),
 schema('correlation','Correlation','Choose at least two numeric variables and declare which observations can form each pair.',[
  withRole('measurement',2)
 ],{pairingModes:['symmetric'],missingPolicies:[...MISSING_POLICIES,'pairwise-complete'],
  options:{presentations:['separate','matrix'],triangles:['upper','lower','both'],allowDiagonal:true}}),
 schema('regression','Regression','Choose a numeric response and one or more numeric or categorical predictors.',[
  withRole('response',1),withRole('continuousPredictor',0,MAX_ROLE_COLUMNS),withRole('categoricalPredictor',0,12),
  weight,withRole('identifier'),withRole('covariate',0,12)
 ],{conflicts:[['response','continuousPredictor'],['response','categoricalPredictor'],['response','covariate'],
  ['continuousPredictor','categoricalPredictor'],['continuousPredictor','covariate'],['categoricalPredictor','covariate']],
  requireOneOf:[['continuousPredictor','categoricalPredictor']],crossRole:[cross('weight-mode','weight')],
  options:{weightModes:['frequency','analytical','reliability','probability']}}),
 schema('sequence','Sequence-sensitive measurement','Declare measurement and observation order for a sequence-sensitive consumer.',[
  withRole('measurement',1,1),withRole('order',0,4,{companion:true}),withRole('time',0,1,{label:'Observation time',companion:true}),
  withRole('stage',0,1,{companion:true})
 ],{crossRole:[cross('time-ties','time','order')],options:{timeTiePolicies:['allow','warn','reject','require-secondary']}}),
 schema('subgroup','Subgroup measurement','Choose a measurement and either a subgroup identifier or fixed-size subgroup intent.',[
  withRole('measurement',1,1),withRole('subgroup',0,1,{companion:true}),countOrder,withRole('stage',0,1,{companion:true})
 ],{crossRole:[cross('subgroup-mode','subgroup')],options:{
  subgroupModes:['identifier','fixed'],subgroupOrder:['source-order','column-order'],
  missingSubgroupPolicies:['exclude-and-report','reject']}}),
 schema('count-exposure','Count and exposure','Choose defect counts and measured exposure or a count of opportunities.',[
  withRole('defectCount',1),withRole('exposure',0,1,{companion:true}),withRole('opportunity',0,1,{companion:true}),
  group,countOrder
 ],{requireOneOf:[['exposure','opportunity']],conflicts:[['defectCount','exposure'],['defectCount','opportunity']]}),
 schema('binomial','Defective count and sample size','Assign defective units and sample sizes from the same rows.',[
  withRole('defectiveCount',1),withRole('sampleSize',1,1,{companion:true}),group,countOrder
 ],{conflicts:[['defectiveCount','sampleSize']],crossRole:[cross('defective-within-sample','defectiveCount','sampleSize')]}),
 schema('rare-event','Rare-event observations','Select precomputed spacing or an event timestamp. Selection does not derive intervals.',[
  withRole('eventSpacing',0,1,{companion:true}),withRole('eventTime',0,1,{companion:true}),
  withRole('opportunity',0,1,{companion:true}),countOrder,withRole('stage')
 ],{requireOneOf:[['eventSpacing','eventTime','opportunity']],crossRole:[cross('time-ties','eventTime','order')],
  options:{timeTiePolicies:['allow','warn','reject','require-secondary']}}),
 schema('factor-measurement','Factor and block measurement','Declare numeric measurements, categorical factors and optional blocks or covariates.',[
  withRole('measurement',1,1),withRole('factor',1,8,{companion:true}),withRole('block',0,4,{companion:true}),
  withRole('covariate',0,12),withRole('identifier')
 ],{conflicts:[['measurement','factor'],['measurement','covariate']]})
];
export function createVariableSchemaRegistry(extensions){
 return createAnalysisToolRegistry(builtIns,extensions);
}
const schemaRegistry=createVariableSchemaRegistry();
export const listSchemas=schemaRegistry.list;
export const getSchema=schemaRegistry.get;

export function measurementLevel(column){
 if(!column)return 'unknown';
 const roles=column.roles??[];
 if(roles.includes('identifier'))return 'identifier';
 if(roles.includes('ordinal')||column.measurementLevel==='ordinal')return 'ordinal';
 if(roles.includes('nominal')||column.measurementLevel==='nominal'||column.levels?.length)return 'nominal';
 if(TEMPORAL_TYPES.includes(column.type))return 'temporal';
 if(NUMBER_TYPES.includes(column.type)){
  return ['interval','ratio'].includes(column.measurementLevel)?column.measurementLevel:'numeric';
 }
 if(column.type==='text'||column.type==='boolean')return 'nominal';
 return 'unknown';
}

export function compatibility(role,column,schemaRule){
 const id=typeof role==='string'?role:role?.id,base=getRole(id),rule=schemaRule??(typeof role==='object'?role:null)??base;
 const level=measurementLevel(column),columnId=column?.id??null;
 const result=(status,code,message,suggestedAction=null,evaluation='metadata',checks=[])=>({
  compatible:status==='allowed'||status==='warning',status,severity:status==='incompatible'?'error':status==='warning'?'warning':'info',
  code,roleId:id??null,columnId,message,suggestedAction,measurementLevel:level,evaluation,checks});
 if(!base||!column)return result('incompatible','ROLE_COMPATIBILITY_NOT_EVALUATED','A valid role and column are required.',
  'Choose a role and a pinned variable.','not-evaluated');
 const types=rule.acceptedTypes??base.acceptedTypes,levels=rule.acceptedMeasurementLevels??base.acceptedMeasurementLevels;
 const checks=rule.checks??base.checks;
 let requiredLevels=levels,requiredTypes=types;
 if(id==='colour'){
  if(rule.colourMode==='continuous'){requiredLevels=MEASUREMENT_LEVELS;requiredTypes=NUMBER_TYPES;}
  if(rule.colourMode==='ordered')requiredLevels=['ordinal'];
  if(rule.colourMode==='categorical')requiredLevels=CATEGORY_LEVELS;
 }
 if(!requiredTypes.includes(column.type)||!requiredLevels.includes(level)){
  const label=rule.label??base.label;
  const numeric=requiredTypes.every(type=>NUMBER_TYPES.includes(type));
  const temporal=requiredTypes.every(type=>TEMPORAL_TYPES.includes(type));
  const category=requiredLevels.every(type=>CATEGORY_LEVELS.includes(type));
  const requirement=numeric?'a numeric measurement':temporal?'a compatible temporal variable':category?'a categorical variable':'a compatible variable';
  return result('incompatible',level==='identifier'&&numeric?'ROLE_IDENTIFIER_MEASUREMENT':numeric?'ROLE_REQUIRES_NUMERIC':
   temporal?'ROLE_REQUIRES_TEMPORAL':category?'ROLE_REQUIRES_CATEGORY':'ROLE_TYPE_INCOMPATIBLE',
   label+' requires '+requirement+'.','Choose '+requirement+' or revise the variable declaration in Data Explorer.');
 }
 if(column.levels?.length>20&&checks.includes('category-cardinality')){
  return result('warning','ROLE_MANY_LEVELS','This variable declares more than 20 levels. The future analysis may have many groups or panels.',
   'Review the category levels before confirming.','data-required',checks);
 }
 if(level==='ordinal'&&!column.levels?.length&&id==='colour'&&rule.colourMode==='ordered'){
  return result('warning','ROLE_ORDINAL_LEVELS_UNSPECIFIED','This ordinal variable has no declared level order.',
   'Declare the level order before an analytical consumer interprets these categories.','metadata',checks);
 }
 if(level==='unknown'){
  return result('warning','ROLE_MEASUREMENT_LEVEL_UNKNOWN','The variable has an unknown or mixed declaration.',
   'Review the declaration in Data Explorer.','not-evaluated',checks);
 }
 return result('allowed',checks.length?'ROLE_REQUIRES_DATA_VALIDATION':'ROLE_COMPATIBLE',
  checks.length?'The declaration is compatible. Selected observations require validation.':'The variable declaration is compatible.',
  null,checks.length?'data-required':'metadata',checks);
}
