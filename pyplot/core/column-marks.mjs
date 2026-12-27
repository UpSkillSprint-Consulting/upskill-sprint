import {DataError} from './data-error.mjs';

// Cells a Clean changed, kept with their column as {kind:[row key…]}. A key stays with its row when others are sorted,
// filtered or deleted. Every version of a worksheet is charged for its metadata, so marks are short and limited in number.
export const MAX_COLUMN_MARKS=2000;
export const MARK_KINDS=Object.freeze({
 filled:'Filled in by Clean',limit:'Pulled to a limit by Winsorize',removed:'Removed by Truncate',emptied:'Emptied by Clean',
});
// All row ids of a worksheet begin with the same long identity and a colon. What follows is enough to tell rows apart.
const rowKey=id=>id.slice(id.indexOf(':')+1);
const wrong=()=>{throw new DataError('INVALID_MARKS','The cell colours of a column are not valid.');};

export function normalizeMarks(marks){
 if(marks===undefined||marks===null)return undefined;
 if(typeof marks!=='object'||Array.isArray(marks)||Object.keys(marks).some(kind=>!Object.hasOwn(MARK_KINDS,kind)))wrong();
 const seen=new Set(),result={};
 for(const kind of Object.keys(MARK_KINDS)){
  const rows=marks[kind];
  if(rows===undefined)continue;
  if(!Array.isArray(rows)||rows.length>MAX_COLUMN_MARKS)wrong();
  for(const row of rows){
   if(typeof row!=='string'||!row||row.length>4096||seen.has(row))wrong();
   seen.add(row);
  }
  if(rows.length)result[kind]=Object.freeze([...rows]);
 }
 if(seen.size>MAX_COLUMN_MARKS)wrong();
 return seen.size?Object.freeze(result):undefined;
}

const maps=new WeakMap();
/** The mark of a row in a column, or undefined. */
export function markOf(marks,rowId){
 if(!marks)return undefined;
 if(!maps.has(marks))maps.set(marks,new Map(Object.entries(marks).flatMap(([kind,rows])=>rows.map(row=>[row,kind]))));
 return maps.get(marks).get(rowKey(rowId));
}

/**
 * The marks after a Clean. A changed row loses its older mark, which no longer describes it. Past the limit the new
 * changes stay unmarked.
 */
export function mergeMarks(older,changes,colour){
 const rows=new Set(changes.map(change=>rowKey(change.id))),kept={},next={};
 for(const [kind,ids] of Object.entries(older??{}))kept[kind]=ids.filter(id=>!rows.has(id));
 for(const kind of Object.keys(MARK_KINDS))next[kind]=[...kept[kind]??[]];
 for(const {id,kind} of changes)next[kind].push(rowKey(id));
 const total=Object.values(next).reduce((sum,ids)=>sum+ids.length,0),coloured=colour&&total<=MAX_COLUMN_MARKS;
 return {marks:normalizeMarks(coloured?next:kept)??null,coloured};
}
