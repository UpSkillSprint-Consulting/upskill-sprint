// The Import data window: one tab per sheet, with the first row, column names, columns and types to import, plus an
// Options window. It works on a bounded preview; the workspace worker reads and checks every row on OK.
import {
 describeImportFile,discoveryNotes,exceedsLimits,displayCell,fileSourceType,importLocations,
 reportToDiagnostics,safeText,suggestColumnTypes
} from './import-source.mjs';
import {COLUMN_TYPES as TYPES,cellAlignment} from './column-type.mjs';
import {createReshape,headerText} from './ingest/reshape.mjs';
import {MAX_SELECTED_LOCATIONS,columnLetters} from './source-location.mjs';
import {addSettingsSidebar} from './settings-sidebar.mjs';

const TYPE_NAMES=Object.fromEntries(TYPES);
const SHOWN_COLUMNS=100;
const DEFAULTS=Object.freeze({numericMissing:'',textMissing:'',skipBlankRows:true,padRows:true,cleanText:false,matchCase:false,
 encoding:'',delimiter:'',decimalSeparator:'.',path:'',nested:'reject'});
const REREAD=['encoding','delimiter','path','nested','padRows'];
const FORMULA_NOTE='Formulas are not evaluated; cached values are used';
const tokens=text=>[...new Set(text.split(',').map(value=>value.trim()).filter(Boolean))];
const plural=(count,word)=>count.toLocaleString('en')+' '+word+(count===1?'':'s');

// Names are text. A first row with a number, a date or true/false in it is data.
export function looksLikeNames(row){
 const values=row.filter(cell=>cell!==null&&cell!=='');
 return values.length>0&&values.every(cell=>typeof cell==='string'&&cell.trim()&&!Number.isFinite(Number(cell))&&!/^(?:true|false|\d{4}-\d{2}-\d{2})$/i.test(cell.trim()));
}

// One entry per sheet. An Excel sheet also offers its tables and named ranges.
export function describeSheets(source){
 const {discovery}=source,previews=discovery.previews??{},details=discovery.details??{};
 const range=location=>{
  const raw=previews[location.id],detail=details[location.id];
  const address=location.kind==='worksheet'?detail?.usedRange:detail?.dataAddress??location.address;
  return {location,raw,named:Array.isArray(raw?.headers),tooLarge:exceedsLimits(detail),empty:!raw||!raw.rowCount,
   baseRow:address?.firstRow??1,baseColumn:address?.firstColumn??1};
 };
 const sheets=new Map();
 for(const location of importLocations(source)){
  const id=location.sheet?.id??location.id;
  if(!sheets.has(id))sheets.set(id,{id,label:location.sheet?.name??location.label,hidden:false,ranges:[]});
  const sheet=sheets.get(id);
  sheet.ranges.push(range(location));
  if(location.kind==='worksheet')sheet.hidden=(details[location.id]?.visibility??'visible')!=='visible';
 }
 let first=true;
 return [...sheets.values()].map(sheet=>{
  const usable=sheet.ranges.find(choice=>!choice.tooLarge&&!choice.empty);
  const selected=!!usable&&!sheet.hidden&&first;
  if(selected)first=false;
  return selectRange({...sheet,selected,usable:!!usable},usable??sheet.ranges[0]);
 });
}
function selectRange(sheet,range){
 return Object.assign(sheet,{range,firstRow:range.baseRow,hasNames:null,excluded:new Set(),types:new Map()});
}

// Runs the import's own layout step on the preview rows, so the window shows what will be imported.
export function planSheet(sheet,options,textFile=false){
 const {range}=sheet,rows=range.raw?.rows??[],skip=range.named?0:sheet.firstRow-range.baseRow;
 // In a text file the first imported row sets the number of columns.
 const width=range.named?range.raw.headers.length:textFile?rows[skip]?.length??0:range.raw?.columnCount??0;
 const hasNames=range.named||(sheet.hasNames??(rows.length>skip+1&&looksLikeNames(rows[skip])));
 const columns=Array.from({length:width},(_,index)=>index);
 const layout={firstRow:skip+1,headers:range.named?'source':hasNames?'first':'none',columns,
  skipBlankRows:options.skipBlankRows,cleanText:options.cleanText,matchCase:options.matchCase};
 const run=types=>{
  const kept=[];let headers=null;
  if(!width)return {kept,headers};
  const reshape=createReshape(layout,types,{onStart:info=>{headers=info.headers;},onRow:cells=>{kept.push(cells);}});
  reshape.start({headers:range.named?range.raw.headers:null,columns:width});
  for(const row of rows)reshape.row(row);
  return {kept,headers};
 };
 const comma=options.decimalSeparator===',',numeric=new Set(tokens(options.numericMissing)),first=run(columns.map(()=>'mixed'));
 const suggested=suggestColumnTypes(first.kept.map(row=>row.map(cell=>numeric.has(String(cell))?null:
  comma&&typeof cell==='string'&&/^[+-]?\d*,\d+$/.test(cell)?cell.replace(',','.'):cell)),width);
 const types=columns.map(index=>{
  const chosen=sheet.types.get(index),guess=suggested[index];
  return chosen===undefined?(guess in TYPE_NAMES||guess==='integer'?guess:'mixed'):chosen==='number'&&guess==='integer'?'integer':chosen;
 });
 const {kept,headers}=options.matchCase?run(types):first;
 const names=columns.map(index=>{const name=headers?.[index]?.trim();return name?name.slice(0,4096):'Column '+(index+1);});
 return {width,skip,hasNames,layout,types,names,rows:kept,columns:columns.filter(index=>!sheet.excluded.has(index))};
}

export function createImportDialog({document,root=document.getElementById('pyplot-import-wizard'),live=null,onImported=()=>{},onClose=()=>{}}){
 const el=(tag,text,attributes={})=>{
  const node=document.createElement(tag);
  if(text!==undefined&&text!==null)node.textContent=text;
  for(const [name,value] of Object.entries(attributes))node.setAttribute(name,value);
  return node;
 };
 const button=(text,onClick)=>{const node=el('button',text,{type:'button'});node.addEventListener('click',onClick);return node;};
 const check=(text,checked,onChange)=>{
  const label=el('label',null,{class:'pp-import-check'}),input=el('input',null,{type:'checkbox'});
  input.checked=checked;input.addEventListener('change',()=>onChange(input.checked));
  label.append(input,text);return {label,input};
 };
 const select=(choices,value)=>{
  const node=el('select');
  for(const [id,text] of choices)node.append(el('option',text,{value:id}));
  node.value=value;return node;
 };
 const field=(text,control)=>{const label=el('label',null,{class:'pp-import-field'});label.append(el('span',text),control);return label;};

 const body=root.querySelector('#pp-import-body'),actions=root.querySelector('#pp-import-actions'),status=root.querySelector('#pp-import-status');
 const limit=live&&live.maxSourceBytes/1048576+' MiB';
 const picker=el('input',null,{type:'file',accept:'.csv,.tsv,.tab,.xlsx,.xlsm,.json','aria-label':'File to open'});
 picker.hidden=true;root.append(picker);
 picker.addEventListener('change',()=>{const file=picker.files?.[0];picker.value='';if(file)open(file);});

 let ready=false,file=null,type=null,options=DEFAULTS,source=null,sheets=[],active=0,task=null,preview=false,approved=null,keys=new Map(),optionsBox=null;
 const textFile=()=>type?.kind==='csv'||type?.kind==='tsv';
 const plan=sheet=>planSheet(sheet,options,type.kind!=='excel'&&!sheet.range.named);
 const say=(message,problem=false)=>{status.textContent=message;status.classList.toggle('pp-import-problem',problem);};
 function changed(){approved=null;say('');}
 function reset(){
  task?.abort();optionsBox?.remove();
  task=optionsBox=file=type=source=approved=null;options=DEFAULTS;sheets=[];active=0;preview=false;keys=new Map();say('');
 }

 function choose(){if(ready&&live&&!task)picker.click();}
 // `types` holds choices already made in the empty sheet, by column position.
 function open(next,nextType=fileSourceType(next.name),message='',types=new Map()){
  if(!ready||!live||task)return false;
  const problem=!nextType||!live.sources.includes(nextType.kind)?'Choose a CSV, TSV, Excel (.xlsx or .xlsm), or JSON file.':
   !next.size?'This file is empty. Choose a file that contains data.':
   next.size>live.maxSourceBytes?'This file exceeds '+limit+'. Choose a smaller file.':null;
  if(problem){say(problem,true);return false;}
  reset();file=next;type=nextType;
  void read(message,types);
  return true;
 }
 function readerOptions(){
  if(type.kind==='excel')return {};
  const raggedRows=options.padRows?'pad':'error';
  if(type.kind==='json')return {hasHeaders:false,raggedRows,path:options.path,nested:options.nested};
  return {hasHeaders:false,raggedRows,...(options.encoding?{encoding:options.encoding}:{}),...(options.delimiter?{delimiter:options.delimiter}:{})};
 }
 async function working(message,work){
  const controller=task=new AbortController();
  say(message);render();
  try{return await work(controller.signal);}
  catch(error){if(task===controller)say(controller.signal.aborted?'Cancelled.':error.message??'The file could not be read.',true);}
  finally{if(task===controller){task=null;render();}}
 }
 const progress=text=>{
  let shown=-1;
  return {onProgress(done,total){const step=10*Math.floor(10*done/total);if(step!==shown){shown=step;say(text+' '+step+'%');}}};
 };
 async function read(message='',types=new Map()){
  source=null;sheets=[];active=0;preview=false;approved=null;
  await working('Reading '+safeText(file.name)+'…',async signal=>{
   const discover=()=>api().discoverSource({blob:file,source:{kind:type.kind},format:type.format,options:readerOptions()},{signal,...progress('Reading the file…')});
   let result=await discover();
   // A JSON file can hold several tables. Start with the first; the others stay in the list.
   if(result.discovery.selectionRequired&&!options.path&&result.discovery.candidates?.length){
    options={...options,path:result.discovery.candidates[0].path};
    result=await discover();
   }
   signal.throwIfAborted();
   source=describeImportFile({file,...type,options:readerOptions(),result});
   sheets=describeSheets(source);
   if(sheets.length===1)for(const [index,chosen] of types)sheets[0].types.set(index,chosen);
   active=Math.max(0,sheets.findIndex(sheet=>sheet.selected));
   say(sheets.some(sheet=>sheet.usable)?message:'No data was found in this file.',!sheets.some(sheet=>sheet.usable));
  });
 }
 const api=()=>live.api;

 // Turns one sheet's settings into an import request. Throws a message for the person when they need to change something.
 function request(sheet,many){
  const result=plan(sheet),{range}=sheet,problem=message=>{throw Object.assign(new Error(message),{sheet});};
  if(!result.width)problem('There is no data at row '+sheet.firstRow+'. Choose another first row.');
  if(!result.columns.length)problem('Select at least one column to import.');
  const used=new Set();
  const unique=name=>{let next=name,number=2;while(used.has(next.toLowerCase()))next=name.slice(0,4000)+' ('+number+++')';used.add(next.toLowerCase());return next;};
  const missing={numeric:tokens(options.numericMissing),text:tokens(options.textMissing)};
  const columns=result.columns.map((index,position)=>{
   const columnType=result.types[index],list=columnType==='text'?missing.text:columnType==='mixed'?[...new Set([...missing.numeric,...missing.text])]:missing.numeric;
   return {id:'c'+(position+1),name:unique(result.names[index]),type:columnType,...(list.length?{missingTokens:list}:{})};
  });
  const label=safeText(file.name);
  return {blob:file,source:source.descriptor,format:type.format,location:range.location,options:readerOptions(),filename:file.name,
   reshape:{...result.layout,columns:result.columns},
   configuration:{version:1,name:many?label.slice(0,200)+' · '+safeText(sheet.label).slice(0,48):label.slice(0,255),hasHeaders:result.hasNames,columns,
    ...(textFile()&&options.decimalSeparator===','?{parser:{decimalSeparator:','}}:{})},
   preview:{rowCount:Math.max(1,result.rows.length),columnCount:columns.length,headers:result.columns.map(index=>result.names[index]),rows:[]}};
 }
 async function validate(sheet,args,signal){
  const hooks={signal,...progress('Checking every row'+(sheets.length>1?' of '+safeText(sheet.label):'')+'…')};
  let report=await api().validateSource(args,hooks);
  // Whole numbers in the preview can be followed by decimals further down.
  if(report.columns.some((column,index)=>column.invalid&&args.configuration.columns[index].type==='integer')){
   args.configuration.columns=args.configuration.columns.map((column,index)=>column.type==='integer'&&report.columns[index].invalid?{...column,type:'number'}:column);
   report=await api().validateSource(args,hooks);
  }
  const names=args.configuration.columns.map(column=>column.name);
  const bad=report.columns.findIndex(column=>column.invalid);
  if(bad>=0){
   const example=report.examples.find(item=>item.column===bad),column=args.configuration.columns[bad];
   const row=example&&(example.sourceRow??example.row)+sheet.range.baseRow-1;
   throw Object.assign(new Error('“'+safeText(names[bad]).slice(0,200)+'” has '+plural(report.columns[bad].invalid,'value')+' that cannot be read as '+
    (TYPE_NAMES[column.type]??'Numeric').toLowerCase()+(example?'. The first is in row '+row+' ('+safeText(example.reason).slice(0,200).replace(/\.$/,'')+')':'')+
    '. Change the column type, or open Options and enter the values that mean missing.'),{sheet});
  }
  if(!report.rows)throw Object.assign(new Error('There are no rows to import below row '+sheet.firstRow+'.'),{sheet});
  const diagnostics=reportToDiagnostics(report,{locationId:args.location.id,rowCount:report.rows,names});
  return diagnostics.entries.filter(entry=>entry.severity==='warning').map(entry=>(sheets.length>1?safeText(sheet.label)+': ':'')+entry.message+' ('+entry.occurrences.toLocaleString('en')+').');
 }
 async function submit(){
  if(task||!source)return;
  const chosen=sheets.filter(sheet=>sheet.selected);
  const many=sheets.filter(sheet=>sheet.usable).length>1;
  if(!chosen.length){say('Choose at least one sheet to import.',true);return;}
  if(chosen.length>MAX_SELECTED_LOCATIONS){say('Import up to '+MAX_SELECTED_LOCATIONS+' sheets at a time.',true);return;}
  if(live.canImport&&!live.canImport()){say('Finish the current workspace edit before importing.',true);return;}
  const imported=[];
  const show=sheet=>{active=sheets.indexOf(sheet);preview=false;};
  await working('Checking every row…',async signal=>{
   try{
    const jobs=chosen.map(sheet=>({sheet,args:request(sheet,many)})),warnings=[];
    // Every sheet is checked before any is imported.
    for(const {sheet,args} of jobs)warnings.push(...await validate(sheet,args,signal));
    signal.throwIfAborted();
    const signature=JSON.stringify(warnings);
    if(warnings.length&&approved!==signature){
     approved=signature;
     say(warnings.slice(0,4).join(' ')+(warnings.length>4?' And '+(warnings.length-4)+' more.':'')+' Choose Import anyway to continue.',true);
     return;
    }
    for(const {sheet,args} of jobs){
     // The same request keeps its key, so a retry cannot import a sheet twice.
     const id=JSON.stringify([args.location,args.reshape,args.options,args.configuration]);
     if(!keys.has(id))keys.set(id,globalThis.crypto.randomUUID());
     const {dataset}=await api().importSource({...args,registrationKey:keys.get(id)},{signal,...progress('Importing '+safeText(sheet.label)+'…')});
     imported.push(dataset);sheet.selected=false;
    }
   }catch(error){
    if(error.sheet)show(error.sheet);
    if(!imported.length||signal.aborted&&!ready)throw error;
    throw new Error('Imported '+plural(imported.length,'sheet')+' of '+chosen.length+'. '+(signal.aborted?'The rest were cancelled.':error.message));
   }
  });
  if(imported.length!==chosen.length)return;
  const message=imported.length>1?'Imported '+imported.length+' worksheets.':
   'Imported '+safeText(imported[0].name)+' · '+plural(imported[0].rowCount,'row')+' × '+plural(imported[0].columnCount,'column')+'.';
  reset();render();onClose();onImported(imported.at(-1),message);
 }
 function cancel(){
  if(task&&source){task.abort();return;}
  reset();render();onClose();
 }

 function openOptions(event){
  if(task||!file)return;
  const trigger=event.currentTarget,box=optionsBox=el('dialog',null,{class:'pp-wizard pp-import-options','aria-labelledby':'pp-import-options-title'});
  const draft={...options},form=el('form',null,{method:'dialog'});
  const text=(label,key,hint)=>{const input=el('input',null,{type:'text',maxlength:'500',placeholder:hint,autocomplete:'off'});input.value=draft[key];input.addEventListener('input',()=>{draft[key]=input.value;});return field(label,input);};
  const flag=(label,key)=>check(label,draft[key],value=>{draft[key]=value;}).label;
  const list=(label,key,choices)=>{const input=select(choices,draft[key]);input.addEventListener('change',()=>{draft[key]=input.value;});return field(label,input);};
  const group=(title,...items)=>{const set=el('fieldset');set.append(el('legend',title),...items);form.append(set);};
  box.append(el('h2','Options',{id:'pp-import-options-title'}));
  group('Missing data',el('p','What values represent missing data in your file? Separate them with commas. Empty cells are always missing.',{class:'pp-note'}),
   text('Numeric columns','numericMissing','For example: *, NA, -999'),text('Text columns','textMissing','For example: N/A, none'),
   flag('Do not import blank rows','skipBlankRows'),
   ...(type.kind==='excel'?[]:[flag('Add missing values to rows that are too short','padRows')]));
  group('Text columns',flag('Remove nonprintable characters and extra spaces','cleanText'),
   flag('Correct case mismatches (uses the first spelling found)','matchCase'));
  if(textFile())group('Text file',
   list('Separator','delimiter',type.kind==='tsv'?[['','Tab']]:[['','Detect automatically'],[',','Comma'],[';','Semicolon'],['\t','Tab'],['|','Pipe']]),
   list('Decimal point','decimalSeparator',[['.','1.5 (point)'],[',','1,5 (comma)']]),
   list('Text encoding','encoding',[['','UTF-8 (default)'],['windows-1252','Windows-1252 (older Excel CSV)'],['utf-16le','UTF-16 LE'],['utf-16be','UTF-16 BE']]));
  if(type.kind==='json')group('JSON file',list('Values that contain other values','nested',[['reject','Do not import'],['json-text','Keep as text']]));
  const close=()=>{if(optionsBox===box)optionsBox=null;box.close?.();box.remove();if(trigger?.isConnected)trigger.focus();else root.querySelector('#pp-import-options')?.focus();};
  const buttons=el('div',null,{class:'pp-import-actions pp-plot-setup-footer'});
  buttons.append(el('span',null,{class:'pp-spacer'}),el('button','OK',{type:'submit',class:'pp-primary'}),button('Cancel',close));form.append(buttons);
  form.addEventListener('submit',event=>{
   event.preventDefault();
   const reread=REREAD.some(key=>draft[key]!==options[key])&&type.kind!=='excel';
   options=draft;changed();render();close();
   if(reread)void read();
  });
  box.addEventListener('cancel',event=>{event.preventDefault();close();});
  box.addEventListener('keydown',event=>event.stopPropagation());
  box.append(form);root.append(box);
  addSettingsSidebar({document,container:box,content:form});
  if(box.showModal)box.showModal();else box.setAttribute('open','');
  form.querySelector('input').focus();
 }

 function renderTabs(){
  const list=el('div',null,{role:'tablist','aria-label':'Sheets in this file',class:'pp-import-tabs'});
  sheets.forEach((sheet,index)=>{
   const tab=button(safeText(sheet.label)+(sheet.hidden?' (hidden)':''),()=>activate(index));
   tab.id='pp-import-tab-'+index;
   tab.setAttribute('role','tab');tab.setAttribute('aria-selected',String(index===active));tab.setAttribute('aria-controls','pp-import-sheet');
   tab.tabIndex=index===active?0:-1;
   if(sheet.selected){const mark=el('span','✓ ',{'aria-hidden':'true'});tab.prepend(mark);tab.setAttribute('aria-description','Will be imported');}
   list.append(tab);
  });
  function activate(index){if(task)return;active=index;preview=false;render();body.querySelector('[role=tab][aria-selected=true]').focus();}
  list.addEventListener('keydown',event=>{
   const next={ArrowLeft:active-1,ArrowRight:active+1,Home:0,End:sheets.length-1}[event.key];
   if(next===undefined)return;
   event.preventDefault();activate((next+sheets.length)%sheets.length);
  });
  return list;
 }
 // Columns as they are in the file: letters, a checkbox and a type each. Rows above the first imported row are dimmed.
 function renderFile(sheet,result){
  const {range}=sheet,rows=range.raw?.rows??[],shown=Math.min(result.width,SHOWN_COLUMNS),table=el('table',null,{class:'pp-import-grid'});
  table.append(el('caption','Columns to import and their types',{class:'pp-visually-hidden'}));
  const head=el('thead'),letters=el('tr'),types=el('tr');
  letters.append(el('td'));types.append(el('td'));
  const cells=Array.from({length:shown},()=>[]);
  for(let index=0;index<shown;index++){
   const letter=columnLetters(range.baseColumn+index),included=!sheet.excluded.has(index);
   const {label,input}=check(letter,included,value=>{
    if(value)sheet.excluded.delete(index);else sheet.excluded.add(index);
    kind.disabled=!value;for(const cell of cells[index])cell.classList.toggle('pp-import-off',!value);
    changed();setCount();
   });
   input.setAttribute('aria-label','Import column '+letter+', '+safeText(result.names[index]));
   const heading=el('th',null,{scope:'col'});heading.append(label);letters.append(heading);
   const value=result.types[index]==='integer'?'number':result.types[index];
   const kind=select(TYPES,value);kind.disabled=!included;
   kind.setAttribute('aria-label','Type of column '+letter);
   kind.addEventListener('change',()=>{
    sheet.types.set(index,kind.value);changed();
    for(const cell of cells[index])if(cell.dataset.align)cell.dataset.align=cellAlignment(cell.textContent,kind.value);
   });
   const cell=el('td');cell.append(kind);types.append(cell);
  }
  head.append(letters,types);table.append(head);
  const data=el('tbody');
  const line=(number,values,names,off)=>{
   const row=el('tr',null,names?{class:'pp-import-names'}:off?{class:'pp-import-off'}:{});
   row.append(el('th',number,{scope:'row'}));
   for(let index=0;index<shown;index++){
    const cell=el('td',String(displayCell(values[index]??null)??''));
    if(!names)cell.dataset.align=cellAlignment(values[index]??null,sheet.types.get(index)??result.types[index]);
    if(sheet.excluded.has(index))cell.classList.add('pp-import-off');
    cells[index].push(cell);row.append(cell);
   }
   data.append(row);
  };
  if(range.named)line('Names',range.raw.headers,true,false);
  rows.forEach((row,index)=>line(String(range.baseRow+index),row,!range.named&&result.hasNames&&index===result.skip,index<result.skip));
  table.append(data);return table;
 }
 // The worksheet as it will be after the import.
 function renderWorksheet(sheet,result){
  const table=el('table',null,{class:'pp-import-grid'}),head=el('thead'),numbers=el('tr'),names=el('tr'),data=el('tbody');
  table.append(el('caption','Preview of the worksheet',{class:'pp-visually-hidden'}));
  const args=result.columns.length?request(sheet,false).configuration.columns.slice(0,SHOWN_COLUMNS):[];
  numbers.append(el('td'));names.append(el('td'));
  args.forEach((column,position)=>{
   const mark=column.type==='text'?'-T':['date','time','datetime'].includes(column.type)?'-D':'';
   numbers.append(el('th','C'+(position+1)+mark,{scope:'col'}));names.append(el('td',safeText(column.name)));
  });
  names.className='pp-import-names';head.append(numbers);data.append(names);
  result.rows.forEach((row,index)=>{
   const line=el('tr');line.append(el('th',String(index+1),{scope:'row'}));
   args.forEach((column,position)=>{
    const value=row[result.columns[position]],missing=value!==null&&column.missingTokens?.includes(String(value));
    const cell=el('td',missing?'':String(displayCell(value)??''));cell.dataset.align=cellAlignment(value,column.type);line.append(cell);
   });
   data.append(line);
  });
  table.append(head,data);return table;
 }
 function setCount(){
  const count=body.querySelector('#pp-import-count');if(!count)return;
  const sheet=sheets[active],result=plan(sheet),total=sheets.filter(item=>item.selected).length;
  count.textContent=result.columns.length.toLocaleString('en')+' of '+plural(result.width,'column')+' selected'+
   (sheets.length>1?' · '+total+' of '+sheets.length+' sheets will be imported':'')+
   (result.width>SHOWN_COLUMNS?' · the first '+SHOWN_COLUMNS+' columns are shown':'');
 }
 function renderSheet(){
  const sheet=sheets[active],{range}=sheet,panel=el('div',null,{id:'pp-import-sheet',class:'pp-import-sheet'});
  if(sheets.length>1){panel.setAttribute('role','tabpanel');panel.setAttribute('aria-labelledby','pp-import-tab-'+active);}
  if(sheets.length>1){
   const include=check('Import this sheet',sheet.selected,value=>{sheet.selected=value;changed();render('[data-import-sheet]');});
   include.input.dataset.importSheet='';include.input.disabled=!sheet.usable;panel.append(include.label);
  }
  if(!sheet.usable){panel.append(el('p',sheet.ranges.some(choice=>choice.tooLarge)?'This sheet is too large to import. Export fewer rows or columns.':'This sheet is empty.',{class:'pp-note'}));return panel;}
  const settings=el('div',null,{class:'pp-import-settings'});
  const candidates=source.discovery.candidates??[];
  if(sheet.ranges.length>1){
   const choice=select(sheet.ranges.map((item,index)=>[String(index),item.location.kind==='worksheet'?'Whole sheet':safeText(item.location.label)+(item.tooLarge?' (too large)':item.empty?' (empty)':'')]),String(sheet.ranges.indexOf(range)));
   [...choice.options].forEach((option,index)=>{option.disabled=sheet.ranges[index].tooLarge||sheet.ranges[index].empty;});
   choice.dataset.importRange='';
   choice.addEventListener('change',()=>{selectRange(sheet,sheet.ranges[Number(choice.value)]);changed();render('[data-import-range]');});
   settings.append(field('Import from',choice));
  }else if(candidates.length>1&&options.path){
   const choice=select(candidates.map(({path})=>[path,safeText(path)]),options.path);
   choice.addEventListener('change',()=>{options={...options,path:choice.value};void read();});
   settings.append(field('Table in this file',choice));
  }
  const result=plan(sheet);
  if(range.named)settings.append(el('p','Column names come from the '+(type.kind==='json'?'file':'table')+'.',{class:'pp-note'}));
  else{
   const last=range.baseRow+Math.max(1,range.raw.rows.length)-1;
   const first=el('input',null,{type:'number',min:String(range.baseRow),max:String(last),step:'1',inputmode:'numeric','data-import-first':''});
   first.value=String(sheet.firstRow);
   first.addEventListener('change',()=>{
    const value=Number(first.value);
    if(!Number.isInteger(value)||value<range.baseRow||value>last){first.value=String(sheet.firstRow);say('First row to import can be '+range.baseRow+' to '+last+'.',true);return;}
    sheet.firstRow=value;if(textFile())sheet.excluded.clear();changed();render('[data-import-first]');
   });
   const names=check('Data has column names',result.hasNames,value=>{sheet.hasNames=value;changed();render('[data-import-names]');});
   names.input.dataset.importNames='';
   settings.append(field('First row to import',first),names.label);
  }
  const toggle=button(preview?'Back to file columns':'Preview worksheet',()=>{preview=!preview;render('.pp-import-toggle');});
  toggle.className='pp-import-toggle';settings.append(el('span',null,{class:'pp-spacer'}),toggle);
  const scroll=el('div',null,{class:'pp-table-scroll pp-import-scroll',tabindex:'0',role:'region','aria-label':preview?'Preview of the worksheet':'Preview of the file'});
  scroll.append(preview?renderWorksheet(sheet,result):renderFile(sheet,result));
  panel.append(settings,scroll,el('p',null,{id:'pp-import-count',class:'pp-note'}));
  if(range.raw.rowCount>range.raw.rows.length)panel.append(el('p','Showing the first '+range.raw.rows.length+' of '+range.raw.rowCount.toLocaleString('en')+' rows. Every row is checked before it is imported.',{class:'pp-note'}));
  return panel;
 }
 function renderHelp(){
  const help=el('details',null,{class:'pp-import-help'}),list=el('ul');
  for(const text of [
   'First row to import: raise it to skip a title or notes above your data.',
   'Data has column names: clear it if the first row is already data.',
   'Clear a column’s checkbox to leave it out. Use the list under it to change its type.',
   'Options: say which values mean missing, skip blank rows, and tidy text.',
   'The file stays in your browser. Nothing is uploaded.'
  ])list.append(el('li',text));
  help.append(el('summary','Help'),list);return help;
 }
 function render(focus){
  const scroll=body.querySelector('.pp-import-scroll'),left=scroll?.scrollLeft??0,inside=body.contains(document.activeElement)||actions.contains(document.activeElement);
  body.replaceChildren();actions.replaceChildren();root.setAttribute('aria-busy',String(!!task));
  if(!ready)return;
  if(!live){body.append(el('p','Files can be opened on upskillsprint.com. This preview site cannot import them.',{class:'pp-note'}));return;}
  if(!file){
   const start=button('Choose a file…',choose);start.className='pp-primary';
   body.append(el('p','Open a CSV, TSV, Excel or JSON file up to '+limit+'. The file stays in your browser.',{class:'pp-note'}),start);
   if(inside)start.focus();return;
  }
  const name=el('p',null,{class:'pp-import-file'});name.append(el('strong',safeText(file.name)));
  const another=button('Choose another file…',choose);another.disabled=!!task;name.append(another);body.append(name);
  if(source&&sheets.length){
   const content=el('div');content.inert=!!task;
   const notes=discoveryNotes({...source.discovery,notes:source.discovery.notes?.filter(note=>note!==FORMULA_NOTE)});
   if(sheets.length>1)content.append(renderTabs());
   content.append(renderSheet());
   if(notes.length){const about=el('details',null,{class:'pp-import-help'}),list=el('ul');for(const note of notes)list.append(el('li',safeText(note)));about.append(el('summary','Notes about this file ('+notes.length+')'),list);content.append(about);}
   body.append(content);setCount();
   const next=content.querySelector('.pp-import-scroll');if(next)next.scrollLeft=left;
  }
  const more=button('Options…',openOptions);more.id='pp-import-options';
  const ok=button(approved?'Import anyway':'OK',()=>void submit()),stop=button('Cancel',cancel);
  ok.className='pp-primary';ok.id='pp-import-ok';stop.id='pp-import-cancel';
  more.disabled=!!task;ok.disabled=!!task||!source||!sheets.some(sheet=>sheet.usable);
  actions.append(more,el('span',null,{class:'pp-spacer'}),ok,stop);
  body.append(renderHelp());
  if(typeof focus==='string')body.querySelector(focus)?.focus();
  else if(inside)(task?stop:ok.disabled?another:ok).focus();
 }
 return Object.freeze({
  open,choose,
  // Opening the window from a menu goes straight to the file list, as in Minitab.
  start(){if(!file)choose();},
  show(state){
   const next=state==='ready';
   if(next===ready)return;
   ready=next;root.hidden=!ready;if(!ready)reset();render();
  },
  dispose(){ready=false;reset();body.replaceChildren();actions.replaceChildren();picker.remove();}
 });
}
