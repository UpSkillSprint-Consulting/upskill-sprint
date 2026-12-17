import {
 describeImportFile,discoveryNotes,displayCell,exceedsLimits,fileSourceType,importLocations,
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
export async function quickImportFile(file,type,api,{signal,progress=()=>{},ask}={}){
 const stage=message=>{progress(message);signal?.throwIfAborted();};
 let options=type.kind==='json'?{hasHeaders:false}:{};
 const discover=async options=>{
  stage('Reading file…');
  const result=await api.discoverSource({blob:file,source:{kind:type.kind},format:type.format,options},{signal});
  signal?.throwIfAborted();
  return result;
 };
 let loaded;
 try{
  const result=await discover(options);
  loaded=describeImportFile({file,...type,options,result});
 }catch(error){
  if(signal?.aborted||!['INVALID_SOURCE_DATA','INVALID_SOURCE_LOCATION','UNSUPPORTED_SOURCE','INVALID_ENCODING'].includes(error?.code))throw error;
  return {message:error.message};
 }

 const discovery=loaded.discovery;
 const review=message=>({loaded,message});
 const delimited=type.kind==='csv'||type.kind==='tsv';
 const {emptyHeaderIndices,duplicateHeaderIndices,...sourceDiagnostics}=discovery.diagnostics??{};
 // The Excel adapter always includes the formula notice, even for plain values.
 const notes=discoveryNotes({
  diagnostics:sourceDiagnostics,
  notes:discovery.notes?.filter(note=>note!=='Formulas are not evaluated; cached values are used')
 });
 if(notes.length)return review('Review the source before importing.');
 if(discovery.selectionRequired)return review('Choose which data to import.');

 let location=quickLocation(loaded);
 if(!location&&type.kind==='excel'&&ask){
  const sheets=importLocations(loaded).filter(sheet=>{
   const detail=discovery.details?.[sheet.id],raw=discovery.previews?.[sheet.id];
   return sheet.kind==='worksheet'&&detail?.visibility==='visible'&&raw?.rowCount>0&&!exceedsLimits(detail);
  });
  if(sheets.length){
   const id=await ask({kind:'sheet',options:sheets.map(sheet=>({id:sheet.id,label:sheet.label}))},signal);
   signal?.throwIfAborted();
   location=sheets.find(sheet=>sheet.id===id);
   if(location)loaded.selectedLocationId=location.id;
  }
 }
 const detail=discovery.details?.[location?.id];
 if(!location||detail?.visibility&&detail.visibility!=='visible')return review('Choose which data to import.');
 let raw=discovery.previews?.[location.id];
 if(!raw||(!raw.rows.length&&!raw.headers)||exceedsLimits(detail)||detail?.headerMismatches){
  return review('Review the source before importing.');
 }
 let {preview,headerRow}=previewFromDiscovery(raw,detail);
 let rawRows=raw.headers===null&&headerRow?raw.rows.slice(1):raw.rows;
 let types=suggestColumnTypes(rawRows,preview.columnCount);
 const inferredHeaders=(raw.headers===null&&headerRow)||delimited;
 const candidateHeaders=raw.headers??(headerRow?raw.rows[0]:null);
 const resemblesData=candidateHeaders?.some(name=>typeof name==='string'&&name.trim()&&
  (Number.isFinite(Number(name))||/^(?:true|false|\d{4}-\d{2}-\d{2})$/i.test(name.trim())));
 const unnamedOrDuplicate=emptyHeaderIndices?.length||duplicateHeaderIndices?.length;
 const ambiguous=inferredHeaders&&(resemblesData||types.every(column=>column==='text'))||
  delimited&&(unnamedOrDuplicate||!raw.rowCount);
 if(ambiguous&&ask){
  const sample=(raw.headers?[raw.headers,...raw.rows]:raw.rows).slice(0,2)
   .map(row=>row.slice(0,6).map(cell=>String(displayCell(cell)??'').slice(0,80)));
  const hasHeaders=await ask({kind:'headers',sample},signal);
  signal?.throwIfAborted();
  if(typeof hasHeaders!=='boolean')return review('Confirm the headers or column types before importing.');
  if(!hasHeaders){
   if(delimited){
    options={...options,hasHeaders:false};
    const result=await discover(options);
    if(result.fingerprint.size!==loaded.descriptor.fingerprint.size||result.fingerprint.sha256!==loaded.descriptor.fingerprint.sha256){
     throw new Error('The file changed while it was open. Select it again to import.');
    }
    raw=result.discovery.previews[location.id];
    loaded={...loaded,discovery:result.discovery,options};
   }
   loaded.inferHeaders=false;
   ({preview,headerRow}=previewFromDiscovery(raw,detail,{inferHeaders:false}));
   rawRows=raw.rows;
   types=suggestColumnTypes(rawRows,preview.columnCount);
  }
 }else if(ambiguous)return review('Confirm the headers or column types before importing.');

 const names=preview.headers.map(name=>name.trim().toLowerCase());
 if(!preview.rowCount||!rawRows.length||types.includes('mixed')||types.includes('unknown')||
    new Set(names).size!==names.length||headerRow&&unnamedOrDuplicate){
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

export function createQuickImport({document,target,toolbar,welcomeButton,api,policy,canImport,onReview,onImported}){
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
 function setBusy(busy){
  choose.disabled=busy;
  if(welcomeButton)welcomeButton.disabled=busy;
  cancel.hidden=!busy;
 }
 function ask(question,signal){
  signal.throwIfAborted();
  const group=document.createElement('fieldset');
  group.className='pp-quick-import-prompt';
  const legend=document.createElement('legend');
  legend.textContent=question.kind==='sheet'?'Choose an Excel sheet':'Does the first row contain column headers?';
  group.append(legend);
  say('');
  return new Promise((resolve,reject)=>{
   function clean(){
    const hadFocus=group.contains(document.activeElement);
    signal.removeEventListener('abort',abort);
    group.remove();
    if(hadFocus&&!panel.hidden)cancel.focus();
   }
   function abort(){clean();reject(signal.reason);}
   function answer(value){clean();resolve(value);}
   function button(text,onClick){
    const control=document.createElement('button');
    control.type='button';control.textContent=text;
    control.addEventListener('click',onClick);
    group.append(control);
    return control;
   }
   let focus;
   if(question.kind==='sheet'){
    const select=document.createElement('select');
    select.setAttribute('aria-label','Excel sheet');
    const {Option}=document.defaultView;
    select.append(new Option('Select a sheet',''));
    for(const {id,label} of question.options)select.append(new Option(safeText(label),id));
    group.append(select);
    const next=button('Import this sheet',()=>{if(select.value)answer(select.value);});
    next.disabled=true;
    select.addEventListener('change',()=>{next.disabled=!select.value;});
    focus=select;
   }else{
    const table=document.createElement('table');
    table.setAttribute('aria-label','First rows in the file');
    for(const [index,row] of question.sample.entries()){
     const line=table.insertRow();
     const label=document.createElement('th');
     label.scope='row';label.textContent='Row '+(index+1);line.append(label);
     for(const value of row)line.insertCell().textContent=value;
    }
    group.append(table);
    focus=button('Use first row as headers',()=>answer(true));
    button('Keep first row as data',()=>answer(false));
   }
   button('Open import wizard',()=>answer(undefined));
   signal.addEventListener('abort',abort,{once:true});
   panel.append(group);
   focus.focus();
  });
 }
 async function receive(files){
  if(!available()||active)return;
  if(!canImport()){say('Finish the current workspace edit before importing.');return;}
  if(files.length!==1){say('Choose one data file at a time.');return;}
  const file=files[0],type=fileSourceType(file.name);
  if(!type||!policy.kinds.includes(type.kind)){say('Choose a CSV, TSV, Excel (.xlsx or .xlsm), or JSON file.');return;}
  if(!file.size){say('This file is empty. Choose a file that contains data.');return;}
  if(file.size>policy.maxSourceBytes){say('This file exceeds '+policy.maxSourceBytes/1048576+' MiB. Choose a smaller file.');return;}
  const controller=new AbortController();
  active=controller;setBusy(true);
  const current=()=>active===controller&&available();
  const ensureCurrent=()=>{
   if(!current()||!canImport())throw new Error('Finish the current workspace edit before importing.');
  };
  try{
   const result=await quickImportFile(file,type,api,{
    signal:controller.signal,
    ask(question,signal){ensureCurrent();return ask(question,signal);},
    progress(message){ensureCurrent();say(message);}
   });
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
    active=null;setBusy(false);
    if(document.activeElement===cancel)choose.focus();
   }
  }
 }
 function openPicker(){
  if(!available()||active)return;
  if(canImport())picker.click();
  else say('Finish the current workspace edit before importing.');
 }
 choose.addEventListener('click',openPicker);
 welcomeButton?.addEventListener('click',openPicker);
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
   if(welcomeButton)welcomeButton.hidden=!ready;
   if(ready){say(idle);return;}
   active?.abort();active=null;setBusy(false);
   target.classList.remove('pp-quick-import-hover');say('');
  },
  dispose(){
   ready=false;active?.abort();active=null;
   if(welcomeButton){welcomeButton.hidden=true;welcomeButton.removeEventListener('click',openPicker);}
   target.removeEventListener('dragover',dragover);target.removeEventListener('dragleave',leave);target.removeEventListener('drop',drop);
   target.classList.remove('pp-quick-import-hover');panel.remove();
  }
 });
}
