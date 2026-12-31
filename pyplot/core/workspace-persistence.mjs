import {validateProbabilityResultSource} from './probability-result-contract.mjs';
import {DataError} from './data-error.mjs';
import {normalizeResultWorkspace,resultAddition,resultSource} from './result-workspace-contract.mjs';
import {validateHistogramSource} from './reference-histogram.mjs';
import {boxPlotColumns} from './boxplot.mjs';
import {RAINCLOUD,raincloudSubjectColumn} from './raincloud.mjs';
import {GPM,gpmColumns} from './generalized-scatter-matrix.mjs';
import {SCATTER_MATRIX,scatterMatrixColumns} from './scatter-matrix.mjs';
import {isSubgroupChart,xbarColumns} from './xbar-r.mjs';
import {IMR,imrColumns} from './imr.mjs';
import {isDefectChart,cChartColumns} from './c-chart.mjs';
import {CAPABILITY,capabilityColumns} from './capability.mjs';
import {isCorrelationMatrix,correlationColumns} from './correlation-heatmap.mjs';
import {SCATTER_3D,scatter3dColumns} from './scatter-3d.mjs';
import {PARETO,paretoColumns} from './pareto.mjs';
import {TIME_SERIES,timeSeriesColumns} from './time-series.mjs';
import {TWO_WAY_ANOVA,twoWayAnovaColumns} from './two-way-anova.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {mixtureColumns} from './doe-mixture.mjs';
import {TAGUCHI} from './doe-taguchi-design.mjs';
import {taguchiColumns} from './doe-taguchi.mjs';
import {OPTIMAL,optimalColumns} from './doe-optimal.mjs';
import {OPTIMIZER,optimizerColumns} from './doe-optimizer.mjs';
import {FACTORIAL,normalizeFactorialDesign} from './doe-design.mjs';
import {factorialColumns} from './doe-factorial.mjs';
import {ONE_WAY_ANOVA,oneWayAnovaColumns} from './one-way-anova.mjs';
import {ONE_SAMPLE_T,oneSampleTColumns} from './one-sample-t.mjs';
import {PAIRED_T,pairedTColumns} from './paired-t.mjs';
import {TWO_SAMPLE_T,twoSampleTColumns} from './two-sample-t.mjs';
import {TORNADO,tornadoColumns} from './tornado.mjs';
import {BAR_CHART,barChartColumns} from './bar-chart.mjs';
import {validateScatterSource} from './scatterplot.mjs';
import {MULTIVARIABLE_QUANTILE_METHOD,validateQuantileModelSource} from './quantile-model-design.mjs';
import {validateStatisticalProfileRequest} from './statistical-profiling.mjs';
import {checkFields} from './validation-policy.mjs';
import {compileAnalysisPlan} from './analysis-data-contract.mjs';
import {compileObservationFilter} from './explorer-data.mjs';
import {DatasetRegistry,datasetReader} from './dataset.mjs';
import {prepareSelectionStructure} from './variable-selection-service.mjs';
import {MAX_SAVED_ANALYSES} from './analysis-configuration.mjs';
import {createWorkspaceLocalStorage} from './workspace-local-storage.mjs';
import {deserializeWorkspace,includesWorksheetStructure,persistenceCheckpoint,serializeWorkspace} from './workspace-portable.mjs';
import {WORKSPACE_SAVE_PHASES as savePhase,WORKSPACE_SAVE_TOTAL} from './workspace-save-progress.mjs';

const fail=(code,message)=>{throw new DataError(code,message);};
const fields=(value,keys)=>checkFields(value,keys,'INVALID_WORKSPACE_REQUEST');
const actions={
 localEnable:['consent'],localDisable:[],localWithdraw:[],localList:['search','sort'],localHistory:['id'],
 localEstimate:[],recoveryState:[],localSave:['id','name','expectedRevision','requestId','configuration'],
 localRename:['id','name','expectedRevision','requestId'],localDuplicate:['id','name','expectedRevision','requestId'],
 localRemove:['id','expectedRevision','confirmed'],localRestore:['id','revision','confirmed'],
 capture:['configuration','mode','datasetIds','confirmed','compatible'],inspectPortable:['blob'],importPortable:['blob','confirmed'],new:['confirmed'],
 localRead:['id','revision','confirmed'],localCopy:['name','requestId','blob','confirmed'],cloudRestore:['blob','restoreId','confirmed'],
 cloudPendingRead:['confirmed'],cloudPendingWrite:['entry','replaceTransactionId','confirmed'],cloudPendingClear:['transactionId','confirmed'],
 finalTestRecord:['ledger','ledgerIncomplete']
};
const localMethods={localEnable:'enable',localList:'list',localHistory:'history',localEstimate:'estimate',
 localRename:'rename',localDuplicate:'duplicate',localRemove:'remove'};
const pendingMethods={cloudPendingRead:'readPendingUpload',cloudPendingWrite:'writePendingUpload',cloudPendingClear:'clearPendingUpload'};
const whole=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const pinFor=(input,registry)=>{
 fields(input,['datasetId','version']);
 if(typeof input.datasetId!=='string'||!Number.isSafeInteger(input.version)||input.version<1)
  fail('INVALID_WORKSPACE_REQUEST','Choose an exact saved dataset version');
 return registry.get(input.datasetId,input.version);
};
function explorerConfiguration(input,registry){
 fields(input,['datasetPin','query','offset','columnOffset','columnId']);
 const dataset=pinFor(input.datasetPin,registry),query=input.query??{};
 fields(query,['search','searchColumnId','filter','sort']);
 const exists=id=>typeof id==='string'&&dataset.columns.some(column=>column.id===id);
 if(query.search!==undefined&&(typeof query.search!=='string'||query.search.length>256)||
    query.searchColumnId!==undefined&&!exists(query.searchColumnId)||
    input.columnId!==undefined&&!exists(input.columnId)||
    input.offset!==undefined&&!whole(input.offset,dataset.rowCount)||
    input.columnOffset!==undefined&&!whole(input.columnOffset,dataset.columnCount))
  fail('INVALID_WORKSPACE_CONFIGURATION','Saved Explorer settings do not match the selected dataset');
 if(query.filter!==undefined)compileObservationFilter(query.filter,dataset,datasetReader(dataset));
 if(query.sort!==undefined){
  fields(query.sort,['columnId','direction']);
  if(!exists(query.sort.columnId)||!['asc','desc'].includes(query.sort.direction))
   fail('INVALID_WORKSPACE_CONFIGURATION','Saved Explorer sort does not match the dataset');
 }
 return structuredClone({...input,query});
}
function selectionConfiguration(input,registry){
 const result=prepareSelectionStructure(registry,input);
 if(result.errors.length)fail('INVALID_WORKSPACE_CONFIGURATION','Saved analytical selection is incompatible with the pinned dataset');
 return result.specification;
}
function providerConfiguration(input,registry){
 if(input.rowSelection?.mode==='mask')fail('INVALID_WORKSPACE_CONFIGURATION','Use stable row IDs or a source range to save a preparation');
 const plan=compileAnalysisPlan(registry,input);
 if(plan.errors.length)fail('INVALID_WORKSPACE_CONFIGURATION','Saved preparation is incompatible with the pinned dataset');
 return structuredClone({providerSchemaVersion:input.providerSchemaVersion,selection:plan.specification,
  rowSelection:input.rowSelection??{mode:'all'},output:{kind:plan.format,delivery:'bounded'},
  options:plan.options});
}
// These trusted registrations define the version 2 configuration family order.
// Each family validates its own schema and declares its persisted dataset pin.
const configurationFamilies={
 explorer:{normalize:explorerConfiguration,pin:configuration=>configuration.datasetPin},
 selector:{normalize:selectionConfiguration,pin:configuration=>configuration.datasetPin},
 provider:{normalize:providerConfiguration,pin:configuration=>configuration.selection.datasetPin}
};
const configurationFamilyEntries=Object.entries(configurationFamilies);
const configurationFamilyKeys=[...Object.keys(configurationFamilies),'results','analyses','doeDraft'];
function savedAnalyses(entries,registry){
 if(!Array.isArray(entries)||entries.length>MAX_SAVED_ANALYSES)
  fail('INVALID_WORKSPACE_CONFIGURATION','A workspace can keep up to '+MAX_SAVED_ANALYSES+' analysis configurations');
 const ids=new Set();
 return entries.map(entry=>{
  fields(entry,['id','label','specification']);
  if(typeof entry.id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(entry.id)||ids.has(entry.id)||
     typeof entry.label!=='string'||!entry.label.trim()||entry.label.length>256||!entry.specification)
   fail('INVALID_WORKSPACE_CONFIGURATION','Saved analyses need unique identities and labels');
  ids.add(entry.id);
  return {id:entry.id,label:entry.label,specification:selectionConfiguration(entry.specification,registry)};
 });
}
function validateConfiguration(input,registry){
 const config=input??{};
 fields(config,configurationFamilyKeys);
 const validated=Object.fromEntries(configurationFamilyEntries.map(([family,{normalize}])=>[
  family,config[family]?normalize(config[family],registry):null
 ]));
 if(config.doeDraft!=null){
  if(![1,2,3,4,6,7].includes(config.doeDraft.version))
   fail('INVALID_WORKSPACE_CONFIGURATION','Choose a supported factorial design draft.');
  validated.doeDraft=normalizeFactorialDesign(config.doeDraft);
 }
 if(config.results!=null)validated.results=normalizeResultWorkspace(config.results,
  request=>validateStatisticalProfileRequest(request,registry),(request,snapshot)=>validateHistogramSource(request,snapshot,registry),
  request=>validateScatterSource(request,registry.get(request.source.datasetId,request.source.version)),
  request=>{
    if(request.method===MULTIVARIABLE_QUANTILE_METHOD)return validateQuantileModelSource(registry,request);
    const dataset=registry.get(request.source.datasetId,request.source.version);
    if(request.method===MIXTURE)return mixtureColumns(dataset,request);
    if(request.method===TAGUCHI)return taguchiColumns(dataset,request);
    if(request.method===OPTIMAL)return optimalColumns(dataset,request);
    if(request.method===OPTIMIZER)return optimizerColumns(dataset,request);
    if(request.method===FACTORIAL)return factorialColumns(dataset,request);
    if(request.method===RAINCLOUD)raincloudSubjectColumn(dataset,request);
    return isSubgroupChart(request.method)?xbarColumns(dataset,request):request.method===IMR?imrColumns(dataset,request):
      isDefectChart(request.method)?cChartColumns(dataset,request):request.method===CAPABILITY?capabilityColumns(dataset,request):
      request.method===GPM?gpmColumns(dataset,request):request.method===SCATTER_MATRIX?scatterMatrixColumns(dataset,request):
      isCorrelationMatrix(request.method)?correlationColumns(dataset,request):
      request.method===SCATTER_3D?scatter3dColumns(dataset,request):
      request.method===TIME_SERIES?timeSeriesColumns(dataset,request):request.method===PARETO?paretoColumns(dataset,request):request.method===TWO_WAY_ANOVA?twoWayAnovaColumns(dataset,request):request.method===ONE_WAY_ANOVA?oneWayAnovaColumns(dataset,request):request.method===ONE_SAMPLE_T?oneSampleTColumns(dataset,request):request.method===PAIRED_T?pairedTColumns(dataset,request):request.method===TWO_SAMPLE_T?twoSampleTColumns(dataset,request):request.method===TORNADO?tornadoColumns(dataset,request):request.method===BAR_CHART?barChartColumns(dataset,request):boxPlotColumns(dataset,request);
  },request=>validateProbabilityResultSource(request,request.source?registry.get(request.source.datasetId,request.source.version):null));
 if(validated.results?.ledger)resultAddition().checkSources(validated.results,registry);
 if(config.analyses!=null)validated.analyses=savedAnalyses(config.analyses,registry);
 return validated;
}
const refs=configuration=>[...new Map(configurationFamilyEntries
 .filter(([family])=>configuration[family])
 .map(([family,{pin}])=>pin(configuration[family]))
 .concat((configuration.analyses??[]).map(({specification})=>specification.datasetPin))
 .concat((configuration.results?.documents??[]).map(resultSource).filter(source=>source.datasetId).map(({datasetId,version})=>({datasetId,version})))
 .map(pin=>[JSON.stringify(pin),pin])).values()];
const metadata=registry=>registry.list().map(({id,version,name,rowCount,columnCount,source})=>({id,version,name,rowCount,columnCount,source}));
export async function validateWorkspaceSnapshot(blob,{stage=()=>new DatasetRegistry(),registry,signal,onProgress,requiredMode}={}){
 const prepared=await deserializeWorkspace(blob,{signal,onProgress});
 if(requiredMode&&prepared.mode!==requiredMode)
  fail('INVALID_WORKSPACE_PAYLOAD','Restore requires a full workspace snapshot');
 const checkpoint=persistenceCheckpoint(signal);
 const staged=prepared.datasetGraph?stage():registry();
 if(prepared.datasetGraph)await staged.restoreWorkspaceGraph(prepared.datasetGraph,{checkpoint});
 for(const pin of prepared.dependencies)pinFor(pin,staged);
 const configuration=validateConfiguration(prepared.configuration,staged);
 await checkpoint();
 return {staged,configuration,prepared};
}

export function createWorkspacePersistence({registry,stage,replace,owner,portableImportsEnabled=false,
 cloudPersistenceEnabled=false,storageFactory=createWorkspaceLocalStorage}){
 let local=null,lastReplacement=null,replacementGeneration=0;
 function verifiedOwner(){
  const ownerId=owner();
  if(typeof ownerId!=='string'||!ownerId||ownerId.length>128)
   fail('ACCESS_DENIED','Verified administrator identity is required for saved workspaces');
  return ownerId;
 }
 function adapter(){
  const ownerId=verifiedOwner();
  return local??=storageFactory({ownerId,isAuthorized:()=>owner()===ownerId,indexedDB:globalThis.indexedDB,storage:globalThis.navigator?.storage});
 }
 const close=()=>{local?.close();local=null;};
 // Everything below does nothing unless a result kind was added. The record of final tests must outlive the results it belongs to: it stays when
 // a result is deleted, a save may not shorten it, and opening an older revision does not turn the clock back.
 // `gaps` holds the worksheets of projects whose record is known to be incomplete. A lost record may leave no entry behind, so it is remembered
 // by its worksheets: two empty records look alike, but two worksheets never share an identity unless one project is a copy of the other.
 const nothingKnown=ownerId=>({ownerId,open:null,seen:[],gaps:new Set()});
 let records=nothingKnown(null);
 function known(){const ownerId=owner();if(records.ownerId!==ownerId)records=nothingKnown(ownerId);return records;}
 function remember(configuration){
  const addition=resultAddition();if(!addition)return;
  const held=known();let record=addition.recordOf(configuration);
  held.open=record;
  if(record.incomplete)for(const {id} of registry().list())held.gaps.add(id);
  if(!record.ledger.entries.length)return;
  // One entry for each history, with everything that is known about it.
  held.seen=held.seen.filter(item=>{const joined=addition.merge(record,item);if(joined)record=joined;return !joined;});
  held.seen.push(record);
 }
 /** The given record with everything that this visit knows about the worksheets of the open project. */
 const withKnown=(addition,record)=>addition.continueRecord(record,{later:null,damaged:false,seen:known().seen,gaps:known().gaps,datasetIds:new Set(registry().list().map(({id})=>id))});
 // A final test is written down by a save before anything is scored, so a save that is refused here also stops the test. This holds for an
 // ordinary project that becomes an ML project too, whatever its page knows or says.
 function checkRecord(configuration){
  const addition=resultAddition();if(!addition)return;
  const {open,seen}=known(),next=addition.recordOf(configuration);
  if(!addition.allows(next,{open,seen,whole:next.ml?withKnown(addition,next):next}))
   fail('FINAL_TEST_RECORD_LOST','This save would lose the record that held-back rows were already used. Open the project again before saving.');
 }
 /** `later` holds the records in newer revisions of the same project, or null for a file. `damaged`: a newer revision could not be read. */
 function continued(configuration,staged,{later=null,damaged=false}={}){
  const addition=resultAddition();if(!addition)return configuration;
  const own=addition.recordOf(configuration),record=addition.continueRecord(own,{later,damaged,seen:known().seen,gaps:known().gaps,datasetIds:new Set(staged.list().map(({id})=>id))});
  return record.ledger.entries.length===own.ledger.entries.length&&record.incomplete===own.incomplete?configuration:{...configuration,results:addition.withRecord(configuration.results??undefined,record)};
 }
 /** Reads the newest revision only when an older one is being opened, and the ones in between only when the newest is damaged. */
 async function laterRecords(storage,{workspace,revision},signal){
  const addition=resultAddition();
  if(!addition||workspace.revision===revision.id)return {later:[]};
  const read=async id=>{
   try{
    const {payload}=await storage.get({id:workspace.id,revision:id,signal});
    return addition.recordOf((await deserializeWorkspace(payload,{signal})).configuration);
   }catch(error){if(signal?.aborted||error.code==='ACCESS_DENIED')throw error;return null;}
  };
  const newest=await read(workspace.revision);
  if(newest)return {later:[newest]};
  // An older revision is how a person gets past a damaged one, so it still opens. What the others know is kept, and the gap is recorded.
  let ids=[];
  try{ids=(await storage.history({id:workspace.id,signal})).map(item=>item.id);}catch(error){if(signal?.aborted||error.code==='ACCESS_DENIED')throw error;}
  const later=[];
  for(const id of ids.slice(0,Math.max(0,ids.indexOf(revision.id))).reverse())if(id!==workspace.revision){const record=await read(id);if(record)later.push(record);}
  return {later,damaged:true};
 }
 async function snapshot(args,signal,onProgress,onSerialize){
  const live=registry(),mode=args.mode??'complete';
  if(!['complete','configuration','selected'].includes(mode))
   fail('INVALID_WORKSPACE_REQUEST','Choose an available workspace export mode');
  const configuration=validateConfiguration(args.configuration,live),dependencies=refs(configuration);
  if(mode==='complete'&&args.compatible!==true)checkRecord(configuration);
  let subset;
  if(mode==='selected'){
   if(!Array.isArray(args.datasetIds)||!args.datasetIds.length||args.datasetIds.length>live.limits.datasets||
      new Set(args.datasetIds).size!==args.datasetIds.length||args.datasetIds.some(id=>typeof id!=='string'))
    fail('INVALID_WORKSPACE_REQUEST','Choose unique datasets for the portable export');
   subset=[...new Set([...args.datasetIds,...dependencies.map(pin=>pin.datasetId)])];
  }else if(args.datasetIds!==undefined)fail('INVALID_WORKSPACE_REQUEST','Dataset IDs apply only to selected export');
  const checkpoint=persistenceCheckpoint(signal);
  const datasetGraph=mode==='configuration'?null:await live.captureWorkspaceGraph(subset,checkpoint);
  const layout=configuration.results?.layout;
  if(datasetGraph&&layout?.worksheetTabColors){
   const included=new Set(datasetGraph.datasets.map(dataset=>dataset.id));
   layout.worksheetTabColors=layout.worksheetTabColors.filter(entry=>included.has(entry.datasetId));
   if(!layout.worksheetTabColors.length)delete layout.worksheetTabColors;
  }
  if(args.compatible===true&&includesWorksheetStructure(datasetGraph))
   fail('UNSUPPORTED_WORKSPACE_VERSION','Use the current workspace export to keep row and column edits and their history.');
  onSerialize?.();
  const encoded=await serializeWorkspace({mode,datasetGraph,configuration,dependencies},{signal,onProgress});
  return {...encoded,configuration,datasetCount:datasetGraph?.datasets.length??0};
 }
 function report(staged,configuration){
  return {status:'restored',configuration,datasets:metadata(staged),activePin:staged.activeId?
   {datasetId:staged.activeId,version:staged.activeVersion}:null,...(configuration.results?.ledgerIncomplete?{finalTestRecordIncomplete:true}:{})};
 }
 function replaced(action,result){
  lastReplacement={action,...result,generation:++replacementGeneration};
  return lastReplacement;
 }
 function confirm(args){
  if(args.confirmed!==true)fail('WORKSPACE_CONFIRMATION_REQUIRED','Confirm the requested workspace action');
 }
 function beginCloudTransition(args,signal){
  if(cloudPersistenceEnabled!==true)fail('CLOUD_PERSISTENCE_DISABLED','Cloud workspace transitions are disabled');
  confirm(args);
  const ownerId=verifiedOwner();
  return ()=>{
   if(signal?.aborted)fail('ABORTED','Workspace action cancelled');
   if(owner()!==ownerId)fail('ACCESS_DENIED','Workspace authorization changed during the operation');
  };
 }
 return Object.freeze({close,async dispatch(input,signal,onProgress){
  if(!input||typeof input.action!=='string'||!Object.hasOwn(actions,input.action))
   fail('INVALID_WORKSPACE_REQUEST','Choose a supported workspace action');
  fields(input,['action',...actions[input.action]]);
  if(signal?.aborted)fail('ABORTED','Workspace action cancelled');
  const {action,...args}=input;
  if(Object.hasOwn(localMethods,action)){
   const storage=adapter(),method=localMethods[action];
   return storage[method](action==='localEnable'||action==='localList'||action==='localHistory'||action==='localEstimate'?args:{...args,signal});
  }
  if(Object.hasOwn(pendingMethods,action)){
   const assertCurrent=beginCloudTransition(args,signal);
   const {confirmed,...request}=args;
   const track=({phase,completed,total})=>{
    const writing=phase==='writing';
    const units=action==='cloudPendingWrite'?500:1000;
    onProgress?.((writing?500:0)+Math.ceil(units*completed/total),1000);
   };
   const result=await adapter()[pendingMethods[action]]({...request,signal,onProgress:track});
   if(action==='cloudPendingRead')assertCurrent();
   return result;
  }
  switch(action){
   case 'finalTestRecord':{
    // For a page that is about to add ML results: its own record goes in, and the record that a save needs comes out. Nothing is changed.
    const addition=resultAddition();
    if(!addition)fail('INVALID_WORKSPACE_REQUEST','Choose a supported workspace action');
    verifiedOwner();
    const {ledger,incomplete}=withKnown(addition,addition.recordFrom(args));
    return {ledger,incomplete};
   }
   case 'recoveryState':
    return {replacement:lastReplacement,consent:(await adapter().estimate()).consent};
   case 'new':{
    confirm(args);
    const staged=stage();
    if(signal?.aborted)fail('ABORTED','Workspace action cancelled');
    close();
    replace(staged);if(resultAddition())known().open=null;return replaced('new',report(staged,validateConfiguration(null,staged)));
   }
   case 'localDisable':
   case 'localWithdraw':
    if(local)await local.withdrawConsent();
    return {status:'disabled'};
   case 'localSave':{
    const storage=adapter();
    if(!(await storage.estimate()).consent)
     fail('LOCAL_WORKSPACE_CONSENT_REQUIRED','Explicit consent is required for local workspace storage');
    const emit=completed=>onProgress?.(completed,WORKSPACE_SAVE_TOTAL);
    const scale=(start,end,completed,total)=>start+Math.floor((end-start-1)*completed/Math.max(1,total));
    const frozen=await snapshot({configuration:args.configuration},signal,(completed,total)=>
     emit(scale(savePhase.serializing,savePhase.validating,completed,total)),()=>emit(savePhase.serializing));
    const saved=await storage.save({id:args.id,name:args.name,expectedRevision:args.expectedRevision,requestId:args.requestId,
     datasetCount:frozen.datasetCount,payload:frozen.blob,signal,onProgress:({phase,completed,total})=>{
      if(phase==='validating')emit(scale(savePhase.validating,savePhase.writing,completed,total));
      if(phase==='writing')emit(scale(savePhase.writing,savePhase.committing,completed,total));
      if(phase==='committing')emit(savePhase.committing);
     }});
    remember(frozen.configuration);
    emit(WORKSPACE_SAVE_TOTAL);
    return saved;
   }
   case 'localRestore':{
    confirm(args);
    const storage=adapter(),stored=await storage.get({id:args.id,revision:args.revision,signal});
    const {staged,configuration:saved}=await validateWorkspaceSnapshot(stored.payload,{stage,registry,signal,onProgress,requiredMode:'complete'});
    const configuration=continued(saved,staged,await laterRecords(storage,stored,signal));
    replace(staged);remember(configuration);
    return replaced('localRestore',{...report(staged,configuration),workspace:stored.workspace,revision:stored.revision});
   }
   case 'localRead':{
    const assertCurrent=beginCloudTransition(args,signal);
    const {workspace,revision,payload}=await adapter().get({id:args.id,revision:args.revision,signal});
    assertCurrent();
    return {workspace,revision,blob:payload};
   }
   case 'localCopy':{
    const assertCurrent=beginCloudTransition(args,signal);
    const storage=adapter();
    if(!(await storage.estimate()).consent)
     fail('LOCAL_WORKSPACE_CONSENT_REQUIRED','Explicit consent is required for local workspace storage');
    const {staged,configuration,prepared}=await validateWorkspaceSnapshot(args.blob,{stage,registry,signal,onProgress,requiredMode:'complete'});
    // An older ML copy gets what this visit knows now, because a later visit would not know it any more. Any other copy keeps its exact bytes.
    const current=continued(configuration,staged,{later:[]});
    const payload=current===configuration?args.blob:(await serializeWorkspace({mode:prepared.mode,datasetGraph:prepared.datasetGraph,configuration:current,dependencies:prepared.dependencies},{signal})).blob;
    assertCurrent();
    return storage.save({name:args.name,requestId:args.requestId,expectedRevision:null,
     datasetCount:prepared.datasetGraph.datasets.length,payload,signal});
   }
   case 'cloudRestore':{
    const assertCurrent=beginCloudTransition(args,signal);
    if(args.restoreId!==undefined&&(typeof args.restoreId!=='string'||!/^[a-f0-9-]{36}$/.test(args.restoreId)))
     fail('INVALID_WORKSPACE_REQUEST','Cloud restore identifier is invalid');
    const {staged,configuration:saved}=await validateWorkspaceSnapshot(args.blob,{stage,registry,signal,onProgress,requiredMode:'complete'});
    assertCurrent();
    const configuration=continued(saved,staged);
    replace(staged);remember(configuration);return replaced(action,{...report(staged,configuration),...(args.restoreId?{restoreId:args.restoreId}:{})});
   }
   case 'capture':{
    confirm(args);
    const captured=await snapshot(args,signal,onProgress);
    if((args.mode??'complete')==='complete'&&args.compatible!==true)remember(captured.configuration);
    return captured;
   }
   case 'inspectPortable':
   case 'importPortable':{
    if(!portableImportsEnabled)fail('IMPORTS_DISABLED','Portable workspace import is disabled');
    if(action==='importPortable')confirm(args);
    const {staged,configuration,prepared}=await validateWorkspaceSnapshot(args.blob,{stage,registry,signal,onProgress});
    if(action==='inspectPortable')return {status:'validated',mode:prepared.mode,dependencies:prepared.dependencies,
     datasetCount:prepared.datasetGraph?.datasets.length??0,fingerprint:prepared.fingerprint};
    const current=continued(configuration,staged);
    if(prepared.datasetGraph)replace(staged);
    remember(current);
    return replaced(action,report(staged,current));
   }
  }
 }});
}
