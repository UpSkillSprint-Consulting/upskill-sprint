import {DatasetRegistry,datasetReader,matchesRegistration,selectAnalysisData,DataError} from './dataset.mjs';
import {prepareFactorialStage} from './doe-foldover.mjs';
import {inspectFactorialDefinition,prepareExperiment} from './doe-experiment.mjs';
import {createDataAccess} from './data-access.mjs';
import {createExplorerData} from './explorer-data.mjs';
import {createValidationService} from './validation-service.mjs';
import {createDatasetManagement} from './dataset-management.mjs';
import {createStatisticalProfiling} from './statistical-profiling.mjs';
import {createStatisticalComputation} from './statistical-computation.mjs';
import {createTransformationService} from './transformation-service.mjs';
import {createVariableSelection} from './variable-selection-service.mjs';
import {createAnalysisDataProvider} from './analysis-data-provider.mjs';
import {createWorkspacePersistence} from './workspace-persistence.mjs';
// A worker owns its registry. Responses contain metadata or explicitly requested bounded pages.
const summary=d=>({id:d.id,name:d.name,version:d.version,rowCount:d.rowCount,columnCount:d.columnCount,columns:d.columns,source:d.source,schemaVersion:d.schemaVersion,...(d.validationPolicy?{validationPolicy:d.validationPolicy}:{}),...(d.rowFilter?{rowFilter:d.rowFilter,shownRows:datasetReader(d).shownCount()}:{})});
const added=new Map();
/**
 * Adds one operation to every worker service made in this worker. It is for a worker entry file that needs more than the live one, and
 * nothing in the live worker calls it. The name must also be in workspace-operations.mjs. `create` gets the registry and the analysis provider.
 */
export function addWorkerOperation(operation,create){
 if(added.has(operation))throw new DataError('INVALID_OPERATION','This operation was already added');
 added.set(operation,create);
}
export function createWorkerService(options={}) {
 const {persistenceOwner=()=>null,portableImportsEnabled=false,cloudPersistenceEnabled=false,localStorageFactory,...registryOptions}=options;
 const stage=()=>new DatasetRegistry(registryOptions);
 let registry=stage(),active=registryDispatch(registry);
 const persistence=createWorkspacePersistence({registry:()=>registry,stage,
  replace(next){registry=next;active=registryDispatch(next);},owner:persistenceOwner,portableImportsEnabled,cloudPersistenceEnabled,
  ...(localStorageFactory?{storageFactory:localStorageFactory}:{})});
 const dispatch=(operation,args,signal,onProgress,beforeCommit)=>operation==='workspacePersistence'?
  persistence.dispatch(args,signal,onProgress):active(operation,args,signal,onProgress,beforeCommit);
 dispatch.closePersistence=persistence.close;
 return dispatch;
}
function registryDispatch(registry){
 const access=createDataAccess(registry);
 const explorer=createExplorerData(registry);
 const validation=createValidationService(registry);
 const management=createDatasetManagement(registry);
 const profiles=createStatisticalProfiling(registry);
 const compute=createStatisticalComputation(registry);
 const transformations=createTransformationService(registry);
 const variableSelection=createVariableSelection(registry);
 const analysisData=createAnalysisDataProvider(registry);
 const extra=new Map([...added].map(([operation,create])=>[operation,create({registry,analysisData})]));
 const invalidateProfile=id=>{profiles.invalidate(id);transformations.invalidate(id);variableSelection.invalidate(id);};
 const revised=({dataset,validation:evidence})=>({...summary(dataset),validation:evidence});
 const registrations=new Map();
 const maxRegistrationKeys=1024;
 function checkedKey(key){
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key)||/[^A-Za-z0-9_-]/.test(key))throw new DataError('INVALID_REGISTRATION_KEY','Invalid registration key');
  return key;
 }
 function registrationStatus(args){
  const key=checkedKey(args.registrationKey),id=registrations.get(key);
  if(!id)return {status:'not-found'};
  try{return {status:'committed',dataset:summary(registry.get(id,1))};}
  catch(e){if(e.code==='UNKNOWN_DATASET')return {status:'deleted'};throw e;}
 }
 function register(args,signal,onProgress,beforeCommit){
  const key=args.registrationKey;
  if(signal?.aborted)throw new DataError('ABORTED','Registration cancelled before commit');
  const cooperative=signal||beforeCommit;
  if(key===undefined)return cooperative?registry.registerCooperatively(args.input,{signal,onProgress,beforeCommit}).then(summary):summary(registry.register(args.input));
  checkedKey(key);
  const previous=registrations.get(key);
  if(previous){
   let original;
   try{original=registry.get(previous,1);}catch(e){if(e.code==='UNKNOWN_DATASET')throw new DataError('REGISTRATION_DELETED','Previously registered dataset was deleted');throw e;}
   // Compare against immutable version 1, not the latest edited metadata.
   // Validate normalized metadata and compare cells without cloning a dataset.
   if(!matchesRegistration(original,args.input))throw new DataError('REGISTRATION_CONFLICT','Registration key already used for different data');
   if(beforeCommit)return beforeCommit().then(()=>summary(original));
   return summary(original);
  }
  if(registrations.size>=maxRegistrationKeys)throw new DataError('REGISTRATION_LIMIT','Registration retry ledger is full; start a new session');
  const commit=d=>{registrations.set(key,d.id);return summary(d);};
  return cooperative?registry.registerCooperatively(args.input,{signal,onProgress,beforeCommit}).then(commit):commit(registry.register(args.input));
 }
 return function dispatch(operation,args={},signal,onProgress,beforeCommit) {
  switch(operation) {
   case 'doeExperiment':
   case 'doeDefineFactorial': {
    const {datasetId,version,action}=args;
    const dataset=registry.get(datasetId,version),reader=datasetReader(dataset);
    if(signal?.aborted)throw new DataError('ABORTED','DOE operation cancelled');
    let changes;
    if(operation==='doeExperiment'&&action==='replicate'){
     if(dataset.source.doe?.version!==1||args.copies===undefined)
      throw new DataError('INVALID_DOE_DESIGN','Choose a base two-level factorial worksheet to replicate.');
     const name=dataset.name.slice(0,68)+' · Replicated';
     const {input}=prepareFactorialStage(dataset,{name,copies:args.copies},'replication');
     return register({input,registrationKey:args.registrationKey},signal,onProgress,beforeCommit);
    }
    if(operation==='doeDefineFactorial'){
     if(dataset.source.doe||!['preview','apply'].includes(action))
      throw new DataError('INVALID_DOE_DESIGN','Select an existing worksheet without a generated design.');
     const {definition,preview}=inspectFactorialDefinition(dataset,reader,args.definition);
     if(action==='preview')return preview;
     changes={factorialDefinition:definition};
    }else{
     const result=prepareExperiment(dataset,registry.get(datasetId,1),reader,datasetReader(registry.get(datasetId,1)),args);
     if(action==='inspect')return result;
     if(result.rankValues){
      return registry.reviseStructure(datasetId,version,{change:{rewrite:{columns:[2]}},
       read:row=>result.rankValues[row],experiment:result.experiment},{signal,beforeCommit}).then(summary);
     }
     changes={experiment:result.experiment};
    }
    const prepared=registry.prepareMetadata(datasetId,version,{},changes);
    const commit=()=>{
     if(signal?.aborted)throw new DataError('ABORTED','DOE operation cancelled before commit');
     return summary(registry.commitMetadata(prepared));
    };
    return beforeCommit?beforeCommit().then(commit):commit();
   }
   case 'doeAxial':
   case 'doeFoldover': {
    const {action,datasetId,version,registrationKey}=args;
    if(!['preview','apply'].includes(action)||typeof datasetId!=='string'||!Number.isSafeInteger(version)||version<1)
     throw new DataError('INVALID_DOE_DESIGN','Choose an exact source worksheet version.');
    const dataset=registry.get(datasetId,version);
    const {input,preview}=prepareFactorialStage(dataset,args,operation==='doeAxial'?'axial':'foldover');
    if(action==='preview')return preview;
    return register({input,registrationKey},signal,onProgress,beforeCommit);
   }
   case 'explorerPage': return explorer.page(args,signal);
   case 'explorerProfile': return explorer.profile(args,signal);
   case 'explorerCell': return explorer.cell(args);
   case 'explorerEdit':
   case 'explorerEditBatch':
   case 'explorerEditStructure':
   case 'explorerExtend':
   case 'explorerReplayEdit': {
    const method={
     explorerEdit:'edit',explorerEditBatch:'editBatch',explorerEditStructure:'editStructure',explorerExtend:'extend',explorerReplayEdit:'replayEdit'
    }[operation];
    return explorer[method](args,signal,beforeCommit).then(dataset=>{
     validation.invalidate();invalidateProfile(dataset.id);
     return {...summary(dataset),editHistory:explorer.editHistory(dataset.id,dataset.version)};
    });
   }
   case 'explorerValues': return explorer.values(args,signal);
   case 'explorerFilter':{
    const dataset=explorer.filter(args);
    validation.invalidate();invalidateProfile(dataset.id);
    return {...summary(dataset),editHistory:explorer.editHistory(dataset.id,dataset.version)};
   }
   case 'explorerBulk':return explorer.bulk(args,signal,beforeCommit).then(({dataset,changed})=>{
    if(!dataset)return {unchanged:true,changed};
    validation.invalidate();invalidateProfile(dataset.id);
    return {...summary(dataset),changed,editHistory:explorer.editHistory(dataset.id,dataset.version)};
   });
   case 'explorerStats':return explorer.stats(args,signal);
   case 'explorerCleanPreview':return explorer.cleanPreview(args,signal);
   case 'explorerClean':return explorer.clean(args,signal,beforeCommit).then(({dataset,...result})=>{
    if(!dataset)return {unchanged:true,...result};
    validation.invalidate();invalidateProfile(dataset.id);
    return {...summary(dataset),clean:result,editHistory:explorer.editHistory(dataset.id,dataset.version)};
   });
   case 'explorerClearMarks':{
    const dataset=explorer.clearMarks(args);
    if(!dataset)return {unchanged:true};
    return {...summary(dataset),editHistory:explorer.editHistory(dataset.id,dataset.version)};
   }
   case 'explorerOverride': {
    const {datasetId,version,columnId,type}=args;
    if(Object.keys(args).some(key=>!['datasetId','version','columnId','type'].includes(key)))throw new DataError('INVALID_VALIDATION_REQUEST','Unexpected request fields');
    return validation.revision({datasetId,version,columnId,change:{type},apply:true},{signal,onProgress})
     .then(result=>{invalidateProfile(result.dataset.id);return revised(result);});
   }
   case 'validationSummary': return validation.summary(args,{signal,onProgress}).then(result=>{
    if(!signal?.aborted)management.recordValidation(args,result);
    return result;
   });
   case 'validationInspect': return validation.inspect(args,{signal,onProgress});
   case 'validationRevision': return validation.revision(args,{signal,onProgress}).then(result=>{
    if(!result.dataset)return result;
    invalidateProfile(result.dataset.id);return revised(result);
   });
   case 'statisticalProfile': return profiles.run(args,{signal,onProgress});
   case 'statisticalComputation': return compute(args,{signal,onProgress});
   case 'transform': return transformations.dispatch(args,signal,onProgress);
   case 'variableSelection': return variableSelection.dispatch(args,signal,onProgress);
   case 'analysisData': return analysisData.dispatch(args,signal,onProgress);
   case 'register': return register(args,signal,onProgress,beforeCommit);
   case 'registrationStatus': return registrationStatus(args);
   case 'manageDatasets': {
    if(signal?.aborted)throw new DataError('ABORTED','Dataset management cancelled before dispatch');
    const result=management.dispatch(args);
    if(args.action==='delete'){validation.invalidate();explorer.invalidate();explorer.forget(args.pin.id);invalidateProfile(args.pin.id);analysisData.invalidate(args.pin.id);}
    if(args.action==='rename'||args.action==='replace')invalidateProfile(args.pin.id);
    return result;
   }
   // XS-16: internal only (not in the workspace operation allowlist). Undo a
   // registration whose post-commit step failed: delete the dataset and forget
   // the key so a retry registers again instead of hitting a deleted dataset.
   case 'rollbackRegistration':{const key=checkedKey(args.registrationKey);if(registrations.get(key)!==args.id)throw new DataError('INVALID_OPERATION','Registration does not match');registry.delete(args.id,{expectedVersion:1});registrations.delete(key);return null;}
   case 'list': return {datasets:registry.list().map(summary),activeId:registry.activeId,usage:registry.usage};
   case 'revise': {
    if(signal)return validation.revisePatch(args.id,args.version,args.patch,{signal,onProgress})
     .then(result=>{invalidateProfile(args.id);return revised(result);});
    if(Array.isArray(args.patch?.columns)&&args.patch.columns.length||args.patch?.validationPolicy!==undefined)
     throw new DataError('INVALID_MESSAGE','Validation-aware revision must support cancellation');
    const updated=registry.revise(args.id,args.version,args.patch);validation.invalidate();invalidateProfile(args.id);return summary(updated);
   }
   case 'delete': registry.delete(args.id,{expectedVersion:args.version});validation.invalidate();explorer.invalidate();invalidateProfile(args.id);analysisData.invalidate(args.id);management.forget(args.id);explorer.forget(args.id);return null;
   case 'duplicate': return summary(registry.duplicate(args.id,args.name));
   case 'activate': registry.setActive(args.id);return null;
   case 'metadata': return access.metadata(args);
   case 'range': return access.range(args);
   case 'provenance': return access.provenance(args);
   case 'projectNumeric': return access.projectNumeric(args);
   case 'preview': {
    const d=registry.get(args.id,args.version);
    const offset=args.offset??0,limit=args.limit??100;
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000||limit*d.columnCount>100000)
     throw new DataError('INVALID_PAGE','Preview must be bounded to 1000 rows and 100000 cells');
    return {datasetId:d.id,version:d.version,total:d.rowCount,offset,rows:d.rows.slice(offset,offset+limit)};
   }
   case 'analysis': {
    // Initial consumer contract: bounded output until streaming projections are available.
    const d=registry.get(args.datasetId,args.version);
    if(!Array.isArray(args.columnIds)||d.rowCount*args.columnIds.length>100000)
     throw new DataError('OUTPUT_LIMIT','Analysis projection exceeds current worker response budget');
    return selectAnalysisData(registry,args);
   }
   default:
    if(extra.has(operation))return extra.get(operation)(args,signal,onProgress);
    throw new DataError('UNKNOWN_OPERATION','Unsupported worker operation');
  }
 };
}
export function handleMessage(dispatch,message) {
 const id=message?.id;
 if(!Number.isSafeInteger(id)||id<1||message?.protocol!==1)
  return {protocol:1,id,ok:false,error:{code:'INVALID_MESSAGE',message:'Invalid worker request'}};
 try {return {protocol:1,id,ok:true,value:dispatch(message.operation,message.args)};}
 catch(e){return {protocol:1,id,ok:false,error:{code:e instanceof DataError?e.code:'WORKER_FAILURE',message:e instanceof DataError?e.message:'Worker operation failed'}};}
}
