import {createImportWizard,IMPORT_STEPS,IMPORT_SOURCES} from './import-wizard.mjs';
import {TYPES} from './dataset.mjs';
import {validationReady} from './validation-diagnostics.mjs';
const names={source:'Source',location:'Location',preview:'Preview',configure:'Configure',validate:'Validate',import:'Import',summary:'Summary'};
const sources={excel:['Microsoft Excel','Workbook, worksheet, table or range'],csv:['CSV','Comma-separated data'],tsv:['TSV','Tab-separated data'],json:['JSON','Structured records'],clipboard:['Clipboard','Copied tabular data'],manual:['Manual entry','Enter observations'],sample:['Sample datasets','Practice and demonstrations']};
const locations={excel:[['worksheet','Worksheet'],['table','Structured table'],['named-range','Named range'],['cell-range','Custom cell range']],csv:[['file','CSV file']],tsv:[['file','TSV file']],json:[['file','JSON file']],clipboard:[['clipboard','Clipboard']],manual:[['manual','Manual entry']],sample:[['sample','Sample dataset']]};
// All content in this design preview is synthetic. There is no parser or registration dependency.
const example=()=>({rowCount:5,columnCount:3,headers:['Observation','Cycle time (min)','Quality result'],rows:[[1,12.4,'Pass'],[2,11.8,'Pass'],[3,13.1,'Pass'],[4,14.2,'Review'],[5,12.0,'Pass']]});
export function createImportWizardView({document,root=document.getElementById('pyplot-import-wizard'),wizard=createImportWizard()}={}){
 const el=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);return n;};
 const panel=root.querySelector('#pp-panel'),steps=root.querySelector('#pp-steps'),feedback=root.querySelector('#pp-feedback');
 const next=root.querySelector('#pp-next'),back=root.querySelector('#pp-back'),restart=root.querySelector('#pp-restart'),cancel=root.querySelector('#pp-cancel');
 let visible=false,lastStep=null,disposed=false;
 function action(fn){try{feedback.textContent='';fn();}catch(e){feedback.textContent=e.message;}}
 function field(label,control){const node=el('label',undefined,{class:'pp-field'});node.append(document.createTextNode(label),control);return node;}
 function select(options,value){const n=el('select');for(const [id,label] of options){const o=el('option',label,{value:id});n.append(o);}n.value=value??options[0][0];return n;}
 function button(label,fn){const n=el('button',label,{type:'button'});n.addEventListener('click',()=>action(fn));return n;}
 function render(s){
  if(!visible||s.locked||s.closed){root.hidden=true;panel.replaceChildren();steps.replaceChildren();lastStep=null;return;}
  root.hidden=false;const changed=lastStep!==s.step;lastStep=s.step;
  steps.replaceChildren(...IMPORT_STEPS.map((step,i)=>{const n=el('li',(i+1)+'. '+names[step]);if(step===s.step)n.setAttribute('aria-current','step');if(i<IMPORT_STEPS.indexOf(s.step))n.className='pp-done';return n;}));
  next.disabled=s.dirty||!!s.pending||s.step==='import'||s.step==='summary'||s.step==='source'&&!s.source||s.step==='location'&&!s.location||s.step==='preview'&&!s.preview||s.step==='configure'&&!s.config||s.step==='validate'&&!validationReady(s.validation);
  next.textContent=s.step==='import'?'Import disabled':'Next';
  back.disabled=!!s.pending||s.step==='source'||s.step==='summary';restart.disabled=!!s.pending;cancel.hidden=!s.pending;
  // Native radios retain focus while their state changes; avoid rebuilding the
  // source panel on selection changes. Other panels rebuild after commit.
  const oldFocus=document.activeElement;
  const focusWasInside=panel.contains(oldFocus);
  if(!changed&&s.step==='source'&&panel.querySelector('fieldset')){for(const radio of panel.querySelectorAll('input[type="radio"]'))radio.checked=radio.value===s.source;return;}
  panel.replaceChildren();
  const h=el('h3',names[s.step],{tabindex:'-1'});panel.append(h);
  if(s.step==='source'){
   const fs=el('fieldset'),legend=el('legend','Choose a data source'),grid=el('div',undefined,{class:'pp-source-grid'});
   for(const id of IMPORT_SOURCES){const label=el('label',undefined,{class:'pp-source-card'}),radio=el('input',undefined,{type:'radio',name:'pp-source',value:id}),copy=el('span');radio.checked=s.source===id;copy.append(el('strong',sources[id][0]),el('small',sources[id][1]));label.append(radio,copy);grid.append(label);radio.addEventListener('change',()=>action(()=>wizard.source(id)));}
   fs.append(legend,grid);panel.append(fs);
  }else if(s.step==='location'){
   panel.append(el('p','Choose a demonstration location. No file will be opened.',{class:'pp-note'}));
   const choice=select(locations[s.source],s.location?.kind);
   choice.addEventListener('change',()=>{wizard.markDirty();next.disabled=true;});
   panel.append(field('Location type',choice),button('Use demonstration location',()=>wizard.location({kind:choice.value,label:choice.options[choice.selectedIndex].textContent+' (demo)',sourceId:'demo-'+s.source+'-'+choice.value})));
   panel.append(button('Discard unapplied changes',()=>wizard.discardChanges()));
   if(s.location)panel.append(el('p','Selected: '+s.location.label,{class:'pp-note'}));
  }else if(s.step==='preview'){
   if(s.preview){panel.append(el('p','Synthetic preview · '+s.preview.rowCount+' rows × '+s.preview.columnCount+' columns',{class:'pp-note'}));const wrap=el('div',undefined,{class:'pp-table-scroll',tabindex:'0',role:'region','aria-label':'Demonstration dataset'}),table=el('table'),thead=el('thead'),tr=el('tr');for(const col of s.preview.headers)tr.append(el('th',col,{scope:'col'}));thead.append(tr);table.append(thead);const tbody=el('tbody');for(const row of s.preview.rows){const r=el('tr');for(const v of row)r.append(el('td',v===null?'Missing':String(v)));tbody.append(r);}table.append(tbody);wrap.append(table);panel.append(wrap);}
   else panel.append(button('Generate synthetic preview',()=>{const token=wizard.beginPreview();wizard.completePreview(token,example());}));
  }else if(s.step==='configure'){
   const name=el('input',undefined,{type:'text',maxlength:'4096'});name.value=s.config?.name??'Demonstration dataset';const header=el('input',undefined,{type:'checkbox'});header.checked=s.config?.hasHeaders??true;
   panel.append(field('Dataset name',name));const label=el('label',' First row contains headers');label.prepend(header);panel.append(label);
   const choices=s.preview.headers.map((col,i)=>{const sel=select(TYPES.map(t=>[t,t]),s.config?.columnTypes[i]??['integer','number','text'][i]);panel.append(field(col+' type',sel));return sel;});
   panel.append(button('Apply configuration',()=>wizard.configure({name:name.value,hasHeaders:header.checked,columnTypes:choices.map(n=>n.value)})));
   panel.append(button('Discard unapplied changes',()=>wizard.discardChanges()));
   if(s.config)panel.append(el('p','Configuration applied. Change and apply again before proceeding.',{class:'pp-note'}));
   const invalidateNext=()=>{wizard.markDirty();next.disabled=true;};name.addEventListener('input',invalidateNext);header.addEventListener('change',invalidateNext);for(const n of choices)n.addEventListener('change',invalidateNext);
  }else if(s.step==='validate'){
   panel.append(el('p','Demonstration check only; no real file validation or type inference is performed.',{class:'pp-note'}));
   if(s.validation){
    panel.append(el('p','Demo check: '+s.validation.errors+' errors, '+s.validation.warnings+' warnings, '+s.validation.information+' information notices.'));
    if(s.validation.entries.length){const list=el('ul');for(const d of s.validation.entries)list.append(el('li',d.severity+': '+d.message+' ('+d.occurrences+' occurrences)'));panel.append(list);}
    if(s.validation.warnings&&s.validation.errors===0&&!s.validation.warningsAcknowledged)panel.append(button('Acknowledge warnings',()=>wizard.acknowledgeWarnings()));
    if(s.validation.warningsAcknowledged)panel.append(el('p','Warnings acknowledged.'));
   }
   else panel.append(button('Run demonstration check',()=>{const token=wizard.beginValidation();wizard.completeValidation(token,{errors:0,warnings:0});}));
  }else if(s.step==='import'){panel.append(el('p','Imports are disabled. File parsers and live authorization acceptance must be completed before activation. No dataset has been registered.'));}
  else panel.append(el('p','No registration has occurred.'));
  if(changed||focusWasInside)h.focus();
 }
 const unsub=wizard.subscribe(render);
 next.addEventListener('click',()=>action(()=>wizard.next()));back.addEventListener('click',()=>action(()=>wizard.back()));restart.addEventListener('click',()=>action(()=>{wizard.restart();panel.querySelector('h3')?.focus();}));cancel.addEventListener('click',()=>action(()=>wizard.cancelTask()));
 return Object.freeze({show(state){if(disposed)return;const ready=state==='ready';if(ready===visible)return;visible=ready;feedback.textContent='';if(ready)wizard.unlock();else wizard.lock();},dispose(){if(disposed)return;disposed=true;visible=false;unsub();wizard.dispose();root.hidden=true;panel.replaceChildren();steps.replaceChildren();}});
}
