import {
 describeImportFile,discoveryNotes,exceedsLimits,fileSourceType,importLocations,
 previewFromDiscovery,reportToDiagnostics,safeText,suggestColumnTypes
} from './import-wizard-live.mjs';

function quickLocation(source){
 const locations=importLocations(source);
 if(locations.length===1)return locations[0];
 if(locations.length!==2||source.kind!=='excel')return null;
 const sheet=locations.find(location=>location.kind==='worksheet');
 const table=locations.find(location=>location.kind==='table');
 if(!sheet||!table||sheet.sheet.id!==table.sheet.id)return null;
 const details=source.discovery.details;
 const sheetRange=details?.[sheet.id]?.usedRange,tableRange=details?.[table.id]?.address;
 // A single table covering the entire sheet is the same data as the sheet.
 const bounds=['firstRow','lastRow','firstColumn','lastColumn'];
 return sheetRange&&tableRange&&bounds.every(key=>Number.isInteger(sheetRange[key])&&sheetRange[key]===tableRange[key])?table:null;
}

// Only file formats offered by the isolated preview are accepted here. The
// worker independently checks the file policy, fingerprint and live role.
export async function quickImportFile(file,type,api,{signal,progress=()=>{}}={}){
 const stage=message=>{progress(message);signal?.throwIfAborted();};
 const options=type.kind==='json'?{hasHeaders:false}:{};
 let loaded;
 try{
  stage('Reading file…');
  const result=await api.discoverSource({blob:file,source:{kind:type.kind},format:type.format,options},{signal});
  signal?.throwIfAborted();
  loaded=describeImportFile({file,...type,options,result});
 }catch(error){
  if(signal?.aborted||!['INVALID_SOURCE_DATA','INVALID_SOURCE_LOCATION','UNSUPPORTED_SOURCE','INVALID_ENCODING'].includes(error?.code))throw error;
  return {message:error.message};
 }

 const discovery=loaded.discovery;
 const review=message=>({loaded,message});
 const location=quickLocation(loaded);
 const detail=discovery.details?.[location?.id];
 if(!location||discovery.selectionRequired||detail?.visibility&&detail.visibility!=='visible'){
  return review('Choose which data to import.');
 }
 // The Excel adapter always includes this informational note.
 const notes=discoveryNotes({...discovery,notes:discovery.notes?.filter(note=>note!=='Formulas are not evaluated; cached values are used')});
 const raw=discovery.previews?.[location.id];
 if(!raw?.rowCount||!raw.rows.length||exceedsLimits(detail)||notes.length||detail?.headerMismatches){
  return review('Review the source before importing.');
 }
 const {preview,headerRow}=previewFromDiscovery(raw,detail);
 const rawRows=raw.headers===null&&headerRow?raw.rows.slice(1):raw.rows;
 const types=suggestColumnTypes(rawRows,preview.columnCount);
 const names=preview.headers.map(name=>name.trim().toLowerCase());
 const delimited=type.kind==='csv'||type.kind==='tsv';
 const inferredHeaders=raw.headers===null&&headerRow||delimited;
 const resemblesData=raw.headers?.some(name=>typeof name==='string'&&name.trim()&&
  (Number.isFinite(Number(name))||/^(?:true|false|\d{4}-\d{2}-\d{2})$/i.test(name.trim())));
 if(!preview.rowCount||!rawRows.length||types.includes('mixed')||types.includes('unknown')||
    new Set(names).size!==names.length||inferredHeaders&&types.every(column=>column==='text')||delimited&&resemblesData){
  return review('Confirm the headers or column types before importing.');
 }
 const configuration={
  version:1,name:safeText(file.name).slice(0,255),hasHeaders:headerRow,
  columns:preview.headers.map((name,index)=>({id:'c'+(index+1),name,type:types[index]}))
 };
 const args={blob:file,source:loaded.descriptor,format:type.format,location,options,configuration,preview,filename:file.name};
 stage('Validating every row…');
 let report;
 try{report=await api.validateSource(args,{signal});}
 catch(error){
  if(signal?.aborted||!['INVALID_SOURCE_DATA','INVALID_CONFIGURATION'].includes(error?.code))throw error;
  return review(error.message);
 }
 signal?.throwIfAborted();
 const diagnostics=reportToDiagnostics(report,{locationId:location.id,rowCount:preview.rowCount,names:preview.headers});
 if(report.rows!==preview.rowCount||report.invalid||diagnostics.omitted.errors||diagnostics.omitted.warnings||
    diagnostics.entries.some(entry=>entry.severity!=='info')){
  return review('Review the validation findings before importing.');
 }
 stage('Importing worksheet…');
 return api.importSource({...args,registrationKey:crypto.randomUUID()},{signal});
}

export function createQuickImport({document,target,toolbar,api,policy,canImport,onReview,onImported}){
 const panel=document.createElement('div');
 panel.className='pp-quick-import';
 const picker=document.createElement('input');
 picker.type='file';picker.accept='.csv,.tsv,.tab,.xlsx,.xlsm,.json';picker.hidden=true;
 const choose=document.createElement('button');
 choose.type='button';choose.textContent='Choose data file';
 const cancel=document.createElement('button');
 cancel.type='button';cancel.textContent='Cancel import';cancel.hidden=true;
 const status=document.createElement('span');
 status.setAttribute('role','status');
 panel.append(choose,cancel,picker,status);
 toolbar.append(panel);

 let ready=false,active;
 const idle='Drop a data file here to import.';
 const say=message=>{status.textContent=message;};
 const available=()=>ready&&!target.closest('[inert]');
 async function receive(files){
  if(!available()||active)return;
  if(!canImport()){say('Finish the current workspace edit before importing.');return;}
  if(files.length!==1){say('Choose one data file at a time.');return;}
  const file=files[0],type=fileSourceType(file.name);
  if(!type||!policy.kinds.includes(type.kind)){say('Choose a CSV, TSV, Excel (.xlsx or .xlsm), or JSON file.');return;}
  if(!file.size){say('This file is empty. Choose a file that contains data.');return;}
  if(file.size>policy.maxSourceBytes){say('This file exceeds '+policy.maxSourceBytes/1048576+' MiB. Choose a smaller file.');return;}
  const controller=new AbortController();
  active=controller;choose.disabled=true;cancel.hidden=false;
  const current=()=>active===controller&&available();
  try{
   const result=await quickImportFile(file,type,api,{signal:controller.signal,progress:message=>{
    if(!current()||!canImport())throw new Error('Finish the current workspace edit before importing.');
    say(message);
   }});
   if(!current())return;
   if(result.dataset){
    say('Imported '+safeText(result.dataset.name)+' · '+result.dataset.rowCount+' rows × '+result.dataset.columnCount+' columns.');
    if(canImport())onImported(result.dataset);
   }else if(onReview(file,type,result.loaded,result.message))say('Continue in the import wizard.');
   else say('Finish the open import wizard, then try your file again.');
  }catch(error){
   if(current())say(controller.signal.aborted?'Import cancelled.':error.message??'Import failed.');
  }finally{
   if(active===controller){
    active=null;choose.disabled=false;cancel.hidden=true;
    if(document.activeElement===cancel)choose.focus();
   }
  }
 }
 choose.addEventListener('click',()=>{if(available()&&!active)picker.click();});
 picker.addEventListener('change',()=>{const files=Array.from(picker.files);picker.value='';void receive(files);});
 cancel.addEventListener('click',()=>active?.abort());
 const fileDrag=event=>Array.from(event.dataTransfer?.types??[]).includes('Files');
 function dragover(event){
  if(!ready||!fileDrag(event))return;
  event.preventDefault();
  event.dataTransfer.dropEffect=available()&&!active?'copy':'none';
  target.classList.toggle('pp-quick-import-hover',available()&&!active);
 }
 function leave(event){
  if(!event.relatedTarget?.nodeType||!target.contains(event.relatedTarget))target.classList.remove('pp-quick-import-hover');
 }
 function drop(event){
  if(!ready||!fileDrag(event))return;
  event.preventDefault();
  target.classList.remove('pp-quick-import-hover');
  void receive(Array.from(event.dataTransfer.files));
 }
 target.addEventListener('dragover',dragover);
 target.addEventListener('dragleave',leave);
 target.addEventListener('drop',drop);
 panel.hidden=true;
 return Object.freeze({
  show(state){
   const next=state==='ready';
   if(ready===next)return;
   ready=next;panel.hidden=!ready;
   if(ready){say(idle);return;}
   active?.abort();active=null;choose.disabled=false;cancel.hidden=true;
   target.classList.remove('pp-quick-import-hover');say('');
  },
  dispose(){
   ready=false;active?.abort();active=null;
   target.removeEventListener('dragover',dragover);target.removeEventListener('dragleave',leave);target.removeEventListener('drop',drop);
   target.classList.remove('pp-quick-import-hover');panel.remove();
  }
 });
}
