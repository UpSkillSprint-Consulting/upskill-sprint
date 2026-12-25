// How large every worksheet looks, whatever it holds. A larger one keeps some empty cells after its data.
export const SHEET_COLUMNS=100,SHEET_ROWS=1000;
export const sheetColumns=count=>Math.max(SHEET_COLUMNS,count+5);
export const sheetRows=count=>Math.max(SHEET_ROWS,count+50);
export const TYPED_NUMBER=/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i;

// Copied cells as rows of text. Quotes appear only when a cell holds a tab, a line break or a quote.
export async function copiedRows(text){
 const cells=text.replace(/\r?\n$/,'');
 if(!cells.includes('"'))return cells.split(/\r?\n/).map(row=>row.split('\t'));
 const {tokenizeDelimited}=await import('./ingest/delimited-adapter.mjs');
 return tokenizeDelimited(cells,{delimiter:'\t'}).records.map(row=>row.map(value=>value??''));
}

// While something typed is waiting, a click on any control first saves it and then goes through. `skip` lists controls
// that must act at once. Returns a function that stops this.
export function saveBeforeClicks(document,{waiting,save,within,skip=()=>false,find=node=>node}){
 let replaying=false;
 function intercept(event){
  if(replaying||!waiting())return;
  const control=event.target.closest?.(within);
  if(!control||skip(control))return;
  event.preventDefault();event.stopImmediatePropagation();
  void Promise.resolve(save()).then(async done=>{
   if(!done)return;
   const target=await find(control);
   if(!target?.isConnected)return;
   replaying=true;
   try{target.click();}finally{replaying=false;}
  });
 }
 document.addEventListener('click',intercept,true);
 return ()=>document.removeEventListener('click',intercept,true);
}

// The + after the last column or under the last row.
export function moreButton(document,axis,add){
 const cell=document.createElement('th'),button=document.createElement('button');
 cell.className='pp-sheet-more';button.type='button';button.textContent='+';button.title='Add a '+axis;button.setAttribute('aria-label','Add a '+axis);
 button.addEventListener('click',event=>{event.stopPropagation();add();});
 cell.append(button);return {cell,button};
}
