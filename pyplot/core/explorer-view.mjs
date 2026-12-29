import {cellAlignment,columnTypeName,createTypeSelect,typeSelectKeys} from './column-type.mjs';
import {TYPES} from './dataset.mjs';
import {EXPLORER_PAGE_ROWS,EXPLORER_PAGE_COLUMNS} from './explorer-data.mjs';
import {SHEET_COLUMNS,saveBeforeClicks} from './sheet-size.mjs';
import {createSheetExtension} from './sheet-extension.mjs';
import {createCellEditor} from './cell-editor.mjs';
import {EMPTY_HEADING,createSheetPanels,createStatsFlyout,menuKeys,placeMenu,sheetCommands,CLEAN_COMMANDS} from './sheet-menu.mjs';
import {cleanMessage} from './column-clean.mjs';
import {MARK_KINDS} from './column-marks.mjs';
import {TEMPORAL_TYPES} from './temporal.mjs';
import {formatExplorerValue,parseExplorerEdit} from './explorer-values.mjs';
import {createValidationView} from './validation-view.mjs';
import {worksheetPasteCells,worksheetClearCells} from './worksheet-paste.mjs';
import {worksheetRange,worksheetClipboardText} from './worksheet-selection.mjs';
import {worksheetSettings} from './worksheet-settings.mjs';
import {registerWorkspaceSample} from './workspace-navigation.mjs';
import {doeNumberText} from './doe-display.mjs';
export {formatExplorerValue,parseExplorerEdit};

const ROW_HEIGHT=32, STEP=EXPLORER_PAGE_ROWS-16;
const asText=value=>Object.is(value,-0)?'-0':String(value);

export function createExplorerView({document,api,managed=false,onChanged=()=>{},onDataset=()=>{},onConfigurationChanged=()=>{}}){
 const root=document.getElementById('pp-explorer');
 const ids=['dataset','refresh','sample','cancel','status','work','query','search','column','filter','sort','rows-prev','rows-next',
  'cols-prev','cols-next','scroll','table','caption','head','body','dataset-profile','column-profile','profile','override','type','cell','edit','edit-label','kind','value','discard','pin'];
 const el=Object.fromEntries(ids.map(id=>[id,document.getElementById('pe-'+id)]));
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const option=(name,value)=>{const n=node('option',name);n.value=value;return n;};
 const setOptions=(select,entries)=>select.replaceChildren(...entries.map(([value,name])=>option(name,value)));
 let ready=false,generation=0,active=null,wanted=null,datasets=[],current=null,view={},tile=null,columnOffset=0,selected=null,draft=null,readOnly=false,restored=null;
 let range=null,anchor=null;
 // What is highlighted, by ID, so it survives scrolling, a rename or an edit: {mode:'cell'|'column'|'row',rowId,columnId}.
 let highlight=null,scrollAfterLoad=null,focusHeader=null,afterLoad=null,resume=false,longCell=null,columnNote='';
 const settings=worksheetSettings(document);
 const displayCell=(value,type)=>typeof value==='number'&&!TEMPORAL_TYPES.includes(type)&&
  (current?.source?.doe||current?.source?.factorialDefinition)?doeNumberText(value):formatExplorerValue(value,type);
 let visibleHeader=null;
 let requestedRow=null,runCommand=async()=>{};
 const copy=document.getElementById('pe-copy');
 const rangeStatus=document.getElementById('pe-selection');
 const cut=document.getElementById('pe-cut'),paste=document.getElementById('pe-paste');
 const undo=document.getElementById('pe-undo'),redo=document.getElementById('pe-redo');
 const structure=document.getElementById('pe-structure');
 const editHistory=new Map();
 const worksheet=managed&&copy&&rangeStatus;
 const pageColumns=worksheet?SHEET_COLUMNS:EXPLORER_PAGE_COLUMNS;
 const rename=document.getElementById('pe-rename-column');
 const columnName=document.getElementById('pe-column-name');
 const appliedView=document.getElementById('pp-applied-sheet-view');
 function showAppliedView(){
  const shown=current?.rowFilter&&'Filter on'+(tile?.allRows===undefined?'':': '+(viewingRows()?'':tile.total.toLocaleString('en')+' of ')+tile.allRows.toLocaleString('en')+' rows');
  if(appliedView)appliedView.textContent=[shown,view.search?.trim()&&'Search active',view.filter&&'Filtered',view.sort&&'Sorted'].filter(Boolean).join(' · ');
 }
 // Another search narrows what is shown, so the row count then says nothing about the filter.
 const viewingRows=()=>Boolean(view.search?.trim()||view.filter);
 const cache=new Map();
 const currentKey=()=>({datasetId:current.id,version:current.version});
 const chooseColumn=()=>current?.columns.find(c=>c.id===el.column.value);
 // What a change did, and the view it belongs to. Loading more rows of that view, as scrolling does, keeps it.
 let notice=null;
 const status=text=>{notice=null;el.status.textContent=text;};
 const dirty=()=>draft&&(draft.kind!==el.kind.value||draft.initial!==el.value.value);
 const canLeave=()=>{
  if(!dirty())return true;
  status('Save or discard the current cell edit first.');return false;
 };
 setOptions(el.type,TYPES.map(type=>[type,type]));
 if(managed)for(const control of [el.dataset.closest('label'),el.refresh,el.sample])control.hidden=true;
 if(worksheet){
  el.table.setAttribute('role','grid');
  el.table.setAttribute('aria-multiselectable','true');
  document.getElementById('pe-selection-controls').hidden=false;
 }
 const validation=createValidationView({document,api,setStatus:status,
  context:()=>({dataset:current,key:current?currentKey():null,column:chooseColumn(),readOnly}),
  run:job=>current&&canLeave()?run(job):undefined,
  selectColumn:id=>{
   if(!current||active||!canLeave())return;
   el.column.value=id;
   el.column.dispatchEvent(new document.defaultView.Event('change'));
  },
  locate:(issue,columnId)=>{
   if(!current||active||!canLeave())return;
   view={};el.search.value=el.filter.value=el.sort.value='';showAppliedView();cache.clear();
   if(el.column.value!==columnId){el.column.value=columnId;el.type.value=chooseColumn().type;validation.columnChanged(chooseColumn());}
   columnOffset=Math.floor(current.columns.findIndex(c=>c.id===columnId)/pageColumns)*pageColumns;
   selected={id:issue.rowId,index:issue.rowIndex};draft=null;
   goToRow(issue.rowIndex);
   el.scroll.focus({preventScroll:true});
  },
  committed:(next,columnId)=>{
   const index=datasets.findIndex(item=>item.id===next.id);
   if(index>=0)datasets[index]=next;
   setOptions(el.dataset,datasets.map(item=>[item.id,item.name+' · v'+item.version]));
   choose(next,columnId);wanted=0;
   onChanged();
  }
 });

 function setBusy(busy,cancellable=false){
  el.dataset.disabled=busy||!datasets.length;el.column.disabled=busy;
  el.refresh.disabled=el.sample.disabled=busy;
  el.cancel.hidden=!busy||!cancellable;
  el.query.querySelector('button[type="submit"]').disabled=busy;
  const clearView=document.getElementById('pp-clear-worksheet-view');
  if(clearView)clearView.disabled=busy;
  for(const form of [el.edit,el.override])form.querySelector('button[type="submit"]').disabled=busy||readOnly;
  el['dataset-profile'].disabled=el['column-profile'].disabled=el.cell.disabled=el.discard.disabled=busy;
  el.scroll.setAttribute('aria-busy',String(busy));
  if(worksheet&&rename)for(const field of rename.elements)field.disabled=busy||readOnly;
  updateWorksheetControls();
  validation.setBusy(busy);
 }
 function run(job,{cancellable=true,onError,keepNotice=false}={}){
  if(!ready||active)return;
  const controller=new AbortController(),ticket=generation;
  const startFocus=document.activeElement;
  const currentView=()=>ready&&ticket===generation;
  active=controller;setBusy(true,cancellable);if(!keepNotice||notice?.view!==view)status('Working…');
  if(cancellable&&root.contains(startFocus)&&startFocus.disabled)el.cancel.focus({preventScroll:true});
  return Promise.resolve().then(()=>job(controller.signal,currentView)).catch(error=>{
   if(currentView()){
    const cancelled=error?.code==='ABORTED';
    onError?.(cancelled);
    status(cancelled?'Operation cancelled.':error?.message??'Explorer operation failed.');
   }
  }).finally(()=>{
   if(active!==controller)return;
   active=null;
   if(currentView()){
    const returnFocus=document.activeElement===el.cancel;
    setBusy(false);
    if(wanted!==null){const offset=wanted;wanted=null;load(offset);}
    if(returnFocus&&!active&&(startFocus?.isConnected&&!startFocus.disabled))startFocus.focus({preventScroll:true});
    else if(returnFocus&&!active)el.scroll.focus({preventScroll:true});
   }
  });
 }
 function list(signal,isCurrent,prefer){
  return api.list().then(result=>{
   if(!isCurrent())return;
   datasets=result.datasets;
   setOptions(el.dataset,datasets.map(item=>[item.id,item.name+' · v'+item.version]));
   const next=datasets.find(item=>item.id===(prefer??current?.id??result.activeId))??datasets[0];
   choose(next);
   if(next)wanted=0;
   else status('No datasets in this workspace. Open the sample or refresh after registering data.');
  });
 }
 function choose(dataset,columnId){
  if(dataset?.id===current?.id)extension?.clear();else{extension?.forget();cells?.close();}
  // A sort stays through edits of the same worksheet.
  const sort=worksheet&&dataset?.id===current?.id&&dataset?.columns.some(column=>column.id===view.sort?.columnId)?view.sort:null;
  clearRange(dataset?.id!==undefined&&dataset.id===current?.id);current=dataset??null;view=sort?{sort}:{};columnOffset=0;tile=null;selected=null;draft=null;wanted=null;requestedRow=null;cache.clear();
  onDataset(current,{historical:readOnly});
  el.body.replaceChildren();el.head.replaceChildren();el.caption.textContent='';
  el.table.removeAttribute('aria-rowcount');el.table.removeAttribute('aria-colcount');
  el.profile.textContent=el['edit-label'].textContent='';el.search.value=el.filter.value=el.sort.value='';
  showAppliedView();
  el.kind.value='text';el.type.value='unknown';
  el.work.hidden=!current;el.edit.hidden=el.cell.hidden=true;el.value.value='';el.scroll.scrollTop=0;
  el.pin.textContent=current?current.name+' · v'+current.version+(readOnly?' · Historical version (read-only)':''):'';
  el.override.hidden=readOnly;
  if(worksheet)el.table.setAttribute('aria-readonly',String(readOnly));
  if(rename)rename.hidden=!worksheet||!current||readOnly;
  if(structure){
   structure.hidden=!worksheet||!current||readOnly;
   structure.open=false;
   structure.querySelector('form').reset();
   updateStructureControls();
  }
  if(!current){setOptions(el.column,[]);validation.reset(null);return;}
  el.dataset.value=current.id;
  setOptions(el.column,current.columns.map(c=>[c.id,c.name]));
  if(columnId&&current.columns.some(c=>c.id===columnId))el.column.value=columnId;
  el.type.value=chooseColumn()?.type??'unknown';
  if(worksheet&&columnName)columnName.value=chooseColumn()?.name??'';
  validation.reset(chooseColumn());
 }
 function spacer(height,width){
  const tr=node('tr'),td=node('td');tr.className='pe-spacer';tr.setAttribute('aria-hidden','true');td.colSpan=width;
  td.style.height=height+'px';tr.append(td);return tr;
 }
 function clearRange(keepHighlight=false){
  range=anchor=null;
  if(!keepHighlight)highlight=null;
  if(worksheet){
   if(paste){paste.open=false;paste.querySelector('form').reset();}
   rangeStatus.textContent='';updateWorksheetControls();
  }
 }
 function selectRange(point,extend,mode){
  if(!extend||!anchor)anchor=point;
  range=worksheetRange(tile,anchor,point,mode);
  if(!range)return;
  for(const cell of el.body.querySelectorAll('[data-pe-column]')){
   const row=Number(cell.dataset.pePosition),column=Number(cell.dataset.peColumn);
   cell.setAttribute('aria-selected',String(inRange(row,column)));
  }
  highlight=mode==='page'?null:{mode:mode??'cell',rowId:tile.rows[point.row].id,columnId:tile.columns[point.column].id,
   ...(mode==='column'?{columnIds:tile.columns.slice(range.left,range.right+1).map(({id})=>id)}:{})};
  if(mode!=='column'&&columnNote&&el.status.textContent===columnNote)status('');
  showHighlight();
  updateWorksheetControls();
  rangeStatus.textContent=(range.bottom-range.top+1)+' × '+(range.right-range.left+1)+' cells selected in this page';
 }
 // Headings and row numbers are marked for the whole selection. One selected cell also lights up its row and column.
 function showHighlight(){
  if(!worksheet)return;
  const {mode}=highlight??{},focus=mode==='cell'&&settings.on('focus');
  const row=mode&&mode!=='column'?tile.rows.findIndex(item=>item.id===highlight.rowId):-1;
  const column=mode&&mode!=='row'?tile.columns.findIndex(item=>item.id===highlight.columnId):-1;
  const many=range&&(range.top!==range.bottom||range.left!==range.right);
  el.table.classList.toggle('pp-sheet-many',Boolean(many));
  for(const cell of el.body.querySelectorAll('[data-pe-column]'))
   cell.classList.toggle('pp-sheet-focus',focus&&(Number(cell.dataset.pePosition)===row||Number(cell.dataset.peColumn)===column));
  [...el.head.querySelectorAll('[data-pe-column-id]')].forEach((heading,index)=>{
   heading.classList.toggle('pp-sheet-current',focus&&index===column||mode!=='row'&&Boolean(many)&&index>=range.left&&index<=range.right||mode==='column'&&index===column);
   heading.setAttribute('aria-selected',String(mode==='column'&&(index===column||Boolean(range)&&index>=range.left&&index<=range.right)));
  });
  [...el.body.querySelectorAll('th[scope="row"]')].forEach((heading,index)=>{
   heading.classList.toggle('pp-sheet-current',focus&&index===row||mode!=='column'&&Boolean(many)&&index>=range.top&&index<=range.bottom||mode==='row'&&index===row);
  });
 }
 function selectHeading(index,extend){
  if(!tile?.rows.length||!ready||active||!canLeave())return false;
  selectRange({row:0,column:index},extend&&highlight?.mode==='column','column');
  // The cell editor belongs to one cell, so it closes. The column tools follow the heading.
  selected=null;draft=null;el.edit.hidden=el.cell.hidden=true;
  for(const pick of el.body.querySelectorAll('[data-pe-row]'))pick.setAttribute('aria-pressed','false');
  const {id}=tile.columns[index];
  if(el.column.value!==id){el.column.value=id;el.column.dispatchEvent(new document.defaultView.Event('change'));}
  describeSelection();
  return true;
 }
 function describeSelection(){
  if(!range||!tile)return;
  const count=range.bottom-range.top+1,all=count===tile.total;
  if(highlight?.mode==='column')status(columnNote=rangeStatus.textContent=(range.left===range.right?'Column C'+(tile.columnOffset+range.left+1):(range.right-range.left+1)+' columns')+
   ' selected. '+(all?'Copy takes all '+count+' rows.':'Copy takes the '+count+' rows loaded here, not all '+tile.total+'.'));
 }
 function copiedMessage(){
  const count=range.bottom-range.top+1;
  return highlight?.mode==='column'&&count<tile.total?'Copied '+count+' of '+tile.total+' rows. Scroll to load and copy the others.':'Worksheet selection copied.';
 }
 function renameHeading(index,heading){
  if(!tile||!ready||active||heading.querySelector('input')||!canLeave())return;
  if(readOnly){status('This is an earlier version. Open the current one to rename a column.');return;}
  const column=tile.columns[index],before=[...heading.childNodes],input=node('input');
  input.type='text';input.value=column.name;input.maxLength=4096;input.className='pp-sheet-rename';
  input.setAttribute('aria-label','New name for column C'+(tile.columnOffset+index+1));
  let open=true;
  const close=(save,byKey)=>{
   if(!open)return;
   open=false;
   const name=input.value.trim();
   heading.replaceChildren(...before);
   if(byKey)heading.focus({preventScroll:true});
   if(save&&name&&name!==column.name)renameTo(column,name,byKey);
   else if(save&&!name)status('A column needs a name. The old one was kept.');
  };
  input.addEventListener('keydown',event=>{
   event.stopPropagation();
   if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();close(event.key==='Enter',true);}
  });
  input.addEventListener('blur',()=>close(true,false));
  heading.replaceChildren(...before.filter(item=>!item.classList.contains('pp-sheet-name')),input);
  input.focus();input.select();
 }
 function changeColumn(column,change,{refocus,onError,done=()=>null}={}){
  // Row positions do not hold in a search.
  const place=tile&&!view.search?.trim()&&!view.filter?{offset:tile.offset,columnOffset,top:el.scroll.scrollTop,left:el.scroll.scrollLeft}:null;
  return run(async(signal,isCurrent)=>{
   const next=await change(signal);
   if(!isCurrent())return;
   choose(next,column.id);wanted=0;
   if(place){columnOffset=place.columnOffset;wanted=place.offset;scrollAfterLoad=place;}
   if(refocus)focusHeader=refocus;
   afterLoad=done(next);
   onChanged();
  },{onError});
 }
 const renameTo=(column,name,refocus=false)=>changeColumn(column,
  signal=>api.revise(current.id,current.version,{columns:[{id:column.id,name}]},{signal}),{refocus:refocus&&{id:column.id}});
 // A type says how to read the stored values. The values stay as they are, so any change can be taken back.
 function changeType(index,select){
  const column=tile.columns[index],shown=column.type==='integer'?'number':column.type,type=select.value;
  const restore=()=>{select.value=shown;};
  if(type===shown)return;
  if(!ready||active||readOnly||!canLeave()){restore();return;}
  const name='C'+(tile.columnOffset+index+1)+' ('+column.name.slice(0,80)+')';
  void changeColumn(column,signal=>api.explorerOverride({datasetId:current.id,version:current.version,columnId:column.id,type},{signal}),{
   refocus:{id:column.id,type:true},onError:restore,
   done:({validation})=>{
    const unread=(validation?.counts?.invalid??0)+(validation?.counts?.unresolved??0);
    return name+' is now '+columnTypeName(type)+'.'+(unread?' '+unread.toLocaleString('en')+(unread===1?' value does':' values do')+
     ' not fit and will be left out of analyses. Choose '+columnTypeName(column.type)+' to go back.':'');
   }
  });
 }
 if(worksheet){
  const headingOf=event=>event.target.closest('.pp-column-type, .pp-sheet-open')?null:event.target.closest('[data-pe-column-id]');
  const indexOf=heading=>[...el.head.querySelectorAll('[data-pe-column-id]')].indexOf(heading);
  el.head.addEventListener('click',event=>{
   const heading=headingOf(event);
   if(!heading||heading.querySelector('input')||!settings.on('column'))return;
   if(selectHeading(indexOf(heading),event.shiftKey))heading.focus({preventScroll:true});
  });
  el.head.addEventListener('change',event=>{
   const select=event.target.closest('.pp-column-type');
   if(select&&!select.closest('.pp-sheet-extra'))changeType(indexOf(select.closest('[data-pe-column-id]')),select);
  });
  el.head.addEventListener('keydown',event=>{
   const heading=event.target.closest('.pp-column-type')&&event.target.closest('[data-pe-column-id]');
   if(!heading)return;
   typeSelectKeys(event,key=>{
    const index=indexOf(heading);
    if(key==='ArrowUp')heading.focus();
    else if(key==='ArrowDown')el.body.querySelector('[data-pe-position="0"][data-pe-column="'+index+'"]')?.focus();
    else el.head.querySelectorAll('.pp-column-type')[index+(key==='ArrowRight'?1:-1)]?.focus();
   });
  },true);
  const showTypes=()=>el.table.classList.toggle('pp-sheet-no-types',!settings.on('types'));
  settings.onChange(showTypes);showTypes();
  el.head.addEventListener('dblclick',event=>{
   const heading=headingOf(event);
   if(heading&&settings.on('rename'))renameHeading(indexOf(heading),heading);
  });
  el.head.addEventListener('keydown',event=>{
   const heading=headingOf(event);
   if(!heading||event.ctrlKey||event.metaKey||event.altKey)return;
   const index=indexOf(heading);
   if(event.key==='F2'&&settings.on('rename')){event.preventDefault();renameHeading(index,heading);}
   else if((event.key==='Enter'||event.key===' ')&&settings.on('column')){event.preventDefault();selectHeading(index,event.shiftKey);}
   else if(event.key==='ArrowDown'){event.preventDefault();el.body.querySelector('[data-pe-position="0"][data-pe-column="'+index+'"]')?.focus();}
   else if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
    event.preventDefault();
    el.head.querySelectorAll('[data-pe-column-id]')[index+(event.key==='ArrowRight'?1:-1)]?.focus();
   }
  });
  // The row number is a small button. The rest of its cell works too.
  el.body.addEventListener('click',event=>{
   const heading=event.target.closest('th[scope="row"]');
   if(heading&&event.target===heading)heading.querySelector('[data-pe-row]').click();
  });
  settings.onChange(()=>{if(tile)showHighlight();});
 }
 function inRange(row,column){
  return Boolean(range&&row>=range.top&&row<=range.bottom&&column>=range.left&&column<=range.right);
 }
 function selectCell(point,extend){
  if(!tile||!ready||active)return false;
  selectRange(point,extend);
  if(extend||readOnly||!canLeave())return false;
  follow(point);
  return true;
 }
 // The tools and the form below the grid belong to the selected cell.
 function follow(point){
  const row=tile.rows[point.row],column=tile.columns[point.column];
  selected=row;
  if(el.column.value===column.id)showEditor();
  else{
   el.column.value=column.id;
   el.column.dispatchEvent(new document.defaultView.Event('change'));
  }
  for(const pick of el.body.querySelectorAll('[data-pe-row]'))pick.setAttribute('aria-pressed',String(Number(pick.dataset.peRow)===row.index));
 }
 function updateWorksheetControls(){
  if(!worksheet)return;
  copy.disabled=!range||!!active;
  if(!paste)return;
  const writable=ready&&!!current&&!readOnly&&!active,history=editHistory.get(current?.id);
  cut.disabled=!writable||!range;
  paste.hidden=readOnly||!range;
  paste.querySelector('button').disabled=!writable||!range;
  undo.disabled=!writable||history?.version!==current?.version||!history?.undo;
  redo.disabled=!writable||history?.version!==current?.version||!history?.redo;
  updateStructureControls();
 }
 function updateStructureControls(){
  if(!worksheet||!structure)return;
  const form=structure.querySelector('form'),{axis,action,position,destination,columnName}=form.elements;
  const row=axis.value==='row',insert=action.value==='insert',move=action.value==='move';
  const count=(row?current?.rowCount:current?.columnCount)??0;
  const max=count+Number(insert),available=!!current&&max>0&&(!move||count>1)&&
   (row||action.value!=='delete'||count>1);
  const disabled=!ready||readOnly||!!active||!current;
  axis.disabled=action.disabled=disabled;
  position.max=String(max);
  destination.max=String(count);
  destination.closest('label').hidden=!move;
  destination.disabled=disabled||!move;
  destination.required=move;
  const named=insert&&!row;
  columnName.closest('label').hidden=!named;
  columnName.disabled=disabled||!named;
  columnName.required=named;
  position.disabled=form.querySelector('button').disabled=disabled||!available;
  form.querySelector('p').textContent=available?
   (insert?'Insert before position 1–'+max+'. The last position appends.':'Positions 1–'+max+' use source order before sorting or filtering.'):
   (row?'No rows are available for this action.':'Keep at least one column. Moving needs two or more.');
 }
 function edited(next,columnId){
  if(next.editHistory)editHistory.set(next.id,{version:next.version,...next.editHistory});
  choose(next,columnId);
  wanted=0;
  onChanged();
 }
 if(worksheet&&structure){
  const form=structure.querySelector('form'),{axis,action,position,destination,columnName}=form.elements;
  const menu=node('div');menu.className='pp-worksheet-context';
  menu.setAttribute('popover','auto');
  menu.hidden=true;
  menu.addEventListener('toggle',event=>{if(event.newState==='closed')menu.hidden=true;});
  menu.setAttribute('role','group');
  let context;
  function chooseContext(){
   if(!context||!current||active||readOnly||!canLeave()||context.dataset!==current.id||context.version!==current.version)return false;
   root.dispatchEvent(new document.defaultView.Event('pp-show-worksheet-tools'));
   if(context.column&&el.column.value!==context.column){
    el.column.value=context.column;
    el.column.dispatchEvent(new document.defaultView.Event('change'));
   }
   menu.hidePopover();
   return true;
  }
  const panels=createSheetPanels(document,root),commands=node('div');
  commands.className='pp-sheet-commands';
  const editStructure=node('button','Edit rows or columns'),renameColumn=node('button','Rename column');
  editStructure.type=renameColumn.type='button';
  editStructure.addEventListener('click',()=>{
   if(!chooseContext())return;
   axis.value=context.column?'column':'row';
   action.value='move';
   updateStructureControls();
   if(position.disabled){action.value='insert';updateStructureControls();}
   position.value=String(context.index+1);
   structure.open=true;
   position.focus();
  });
  renameColumn.addEventListener('click',()=>{
   if(context.extra){menu.hidePopover();context.extra.querySelector('.pp-sheet-name').dispatchEvent(new document.defaultView.MouseEvent('dblclick',{bubbles:true}));return;}
   if(chooseContext())document.getElementById('pe-column-name').focus();
  });
  menu.append(commands,editStructure,renameColumn);
  const flyout=createStatsFlyout(document,menu);
  // The rows or columns a command works on: the selection when the menu was opened inside it, otherwise the one clicked.
  function targets(){
   const {column,index}=context;
   if(column){
    const at=tile.columns.findIndex(item=>item.id===column);
    if(highlight?.mode==='column'&&range&&at>=range.left&&at<=range.right)return tile.columns.slice(range.left,range.right+1).map((item,i)=>({position:tile.columnOffset+range.left+i,identity:item.id,name:item.name}));
    return [{position:index,identity:column,name:current.columns[index].name}];
   }
   const at=tile.rows.findIndex(row=>row.index===index);
   const rows=highlight?.mode==='row'&&range&&at>=range.top&&at<=range.bottom?tile.rows.slice(range.top,range.bottom+1):[tile.rows[at]];
   return rows.map(row=>({position:row.index,identity:row.id})).sort((a,b)=>a.position-b.position);
  }
  // Runs one change of the worksheet and keeps the place on screen.
  function change(job,said){
   const place={top:el.scroll.scrollTop,left:el.scroll.scrollLeft},from=tile?.offset??0,offset=columnOffset;
   void run(async(signal,isCurrent)=>{
    const next=await job(signal);
    if(!isCurrent())return;
    if(next.unchanged){status(said(next));return;}
    edited(next,chooseColumn()?.id);
    columnOffset=Math.min(offset,Math.floor((next.columnCount-1)/pageColumns)*pageColumns);
    const last=Math.max(0,(next.shownRows??next.rowCount)-1);
    wanted=Math.min(from,Math.floor(last/STEP)*STEP);scrollAfterLoad=wanted===from?place:{top:wanted*ROW_HEIGHT,left:place.left};afterLoad=said(next);
   });
  }
  const many=(count,one)=>count.toLocaleString('en')+' '+one+(count===1?'':'s');
  function bulk(action,chosen,axis,extra={}){
   const key=currentKey(),done={delete:'Deleted',duplicate:'Duplicated',clear:'Cleared'}[action];
   change(signal=>api.explorerBulk({...key,axis,action,positions:chosen.map(item=>item.position),identities:chosen.map(item=>item.identity),...extra},{signal}),
    next=>next.unchanged?action==='replace'?'Nothing matched, so nothing was replaced.':'There was nothing to clear.':
     (action==='replace'?'Replaced '+many(next.changed,'cell'):done+' '+many(chosen.length,axis))+'. Undo takes this back.');
  }
  const filterText=next=>next.shownRows===undefined?'The filter was removed. All '+many(next.rowCount,'row')+' are shown and used in analyses.':
   'Filter on: '+next.shownRows.toLocaleString('en')+' of '+many(next.rowCount,'row')+' shown. Analyses use only these rows.';
  const setFilter=request=>{const key=currentKey();change(signal=>api.explorerFilter({...key,...request},{signal}),filterText);};
  function sortBy(columnId,direction){
   view={...view};delete view.sort;
   if(direction)view.sort={columnId,direction};
   clearRange();cache.clear();selected=null;draft=null;wanted=null;tile=null;el.edit.hidden=el.cell.hidden=true;
   showAppliedView();afterLoad=direction?'Sorted. Only the order on screen changes, so control charts and subgroups keep the order of the data.':'The rows are back in their original order.';
   changeWindow(0);onConfigurationChanged();
  }
  const cleanable=column=>column.type!=='boolean'&&!TEMPORAL_TYPES.includes(column.type);
  function showCommands(place){
   const {column,trigger}=context,axis=column?'column':'row',chosen=targets(),single=chosen.length===1,plural=single?axis:chosen.length+' '+axis+'s';
   const entry=column&&current.rowFilter?.find(item=>item.columnId===column),sorted=view.sort?.columnId===column&&view.sort?.direction;
   const name=column?'C'+(context.index+1)+' '+current.columns[context.index].name.slice(0,60):single?'row '+(chosen[0].position+1):plural;
   const text=Object.fromEntries(sheetCommands(axis,plural).filter(Boolean));
   const items=[
    ...(column?[
     [text['sort-asc'],()=>sortBy(column,'asc'),sorted==='asc'],[text['sort-desc'],()=>sortBy(column,'desc'),sorted==='desc'],
     ...(view.sort?[['Clear sort',()=>sortBy(column,null)]]:[]),
     [text.filter,()=>{const key=currentKey();void panels.filter({name,entry,place,trigger,load:(search,signal)=>api.explorerValues({...key,columnId:column,...(search?{search}:{})},{signal}),
      apply:({values,condition})=>setFilter({columnId:column,...(values?{values}:{}),...(condition?{condition}:{})}),clear:()=>setFilter({columnId:column})});}],
     ...(entry?[['Clear filter from this column',()=>setFilter({columnId:column})]]:[]),
     ...((current.rowFilter?.length??0)>(entry?1:0)?[['Clear all filters',()=>setFilter({})]]:[]),null,
     [text.stats,button=>void flyout.show({button,title:name,place,store:context,load:signal=>api.explorerStats({...currentKey(),columnId:column},{signal})}),undefined,
      {stay:true,hover:true,off:single?cleanable(current.columns[context.index])?'':'Quick stats works on numbers.':'Select one column to see its stats.'}],
     [text.clean,()=>cleanCommands(place),undefined,{stay:true,off:single?cleanable(current.columns[context.index])?'':'Clean works on numbers.':'Select one column to clean it.'}],null]:[]),
    [text.duplicate,()=>bulk('duplicate',chosen,axis)],
    [text.replace,()=>panels.replace({name:column&&!single?plural:name,place,trigger,apply:request=>bulk('replace',chosen,axis,request)})],
    [text.clear,()=>bulk('clear',chosen,axis)],
    [text.delete,()=>bulk('delete',chosen,axis)],null,
   ];
   listCommands(items);
  }
  // `stay` keeps the menu open, for an item that only changes its list. `hover` also runs it when it is pointed at or
  // reached with the arrow keys. `off` says why an item cannot be used.
  function listCommands(items){
   commands.replaceChildren(...items.map(item=>{
    if(!item)return node('hr');
    const [label,action,on,{stay=false,hover=false,off=''}={}]=item,control=node('button',label);
    control.type='button';if(on!==undefined)control.setAttribute('aria-pressed',String(on));
    if(off){control.disabled=true;control.title=off;}
    if(stay)control.dataset.stay='';
    const usable=()=>context.dataset===current?.id&&context.version===current.version&&!active&&!readOnly;
    if(hover)for(const type of ['pointerenter','focus'])control.addEventListener(type,()=>{if(usable()&&!control.disabled)action(control);});
    control.addEventListener('click',()=>{
     const same=usable();
     if(!stay&&!menu.hidden)menu.hidePopover();
     if(same&&canLeave())action(control);else if(stay&&!menu.hidden)menu.hidePopover();
    });
    return control;
   }));
  }
  function cleanCommands(place){
   const {column,trigger}=context,meta=current.columns[context.index],key=currentKey(),name='C'+(context.index+1)+' '+meta.name.slice(0,60);
   const back=()=>{
    showCommands(place);editStructure.hidden=renameColumn.hidden=false;placeMenu(document,menu,place);
    [...commands.querySelectorAll('button')].find(item=>item.textContent===text.clean)?.focus();
   };
   const text=Object.fromEntries(sheetCommands('column').filter(Boolean));
   listCommands([['‹ Back',back,undefined,{stay:true}],null,
    ...CLEAN_COMMANDS.map(([method,label])=>[label,()=>void panels.clean({name,method,column:meta.name,names:current.columns.map(item=>item.name),place,trigger,
     preview:(clean,signal)=>api.explorerCleanPreview({...key,columnId:column,clean},{signal}),
     apply:request=>change(signal=>api.explorerClean({...key,columnId:column,...request},{signal}),next=>{const done=next.clean??next;return done.failed??cleanMessage(done);})})]),
    ...(meta.marks?[null,['Clear highlights',()=>change(signal=>api.explorerClearMarks({...key,columnId:column},{signal}),()=>'The highlights in '+meta.name+' were cleared. Undo brings them back.')]]:[])]);
   editStructure.hidden=renameColumn.hidden=true;placeMenu(document,menu,place);
   commands.querySelectorAll('button')[1]?.focus();
  }
  root.append(menu);
  // The menu belongs to the headings: C1 with its type and name, and the row numbers, with or without data.
  function headingAt(target){
   const row=target.closest('#pe-body th[scope="row"]')?.querySelector('[data-pe-row]'),column=target.closest('[data-pe-column-id]');
   if(row)return {axis:'row',index:Number(row.dataset.peRow),trigger:row};
   if(column)return {axis:'column',column:column.dataset.peColumnId,index:current?.columns.findIndex(item=>item.id===column.dataset.peColumnId),trigger:column};
   const extra=target.closest('#pe-head .pp-sheet-extra'),below=target.closest('.pp-sheet-tail tr > th');
   return extra?{axis:'column',extra,trigger:el.scroll}:below?{axis:'row',empty:true,trigger:el.scroll}:null;
  }
  function openMenu(heading,place){
   context={dataset:current.id,version:current.version,...heading};
   const isColumn=heading.axis==='column',empty=Boolean(heading.extra||heading.empty);
   menu.setAttribute('aria-label',isColumn?'Column actions':'Row actions');
   editStructure.hidden=empty;renameColumn.hidden=!isColumn;
   if(empty){
    commands.replaceChildren(...sheetCommands(heading.axis).map(item=>{
     if(!item)return node('hr');
     const control=node('button',item[1]);control.type='button';control.disabled=true;return control;
    }),node('p',EMPTY_HEADING));
   }else{
    // As in Excel, a right-click outside the selection selects what was clicked.
    const at=isColumn?tile.columns.findIndex(item=>item.id===heading.column):tile.rows.findIndex(item=>item.index===heading.index);
    if(at>=0&&!(highlight?.mode===heading.axis&&range&&(isColumn?at>=range.left&&at<=range.right:at>=range.top&&at<=range.bottom)))
     selectRange(isColumn?{row:0,column:at}:{row:at,column:0},false,heading.axis);
    showCommands(place);
   }
   placeMenu(document,menu,place);
   menu.querySelector('button:not(:disabled):not([hidden])')?.focus();
  }
  function openWorksheetContext(event){
   if(event.target.closest('input')||!headingAt(event.target)||!ready||!current||!menu.showPopover)return;
   event.preventDefault();
   if(readOnly){status('This is an earlier version. Open the current one to change it.');return;}
   const rect=event.target.getBoundingClientRect(),place={x:event.clientX||rect.left,y:event.clientY||rect.bottom},{target}=event;
   const open=item=>{const heading=item&&tile&&canLeave()?headingAt(item):null;if(heading)openMenu(heading,place);};
   if(!active&&wanted===null&&!extension?.waiting){open(target);return;}
   // Typed cells are saved first, and work in progress ends first. The headings can be redrawn in between.
   void (async()=>{
    if(extension?.waiting&&!await extension.commit())return;
    if(await idle())open(target.isConnected?target:document.elementFromPoint(place.x,place.y));
   })();
  }
  // Runs one heading command by name. The empty sheet uses it after its cells have become this worksheet.
  runCommand=async({axis,index,id})=>{
   for(let wait=0;(!tile||active||wanted!==null)&&wait<200;wait++)await new Promise(resolve=>setTimeout(resolve,25));
   if(!tile||readOnly||!canLeave())return;
   const trigger=axis==='column'?el.head.querySelectorAll('[data-pe-column-id]')[index]:el.body.querySelector('[data-pe-row="'+index+'"]');
   if(!trigger)return;
   const heading=headingAt(trigger),box=trigger.getBoundingClientRect(),label=sheetCommands(axis).find(item=>item?.[0]===id)?.[1];
   context={dataset:current.id,version:current.version,...heading};clearRange();showCommands({x:box.left,y:box.bottom});
   // Clean and Quick stats open beside or in the menu, so it has to be on screen.
   if(id==='clean'||id==='stats'){if(!menu.showPopover)return;placeMenu(document,menu,{x:box.left,y:box.bottom});}
   const item=[...commands.querySelectorAll('button')].find(control=>control.textContent===label);
   if(id==='stats')item?.focus();
   item?.click();
  };
  el.scroll.addEventListener('contextmenu',openWorksheetContext);
  el.table.addEventListener('keydown',event=>{
   if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10')openWorksheetContext(event);
  });
  el.head.addEventListener('click',event=>{
   if(!event.target.closest('.pp-sheet-open'))return;
   event.stopPropagation();openWorksheetContext(event);
  },true);
  menu.addEventListener('keydown',event=>menuKeys(document,menu,event,()=>{menu.hidePopover();context?.trigger.focus({preventScroll:true});}));
  for(const control of [axis,action])control.addEventListener('change',()=>{position.value='';destination.value='';updateStructureControls();});
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(form.querySelector('button').disabled||!form.reportValidity()||!canLeave())return;
   const key=currentKey(),index=position.valueAsNumber-1,priorColumn=chooseColumn()?.id;
   const change={axis:axis.value,action:action.value,index};
   if(action.value==='move')change.to=destination.valueAsNumber-1;
   if(action.value==='insert'&&axis.value==='column')change.name=columnName.value.trim();
   run(async(signal,isCurrent)=>{
    if(change.action!=='insert'){
     if(change.axis==='column')change.identity=current.columns[index]?.id;
     else{
      const page=await api.explorerPage({...key,offset:index,limit:1,columnLimit:1,allRows:true},{signal});
      if(!isCurrent()||signal.aborted)return;
      change.identity=page.rows[0]?.id;
     }
    }
    const next=await api.explorerEditStructure({...key,...change},{signal});
    if(isCurrent()){
     edited(next,priorColumn);
     el.scroll.focus({preventScroll:true});
    }
   });
  });
 }
 if(worksheet&&paste){
  const form=paste.querySelector('form'),text=paste.querySelector('textarea');
  form.addEventListener('submit',event=>{
   event.preventDefault();
   if(readOnly||!ready||!tile||!range||!canLeave())return;
   run(async(signal,isCurrent)=>{
    const cells=worksheetPasteCells(text.value,tile,range,paste.querySelector('select').value);
    const next=await api.explorerEditBatch({...currentKey(),cells},{signal});
    if(isCurrent())edited(next,chooseColumn()?.id);
   });
  });
  cut.addEventListener('click',()=>{
   if(readOnly||!ready||!range||!tile||!canLeave()||active)return;
   run(async(signal,isCurrent)=>{
    const cells=worksheetClearCells(tile,range),text=clipboardText();
    if(text===null)return;
    try{await document.defaultView.navigator.clipboard.writeText(text);}
    catch{status('Clipboard access is unavailable. The cells were kept.');return;}
    if(!isCurrent()||signal.aborted)return;
    const next=await api.explorerEditBatch({...currentKey(),cells},{signal});
    if(isCurrent())edited(next,chooseColumn()?.id);
   });
  });
  for(const [button,direction] of [[undo,'undo'],[redo,'redo']])button.addEventListener('click',()=>{
   if(button.disabled||!canLeave())return;
   run(async(signal,isCurrent)=>{
    const next=await api.explorerReplayEdit({...currentKey(),direction},{signal});
    if(!isCurrent())return;
    // The change is most likely in view, so stay there unless rows or columns came or went.
    const same=tile&&!viewingRows()&&next.rowCount===current.rowCount&&next.columnCount===current.columnCount;
    const place=same&&{offset:tile.offset,columnOffset,top:el.scroll.scrollTop,left:el.scroll.scrollLeft};
    edited(next,chooseColumn()?.id);
    if(place){columnOffset=place.columnOffset;wanted=place.offset;scrollAfterLoad=place;}
   });
  });
 }
 function clipboardText(){
  const text=worksheetClipboardText(tile,range,(value,column)=>formatExplorerValue(value,column.storedType??column.type));
  if(text===null)status('Copy a selection with complete values. Open long cells individually.');
  return text;
 }
 if(worksheet){
  el.table.addEventListener('copy',event=>{
   if(!ready||!range||!event.clipboardData||event.target.closest?.('input'))return;
   event.preventDefault();
   const text=clipboardText();
   if(text!==null){event.clipboardData.setData('text/plain',text);status(copiedMessage());}
  });
  copy.addEventListener('click',async()=>{
   if(!ready||!range)return;
   const text=clipboardText();
   if(text===null)return;
   const ticket=generation;
   try{
    await document.defaultView.navigator.clipboard.writeText(text);
    if(ready&&ticket===generation&&range)status(copiedMessage());
   }catch{
    if(ready&&ticket===generation)status('Clipboard access is unavailable. Select cells and use the browser Copy command.');
   }
  });
 }
 // Like Excel, a sorted or filtered column says so in its heading.
 const MARKS={asc:['M6 2v8M3 5l3-3 3 3','Sorted ascending'],desc:['M6 2v8M3 7l3 3 3-3','Sorted descending'],filter:['M1.5 2h9L7 6.5V10L5 9V6.5z','Filtered']};
 function markHeading(heading,index,columnId){
  const sort=view.sort?.columnId===columnId?view.sort.direction:null,active=[sort,(view.filter?.columnId===columnId||current.rowFilter?.some(entry=>entry.columnId===columnId))&&'filter'].filter(Boolean);
  if(sort)heading.setAttribute('aria-sort',sort==='asc'?'ascending':'descending');
  if(!readOnly&&structure){
   // The arrow opens the same menu as a right-click, so it also works by touch.
   const open=node('button');open.type='button';open.className='pp-sheet-open';open.tabIndex=-1;open.dataset.peMenu=columnId;open.setAttribute('aria-label','Sort, filter and more for column '+index.textContent);
   index.append(open);
  }
  if(!active.length)return;
  const marks=node('span');marks.className='pp-sheet-marks';
  for(const kind of active){
   const [path,label]=MARKS[kind],svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS('http://www.w3.org/2000/svg','path');
   for(const [name,value] of [['viewBox','0 0 12 12'],['role','img'],['aria-label',label],['data-mark',kind]])svg.setAttribute(name,value);
   line.setAttribute('d',path);svg.append(line);marks.append(svg);
  }
  index.append(marks);
 }
 function showTile(page){
  const changed=tile!==page,held=resume||Boolean(document.activeElement?.matches?.('#pe-body [data-pe-column]'));resume=false;
  if(changed)clearRange(true);
  tile=page;
  const activeElement=document.activeElement;
  const activeRowIndex=Number(activeElement?.dataset?.peRow);
  const activeHeading=el.head.contains(activeElement)?activeElement.closest('[data-pe-column-id]'):null;
  const restoreHeading=activeHeading&&(activeElement===activeHeading||activeElement.matches('.pp-column-type'))
   ?{id:activeHeading.dataset.peColumnId,type:activeElement!==activeHeading}:null;
  const headerKey=JSON.stringify([page.columnOffset,page.columns.map(({id,name,type})=>[id,name,type]),view.sort,view.filter,current.rowFilter,readOnly]);
  if(visibleHeader!==headerKey||!el.head.firstChild){
   const header=node('tr'),rowHeader=node('th','Source row');rowHeader.scope='col';header.append(rowHeader);
   for(const [i,col] of page.columns.entries()){
    const th=node('th',worksheet?null:col.name);
    if(worksheet){const index=node('span','C'+(page.columnOffset+i+1));index.className='pp-worksheet-column-index';th.prepend(index);th.dataset.peColumnId=col.id;th.tabIndex=-1;markHeading(th,index,col.id);
     const type=createTypeSelect(document,{value:col.type,label:'Data type of C'+(page.columnOffset+i+1)+', '+col.name.slice(0,200)});
     const name=node('span',col.name);name.className='pp-sheet-name';type.disabled=readOnly;th.append(type,name);}
    th.scope='col';th.title=[col.name,...[...th.querySelectorAll('[data-mark]')].map(mark=>mark.getAttribute('aria-label'))].join(' · ');th.setAttribute('aria-colindex',String(page.columnOffset+i+2));header.append(th);
   }
   el.head.replaceChildren(header);
   visibleHeader=headerKey;
  }
  if(el.table.getAttribute('aria-rowcount')!==String(page.total+1))el.table.setAttribute('aria-rowcount',String(page.total+1));
  if(el.table.getAttribute('aria-colcount')!==String(current.columnCount+1))el.table.setAttribute('aria-colcount',String(current.columnCount+1));
  const width=page.columns.length+1;
  const requested=page.rows.find(row=>row.index===requestedRow);
  if(requested){selected=requested;requestedRow=null;}
  const rows=document.createDocumentFragment();
  rows.append(spacer(page.offset*ROW_HEIGHT,width));
  let focusRow;
  const preferred=page.rows.find(r=>r.index===activeRowIndex)??page.rows.find(r=>r.id===selected?.id)??page.rows[0];
  for(const [position,row] of page.rows.entries()){
   const tr=node('tr'),th=node('th'),pick=node('button',String(row.index+1));
   tr.setAttribute('aria-rowindex',String(page.offset+position+2));
   th.scope='row';pick.type='button';pick.dataset.peRow=String(row.index);
   pick.tabIndex=row===preferred?0:-1;
   pick.setAttribute('aria-label','Select source row '+(row.index+1));
   pick.setAttribute('aria-pressed',String(selected?.id===row.id));
   pick.addEventListener('focus',()=>{
    for(const b of el.body.querySelectorAll('button'))b.tabIndex=b===pick?0:-1;
   });
   pick.addEventListener('keydown',event=>{
    if(worksheet&&event.key==='ArrowRight'){
     event.preventDefault();tr.querySelector('[data-pe-column]')?.focus();return;
    }
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    const target=page.rows[position+(event.key==='ArrowDown'?1:-1)];
    if(target){event.preventDefault();el.body.querySelector('[data-pe-row="'+target.index+'"]').focus();}
   });
   pick.addEventListener('click',event=>{
    if(active||selected?.id!==row.id&&!canLeave())return;
    selected=row;showEditor();
    for(const b of el.body.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===pick));
    if(worksheet&&settings.on('row'))selectRange({row:position,column:0},event.shiftKey&&highlight?.mode==='row','row');
   });
   // The box around a row number marks a row that holds data. Hidden columns may hold some, so those rows keep it.
   if(worksheet&&page.columns.length===current.columnCount)tr.classList.toggle('pp-row-empty',row.values.every(({value})=>value===null||value===''));
   th.append(pick);tr.append(th);
   for(let i=0;i<row.values.length;i++){
    const c=row.values[i],col=page.columns[i];
    const text=displayCell(c.value,col.storedType??col.type)+(c.truncated?'…':'');
    const td=node('td',text);td.title=text;td.setAttribute('aria-colindex',String(page.columnOffset+i+2));
    if(worksheet){td.dataset.align=cellAlignment(c.value,col.type);bindWorksheetCell(td,page,position,i);}
    if(c.value===null||c.value==='')td.classList.add('pe-empty-value');
    if(c.mark){td.classList.add('pp-clean-mark');td.dataset.mark=c.mark;td.title=text+' · '+MARK_KINDS[c.mark];td.setAttribute('aria-description',MARK_KINDS[c.mark]);}
    tr.append(td);
   }
   rows.append(tr);
   if((requested?.index??activeRowIndex)===row.index)focusRow=pick;
  }
  rows.append(spacer(Math.max(0,page.total-page.offset-page.rows.length)*ROW_HEIGHT,width));
  el.body.replaceChildren(rows);
  focusRow?.focus({preventScroll:true});
  if(requested)focusRow?.scrollIntoView?.({block:'nearest'});
  el.caption.textContent=page.rows.length
   ?'Rows '+(page.offset+1)+'–'+(page.offset+page.rows.length)+' of '+page.total+' · columns '+(columnOffset+1)+'–'+(columnOffset+page.columns.length)+' of '+current.columnCount
   :'No rows match this view.';
  el['rows-prev'].disabled=page.offset===0;
  el['rows-next'].disabled=page.offset+page.rows.length>=page.total;
  el['cols-prev'].disabled=columnOffset===0;
  el['cols-next'].disabled=columnOffset+pageColumns>=current.columnCount;
  if(changed&&highlight){
   // A whole column or row stays selected on the rows now shown. A single cell keeps only its highlight.
   const {mode,rowId,columnId}=highlight,row=page.rows.findIndex(item=>item.id===rowId),column=page.columns.findIndex(item=>item.id===columnId);
   if(mode==='column'&&column>=0&&page.rows.length)selectRange({row:0,column},false,'column');
   else if(mode==='row'&&row>=0)selectRange({row,column:0},false,'row');
   else showHighlight();
  }
  if(scrollAfterLoad){el.scroll.scrollTop=scrollAfterLoad.top;el.scroll.scrollLeft=scrollAfterLoad.left;scrollAfterLoad=null;}
  const visible=selected&&page.rows.find(r=>r.id===selected.id);
  if(visible){selected=visible;showEditor();}
  showAppliedView();
  const said=afterLoad??(notice?.view===view?notice.text:null);afterLoad=null;
  status(page.rows.length?'Showing rows '+(page.offset+1)+' to '+(page.offset+page.rows.length)+' of '+page.total+' matching.':'No rows match. Change the search or filter.');
  if(changed)describeSelection();
  if(said){status(said);notice={view,text:said};}
  extension?.refresh();cells?.refresh();
  if(worksheet)paint();
  // The selected cell keeps the keyboard when the grid is drawn again, unless something else has taken it.
  if(worksheet&&held&&highlight?.mode==='cell'){
   const point={row:page.rows.findIndex(row=>row.id===highlight.rowId),column:page.columns.findIndex(column=>column.id===highlight.columnId)};
   if(point.row>=0&&point.column>=0){
    selectRange(point,false);
    if(!readOnly&&!dirty())follow(point);
    if(!cells.open&&[null,document.body].includes(document.activeElement))cellOf(point).focus({preventScroll:true});
   }
  }
  // Keep the same column control focused if refreshing the grid replaced its heading.
  const target=focusHeader??(!activeElement?.isConnected&&document.activeElement===document.body?restoreHeading:null);
  focusHeader=null;
  if(target){
   const heading=[...el.head.querySelectorAll('[data-pe-column-id]')].find(item=>item.dataset.peColumnId===target.id);
   (target.type?heading?.querySelector('select'):heading)?.focus({preventScroll:true});
  }
 }
 function bindWorksheetCell(cell,page,row,column){
  const point={row,column};
  cell.tabIndex=-1;
  cell.dataset.peColumn=String(column);
  cell.dataset.pePosition=String(row);
  cell.setAttribute('aria-selected',String(inRange(row,column)));
  cell.addEventListener('click',event=>{
   // A click that waited for a save can arrive after its double-click has opened the cell.
   if(isOpen(point))return;
   cells.tabbing=null;cell.focus();
   selectCell(point,event.shiftKey);
  });
  // The first press can save another cell and draw the grid again. The browser then sees two different cells and sends
  // no double-click, so the second press counts as one.
  cell.addEventListener('mousedown',event=>{
   if(event.detail!==2||event.button||event.shiftKey||event.ctrlKey||event.metaKey)return;
   event.preventDefault();editCell(point);
  });
  cell.addEventListener('dblclick',()=>editCell(point));
  cell.addEventListener('keydown',event=>{
   const primary=event.ctrlKey||event.metaKey,plain=!primary&&!event.altKey||Boolean(event.getModifierState?.('AltGraph'));
   if(event.key==='Tab'&&cells.tabbing&&!primary){
    const from=cells.tabbing;event.preventDefault();moveFrom({rowId:page.rows[row].id,column:page.columns[column]},0,event.shiftKey?-1:1);cells.tabbing=from;return;
   }
   if(!['Shift','F2','Enter'].includes(event.key)&&!(event.key.length===1&&plain))cells.tabbing=null;
   if(primary&&event.key.toLowerCase()==='a'){
    event.preventDefault();selectRange(point,false,'page');return;
   }
   if(event.key===' '&&(primary||event.shiftKey)){
    event.preventDefault();selectRange(point,false,primary?'column':'row');return;
   }
   if(event.key==='Enter'||event.key===' '||event.key==='F2'){
    event.preventDefault();
    editCell(point);
    return;
   }
   if((event.key==='Delete'||event.key==='Backspace')&&plain){event.preventDefault();clearCells(point);return;}
   // Typing replaces the value. The box has the keyboard before the browser enters the character.
   if(event.key.length===1&&plain&&!event.isComposing){
    event.stopPropagation();
    if(!editCell(point,true))event.preventDefault();
    return;
   }
   const move={ArrowRight:[0,1],ArrowLeft:[0,-1],ArrowUp:[-1,0],ArrowDown:[1,0]};
   if(!Object.hasOwn(move,event.key))return;
   const [vertical,horizontal]=move[event.key];
   const next={row:row+vertical,column:column+horizontal};
   if(next.column===-1&&!event.shiftKey){
    event.preventDefault();cell.parentElement.querySelector('[data-pe-row]').focus();return;
   }
   if(next.row===-1&&!event.shiftKey&&!page.offset){
    event.preventDefault();el.head.querySelectorAll('[data-pe-column-id]')[column].focus();return;
   }
   if(extension&&!event.shiftKey){
    const below=vertical===1&&!page.rows[next.row]&&page.offset+page.rows.length>=page.total&&!viewingRows(),column=page.columnOffset+next.column;
    if(column>=current.columnCount||below){
     event.preventDefault();extension.select(below?current.rowCount:page.rows[row].index,column);return;
    }
   }
   if(!page.rows[next.row]||!page.columns[next.column])return;
   event.preventDefault();
   if(event.shiftKey&&!anchor)anchor=point;
   selectRange(next,event.shiftKey);
   el.body.querySelector('[data-pe-position="'+next.row+'"][data-pe-column="'+next.column+'"]').focus();
  });
 }
 const idle=async()=>{for(let wait=0;(active||wanted!==null)&&wait<200;wait++)await new Promise(resolve=>setTimeout(resolve,25));return !active;};
 const cellAt=(row,column)=>{
  const position=tile?.rows.findIndex(item=>item.index===row)??-1;
  return el.body.querySelector('[data-pe-position="'+position+'"][data-pe-column="'+(column-columnOffset)+'"]');
 };
 const extension=worksheet?createSheetExtension(document,{scroll:el.scroll,table:el.table,head:el.head,body:el.body,say:status,
  state(){
   return {id:current?.id,filtered:Boolean(current?.rowFilter||viewingRows()||view.sort),rows:(tile?.rows??[]).map(row=>row.index),complete:Boolean(tile)&&tile.offset+tile.rows.length>=tile.total,rowCount:current?.rowCount??0,columnCount:current?.columnCount??0,offset:columnOffset,shown:tile?.columns.length??0,
    lastPage:columnOffset+pageColumns>=(current?.columnCount??0),editable:ready&&!readOnly,focus:settings.on('focus'),
    columns:(current?.columns??[]).map((column,index)=>tile?.columns[index-columnOffset]??column)};
  },
  // Only one cell is active at a time, so moving into an empty cell drops the selection in the data.
  enter(){
   clearRange();
   for(const cell of el.body.querySelectorAll('[data-pe-column]'))cell.setAttribute('aria-selected','false');
   if(tile)showHighlight();
  },
  leaveTo(row,column){
   const cell=cellAt(row,column);
   if(cell){cell.focus();cell.click();}
  },
  async save(request){
   if(!await idle()||readOnly||!canLeave())return false;
   const place={top:el.scroll.scrollTop,left:el.scroll.scrollLeft},from=tile?.offset??0,offset=columnOffset;
   let done=false;
   await run(async(signal,isCurrent)=>{
    let next=await api.explorerExtend({...currentKey(),...request,columns:request.columns.map(({name,type})=>({name,type}))},{signal});
    // Dates, times and true/false are stored as typed and then read as the chosen type, as in any other column.
    for(const [index,{then:type}] of request.columns.entries())if(type)
     next={...await api.explorerOverride({datasetId:next.id,version:next.version,columnId:next.columns[current.columnCount+index].id,type},{signal})};
    if(!isCurrent())return;
    done=true;
    edited(next,chooseColumn()?.id);
    columnOffset=offset;wanted=from;scrollAfterLoad=place;
   });
   if(done)await idle();
   return done;
  }}):null;
 // Changes to cells are stored one after another, each as one step to undo. The grid shows them at once.
 const changes=[];let saving=null;
 const cellOf=({row,column})=>el.body.querySelector('[data-pe-position="'+row+'"][data-pe-column="'+column+'"]');
 const pointOf=place=>({row:tile?.rows.findIndex(row=>row.id===place.rowId)??-1,column:tile?.columns.findIndex(column=>column.id===(place.column?.id??place.columnId))??-1});
 const isOpen=point=>{const place=cells?.open;return Boolean(place)&&place.rowId===tile?.rows[point.row]?.id&&place.column.id===tile?.columns[point.column]?.id;};
 const cells=worksheet?createCellEditor(document,{scroll:el.scroll,find:place=>cellOf(pointOf(place)),policy:()=>current?.validationPolicy,move:moveFrom,
  save(place,value){
   const old=tile?.rows.find(row=>row.id===place.rowId)?.values[pointOf(place).column]?.value,type=place.column.storedType??place.column.type;
   store([{rowIndex:place.rowIndex,rowId:place.rowId,columnId:place.column.id,value}],
    'Row '+(place.rowIndex+1)+', '+place.column.name.slice(0,60)+(old===undefined?' was changed':': '+[old,value].map(item=>displayCell(item,type).slice(0,40)).join(' → '))+'. Undo takes this back.');
  }}):null;
 function store(edits,said){
  changes.push({id:current.id,edits,said});
  paint();
  saving??=drain().finally(()=>{saving=null;});
 }
 // A change that still waits stays visible while the one before it is stored.
 function paint(){
  for(const {edits} of changes)for(const edit of edits){
   const point=pointOf(edit),td=cellOf(point),column=tile?.columns[point.column];
   if(td&&column){td.textContent=td.title=displayCell(edit.value,column.storedType??column.type);td.classList.toggle('pe-empty-value',edit.value===null);}
  }
 }
 async function drain(){
  let kept=true;
  while(changes.length){
   const {id,edits,said}=changes[0];let done=false,left=false;
   await idle();
   if(!ready||readOnly||current?.id!==id){changes.length=0;return false;}
   await run(async(signal,isCurrent)=>{
    const next=edits.length===1?await api.explorerEdit({...currentKey(),...edits[0]},{signal}):await api.explorerEditBatch({...currentKey(),cells:edits},{signal});
    left=!isCurrent();
    if(!left){done=true;showEdit(next,edits,said);}
   },{cancellable:false});
   changes.shift();
   // The message says why. The grid goes back to what is stored.
   if(!done){kept=false;if(!left&&tile){const {textContent}=el.status;showTile(tile);status(textContent);}}
  }
  return kept;
 }
 // The new version in the same place, with the same search and sort. The rows are read again right after, because a
 // search or a sort can put them elsewhere.
 function showEdit(next,edits,said){
  const before=tile,query=view,offset=wanted??tile?.offset??0,columns=columnOffset,place={top:el.scroll.scrollTop,left:el.scroll.scrollLeft};
  if(next.editHistory)editHistory.set(next.id,{version:next.version,...next.editHistory});
  choose(next,el.column.value);
  view=query;columnOffset=columns;
  el.search.value=view.search??'';el.filter.value=view.filter?.state??'';el.sort.value=view.sort?.direction??'';showAppliedView();
  if(before){
   const values=new Map(edits.map(edit=>[edit.rowId+' '+edit.columnId,edit.value]));
   resume=true;scrollAfterLoad=place;afterLoad=said;
   showTile({...before,columns:before.columns.map(column=>({...column,type:next.columns.find(({id})=>id===column.id)?.type??column.type})),
    rows:before.rows.map(row=>({...row,values:row.values.map((cell,index)=>{
     const key=row.id+' '+before.columns[index].id;
     return values.has(key)?{...cell,value:values.get(key),truncated:false}:cell;
    })}))});
  }
  wanted=offset;
  onChanged();
 }
 // From one cell to the one beside it. Past the last row or column that is an empty cell, once the change is stored.
 function moveFrom(place,down,right,columnId=null){
  if(!tile)return;
  const at=pointOf(place);
  if(at.row<0||at.column<0){el.scroll.focus({preventScroll:true});return;}
  const back=columnId?tile.columns.findIndex(({id})=>id===columnId):-1,next={row:at.row+down,column:back>=0?back:at.column+right};
  const below=down===1&&!tile.rows[next.row]&&tile.offset+tile.rows.length>=tile.total&&!viewingRows(),column=tile.columnOffset+next.column;
  const point=tile.rows[next.row]&&tile.columns[next.column]?next:at;
  selectRange(point,false);if(!dirty())follow(point);
  cellOf(point).focus();
  if(extension&&(below||column>=current.columnCount)){
   const row=below?current.rowCount:tile.rows[at.row].index,from=cellOf(point);
   void settled().then(()=>{if(tile&&(document.activeElement===from||document.activeElement?.matches('#pe-body [data-pe-column]')))extension.select(row,column);});
  }
 }
 // Waits for the changes that are being stored, and for the grid that shows them.
 async function settled(){const kept=await(saving??true);await idle();return kept;}
 function clearCells(point){
  if(readOnly){status(EARLIER);return;}
  if(!canLeave())return;
  if(!range||!inRange(point.row,point.column))selectRange(point,false);
  try{
   const edits=worksheetClearCells(tile,range).filter((_,index)=>{
    const width=range.right-range.left+1;return tile.rows[range.top+Math.floor(index/width)].values[range.left+index%width].value!==null;
   });
   if(edits.length)store(edits,'Cleared '+edits.length+(edits.length===1?' cell':' cells')+'. Undo takes this back.');
  }catch(error){status(error.message.replace('to cut','to clear'));}
 }
 if(extension)saveBeforeClicks(document,{waiting:()=>extension.waiting||Boolean(cells.open||saving),
  async save(){return cells.commit()&&await settled()&&(!extension.waiting||await extension.commit());},
  within:'button, summary, a[href], td[data-pe-column], th[data-pe-column-id]',skip:control=>control.matches('td')&&isOpen({row:Number(control.dataset.pePosition),column:Number(control.dataset.peColumn)})||extension.bar.contains(control)||Boolean(control.closest('.pp-sheet-more')),
  async find(control){
   if(control.isConnected)return control;
   const {peColumn,peColumnId,pePosition,peRow,peMenu}=control.dataset;
   if(peMenu)return [...el.head.querySelectorAll('.pp-sheet-open')].find(item=>item.dataset.peMenu===peMenu);
   if(peColumnId)return [...el.head.querySelectorAll('[data-pe-column-id]')].find(item=>item.dataset.peColumnId===peColumnId);
   if(peRow)return el.body.querySelector('[data-pe-row="'+peRow+'"]');
   return pePosition?el.body.querySelector('[data-pe-position="'+pePosition+'"][data-pe-column="'+peColumn+'"]'):null;
  }});
 function load(offset){
  if(!current||!ready)return;
  if(active){wanted=offset;return;}
  const key=columnOffset+':'+offset,stored=cache.get(key);
  if(stored){showTile(stored);return;}
  const query=view;
  run(async(signal,isCurrent)=>{
   const page=await api.explorerPage({...currentKey(),query,offset,columnOffset,columnLimit:pageColumns},{signal});
   if(!isCurrent()||query!==view)return;
   cache.set(key,page);
   if(cache.size>3)cache.delete(cache.keys().next().value);
   showTile(page);
  },{keepNotice:true,onError:cancelled=>{
   if(query!==view)return;
   wanted=null;
   if(!tile)el.caption.textContent=cancelled?'View cancelled. Apply the view to try again.':'Rows could not be loaded. Apply the view to try again.';
  }});
 }
 function changeWindow(offset){
  notice=null;
  el.scroll.scrollTop=offset*ROW_HEIGHT;
  load(offset);
 }
 // Shows a source row. A filter can hide it, and then its place is somewhere else.
 function goToRow(rowIndex){
  if(!current.rowFilter){changeWindow(Math.floor(rowIndex/STEP)*STEP);return;}
  void run(async(signal,isCurrent)=>{
   const {found}=await api.explorerPage({...currentKey(),query:{},offset:0,limit:1,columnLimit:1,find:rowIndex},{signal});
   if(!isCurrent())return;
   if(found<0){requestedRow=selected=null;afterLoad='Row '+(rowIndex+1)+' is hidden by a filter. Clear the filter to see it.';}
   const offset=Math.floor(Math.max(0,found)/STEP)*STEP;
   el.scroll.scrollTop=offset*ROW_HEIGHT;wanted=offset;
  });
 }
 const EARLIER='This is an earlier version. Open the current one to change a value.';
 function editCell(point,typed=false){
  if(worksheet){
   const row=tile?.rows[point.row],column=tile?.columns[point.column],cell=row?.values[point.column];
   if(!cell||!ready)return false;
   if(readOnly){status(EARLIER);return false;}
   if(!canLeave())return false;
   // Long text and text with line breaks need the larger box below the grid.
   if(!cell.truncated&&!(typeof cell.value==='string'&&/[\r\n]/.test(cell.value))){
    if(isOpen(point))return true;
    if(!cells.commit())return false;
    const meta=current.columns.find(({id})=>id===column.id),stored=column.storedType??column.type;
    selectRange(point,false);follow(point);
    cells.start({rowId:row.id,rowIndex:row.index,column:{...meta,storedType:stored}},editText(cell.value,column),typed);
    return true;
   }
  }
  if(worksheet)longCell={rowId:tile.rows[point.row].id,columnId:tile.columns[point.column].id};
  if(!selectCell(point,false))return false;
  if(!el.edit.hidden){el.value.focus();el.edit.scrollIntoView?.({block:'nearest'});}
  else if(!el.cell.hidden)el.cell.focus();
  return false;
 }
 // A stored value as it is typed.
 const editText=(value,column)=>value===null?'':typeof value==='number'&&(column.storedType??column.type)===column.type&&['date','time','datetime'].includes(column.type)
  ?formatExplorerValue(value,column.type):asText(value);
 function showEditor(){
  if(readOnly){el.edit.hidden=el.cell.hidden=true;return;}
  const column=chooseColumn(),index=tile?.columns.findIndex(c=>c.id===column?.id)??-1;
  if(draft&&draft.rowId===selected?.id&&draft.columnId===column?.id)return;
  // Values are changed in their cells. The form is for long text, and opens only then, so that a click moves nothing.
  if(worksheet&&(longCell?.rowId!==selected?.id||longCell?.columnId!==column?.id)){longCell=draft=null;el.edit.hidden=el.cell.hidden=true;return;}
  draft=null;
  const row=tile?.rows.find(r=>r.id===selected?.id);
  const cell=index<0?null:row?.values[index];
  el.edit.hidden=!cell||cell.truncated;
  el.cell.hidden=!cell?.truncated;
  if(!cell||cell.truncated)return;
  showValue(cell.value,column);
 }
 function showValue(value,column){
  el.edit.hidden=false;el.cell.hidden=true;
  el['edit-label'].textContent='Source row '+(selected.index+1)+' · '+column.name+'. Earlier versions keep their original data.';
  el.kind.value=value===null?'missing':typeof value==='string'?'text':typeof value;
  el.value.value=editText(value,{type:column.type,storedType:tile?.columns.find(c=>c.id===column.id)?.storedType});
  draft={rowId:selected.id,columnId:column.id,original:value,initial:el.value.value,kind:el.kind.value};
 }
 el.refresh.addEventListener('click',()=>{if(canLeave())run(list,{cancellable:false});});
 el.sample.addEventListener('click',()=>{if(canLeave())run(async(signal,isCurrent)=>{
  const sample=await registerWorkspaceSample(api,signal);
  if(isCurrent())await list(signal,isCurrent,sample.id);
 });});
 el.cancel.addEventListener('click',()=>{wanted=null;active?.abort();});
 el.dataset.addEventListener('change',()=>{
  if(!canLeave()){el.dataset.value=current.id;return;}
  choose(datasets.find(item=>item.id===el.dataset.value));load(0);
 });
 el.column.addEventListener('change',()=>{
  if(!canLeave()){el.column.value=draft.columnId;return;}
  draft=null;el.edit.hidden=el.cell.hidden=true;el.value.value='';
  el.type.value=chooseColumn()?.type??'unknown';el.profile.textContent='';
  if(worksheet&&columnName)columnName.value=chooseColumn()?.name??'';
  validation.columnChanged(chooseColumn());
  if(tile&&!tile.columns.some(c=>c.id===el.column.value)&&!active){
   columnOffset=Math.floor(current.columns.findIndex(c=>c.id===el.column.value)/pageColumns)*pageColumns;
   load(tile.offset);
  }else showEditor();
  onConfigurationChanged();
 });
 if(worksheet&&rename)rename.addEventListener('submit',event=>{
  event.preventDefault();
  if(readOnly||!canLeave())return;
  const column=chooseColumn(),name=columnName.value.trim();
  if(!column||!name||name===column.name)return;
  renameTo(column,name);
 });
 el.query.addEventListener('submit',event=>{
  event.preventDefault();if(active||!current||!canLeave())return;
  // The Clear button has no submitter. It removes the column filters as well.
  if(!event.submitter&&current.rowFilter&&!readOnly){
   view={};
   void run(async(signal,isCurrent)=>{
    const next=await api.explorerFilter(currentKey(),{signal});
    if(isCurrent()){view={};edited(next,el.column.value);}
   });
   return;
  }
  const columnId=el.column.value,search=el.search.value;
  view={search,...(el.filter.value?{filter:{columnId,state:el.filter.value}}:{}),
   ...(el.sort.value?{sort:{columnId,direction:el.sort.value}}:{})};
  showAppliedView();
  clearRange();cache.clear();selected=null;draft=null;wanted=null;tile=null;
  el.edit.hidden=el.cell.hidden=true;el.value.value='';
  el.profile.textContent='';el.body.replaceChildren();el.head.replaceChildren();
  el.table.removeAttribute('aria-rowcount');el.table.removeAttribute('aria-colcount');
  el.caption.textContent='Loading matching rows…';
  el['rows-prev'].disabled=el['rows-next'].disabled=true;
  changeWindow(0);
  onConfigurationChanged();
 });
 el.scroll.addEventListener('scroll',()=>{
  if(!tile?.total)return;
  const offset=Math.min(Math.floor(el.scroll.scrollTop/(ROW_HEIGHT*STEP))*STEP,Math.floor((tile.total-1)/STEP)*STEP);
  if(offset!==tile.offset)load(offset);
 },{passive:true});
 el['rows-prev'].addEventListener('click',()=>{if(tile)changeWindow(Math.max(0,tile.offset-STEP));});
 el['rows-next'].addEventListener('click',()=>{if(tile&&tile.offset+STEP<tile.total)changeWindow(tile.offset+STEP);});
 for(const [button,direction] of [['cols-prev',-1],['cols-next',1]])
  el[button].addEventListener('click',()=>{
   if(!tile||active)return;
   notice=null;columnOffset+=direction*pageColumns;el.scroll.scrollLeft=0;load(tile.offset);onConfigurationChanged();
  });
 for(const [button,isColumn] of [['dataset-profile',false],['column-profile',true]])
  el[button].addEventListener('click',()=>run(async(signal,isCurrent)=>{
   if(!current)return;
   const col=chooseColumn(),profile=await api.explorerProfile({...currentKey(),...(isColumn?{columnId:col.id}:{})},{signal});
   if(!isCurrent())return;
   if(!isColumn)el.profile.textContent=profile.rows+' rows · '+profile.columns+' columns · '+profile.cells+' cells';
   else{
    const {counts,min,max}=profile;
    el.profile.textContent=col.name+' · '+counts.valid+' valid · '+counts.missing+' missing · '+counts.blank+' blank · '+counts.invalid+' invalid'+
     (counts.censored?' · '+counts.censored+' censored':'')+(counts.unresolved?' · '+counts.unresolved+' unresolved':'')+
     (min!==null?' · Minimum '+formatExplorerValue(min,col.type)+' · Maximum '+formatExplorerValue(max,col.type):'');
   }
   status('Profile ready.');
  }));
 el.cell.addEventListener('click',()=>run(async(_signal,isCurrent)=>{
  const column=chooseColumn(),row=selected;
  if(!column||!row)return;
  const value=await api.explorerCell({...currentKey(),columnId:column.id,rowIndex:row.index,rowId:row.id});
  if(isCurrent()&&selected===row&&chooseColumn()?.id===column.id){
   showValue(value,column);el.value.focus();status('Cell ready to edit.');
  }
 },{cancellable:false}));
 el.edit.addEventListener('submit',event=>{
  event.preventDefault();
  if(readOnly)return;
  run(async(signal,isCurrent)=>{
   const column=chooseColumn(),row=selected;
   if(!current||!row||draft?.rowId!==row.id||draft.columnId!==column?.id)return;
   const value=!dirty()?draft.original:parseExplorerEdit(el.kind.value,el.value.value,column.type);
   const next=await api.explorerEdit({...currentKey(),columnId:column.id,rowIndex:row.index,rowId:row.id,value},{signal});
   if(isCurrent()){
    if(managed){edited(next,column.id);return;}
    choose(next,column.id);
    try{await list(signal,isCurrent,next.id);}
    catch{if(isCurrent()){wanted=0;status('Cell revision saved. Refresh datasets to reconcile the list.');}}
   }
  });
 });
 el.discard.addEventListener('click',()=>{
  selected=null;draft=null;longCell=null;el.edit.hidden=el.cell.hidden=true;el.value.value='';
  for(const pick of el.body.querySelectorAll('button'))pick.setAttribute('aria-pressed','false');
  el.scroll.focus({preventScroll:true});status('Cell edit discarded.');
  onChanged();
 });
 setBusy(false);
 return Object.freeze({
  command:command=>runCommand(command),
  canSwitch(){
   if(cells?.open||saving){status('Finish the cell edit first.');return false;}
   if(extension?.waiting){status('Add or discard the new cells first.');return false;}
   return canLeave();
  },
  jumpToRow(rowIndex,columnId){
   const index=current?.columns.findIndex(column=>column.id===columnId);
   if(!ready||index==null||index<0||rowIndex<0||rowIndex>=current.rowCount||!canLeave())return;
   clearRange();view={};cache.clear();tile=null;selected=null;draft=null;requestedRow=rowIndex;
   el.search.value=el.filter.value=el.sort.value='';
   showAppliedView();
   el.column.value=columnId;
   el.type.value=chooseColumn().type;
   validation.columnChanged(chooseColumn());
   columnOffset=Math.floor(index/pageColumns)*pageColumns;
   el.scroll.scrollLeft=0;
   goToRow(rowIndex);
   onConfigurationChanged();
  },
  /** Columns selected by their headings. The key changes with every new selection. */
  getSelectedColumns(){
   if(!current||highlight?.mode!=='column')return null;
   return {key:highlight,columns:highlight.columnIds.flatMap(id=>current.columns.find(column=>column.id===id)??[])};
  },
  getWorkspaceState(){
   return current?{datasetPin:currentKey(),query:structuredClone(view),columnId:chooseColumn()?.id,columnOffset}:null;
  },
  restoreWorkspaceState(state){restored=state;},
  adopt(dataset,{historical=false,focus=null}={}){
   if(!ready)return;
   if(current?.id!==dataset?.id||current?.version!==dataset?.version||historical!==readOnly){
    generation++;active?.abort();active=null;readOnly=historical;
    const saved=restored&&restored.datasetPin.datasetId===dataset?.id&&restored.datasetPin.version===dataset.version?restored:null;
    choose(dataset,saved?.columnId);setBusy(false);
    if(saved){
     restored=null;
     view=structuredClone(saved.query);
     columnOffset=saved.columnOffset??0;
     el.search.value=view.search??'';el.filter.value=view.filter?.state??'';el.sort.value=view.sort?.direction??'';
     showAppliedView();
    }
    if(current)load(0);
   }
   if(focus==='validation')document.getElementById('pv-panel').focus();
   if(focus==='explorer')root.focus();
  },
  show(state){
  const allowed=state==='ready';
  if(allowed===ready)return;
  ready=allowed;root.hidden=!allowed;++generation;
  if(!allowed){
   active?.abort();active=null;editHistory.clear();datasets=[];readOnly=false;restored=null;choose(null);
   setOptions(el.dataset,[]);el.value.value='';status('');setBusy(false);
  }else status('Refresh datasets or open the sample dataset.');
 }});
}
