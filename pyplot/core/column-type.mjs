// The data type list shown for a column in the worksheet, the empty sheet and the Import data window.
export const COLUMN_TYPES=Object.freeze([['text','Text'],['number','Numeric'],['date','Date'],['time','Time'],['datetime','Date and time'],['boolean','True or false'],['mixed','Mixed']]);
const OTHER={integer:'Numeric',duration:'Duration',unknown:'Not set'};
const NAMES=Object.fromEntries(COLUMN_TYPES);
export const columnTypeName=type=>NAMES[type]??OTHER[type]??'Text';

// Whole numbers are shown as Numeric. Any other type without its own choice stays in the list while it is in use.
export function createTypeSelect(document,{value,label,empty}){
 const select=document.createElement('select');
 const current=value==='integer'?'number':value;
 for(const [id,text] of [...(empty?[['',empty]]:[]),...COLUMN_TYPES,...(current&&!(current in NAMES)?[[current,columnTypeName(current)]]:[])]){
  const option=document.createElement('option');
  option.value=id;option.textContent=text;select.append(option);
 }
 select.value=current??'';
 select.className='pp-column-type';select.setAttribute('aria-label',label);
 return select;
}

// Arrow keys move around the sheet, as they do from a cell. In some browsers they would otherwise change the type of a
// closed list with every press. Enter and Space open it.
export function typeSelectKeys(event,move){
 event.stopPropagation();
 const {key,target:select}=event;
 if(event.altKey||event.ctrlKey||event.metaKey)return;
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(key)){event.preventDefault();move(key);}
 else if(key==='Enter'&&select.showPicker){event.preventDefault();try{select.showPicker();}catch{}}
}

// Text on the left, numbers and dates on the right, true and false in the middle, as in Excel. In a numeric column,
// something that is not a number stays on the left, which makes it easy to spot.
export function cellAlignment(value,type){
 if(type==='text')return 'start';
 if(type==='boolean'||typeof value==='boolean')return 'center';
 const right=['number','integer','date','time','datetime','duration'].includes(type);
 if(value===null||value===undefined||value==='')return right?'end':'start';
 if(typeof value==='number'||typeof value==='object')return 'end';
 return right&&(['number','integer'].includes(type)?/^[-+(]?[$€£]?\s?[-+]?[\d.,][\d.,\s]*(?:e[-+]?\d+)?%?\)?$/i:/^\d/).test(value.trim())?'end':'start';
}
