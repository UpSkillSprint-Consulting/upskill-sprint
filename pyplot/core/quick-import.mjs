import {
 describeImportFile,discoveryNotes,displayCell,exceedsLimits,fileSourceType,importLocations,isWellFormed,
 previewFromDiscovery,reportToDiagnostics,safeText,suggestColumnTypes
} from './import-wizard-live.mjs';
import {MAX_SELECTED_LOCATIONS} from './source-location.mjs';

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
 if(notes.length&&type.kind!=='excel')return review('Review the source before importing.');
 if(discovery.selectionRequired)return review('Choose which data to import.');

 const singleLocation=quickLocation(loaded);
 let locations=singleLocation?[singleLocation]:[];
 if(!locations.length&&type.kind==='excel'&&ask){
  const sheets=importLocations(loaded).filter(sheet=>{
   const detail=discovery.details?.[sheet.id],raw=discovery.previews?.[sheet.id];
   return sheet.kind==='worksheet'&&detail?.visibility==='visible'&&raw?.rowCount>0&&!exceedsLimits(detail);
  });
  if(sheets.length){
   const selection=await ask({kind:'sheet',options:sheets.map(sheet=>({id:sheet.id,label:sheet.label}))},signal);
   signal?.throwIfAborted();
   if(selection?.ids?.length){
    const ids=new Set(selection.ids);
    locations=sheets.filter(sheet=>ids.has(sheet.id));
    loaded.selectedLocationIds=locations.map(sheet=>sheet.id);
   }
   if(selection?.review||locations.length>MAX_SELECTED_LOCATIONS)return review('Choose which data to import.');
  }
 }
 // Workbook-wide notices can describe tables or sheets that were not selected.
 // For a batch of worksheets, the per-location validation below is authoritative.
 const worksheetBatch=type.kind==='excel'&&locations.length>1&&locations.every(location=>location.kind==='worksheet');
 if(notes.length&&!worksheetBatch)return review('Review the source before importing.');
 if(!locations.length)return review('Choose which data to import.');
 const prepared=[];
 const issues=[];
 for(const location of locations){
  const result=await prepare(location);
  if(result.reviewRequested||!result.args&&!worksheetBatch)return result;
  if(result.args)prepared.push(result.args);
  if(!result.args||result.warning)issues.push({
   label:location.label,message:result.warning??result.message,canImport:!!result.args
  });
 }
 if(issues.length){
  if(!ask)return review('Review the selected worksheets before importing.');
  const proceed=await ask({kind:'sheet-review',issues,ready:prepared.length},signal);
  signal?.throwIfAborted();
  if(!proceed)return review('Review the selected worksheets before importing.');
 }
 // Check every selected worksheet before registering any. Each registration still checks the live role.
 const imported=[];
 let singleResult;
 for(const args of prepared){
  try{
   stage(prepared.length===1?'Importing worksheet…':'Importing '+args.location.label+' ('+(imported.length+1)+' of '+prepared.length+')…');
   singleResult=await api.importSource({...args,registrationKey:crypto.randomUUID()},{signal});
   imported.push(singleResult.dataset);
  }catch(error){
   if(!imported.length)throw error;
   return {datasets:imported,total:prepared.length,error:signal?.aborted?'Import cancelled.':error.message??'Import failed.'};
  }
 }
 return locations.length===1?singleResult:{datasets:imported,total:locations.length};

 async function prepare(location){
  const detail=discovery.details?.[location.id];
  if(detail?.visibility&&detail.visibility!=='visible')return review('Choose which data to import.');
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
   const hasHeaders=await ask({kind:'headers',sample,sheet:locations.length>1?location.label:undefined},signal);
   signal?.throwIfAborted();
   if(typeof hasHeaders!=='boolean')return {...review('Confirm the headers or column types before importing.'),reviewRequested:true};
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
    if(type.kind==='excel'){
     loaded.inferHeadersByLocation??=new Map();
     loaded.inferHeadersByLocation.set(location.id,false);
    }else loaded.inferHeaders=false;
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
   version:1,name:locations.length>1?safeText(file.name).slice(0,200)+' · '+safeText(location.sheet.name).slice(0,48):safeText(file.name).slice(0,255),hasHeaders:headerRow,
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
  if(report.rows!==preview.rowCount||report.invalid||diagnostics.omitted.errors||
     diagnostics.entries.some(entry=>entry.severity==='error')){
   return review('Review the validation findings before importing.');
  }
  const warnings=diagnostics.entries.filter(entry=>entry.severity==='warning');
  if(warnings.length||diagnostics.omitted.warnings){
   if(!worksheetBatch)return review('Review the validation findings before importing.');
   const warning=warnings.slice(0,3).map(entry=>entry.message).join('. ');
   return {args,warning:(warning||'Validation reported warnings')+
    (warnings.length>3||diagnostics.omitted.warnings?'. Additional warnings are available in the import wizard.':'')};
  }
  return {args};
 }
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

export function createQuickImport({document,target,toolbar,welcomeButton,toolbarButton,menuButton,pasteButtons=[],blankSheet,revealTarget=()=>{},api,policy,canImport,onReview,onImported}){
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

 let ready=false,active,pasteBox,pasteTrigger;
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
  legend.textContent=question.kind==='sheet'?'Choose Excel sheets':question.kind==='sheet-review'?
   'Review selected worksheets':'Does the first row contain column headers?';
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
   let focus,review=()=>answer(undefined);
   if(question.kind==='sheet'){
    const list=document.createElement('div');list.className='pp-location-list';
    const checks=question.options.map(({id,label})=>{
     const row=document.createElement('label');row.className='pp-location-option';
     const check=document.createElement('input');check.type='checkbox';check.value=id;
     row.append(check,safeText(label));list.append(row);return check;
    });
    group.append(list);
    const count=document.createElement('p');count.setAttribute('role','status');group.append(count);
    const selected=()=>checks.filter(check=>check.checked).map(check=>check.value);
    const next=button('Import selected sheets',()=>answer({ids:selected()}));
    const update=()=>{
     const size=selected().length;
     next.disabled=size===0||size>MAX_SELECTED_LOCATIONS;
     count.textContent=size>MAX_SELECTED_LOCATIONS?'Select up to '+MAX_SELECTED_LOCATIONS+' sheets.':size+' sheets selected';
    };
    list.addEventListener('change',update);update();
    review=()=>answer({ids:selected(),review:true});
    focus=checks[0];
   }else if(question.kind==='sheet-review'){
    const list=document.createElement('ul');
    for(const issue of question.issues){
     const item=document.createElement('li');
     item.textContent=safeText(issue.label)+': '+safeText(issue.message)+(issue.canImport?'':' This sheet will be skipped.');
     list.append(item);
    }
    group.append(list);
    if(question.ready)focus=button('Import '+question.ready+(question.ready===1?' worksheet':' worksheets'),()=>answer(true));
   }else{
    if(question.sheet){const label=document.createElement('p');label.textContent=safeText(question.sheet);group.append(label);}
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
   const openWizard=button('Open import wizard',review);
   signal.addEventListener('abort',abort,{once:true});
   panel.append(group);
   (focus??openWizard).focus();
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
   const names=new Set((await api.list()).datasets.map(({name})=>name));
   let number=1;
   while(names.has('Worksheet '+number))number++;
   return new File([text],'Worksheet '+number,{type:'text/plain'});
  },type,text,region);
 }
 async function run(open,type,pasted,region){
  const controller=new AbortController();
  active=controller;setBusy(true);
  const current=()=>active===controller&&available();
  const ensureCurrent=()=>{
   if(!current()||!canImport())throw new Error('Finish the current workspace edit before importing.');
  };
  try{
   const file=await open();
   controller.signal.throwIfAborted();
   const result=await quickImportFile(file,type,api,{
    signal:controller.signal,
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
   if(result.datasets){
    if(result.error)say('Imported '+result.datasets.length+' of '+result.total+' sheets. '+result.error);
    else{
     say(result.datasets.length===result.total?'Imported '+result.datasets.length+' worksheets.':
      'Imported '+result.datasets.length+' of '+result.total+' worksheets. '+(result.total-result.datasets.length)+' skipped.');
     if(canImport())onImported(result.datasets.at(-1));
    }
   }else if(result.dataset){
    const formatted=pasted&&type.kind==='tsv'?formattedNumberColumns(pasted,result.dataset.columns??[]):[];
    say('Imported '+safeText(result.dataset.name)+' · '+result.dataset.rowCount+' rows × '+result.dataset.columnCount+' columns.'+
     (formatted.length?' Read as text because of commas or symbols: '+safeText(formatted.slice(0,5).join(', '))+(formatted.length>5?' and '+(formatted.length-5)+' more':'')+
      '. To use them as numbers, set those cells to General in Excel and paste again.':''));
    if(canImport())onImported(result.dataset);
   }else if(onReview(file,type,result.loaded,result.message))say('Continue in the import wizard.');
   else say('Finish the open import wizard, then try your file again.');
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
  if(!region&&from?.closest('input, textarea, select, [contenteditable], dialog, [role="dialog"], [role="grid"], .pp-shell-worksheet'))return;
  const {text,fromCells}=clipboardCells(event);
  if(!fromCells&&!text.includes('\t')&&!(region&&text.trim().includes('\n')))return;
  event.preventDefault();revealTarget();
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
   if(toolbarButton)toolbarButton.hidden=!ready;
   if(menuButton)menuButton.hidden=!ready;
   for(const button of pasteButtons)button.hidden=!ready;
   blankSheet?.show(ready);
   if(ready)return;
   closePaste();active?.abort();active=null;setBusy(false);
   target.classList.remove('pp-quick-import-hover');say('');
  },
  dispose(){
   ready=false;active?.abort();active=null;pasteBox=null;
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
