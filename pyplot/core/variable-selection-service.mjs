import {TYPES} from './dataset.mjs';
import {listSchemas,listRoles,getSchema,compatibility,measurementLevel} from './variable-schemas.mjs';
import {buildPairing,MAX_PAIRS} from './variable-pairing.mjs';
import {inspectEligibility} from './variable-eligibility.mjs';
import {datasetPin,fail,fields,identifier,integer,normalizeSelection,parseSelection,MAX_SERIALIZED} from './variable-selection-contract.mjs';

const requestFields={
 schemas:['action'],schema:['action','analysisId'],roles:['action'],
 variables:['action','datasetPin','analysisId','roleId','query','options'],
 compatibility:['action','datasetPin','analysisId','roleId','columnId','options'],
 validate:['action','specification'],confirm:['action','specification'],pair:['action','specification','limit'],
 serialize:['action','specification'],restore:['action','serialized'],
 remap:['action','serialized','datasetPin','mappings','acknowledgeChanges']
};
const issue=(code,message,properties={})=>({code,message,...properties});
const short=(value,limit=200)=>{
 if(typeof value!=='string'||value.length<=limit)return value;
 let end=limit-1;
 const last=value.charCodeAt(end-1);
 if(last>=0xd800&&last<=0xdbff)end--;
 return value.slice(0,end)+'…';
};
const sortedText=(a,b)=>a<b?-1:a>b?1:0;
const measurementLevels=['identifier','ordinal','nominal','temporal','interval','ratio','numeric','unknown'];
const schemaFor=id=>{const schema=getSchema(id);if(!schema)fail('UNKNOWN_ANALYSIS','Choose a registered analysis schema');return schema;};
const ruleFor=(schema,id)=>{const rule=schema.roles.find(r=>r.id===id);if(!rule)fail('UNKNOWN_ROLE','This role does not belong to the analysis schema');return rule;};
const resultFor=(rule,column,options)=>compatibility(rule,column,rule.id==='colour'?{...rule,colourMode:options?.colourMode}:rule);
const roleOptions=['colourMode'];
const checkRoleOptions=options=>{
 if(options===undefined)return;
 fields(options,roleOptions);
 if(options.colourMode!==undefined&&!['categorical','continuous','ordered'].includes(options.colourMode))
  fail('INVALID_SELECTION_POLICY','Choose a valid colour mode');
};
const polar=(results,kind)=>results.some(result=>result[kind]>0);
const emptyPair=()=>({pairCount:0,pairs:[],truncated:false});
const selectedOrder=(spec)=>spec.options.orderColumnId??spec.roles.order?.[0]??spec.roles.time?.[0]??spec.roles.eventTime?.[0];
function structural(dataset,schema,spec){
 const errors=[],warnings=[],notices=[],assignments=[];
 const byId=new Map(dataset.columns.map((column,i)=>[column.id,{column,index:i}]));
 for(const rule of schema.roles){
  const ids=spec.roles[rule.id];
  if(ids.length<rule.min)errors.push(issue('REQUIRED_ROLE_MISSING','Select at least '+rule.min+' for '+rule.label+'.',{roleId:rule.id}));
  if(ids.length>rule.max)errors.push(issue('ROLE_CARDINALITY','Choose at most '+rule.max+' for '+rule.label+'.',{roleId:rule.id}));
  if(new Set(ids).size!==ids.length&&!rule.allowDuplicates)errors.push(issue('DUPLICATE_ASSIGNMENT','Choose distinct variables for '+rule.label+'.',{roleId:rule.id}));
  for(const id of ids){
   const entry=byId.get(id);
   if(!entry){errors.push(issue('UNKNOWN_COLUMN','A selected variable is absent from this pinned version.',{roleId:rule.id,columnId:id}));continue;}
   const c=resultFor(rule,entry.column,spec.options);
   if(!c.compatible)errors.push(c);
   else{
    if(c.status==='warning')warnings.push(c);
    assignments.push({...entry,rule,checks:c.checks});
   }
  }
 }
 for(const group of schema.requireOneOf)if(!group.some(role=>spec.roles[role]?.length))
  errors.push(issue('COMPANION_ROLE_REQUIRED','Assign at least one of the listed companion roles.',{roles:group}));
 for(const [first,second] of schema.conflicts)if(spec.roles[first]?.some(id=>spec.roles[second]?.includes(id)))
  errors.push(issue('ROLE_CONFLICT','The same variable cannot be used in these roles for this analysis.',{roles:[first,second]}));
 const {options,policies}=spec;
 for(const rule of schema.crossRole){
  if(rule.kind==='weight-mode'&&Boolean(spec.roles.weight.length)!==Boolean(options.weightType))
   errors.push(issue('WEIGHT_MODE_REQUIRED','Choose both a weight variable and its interpretation.',{roleId:'weight'}));
  if(rule.kind==='subgroup-mode'){
   if(options.subgroupMode==='fixed'){
    if(!options.subgroupSize||spec.roles.subgroup.length)errors.push(issue('INVALID_SUBGROUP_MODE','Supply a fixed subgroup size without an identifier.',{roleId:'subgroup'}));
   }else if(!spec.roles.subgroup.length||options.subgroupSize)errors.push(issue('SUBGROUP_REQUIRED','Choose a subgroup identifier or fixed-size intent.',{roleId:'subgroup'}));
   if(options.subgroupOrder==='column-order'&&!selectedOrder(spec))
    errors.push(issue('SUBGROUP_ORDER_REQUIRED','Assign a variable to determine subgroup order.',{roleId:'order'}));
  }
 }
 if(options.weightType&&!schema.options.weightModes?.includes(options.weightType)||
    options.colourMode&&!schema.options.colourModes?.includes(options.colourMode)||
    options.subgroupMode&&!schema.options.subgroupModes?.includes(options.subgroupMode)||
    options.subgroupSize&&!schema.options.subgroupModes||
    options.subgroupOrder&&!schema.options.subgroupOrder?.includes(options.subgroupOrder)||
    options.missingSubgroup&&!schema.options.missingSubgroupPolicies?.includes(options.missingSubgroup)||
    options.timeTies&&!schema.options.timeTiePolicies?.includes(options.timeTies))
  errors.push(issue('OPTION_NOT_APPLICABLE','An option is unavailable for the current analysis schema.'));
 if(policies.missingValues==='prepared'||policies.invalidValues==='prepared'){
  if(dataset.source.kind!=='derived')errors.push(issue('DERIVED_SOURCE_REQUIRED','Select an explicitly prepared derived dataset.'));
 }
 if(policies.observationOrder==='derived-order'&&dataset.source.kind!=='derived')
  errors.push(issue('DERIVED_ORDER_REQUIRED','Derived order requires a derived dataset.'));
 if(policies.observationOrder==='column-order'){
  if(!selectedOrder(spec))
   errors.push(issue('ORDER_VARIABLE_REQUIRED','Choose the variable that determines observation order.'));
  if(!options.orderDirection)errors.push(issue('ORDER_DIRECTION_REQUIRED','Choose ascending or descending observation order.'));
 }
 for(const id of [options.orderColumnId,options.secondaryOrderColumnId].filter(Boolean)){
  const entry=byId.get(id);
  if(!entry||!['number','integer','date','time','datetime','duration'].includes(entry.column.type)||
    ['identifier','nominal'].includes(measurementLevel(entry.column)))
   errors.push(issue('INVALID_ORDER_VARIABLE','Order references require a compatible numeric or temporal variable.',{columnId:id}));
  else if(!assignments.some(a=>a.column.id===id)){
   const rule={id:'order',label:'Observation order',companion:true,min:0};
   assignments.push({...entry,rule,checks:[]});
  }
 }
 if(policies.observationOrder==='column-order'||options.subgroupOrder==='column-order'){
  const primary=selectedOrder(spec);
  for(const assignment of assignments){
   if(assignment.column.id===primary&&!assignment.checks.includes('duplicate-time'))
    assignment.checks=[...assignment.checks,'duplicate-order'];
  }
 }
 if((spec.roles.time?.length||spec.roles.eventTime?.length||spec.roles.order?.length)&&policies.observationOrder==='source-order')
  notices.push(issue('SOURCE_ORDER_PRESERVED','The future consumer receives source order until a different policy is selected.'));
 let pairingSummary=emptyPair();
 try{pairingSummary=buildPairing(spec.roles,spec.pairing);}
 catch(e){if(!e.code)throw e;errors.push(issue(e.code,e.message));}
 const series=pairingSummary.seriesRole??(spec.pairing.presentation.startsWith('overlay-')?spec.pairing.presentation.at(-1):null);
 if(series&&new Set((spec.roles[series]??[]).map(id=>byId.get(id)?.column.unit??null)).size>1)
  warnings.push(issue('OVERLAY_UNIT_MISMATCH','Variables sharing a displayed axis have different recorded units. Review the intended series before use.',{roleId:series}));
 if(dataset.version!==spec.datasetPin.version)errors.push(issue('STALE_PIN','Select an exact current or historical dataset version.'));
 if(dataset.rowCount===0)warnings.push(issue('EMPTY_DATASET','This registered dataset has no observations.'));
 return {errors,warnings,notices,pairingSummary,assignments};
}
export function prepareSelectionStructure(registry,input){
 const schema=schemaFor(input?.analysisId),specification=normalizeSelection(input,schema);
 const pin=specification.datasetPin,dataset=registry.get(pin.datasetId,pin.version);
 return {dataset,schema,specification,...structural(dataset,schema,specification)};
}
function inspectOutcomes(result,spec,diagnostics){
 const {errors,warnings,notices}=result,{pairs,roleChecks,crossChecks}=diagnostics;
 if(diagnostics.mode==='sampled'){
  notices.push(issue('SAMPLED_ELIGIBILITY','Observations were sampled deterministically. Counts describe examined rows only.'));
  const requiresExact=spec.policies.missingValues==='reject'||spec.policies.invalidValues==='reject'||spec.policies.censoredValues==='reject'||
   spec.options.missingSubgroup==='reject'||['reject','require-secondary'].includes(spec.options.timeTies)||
   Boolean(spec.roles.defectiveCount?.length&&spec.roles.sampleSize?.length)||roleChecks.some(r=>r.checks.some(v=>v.startsWith('total-')||
    ['positive','positive-integer','nonnegative','nonnegative-integer'].includes(v)));
  if(requiresExact)errors.push(issue('EXACT_VALIDATION_UNAVAILABLE','The applicable constraints require an exact scan beyond this workload budget. Select fewer variables or prepare a smaller dataset.'));
 }
 const reject=[['missing','missingValues'],['invalid','invalidValues'],['unresolved','invalidValues'],['censored','censoredValues']];
 for(const [state,policy] of reject){
  if(spec.policies[policy]==='reject'&&polar(roleChecks,state))errors.push(issue('REJECTED_OBSERVATIONS','Selected variables contain '+state+' observations.',{state}));
 }
 if(roleChecks.some(role=>role.violations))errors.push(issue('ROLE_DATA_CONSTRAINT','Observations violate one or more role constraints. Review the role diagnostics.'));
 if(crossChecks.defectivesExceedSampleSize)errors.push(issue('DEFECTIVES_EXCEED_SAMPLE_SIZE','Defective count exceeds sample size on an examined row.'));
 for(const role of roleChecks){
  const key={roleId:role.roleId,columnId:role.columnId};
  if(role.total!==undefined&&(role.total===null||role.total<=0||
     ((role.roleId==='frequency'||role.roleId==='weight'&&spec.options.weightType==='frequency')&&
      (!Number.isSafeInteger(role.total)||role.total>Number.MAX_SAFE_INTEGER))))
   errors.push(issue('INVALID_ROLE_TOTAL','The selected role requires a positive supported total.',key));
  if(role.zero)warnings.push(issue('ZERO_ROLE_VALUES','The selected role contains zero-weight or zero-frequency rows.',key));
  if(role.roleId==='subgroup'&&role.missing&&spec.options.missingSubgroup==='reject')
   errors.push(issue('MISSING_SUBGROUP','Subgroup identifiers must be present.',key));
  else if(role.roleId==='subgroup'&&role.missing)
   warnings.push(issue('MISSING_SUBGROUP_EXCLUDED','Some examined rows lack a subgroup identifier.',key));
  if(role.checks.includes('duplicate-time')&&(role.unresolved||role.invalid))
   warnings.push(issue('TIME_UNRESOLVED','Some examined time values could not be interpreted.',key));
  if(role.checks.includes('duplicate-order')&&(role.duplicates||role.cardinalityLimited))
   warnings.push(issue('DUPLICATE_ORDER_KEYS','Some order keys repeat or could not be counted fully. Review how ties will be ordered.',key));
  if(role.checks.includes('category-cardinality')&&(role.distinct>20||role.cardinalityLimited))
   warnings.push(issue('ROLE_MANY_LEVELS','The selected variable has many observed categories or reached the counting limit.',key));
  if(role.decreasingRows&&spec.policies.observationOrder!=='column-order')
   warnings.push(issue('TIME_DECREASES','Examined time values decrease in source order. Review the intended observation order.',key));
  if(role.checks.includes('duplicate-time')&&(role.duplicates||role.cardinalityLimited||role.unresolvedTies)){
   const mode=spec.options.timeTies??'warn',secondary=spec.options.secondaryOrderColumnId;
   if(mode==='reject'||mode==='require-secondary'&&(!secondary||secondary===role.columnId||role.unresolvedTies||role.cardinalityLimited))
    errors.push(issue('TIME_TIE_POLICY','Duplicate times require a permitted policy or a distinct secondary order variable.',key));
   else if(mode!=='allow')warnings.push(issue('DUPLICATE_TIME','Duplicate times may affect observation order.',key));
  }
 }
 if(pairs.some(pair=>!pair.eligible))warnings.push(issue('NO_ELIGIBLE_OBSERVATIONS','One or more selections have no eligible observations in the inspected scope.'));
}
function workingSet(dataset,analysisId,roleId,query,options){
 fields(query,['search','offset','limit','types','measurementLevels','sort','selectedIds','selection','assignableOnly']);
 checkRoleOptions(options);
 const search=query.search??'',offset=query.offset??0,limit=query.limit??30,sort=query.sort??'source',types=query.types??[];
 const selection=query.selection,selected=query.selectedIds??[],levelsFilter=query.measurementLevels??[];
 if(typeof search!=='string'||search.length>160||!integer(offset,0,2000)||!integer(limit,1,80)||
    !Array.isArray(types)||types.length>TYPES.length||types.some(type=>!TYPES.includes(type))||
    !Array.isArray(levelsFilter)||levelsFilter.length>measurementLevels.length||levelsFilter.some(level=>!measurementLevels.includes(level))||
    !['source','name','type','selected-first','role'].includes(sort)||
    !Array.isArray(selected)||selected.length>96||!['selected','unselected',undefined].includes(selection)||
    typeof (query.assignableOnly??false)!=='boolean')fail('INVALID_VARIABLE_QUERY','Choose a bounded variable query');
 const byRole=roleId===undefined?null:ruleFor(schemaFor(analysisId),roleId),selectedSet=new Set(selected.map(identifier));
 const needle=search.toLowerCase().trim();
 const items=[];
 for(const [index,column] of dataset.columns.entries()){
  const {id,name,type,roles,unit,levels}=column,picked=selectedSet.has(id);
  if(types.length&&!types.includes(type)||selection==='selected'&&!picked||selection==='unselected'&&picked)continue;
  const level=measurementLevel(column);
  if(levelsFilter.length&&!levelsFilter.includes(level))continue;
  if(needle&&![name,id,type,unit??'',...roles].some(value=>value.toLowerCase().includes(needle)))continue;
  const verdict=byRole?resultFor(byRole,column,options):null;
  if(query.assignableOnly&&verdict&&!verdict.compatible)continue;
  items.push({id,name:short(name),type,roles,unit:short(unit,80),ordinal:index+1,
   levelCount:levels?.length??0,measurementLevel:level,selected:picked,compatibility:verdict,
   temporal:column.temporal?{encoding:column.temporal.encoding,timezone:short(column.temporal.timezone,80)}:undefined});
 }
 if(sort!=='source')items.sort((a,b)=>(sort==='selected-first'?Number(b.selected)-Number(a.selected):
  sort==='type'?sortedText(a.type,b.type):sort==='role'?sortedText(a.roles[0]??'',b.roles[0]??''):
  sortedText(a.name.toLowerCase(),b.name.toLowerCase()))||a.ordinal-b.ordinal);
 return {datasetPin:{datasetId:dataset.id,version:dataset.version},total:items.length,offset,limit,items:items.slice(offset,offset+limit)};
}

export function createVariableSelection(registry){
 const cache=new Map();
 const open=pin=>{const p=datasetPin(pin);return registry.get(p.datasetId,p.version);};
 function resolve(input){const schema=schemaFor(input?.analysisId),spec=normalizeSelection(input,schema);return {spec,schema};}
 async function validate(input,context,scan=true){
  const {dataset,schema,specification:spec,assignments,...result}=prepareSelectionStructure(registry,input),key=JSON.stringify(spec);
  const found=scan?cache.get(key):null;
  if(found){cache.delete(key);cache.set(key,found);return structuredClone(found);}
  if(schema.roles.some(role=>['order','time','eventTime','subgroup'].includes(role.id))&&dataset.source.kind==='derived'&&
     registry.transformationHistory(dataset.id,dataset.version)?.specification.operation==='sort')
   result.warnings.push(issue('SORTED_SOURCE','A recorded transformation sorted this version’s source rows. Review the intended order.'));
  let diagnostics={mode:'metadata-only',totalRows:dataset.rowCount,examinedRows:0,pairs:[],roleChecks:[]};
  if(scan&&!result.errors.length){
   diagnostics=await inspectEligibility(dataset,assignments,result.pairingSummary,spec,context);
   inspectOutcomes(result,spec,diagnostics);
  }
  if(context.signal?.aborted)fail('ABORTED','Selection validation cancelled');
  const valid={status:result.errors.length?'invalid':scan?'valid':'pending',...result,
   diagnostics,specification:spec,alignment:{datasetPin:spec.datasetPin,roleColumns:spec.roles,
    orientation:'same-source-row',policies:spec.policies}};
  if(scan){
   if(cache.size>=6)cache.delete(cache.keys().next().value);
   if(JSON.stringify(valid).length<=MAX_SERIALIZED*2)cache.set(key,valid);
  }
  return structuredClone(valid);
 }
 function tokensFor(serialized){
  const value=parseSelection(serialized);
  if(value?.format==='pyplot-variable-selection'){
   fields(value,['format','specification','validation']);fields(value.validation,['analysisSchemaVersion','status']);
   return value.specification;
  }
  return value;
 }
 async function restore(input,context){
  try{return await validate(input,context);}
  catch(error){
   if(!error.code||error.code==='ABORTED')throw error;
   return {status:'invalid',errors:[issue(error.code,error.message)],warnings:[],notices:[],pairingSummary:emptyPair(),
    diagnostics:{mode:'metadata-only',examinedRows:0},specification:null};
  }
 }
 async function remap(args,context){
  const {spec}=resolve(tokensFor(args.serialized)),next=open(args.datasetPin);
  let previous=null;
  try{previous=open(spec.datasetPin);}
  catch(error){if(!['UNKNOWN_DATASET','UNKNOWN_VERSION'].includes(error.code))throw error;}
  const before=new Map(previous?.columns.map(column=>[column.id,column])),after=new Map(next.columns.map(column=>[column.id,column]));
  const all=new Set(Object.values(spec.roles).flat().concat([spec.options.orderColumnId,spec.options.secondaryOrderColumnId].filter(Boolean)));
  const updates=new Map(),mappings=args.mappings??[];
  if(!Array.isArray(mappings)||mappings.length>96)fail('INVALID_SELECTION_REQUEST','Choose bounded explicit remappings');
  for(const item of mappings){
   fields(item,['from','to']);
   const from=identifier(item.from),to=identifier(item.to);
   if(!all.has(from)||previous&&!before.has(from)||!after.has(to)||updates.has(from))
    fail('INVALID_SELECTION_MAPPING','Mapping requires distinct selected source identifiers and a known destination');
   updates.set(from,to);
  }
  const lineage=previous&&previous.id!==next.id?registry.selectionColumnOrigins(next.id,next.version,spec.datasetPin):new Map();
  const entries=new Map();
  for(const from of all){
   const old=before.get(from),to=updates.get(from)??(previous?.id===next.id&&after.has(from)?from:lineage.get(from)??null);
   const value=after.get(to);
   const status=value?(updates.has(from)?'explicit':previous?.id===next.id?'verified':'lineage'):
    lineage.has(from)?'ambiguous':'unmapped';
   entries.set(from,{from,to,status,
    typeChanged:old&&value?old.type!==value.type:false,unitChanged:old&&value?old.unit!==value.unit:false,
    sourceMetadataUnavailable:!old});
  }
  const remapping=[...entries.values()];
  if(remapping.some(item=>!item.to)||args.acknowledgeChanges!==true&&remapping.some(item=>item.typeChanged||item.unitChanged||item.sourceMetadataUnavailable))
   return {status:'invalid',errors:[issue('REMAP_CONFIRMATION_REQUIRED','Resolve missing references and acknowledge changed or unavailable source metadata.')],warnings:[],notices:[],remapping};
  const map=id=>entries.get(id)?.to??id;
  const roles=Object.fromEntries(Object.entries(spec.roles).map(([role,ids])=>[role,ids.map(map)])),pairing={...spec.pairing};
  if(pairing.pairs)pairing.pairs=pairing.pairs.map(pair=>({x:map(pair.x),y:map(pair.y)}));
  const options={...spec.options};
  for(const key of ['orderColumnId','secondaryOrderColumnId'])if(options[key])options[key]=map(options[key]);
  return {...await validate({...spec,datasetPin:args.datasetPin,roles,pairing,options},context),remapping};
 }
 return {
  invalidate(id){for(const [key,value] of cache)if(value.specification.datasetPin.datasetId===id)cache.delete(key);},
  async dispatch(args,signal,onProgress){
   if(signal?.aborted)fail('ABORTED','Selection request cancelled');
   if(typeof args?.action!=='string'||!Object.hasOwn(requestFields,args.action))fail('INVALID_SELECTION_REQUEST','Choose a supported selector action');
   fields(args,requestFields[args.action]);
   const context={signal,onProgress};
   switch(args.action){
    case 'schemas':return {schemas:listSchemas()};
    case 'roles':return {roles:listRoles()};
    case 'schema':return schemaFor(args.analysisId);
    case 'variables':return workingSet(open(args.datasetPin),args.analysisId,args.roleId,args.query??{},args.options);
    case 'compatibility':{
     checkRoleOptions(args.options);
     const column=open(args.datasetPin).columns.find(item=>item.id===identifier(args.columnId));
     if(!column)fail('UNKNOWN_COLUMN','Variable is absent from this version');
     return resultFor(ruleFor(schemaFor(args.analysisId),args.roleId),column,args.options);
    }
    case 'validate':case 'confirm':return validate(args.specification,context);
    case 'pair':{
     const limit=args.limit??24;
     if(!integer(limit,1,MAX_PAIRS))fail('INVALID_SELECTION_REQUEST','Choose a bounded pair preview');
     const result=await validate(args.specification,context,false),summary=result.pairingSummary;
     return {...result,pairingSummary:{...summary,pairs:summary.pairs.slice(0,limit),truncated:summary.pairCount>limit}};
    }
    case 'serialize':{
     const result=await validate(args.specification,context);
     if(result.status!=='valid')return result;
     const serialized=JSON.stringify({format:'pyplot-variable-selection',specification:result.specification,
      validation:{analysisSchemaVersion:result.specification.analysisSchemaVersion,status:'valid'}});
     if(serialized.length>MAX_SERIALIZED)fail('SELECTION_LIMIT','Selection exceeds its serialized size budget');
     return {status:'valid',serialized,specification:result.specification};
    }
    case 'restore':{
     try{return await restore(tokensFor(args.serialized),context);}
     catch(error){if(!error.code||error.code==='ABORTED')throw error;return restore(null,context).then(result=>({...result,errors:[issue(error.code,error.message)]}));}
    }
    case 'remap':return remap(args,context);
   }
  }
 };
}
