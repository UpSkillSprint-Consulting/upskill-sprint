import {DataError} from './dataset.mjs';

export const SOURCE_CONTRACT_VERSION=1;
export const SOURCE_KINDS=Object.freeze(['excel','csv','tsv','json','clipboard','manual','sample']);
export const MAX_SELECTED_LOCATIONS=32;
const fail=message=>{throw new DataError('INVALID_SOURCE_LOCATION',message);};
function record(value,label){
 if(!value||typeof value!=='object'||Array.isArray(value))fail(label+' must be an object');
 return value;
}
function str(value,label,max=256){
 if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/.test(value))fail('Invalid '+label);
 return value.trim();
}
function integer(value,label,min=0,max=Number.MAX_SAFE_INTEGER){
 if(!Number.isSafeInteger(value)||value<min||value>max)fail('Invalid '+label);
 return value;
}
function exact(value,keys,label){
 for(const key of Object.keys(value))if(!keys.includes(key))fail('Unsupported '+label+' field: '+key);
}
function id(v,label){const s=str(v,label,128);if(!/^[A-Za-z0-9_-]+$/.test(s))fail('Invalid '+label);return s;}
const freeze=Object.freeze;
// Unpaired UTF-16 surrogates cannot be stored in OOXML and would make two
// different selectors render identically. Reject rather than repair them.
const wellFormed=s=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
// Excel defined and table names: 1-255 characters, start with a letter,
// underscore or backslash, then letters, digits, periods or underscores; no
// spaces and never a cell reference (A1 or R1C1). Exact text, no trimming.
export function columnNumber(letters){let n=0;for(const c of letters.toUpperCase())n=n*26+c.charCodeAt(0)-64;return n;}
export function columnLetters(n){let s='';while(n>0){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=(n-1-r)/26;}return s;}
function excelName(value,label){
 if(typeof value!=='string'||value.length<1||value.length>255||!wellFormed(value)||!/^[\p{L}_\\][\p{L}\p{N}_.\\]*$/u.test(value))fail('Invalid Excel '+label);
 const a1=/^([A-Za-z]{1,3})([0-9]+)$/.exec(value);
 if(a1&&columnNumber(a1[1])<=16384&&Number(a1[2])>=1&&Number(a1[2])<=1048576)fail('Excel '+label+' cannot be a cell reference');
 if(/^[RrCc]$/.test(value)||/^[Rr][0-9]*[Cc][0-9]*$/.test(value)||/^[RrCc][0-9]+$/.test(value))fail('Excel '+label+' cannot be an R1C1 reference');
 return value;
}
// Local immutable-source identity. A file fingerprint is NOT an authorization
// credential. The adapter must verify actual content before reusing a preview.
export function normalizeSource(value){
 const v=record(value,'Source');
 exact(v,['version','kind','id','format','fingerprint'],'source');
 if(v.version!==1||!SOURCE_KINDS.includes(v.kind))fail('Unsupported source contract version or kind');
 const out={version:1,kind:v.kind,id:id(v.id,'source id')};
 if(['excel','csv','tsv','json'].includes(v.kind)){
  const formats={excel:['xlsx','xlsm'],csv:['csv'],tsv:['tsv'],json:['json']};
  if(!formats[v.kind].includes(v.format))fail('Invalid source format');
  const f=record(v.fingerprint,'File fingerprint');
  exact(f,['size','lastModified','sha256'],'fingerprint');
  if(typeof f.sha256!=='string'||!/^[a-f0-9]{64}$/.test(f.sha256))fail('SHA-256 content fingerprint is required');
  out.format=v.format;
  out.fingerprint=freeze({size:integer(f.size,'file size'),lastModified:integer(f.lastModified,'last modified'),sha256:f.sha256});
 }else{
  if(v.format!==undefined||v.fingerprint!==undefined)fail('File metadata is only valid for file sources');
 }
 return freeze(out);
}
function sheet(v){const s=record(v,'Worksheet');exact(s,['id','name'],'worksheet');const name=s.name;if(typeof name!=='string'||!name.trim()||name.length>31||!wellFormed(name)||Array.from(name).some(c=>'\\/:*?[]'.includes(c)||c.charCodeAt(0)<32||c.charCodeAt(0)===127)||name.startsWith("'")||name.endsWith("'")||name.toLowerCase()==='history')fail('Invalid Excel worksheet name');return freeze({id:id(s.id,'worksheet id'),name});}
function address(v){
 const a=record(v,'Cell address');exact(a,['firstRow','lastRow','firstColumn','lastColumn'],'cell address');
 const out={firstRow:integer(a.firstRow,'first row',1,1048576),lastRow:integer(a.lastRow,'last row',1,1048576),firstColumn:integer(a.firstColumn,'first column',1,16384),lastColumn:integer(a.lastColumn,'last column',1,16384)};
 if(out.firstRow>out.lastRow||out.firstColumn>out.lastColumn)fail('Reversed cell range');
 return freeze(out);
}
export function normalizeLocation(value,source){
 const s=normalizeSource(source),v=record(value,'Location');
 if(v.version!==1||v.sourceId!==s.id)fail('Location does not match source identity/version');
 const common=['version','id','sourceId','kind','label'];
 const out={version:1,id:id(v.id,'location id'),sourceId:s.id,kind:v.kind,label:str(v.label,'location label',512)};
 if(s.kind!=='excel'){
  const expected=['csv','tsv','json'].includes(s.kind)?'file':s.kind;
  if(v.kind!==expected)fail('Location does not match source kind');
  exact(v,common,'location');return freeze(out);
 }
 switch(v.kind){
  case 'worksheet':
   exact(v,[...common,'sheet'],'location');out.sheet=sheet(v.sheet);break;
  case 'table':
   exact(v,[...common,'sheet','table'],'location');out.sheet=sheet(v.sheet);
   {const t=record(v.table,'Table');exact(t,['id','name'],'table');out.table=freeze({id:id(t.id,'table id'),name:excelName(t.name,'table name')});}break;
  case 'named-range':
   exact(v,[...common,'sheet','name','scope','scopeSheet','address'],'location');
   out.sheet=sheet(v.sheet);out.name=excelName(v.name,'defined name');
   if(!['workbook','worksheet'].includes(v.scope))fail('Invalid defined-name scope');
   out.scope=v.scope;
   if(v.scope==='worksheet')out.scopeSheet=sheet(v.scopeSheet);
   else if(v.scopeSheet!==undefined)fail('Workbook name cannot have worksheet scope');
   out.address=address(v.address);break;
  case 'cell-range':
   exact(v,[...common,'sheet','address'],'location');out.sheet=sheet(v.sheet);out.address=address(v.address);break;
  case 'spill-range':
   exact(v,[...common,'sheet','address','anchor'],'location');out.sheet=sheet(v.sheet);out.address=address(v.address);
   {const a=record(v.anchor,'Spill anchor');exact(a,['row','column'],'anchor');out.anchor=freeze({row:integer(a.row,'anchor row',1,1048576),column:integer(a.column,'anchor column',1,16384)});}
   if(out.anchor.row!==out.address.firstRow||out.anchor.column!==out.address.firstColumn)fail('Spill anchor must match first cell');break;
  default:fail('Unsupported workbook location');
 }
 return freeze(out);
}
// Identity is source + semantic selector, independent of display labels or
// caller-supplied location IDs. Overlapping ranges may be deliberately selected.
export function locationIdentity(location){
 const {sourceId,kind,sheet,table,name,scope,scopeSheet,address,anchor}=location;
 return JSON.stringify([sourceId,kind,sheet?.id,table?.id,name?.toUpperCase(),scope,scopeSheet?.id,address,anchor]);
}
export function normalizeSelection(source,locations){
 const s=normalizeSource(source);
 if(!Array.isArray(locations)||locations.length<1||locations.length>MAX_SELECTED_LOCATIONS)fail('Invalid number of selected locations');
 const ids=new Set(),selectors=new Set(),sheetNames=new Map(),sheetIds=new Map(),tableNames=new Map(),tableIds=new Map();
 const checkSheet=sheet=>{if(!sheet)return;const key=sheet.name.toUpperCase();if(sheetIds.has(sheet.id)&&sheetIds.get(sheet.id)!==sheet.name||sheetNames.has(key)&&sheetNames.get(key)!==sheet.id)fail('Conflicting worksheet identity');sheetIds.set(sheet.id,sheet.name);sheetNames.set(key,sheet.id);};
 // Table names are workbook-unique (case-insensitive) and a table lives on one sheet.
 const checkTable=(table,sheet)=>{if(!table)return;const key=table.name.toUpperCase(),prior=tableIds.get(table.id);if(prior&&(prior.name!==table.name||prior.sheetId!==sheet.id)||tableNames.has(key)&&tableNames.get(key)!==table.id)fail('Conflicting table identity');tableIds.set(table.id,{name:table.name,sheetId:sheet.id});tableNames.set(key,table.id);};
 const normalized=Array.from(locations,v=>{
  const n=normalizeLocation(v,s),key=locationIdentity(n);checkSheet(n.sheet);checkSheet(n.scopeSheet);checkTable(n.table,n.sheet);
  if(ids.has(n.id)||selectors.has(key))fail('Duplicate selected location');
  ids.add(n.id);selectors.add(key);return n;
 });
 return freeze({version:1,source:s,locations:freeze(normalized)});
}
