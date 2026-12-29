// The empty worksheet people see before there is any data. Copied cells pasted into it are imported at once. Typed
// cells stay here as a draft until they are used, and then become a real worksheet. Only the rows on screen exist as
// cells; the values are kept apart, so all 1,000 rows and 100 columns stay quick.
import {cellAlignment,createTypeSelect,typeSelectKeys} from './column-type.mjs';
import {SHEET_COLUMNS,SHEET_ROWS,TYPED_NUMBER,moreButton} from './sheet-size.mjs';
import {createEmptySheetMenu} from './sheet-menu.mjs';
import {worksheetSettings} from './worksheet-settings.mjs';

const ROW_HEIGHT=24,AROUND=15;
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

export function createBlankWorksheet(document,{onUse=()=>{},onNote=()=>{},onCommand=()=>{}}={}){
 let columns=SHEET_COLUMNS,rowTotal=SHEET_ROWS;
 const node=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 const root=node('div'),hint=node('p'),scroll=node('div'),table=node('table'),head=node('thead'),body=node('tbody');
 root.className='pp-blank-sheet';root.hidden=true;
 hint.id='pp-blank-sheet-hint';
 const intro='Type here, or copy cells in Excel and press Ctrl+V (⌘V on a Mac). The Names row holds the column names.';
 hint.textContent=intro;
 const bar=node('div'),use=node('button','Use this data'),clearAll=node('button','Clear');
 bar.className='pp-blank-sheet-bar';use.type=clearAll.type='button';use.hidden=clearAll.hidden=true;
 use.addEventListener('click',()=>onUse());
 clearAll.addEventListener('click',()=>{clear();goTo(0,0);});
 bar.append(hint,use,clearAll);
 scroll.className='pp-table-scroll';scroll.tabIndex=-1;
 table.setAttribute('role','grid');table.setAttribute('aria-label','Empty worksheet');table.setAttribute('aria-describedby',hint.id);
 const size=()=>{table.setAttribute('aria-rowcount',String(rowTotal+3));table.setAttribute('aria-colcount',String(columns+1));};
 size();
 const settings=worksheetSettings(document);
 // values[row][column]; row 0 holds the names.
 const values=new Map(),valueAt=(row,column)=>values.get(row)?.get(column)??'';
 const columnHeads=[],types=[],lines=new Map();
 const top=node('tr');top.append(node('td'));
 const typeRow=node('tr');typeRow.className='pp-blank-sheet-types';typeRow.append(node('td','Type'));
 function addHead(column){
  const th=node('th','C'+(column+1));th.scope='col';columnHeads.push(th);top.insertBefore(th,top.querySelector('.pp-sheet-more'));
  const cell=node('td'),select=createTypeSelect(document,{value:'',empty:'Auto',label:'Data type of C'+(column+1)});
  select.tabIndex=-1;cell.append(select);typeRow.append(cell);types.push(select);
  th.addEventListener('click',()=>pick('column',0,column));
  th.addEventListener('dblclick',()=>{if(settings.on('rename')){goTo(0,column);edit();}});
 }
 for(let column=0;column<columns;column++)addHead(column);
 const moreColumns=moreButton(document,'column',addColumn),moreRows=moreButton(document,'row',addRow);
 moreColumns.cell.rowSpan=3;top.append(moreColumns.cell);
 head.append(top,typeRow);
 table.append(head,body);scroll.append(table);root.append(bar,scroll);

 let current={row:0,column:0},mode='cell',editor=null,tabFrom=null,tapped='';
 const cellAt=(row,column)=>lines.get(row)?.cells[column+1];
 const spot=cell=>({row:Number(cell.dataset.row),column:Number(cell.dataset.column)});
 const isCurrent=cell=>{const {row,column}=spot(cell);return row===current.row&&column===current.column;};
 function paint(cell,row,column){
  const value=valueAt(row,column),type=types[column].value||(TYPED_NUMBER.test(value)?'number':/^(?:true|false)$/i.test(value)?'boolean':'mixed');
  cell.textContent=value;
  if(row&&value)cell.dataset.align=cellAlignment(value,type);else delete cell.dataset.align;
 }
 function line(row){
  const tr=node('tr'),label=node('th');
  label.append(node('span',row?String(row):'Names'));tr.classList.toggle('pp-row-filled',row>0&&values.has(row));
  label.scope='row';tr.append(label);tr.setAttribute('aria-rowindex',String(row+3));
  if(!row)tr.classList.add('pp-blank-sheet-names');
  for(let column=0;column<columns;column++)tr.append(blankCell(row,column));
  lines.set(row,tr);return tr;
 }
 function blankCell(row,column){
  const cell=node('td');
  cell.setAttribute('role','gridcell');cell.tabIndex=-1;cell.dataset.row=row;cell.dataset.column=column;
  paint(cell,row,column);return cell;
 }
 // Added columns and rows stay until the page is closed. They reach the data once they hold a value or a name.
 function addColumn(){
  finish(true);
  const column=columns++;addHead(column);
  for(const [row,tr] of lines)tr.append(blankCell(row,column));
  size();goTo(0,column);scroll.scrollLeft=scroll.scrollWidth;
 }
 function addRow(){
  finish(true);
  rowTotal++;size();draw(rowTotal);goTo(rowTotal,current.column);scroll.scrollTop=scroll.scrollHeight;
 }
 head.append(line(0));
 const spacer=()=>{const tr=node('tr'),cell=node('td');tr.className='pp-blank-sheet-space';tr.setAttribute('aria-hidden','true');cell.colSpan=columns+1;tr.append(cell);return tr;};
 const above=spacer(),below=spacer();body.append(above,below);
 const lastLine=node('tr');lastLine.className='pp-sheet-more-row';lastLine.append(moreRows.cell);body.append(lastLine);
 let from=0,to=0;
 // Keeps the rows around the visible part. Rows already there stay, so typing and focus are never interrupted.
 let drawnFor=0;
 function draw(center){
  drawnFor=scroll.clientHeight;
  const seen=Math.ceil((scroll.clientHeight||ROW_HEIGHT*20)/ROW_HEIGHT),first=center===undefined?Math.floor(scroll.scrollTop/ROW_HEIGHT)+1:center-Math.floor(seen/2);
  const start=Math.max(1,Math.min(rowTotal,first-AROUND)),end=Math.min(rowTotal,first+seen+AROUND);
  if(start===from&&end===to)return;
  const held=document.activeElement?.closest?.('[data-row]');
  for(const [row,tr] of lines)if(row&&(row<start||row>end)){
   if(tr.contains(held)){finish(true);scroll.focus({preventScroll:true});}
   tr.remove();lines.delete(row);
  }
  let after=above;
  for(let row=start;row<=end;row++){const tr=lines.get(row)??line(row);if(after.nextSibling!==tr)after.after(tr);after=tr;}
  from=start;to=end;
  above.firstChild.style.height=(start-1)*ROW_HEIGHT+'px';below.firstChild.style.height=(rowTotal-end)*ROW_HEIGHT+'px';
  showHighlight();
 }
 scroll.addEventListener('scroll',()=>draw());
 // The pane's divider and the window change how many rows fit. Only a taller sheet needs more of them, so drawing
 // can never set off another drawing where the sheet's own height follows its rows.
 const Resize=document.defaultView?.ResizeObserver;
 const fit=()=>{if(scroll.clientHeight>drawnFor)draw();};
 if(Resize)new Resize(()=>document.defaultView?.requestAnimationFrame(fit)).observe(scroll);
 function goTo(row,column){
  row=Math.max(0,Math.min(rowTotal,row));column=Math.max(0,Math.min(columns-1,column));
  if(!lines.has(row)){scroll.scrollTop=Math.max(0,row*ROW_HEIGHT-scroll.clientHeight/2);draw(row);}
  cellAt(row,column).focus();
 }
 function select(row,column){
  current={row,column};mode='cell';showHighlight();
 }
 function showHighlight(){
  const {row,column}=current,focus=mode==='cell'&&settings.on('focus');
  const inRow=mode==='row'||focus,inColumn=mode==='column'||focus;
  for(const [y,tr] of lines){
   tr.cells[0].classList.toggle('pp-sheet-current',inRow&&y===row);
   for(let x=0;x<columns;x++){
    const cell=tr.cells[x+1],here=y===row&&x===column;
    cell.classList.toggle('pp-sheet-picked',mode==='row'&&y===row||mode==='column'&&x===column);
    cell.classList.toggle('pp-sheet-focus',focus&&(y===row||x===column));
    if(here!==cell.hasAttribute('aria-selected')){cell.tabIndex=here?0:-1;if(here)cell.setAttribute('aria-selected','true');else cell.removeAttribute('aria-selected');}
   }
  }
  columnHeads.forEach((heading,x)=>heading.classList.toggle('pp-sheet-current',inColumn&&x===column));
 }
 function pick(kind,row,column){
  if(!settings.on(kind))return;
  goTo(row,column);mode=kind;showHighlight();
 }
 const showTypes=()=>{typeRow.hidden=!settings.on('types');};
 showTypes();settings.onChange(()=>{showTypes();showHighlight();});
 table.addEventListener('click',event=>{
  const label=event.target.closest('th[scope=row]');
  if(label){for(const [row,tr] of lines)if(tr.cells[0]===label){pick('row',row,0);break;}return;}
  if(event.target.dataset.row!==undefined&&isCurrent(event.target)&&mode!=='cell'){mode='cell';showHighlight();}
 });
 table.addEventListener('dblclick',event=>{if(event.target.dataset.row!==undefined&&isCurrent(event.target))edit();});
 // Only headings have the menu: C1 with its type and name, and the row numbers. Cells keep the browser's own menu.
 const menu=createEmptySheetMenu(document,root,onCommand),usedColumns=()=>[...new Set([...values.values()].flatMap(row=>[...row.keys()]))].sort((a,b)=>a-b);
 function openMenu(event){
  if(event.target.closest('input'))return;
  const line=event.target.closest('tr'),label=event.target.closest('th[scope=row]'),place={x:event.clientX,y:event.clientY};
  const [row]=label?[...lines].find(([,tr])=>tr.cells[0]===label)??[]:[],inHead=head.contains(line);
  const column=inHead&&!event.target.closest('.pp-sheet-more')?[...line.children].indexOf(event.target.closest('th, td'))-1:-1;
  if(row>0){
   event.preventDefault();finish(true);pick('row',row,current.column);
   menu.open({axis:'row',index:row-1,filled:values.has(row),place,from:cellAt(row,current.column)});
  }else if(column>=0){
   event.preventDefault();finish(true);
   const used=usedColumns(),filled=used.includes(column)&&[...values].some(([y,line])=>y>0&&line.has(column));
   pick('column',0,column);menu.open({axis:'column',index:used.indexOf(column),filled,place,from:cellAt(0,column)});
  }
 }
 table.addEventListener('contextmenu',openMenu);
 // A second tap edits, because a phone shows its keyboard only for a text box.
 table.addEventListener('pointerup',event=>{
  if(event.pointerType!=='touch'||event.target.dataset.row===undefined||!isCurrent(event.target))return;
  const id=current.row+':'+current.column;
  if(tapped===id)edit();
  tapped=id;
 });

 // One text box moves to the cell being edited. `typed` is set when a key press started it: the arrows then move on
 // to the next cell, as in Excel. After F2 or a double-click they move inside the text.
 function edit(first){
  if(editor)return;
  const {row,column}=current,cell=cellAt(row,column),input=node('input');
  input.type='text';input.maxLength=4096;input.value=first??valueAt(row,column);input.className='pp-sheet-rename';
  input.setAttribute('aria-label',(row?'Row '+row+', column ':'Name of column ')+'C'+(column+1));
  editor={row,column,cell,input,typed:first!==undefined};
  cell.replaceChildren(input);input.focus();
  if(first===undefined)input.select();
  input.addEventListener('blur',()=>finish(true));
 }
 function finish(save){
  if(!editor)return;
  const {row,column,cell,input}=editor;editor=null;
  if(save)setValue(row,column,input.value);else paint(cell,row,column);
  refresh();
 }
 function setValue(row,column,text){
  const value=text.trim();
  if(value){if(!values.has(row))values.set(row,new Map());values.get(row).set(column,value);}
  else if(values.get(row)?.delete(column)&&!values.get(row).size)values.delete(row);
  const cell=cellAt(row,column);
  if(cell){paint(cell,row,column);cell.parentElement.classList.toggle('pp-row-filled',row>0&&values.has(row));}
 }
 const hasEntries=()=>values.size>0||Boolean(editor?.input.value.trim());
 function refresh(){
  const any=hasEntries();
  use.hidden=clearAll.hidden=!any;
  hint.textContent=any?'Choose a graph or analysis when you are ready, or':intro;
 }
 function clear(){
  editor=null;tabFrom=null;values.clear();
  for(const item of types)item.value='';
  for(const tr of lines.values())tr.classList.remove('pp-row-filled');
  for(const [row,tr] of lines)for(let column=0;column<columns;column++)if(tr.cells[column+1].firstChild)paint(tr.cells[column+1],row,column);
  refresh();
 }
 typeRow.addEventListener('change',event=>{
  const column=types.indexOf(event.target);
  for(const [row,tr] of lines)if(row)paint(tr.cells[column+1],row,column);
 });
 typeRow.addEventListener('keydown',event=>typeSelectKeys(event,key=>{
  const column=types.indexOf(event.target);
  if(key==='ArrowDown')goTo(0,column);
  else if(key!=='ArrowUp')types[column+(key==='ArrowRight'?1:-1)]?.focus();
 }));
 table.addEventListener('focusin',event=>{
  const cell=event.target.closest('[data-row]');
  if(cell&&!isCurrent(cell)){const {row,column}=spot(cell);select(row,column);}
 });
 scroll.addEventListener('keydown',event=>{
  if(event.isComposing||event.target.matches('select'))return;
  const {row,column}=current,{key}=event;
  if(editor){
   event.stopPropagation();
   const step=editor.typed?STEPS[key]:null;
   if(key==='Escape'){event.preventDefault();finish(false);goTo(row,column);return;}
   if(!step&&key!=='Enter'&&key!=='Tab')return;
   event.preventDefault();finish(true);
   if(key==='Tab'){
    // Enter after a row of Tabs returns to the column where the row began.
    tabFrom??=column;goTo(row,column+(event.shiftKey?-1:1));
   }else if(key==='Enter'){goTo(row+(event.shiftKey?-1:1),tabFrom??column);tabFrom=null;}
   else{goTo(row+step[0],column+step[1]);tabFrom=null;}
   return;
  }
  if(event.ctrlKey||event.metaKey||event.altKey)return;
  const step=STEPS[key];
  if(step||key==='Home'||key==='End'||key==='PageUp'||key==='PageDown'){
   event.preventDefault();
   if(key==='ArrowUp'&&!row&&!typeRow.hidden){types[column].focus();return;}
   if(step)goTo(row+step[0],column+step[1]);
   else if(key==='Home'||key==='End')goTo(row,key==='Home'?0:columns-1);
   else goTo(row+(key==='PageDown'?20:-20),column);
  }else if(key==='F2'){event.preventDefault();goTo(row,column);edit();}
  else if(key==='Enter'){event.preventDefault();goTo(row+(event.shiftKey?-1:1),tabFrom??column);tabFrom=null;}
  else if(key==='Delete'||key==='Backspace'){
   event.preventDefault();
   if(mode==='row')for(const x of [...values.get(row)?.keys()??[]])setValue(row,x,'');
   else if(mode==='column')for(const y of [...values.keys()])setValue(y,column,'');
   else setValue(row,column,'');
   refresh();
  }else if(key.length===1&&key!==' '){event.preventDefault();goTo(row,column);edit(key);}
 });
 draw();select(0,0);
 return Object.freeze({
  root,
  hasEntries,clear,note:onNote,
  // The sheet has no size until it is shown.
  resize(){draw();},
  // Puts copied cells into the draft, starting at the selected cell.
  fill(rows){
   const {row:top,column:left}=current;
   if(top+rows.length-1>rowTotal||left+Math.max(...rows.map(row=>row.length))>columns){
    onNote('These cells do not fit in this sheet. Choose Use this data first, or import the file.');return;
   }
   rows.forEach((row,y)=>row.forEach((value,x)=>setValue(top+y,left+x,value)));
   refresh();
  },
  // The typed cells as {names,types,rows}, without unused columns and without the empty rows below the last value.
  // Empty rows in between are kept, because their position can matter.
  draft(){
   finish(true);
   const columns=usedColumns(),used=new Set();
   const names=columns.map(column=>{
    const name=valueAt(0,column)||'C'+(column+1);let next=name,number=2;
    while(used.has(next.toLowerCase()))next=name+' ('+number+++')';
    used.add(next.toLowerCase());return next;
   });
   return {names,types:columns.map(column=>typeRow.hidden?'':types[column].value),
    rows:Array.from({length:Math.max(0,...values.keys())},(_,row)=>columns.map(column=>valueAt(row+1,column)))};
  },
  // Types chosen before a paste, by column position. A paste uses them once.
  takeTypes(){
   const chosen=new Map(types.flatMap((select,index)=>select.value&&!typeRow.hidden?[[index,select.value]]:[]));
   for(const select of types)select.value='';
   return chosen;
  },
  // 'names' when a paste lands in the column-name row, 'data' in the numbered rows, null outside the sheet.
  region(target){
   // A paste into the text box of a cell belongs to that box.
   if(root.hidden||!root.contains(target)||editor)return null;
   return current.row===0?'names':'data';
  },
 });
}
