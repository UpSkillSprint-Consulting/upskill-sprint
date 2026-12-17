import {DataError,DEFAULT_LIMITS,TYPES} from './dataset.mjs';
import {normalizeConfiguration} from './dataset-configuration.mjs';
import {normalizeSelection} from './source-location.mjs';
import {normalizeDiagnostics,demoDiagnostics,validationReady} from './validation-diagnostics.mjs';

export const IMPORT_STEPS=Object.freeze(['source','location','preview','configure','validate','import','summary']);
export const IMPORT_SOURCES=Object.freeze(['excel','csv','tsv','json','clipboard','manual','sample']);
const locationKinds=Object.freeze({excel:['worksheet','table','named-range','cell-range'],csv:['file'],tsv:['file'],json:['file'],clipboard:['clipboard'],manual:['manual'],sample:['sample']});
const fail=(code,message)=>{throw new DataError(code,message);};
const text=(v,label)=>{if(typeof v!=='string'||!v.trim()||v.length>4096)fail('INVALID_WIZARD_INPUT',label+' must be nonempty text up to 4096 characters');return v.trim();};
const initial=()=>({step:'source',source:null,selection:null,activeLocationId:null,location:null,preview:null,config:null,validation:null,outcome:null});
const freeze=v=>Object.freeze(v);
const keyPattern=/^[A-Za-z0-9_-]{16,128}$/;
const scalar=v=>v===null||typeof v==='boolean'||typeof v==='string'||(typeof v==='number'&&Number.isFinite(v));

// Phase 1.2 controller deliberately contains no file bytes, full datasets,
// parsers, network operations, worker handles or production registration calls.
export function createImportWizard({keyFactory=()=>globalThis.crypto.randomUUID(),liveImports=false}={}){
 // Live imports accept only complete full-scope validation (C13-03); the demo
 // shell keeps demonstration reports and never reaches registration.
 const ready=report=>validationReady(report)&&(!liveImports||report.scope==='full');
 let state=initial(),generation=0,pending=null,closed=false,locked=false;
 const listeners=new Set();
 let drafts=new Map();
 let dirty=false;
 const clean=()=>{if(dirty)fail('WIZARD_DIRTY','Apply or discard changes before leaving this step');};
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const capture=()=>freeze({location:state.location,preview:state.preview,config:state.config,validation:state.validation,outcome:state.outcome});
 const save=()=>{if(state.activeLocationId!==null)drafts.set(state.activeLocationId,capture());};
 const load=id=>{const d=drafts.get(id);if(!d)fail('INVALID_WIZARD_INPUT','Unknown selected location');state.activeLocationId=id;Object.assign(state,d);};
 const blank=location=>freeze({location,preview:null,config:null,validation:null,outcome:null});
 const snapshot=()=>freeze({...state,drafts:freeze([...drafts.values()]),generation,dirty,locked,pending:pending?freeze({kind:pending.kind,generation:pending.generation,locationId:pending.locationId}):null,closed});
 const publish=()=>{save();const s=snapshot();for(const fn of listeners)fn(s);return s;};
 const editable=()=>{if(closed||locked)fail('WIZARD_UNAVAILABLE','Wizard is closed or locked');if(pending)fail('WIZARD_BUSY','A wizard task is pending');};
 const at=step=>{editable();if(state.step!==step)fail('WIZARD_STEP','Action is not available at this step');};
 const clearAfter=step=>{
  const fields={source:['selection','activeLocationId','location','preview','config','validation','outcome'],location:['preview','config','validation','outcome'],preview:['config','validation','outcome'],configure:['validation','outcome']};
  for(const f of fields[step]??[])state[f]=null;
  ++generation;
 };
 const invalidate=()=>{const task=pending;pending=null;++generation;task?.controller.abort();};
 const startTask=kind=>{
  const controller=new AbortController(),task={kind,generation:++generation,locationId:state.activeLocationId,controller};
  pending=task;publish();
  return freeze({kind,generation:task.generation,locationId:task.locationId,signal:controller.signal});
 };
 const accept=(token,kind)=>{
  if(closed||locked||!pending||pending.kind!==kind||token?.generation!==pending.generation||token.signal!==pending.controller.signal||token.locationId!==pending.locationId)return false;
  pending=null;return true;
 };
 function source(kind){
  at('source');if(!IMPORT_SOURCES.includes(kind))fail('INVALID_WIZARD_INPUT','Unsupported import source');
  if(state.source!==kind){state.source=kind;drafts.clear();clearAfter('source');}
  return publish();
 }
 function location(value){
  at('location');if(!state.source||!locationKinds[state.source].includes(value?.kind))fail('INVALID_WIZARD_INPUT','Location is not valid for selected source');
  const next=freeze({kind:value.kind,label:text(value.label,'Location label'),sourceId:text(value.sourceId,'Source reference')});
  if(state.selection)fail('WIZARD_STEP','Use the versioned selection contract for this source');
  dirty=false;
  if(!state.location||!same(next,state.location)){state.location=next;clearAfter('location');}
  return publish();
 }
 function clearLocation(){
  at('location');
  if(!state.location&&!dirty)return;
  dirty=false;
  drafts.clear();
  clearAfter('source');
  publish();
 }
 // Versioned selections are a separate path from the legacy synthetic demo.
 // Retain only drafts with unchanged source fingerprint and descriptor.
 function selectLocations(sourceDescriptor,locations){
  at('location');
  const next=normalizeSelection(sourceDescriptor,locations);
  if(next.source.kind!==state.source)fail('INVALID_WIZARD_INPUT','Source descriptor does not match selected source');
  save();
  const retain=state.selection&&same(state.selection.source,next.source);
  const prior=drafts,previousActive=state.activeLocationId;
  drafts=new Map(next.locations.map(location=>{
   const old=retain?prior.get(location.id):null;
   return [location.id,old&&same(old.location,location)?old:blank(location)];
  }));
  dirty=false;state.selection=next;
  load(drafts.has(previousActive)?previousActive:next.locations[0].id);
  ++generation;return publish();
 }
 function activateLocation(locationId){
  editable();clean();
  if(!['preview','configure','validate','import'].includes(state.step)||!state.selection)fail('WIZARD_STEP','Location switching is unavailable at this step');
  if(!drafts.has(locationId))fail('INVALID_WIZARD_INPUT','Unknown selected location');
  if(locationId===state.activeLocationId)return snapshot();
  save();load(locationId);++generation;return publish();
 }
 function allReady(step){
  if(!state.selection)return true;
  save();
  return [...drafts.values()].every(d=>step==='preview'?!!d.preview:step==='configure'?!!d.config:step==='validate'?ready(d.validation):step==='import'?!liveImports||!!d.outcome:true);
 }
 function beginPreview(){at('preview');if(!state.location)fail('WIZARD_STEP','Select a location first');state.preview=null;clearAfter('preview');return startTask('preview');}
 function completePreview(token,value){
  if(closed||locked||!pending||pending.kind!=='preview'||token?.generation!==pending.generation||token.signal!==pending.controller.signal||token.locationId!==pending.locationId)return false;
  const {rowCount,columnCount,headers,rows}=value??{};
  if(!Number.isSafeInteger(rowCount)||rowCount<0||rowCount>DEFAULT_LIMITS.rows||!Number.isSafeInteger(columnCount)||columnCount<1||columnCount>DEFAULT_LIMITS.columns||rowCount*columnCount>DEFAULT_LIMITS.cells||!Array.isArray(headers)||headers.length!==columnCount||!Array.isArray(rows)||rows.length>Math.min(50,rowCount)||rows.length*columnCount>10000)fail('INVALID_WIZARD_INPUT','Preview dimensions exceed supported bounds');
  if(Array.from(headers).some(x=>typeof x!=='string'||x.length>4096)||Array.from(rows).some(r=>!Array.isArray(r)||r.length!==columnCount||Array.from(r).some(v=>!scalar(v)||(typeof v==='string'&&v.length>4096))))fail('INVALID_WIZARD_INPUT','Invalid preview cells or headers');
  let units=headers.reduce((n,v)=>n+v.length,0);for(const r of rows)for(const v of r)if(typeof v==='string')units+=v.length;
  if(units>100000)fail('INVALID_WIZARD_INPUT','Preview text exceeds display budget');
  const preview=freeze({rowCount,columnCount,headers:freeze([...headers]),rows:freeze(rows.map(r=>freeze([...r])))});
  accept(token,'preview');state.preview=preview;publish();return true;
 }
 function configure(value){
  at('configure');
  if(!state.preview)fail('WIZARD_STEP','Preview is required');
  let next;
  if(value?.version!==undefined)next=normalizeConfiguration(value,state.preview);
  else {
   if(typeof value?.hasHeaders!=='boolean'||!Array.isArray(value.columnTypes)||value.columnTypes.length!==state.preview.columnCount||Array.from(value.columnTypes).some(t=>!TYPES.includes(t)))fail('INVALID_WIZARD_INPUT','Invalid header or column type settings');
   next=freeze({name:text(value.name,'Dataset name'),hasHeaders:value.hasHeaders,columnTypes:freeze([...value.columnTypes])});
  }
  dirty=false;
  if(JSON.stringify(next)!==JSON.stringify(state.config)){state.config=next;clearAfter('configure');}
  return publish();
 }
 function beginValidation(){at('validate');if(!state.config)fail('WIZARD_STEP','Configure the dataset first');state.validation=null;state.outcome=null;return startTask('validate');}
 function completeValidation(token,value){
  if(closed||locked||!pending||pending.kind!=='validate'||token?.generation!==pending.generation||token.signal!==pending.controller.signal||token.locationId!==pending.locationId)return false;
  const context={locationId:state.activeLocationId,rowCount:state.preview.rowCount,columnCount:state.preview.columnCount};
  if(liveImports&&value?.version===undefined)fail('INVALID_WIZARD_INPUT','Live imports require a full validation report');
  const validation=value?.version===undefined?demoDiagnostics(value,context):normalizeDiagnostics(value,context);
  accept(token,'validate');state.validation=validation;publish();return true;
 }
 // Import outcome is recorded only from a confirmed workspace registration.
 function beginImport(){at('import');if(!liveImports)fail('WIZARD_STEP','Registration is disabled');if(!ready(state.validation))fail('WIZARD_STEP','Validate the dataset first');if(state.outcome)fail('WIZARD_STEP','This dataset has already been imported');return startTask('import');}
 function completeImport(token,value){
  if(!accept(token,'import'))return false;
  const {datasetId,name,version,rowCount,columnCount}=value??{};
  if(typeof datasetId!=='string'||!datasetId||datasetId.length>4096||typeof name!=='string'||!Number.isSafeInteger(version)||version<1||!Number.isSafeInteger(rowCount)||rowCount<0||!Number.isSafeInteger(columnCount)||columnCount<1)fail('INVALID_WIZARD_INPUT','Invalid import outcome');
  state.outcome=freeze({datasetId,name,version,rowCount,columnCount});publish();return true;
 }
 function acknowledgeWarnings(){
  at('validate');
  if(!state.validation?.complete||state.validation.errors!==0||state.validation.warnings===0)fail('WIZARD_STEP','No eligible validation warnings to acknowledge');
  state.validation=freeze({...state.validation,warningsAcknowledged:true});return publish();
 }
 function markDirty(){editable();if(!['location','configure'].includes(state.step))fail('WIZARD_STEP','No editable form at this step');dirty=true;return snapshot();}
 function discardChanges(){editable();dirty=false;return publish();}
 function next(){
  editable();clean();const step=state.step;
  if(step==='source'&&!state.source||step==='location'&&!state.location||step==='preview'&&!state.preview||step==='configure'&&!state.config||step==='validate'&&!ready(state.validation))fail('WIZARD_STEP','Complete the current step before continuing');
  if(!allReady(step))fail('WIZARD_STEP','Complete this step for every selected location');
  if(step==='summary'||step==='import'&&!liveImports)fail('WIZARD_STEP','Registration is disabled in Phase 1.2');
  if(step==='import'&&!state.outcome)fail('WIZARD_STEP','Import every selected dataset before continuing');
  state.step=IMPORT_STEPS[IMPORT_STEPS.indexOf(step)+1];return publish();
 }
 function back(){editable();clean();const i=IMPORT_STEPS.indexOf(state.step);if(i===0||state.step==='summary')fail('WIZARD_STEP','Cannot go back');state.step=IMPORT_STEPS[i-1];return publish();}
 function cancelTask(){if(!pending)return false;invalidate();publish();return true;}
 function restart(){editable();clean();state=initial();drafts.clear();++generation;return publish();}
 function lock(){if(closed)return snapshot();invalidate();dirty=false;locked=true;state=initial();drafts.clear();return publish();}
 function unlock(){if(closed)fail('WIZARD_UNAVAILABLE','Wizard is closed');locked=false;return publish();}
 function dispose(){if(closed)return;invalidate();dirty=false;closed=true;locked=true;state=initial();drafts.clear();publish();listeners.clear();}
 // Stable registration identity is reserved only on explicit future activation,
 // not exposed by any current UI action.
 function newRegistrationKey(){editable();const key=keyFactory();if(typeof key!=='string'||!keyPattern.test(key)||/[^A-Za-z0-9_-]/.test(key))fail('INVALID_REGISTRATION_KEY','Invalid generated registration key');return key;}
 return freeze({getState:snapshot,subscribe(fn){if(closed)fail('WIZARD_UNAVAILABLE','Wizard is closed');if(typeof fn!=='function')fail('INVALID_WIZARD_INPUT','Listener must be a function');listeners.add(fn);return ()=>listeners.delete(fn);},source,location,clearLocation,selectLocations,activateLocation,beginPreview,completePreview,configure,beginValidation,completeValidation,acknowledgeWarnings,beginImport,completeImport,markDirty,discardChanges,next,back,cancelTask,restart,lock,unlock,dispose,newRegistrationKey,importsEnabled:liveImports});
}
