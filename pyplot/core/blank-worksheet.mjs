// An empty worksheet to paste into. It holds no data: a paste is imported and the real worksheet replaces it.
const COLUMNS=34,ROWS=40;
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

export function createBlankWorksheet(document,{onType=()=>{}}={}){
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
 let current;
 function select(row,column){
  if(current){
   current.tabIndex=-1;current.removeAttribute('aria-selected');
   columnHeads[current.dataset.column].classList.remove('pp-current');rowHeads[current.dataset.row].classList.remove('pp-current');
  }
  current=cells[row][column];
  current.tabIndex=0;current.setAttribute('aria-selected','true');
  columnHeads[column].classList.add('pp-current');rowHeads[row].classList.add('pp-current');
 }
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
   const next=step?cells[row+step[0]]?.[column+step[1]]:cells[row][event.key==='Home'?0:COLUMNS-1];
   next?.focus();
  }else if(event.key.length===1&&event.key!==' ')onType();
 });
 return Object.freeze({
  root,
  // 'names' when a paste lands in the column-name row, 'data' in the numbered rows, null outside the sheet.
  region(target){
   if(root.hidden||!root.contains(target))return null;
   return current.dataset.row==='0'?'names':'data';
  },
 });
}
