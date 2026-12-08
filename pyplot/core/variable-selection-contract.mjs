import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {PAIR_PRESENTATIONS} from './variable-pairing.mjs';
export const SELECTION_VERSION=1;
export const MAX_SELECTIONS=96;
export const MAX_SERIALIZED=65536;
export const fail=(code,message)=>{throw new DataError(code,message);};
export const fields=(object,allowed)=>checkFields(object,allowed,'INVALID_SELECTION_REQUEST');
export const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export const identifier=value=>{
 if(typeof value!=='string'||!value.trim()||value.length>4096)fail('INVALID_SELECTION_REQUEST','Use a stable identifier');
 return value;
};
export function datasetPin(input){
 fields(input,['datasetId','version']);
 if(!integer(input.version,1,Number.MAX_SAFE_INTEGER))fail('INVALID_VERSION','Choose an exact dataset version');
 return {datasetId:identifier(input.datasetId),version:input.version};
}
const oneOf=(value,values,description)=>{
 if(!values.includes(value))fail('INVALID_SELECTION_POLICY','Unsupported '+description);
 return value;
};
const list=(value,cap)=>{
 if(!Array.isArray(value)||value.length>cap||Object.keys(value).length!==value.length)fail('SELECTION_LIMIT','Invalid or oversized selection list');
 return Array.from(value,identifier);
};
const optionKeys=['weightType','colourMode','subgroupMode','subgroupSize','subgroupOrder','missingSubgroup','timeTies','orderDirection','orderColumnId','secondaryOrderColumnId'];
export function normalizeSelection(input,schema){
 fields(input,['schemaVersion','analysisId','analysisSchemaVersion','datasetPin','roles','pairing','policies','options']);
 if(input.schemaVersion!==SELECTION_VERSION||input.analysisSchemaVersion!==schema.version)fail('UNSUPPORTED_SELECTION_VERSION','This selection or analysis schema version is unsupported');
 const pin=datasetPin(input.datasetPin),allowed=schema.roles.map(x=>x.id);
 fields(input.roles,allowed);
 const roles=Object.fromEntries(schema.roles.map(rule=>[rule.id,list(input.roles[rule.id]??[],MAX_SELECTIONS)]));
 if(Object.values(roles).reduce((n,ids)=>n+ids.length,0)>MAX_SELECTIONS)fail('SELECTION_LIMIT','Select at most '+MAX_SELECTIONS+' role assignments');
 const pairingSource=input.pairing??{};
 fields(pairingSource,['mode','pairs','presentation','triangle','diagonal']);
 const mode=oneOf(pairingSource.mode??schema.pairingModes[0],schema.pairingModes,'pairing mode');
 const presentation=oneOf(pairingSource.presentation??'separate',PAIR_PRESENTATIONS,'presentation');
 const pairing={mode,presentation};
 if(mode==='symmetric'){
  pairing.triangle=oneOf(pairingSource.triangle??'upper',['upper','lower','both'],'matrix triangle');
  pairing.diagonal=pairingSource.diagonal??false;
  if(typeof pairing.diagonal!=='boolean')fail('INVALID_PAIRING','Choose whether to include the diagonal');
 }else if(pairingSource.triangle!==undefined||pairingSource.diagonal!==undefined)fail('INVALID_PAIRING','Matrix settings require symmetric pairing');
 if(pairingSource.pairs!==undefined){
  if(!Array.isArray(pairingSource.pairs)||pairingSource.pairs.length>256||Object.keys(pairingSource.pairs).length!==pairingSource.pairs.length)
   fail('PAIRING_LIMIT','Too many explicit pairs');
  pairing.pairs=Array.from(pairingSource.pairs,pair=>{fields(pair,['x','y']);return {x:identifier(pair.x),y:identifier(pair.y)};});
 }
 const source=input.policies??{};
 fields(source,['missingValues','invalidValues','censoredValues','observationOrder']);
 const policies={
  missingValues:oneOf(source.missingValues??schema.missingPolicies[0],schema.missingPolicies,'missing-value policy'),
  invalidValues:oneOf(source.invalidValues??'exclude-and-report',schema.invalidPolicies,'invalid-value policy'),
  censoredValues:oneOf(source.censoredValues??'exclude-and-report',schema.censoredPolicies,'censored-value policy'),
  observationOrder:oneOf(source.observationOrder??'source-order',schema.observationOrderPolicies,'observation order')
 };
 const rawOptions=input.options??{};
 fields(rawOptions,optionKeys);
 const options={};
 const values={
  weightType:['frequency','analytical','reliability','probability'],
  colourMode:['categorical','continuous','ordered'],subgroupMode:['identifier','fixed'],
  subgroupOrder:['source-order','column-order'],missingSubgroup:['exclude-and-report','reject'],
  timeTies:['allow','warn','reject','require-secondary'],orderDirection:['asc','desc']
 };
 for(const name of optionKeys){
  const value=rawOptions[name];if(value===undefined)continue;
  if(name==='subgroupSize'){
   if(!integer(value,1,500000))fail('INVALID_SELECTION_POLICY','Choose a positive subgroup size');
   options[name]=value;
  }else options[name]=values[name]?oneOf(value,values[name],name):identifier(value);
 }
 const spec={schemaVersion:SELECTION_VERSION,analysisId:schema.id,analysisSchemaVersion:schema.version,datasetPin:pin,roles,pairing,policies,options};
 if(JSON.stringify(spec).length>MAX_SERIALIZED)fail('SELECTION_LIMIT','Selection exceeds its serialized size budget');
 return spec;
}
export function parseSelection(serialized){
 if(typeof serialized!=='string'||serialized.length>MAX_SERIALIZED)fail('INVALID_SERIALIZED_SELECTION','Selection text is missing or exceeds its size budget');
 try{return JSON.parse(serialized);}catch{fail('INVALID_SERIALIZED_SELECTION','Selection text must be valid JSON');}
}
