// Shared raw-cell contract for every Phase 1.3 parser (Excel, CSV/TSV, JSON,
// clipboard, manual). Parsers emit raw cells; they never coerce to a declared
// column type. Typing happens once, in ingest/typing.mjs, against the import
// configuration. See docs/upskillsprint-plotly/PHASE_1_3_PARSER_CONTRACT.md.
import {DataError} from '../dataset.mjs';
// Allowed raw cells:
//   null                         absent / blank source cell
//   string                       text exactly as stored ('' is an explicit empty string)
//   number                       finite number from a numeric source token (never from CSV text)
//   boolean                      boolean source token
//   {error:'#N/A'}               spreadsheet error value (frozen)
//   {serial:n,kind:'date'|'time'|'datetime'}  Excel number carrying a date/time number format
//   {uncached:true}              formula cell with no persisted cached value
export const EXCEL_ERRORS=Object.freeze(['#NULL!','#DIV/0!','#VALUE!','#REF!','#NAME?','#NUM!','#N/A','#GETTING_DATA','#SPILL!','#CALC!','#FIELD!','#BLOCKED!','#CONNECT!','#BUSY!','#UNKNOWN!','#PYTHON!']);
export const errorCell=code=>{if(!EXCEL_ERRORS.includes(code))throw new DataError('INVALID_SOURCE_DATA','Unsupported error value');return Object.freeze({error:code});};
export const serialCell=(serial,kind)=>{if(typeof serial!=='number'||!Number.isFinite(serial)||!['date','time','datetime'].includes(kind))throw new DataError('INVALID_SOURCE_DATA','Invalid date/time cell');return Object.freeze({serial,kind});};
export const UNCACHED=Object.freeze({uncached:true});
export function rawCellKind(cell){
 if(cell===null)return 'missing';
 switch(typeof cell){
  case 'string':return 'text';
  case 'number':return Number.isFinite(cell)?'number':'invalid';
  case 'boolean':return 'boolean';
  case 'object':
   if(Object.isFrozen(cell)&&Object.keys(cell).length===1&&typeof cell.error==='string'&&EXCEL_ERRORS.includes(cell.error))return 'error';
   if(cell===UNCACHED)return 'uncached';
   if(Object.isFrozen(cell)&&Object.keys(cell).length===2&&typeof cell.serial==='number'&&Number.isFinite(cell.serial)&&['date','time','datetime'].includes(cell.kind))return 'serial';
   return 'invalid';
  default:return 'invalid';
 }
}
