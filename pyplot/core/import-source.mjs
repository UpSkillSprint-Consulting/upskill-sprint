// What the import screens need to know about a file before it is imported: its type, the tables inside it, a bounded
// preview, suggested column types and plain-language notes. Files are read in the workspace worker, in the browser.
import {DataError,DEFAULT_LIMITS} from './dataset.mjs';
import {normalizeSource} from './source-location.mjs';
import {createInference} from './validation-values.mjs';

const FILE_FORMATS=Object.freeze({excel:{accept:'.xlsx,.xlsm',formats:{xlsx:'xlsx',xlsm:'xlsm'}},csv:{accept:'.csv,text/csv',formats:{csv:'csv'}},tsv:{accept:'.tsv,.tab,text/tab-separated-values',formats:{tsv:'tsv',tab:'tsv'}},json:{accept:'.json,application/json',formats:{json:'json'}}});
export function fileSourceType(filename){
 const dot=filename.lastIndexOf('.');
 const extension=dot<0?'':filename.slice(dot+1).toLowerCase();
 for(const [kind,{formats}] of Object.entries(FILE_FORMATS)){
  if(Object.hasOwn(formats,extension))return {kind,format:formats[extension]};
 }
 return null;
}
export function describeImportFile({file,kind,format,options={},result}){
 const descriptor=normalizeSource({version:1,kind,id:randomId('src'),format,
  fingerprint:{size:result.fingerprint.size,lastModified:file.lastModified??0,sha256:result.fingerprint.sha256}});
 return {blob:file,kind,format,descriptor,discovery:result.discovery,filename:file.name,options};
}
export function importLocations(source){
 if(source.kind==='excel')return source.discovery.locations.map(location=>({...location,version:1,sourceId:source.descriptor.id}));
 const kind=['csv','tsv','json'].includes(source.kind)?'file':source.kind;
 return [{version:1,id:kind,sourceId:source.descriptor.id,kind,label:source.filename??(kind==='clipboard'?'Pasted data':'Manual entry')}];
}
// Selection dimensions can include one header row across the maximum width.
const exceedsSelection=(rows,columns)=>rows>DEFAULT_LIMITS.rows+1||columns>DEFAULT_LIMITS.columns||
 rows*columns>DEFAULT_LIMITS.cells+DEFAULT_LIMITS.columns;
export function exceedsLimits(d){return !!d&&Number.isSafeInteger(d.rows)&&Number.isSafeInteger(d.columns)&&exceedsSelection(d.rows,d.columns);}
const randomId=prefix=>prefix+'-'+globalThis.crypto.randomUUID().replace(/-/g,'');
// Display form of a raw preview cell. Values are shown, never interpreted.
// V-14 / XS-06: bidirectional override and isolate controls in source text
// (sheet, table and name labels, cell values) are shown as U+FFFD in the
// wizard so they cannot reorder surrounding text. Display only: imported
// values are stored exactly as read.
const BIDI_CONTROLS=/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
// XS-07: encoding text to UTF-8 would silently replace lone surrogates with
// U+FFFD, so ill-formed pasted or typed text is refused instead.
export const isWellFormed=t=>typeof t.isWellFormed==='function'?t.isWellFormed():!/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(t);
export const safeText=v=>typeof v==='string'?v.replace(BIDI_CONTROLS,'\ufffd'):v;
export function displayCell(v){
 if(v===null)return null;
 if(typeof v==='object'){if(v.error)return safeText(String(v.error));if(v.uncached)return null;if('serial' in v)return v.serial;}
 return safeText(typeof v==='string'&&v.length>4096?v.slice(0,4096):v);
}
// Excel locations other than tables are discovered without a header decision
// (headers null, all rows). A first row of text cells is suggested as the
// header row; the user can change it in Configure. Returns the bounded wizard
// preview and whether the first row was taken as headers.
export function previewFromDiscovery(p,details,{inferHeaders=true}={}){
 if(!p)throw new DataError('INVALID_WIZARD_INPUT','No preview is available for this location');
 let rows=p.rows.slice(0,51),rowCount=Number.isSafeInteger(details?.rows)?details.rows:Number.isSafeInteger(p.rowCount)?p.rowCount:rows.length;
 const columnCount=Math.max(1,p.columnCount??p.headers?.length??rows[0]?.length??1);
 let names=p.headers??null,headerRow=false;
 if(inferHeaders&&names===null&&rows.length>1&&rows[0].some(v=>typeof v==='string'&&v.trim())&&rows[0].every(v=>v===null||typeof v==='string')){names=rows[0];rows=rows.slice(1);rowCount=Math.max(0,rowCount-1);headerRow=true;}
 else if(names!==null)headerRow=true;
 rows=rows.slice(0,50);
 const headers=Array.from({length:columnCount},(_,j)=>{const h=names?.[j];return typeof h==='string'&&h.trim()?h.slice(0,4096):'Column '+(j+1);});
 return {preview:{rowCount:Math.max(rowCount,rows.length),columnCount,headers,rows:rows.map(r=>Array.from({length:columnCount},(_,j)=>displayCell(r[j]??null)))},headerRow};
}
// Converts a worker validation report into the versioned diagnostics contract.
export function reportToDiagnostics(report,{locationId,rowCount,names=[]}){
 const entries=[];let errors=0,warnings=0,information=0;
 const add=(severity,code,message,occurrences,extra={})=>{if(!occurrences)return;if(entries.length<200)entries.push({id:'d'+entries.length,severity,code,message,occurrences,...extra});else if(severity==='error')errors+=occurrences;else if(severity==='warning')warnings+=occurrences;else information+=occurrences;};
 for(const raw of report.columns){
  const c={...raw,name:names[raw.index]??raw.name??'Column '+(raw.index+1)};
  const example=report.examples.find(e=>e.column===c.index);
  add('error','INVALID_VALUE','Values in "'+String(c.name).slice(0,200)+'" do not match the declared type',c.invalid,{columnIndex:c.index,...(example&&example.row-1<rowCount?{rowIndex:example.row-1}:{}),suggestion:example?'First problem: row '+example.row+' ('+String(example.reason).slice(0,200)+'). Change the type, add a missing-value token or correct the source.':'Change the type or correct the source.'});
  add('warning','SOURCE_ERROR_VALUES','Spreadsheet error values in "'+String(c.name).slice(0,200)+'" will be imported as missing',c.error,{columnIndex:c.index});
  add('warning','UNCACHED_FORMULAS','Formulas without saved results in "'+String(c.name).slice(0,200)+'" will be imported as missing (formulas are never calculated)',c.uncached,{columnIndex:c.index});
  add('info','BLANK_AS_MISSING','Blank cells in "'+String(c.name).slice(0,200)+'" will be imported as missing',c.blank,{columnIndex:c.index});
  add('info','CONVERTED_TO_TEXT','Numbers or booleans in text column "'+String(c.name).slice(0,200)+'" will be stored as text',c.convertedText,{columnIndex:c.index});
  add('info','CENSOR_BOUNDS_PRESERVED','Detection bounds in "'+String(c.name).slice(0,200)+'" will be kept as source text. Inspect them after registration in Data Explorer.',c.censored,{columnIndex:c.index});
  // DATA-03: date/time-formatted cells in a mixed column keep their Excel
  // serial number; say so instead of converting silently.
  add('warning','DATE_AS_NUMBER','Date or time cells in "'+String(c.name).slice(0,200)+'" will be stored as their Excel serial numbers. Choose a date, time or datetime type to store them as dates',c.dateAsNumber,{columnIndex:c.index});
 }
 return {version:1,scope:'full',locationId,complete:true,entries,omitted:{errors,warnings,information}};
}
// Suggestion only (from bounded preview rows); the user confirms the types and
// full validation checks every row. Leading-zero numbers stay text (identifiers).
export function suggestColumnTypes(rawRows,columnCount){
 return Array.from({length:columnCount},(_,j)=>{
  const inference=createInference({type:'unknown'});
  for(const row of rawRows){
   const value=row[j]??null;
   if(value&&typeof value==='object')inference.observe(null,'serial' in value?value.kind:undefined);
   else inference.observe(value);
  }
  const result=inference.finish(rawRows.length);
  if(result.censored)return 'mixed'; // Keep the operator and bound in the registered value.
  if(result.suggestions.includes('identifier')&&result.candidates.every(c=>['text','integer','number'].includes(c.type)))return 'text';
  if(result.type==='unknown')return rawRows.length&&!rawRows.some(r=>r.length>j)?'mixed':'text';
  return result.type;
 });
}
// Plain-language notes from discovery diagnostics (DATA-06): never silent.
export function discoveryNotes(d){
 const g=d?.diagnostics??{},out=[];const n=(k,text)=>{const v=g[k];if(Number.isSafeInteger(v)&&v>0)out.push(text.replace('#',v.toLocaleString('en')));};
 n('blankLines','# blank lines were found; in single-column data they are kept as missing values, otherwise they are skipped');
 // V-04: keys as produced by the delimited adapter.
 {const r=g.raggedRows,k=r&&typeof r==='object'?(r.short|0)+(r.long|0):0;if(k>0)out.push(k.toLocaleString('en')+' rows have a different number of fields from the header');}
 const dup=g.duplicateHeaderIndices,empty=g.emptyHeaderIndices;
 if(Array.isArray(dup)&&dup.length)out.push('Duplicate column headers: '+dup.slice(0,10).map(i=>'column '+(i+1)).join(', '));
 if(Array.isArray(empty)&&empty.length)out.push('Unnamed columns will be called "Column N": '+empty.slice(0,10).map(i=>'column '+(i+1)).join(', '));
 if(g.delimiterDetection?.ambiguous)out.push('The separator was ambiguous; check that columns split correctly or choose the separator explicitly');
 n('isoDateCells','# cells store ISO date text; declare a date type to convert them');
 n('uncachedFormulaCells','# formulas have no saved result and will be missing (formulas are never calculated)');
 n('tableHeaderMismatches','# table column names differ from their header cells; the table names are used');
 n('externalRelationships','# external links were found and ignored (nothing is fetched)');
 if(g.macroProject)out.push('The workbook contains macros; they are ignored and never run');
 for(const t of Array.isArray(d?.notes)?d.notes.slice(0,10):[])if(typeof t==='string')out.push(t.slice(0,300));
 return out;
}
