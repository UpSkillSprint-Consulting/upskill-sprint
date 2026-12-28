// Typing over a value in the worksheet. One text box moves to the cell being changed. It sits above the grid, so
// drawing the grid again, as saving does, does not disturb what is being typed.
import {createObservationValidator} from './validation-values.mjs';
import {parseExplorerEdit} from './explorer-values.mjs';
import {TYPED_NUMBER} from './sheet-size.mjs';
import {columnTypeName} from './column-type.mjs';

const EXPECTED={number:'a number',integer:'a number',boolean:'true or false',date:'a date such as 2026-12-27',time:'a time such as 14:30:00',
 datetime:'a date and time such as 2026-12-27T14:30:00Z',duration:'a whole number of milliseconds'};
const STEPS={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};

// The value that typed text stands for in a column. Text the column cannot hold is an error, and nothing changes.
export function readTyped(text,column,policy){
 const typed=text.trim(),{type}=column,stored=column.storedType??type;
 if(!typed)return null;
 // A leading apostrophe keeps what follows as text, as in Excel. On its own it is empty text.
 if(type!=='text'&&typed==='\'')return '';
 const choices=[];
 if(type!=='text'&&typed[0]==='\'')choices.push(typed.slice(1));
 else if(stored!=='text'&&type!=='text'){
  if(type==='boolean'||type==='mixed'||type==='unknown'){if(/^(?:true|false)$/i.test(typed))choices.push(typed.toLowerCase()==='true');}
  if(['date','time','datetime','duration'].includes(type)){try{choices.push(parseExplorerEdit('number',typed,stored));}catch{/* It may still be readable as text. */}}
  else if(type!=='boolean'&&TYPED_NUMBER.test(typed)){
   // Reports a number that cannot be stored exactly enough. A whole-number column also takes decimals.
   choices.push(parseExplorerEdit('number',typed,'number'));
  }
 }
 choices.push(type==='text'?text:typed);
 const check=createObservationValidator({...column,...(type==='integer'?{type:'number'}:{})},column.validationPolicy??policy,stored);
 const found=choices.find(value=>check(value).state!=='invalid');
 if(found===undefined){
  const name=column.name.slice(0,60);
  throw new Error(column.levels?name+' has a fixed list of values, and this is not one of them.':
   name+' is '+columnTypeName(type)+'. Type '+(EXPECTED[type]??'another value')+', or clear the cell to make it missing. Esc keeps the old value.');
 }
 return found;
}

// `find(place)` is the cell on screen, or null. `save(place,value)` stores a change. `move(place,row,column)` goes to
// another cell. A place is {rowId,rowIndex,column}, which stays right when the grid is drawn again.
export function createCellEditor(document,{scroll,find,policy,save,move}){
 const layer=document.createElement('div'),box=document.createElement('input'),note=document.createElement('p');
 layer.className='pp-sheet-layer pp-cell-layer';box.className='pp-sheet-box pp-cell-box';note.className='pp-cell-note';note.id='pe-cell-note';
 box.type='text';box.maxLength=32767;box.autocomplete='off';box.spellcheck=false;box.hidden=note.hidden=true;note.setAttribute('role','alert');
 layer.append(box,note);scroll.append(layer);
 let open=null,tabFrom=null;
 function refresh(){
  if(!open)return;
  const cell=find(open.place);
  layer.style.visibility=cell?'':'hidden';
  if(!cell)return;
  const base=scroll.getBoundingClientRect(),at=cell.getBoundingClientRect();
  const left=at.left-base.left-scroll.clientLeft+scroll.scrollLeft,top=at.top-base.top-scroll.clientTop+scroll.scrollTop;
  Object.assign(box.style,{left:left+'px',top:top+'px',width:at.width+'px',height:at.height+'px'});
  // The note opens to the left near the right edge, and upwards near the bottom, so that it can be read in full.
  const wide=Math.min(280,Math.max(160,scroll.clientWidth-16)),right=scroll.scrollLeft+scroll.clientWidth-wide-8;
  Object.assign(note.style,{left:Math.max(scroll.scrollLeft+8,Math.min(left,right))+'px',width:wide+'px',top:top+at.height+2+'px'});
  if(!note.hidden&&top+at.height+2+note.offsetHeight>scroll.scrollTop+scroll.clientHeight)note.style.top=Math.max(scroll.scrollTop,top-note.offsetHeight-2)+'px';
 }
 function explain(text){
  note.hidden=!text;note.textContent=text;
  if(text){box.setAttribute('aria-invalid','true');box.setAttribute('aria-describedby',note.id);}
  else{box.removeAttribute('aria-invalid');box.removeAttribute('aria-describedby');}
  refresh();
 }
 function close(){open=null;box.hidden=note.hidden=true;}
 function start(place,text,typed){
  open={place,before:text,typed};
  box.setAttribute('aria-label','Row '+(place.rowIndex+1)+', '+place.column.name.slice(0,200));
  box.hidden=false;box.value=typed?'':text;box.dataset.align=find(place)?.dataset.align??'';explain('');
  box.focus({preventScroll:true});
  if(!typed)box.setSelectionRange(box.value.length,box.value.length);
 }
 // Keeps what was typed. When the column cannot hold it, the box stays open and says why.
 function commit(){
  if(!open)return true;
  const {place,before}=open,text=box.value;
  if(text===before){close();return true;}
  let value;
  try{value=readTyped(text,place.column,policy());}
  catch(error){explain(error.message);box.focus({preventScroll:true});return false;}
  close();save(place,value);return true;
 }
 function go(event,row,column){
  event.preventDefault();
  const {place}=open;
  if(!commit())return;
  const from=tabFrom;tabFrom=null;
  if(event.key==='Tab')tabFrom=from??place.column.id;
  // Enter after a run of Tabs goes back to the column where the run began, as in Excel.
  move(place,row,column,event.key==='Enter'?from:null);
 }
 box.addEventListener('keydown',event=>{
  event.stopPropagation();
  if(event.isComposing||!open)return;
  const {key}=event,step=STEPS[key];
  if(key==='Escape'){event.preventDefault();const {place}=open;close();move(place,0,0);}
  else if(key==='Enter')go(event,event.shiftKey?-1:1,0);
  else if(key==='Tab')go(event,0,event.shiftKey?-1:1);
  else if(key==='F2'){event.preventDefault();open.typed=!open.typed;}
  // While typing a new value the arrows go to the next cell. After F2 or a double-click they move inside the text.
  else if(step&&open.typed&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.shiftKey)go(event,...step);
 });
 box.addEventListener('input',()=>{if(!note.hidden)explain('');});
 // Leaving the browser window also takes the focus away. The box is then still the active element, and stays open.
 box.addEventListener('blur',()=>{if(open&&document.activeElement!==box&&note.hidden)commit();});
 return Object.freeze({start,commit,close,refresh,
  get open(){return open?.place??null;},
  /** The column a run of Tabs began in, or null. */
  get tabbing(){return tabFrom;},set tabbing(value){tabFrom=value;}});
}
