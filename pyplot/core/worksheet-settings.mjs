// How the worksheet reacts to clicks. Kept in this browser, and on until someone turns them off.
export const WORKSHEET_SETTINGS=Object.freeze([
 ['focus','Highlight the row and column of the selected cell'],
 ['column','Click a column heading to select the whole column'],
 ['row','Click a row number to select the whole row'],
 ['rename','Double-click a column heading to rename it'],
 ['types','Show each column’s data type under C1, C2 and so on'],
]);
const KEY='pyplot-worksheet-settings',shared=new WeakMap();

// One set per page: the settings menu, the worksheet and the empty sheet all use it.
export function worksheetSettings(document){
 if(shared.has(document))return shared.get(document);
 const storage=()=>document.defaultView.localStorage,off=new Set(),listeners=new Set();
 // Storage can be blocked. The settings then last until the page closes.
 try{
  const saved=JSON.parse(storage().getItem(KEY)??'{}');
  for(const [id] of WORKSHEET_SETTINGS)if(saved?.[id]===false)off.add(id);
 }catch{}
 const settings=Object.freeze({
  on:id=>!off.has(id),
  set(id,on){
   if(on)off.delete(id);else off.add(id);
   try{storage().setItem(KEY,JSON.stringify(Object.fromEntries([...off].map(item=>[item,false]))));}catch{}
   for(const listener of listeners)listener();
  },
  onChange(listener){listeners.add(listener);},
 });
 shared.set(document,settings);
 return settings;
}
