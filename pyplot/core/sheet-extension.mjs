// The empty cells to the right of and below a worksheet's data, up to C100 and row 1,000. Typing or pasting there adds
// rows and columns. The grid is only painted. One text box moves to the active cell, and typed values wait as labels
// until they are added together, as one step that Undo can take back.
import {createTypeSelect,cellAlignment,typeSelectKeys} from './column-type.mjs';
import {parseExplorerEdit} from './explorer-values.mjs';
import {TYPED_NUMBER,copiedRows,moreButton,sheetColumns,sheetRows} from './sheet-size.mjs';

// Only the empty rows near the visible part exist, so a sheet of 1,000 rows costs no more than a short one.
const ROW_HEIGHT=32,AROUND=10;
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

export function createSheetExtension(document,{scroll,table,head,body,state,enter,leaveTo,save,say}){
 const node=(tag,className,text)=>{const item=document.createElement(tag);if(className)item.className=className;if(text)item.textContent=text;return item;};
 const tail=node('tbody','pp-sheet-tail'),layer=node('div','pp-sheet-layer'),box=node('input','pp-sheet-box'),bar=node('div','pp-sheet-added'),note=node('span');
 tail.setAttribute('aria-hidden','true');
 box.type='text';box.maxLength=4096;box.hidden=true;box.autocomplete='off';box.spellcheck=false;
 const add=node('button',null,'Add to worksheet'),discard=node('button',null,'Discard');
 add.type=discard.type='button';bar.hidden=true;note.setAttribute('role','status');bar.append(note,add,discard);
 const moreColumns=moreButton(document,'column',()=>more(0,1)),moreRows=moreButton(document,'row',()=>more(1,0)),lastLine=node('tbody'),lastRow=node('tr','pp-sheet-more-row');
 lastRow.append(moreRows.cell);lastLine.append(lastRow);
 table.append(tail,lastLine);layer.append(box);scroll.append(layer);scroll.after(bar);
 const pending=new Map(),names=new Map(),labels=new Map();
 // Types chosen for empty columns, by position. Choosing one adds nothing until the column is used.
 const kinds=new Map();
 const space=()=>{const row=node('tr','pp-blank-sheet-space'),cell=node('td');row.append(cell);return row;};
 const above=space(),below=space(),lines=new Map();tail.append(above,below);
 let from=0,to=0;
 let lit=null,active=null,editing=null,tabFrom=null,built='';
 const key=(row,column)=>row+':'+column;
 const heads=()=>[...head.querySelectorAll('tr > th:not(.pp-sheet-more)')];
 // Rows and columns added with the + buttons, for each worksheet. They reach the data once they hold a value or a name.
 const sizes=new Map();
 const bounds=()=>{const {id,rowCount,columnCount}=state(),size=sizes.get(id);return {rows:Math.max(sheetRows(rowCount),size?.rows??0),columns:Math.max(sheetColumns(columnCount),size?.columns??0)};};
 const isData=(row,column)=>{const {rowCount,columnCount}=state();return row<rowCount&&column<columnCount;};

 // Redraws the empty area around the rows and columns now shown.
 function refresh(){
  const {rowCount,columnCount,offset,shown,lastPage}=state(),{rows,columns}=bounds();
  const extra=lastPage?columns-columnCount:0,line=head.querySelector('tr');
  if(!line)return;
  if(line.querySelectorAll('.pp-sheet-extra').length!==extra){
   for(const old of line.querySelectorAll('.pp-sheet-extra'))old.remove();
   for(let index=0;index<extra;index++){
    const column=columnCount+index,th=node('th','pp-sheet-extra'),type=createTypeSelect(document,{value:kinds.get(column)??'',empty:'Auto',label:'Data type of C'+(column+1)+', new column'});
    th.scope='col';type.tabIndex=-1;type.disabled=!state().editable;
    th.append(node('span','pp-worksheet-column-index','C'+(column+1)),type,node('span','pp-sheet-name'));line.append(th);
   }
  }
  if(extra)line.append(moreColumns.cell);else moreColumns.cell.remove();
  moreColumns.button.disabled=moreRows.button.disabled=!state().editable;
  for(const row of body.rows){
   if(row.classList.contains('pe-spacer')){row.cells[0].colSpan=shown+1+extra;continue;}
   if(!extra)continue;
   if(row.lastElementChild.classList.contains('pp-sheet-extra')){row.lastElementChild.colSpan=extra;continue;}
   const cell=node('td','pp-sheet-extra');cell.colSpan=extra;cell.setAttribute('aria-hidden','true');row.append(cell);
  }
  const next=[rowCount,rows,shown,extra].join();
  if(built!==next){
   built=next;
   for(const line of lines.values())line.remove();
   lines.clear();from=to=0;
   above.cells[0].colSpan=below.cells[0].colSpan=shown+1+extra;
  }
  draw();
  const width=heads()[1]?.getBoundingClientRect().width;
  if(width)table.style.setProperty('--pp-sheet-column',width+'px');
  place();
 }
 const holds=row=>[...pending.keys()].some(id=>id.startsWith(row+':'));
 let drawnFor=0;
 function draw(center){
  drawnFor=scroll.clientHeight;
  const {rowCount,shown}=state(),{rows}=bounds(),seen=Math.ceil((scroll.clientHeight||ROW_HEIGHT*20)/ROW_HEIGHT);
  const top=scroll.getBoundingClientRect().top-tail.getBoundingClientRect().top;
  const first=center===undefined?rowCount+Math.floor(top/ROW_HEIGHT):center-Math.floor(seen/2);
  const start=Math.max(rowCount,Math.min(rows,first-AROUND)),end=Math.max(start,Math.min(rows,first+seen+AROUND));
  if(start===from&&end===to&&lines.size)return;
  for(const [row,line] of lines)if(row<start||row>=end){line.remove();lines.delete(row);}
  let after=above;
  for(let row=start;row<end;row++){
   let line=lines.get(row);
   if(!line){
    line=node('tr');const number=node('th'),cell=node('td','pp-sheet-extra');
    line.dataset.row=row;line.classList.toggle('pp-row-filled',holds(row));
    number.append(node('span',null,String(row+1)));cell.colSpan=above.cells[0].colSpan-1;line.append(number,cell);lines.set(row,line);
   }
   if(after.nextSibling!==line)after.after(line);
   after=line;
  }
  from=start;to=end;
  above.cells[0].style.height=(start-rowCount)*ROW_HEIGHT+'px';below.cells[0].style.height=(rows-end)*ROW_HEIGHT+'px';
  light();
 }
 scroll.addEventListener('scroll',()=>draw());
 // The pane's divider and the window change how many rows fit. Only a taller sheet needs more of them, so drawing
 // can never set off another drawing where the sheet's own height follows its rows.
 const Resize=document.defaultView?.ResizeObserver;
 const fit=()=>{if(lines.size&&scroll.clientHeight>drawnFor)draw();};
 if(Resize)new Resize(()=>document.defaultView?.requestAnimationFrame(fit)).observe(scroll);
 function more(rows,columns){
  finish(true);
  const now=bounds(),{id}=state();
  sizes.set(id,{rows:now.rows+rows,columns:now.columns+columns});refresh();
  select(rows?now.rows:0,columns?now.columns:active?.column??state().offset);
  if(columns)scroll.scrollLeft=scroll.scrollWidth;else scroll.scrollTop=scroll.scrollHeight;
 }
 function rowOf(row){
  const {rowCount}=state();
  return row>=rowCount?lines.get(row):body.querySelector('[data-pe-row="'+row+'"]')?.closest('tr');
 }
 function put(item,row,column){
  const {offset,rowCount}=state(),below=row>=rowCount,line=below?tail:rowOf(row),top=heads()[column-offset+1];
  if(!line||!top||column<offset){item.style.visibility='hidden';return;}
  const base=scroll.getBoundingClientRect(),place=line.getBoundingClientRect(),x=top.getBoundingClientRect();
  // Empty rows all have one height, so a row that is not drawn has a place too.
  const y=below?{top:place.top+(row-rowCount)*ROW_HEIGHT,height:ROW_HEIGHT}:place;
  item.style.visibility='';
  item.style.left=x.left-base.left-scroll.clientLeft+scroll.scrollLeft+'px';item.style.top=y.top-base.top-scroll.clientTop+scroll.scrollTop+'px';
  item.style.width=x.width+'px';item.style.height=y.height+'px';
 }
 function place(){
  for(const [id,label] of labels){const [row,column]=id.split(':').map(Number);put(label,row,column);}
  for(const [column,label] of names)putName(label,column);
  if(active){put(box,active.row,active.column);light();}
 }
 function putName(label,column){
  const {offset}=state(),top=heads()[column-offset+1];
  const name=top?.querySelector('.pp-sheet-name');
  if(name&&!name.querySelector('input'))name.textContent=label;
 }

 function select(row,column){
  const {rows,columns}=bounds(),{offset}=state();
  row=Math.max(0,Math.min(rows-1,row));column=Math.max(offset,Math.min(columns-1,column));
  const {filtered,rows:shownRows,rowCount}=state();
  if(filtered&&row<rowCount&&!shownRows.includes(row))row=shownRows[0]??rowCount;
  if(isData(row,column)){leave(row,column);return;}
  if(!active)enter();
  active={row,column};editing=null;
  box.hidden=false;box.value=pending.get(key(row,column))??'';box.readOnly=!state().editable;
  box.setAttribute('aria-label','Row '+(row+1)+', C'+(column+1)+', new cell');
  put(box,row,column);box.focus({preventScroll:true});box.scrollIntoView?.({block:'nearest',inline:'nearest'});
  if(row>=state().rowCount&&!lines.has(row))draw(row);
  light();
 }
 function light(){
  heads().forEach((th,index)=>{if(th.classList.contains('pp-sheet-extra'))th.classList.toggle('pp-sheet-current',Boolean(active)&&state().focus&&index===active.column-state().offset+1);});
  lit?.classList.remove('pp-sheet-current');lit=active&&state().focus?rowOf(active.row)?.cells[0]:null;lit?.classList.add('pp-sheet-current');
 }
 // The row above or below on screen. A filter or a sort can put any other row there.
 function rowBeside(row,step){
  const {rowCount,rows,complete}=state(),below=row>=rowCount;
  if(below&&(row+step>=rowCount||!complete))return row+step;
  const at=below?rows.length:rows.indexOf(row);
  return at<0?row+step:rows[at+step]??(step>0?complete?rowCount:row+step:row);
 }
 function hide(){active=editing=tabFrom=null;box.hidden=true;light();}
 const alignment=(value,column)=>cellAlignment(value,kinds.get(column)??(TYPED_NUMBER.test(value)?'number':'mixed'));
 function set(row,column,text){
  const id=key(row,column),value=text.trim();
  if(value)pending.set(id,value);else pending.delete(id);
  // A row number is boxed as soon as its row holds a value.
  lines.get(row)?.classList.toggle('pp-row-filled',Boolean(value)||holds(row));
  let label=labels.get(id);
  if(!value){label?.remove();labels.delete(id);}
  else{
   if(!label){label=node('div','pp-sheet-pending');labels.set(id,label);layer.prepend(label);}
   label.textContent=value;label.dataset.align=alignment(value,column);put(label,row,column);
  }
 }
 function count(){
  const total=pending.size+names.size;
  bar.hidden=!total;
  if(total)note.textContent=pending.size?pending.size.toLocaleString('en')+(pending.size===1?' new cell':' new cells'):'New column';
 }
 function finish(keep){
  if(!active||!editing)return;
  const {row,column}=active;
  if(keep)set(row,column,box.value);else box.value=editing.before;
  editing=null;count();
 }
 async function leave(row,column){
  finish(true);
  const target={row,column};
  hide();
  if(pending.size||names.size)if(!await commit())return;
  leaveTo(target.row,target.column);
 }
 function clear(){
  for(const line of lines.values())line.classList.remove('pp-row-filled');
  pending.clear();names.clear();for(const label of labels.values())label.remove();labels.clear();
  for(const name of head.querySelectorAll('.pp-sheet-extra .pp-sheet-name'))name.textContent='';
  hide();count();
 }

 // A new column takes its type from what was typed. In an existing one, a value that does not fit stays as text, where
 // it is counted as invalid, like any other.
 function request(){
  const {rowCount,columnCount,columns:existing}=state(),spots=[...pending].map(([id,value])=>{const [row,column]=id.split(':').map(Number);return {row,column,value};});
  const last=Math.max(columnCount-1,...spots.map(({column})=>column),...names.keys()),used=new Set(existing.map(({name})=>name.toLowerCase()));
  const columns=[];
  for(let column=columnCount;column<=last;column++){
   const typed=spots.filter(spot=>spot.column===column).map(({value})=>value),numbers=typed.filter(value=>TYPED_NUMBER.test(value)).length;
   const name=names.get(column)??'C'+(column+1);let next=name,number=2;
   while(used.has(next.toLowerCase()))next=name+' ('+number+++')';
   used.add(next.toLowerCase());
   const chosen=kinds.get(column);
   columns.push({name:next,type:['text','number','mixed'].includes(chosen)?chosen:!typed.length?'unknown':numbers===typed.length?'number':numbers?'mixed':'text',
    ...(chosen&&!['text','number','mixed'].includes(chosen)?{then:chosen}:{})});
  }
  const stored=column=>column<columnCount?existing[column].storedType??existing[column].type:columns[column-columnCount].type;
  const cells=spots.map(({row,column,value})=>{
   const type=stored(column);
   if(type==='text')return {row,column,value};
   if(/^(?:true|false)$/i.test(value)&&['boolean','mixed','unknown'].includes(type))return {row,column,value:value.toLowerCase()==='true'};
   try{return {row,column,value:parseExplorerEdit('number',value,type)};}
   catch{return {row,column,value:TYPED_NUMBER.test(value)&&!['date','time','datetime','boolean'].includes(type)?Number(value):value};}
  });
  return {rows:Math.max(0,...spots.map(({row})=>row+1-rowCount)),columns,cells};
 }
 async function commit(){
  finish(true);
  if(!pending.size&&!names.size)return true;
  const wanted=request(),first=state().columnCount,done=await save(wanted);
  if(!done)return false;
  for(let index=0;index<wanted.columns.length;index++)kinds.delete(first+index);
  clear();
  const parts=[wanted.rows&&wanted.rows.toLocaleString('en')+(wanted.rows===1?' row':' rows'),wanted.columns.length&&wanted.columns.length+(wanted.columns.length===1?' column':' columns')].filter(Boolean);
  say('Added '+parts.join(' and ')+'.'+(wanted.columns.some(column=>column.then)?'':' Undo takes this back.'));
  return true;
 }
 function fill(rows){
  if(!active)return;
  const {row:top,column:left}=active,limit=bounds();
  if(top+rows.length>Math.max(limit.rows,state().rowCount+20000)||left+Math.max(...rows.map(row=>row.length))>limit.columns){
   say('These cells do not fit in this worksheet. Import them as a file.');return;
  }
  if(state().filtered&&top<state().rowCount&&rows.length>1){say('Clear the filter and sort before pasting beside your data, so that no value lands in a hidden row.');return;}
  const overlap=rows.some((row,y)=>row.some((_,x)=>isData(top+y,left+x)));
  if(overlap){say('Some of these cells would cover existing data. Start the paste outside your data.');return;}
  editing=null;
  rows.forEach((row,y)=>row.forEach((value,x)=>set(top+y,left+x,value)));
  box.value=pending.get(key(top,left))??'';count();
 }

 box.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  event.stopPropagation();
  const primary=event.ctrlKey||event.metaKey||event.altKey,{key:name}=event,step=STEPS[name];
  const move=(row,column)=>{event.preventDefault();finish(true);select(row===active.row?row:rowBeside(active.row,row-active.row),column);};
  if(name==='Escape'){event.preventDefault();finish(false);return;}
  if(name==='Enter'){const back=tabFrom;move(active.row+(event.shiftKey?-1:1),back??active.column);tabFrom=null;return;}
  if(name==='Tab'&&(editing||tabFrom!==null)){const from=tabFrom??active.column;move(active.row,active.column+(event.shiftKey?-1:1));tabFrom=from;return;}
  if(step&&!primary&&(!editing||editing.typed)){move(active.row+step[0],active.column+step[1]);tabFrom=null;return;}
  if(box.readOnly||editing||primary)return;
  if(name==='Delete'||name==='Backspace'){event.preventDefault();box.value='';set(active.row,active.column,'');count();}
  else if(name==='F2'){event.preventDefault();editing={before:box.value,typed:false};}
  else if(name.length===1){editing={before:box.value,typed:true};box.value='';}
 });
 box.addEventListener('input',()=>{editing??={before:pending.get(key(active.row,active.column))??'',typed:true};});
 box.addEventListener('dblclick',()=>{if(!box.readOnly)editing??={before:box.value,typed:false};});
 box.addEventListener('blur',()=>{finish(true);});
 box.addEventListener('paste',event=>{
  const text=event.clipboardData?.getData('text/plain')??'';
  if(box.readOnly||editing&&!/[\t\n]/.test(text)||!text)return;
  event.preventDefault();event.stopPropagation();
  void copiedRows(text).then(fill);
 });
 // The painted cells: find the column under the pointer from the headings.
 const spot=event=>{
  const cell=event.target.closest?.('td.pp-sheet-extra');
  if(!cell)return null;
  const line=cell.parentElement,row=line.parentElement===tail?Number(line.dataset.row):Number(line.querySelector('[data-pe-row]')?.dataset.peRow);
  const index=heads().findIndex(th=>{const rect=th.getBoundingClientRect();return event.clientX>=rect.left&&event.clientX<rect.right;});
  return Number.isInteger(row)&&index>0?{row,column:state().offset+index-1}:null;
 };
 table.addEventListener('mousedown',event=>{
  const place=spot(event);
  if(!place)return;
  event.preventDefault();finish(true);
  if(!state().editable){say('This is an earlier version. Open the current one to add rows or columns.');return;}
  tabFrom=null;select(place.row,place.column);
 });
 head.addEventListener('change',event=>{
  const th=event.target.closest('.pp-sheet-extra');
  if(!th||!event.target.matches('.pp-column-type'))return;
  const column=state().offset+heads().indexOf(th)-1;
  if(event.target.value)kinds.set(column,event.target.value);else kinds.delete(column);
  for(const [id,label] of labels)if(Number(id.split(':')[1])===column)label.dataset.align=alignment(label.textContent,column);
 });
 head.addEventListener('keydown',event=>{
  const th=event.target.closest('.pp-sheet-extra');
  if(!th||!event.target.matches('.pp-column-type'))return;
  typeSelectKeys(event,name=>{
   const at=heads().indexOf(th);
   if(name==='ArrowDown')select(0,state().offset+at-1);
   else if(name!=='ArrowUp')heads()[at+(name==='ArrowRight'?1:-1)]?.querySelector('select')?.focus();
  });
 });
 // Double-click an empty heading to name the new column. Enter then goes to its first row.
 head.addEventListener('dblclick',event=>{
  const th=event.target.closest('.pp-sheet-extra');
  if(!th||!state().editable||event.target.closest('.pp-column-type')||th.querySelector('input'))return;
  const column=state().offset+heads().indexOf(th)-1,input=node('input','pp-sheet-rename');
  input.type='text';input.maxLength=4096;input.value=names.get(column)??'';input.setAttribute('aria-label','Name of new column C'+(column+1));
  let open=true;
  const place=th.querySelector('.pp-sheet-name');
  const close=(keep,next)=>{
   if(!open)return;
   open=false;const name=input.value.trim();
   if(keep){if(name)names.set(column,name);else names.delete(column);}
   place.textContent=names.get(column)??'';
   count();
   if(next)select(0,column);
  };
  input.addEventListener('keydown',event=>{event.stopPropagation();if(event.key==='Enter'||event.key==='Escape'){event.preventDefault();close(event.key==='Enter',event.key==='Enter');}});
  input.addEventListener('blur',()=>close(true));
  place.replaceChildren(input);input.focus();input.select();
 });
 add.addEventListener('click',()=>void commit());
 discard.addEventListener('click',()=>{clear();say('The new cells were discarded.');});
 return Object.freeze({refresh,select,clear,commit,bar,
  // Another worksheet starts without the types chosen for this one.
  forget(){kinds.clear();clear();},get waiting(){return Boolean(pending.size||names.size||editing&&box.value.trim());}});
}
