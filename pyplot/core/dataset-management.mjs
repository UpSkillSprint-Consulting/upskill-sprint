import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {checkFields,VALIDATION_VERSION} from './validation-policy.mjs';

const VERSION=1;
const maxLedger=1024;
const fail=(code,message)=>{throw new DataError(code,message);};
const fields=(value,keys)=>checkFields(value,keys,'INVALID_MANAGEMENT_REQUEST');
const number=(value,min,max)=>{
 if(!Number.isSafeInteger(value)||value<min||value>max)fail('INVALID_MANAGEMENT_REQUEST','Invalid version or page');
 return value;
};
const idOf=value=>{
 if(typeof value!=='string'||!value.trim()||value.length>4096)fail('INVALID_MANAGEMENT_REQUEST','Invalid dataset ID');
 return value;
};
const pinOf=value=>{
 fields(value,['id','version']);
 return {id:idOf(value.id),version:number(value.version,1,Number.MAX_SAFE_INTEGER)};
};
const nameOf=value=>{
 if(typeof value!=='string'||!value.trim()||value.length>4096)
  fail('INVALID_TEXT','Enter a nonempty dataset name of at most 4,096 characters');
 return value;
};
const compact=(value,max=160)=>value.length<=max?value:value.slice(0,max-1)+'…';
const shortPin=d=>({id:d.id,version:d.version,name:compact(d.name)});
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const equalPolicy=(a,b)=>equal(a,b)&&Object.is(a?.detectionLimit,b?.detectionLimit);
const equalSchema=(a,b)=>a.name===b.name&&a.type===b.type&&a.unit===b.unit&&equal(a.roles,b.roles)&&
 equal(a.temporal,b.temporal)&&equal(a.levels,b.levels)&&!a.levels?.some((level,i)=>!Object.is(level,b.levels[i]));
const pageFor=(request,max)=>{
 fields(request,['offset','limit']);
 return [number(request.offset??0,0,2000),number(request.limit??max,1,max)];
};

export function createDatasetManagement(registry){
 // Compact status for the current and most recently reviewed historical pins.
 const validation=new Map();
 const ledger=new Map();
 const active=()=>registry.activeId===null?null:{id:registry.activeId,version:registry.activeVersion};
 const status=dataset=>{
  const found=validation.get(dataset.id);
  for(const item of [found?.current,found?.historical])if(item?.version===dataset.version)return item;
  return null;
 };
 // How many rows each filtered version shows, so a result can say what it used.
 const filtersOf=id=>{const found=registry.history(id).filter(item=>item.rowFilter);return found.length?{filters:Object.fromEntries(found.map(item=>[item.version,datasetReader(item).shownCount()]))}:{};};
 const title=dataset=>({...filtersOf(dataset.id),id:dataset.id,version:dataset.version,name:dataset.name,rowCount:dataset.rowCount,columnCount:dataset.columnCount,
  createdAt:dataset.createdAt,updatedAt:dataset.updatedAt,sourceKind:dataset.source.kind,
  origin:registry.replacementOf(dataset.id)?'replacement':dataset.source.kind==='derived'?'derived':'source',
  validation:status(dataset)?.mode??'unchecked'});
 const current=pin=>{
  const dataset=registry.get(pin.id);
  if(dataset.version!==pin.version)fail('VERSION_CONFLICT','The dataset changed. Review the latest version.');
  return dataset;
 };
 const impact=(dataset,resources=registry.resourceUsage(dataset.id))=>{
  const direct=registry.dependents(dataset.id);
  const analyses=registry.dependencies(dataset.id);
  return {dataset:shortPin(dataset),versions:dataset.version,active:registry.activeId===dataset.id,
   directs:direct.map(({dataset,relation,parentVersion})=>({...shortPin(dataset),relation,parentVersion})),
   transitiveCount:registry.dependents(dataset.id,{transitive:true}).length,
   consumers:analyses.slice(0,32).map(id=>compact(id)),consumerCount:analyses.length,
   resources,canDelete:!direct.length&&!analyses.length};
 };
 function replayable(key,signature,create){
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key)||/[^A-Za-z0-9_-]/.test(key))
   fail('INVALID_REGISTRATION_KEY','Use a stable management request key');
  const old=ledger.get(key);
  if(old){
   if(old.signature!==signature)fail('REGISTRATION_CONFLICT','The management request key is already in use');
   return registry.get(old.id,1);
  }
  if(ledger.size>=maxLedger)fail('REGISTRATION_LIMIT','Management retry ledger is full. Start a new workspace to continue.');
  const result=create();
  ledger.set(key,{signature,id:result.id});
  return result;
 }
 function read(dataset,request){
  const latest=registry.get(dataset.id);
  const [columnStart,columnLimit]=pageFor(request.columns??{},24);
  const [versionStart,versionLimit]=pageFor(request.history??{},20);
  const snapshots=registry.history(dataset.id);
  const result=status(dataset);
  const resources=registry.resourceUsage(dataset.id);
  const sourceRelation=dataset.source.parentDatasetId===undefined?null:
   {...shortPin(registry.get(dataset.source.parentDatasetId,dataset.source.parentVersion)),shared:registry.sharesParentStorage(dataset.id)};
  const replacement=registry.replacementOf(dataset.id);
  const dependents=registry.dependents(dataset.id,{transitive:true}).map(({dataset,via,relation,parentVersion})=>
   ({...shortPin(dataset),via,relation,parentVersion}));
  const history=snapshots.slice().reverse().slice(versionStart,versionStart+versionLimit).map(item=>{
   const prior=snapshots[item.version-2];
   const priorPolicies=new Map(prior?.columns.map(column=>[column.id,column.validationPolicy]));
   return {version:item.version,parentVersion:item.parentVersion,operation:item.operation,
    date:item.updatedAt,name:compact(item.name),current:item.version===latest.version,
    nameChanged:!!prior&&item.name!==prior.name,
    schemaChanged:!!prior&&(item.columnCount!==prior.columnCount||item.columns.some((column,index)=>{
     const old=prior.columns[index];
     return old!==column&&(old.id!==column.id||!equalSchema(column,old));
    })),
    policyChanged:!!prior&&(!equalPolicy(item.validationPolicy,prior.validationPolicy)||
     item.columns.some(column=>!equalPolicy(column.validationPolicy,priorPolicies.get(column.id))))};
  });
  return {dataset:{...title(dataset),name:dataset.name,latestVersion:latest.version,schemaVersion:dataset.schemaVersion,
    validationPolicyVersion:VALIDATION_VERSION,source:{...dataset.source},
    validationPolicy:dataset.validationPolicy?{numericLocale:dataset.validationPolicy.numericLocale,
     dateFormat:dataset.validationPolicy.dateFormat,recognizeCensoring:dataset.validationPolicy.recognizeCensoring,
     missingIndicators:dataset.validationPolicy.missingTokens.length}:null},
   active:active(),resources,
   validation:result?{mode:result.mode,counts:result.counts,cellsEvaluated:result.cellsEvaluated}:null,
   columns:{total:dataset.columnCount,offset:columnStart,items:dataset.columns.slice(columnStart,columnStart+columnLimit).map(column=>
    ({id:column.id,name:compact(column.name),type:column.type,roles:column.roles,unit:column.unit&&compact(column.unit,80),
      inferred:result?.types.get(column.id),policyOverride:!!column.validationPolicy}))},
   history:{items:history,total:snapshots.length,offset:versionStart},
   lineage:{source:sourceRelation,replaces:replacement?shortPin(registry.get(replacement.id,replacement.version)):null,
    transformationParents:registry.transformationParents(dataset.id).map(pin=>shortPin(registry.get(pin.datasetId,pin.version))),dependents},
   impact:impact(latest,resources)};
 }
 return {
  recordValidation(args,result){
   if(args.policy!==undefined||args.columnIds!==undefined)return;
   const dataset=registry.get(result.datasetId,result.version);
   if(status(dataset)?.mode==='exact'&&result.counts===null)return;
   const slots=validation.get(dataset.id)??{};
   const slot=registry.get(dataset.id).version===dataset.version?'current':'historical';
   slots[slot]={version:dataset.version,mode:result.counts===null?
    result.columns.some(column=>column.inference.sampled)?'sampled':'inferred':'exact',
    counts:result.counts,cellsEvaluated:result.cellsEvaluated,
    types:new Map(result.columns.map(column=>[column.columnId,column.inference.type]))};
   validation.set(dataset.id,slots);
  },
  forget(id){validation.delete(id);},
  dispatch(request){
   if(!request||typeof request.action!=='string')fail('INVALID_MANAGEMENT_REQUEST','Choose a dataset management action');
   switch(request.action){
    case 'list':{
     fields(request,['action']);
     const usage=registry.usage;
     return {contractVersion:VERSION,datasets:registry.list().map(title),active:active(),
      resources:{datasets:usage.datasets,logicalCells:usage.cells,chargedStringUnits:usage.stringUnits,
       metadataUnits:usage.metadataUnits,trackedBytes:registry.trackedBytes},limits:registry.limits};
    }
    case 'details':{
     fields(request,['action','pin','columns','history']);
     const pin=pinOf(request.pin);
     return read(registry.get(pin.id,pin.version),request);
    }
    case 'select':{
     fields(request,['action','pin']);
     const pin=pinOf(request.pin);
     registry.setActive(pin.id,pin.version);
     return {active:active()};
    }
    case 'rename':{
     fields(request,['action','pin','name']);
     const pin=pinOf(request.pin);
     const before=current(pin);
     const name=nameOf(request.name);
     const dataset=name===before.name?before:registry.revise(pin.id,pin.version,{name});
     return {dataset:title(dataset),active:active()};
    }
    case 'duplicate':{
     fields(request,['action','pin','expectedVersion','name','requestKey']);
     const pin=pinOf(request.pin);
     const expectedVersion=number(request.expectedVersion,1,Number.MAX_SAFE_INTEGER);
     const name=nameOf(request.name);
     const dataset=replayable(request.requestKey,JSON.stringify(['duplicate',pin,expectedVersion,name]),
      ()=>registry.duplicate(pin.id,name,{version:pin.version,expectedVersion}));
     return {dataset:title(dataset),active:active()};
    }
    case 'replacementPreview':
    case 'replace':{
     fields(request,request.action==='replace'?['action','pin','source','name','requestKey','confirmed']:['action','pin','source']);
     const targetPin=pinOf(request.pin),sourcePin=pinOf(request.source);
     if(request.action==='replace'){
      if(request.confirmed!==true)fail('CONFIRMATION_REQUIRED','Confirm the pinned replacement before creating a successor');
      const name=nameOf(request.name);
      const dataset=replayable(request.requestKey,JSON.stringify(['replacement',targetPin,sourcePin,name]),
       ()=>registry.replace(targetPin,sourcePin,name));
      return {dataset:title(dataset),active:active()};
     }
     const {target,source}=registry.replacementCandidates(targetPin,sourcePin);
     const schemaDifferences=Math.abs(target.columnCount-source.columnCount)+target.columns
      .slice(0,source.columnCount).filter((column,index)=>!equalSchema(column,source.columns[index])||
       !equalPolicy(column.validationPolicy,source.columns[index].validationPolicy)).length;
     return {target:shortPin(target),source:shortPin(source),schemaDifferences,targetRows:target.rowCount,
      sourceRows:source.rowCount,datasetPolicyChanged:!equalPolicy(target.validationPolicy,source.validationPolicy),
      impact:impact(target),requiresNewIds:true};
    }
    case 'deletePreview':
    case 'delete':{
     fields(request,request.action==='delete'?['action','pin','confirmed']:['action','pin']);
     const pin=pinOf(request.pin),dataset=current(pin);
     if(request.action==='deletePreview')return impact(dataset);
     if(request.confirmed!==true)fail('CONFIRMATION_REQUIRED','Confirm deletion of the pinned dataset and its versions');
     registry.delete(pin.id,{expectedVersion:pin.version});
     validation.delete(pin.id);
     return {active:active()};
    }
    default:fail('INVALID_MANAGEMENT_REQUEST','Unsupported dataset management action');
   }
  }
 };
}
