import {DataError,DEFAULT_LIMITS,TYPES} from './dataset.mjs';

export const IMPORT_STEPS=Object.freeze(['source','location','preview','configure','validate','import','summary']);
export const IMPORT_SOURCES=Object.freeze(['excel','csv','tsv','json','clipboard','manual','sample']);
const locationKinds=Object.freeze({excel:['worksheet','table','named-range','cell-range'],csv:['file'],tsv:['file'],json:['file'],clipboard:['clipboard'],manual:['manual'],sample:['sample']});
const fail=(code,message)=>{throw new DataError(code,message);};
const text=(v,label)=>{if(typeof v!=='string'||!v.trim()||v.length>4096)fail('INVALID_WIZARD_INPUT',label+' must be nonempty text up to 4096 characters');return v.trim();};
const initial=()=>({step:'source',source:null,location:null,preview:null,config:null,validation:null,outcome:null});
const freeze=v=>Object.freeze(v);
const keyPattern=/^[A-Za-z0-9_-]{16,128}$/;
const scalar=v=>v===null||typeof v==='boolean'||typeof v==='string'||(typeof v==='number'&&Number.isFinite(v));

// Phase 1.2 controller deliberately contains no file bytes, full datasets,
// parsers, network operations, worker handles or production registration calls.
export function createImportWizard({keyFactory=()=>globalThis.crypto.randomUUID()}={}){
 let state=initial(),generation=0,pending=null,closed=false,locked=false;
 const listeners=new Set();
 const snapshot=()=>freeze({...state,generation,locked,pending:pending?freeze({kind:pending.kind,generation:pending.generation}):null,closed});
 const publish=()=>{const s=snapshot();for(const fn of listeners)fn(s);return s;};
 const editable=()=>{if(closed||locked)fail('WIZARD_UNAVAILABLE','Wizard is closed or locked');if(pending)fail('WIZARD_BUSY','A wizard task is pending');};
 const at=step=>{editable();if(state.step!==step)fail('WIZARD_STEP','Action is not available at this step');};
 const clearAfter=step=>{
  const fields={source:['location','preview','config','validation','outcome'],location:['preview','config','validation','outcome'],preview:['config','validation','outcome'],configure:['validation','outcome']};
  for(const f of fields[step]??[])state[f]=null;
  ++generation;
 };
 const invalidate=()=>{const task=pending;pending=null;++generation;task?.controller.abort();};
 const startTask=kind=>{
  const controller=new AbortController(),task={kind,generation:++generation,controller};
  pending=task;publish();
  return freeze({kind,generation:task.generation,signal:controller.signal});
 };
 const accept=(token,kind)=>{
  if(closed||locked||!pending||pending.kind!==kind||token?.generation!==pending.generation||token.signal!==pending.controller.signal)return false;
  pending=null;return true;
 };
 function source(kind){
  at('source');if(!IMPORT_SOURCES.includes(kind))fail('INVALID_WIZARD_INPUT','Unsupported import source');
  if(state.source!==kind){state.source=kind;clearAfter('source');}
  return publish();
 }
 function location(value){
  at('location');if(!state.source||!locationKinds[state.source].includes(value?.kind))fail('INVALID_WIZARD_INPUT','Location is not valid for selected source');
  const next=freeze({kind:value.kind,label:text(value.label,'Location label'),sourceId:text(value.sourceId,'Source reference')});
  if(!state.location||Object.keys(next).some(k=>next[k]!==state.location[k])){state.location=next;clearAfter('location');}
  return publish();
 }
 function beginPreview(){at('preview');if(!state.location)fail('WIZARD_STEP','Select a location first');state.preview=null;clearAfter('preview');return startTask('preview');}
 function completePreview(token,value){
  if(closed||locked||!pending||pending.kind!=='preview'||token?.generation!==pending.generation||token.signal!==pending.controller.signal)return false;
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
  if(typeof value?.hasHeaders!=='boolean'||!Array.isArray(value.columnTypes)||value.columnTypes.length!==state.preview.columnCount||Array.from(value.columnTypes).some(t=>!TYPES.includes(t)))fail('INVALID_WIZARD_INPUT','Invalid header or column type settings');
  const next=freeze({name:text(value.name,'Dataset name'),hasHeaders:value.hasHeaders,columnTypes:freeze([...value.columnTypes])});
  if(JSON.stringify(next)!==JSON.stringify(state.config)){state.config=next;clearAfter('configure');}
  return publish();
 }
 function beginValidation(){at('validate');if(!state.config)fail('WIZARD_STEP','Configure the dataset first');state.validation=null;state.outcome=null;return startTask('validate');}
 function completeValidation(token,value){
  if(closed||locked||!pending||pending.kind!=='validate'||token?.generation!==pending.generation||token.signal!==pending.controller.signal)return false;
  if(!Number.isSafeInteger(value?.errors)||value.errors<0||!Number.isSafeInteger(value?.warnings)||value.warnings<0)fail('INVALID_WIZARD_INPUT','Invalid validation counts');
  const validation=freeze({errors:value.errors,warnings:value.warnings});
  accept(token,'validate');state.validation=validation;publish();return true;
 }
 function next(){
  editable();const step=state.step;
  if(step==='source'&&!state.source||step==='location'&&!state.location||step==='preview'&&!state.preview||step==='configure'&&!state.config||step==='validate'&&(!state.validation||state.validation.errors!==0))fail('WIZARD_STEP','Complete the current step before continuing');
  if(step==='import'||step==='summary')fail('WIZARD_STEP','Registration is disabled in Phase 1.2');
  state.step=IMPORT_STEPS[IMPORT_STEPS.indexOf(step)+1];return publish();
 }
 function back(){editable();const i=IMPORT_STEPS.indexOf(state.step);if(i===0||state.step==='summary')fail('WIZARD_STEP','Cannot go back');state.step=IMPORT_STEPS[i-1];return publish();}
 function cancelTask(){if(!pending)return false;invalidate();publish();return true;}
 function restart(){editable();state=initial();++generation;return publish();}
 function lock(){if(closed)return snapshot();invalidate();locked=true;state=initial();return publish();}
 function unlock(){if(closed)fail('WIZARD_UNAVAILABLE','Wizard is closed');locked=false;return publish();}
 function dispose(){if(closed)return;invalidate();closed=true;locked=true;state=initial();publish();listeners.clear();}
 // Stable registration identity is reserved only on explicit future activation,
 // not exposed by any current UI action.
 function newRegistrationKey(){editable();const key=keyFactory();if(typeof key!=='string'||!keyPattern.test(key)||/[^A-Za-z0-9_-]/.test(key))fail('INVALID_REGISTRATION_KEY','Invalid generated registration key');return key;}
 return freeze({getState:snapshot,subscribe(fn){if(typeof fn!=='function')fail('INVALID_WIZARD_INPUT','Listener must be a function');listeners.add(fn);return ()=>listeners.delete(fn);},source,location,beginPreview,completePreview,configure,beginValidation,completeValidation,next,back,cancelTask,restart,lock,unlock,dispose,newRegistrationKey,importsEnabled:false});
}
