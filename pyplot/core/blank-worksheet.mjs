// An empty worksheet to paste into. It holds no data: a paste is imported and the real worksheet replaces it.
import {createTypeSelect,typeSelectKeys} from './column-type.mjs';
import {worksheetSettings} from './worksheet-settings.mjs';

const COLUMNS=34,ROWS=40;
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

export function createBlankWorksheet(document,{onType=()=>{},onRename=()=>{}}={}){
 const node=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 const root=node('div'),hint=node('p'),scroll=node('div'),table=node('table'),head=node('thead'),body=node('tbody');
 root.className='pp-blank-sheet';root.hidden=true;
 hint.id='pp-blank-sheet-hint';
 hint.textContent='Copy cells in Excel, then press Ctrl+V here (⌘V on a Mac). Paste in the Names row if the first copied row is column names.';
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
 for(let row=0;row<=ROWS;row++){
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
 table.append(head,body);scroll.append(table);root.append(hint,scroll);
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
  heading.addEventListener('dblclick',()=>{if(settings.on('rename'))onRename();});
 });
 rowHeads.forEach((heading,row)=>heading.addEventListener('click',()=>pick('row',row,0)));
 const showTypes=()=>{typeRow.hidden=!settings.on('types');};
 showTypes();settings.onChange(()=>{showTypes();showHighlight();});
 table.addEventListener('click',event=>{if(event.target===current&&mode!=='cell'){mode='cell';showHighlight();}});
 select(0,0);
 body.addEventListener('focusin',choose);head.addEventListener('focusin',choose);
 function choose(event){
  const cell=event.target.closest('[data-row]');
  if(cell&&cell!==current)select(Number(cell.dataset.row),Number(cell.dataset.column));
 }
 table.addEventListener('keydown',event=>{
  if(event.ctrlKey||event.metaKey||event.altKey)return;
  const row=Number(current.dataset.row),column=Number(current.dataset.column),step=STEPS[event.key];
  if(step||event.key==='Home'||event.key==='End'){
   event.preventDefault();
   if(event.key==='ArrowUp'&&row===0&&!typeRow.hidden){types[column].focus();return;}
   const next=step?cells[row+step[0]]?.[column+step[1]]:cells[row][event.key==='Home'?0:COLUMNS-1];
   next?.focus();
  }else if(event.key.length===1&&event.key!==' ')onType();
 });
 return Object.freeze({
  root,
  // Types chosen before a paste, by column position. A paste uses them once.
  takeTypes(){
   const chosen=new Map(types.flatMap((select,index)=>select.value&&!typeRow.hidden?[[index,select.value]]:[]));
   for(const select of types)select.value='';
   return chosen;
  },
  // 'names' when a paste lands in the column-name row, 'data' in the numbered rows, null outside the sheet.
  region(target){
   if(root.hidden||!root.contains(target))return null;
   return current.dataset.row==='0'?'names':'data';
  },
 });
}
