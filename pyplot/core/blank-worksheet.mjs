// The empty worksheet people see before there is any data. Copied cells pasted into it are imported at once. Typed
// cells stay here as a draft until they are used, and then become a real worksheet.
import {cellAlignment,createTypeSelect,typeSelectKeys} from './column-type.mjs';
import {worksheetSettings} from './worksheet-settings.mjs';

const COLUMNS=34,ROWS=40,MORE_ROWS=20,MAX_ROWS=1000;
const NUMBER=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

export function createBlankWorksheet(document,{onUse=()=>{},onNote=()=>{}}={}){
 const node=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 const root=node('div'),hint=node('p'),scroll=node('div'),table=node('table'),head=node('thead'),body=node('tbody');
 root.className='pp-blank-sheet';root.hidden=true;
 hint.id='pp-blank-sheet-hint';
 const intro='Type here, or copy cells in Excel and press Ctrl+V (⌘V on a Mac). The Names row holds the column names.';
 hint.textContent=intro;
 const bar=node('div'),use=node('button','Use this data'),clearAll=node('button','Clear');
 bar.className='pp-blank-sheet-bar';use.type=clearAll.type='button';use.hidden=clearAll.hidden=true;
 use.addEventListener('click',()=>onUse());
 clearAll.addEventListener('click',()=>{clear();cells[0][0].focus();});
 bar.append(hint,use,clearAll);
 scroll.className='pp-table-scroll';
 table.setAttribute('role','grid');table.setAttribute('aria-label','Empty worksheet');table.setAttribute('aria-describedby',hint.id);
 const cells=[],columnHeads=[],rowHeads=[];
 const top=node('tr');top.append(node('td'));
 for(let column=0;column<COLUMNS;column++){
  const th=node('th','C'+(column+1));th.scope='col';columnHeads.push(th);top.append(th);
 }
 head.append(top);
 const typeRow=node('tr'),typeLabel=node('td','Type'),types=[];
 typeRow.className='pp-blank-sheet-types';typeRow.append(typeLabel);head.append(typeRow);
 for(let column=0;column<COLUMNS;column++){
  const cell=node('td'),select=createTypeSelect(document,{value:'',empty:'Auto',label:'Data type of C'+(column+1)});
  select.tabIndex=-1;
  cell.append(select);typeRow.append(cell);types.push(select);
 }
 typeRow.addEventListener('keydown',event=>typeSelectKeys(event,key=>{
  const column=types.indexOf(event.target);
  if(key==='ArrowDown')cells[0][column].focus();
  else if(key!=='ArrowUp')types[column+(key==='ArrowRight'?1:-1)]?.focus();
 }));
 function addRow(row){
  const line=node('tr'),label=node('th',row?String(row):'Names');
  label.scope='row';rowHeads.push(label);line.append(label);
  if(!row)line.className='pp-blank-sheet-names';
  cells.push(Array.from({length:COLUMNS},(_,column)=>{
   const cell=node('td');
   cell.setAttribute('role','gridcell');cell.tabIndex=-1;
   cell.dataset.row=row;cell.dataset.column=column;
   line.append(cell);return cell;
  }));
  (row?body:head).append(line);
 }
 for(let row=0;row<=ROWS;row++)addRow(row);
 function growTo(row){
  if(row<cells.length||cells.length>MAX_ROWS)return;
  const until=Math.min(MAX_ROWS,Math.max(row,cells.length-1+MORE_ROWS));
  while(cells.length<=until)addRow(cells.length);
 }
 table.append(head,body);scroll.append(table);root.append(bar,scroll);
 const settings=worksheetSettings(document);
 let current,mode='cell';
 function select(row,column){
  if(current){
   current.tabIndex=-1;current.removeAttribute('aria-selected');
  }
  current=cells[row][column];
  current.tabIndex=0;current.setAttribute('aria-selected','true');
  mode='cell';showHighlight();
 }
 function showHighlight(){
  const row=Number(current.dataset.row),column=Number(current.dataset.column),focus=mode==='cell'&&settings.on('focus');
  const inRow=mode==='row'||focus,inColumn=mode==='column'||focus;
  cells.forEach((line,y)=>line.forEach((cell,x)=>{
   cell.classList.toggle('pp-sheet-picked',mode==='row'&&y===row||mode==='column'&&x===column);
   cell.classList.toggle('pp-sheet-focus',focus&&(y===row||x===column));
  }));
  columnHeads.forEach((heading,x)=>heading.classList.toggle('pp-sheet-current',inColumn&&x===column));
  rowHeads.forEach((heading,y)=>heading.classList.toggle('pp-sheet-current',inRow&&y===row));
 }
 function pick(kind,row,column){
  if(!settings.on(kind))return;
  if(cells[row][column]!==current)select(row,column);
  current.focus({preventScroll:true});
  mode=kind;showHighlight();
 }
 columnHeads.forEach((heading,column)=>{
  heading.addEventListener('click',()=>pick('column',0,column));
  heading.addEventListener('dblclick',()=>{if(settings.on('rename')){select(0,column);edit();}});
 });
 table.addEventListener('click',event=>{
  const row=rowHeads.indexOf(event.target);
  if(row>=0)pick('row',row,0);
 });
 const showTypes=()=>{typeRow.hidden=!settings.on('types');};
 showTypes();settings.onChange(()=>{showTypes();showHighlight();});
 table.addEventListener('click',event=>{if(event.target===current&&mode!=='cell'){mode='cell';showHighlight();}});
 table.addEventListener('dblclick',event=>{if(event.target===current)edit();});
 // A second tap edits, because a phone shows its keyboard only for a text box.
 let tapped=null;
 table.addEventListener('pointerup',event=>{
  if(event.pointerType!=='touch'||event.target!==current)return;
  if(tapped===current)edit();
  tapped=current;
 });

 // One text box moves to the cell being edited. `typed` is set when a key press started it: the arrows then move on
 // to the next cell, as in Excel. After F2 or a double-click they move inside the text.
 let editor=null,tabFrom=null;
 function edit(first){
  if(editor)return;
  const cell=current,input=node('input'),before=cell.textContent;
  input.type='text';input.maxLength=4096;input.value=first??before;input.className='pp-sheet-rename';
  input.setAttribute('aria-label',(cell.dataset.row==='0'?'Name of column ':'Row '+cell.dataset.row+', column ')+'C'+(Number(cell.dataset.column)+1));
  editor={cell,input,before,typed:first!==undefined};
  cell.replaceChildren(input);input.focus();
  if(first===undefined)input.select();
  input.addEventListener('blur',()=>finish(true));
 }
 function finish(save){
  if(!editor)return;
  const {cell,input,before}=editor;editor=null;
  setCell(cell,save?input.value.trim():before);
  refresh();
 }
 function setCell(cell,value){
  cell.textContent=value;
  if(cell.dataset.row!=='0')cell.dataset.align=value?cellAlignment(value,types[cell.dataset.column].value||(NUMBER.test(value)?'number':/^(?:true|false)$/i.test(value)?'boolean':'mixed')):'';
 }
 function refresh(){
  const any=hasEntries();
  use.hidden=clearAll.hidden=!any;
  hint.textContent=any?'Choose a graph or analysis when you are ready, or':intro;
 }
 const hasEntries=()=>cells.some(line=>line.some(cell=>cell.textContent))||Boolean(editor?.input.value.trim());
 function clear(){
  editor=null;tabFrom=null;
  for(const line of cells)for(const cell of line)if(cell.textContent||cell.firstChild)setCell(cell,'');
  for(const item of types)item.value='';
  refresh();
 }
 function goTo(row,column){growTo(row);cells[row]?.[column]?.focus();}
 typeRow.addEventListener('change',event=>{
  const column=types.indexOf(event.target);
  for(const line of cells.slice(1))if(line[column].textContent)setCell(line[column],line[column].textContent);
 });
 select(0,0);
 body.addEventListener('focusin',choose);head.addEventListener('focusin',choose);
 function choose(event){
  const cell=event.target.closest('[data-row]');
  if(cell&&cell!==current)select(Number(cell.dataset.row),Number(cell.dataset.column));
 }
 table.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  const row=Number(current.dataset.row),column=Number(current.dataset.column),{key}=event;
  if(editor){
   event.stopPropagation();
   const step=editor.typed?STEPS[key]:null;
   if(key==='Escape'){event.preventDefault();finish(false);current.focus();return;}
   if(!step&&key!=='Enter'&&key!=='Tab')return;
   event.preventDefault();finish(true);
   if(key==='Tab'){
    // Enter after a row of Tabs returns to the column where the row began.
    tabFrom??=column;
    goTo(row,Math.max(0,Math.min(COLUMNS-1,column+(event.shiftKey?-1:1))));
   }else if(key==='Enter'){goTo(Math.max(0,row+(event.shiftKey?-1:1)),tabFrom??column);tabFrom=null;}
   else{goTo(Math.max(0,row+step[0]),Math.max(0,Math.min(COLUMNS-1,column+step[1])));tabFrom=null;}
   return;
  }
  if(event.ctrlKey||event.metaKey||event.altKey)return;
  const step=STEPS[key];
  if(step||event.key==='Home'||event.key==='End'){
   event.preventDefault();
   if(event.key==='ArrowUp'&&row===0&&!typeRow.hidden){types[column].focus();return;}
   const next=step?cells[row+step[0]]?.[column+step[1]]:cells[row][event.key==='Home'?0:COLUMNS-1];
   next?.focus();
  }else if(key==='F2'){event.preventDefault();edit();}
  else if(key==='Enter'){event.preventDefault();goTo(Math.max(0,row+(event.shiftKey?-1:1)),tabFrom??column);tabFrom=null;}
  else if(key==='Delete'||key==='Backspace'){
   event.preventDefault();
   const picked=mode==='row'?cells[row]:mode==='column'?cells.map(line=>line[column]):[current];
   for(const cell of picked)if(cell.textContent)setCell(cell,'');
   refresh();
  }else if(key.length===1&&key!==' '){event.preventDefault();edit(key);}
 });
 return Object.freeze({
  root,
  hasEntries,clear,note:onNote,
  // Puts copied cells into the draft, starting at the selected cell.
  fill(rows){
   const top=Number(current.dataset.row),left=Number(current.dataset.column);
   if(top+rows.length-1>MAX_ROWS||left+Math.max(...rows.map(row=>row.length))>COLUMNS){
    onNote('These cells do not fit in this sheet. Choose Use this data first, or import the file.');return;
   }
   growTo(top+rows.length-1);
   rows.forEach((row,y)=>row.forEach((value,x)=>setCell(cells[top+y][left+x],value.trim())));
   refresh();
  },
  // The typed cells as {names,types,rows}, without unused columns and without the empty rows below the last value.
  // Empty rows in between are kept, because their position can matter.
  draft(){
   finish(true);
   const text=cells.map(line=>line.map(cell=>cell.textContent));
   const columns=text[0].flatMap((_,column)=>text.some(row=>row[column])?[column]:[]);
   const last=text.findLastIndex(row=>row.some(Boolean)),used=new Set();
   const names=columns.map(column=>{
    const name=text[0][column]||'C'+(column+1);let next=name,number=2;
    while(used.has(next.toLowerCase()))next=name+' ('+number+++')';
    used.add(next.toLowerCase());return next;
   });
   return {names,types:columns.map(column=>typeRow.hidden?'':types[column].value),rows:text.slice(1,last+1).map(row=>columns.map(column=>row[column]))};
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
   return current.dataset.row==='0'?'names':'data';
  },
 });
}
