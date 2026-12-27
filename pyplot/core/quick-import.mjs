import {TYPED_NUMBER,copiedRows,saveBeforeClicks} from './sheet-size.mjs';
import {
 describeImportFile,discoveryNotes,displayCell,exceedsLimits,fileSourceType,importLocations,isWellFormed,
 previewFromDiscovery,reportToDiagnostics,safeText,suggestColumnTypes
} from './import-source.mjs';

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

// Imports a file in one step when there is nothing to decide. Otherwise returns {message} and the Import data window
// takes over. The worker independently checks the file policy, fingerprint and live role.
export async function quickImportFile(file,type,api,{signal,progress=()=>{},ask,types:chosen=new Map()}={}){
 const stage=message=>{progress(message);signal?.throwIfAborted();};
 const review=message=>({message});
 let options=type.kind==='json'?{hasHeaders:false}:{};
 const discover=async options=>{
  stage('Reading file…');
  const result=await api.discoverSource({blob:file,source:{kind:type.kind},format:type.format,options},{signal});
  signal?.throwIfAborted();
  return result;
 };
 let loaded;
 try{loaded=describeImportFile({file,...type,options,result:await discover(options)});}
 catch(error){
  if(signal?.aborted||!['INVALID_SOURCE_DATA','INVALID_SOURCE_LOCATION','UNSUPPORTED_SOURCE','INVALID_ENCODING'].includes(error?.code))throw error;
  return review(error.message);
 }

 const discovery=loaded.discovery;
 const delimited=type.kind==='csv'||type.kind==='tsv';
 const {emptyHeaderIndices,duplicateHeaderIndices,...sourceDiagnostics}=discovery.diagnostics??{};
 if(discovery.selectionRequired)return review('Choose which data to import.');
 const location=quickLocation(loaded);
 if(!location)return review('Choose which sheets to import.');
 // The Excel adapter always includes the formula notice, even for plain values.
 const notes=discoveryNotes({
  diagnostics:sourceDiagnostics,
  notes:discovery.notes?.filter(note=>note!=='Formulas are not evaluated; cached values are used')
 });
 if(notes.length)return review('Check the file before importing: '+notes.slice(0,3).join('. ')+'.');
 const detail=discovery.details?.[location.id];
 if(detail?.visibility&&detail.visibility!=='visible')return review('Choose which data to import.');
 let raw=discovery.previews?.[location.id];
 if(!raw||(!raw.rows.length&&!raw.headers)||exceedsLimits(detail)||detail?.headerMismatches)return review('Check the file before importing.');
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
 const unclear='Check the column names and types, then choose OK.';
 if(ambiguous&&ask){
  const sample=(raw.headers?[raw.headers,...raw.rows]:raw.rows).slice(0,2)
   .map(row=>row.slice(0,6).map(cell=>String(displayCell(cell)??'').slice(0,80)));
  const hasHeaders=await ask({kind:'headers',sample},signal);
  signal?.throwIfAborted();
  if(typeof hasHeaders!=='boolean')return review(unclear);
  if(!hasHeaders){
   if(delimited){
    options={...options,hasHeaders:false};
    const result=await discover(options);
    if(result.fingerprint.size!==loaded.descriptor.fingerprint.size||result.fingerprint.sha256!==loaded.descriptor.fingerprint.sha256){
     throw new Error('The file changed while it was open. Select it again to import.');
    }
    raw=result.discovery.previews[location.id];
   }
   ({preview,headerRow}=previewFromDiscovery(raw,detail,{inferHeaders:false}));
   rawRows=raw.rows;
   types=suggestColumnTypes(rawRows,preview.columnCount);
  }
 }else if(ambiguous)return review(unclear);

 types=types.map((type,index)=>chosen.get(index)??type);
 const names=preview.headers.map(name=>name.trim().toLowerCase());
 if(!preview.rowCount||!rawRows.length||types.some((type,index)=>!chosen.has(index)&&['mixed','unknown'].includes(type))||
    new Set(names).size!==names.length||headerRow&&unnamedOrDuplicate){
  return review(unclear);
 }
 const configuration={
  version:1,name:safeText(file.name).slice(0,255),hasHeaders:headerRow,
  columns:preview.headers.map((name,index)=>({id:'c'+(index+1),name,type:types[index]}))
 };
 const args={blob:file,source:loaded.descriptor,format:type.format,location,options,configuration,preview,filename:file.name};
 stage('Checking every row…');
 let report;
 try{report=await api.validateSource(args,{signal});}
 catch(error){
  if(signal?.aborted||!['INVALID_SOURCE_DATA','INVALID_CONFIGURATION'].includes(error?.code))throw error;
  return review(error.message);
 }
 signal?.throwIfAborted();
 const diagnostics=reportToDiagnostics(report,{locationId:location.id,rowCount:preview.rowCount,names:preview.headers});
 const problem=diagnostics.entries.find(entry=>entry.severity!=='info');
 if(report.rows!==preview.rowCount||report.invalid||problem||diagnostics.omitted.errors||diagnostics.omitted.warnings){
  return review((problem?problem.message+'. ':'')+unclear);
 }
 stage('Importing worksheet…');
 return api.importSource({...args,registrationKey:crypto.randomUUID()},{signal});
}

// Cells typed into the empty sheet become a worksheet. Their types come from every value, so nothing is refused. A type
// the person chose is then applied the same way as in the worksheet, where values that do not fit are kept and counted.
export async function importDraft({names,types,rows},name,api,{signal}={}){
 const typed=suggestColumnTypes(rows.map(row=>row.map(value=>value===''?null:value)),names.length);
 const quote=value=>/["\t\r\n]/.test(value)?'"'+value.replaceAll('"','""')+'"':value;
 const blob=new Blob([[names,...rows].map(row=>row.map(quote).join('\t')).join('\n')+'\n'],{type:'text/plain'});
 const options={hasHeaders:true},type={kind:'tsv',format:'tsv'};
 const loaded=describeImportFile({file:new File([blob],name),...type,options,
  result:await api.discoverSource({blob,source:{kind:type.kind},format:type.format,options},{signal})});
 const [location]=importLocations(loaded);
 const configuration={version:1,name,hasHeaders:true,
  columns:names.map((column,index)=>({id:'c'+(index+1),name:column,type:types[index]==='text'?'text':typed[index]}))};
 let {dataset}=await api.importSource({blob,source:loaded.descriptor,format:type.format,location,options,configuration,
  preview:{rowCount:rows.length,columnCount:names.length,headers:names,rows:[]},filename:name,registrationKey:crypto.randomUUID()},{signal});
 for(const [index,chosen] of types.entries()){
  const now=typed[index]==='integer'?'number':typed[index];
  if(!chosen||chosen==='text'||chosen===now)continue;
  dataset=await api.explorerOverride({datasetId:dataset.id,version:dataset.version,columnId:dataset.columns[index].id,type:chosen},{signal});
 }
 return dataset;
}

// The same without the file importer, which only runs on the public site. The cells are registered as they were typed.
export async function registerDraft({names,types,rows},name,api,{signal}={}){
 const typed=suggestColumnTypes(rows.map(row=>row.map(value=>value===''?null:value)),names.length);
 const numeric=names.map((_,index)=>types[index]!=='text'&&['number','integer'].includes(typed[index])&&rows.every(row=>!row[index]||TYPED_NUMBER.test(row[index].trim())));
 let dataset=await api.register({name,source:{kind:'manual'},columns:names.map((column,index)=>({name:column,type:numeric[index]?'number':'text'})),
  rows:rows.map(row=>row.map((value,index)=>value===''?null:numeric[index]?Number(value):value))},{registrationKey:crypto.randomUUID(),signal});
 for(const [index,chosen] of types.entries()){
  const wanted=chosen||(numeric[index]||['number','integer','mixed','unknown'].includes(typed[index])?'':typed[index]),now=numeric[index]?'number':'text';
  if(!wanted||wanted===now)continue;
  dataset=await api.explorerOverride({datasetId:dataset.id,version:dataset.version,columnId:dataset.columns[index].id,type:wanted},{signal});
 }
 return dataset;
}

// Copied cells arrive as tab-separated text. Commas separate columns only in plain text that did not come from a
// spreadsheet: a single copied column can hold values such as 1,234 or "Smith, John".
export function pastedSource(text,fromCells=false){
 const data=text.replace(/^(?:[\t ]*\r?\n)+/,'').replace(/(?:\r?\n[\t ]*)+$/,'');
 const lines=data.split(/\r?\n/,50);
 const commas=!fromCells&&!data.includes('\t')&&lines.every(line=>line.includes(','));
 return {text:data,type:commas?{kind:'csv',format:'csv'}:{kind:'tsv',format:'tsv'}};
}

// Excel copies a number as it is displayed, so 1,234.50 or 12% arrives as text. Name those columns.
export function formattedNumberColumns(text,columns){
 const rows=text.split(/\r?\n/,200).slice(1).map(line=>line.split('\t'));
 return columns.filter((column,index)=>{
  if(column.type!=='text')return false;
  const values=rows.map(row=>row[index]?.trim()).filter(Boolean);
  return values.length>0&&values.every(value=>/^[-+(]?[$€£]?\s?-?\d[\d,.\s]*%?\)?$/.test(value))&&values.some(value=>/[,$€£%()]/.test(value));
 }).map(column=>column.name);
}

export function createQuickImport({document,target,toolbar,welcomeButton,toolbarButton,menuButton,pasteButtons=[],blankSheet,revealTarget=()=>{},api,policy,canImport,onReview,onImported,onCommand=()=>{},files:takesFiles=true}){
 const panel=document.createElement('div');
 panel.className='pp-quick-import';
 const picker=document.createElement('input');
 picker.type='file';picker.accept='.csv,.tsv,.tab,.xlsx,.xlsm,.json';picker.hidden=true;
 const cancel=document.createElement('button');
 cancel.type='button';cancel.textContent='Cancel import';cancel.hidden=true;
 const status=document.createElement('span');
 status.setAttribute('role','status');
 panel.append(cancel,picker,status);
 toolbar.append(panel);

 let ready=false,active,pasteBox,pasteTrigger,lastOwner;
 const say=message=>{status.textContent=message;};
 const available=()=>ready&&!target.closest('[inert]');
 function setBusy(busy){
  if(welcomeButton)welcomeButton.disabled=busy;
  if(toolbarButton)toolbarButton.disabled=busy;
  if(menuButton)menuButton.disabled=busy;
  for(const button of pasteButtons)button.disabled=busy;
  cancel.hidden=!busy;
 }
 function ask(question,signal){
  signal.throwIfAborted();
  const group=document.createElement('fieldset');
  group.className='pp-quick-import-prompt';
  const legend=document.createElement('legend');
  legend.textContent='Does the first row contain column headers?';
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
   const table=document.createElement('table');
   table.setAttribute('aria-label','First rows in the file');
   for(const [index,row] of question.sample.entries()){
    const line=table.insertRow();
    const label=document.createElement('th');
    label.scope='row';label.textContent='Row '+(index+1);line.append(label);
    for(const value of row)line.insertCell().textContent=value;
   }
   group.append(table);
   const focus=button('Use first row as headers',()=>answer(true));
   button('Keep first row as data',()=>answer(false));
   button('More import options…',()=>answer(undefined));
   signal.addEventListener('abort',abort,{once:true});
   panel.append(group);
   focus.focus();
  });
 }
 const newName=async()=>{
  const chosen=blankSheet?.name?.();
  if(chosen)return chosen;
  const names=new Set((await api.list()).datasets.map(({name})=>name));
  let number=1;
  while(names.has('Worksheet '+number))number++;
  return 'Worksheet '+number;
 };
 // Turns typed cells into a worksheet. Resolves true when nothing is left waiting in the empty sheet.
 async function useDraft(){
  if(!blankSheet?.hasEntries())return true;
  if(!available()||active)return false;
  if(!canImport()){say('Finish the current workspace edit first.');return false;}
  const draft=blankSheet.draft();
  if(!draft.rows.length){blankSheet.note('Type at least one value below the column names.');return false;}
  const controller=active=new AbortController();setBusy(true);
  try{
   const dataset=await (takesFiles?importDraft:registerDraft)(draft,await newName(),api,{signal:controller.signal});
   if(active!==controller)return false;
   blankSheet.clear();
   say('Created '+safeText(dataset.name)+' · '+dataset.rowCount+(dataset.rowCount===1?' row × ':' rows × ')+dataset.columnCount+(dataset.columnCount===1?' column.':' columns.'));
   await onImported(dataset);
   return true;
  }catch(error){
   if(active===controller)blankSheet.note(controller.signal.aborted?'Cancelled. Your cells are still here.':(error.message??'The cells could not be used.')+' Your cells are still here.');
   return false;
  }finally{if(active===controller){active=null;setBusy(false);}}
 }
 // Choosing a graph, an analysis, Save or Import first turns the typed cells into a worksheet, then goes on.
 const stopSaving=saveBeforeClicks(document,{waiting:()=>available()&&!!blankSheet?.hasEntries(),save:useDraft,
  within:':is(.pp-shell-menubar, .pp-shell-toolbar, .pp-shell-welcome) :is(button, summary, a[href])',
  skip:control=>pasteButtons.includes(control)||['View','Help'].includes(control.closest('.pp-shell-menubar > *')?.querySelector('summary')?.textContent.trim())});
 blankSheet?.onUse(()=>void useDraft());
 // A heading command works on a real worksheet, so what was typed becomes one first.
 blankSheet?.onCommand?.(async command=>{if(await useDraft())await onCommand(command);});
 async function receive(files){
  if(!await useDraft())return;
  if(!available()||active)return;
  if(!canImport()){say('Finish the current workspace edit before importing.');return;}
  if(files.length!==1){say('Choose one data file at a time.');return;}
  const file=files[0],type=fileSourceType(file.name);
  if(!type||!policy.kinds.includes(type.kind)){say('Choose a CSV, TSV, Excel (.xlsx or .xlsm), or JSON file.');return;}
  if(!file.size){say('This file is empty. Choose a file that contains data.');return;}
  if(file.size>policy.maxSourceBytes){say('This file exceeds '+policy.maxSourceBytes/1048576+' MiB. Choose a smaller file.');return;}
  await run(()=>file,type);
 }
 async function receivePaste(pasted,fromCells,region){
  if(!available()||active)return;
  if(!canImport()){say('Finish the current workspace edit before importing.');return;}
  if(!pasted.trim()){say('There are no cells to paste. Copy them in Excel first.');return;}
  if(!isWellFormed(pasted)){say('Some copied characters are broken. Copy the cells again.');return;}
  const {text,type}=pastedSource(pasted,fromCells);
  if(!policy.kinds.includes(type.kind)){say('Pasting data is not available here.');return;}
  if(new Blob([text]).size>policy.maxSourceBytes){say('The copied cells exceed '+policy.maxSourceBytes/1048576+' MiB. Copy fewer cells or import the file.');return;}
  closePaste();
  await run(async()=>{
   return new File([text],await newName(),{type:'text/plain'});
  },type,text,region);
 }
 async function run(open,type,pasted,region){
  const controller=new AbortController();
  active=controller;setBusy(true);
  const current=()=>active===controller&&available();
  const ensureCurrent=()=>{
   if(!current()||!canImport())throw new Error('Finish the current workspace edit before importing.');
  };
  const types=pasted&&region?blankSheet.takeTypes():new Map();
  try{
   const file=await open();
   controller.signal.throwIfAborted();
   const result=await quickImportFile(file,type,api,{
    signal:controller.signal,types,
    ask(question,signal){
     ensureCurrent();
     // Where the cells were pasted already answers the header question, as in Minitab.
     if(region&&question.kind==='headers'){
      if(region==='names')return true;
      if(question.sample[0].some(value=>value.trim()&&Number.isFinite(Number(value))))return false;
     }
     return ask(question,signal);
    },
    progress(message){ensureCurrent();say(message);}
   });
   if(!current())return;
   if(result.dataset){
    const formatted=pasted&&type.kind==='tsv'?formattedNumberColumns(pasted,result.dataset.columns??[]):[];
    say('Imported '+safeText(result.dataset.name)+' · '+result.dataset.rowCount+' rows × '+result.dataset.columnCount+' columns.'+
     (formatted.length?' Read as text because of commas or symbols: '+safeText(formatted.slice(0,5).join(', '))+(formatted.length>5?' and '+(formatted.length-5)+' more':'')+
      '. To use them as numbers, set those cells to General in Excel and paste again.':''));
    if(canImport())onImported(result.dataset);
   }else if(onReview(file,type,result.message,types))say('Continue in the Import data window.');
   else say('Finish or cancel the file that is already open, then try again.');
  }catch(error){
   if(current())say(controller.signal.aborted?'Import cancelled.':error.message??'Import failed.');
  }finally{
   if(active===controller){
    active=null;setBusy(false);
    if(document.activeElement===cancel){
     (welcomeButton&&!welcomeButton.closest('[hidden]')?welcomeButton:target).focus();
    }
   }
  }
 }
 function openPicker(){
  if(!available()||active)return;
  if(canImport()){revealTarget();picker.click();}
  else say('Finish the current workspace edit before importing.');
 }
 function closePaste(){
  if(!pasteBox)return;
  const hadFocus=pasteBox.contains(document.activeElement);
  pasteBox.remove();pasteBox=null;
  if(hadFocus)(pasteTrigger&&!pasteTrigger.closest('[hidden]')?pasteTrigger:target).focus();
 }
 const clipboardCells=event=>{
  const html=event.clipboardData?.getData('text/html')??'';
  return {text:event.clipboardData?.getData('text/plain')??'',fromCells:/<table[\s>]/i.test(html)};
 };
 function openPaste(event){
  pasteTrigger=closeMenus(event)??event.currentTarget;
  if(!available()||active)return;
  if(!canImport()){say('Finish the current workspace edit before importing.');return;}
  revealTarget();say('');
  if(!pasteBox){
   const box=pasteBox=document.createElement('fieldset');
   box.className='pp-quick-import-prompt pp-paste-data';
   const legend=document.createElement('legend');legend.textContent='Paste data';
   const help=document.createElement('p');help.id='pp-paste-help';
   help.textContent='Copy cells in Excel, with the header row, and paste them here (Ctrl+V, or ⌘V on a Mac). '+
    'Excel copies numbers as displayed. If you need every decimal, use Quick Import with the file.';
   const area=document.createElement('textarea');
   area.rows=3;area.spellcheck=false;area.setAttribute('aria-label','Cells to import');area.setAttribute('aria-describedby',help.id);
   area.addEventListener('paste',event=>{
    const {text,fromCells}=clipboardCells(event);
    event.preventDefault();
    void receivePaste(text,fromCells);
   });
   const submit=document.createElement('button');submit.type='button';submit.textContent='Import pasted data';submit.disabled=true;
   area.addEventListener('input',()=>{submit.disabled=!area.value.trim();});
   submit.addEventListener('click',()=>void receivePaste(area.value,false));
   const close=document.createElement('button');close.type='button';close.textContent='Close';
   close.addEventListener('click',closePaste);
   box.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closePaste();}});
   box.append(legend,help,area,submit,close);
   panel.append(box);
  }
  pasteBox.querySelector('textarea').focus();
 }
 // Ctrl+V works on the page itself for copied cells. Text boxes, the worksheet and tool windows keep their own paste.
 function pasteOnPage(event){
  if(!available()||active||event.defaultPrevented)return;
  const from=event.target?.closest?event.target:event.target?.parentElement;
  const region=blankSheet?.region(from);
  if(!region&&(!takesFiles||from?.closest('input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="grid"], .pp-shell-worksheet')))return;
  const {text,fromCells}=clipboardCells(event);
  if(!fromCells&&!text.includes('\t')&&!(region&&(text.trim().includes('\n')||blankSheet.hasEntries()&&text.trim())))return;
  event.preventDefault();
  // Cells already typed stay: the copied ones join them at the selected cell.
  if(region&&(!takesFiles||blankSheet.hasEntries())){void copiedRows(text).then(blankSheet.fill);return;}
  revealTarget();
  void receivePaste(text,fromCells,region);
 }
 // Safari sends a paste to a page element only when this event is cancelled.
 function allowPagePaste(event){if(available()&&!active&&blankSheet?.region(event.target))event.preventDefault();}
 document.addEventListener('beforepaste',allowPagePaste);
 for(const button of pasteButtons)button.addEventListener('click',openPaste);
 document.addEventListener('paste',pasteOnPage);
 welcomeButton?.addEventListener('click',openPicker);
 function closeMenus(event){
  let focus;
  for(let menu=event.currentTarget.closest('details');menu;menu=menu.parentElement.closest('details')){
   menu.open=false;
   focus=menu.firstElementChild;
  }
  focus?.focus();
  return focus;
 }
 function openFromToolbar(event){closeMenus(event);openPicker();}
 toolbarButton?.addEventListener('click',openFromToolbar);
 menuButton?.addEventListener('click',openFromToolbar);
 picker.addEventListener('change',()=>{const files=Array.from(picker.files);picker.value='';void receive(files);});
 cancel.addEventListener('click',()=>active?.abort());
 const fileDrag=event=>Array.from(event.dataTransfer?.types??[]).includes('Files');
 function dragover(event){
  if(!ready||!takesFiles||!fileDrag(event))return;
  event.preventDefault();
  event.dataTransfer.dropEffect=available()&&!active?'copy':'none';
  target.classList.toggle('pp-quick-import-hover',available()&&!active);
 }
 function leave(event){
  if(!event.relatedTarget?.nodeType||!target.contains(event.relatedTarget))target.classList.remove('pp-quick-import-hover');
 }
 function drop(event){
  if(!ready||!takesFiles||!fileDrag(event))return;
  event.preventDefault();
  target.classList.remove('pp-quick-import-hover');
  void receive(Array.from(event.dataTransfer.files));
 }
 target.addEventListener('dragover',dragover);
 target.addEventListener('dragleave',leave);
 target.addEventListener('drop',drop);
 panel.hidden=true;
 return Object.freeze({
  announce:say,
  show(state,owner){
   // Typed cells wait through a short lock or a lost connection, but belong to one account.
   if(['denied','signed-out','closed'].includes(state)||state==='ready'&&owner!==lastOwner)blankSheet?.clear();
   if(state==='ready')lastOwner=owner;
   const next=state==='ready';
   if(ready===next)return;
   ready=next;panel.hidden=!ready;
   const files=ready&&takesFiles;
   if(welcomeButton)welcomeButton.hidden=!files;
   if(toolbarButton)toolbarButton.hidden=!files;
   if(menuButton)menuButton.hidden=!files;
   for(const button of pasteButtons)button.hidden=!files;
   blankSheet?.show(ready);
   if(ready)return;
   closePaste();active?.abort();active=null;setBusy(false);
   target.classList.remove('pp-quick-import-hover');say('');
  },
  dispose(){
   ready=false;active?.abort();active=null;pasteBox=null;
   stopSaving();blankSheet?.clear();
   document.removeEventListener('paste',pasteOnPage);document.removeEventListener('beforepaste',allowPagePaste);
   blankSheet?.show(false);
   for(const button of pasteButtons){button.hidden=true;button.removeEventListener('click',openPaste);}
   if(welcomeButton){welcomeButton.hidden=true;welcomeButton.removeEventListener('click',openPicker);}
   if(toolbarButton){toolbarButton.hidden=true;toolbarButton.removeEventListener('click',openFromToolbar);}
   if(menuButton){menuButton.hidden=true;menuButton.removeEventListener('click',openFromToolbar);}
   target.removeEventListener('dragover',dragover);target.removeEventListener('dragleave',leave);target.removeEventListener('drop',drop);
   target.classList.remove('pp-quick-import-hover');panel.remove();
  }
 });
}
