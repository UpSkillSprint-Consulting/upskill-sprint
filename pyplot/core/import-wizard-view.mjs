import {createImportWizard,IMPORT_STEPS,IMPORT_SOURCES} from './import-wizard.mjs';
import {renderConfigurationEditor,demonstrationDiagnostics} from './configuration-editor.mjs';
import {validationReady} from './validation-diagnostics.mjs';
import {createLivePanels} from './import-wizard-live.mjs';
const names={source:'Source',location:'Location',preview:'Preview',configure:'Configure',validate:'Validate',import:'Import',summary:'Summary'};
const sources={excel:['Microsoft Excel','Workbook, worksheet, table or range'],csv:['CSV','Comma-separated data'],tsv:['TSV','Tab-separated data'],json:['JSON','Structured records'],clipboard:['Clipboard','Copied tabular data'],manual:['Manual entry','Enter observations'],sample:['Sample datasets','Practice and demonstrations']};
const locations={excel:[['worksheet','Worksheet'],['table','Structured table'],['named-range','Named range'],['cell-range','Custom cell range']],csv:[['file','CSV file']],tsv:[['file','TSV file']],json:[['file','JSON file']],clipboard:[['clipboard','Clipboard']],manual:[['manual','Manual entry']],sample:[['sample','Sample dataset']]};
// All content in this design preview is synthetic. There is no parser or registration dependency.
const example=()=>({rowCount:5,columnCount:3,headers:['Observation','Cycle time (min)','Quality result'],rows:[[1,12.4,'Pass'],[2,11.8,'Pass'],[3,13.1,'Pass'],[4,14.2,'Review'],[5,12.0,'Pass']]});
// Synthetic workbook identities and independent previews. No file bytes or parser.
const demoWorkbook=Object.freeze({version:1,kind:'excel',id:'demo-workbook',format:'xlsx',fingerprint:Object.freeze({size:0,lastModified:0,sha256:'0'.repeat(64)})});
const demoSheet=(id,name)=>({id,name});
const bounds={firstRow:1,lastRow:6,firstColumn:1,lastColumn:3};
const demoLocations=[
 {id:'demo-production',kind:'worksheet',label:'Production — entire worksheet',sheet:demoSheet('production','Production')},
 {id:'demo-sales',kind:'table',label:'Sales — Sales_Data table',sheet:demoSheet('sales','Sales'),table:{id:'sales-table',name:'Sales_Data'}},
 {id:'demo-finance',kind:'named-range',label:'Finance — Monthly_KPIs (workbook name)',sheet:demoSheet('finance','Finance'),name:'Monthly_KPIs',scope:'workbook',address:bounds},
 {id:'demo-quality',kind:'cell-range',label:'Quality — A1:C6',sheet:demoSheet('quality','Quality'),address:bounds},
 {id:'demo-inventory',kind:'spill-range',label:'Inventory — saved A1# spill',sheet:demoSheet('inventory','Inventory'),address:bounds,anchor:{row:1,column:1}}
].map(l=>({...l,version:1,sourceId:demoWorkbook.id}));
const demoData={
 'demo-sales':{headers:['Order','Revenue (CAD)','Region'],rows:[[1,1250,'West'],[2,840,'East'],[3,1900,'West'],[4,710,'North'],[5,1150,'East']]},
 'demo-finance':{headers:['Month','Expense (CAD)','Category'],rows:[[1,4300,'Labour'],[2,3900,'Materials'],[3,5100,'Labour'],[4,2800,'Services'],[5,4600,'Materials']]},
 'demo-quality':{headers:['Sample','Strength (MPa)','Result'],rows:[[1,512,'Pass'],[2,503,'Pass'],[3,498,'Pass'],[4,487,'Review'],[5,521,'Pass']]},
 'demo-inventory':{headers:['Item','Stock (units)','Warehouse'],rows:[[1,120,'North'],[2,55,'South'],[3,84,'North'],[4,31,'East'],[5,76,'South']]}
};
const previewFor=id=>{const d=demoData[id];return d?{rowCount:d.rows.length,columnCount:d.headers.length,headers:d.headers,rows:d.rows}:example();};
const stageReady=(d,step)=>step==='preview'?!!d.preview:step==='configure'?!!d.config:step==='validate'?validationReady(d.validation):true;
// `live` ({api}) enables real file, clipboard and manual imports through the
// workspace API; without it the view remains the synthetic Phase 1.2 shell.
export function createImportWizardView({document,root=document.getElementById('pyplot-import-wizard'),live=null,wizard=createImportWizard({liveImports:!!live})}={}){
 const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
 const panel=root.querySelector('#pp-panel'),steps=root.querySelector('#pp-steps'),feedback=root.querySelector('#pp-feedback');
 const next=root.querySelector('#pp-next'),back=root.querySelector('#pp-back'),restart=root.querySelector('#pp-restart'),cancel=root.querySelector('#pp-cancel');
 let visible=false,lastStep=null,disposed=false,fieldSequence=0;
 function action(fn){if(disposed||!visible)return;try{feedback.textContent='';fn();}catch(e){if(!disposed&&visible&&!wizard.getState().locked&&!wizard.getState().closed)feedback.textContent=e.message;}}
 // Focus loss during authorization teardown can emit a final change event.
 // Detached controls must never modify a replacement or revoked draft.
 function markEdited(control){if(disposed||!visible||!panel.contains(control))return false;const state=wizard.getState();if(state.locked||state.closed||state.pending)return false;wizard.markDirty();next.disabled=true;return true;}
 function field(label,control){const node=el('label',undefined,{class:'pp-field'});const caption=el('span',label);const id='pp-field-'+(++fieldSequence);caption.id=id;control.setAttribute('aria-labelledby',id);node.append(caption,control);return node;}
 function select(options,value){const n=el('select');for(const [id,label] of options){const o=el('option',label,{value:id});n.append(o);}n.value=value??options[0][0];return n;}
 function button(label,fn){const n=el('button',label,{type:'button'});n.addEventListener('click',()=>{if(panel.contains(n))action(fn);});return n;}
 // One persistent status region with a progress bar (ARC-03/ARC-11): updates
 // to an existing live region are announced, unlike freshly inserted nodes.
 let status=null;
 const limitBytes=live?.maxSourceBytes;
 const fileLimit=limitBytes?{bytes:limitBytes,label:(limitBytes/1024/1024)+' MiB'}:null;
 if(live){
  status=el('div',undefined,{class:'pp-status',role:'status','aria-live':'polite'});const text=el('span'),bar=el('progress',undefined,{max:'100','aria-label':'Task progress'});bar.hidden=true;status.append(text,bar);feedback.before(status);
  const note=root.querySelector('.pp-wizard-header + .pp-note');
  const csvOnly=live.sources?.length===1&&live.sources[0]==='csv';
  if(note)note.textContent=fileLimit
   ?'Choose '+(csvOnly?'a CSV file':'a CSV, TSV, Excel, or JSON file')+' up to '+fileLimit.label+'. PyPlot reads and checks it in your browser before importing.'
   :'Choose a file, paste data or type it in. Data is read in your browser and checked before anything is imported.';
  const label=root.querySelector('.pp-preview-label');if(label)label.textContent='Live import';
  status.set=(message,fraction)=>{if(text.textContent!==message)text.textContent=message;if(fraction===undefined||fraction===null){bar.hidden=true;bar.removeAttribute('value');}else if(fraction==='indeterminate'){bar.hidden=false;bar.removeAttribute('value');}else{bar.hidden=false;bar.value=Math.round(Math.max(0,Math.min(1,fraction))*100);}};
 }
 const livePanels=live?createLivePanels({api:live.api,fileLimit,document,wizard,el,field,select,button,action,markEdited,feedback,status}):null;
 const rerender=()=>{if(!disposed&&visible)render(wizard.getState());};
 function render(s){
  if(!visible||s.locked||s.closed){root.hidden=true;panel.replaceChildren();steps.replaceChildren();lastStep=null;return;}
  root.hidden=false;const changed=lastStep!==s.step,firstRender=lastStep===null;lastStep=s.step;
  steps.replaceChildren(...IMPORT_STEPS.map((step,i)=>{const n=el('li',(i+1)+'. '+names[step]);if(step===s.step)n.setAttribute('aria-current','step');if(i<IMPORT_STEPS.indexOf(s.step))n.className='pp-done';return n;}));
  next.disabled=s.dirty||!!s.pending||s.step==='import'||s.step==='summary'||s.step==='source'&&!s.source||s.step==='location'&&!s.location||s.step==='preview'&&!s.preview||s.step==='configure'&&!s.config||s.step==='validate'&&!validationReady(s.validation);
  if(s.selection&&!s.drafts.every(d=>stageReady(d,s.step)))next.disabled=true;
  if(livePanels&&s.step==='import')next.disabled=!s.outcome||s.dirty||!!s.pending||(s.selection&&!s.drafts.every(d=>!!d.outcome));
  next.textContent=s.step==='import'?(livePanels?'Finish':'Import disabled'):'Next';
  back.disabled=!!s.pending||s.step==='source'||s.step==='summary';restart.disabled=!!s.pending;cancel.hidden=!s.pending;
  // Native radios retain focus while their state changes; avoid rebuilding the
  // source panel on selection changes. Other panels rebuild after commit.
  const oldFocus=document.activeElement;
  const focusWasInside=panel.contains(oldFocus);
  if(!changed&&s.step==='source'&&panel.querySelector('fieldset')){for(const radio of panel.querySelectorAll('input[type="radio"]'))radio.checked=radio.value===s.source;return;}
  panel.replaceChildren();
  const h=el('h3',names[s.step],{tabindex:'-1'});panel.append(h);
  if(s.selection&&['preview','configure','validate','import'].includes(s.step)){
   const group=el('fieldset',undefined,{class:'pp-dataset-switcher'}),legend=el('legend','Selected datasets ('+s.drafts.length+')');
   group.append(legend);
   const options=s.drafts.map(d=>[d.location.id,d.location.label+' — '+(s.step==='import'?(d.outcome?'imported':'ready to import'):stageReady(d,s.step)?'complete':'pending')]);
   const picker=select(options,s.activeLocationId);
   picker.disabled=!!s.pending;
   picker.addEventListener('change',()=>{if(panel.contains(picker))action(()=>{try{wizard.activateLocation(picker.value);}catch(e){picker.value=wizard.getState().activeLocationId;throw e;}});});
   group.append(field('Active dataset',picker));
   if(s.step!=='import')group.append(el('p',s.drafts.filter(d=>stageReady(d,s.step)).length+' of '+s.drafts.length+' datasets complete at this step.',{class:'pp-note','role':'status'}));
   panel.append(group);
  }
  if(s.step==='source'){
   const fs=el('fieldset'),legend=el('legend','Choose a data source'),grid=el('div',undefined,{class:'pp-source-grid'});
   for(const id of live?.sources??IMPORT_SOURCES){const label=el('label',undefined,{class:'pp-source-card'}),radio=el('input',undefined,{type:'radio',name:'pp-source',value:id}),copy=el('span');radio.checked=s.source===id;copy.append(el('strong',sources[id][0]),el('small',sources[id][1]));label.append(radio,copy);grid.append(label);radio.addEventListener('change',()=>{if(panel.contains(radio))action(()=>wizard.source(id));});}
   fs.append(legend,grid);panel.append(fs);
  }else if(s.step==='location'&&livePanels&&s.source!=='sample'){
   livePanels.renderLocation(s,panel,rerender);
   if(s.selection)panel.append(el('p','Selected: '+s.drafts.map(d=>d.location.label).join(', '),{class:'pp-note'}));
  }else if(s.step==='location'){
   if(s.source==='excel'){
    panel.append(el('p','Choose one or more demonstration locations in a synthetic workbook. No file will be opened.',{class:'pp-note'}));
    const fs=el('fieldset',undefined,{class:'pp-location-list'});
    fs.append(el('legend','Demo_Workbook.xlsx'));
    const selected=new Set(s.selection?.locations.map(l=>l.id)??(s.location?[]:[demoLocations[0].id]));
    const checks=demoLocations.map(l=>{
     const check=el('input',undefined,{type:'checkbox',value:l.id});check.checked=selected.has(l.id);
     const label=el('label',undefined,{class:'pp-location-option'});label.append(check,el('span',l.label));fs.append(label);
     return check;
    });
    const apply=button('Apply selected locations',()=>wizard.selectLocations(demoWorkbook,demoLocations.filter(l=>checks.some(c=>c.value===l.id&&c.checked))));
    const count=el('p',undefined,{class:'pp-note',role:'status'});
    const update=()=>{const n=checks.filter(c=>c.checked).length;count.textContent=n+' locations selected';apply.disabled=n===0;};
    for(const check of checks)check.addEventListener('change',()=>{if(markEdited(check))update();});
    update();panel.append(fs,count,apply,button('Discard unapplied changes',()=>wizard.discardChanges()));
   }else{
    panel.append(el('p','Choose a demonstration location. No file will be opened.',{class:'pp-note'}));
    const choice=select(locations[s.source],s.location?.kind);
    choice.addEventListener('change',()=>{markEdited(choice);});
    panel.append(field('Location type',choice),button('Use demonstration location',()=>wizard.location({kind:choice.value,label:choice.options[choice.selectedIndex].textContent+' (demo)',sourceId:'demo-'+s.source+'-'+choice.value})));
    panel.append(button('Discard unapplied changes',()=>wizard.discardChanges()));
    if(s.location)panel.append(el('p','Selected: '+s.location.label,{class:'pp-note'}));
   }
  }else if(s.step==='preview'){
   if(livePanels&&s.source!=='sample'&&livePanels.renderPreview(s,panel)){}
   else if(s.preview){panel.append(el('p',(livePanels?'Preview':'Synthetic preview')+' · '+s.preview.rowCount+' rows × '+s.preview.columnCount+' columns',{class:'pp-note'}));const wrap=el('div',undefined,{class:'pp-table-scroll',tabindex:'0',role:'region','aria-label':livePanels?'Source preview':'Demonstration dataset'}),table=el('table'),thead=el('thead'),tr=el('tr');for(const col of s.preview.headers)tr.append(el('th',col,{scope:'col'}));thead.append(tr);table.append(thead);const tbody=el('tbody');for(const row of s.preview.rows){const r=el('tr');for(const v of row)r.append(el('td',v===null?'Missing':String(v)));tbody.append(r);}table.append(tbody);wrap.append(table);panel.append(wrap);}
   else panel.append(button('Generate synthetic preview',()=>{const token=wizard.beginPreview();try{wizard.completePreview(token,previewFor(s.activeLocationId));}catch(e){wizard.cancelTask();throw e;}}));
  }else if(s.step==='configure'){
   if(livePanels&&!s.config&&s.source!=='sample')panel.append(el('p','Suggested types come from the preview rows only. Check them; validation reads every row.',{class:'pp-note'}));
   const collect=renderConfigurationEditor({document,panel,state:s,el,field,select,onDirty:event=>markEdited(event.currentTarget),suggestedTypes:livePanels&&s.source!=='sample'?livePanels.suggestTypes(s):null,suggestedHeaders:livePanels&&s.source!=='sample'?livePanels.suggestHeaders(s):true});
   panel.append(button('Apply configuration',()=>wizard.configure(collect())),button('Discard unapplied changes',()=>wizard.discardChanges()));
   if(s.config)panel.append(el('p','Configuration applied. Change and apply again before proceeding.',{class:'pp-note'}));
  }else if(s.step==='validate'){
   if(!livePanels)panel.append(el('p','Demonstration check only; no real file validation or type inference is performed.',{class:'pp-note'}));
   if(livePanels&&s.source!=='sample'&&livePanels.renderValidate(s,panel)){}else
   if(s.validation){
    panel.append(el('p',(livePanels?'Full check: ':'Demo check: ')+s.validation.errors+' errors, '+s.validation.warnings+' warnings, '+s.validation.information+' information notices.'));
    if(s.validation.entries.length){const list=el('ul',undefined,{class:'pp-diagnostics'});for(const d of s.validation.entries){const item=el('li');item.append(el('strong',d.severity.toUpperCase()+' · '+d.code),el('p',d.message+' ('+d.occurrences+' occurrences)'));if(d.columnIndex!==undefined)item.append(el('p','Variable: '+s.config.columns[d.columnIndex].name+(d.rowIndex===undefined?'':' · Observation '+(d.rowIndex+1)),{class:'pp-note'}));if(d.expectedType)item.append(el('p','Expected '+d.expectedType+'; detected '+d.detectedType,{class:'pp-note'}));if(d.suggestion)item.append(el('p',d.suggestion,{class:'pp-note'}));list.append(item);}panel.append(list);}
    if(s.validation.warnings&&s.validation.errors===0&&!s.validation.warningsAcknowledged)panel.append(button('Acknowledge warnings',()=>wizard.acknowledgeWarnings()));
    if(s.validation.warningsAcknowledged)panel.append(el('p','Warnings acknowledged.'));
   }
   else panel.append(button('Run demonstration check',()=>{const token=wizard.beginValidation();try{wizard.completeValidation(token,demonstrationDiagnostics(s));}catch(e){wizard.cancelTask();throw e;}}));
  }else if(s.step==='import'&&livePanels&&s.source!=='sample'){livePanels.renderImport(s,panel);}
  else if(s.step==='summary'&&livePanels){const list=el('ul');for(const d of s.drafts)if(d.outcome)list.append(el('li','Registered "'+d.outcome.name+'" — '+d.outcome.rowCount+' rows × '+d.outcome.columnCount+' columns'));panel.append(list,el('p','The datasets are available in this workspace.'));}
  else if(s.step==='import'){if(s.selection){const list=el('ul');for(const d of s.drafts)list.append(el('li',d.config.name+' — '+d.preview.rowCount+' rows × '+d.preview.columnCount+' columns; demo validation complete'));panel.append(list);}panel.append(el('p','Imports are disabled. File parsers and live authorization acceptance must be completed before activation. No dataset has been registered.'));}
  else panel.append(el('p','No registration has occurred.'));
  if((changed&&!firstRender)||focusWasInside)h.focus();
 }
 const unsub=wizard.subscribe(render);
 next.addEventListener('click',()=>action(()=>wizard.next()));back.addEventListener('click',()=>action(()=>wizard.back()));restart.addEventListener('click',()=>action(()=>{wizard.restart();livePanels?.reset();panel.querySelector('h3')?.focus();}));cancel.addEventListener('click',()=>action(()=>wizard.cancelTask()));
 function reviewFile(file,type,loaded,message){
  if(!visible||!livePanels||!live.sources?.includes(type.kind)||livePanels.busy)return false;
  if(wizard.getState().dirty)return false;
  feedback.textContent='';
  livePanels.reset();wizard.restart();wizard.source(type.kind);wizard.next();
  livePanels.loadFile(file,type,loaded,rerender);
  if(message)feedback.textContent=message;
  return true;
 }
 return Object.freeze({reviewFile,show(state){if(disposed)return;const ready=state==='ready';if(ready===visible)return;visible=ready;feedback.textContent='';if(ready)wizard.unlock();else{livePanels?.reset();wizard.lock();}},dispose(){if(disposed)return;disposed=true;visible=false;livePanels?.reset();status?.remove();unsub();wizard.dispose();root.hidden=true;panel.replaceChildren();steps.replaceChildren();}});
}
