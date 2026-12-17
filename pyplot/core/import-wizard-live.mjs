// Live-import panels for the existing wizard view (same shell, controller and
// configuration editor). Used only when the view is created with a workspace
// API and the workspace worker has imports enabled; production bootstrap does
// not enable it. The UI holds only the user's File/text, bounded previews and
// confirmed registration metadata; parsing runs in the workspace worker.
import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {normalizeSource,columnNumber,MAX_SELECTED_LOCATIONS} from './source-location.mjs';
import {MAX_CLIPBOARD_UNITS} from './ingestion-policy.mjs';
import {createInference} from './validation-values.mjs';

const FILE_FORMATS=Object.freeze({excel:{accept:'.xlsx,.xlsm',formats:{xlsx:'xlsx',xlsm:'xlsm'}},csv:{accept:'.csv,text/csv',formats:{csv:'csv'}},tsv:{accept:'.tsv,.tab,text/tab-separated-values',formats:{tsv:'tsv',tab:'tsv'}},json:{accept:'.json,application/json',formats:{json:'json'}}});
export function fileSourceType(filename){
 const dot=filename.lastIndexOf('.');
 const extension=dot<0?'':filename.slice(dot+1).toLowerCase();
 for(const [kind,{formats}] of Object.entries(FILE_FORMATS)){
  if(Object.hasOwn(formats,extension))return {kind,format:formats[extension]};
 }
 return null;
}
export function describeImportFile({file,kind,format,options={},result}){
 const descriptor=normalizeSource({version:1,kind,id:randomId('src'),format,
  fingerprint:{size:result.fingerprint.size,lastModified:file.lastModified??0,sha256:result.fingerprint.sha256}});
 return {blob:file,kind,format,descriptor,discovery:result.discovery,filename:file.name,options};
}
export function importLocations(source){
 if(source.kind==='excel')return source.discovery.locations.map(location=>({...location,version:1,sourceId:source.descriptor.id}));
 const kind=['csv','tsv','json'].includes(source.kind)?'file':source.kind;
 return [{version:1,id:kind,sourceId:source.descriptor.id,kind,label:source.filename??(kind==='clipboard'?'Pasted data':'Manual entry')}];
}
const MAX_CLIPBOARD=MAX_CLIPBOARD_UNITS;
// Selection dimensions can include one header row across the maximum width.
const exceedsSelection=(rows,columns)=>rows>DEFAULT_LIMITS.rows+1||columns>DEFAULT_LIMITS.columns||
 rows*columns>DEFAULT_LIMITS.cells+DEFAULT_LIMITS.columns;
// A1-style range ('B2:D20', '$B$2:$D$20', or a single cell). Returns a 1-based
// address within the Excel grid, or throws a user-facing error.
export function parseA1Range(text){
 const m=/^\s*\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?\s*$/.exec(String(text??''));
 if(!m)throw new DataError('INVALID_WIZARD_INPUT','Enter a range such as A1:D20');
 const a={firstColumn:columnNumber(m[1]),firstRow:Number(m[2]),lastColumn:columnNumber(m[3]??m[1]),lastRow:Number(m[4]??m[2])};
 if(a.firstColumn>16384||a.lastColumn>16384||a.firstRow<1||a.lastRow<1||a.firstRow>1048576||a.lastRow>1048576)throw new DataError('INVALID_WIZARD_INPUT','The range is outside the Excel grid (XFD1048576)');
 // Excel accepts corners in any order (D20:A1); normalise them (DATA-17).
 if(a.firstRow>a.lastRow)[a.firstRow,a.lastRow]=[a.lastRow,a.firstRow];
 if(a.firstColumn>a.lastColumn)[a.firstColumn,a.lastColumn]=[a.lastColumn,a.firstColumn];
 const rows=a.lastRow-a.firstRow+1,cols=a.lastColumn-a.firstColumn+1;
 if(exceedsSelection(rows,cols))throw new DataError('DATASET_LIMIT','The range exceeds 500,000 rows, 2,000 columns or 5,000,000 cells');
 return a;
}
export function exceedsLimits(d){return !!d&&Number.isSafeInteger(d.rows)&&Number.isSafeInteger(d.columns)&&exceedsSelection(d.rows,d.columns);}
const randomId=prefix=>prefix+'-'+globalThis.crypto.randomUUID().replace(/-/g,'');
// Display form of a raw preview cell. Values are shown, never interpreted.
// V-14 / XS-06: bidirectional override and isolate controls in source text
// (sheet, table and name labels, cell values) are shown as U+FFFD in the
// wizard so they cannot reorder surrounding text. Display only: imported
// values are stored exactly as read.
const BIDI_CONTROLS=/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// XS-07: encoding text to UTF-8 would silently replace lone surrogates with
// U+FFFD, so ill-formed pasted or typed text is refused instead.
export const isWellFormed=t=>typeof t.isWellFormed==='function'?t.isWellFormed():!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(t);
export const safeText=v=>typeof v==='string'?v.replace(BIDI_CONTROLS,'\ufffd'):v;
export function displayCell(v){
 if(v===null)return null;
 if(typeof v==='object'){if(v.error)return safeText(String(v.error));if(v.uncached)return null;if('serial' in v)return v.serial;}
 return safeText(typeof v==='string'&&v.length>4096?v.slice(0,4096):v);
}
// Excel locations other than tables are discovered without a header decision
// (headers null, all rows). A first row of text cells is suggested as the
// header row; the user can change it in Configure. Returns the bounded wizard
// preview and whether the first row was taken as headers.
export function previewFromDiscovery(p,details,{inferHeaders=true}={}){
 if(!p)throw new DataError('INVALID_WIZARD_INPUT','No preview is available for this location');
 let rows=p.rows.slice(0,51),rowCount=Number.isSafeInteger(details?.rows)?details.rows:Number.isSafeInteger(p.rowCount)?p.rowCount:rows.length;
 const columnCount=Math.max(1,p.columnCount??p.headers?.length??rows[0]?.length??1);
 let names=p.headers??null,headerRow=false;
 if(inferHeaders&&names===null&&rows.length>1&&rows[0].some(v=>typeof v==='string'&&v.trim())&&rows[0].every(v=>v===null||typeof v==='string')){names=rows[0];rows=rows.slice(1);rowCount=Math.max(0,rowCount-1);headerRow=true;}
 else if(names!==null)headerRow=true;
 rows=rows.slice(0,50);
 const headers=Array.from({length:columnCount},(_,j)=>{const h=names?.[j];return typeof h==='string'&&h.trim()?h.slice(0,4096):'Column '+(j+1);});
 return {preview:{rowCount:Math.max(rowCount,rows.length),columnCount,headers,rows:rows.map(r=>Array.from({length:columnCount},(_,j)=>displayCell(r[j]??null)))},headerRow};
}
// Converts a worker validation report into the versioned diagnostics contract.
export function reportToDiagnostics(report,{locationId,rowCount,names=[]}){
 const entries=[];let errors=0,warnings=0,information=0;
 const add=(severity,code,message,occurrences,extra={})=>{if(!occurrences)return;if(entries.length<200)entries.push({id:'d'+entries.length,severity,code,message,occurrences,...extra});else if(severity==='error')errors+=occurrences;else if(severity==='warning')warnings+=occurrences;else information+=occurrences;};
 for(const raw of report.columns){
  const c={...raw,name:names[raw.index]??raw.name??'Column '+(raw.index+1)};
  const example=report.examples.find(e=>e.column===c.index);
  add('error','INVALID_VALUE','Values in "'+String(c.name).slice(0,200)+'" do not match the declared type',c.invalid,{columnIndex:c.index,...(example&&example.row-1<rowCount?{rowIndex:example.row-1}:{}),suggestion:example?'First problem: row '+example.row+' ('+String(example.reason).slice(0,200)+'). Change the type, add a missing-value token or correct the source.':'Change the type or correct the source.'});
  add('warning','SOURCE_ERROR_VALUES','Spreadsheet error values in "'+String(c.name).slice(0,200)+'" will be imported as missing',c.error,{columnIndex:c.index});
  add('warning','UNCACHED_FORMULAS','Formulas without saved results in "'+String(c.name).slice(0,200)+'" will be imported as missing (formulas are never calculated)',c.uncached,{columnIndex:c.index});
  add('info','BLANK_AS_MISSING','Blank cells in "'+String(c.name).slice(0,200)+'" will be imported as missing',c.blank,{columnIndex:c.index});
  add('info','CONVERTED_TO_TEXT','Numbers or booleans in text column "'+String(c.name).slice(0,200)+'" will be stored as text',c.convertedText,{columnIndex:c.index});
  add('info','CENSOR_BOUNDS_PRESERVED','Detection bounds in "'+String(c.name).slice(0,200)+'" will be kept as source text. Inspect them after registration in Data Explorer.',c.censored,{columnIndex:c.index});
  // DATA-03: date/time-formatted cells in a mixed column keep their Excel
  // serial number; say so instead of converting silently.
  add('warning','DATE_AS_NUMBER','Date or time cells in "'+String(c.name).slice(0,200)+'" will be stored as their Excel serial numbers. Choose a date, time or datetime type to store them as dates',c.dateAsNumber,{columnIndex:c.index});
 }
 return {version:1,scope:'full',locationId,complete:true,entries,omitted:{errors,warnings,information}};
}
// Suggestion only (from bounded preview rows); the user confirms the types and
// full validation checks every row. Leading-zero numbers stay text (identifiers).
export function suggestColumnTypes(rawRows,columnCount){
 return Array.from({length:columnCount},(_,j)=>{
  const inference=createInference({type:'unknown'});
  for(const row of rawRows){
   const value=row[j]??null;
   if(value&&typeof value==='object')inference.observe(null,'serial' in value?value.kind:undefined);
   else inference.observe(value);
  }
  const result=inference.finish(rawRows.length);
  if(result.censored)return 'mixed'; // Keep the operator and bound in the registered value.
  if(result.suggestions.includes('identifier')&&result.candidates.every(c=>['text','integer','number'].includes(c.type)))return 'text';
  if(result.type==='unknown')return rawRows.length&&!rawRows.some(r=>r.length>j)?'mixed':'text';
  return result.type;
 });
}
// Plain-language notes from discovery diagnostics (DATA-06): never silent.
export function discoveryNotes(d){
 const g=d?.diagnostics??{},out=[];const n=(k,text)=>{const v=g[k];if(Number.isSafeInteger(v)&&v>0)out.push(text.replace('#',v.toLocaleString('en')));};
 n('blankLines','# blank lines were found; in single-column data they are kept as missing values, otherwise they are skipped');
 // V-04: keys as produced by the delimited adapter.
 {const r=g.raggedRows,k=r&&typeof r==='object'?(r.short|0)+(r.long|0):0;if(k>0)out.push(k.toLocaleString('en')+' rows have a different number of fields from the header');}
 const dup=g.duplicateHeaderIndices,empty=g.emptyHeaderIndices;
 if(Array.isArray(dup)&&dup.length)out.push('Duplicate column headers: '+dup.slice(0,10).map(i=>'column '+(i+1)).join(', '));
 if(Array.isArray(empty)&&empty.length)out.push('Unnamed columns will be called "Column N": '+empty.slice(0,10).map(i=>'column '+(i+1)).join(', '));
 if(g.delimiterDetection?.ambiguous)out.push('The separator was ambiguous; check that columns split correctly or choose the separator explicitly');
 n('isoDateCells','# cells store ISO date text; declare a date type to convert them');
 n('uncachedFormulaCells','# formulas have no saved result and will be missing (formulas are never calculated)');
 n('tableHeaderMismatches','# table column names differ from their header cells; the table names are used');
 n('externalRelationships','# external links were found and ignored (nothing is fetched)');
 if(g.macroProject)out.push('The workbook contains macros; they are ignored and never run');
 for(const t of Array.isArray(d?.notes)?d.notes.slice(0,10):[])if(typeof t==='string')out.push(t.slice(0,300));
 return out;
}
export function createLivePanels({api,fileLimit,document,wizard,el,field,select,button,action,markEdited,feedback,status}){
 const setStatus=(m,f)=>status?.set(m,f);
 if(!api||typeof api.discoverSource!=='function')throw new DataError('INVALID_WIZARD_INPUT','Live imports require a workspace API');
 let source=null,discoveryTask=null,heldFile=null,keys=new Map(),headerRows=new Map(),customs=[],checkedLocations=null;
 const busy=()=>!!discoveryTask||!!wizard.getState().pending;
 function reset(){discoveryTask?.controller.abort();discoveryTask=null;source=null;heldFile=null;keys=new Map();headerRows=new Map();customs=[];checkedLocations=null;manual=null;setStatus('',null);}
 // Discovery is owned by the view; a newer request or reset invalidates it.
 // Throttled progress display: total is the worker's fixed 2x-source scale.
 // The bar updates up to 4×/s; the announced text changes only in 10% steps.
 // Progress on the worker's 3 x source-size scale (V-11): checking the source,
 // reading it, then saving (imports). After the last byte the worker sends
 // activity instead of a percentage; the bar becomes indeterminate (V-10).
 const progressFor=label=>{
  let shown=0,fraction=0;
  const stage=f=>f<1/3?'Checking the source':f<2/3?label:'Saving the dataset';
  return {
   onProgress(done,total){const now=performance.now();fraction=done/total;if(now-shown<250&&done<total)return;shown=now;setStatus(stage(fraction)+' '+(10*Math.floor(10*fraction))+'%',fraction);},
   onActivity(phase){setStatus((phase==='register'?'Saving the dataset':label)+' (still working; the amount left cannot be measured)','indeterminate');}
  };
 };
 async function discover(blob,kind,format,meta,rerender){
  reset();
  if(FILE_FORMATS[kind])heldFile={blob,kind,format,options:meta.options??{}};
  wizard.clearLocation();
  const task={controller:new AbortController()};discoveryTask=task;rerender();
  try{
   const result=await api.discoverSource({blob,source:{kind},format,options:meta.options??{}},{signal:task.controller.signal,...progressFor('Reading the source')});
   if(discoveryTask!==task)return;
   if(FILE_FORMATS[kind])source=describeImportFile({file:blob,kind,format,options:meta.options,result});
   else source={blob,kind,format,descriptor:normalizeSource({version:1,kind,id:randomId('src')}),discovery:result.discovery,options:meta.options??{}};
  }catch(e){if(discoveryTask===task)feedback.textContent=e.message;}
  finally{if(discoveryTask===task){discoveryTask=null;setStatus(source?'Source read.':'',null);rerender();}}
 }
 async function previewLocation(loc,rerender){
  const task={controller:new AbortController()},current=source;discoveryTask=task;rerender();
  try{const r=await api.discoverSource({blob:current.blob,source:current.descriptor,format:current.format,location:loc,options:{}},{signal:task.controller.signal});if(discoveryTask!==task||source!==current)return;customs.push({location:loc});current.discovery={...current.discovery,previews:{...current.discovery.previews,...r.discovery.previews},details:{...current.discovery.details,[loc.id]:{rows:loc.address.lastRow-loc.address.firstRow+1,columns:loc.address.lastColumn-loc.address.firstColumn+1}}};}
  catch(e){if(discoveryTask===task)feedback.textContent=e.message;}
  finally{if(discoveryTask===task){discoveryTask=null;rerender();}}
 }
 function renderLocation(state,panel,rerender){
  const kind=state.source;
  if(source&&source.kind!==kind)reset();
  if(discoveryTask){panel.append(el('p','Reading the source in the workspace worker…',{class:'pp-note',role:'status'}),button('Cancel reading',()=>{reset();rerender();}));return;}
  if(FILE_FORMATS[kind]){
   const input=el('input',undefined,{type:'file',accept:FILE_FORMATS[kind].accept});
   // Delimited text needs its encoding and separator before it is read (DATA-01):
   // Excel's "CSV (Comma delimited)" on Windows is Windows-1252, not UTF-8.
   const text=kind==='csv'||kind==='tsv';
   const encoding=text?select([['','UTF-8 (default; a byte-order mark is honoured)'],['windows-1252','Windows-1252 (Excel "CSV" on Windows)'],['utf-16le','UTF-16 LE'],['utf-16be','UTF-16 BE']],''):null;
   const separator=text?select(kind==='tsv'?[['\t','Tab']]:[['','Detect automatically'],[',','Comma'],[';','Semicolon'],['\t','Tab'],['|','Pipe']],kind==='tsv'?'\t':''):null;
   const jsonPath=kind==='json'?el('input',undefined,{type:'text',placeholder:'/records',maxlength:'512'}):null;
   const jsonNested=kind==='json'?select([['reject','Reject nested values'],['json-text','Keep nested values as JSON text']],'reject'):null;
   const previous=heldFile?.kind===kind?heldFile.options:null;
   if(previous?.encoding&&encoding)encoding.value=previous.encoding;
   if(previous?.delimiter&&separator)separator.value=previous.delimiter;
   if(previous&&jsonPath){jsonPath.value=previous.path??'';jsonNested.value=previous.nested??'reject';}
   if(text)panel.append(field('Text encoding',encoding),field('Separator',separator));
   if(jsonPath)panel.append(field('JSON table path (optional)',jsonPath),field('Nested JSON values',jsonNested));
   function read(file,format){
    const options={};
    if(encoding?.value)options.encoding=encoding.value;
    if(separator?.value)options.delimiter=separator.value;
    if(jsonPath){options.path=jsonPath.value.trim();options.nested=jsonNested.value;options.hasHeaders=false;}
    return discover(file,kind,format,{options},rerender);
   }
   input.addEventListener('change',()=>action(()=>{
    const file=input.files?.[0];
    if(!file||!panel.contains(input))return;
    const type=fileSourceType(file.name);
    const error=type?.kind!==kind?'Choose a '+Object.keys(FILE_FORMATS[kind].formats).join(', ')+' file.'
     :file.size===0?'This file is empty. Choose a file that contains data.'
     :fileLimit&&file.size>fileLimit.bytes?'This '+(kind==='csv'?'CSV':'file')+' exceeds '+fileLimit.label+'. Export fewer rows or columns, then choose the smaller file.'
     :null;
    if(error){
     reset();
     wizard.clearLocation();
     rerender();
     panel.querySelector('input[type=file]')?.focus();
     throw new DataError('INVALID_WIZARD_INPUT',error);
    }
    read(file,type.format);
   }));
   const fileLabel=kind==='csv'?'CSV file':'file';
   panel.append(field(fileLimit?'Choose a '+fileLabel+' (up to '+fileLimit.label+')':'Choose a file (read only in your browser; nothing is uploaded)',input));
   if(heldFile?.kind===kind){
    const {blob,format}=heldFile;
    if(!source)panel.append(el('p','Selected file: '+safeText(blob.name),{class:'pp-note'}));
    if(text||jsonPath||!source)panel.append(button('Read selected file again',()=>read(blob,format)));
   }
  }else if(kind==='clipboard'){
   const area=el('textarea',undefined,{rows:'8',spellcheck:'false'});const delim=select([['\t','Tab (copied from Excel)'],[',','Comma'],[';','Semicolon']],'\t');
   panel.append(field('Paste tabular data',area),field('Separator',delim),button('Read pasted data',()=>{const text=area.value;if(!text.trim())throw new DataError('INVALID_WIZARD_INPUT','Paste some data first');if(!isWellFormed(text))throw new DataError('INVALID_WIZARD_INPUT','The pasted text contains broken characters (unpaired UTF-16 surrogates) and was not read. Copy the data again from its source');if(text.length>MAX_CLIPBOARD)throw new DataError('DATASET_LIMIT','Pasted data exceeds 10,000,000 characters');discover(new Blob([text],{type:'text/plain'}),'clipboard',delim.value==='\t'?'tsv':'csv',{options:{delimiter:delim.value}},rerender);}));
  }else if(kind==='manual'){
   renderManual(panel,rerender);
  }
  if(!source)return;
  if(source.discovery.selectionRequired){
   panel.append(el('p','Enter one of these JSON table paths, then read the selected file again.',{class:'pp-note'}));
   const paths=el('ul');for(const item of source.discovery.candidates??[])paths.append(el('li',safeText(item.path)));
   panel.append(paths);return;
  }
  const notes=discoveryNotes(source.discovery);
  if(notes.length){const list=el('ul',undefined,{class:'pp-diagnostics','aria-label':'Notes about this source'});for(const t of notes)list.append(el('li',t));panel.append(list);}
  const all=importLocations(source);
  if(source.kind==='excel'){
   const fs=el('fieldset',undefined,{class:'pp-location-list'});
   fs.append(el('legend','Choose worksheets or other locations in '+safeText(source.filename??'this workbook')));
   fs.append(el('p','Choose the sheets to import. Each selected location becomes a separate dataset.',{class:'pp-note'}));
   const details=source.discovery.details??{};
   const first=all.find(l=>l.kind==='worksheet'&&!exceedsLimits(details[l.id]))??all.find(l=>!exceedsLimits(details[l.id]));
   checkedLocations??=new Set(state.selection?.locations.map(l=>l.id)??source.selectedLocationIds??(first?[first.id]:[]));
   const checks=all.map(l=>{
    const check=el('input',undefined,{type:'checkbox',value:l.id}),d=details[l.id];
    const tooLarge=exceedsLimits(d);
    check.checked=!tooLarge&&checkedLocations.has(l.id);check.disabled=tooLarge;
    const label=el('label',undefined,{class:'pp-location-option'});
    label.append(check,el('span',safeText(l.label)+(d&&Number.isSafeInteger(d.rows)?' · '+d.rows+' rows × '+d.columns+' columns':'')+
     (d?.visibility&&d.visibility!=='visible'?' · '+d.visibility:'')+(tooLarge?' · exceeds import limits':'')));
    fs.append(label);return check;
   });
   if(!all.length)fs.append(el('p','No importable worksheets, tables or names were found.',{class:'pp-note'}));
   panel.append(fs);
   for(const u of (source.discovery.unresolved??[]).slice(0,20))panel.append(el('p','Not available: '+safeText(String(u.name??u.label??'name'))+' — '+String(u.reason??'unsupported reference'),{class:'pp-note'}));
   // Custom range on a worksheet: previewed (and size-checked) by the worker.
   const sheets=(source.discovery.sheets??[]).filter(x=>x.supported!==false&&x.type==='worksheet');
   if(sheets.length){
    const sheetChoice=select(sheets.map(x=>[x.id,x.name]),sheets[0].id),range=el('input',undefined,{type:'text',placeholder:'A1:D20',maxlength:'40'});
    panel.append(field('Worksheet for a custom range',sheetChoice),field('Cell range (A1 style)',range),button('Add custom range',()=>{
     const address=parseA1Range(range.value),sh=sheets.find(x=>x.id===sheetChoice.value);
     const loc={version:1,id:'range-'+(customs.length+1),sourceId:source.descriptor.id,kind:'cell-range',label:sh.name+' — '+range.value.trim().toUpperCase().replace(/\$/g,''),sheet:{id:sh.id,name:sh.name},address};
     previewLocation(loc,rerender);
    }));
   }
   const checked=()=>[...all.filter(l=>checkedLocations.has(l.id)&&!exceedsLimits(details[l.id])),...customs.map(c=>c.location)];
   const count=el('p',undefined,{class:'pp-note',role:'status'});
   const apply=button('Apply selected locations',()=>wizard.selectLocations(source.descriptor,checked()));
   function update(){
    const size=checked().length;
    count.textContent=size>MAX_SELECTED_LOCATIONS?'Select up to '+MAX_SELECTED_LOCATIONS+' locations.':size+' selected';
    apply.disabled=size===0||size>MAX_SELECTED_LOCATIONS;
   }
   for(const check of checks)check.addEventListener('change',()=>{
    if(!markEdited(check))return;
    if(check.checked)checkedLocations.add(check.value);else checkedLocations.delete(check.value);
    update();
   });
   update();panel.append(count,apply);
   for(const c of customs)panel.append(el('p','Custom range added: '+safeText(c.location.label),{class:'pp-note'}));
  }else{
   if(source.filename)panel.append(el('p','Selected file: '+safeText(source.filename),{class:'pp-note'}));
   panel.append(button('Use this data',()=>wizard.selectLocations(source.descriptor,all)));
  }
 }
 // Manual grid (ARC-04): values live in an in-memory array updated on input;
 // resizing adds or removes one row/column of inputs instead of rebuilding.
 let manual=null;
 function renderManual(panel,rerender){
  manual??={values:[['','',''],['','',''],['','',''],['','','']]};
  const v=manual.values;
  const table=el('table',undefined,{class:'pp-manual-grid'}),body=el('tbody');table.append(body);
  const cell=(i,j)=>{const input=el('input',undefined,{type:'text','aria-label':(i===0?'Header ':'Row '+i+' ')+'column '+(j+1)});input.value=v[i][j];input.addEventListener('input',()=>{v[i][j]=input.value;});const td=el('td');td.append(input);return td;};
  const row=i=>{const tr=el('tr');for(let j=0;j<v[0].length;j++)tr.append(cell(i,j));return tr;};
  for(let i=0;i<v.length;i++)body.append(row(i));
  const addRow=()=>{if(v.length>1000)throw new DataError('INVALID_WIZARD_INPUT','Manual entry is limited to 1,000 rows');v.push(Array(v[0].length).fill(''));body.append(row(v.length-1));};
  const removeRow=()=>{if(v.length<=2)return;v.pop();body.lastChild.remove();};
  const addColumn=()=>{if(v[0].length>=50)throw new DataError('INVALID_WIZARD_INPUT','Manual entry is limited to 50 columns');const j=v[0].length;v.forEach((r,i)=>{r.push('');body.children[i].append(cell(i,j));});};
  const removeColumn=()=>{if(v[0].length<=1)return;v.forEach((r,i)=>{r.pop();body.children[i].lastChild.remove();});};
  panel.append(el('p','First row holds column names. Values are entered as text and typed in the Configure step. Empty rows at the end are ignored.',{class:'pp-note'}),table,button('Add row',addRow),button('Remove row',removeRow),button('Add column',addColumn),button('Remove column',removeColumn),
   button('Use entered data',()=>{
    let rows=v.map(r=>r.map(x=>x===''?null:x));
    // Trailing empty rows are unused grid space, not observations (DATA-14).
    while(rows.length>1&&rows[rows.length-1].every(x=>x===null))rows.pop();
    if(rows.length<2)throw new DataError('INVALID_WIZARD_INPUT','Enter at least one row of values');
    if(rows.some(r=>r.some(v=>typeof v==='string'&&!isWellFormed(v))))throw new DataError('INVALID_WIZARD_INPUT','A cell contains broken characters (unpaired UTF-16 surrogates)');
    discover(new Blob([JSON.stringify(rows)],{type:'application/json'}),'manual','json',{options:{hasHeaders:true}},rerender);}));
 }
 // Single-location sources may key their only preview by any id.
 function pickPreview(state){const p=source.discovery.previews??{};if(p[state.activeLocationId])return p[state.activeLocationId];if(source.kind!=='excel'){const keys=Object.keys(p);if(keys.length===1)return p[keys[0]];}return null;}
 function adapterOptions(){const o={...source.options};return o;}
 async function runTask(begin,complete,call){
  const token=begin();setStatus('Working…',0);
  try{const value=await call(token.signal);const applied=complete(token,value);if(applied)setStatus('Done.',null);return applied;}
  catch(e){if(wizard.getState().pending?.generation===token.generation){wizard.cancelTask();}setStatus(e?.code==='ABORTED'?'Cancelled.':'',null);if(e?.code!=='ABORTED')feedback.textContent=e.message;}
 }
 function requestArgs(state,extra){
  return {blob:source.blob,source:source.descriptor.fingerprint?{...source.descriptor,fingerprint:{...source.descriptor.fingerprint}}:{kind:source.kind},format:source.format,location:state.location,options:adapterOptions(),configuration:state.config,preview:state.preview,filename:source.filename,...extra};
 }
 function loadPreview(state){
  const token=wizard.beginPreview(),id=state.activeLocationId;
  try{
   const inferHeaders=source.inferHeadersByLocation?.get(id)??source.inferHeaders;
   const {preview,headerRow}=previewFromDiscovery(pickPreview(state),source.discovery.details?.[id],{inferHeaders});
   headerRows.set(id,headerRow);wizard.completePreview(token,preview);
  }catch(error){wizard.cancelTask();throw error;}
 }
 function remaining(state,field){return state.drafts.filter(d=>!d[field]).map(d=>d.location.id);}
 async function forLocations(ids,work){
  for(const id of ids){
   wizard.activateLocation(id);
   if(!await work(wizard.getState()))break;
  }
 }
 function renderPreview(state,panel){
  const ids=remaining(state,'preview');
  if(state.drafts.length>1&&ids.length)panel.append(button('Load selected previews',()=>{
   for(const id of ids){wizard.activateLocation(id);loadPreview(wizard.getState());}
  }));
  if(state.preview)return false;
  panel.append(button('Load preview',()=>loadPreview(state)));
  return true;
 }
 function renderValidate(state,panel){
  if(state.pending?.kind==='validate'){panel.append(el('p','Checking every row in the workspace worker…',{class:'pp-note',role:'status'}));return true;}
  const ids=remaining(state,'validation');
  if(state.drafts.length>1&&ids.length)panel.append(button('Validate selected datasets',()=>{void forLocations(ids,validate); }));
  if(state.validation)return false;
  panel.append(el('p','Every row is read and checked against the declared types. Nothing is imported yet.',{class:'pp-note'}),
   button('Validate all rows',()=>{void validate(state);}));
  return true;
 }
 function validate(state){
  return runTask(()=>wizard.beginValidation(),(token,report)=>wizard.completeValidation(token,reportToDiagnostics(report,{
   locationId:state.activeLocationId,rowCount:state.preview.rowCount,names:state.config.columns.map(c=>c.name)
  })),signal=>api.validateSource(requestArgs(state),{signal,...progressFor('Checking rows')}));
 }
 function renderImport(state,panel){
  if(state.pending?.kind==='import'){panel.append(el('p','Importing in the workspace worker. You can cancel until registration completes.',{class:'pp-note',role:'status'}));return;}
  const ids=remaining(state,'outcome');
  if(state.drafts.length>1&&ids.length)panel.append(button('Import selected datasets',()=>{void forLocations(ids,importDataset);}));
  if(state.outcome){panel.append(el('p','Imported "'+state.outcome.name+'": '+state.outcome.rowCount+' rows × '+state.outcome.columnCount+' columns.',{role:'status'}));return;}
  panel.append(el('p','Ready to import '+state.preview.rowCount+' rows × '+state.preview.columnCount+' columns as "'+state.config.name+'".'),
   button('Import dataset',()=>{void importDataset(state);}));
 }
 function importDataset(state){
  const draftKey=state.activeLocationId+'|'+JSON.stringify(state.config);
  if(!keys.has(draftKey))keys.set(draftKey,wizard.newRegistrationKey());
  return runTask(()=>wizard.beginImport(),(token,{dataset})=>wizard.completeImport(token,{
   datasetId:dataset.id,name:dataset.name,version:dataset.version,rowCount:dataset.rowCount,columnCount:dataset.columnCount
  }),signal=>api.importSource(requestArgs(state,{registrationKey:keys.get(draftKey)}),{signal,...progressFor('Importing')}));
 }
 function suggestTypes(state){const p=source?pickPreview(state):null;if(!p)return null;const rows=p.headers===null&&headerRows.get(state.activeLocationId)?p.rows.slice(1):p.rows;return suggestColumnTypes(rows,state.preview.columnCount);}
 function suggestHeaders(state){return headerRows.get(state.activeLocationId)??true;}
 function loadFile(file,type,loaded,rerender){
  source=loaded??null;
  heldFile={blob:file,...type,options:loaded?.options??{}};
  if(loaded)setStatus('Source read.',null);
  rerender();
 }
 return Object.freeze({suggestTypes,suggestHeaders,renderLocation,renderPreview,renderValidate,renderImport,loadFile,reset,get busy(){return busy();}});
}
