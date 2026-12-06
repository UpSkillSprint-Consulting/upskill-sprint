// Excel (.xlsx/.xlsm) adapter for the Phase 1.3 parser contract. Reads only
// the OPC parts needed for cell data (content types, relationships, workbook,
// styles, shared strings, worksheets, tables). Never reads or executes macro
// projects, embeddings, external links or connections; never evaluates
// formulas (cached values only). Streams worksheets; never builds a dense grid.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';
import {inspectBoundedZip,readZipEntryCandidate} from '../zip-container.mjs';
import {INGESTION_CEILINGS} from '../ingestion-policy.mjs';
import {normalizeLocation} from '../source-location.mjs';
import {createXmlReader,createXmlTreeBuilder} from './xml-reader.mjs';
import {errorCell,serialCell,UNCACHED} from './cells.mjs';

const MAIN='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const STRICT_MAIN='http://purl.oclc.org/ooxml/spreadsheetml/main';
const R_NS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const RID='{'+R_NS+'}id';
const PKG_REL='http://schemas.openxmlformats.org/package/2006/relationships';
const CT_NS='http://schemas.openxmlformats.org/package/2006/content-types';
const REL=R_NS+'/',MS_REL='http://schemas.microsoft.com/office/2006/relationships/';
const STRICT_DOC='http://purl.oclc.org/ooxml/officeDocument/relationships/officeDocument';
const CT='application/vnd.openxmlformats-officedocument.spreadsheetml.';
const WORKBOOK_TYPES={[CT+'sheet.main+xml']:'xlsx','application/vnd.ms-excel.sheet.macroEnabled.main+xml':'xlsm'};
const UNSUPPORTED_WORKBOOK_TYPES=[CT+'template.main+xml','application/vnd.ms-excel.template.macroEnabled.main+xml','application/vnd.ms-excel.sheet.binary.macroEnabled.main','application/vnd.ms-excel.addin.macroEnabled.main+xml'];
const SHEET_TYPES={[REL+'worksheet']:'worksheet',[REL+'chartsheet']:'chartsheet',[REL+'dialogsheet']:'dialogsheet',[MS_REL+'xlMacrosheet']:'macrosheet',[MS_REL+'xlIntlMacrosheet']:'macrosheet'};
const MiB=1048576,SMALL_PART=8*MiB,MAX_CELL_TEXT=32767,MAX_ROW=1048576,MAX_COL=16384,MAX_METADATA_NODES=50000;
const XML_OPTIONS={maxTextLength:MAX_CELL_TEXT*8};
// XS-02: raw cell text (before _xHHHH_ decoding, at most 7 raw units per
// character) is bounded while it accumulates across runs and text nodes, not
// only when the element closes.
const MAX_RAW_CELL_TEXT=MAX_CELL_TEXT*7;
const appendBounded=(acc,t)=>{if(acc.length+t.length>MAX_RAW_CELL_TEXT)tooLarge('Cell text exceeds 32,767 characters');return acc+t;};
// Body rows preview 200 columns. The first row (header candidate) spans up to
// the 2,000-column dataset ceiling so every column has a name (V-02).
const PREVIEW={rows:50,columns:200,headerColumns:2000,cells:10000,textUnits:100000};
export const XLSX_LIMITS=Object.freeze({maxLocations:256,maxSharedStrings:DEFAULT_LIMITS.cells,maxCellXfs:131072,smallPartBytes:SMALL_PART,preview:Object.freeze({...PREVIEW})});

const invalid=m=>{throw new DataError('INVALID_SOURCE_DATA',m);};
const unsupported=m=>{throw new DataError('UNSUPPORTED_SOURCE',m);};
const tooLarge=m=>{throw new DataError('DATASET_LIMIT',m);};
const badLocation=m=>{throw new DataError('INVALID_SOURCE_LOCATION',m);};
const tick=()=>new Promise(r=>setTimeout(r,0));
const checkAbort=signal=>{if(signal?.aborted)throw new DataError('ABORTED','Workbook import cancelled');};
const partKey=n=>n.normalize('NFC').toUpperCase();
const wellFormed=s=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

// ---- A1 references ------------------------------------------------------
export function columnNumber(letters){let n=0;for(let i=0;i<letters.length;i++)n=n*26+letters.charCodeAt(i)-64;return n;}
export function columnLetters(n){let s='';while(n>0){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=(n-1-r)/26;}return s;}
const CELL_RE=/^([A-Z]{1,3})([1-9][0-9]{0,6})$/;
export function parseCellRef(text){
 const m=CELL_RE.exec(text);if(!m)return null;
 const col=columnNumber(m[1]),row=Number(m[2]);
 return col<=MAX_COL&&row<=MAX_ROW?{row,col}:null;
}
export function parseRangeRef(text){
 if(typeof text!=='string')return null;
 const [a,b,...rest]=text.split(':');if(rest.length)return null;
 const p=parseCellRef(a),q=b===undefined?p:parseCellRef(b);if(!p||!q)return null;
 return {firstRow:Math.min(p.row,q.row),lastRow:Math.max(p.row,q.row),firstColumn:Math.min(p.col,q.col),lastColumn:Math.max(p.col,q.col)};
}
export const formatRange=r=>{const a=columnLetters(r.firstColumn)+r.firstRow,b=columnLetters(r.lastColumn)+r.lastRow;return a===b?a:a+':'+b;};
const sameRect=(a,b)=>a.firstRow===b.firstRow&&a.lastRow===b.lastRow&&a.firstColumn===b.firstColumn&&a.lastColumn===b.lastColumn;
const rectRows=r=>r.lastRow-r.firstRow+1,rectCols=r=>r.lastColumn-r.firstColumn+1;

// ST_Xstring escapes (_xHHHH_) as written by Excel and other producers.
function decodeX(s){
 if(s.indexOf('_x')<0)return s;
 // Characters XML 1.0 forbids (C0 controls other than tab/LF/CR, U+FFFE/FFFF)
 // become U+FFFD so escapes cannot smuggle NUL or terminal controls (SEC-05).
 const out=s.replace(/_x([0-9A-Fa-f]{4})_/g,(_,h)=>{const n=parseInt(h,16);return n<32&&n!==9&&n!==10&&n!==13||n===0xfffe||n===0xffff?'\ufffd':String.fromCharCode(n);});
 if(!wellFormed(out))invalid('Invalid escaped character in workbook text');
 return out;
}
function cellText(s){const t=decodeX(s);if(t.length>MAX_CELL_TEXT)tooLarge('Cell text exceeds 32,767 characters');return t;}

// ---- Number formats ---------------------------------------------------------
// Built-in ids: 14-17 date, 18-21 time, 22 datetime, 45 and 47 time, 46 is the
// elapsed [h]:mm:ss duration (classified as general number). Locale-dependent
// ids 27-31, 36, 50-58 are dates; 32-35 are clock times in most East-Asian
// locales but dates in some, so they are classified as datetime (lossless).
const BUILTIN_KINDS=new Map([[9,'percent'],[10,'percent'],[14,'date'],[15,'date'],[16,'date'],[17,'date'],[18,'time'],[19,'time'],[20,'time'],[21,'time'],[22,'datetime'],[45,'time'],[47,'time'],
 [27,'date'],[28,'date'],[29,'date'],[30,'date'],[31,'date'],[32,'datetime'],[33,'datetime'],[34,'datetime'],[35,'datetime'],[36,'date'],[50,'date'],[51,'date'],[52,'date'],[53,'date'],[54,'date'],[55,'date'],[56,'date'],[57,'date'],[58,'date']]);
export function classifyNumberFormat(code){
 if(typeof code!=='string')return 'general';
 // Excel limits format codes to 255 characters; longer codes are rejected
 // upstream. Classification below is linear (SEC-03).
 let section='',elapsed=false;
 for(let i=0;i<code.length;i++){
  const c=code[i];
  if(c==='"'){const j=code.indexOf('"',i+1);if(j<0)break;section+=' ';i=j;continue;}
  if(c==='\\'||c==='_'||c==='*'){i++;section+=' ';continue;}
  if(c===';')break;
  if(c==='['){const j=code.indexOf(']',i);if(j<0)break;if(/^(h+|m+|s+)$/i.test(code.slice(i+1,j)))elapsed=true;section+=' ';i=j;continue;}
  section+=c;
 }
 if(elapsed)return 'general';
 let s=section.replace(/general/gi,' ');
 const ampm=/AM\/PM|A\/P/i.test(s);s=s.replace(/AM\/PM|A\/P/gi,' ').replace(/[eE][+-]/g,' ');
 const tokens=[];
 for(let i=0;i<s.length;){const c=s[i].toLowerCase();if('ydmhsge'.includes(c)){let j=i+1;while(j<s.length&&s[j].toLowerCase()===c)j++;tokens.push(c);i=j;}else i++;}
 let date=false,time=ampm;
 const prevNonM=new Array(tokens.length),nextNonM=new Array(tokens.length);
 for(let k=0,p;k<tokens.length;k++){prevNonM[k]=p;if(tokens[k]!=='m')p=tokens[k];}
 for(let k=tokens.length-1,n;k>=0;k--){nextNonM[k]=n;if(tokens[k]!=='m')n=tokens[k];}
 tokens.forEach((t,k)=>{
  if(t==='m'){const prev=prevNonM[k],next=nextNonM[k];if(prev==='h'||next==='s')time=true;else date=true;}
  else if(t==='h'||t==='s')time=true;else date=true;
 });
 if(date&&time)return 'datetime';if(date)return 'date';if(time)return 'time';
 return s.includes('%')?'percent':'general';
}
const TEMPORAL_KINDS=new Set(['date','time','datetime']);

// ---- Package access -----------------------------------------------------------
function mapError(e){
 if(e instanceof DataError&&e.code==='INVALID_ZIP')return new DataError(/expansion/i.test(e.message)?'DATASET_LIMIT':'INVALID_SOURCE_DATA','Workbook container: '+e.message);
 return e;
}
async function preflight(blob,signal){
 if(!(blob instanceof Blob))throw new TypeError('Source must be a Blob');
 checkAbort(signal);
 if(blob.size>INGESTION_CEILINGS.maxSourceBytes)tooLarge('Workbook exceeds the source size limit');
 if(blob.size<22)invalid('Not an Office Open XML workbook');
 const head=new Uint8Array(await blob.slice(0,8).arrayBuffer());
 if([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1].every((b,i)=>head[i]===b))unsupported('Encrypted, password-protected or legacy binary (OLE) workbooks are not supported');
 if(!(head[0]===0x50&&head[1]===0x4B&&head[2]===3&&head[3]===4))invalid('Not an Office Open XML workbook');
}
function makeContext(blob,{signal,onProgress}={}){
 if(onProgress!==undefined&&typeof onProgress!=='function')throw new TypeError('onProgress must be a function');
 return {blob,signal,onProgress,archive:null,parts:null,consumed:new Map(),total:0,reported:0,expandedRead:0,deadline:performance.now()+INGESTION_CEILINGS.maxMs};
}
export function checkWorkbookTask(ctx,now=performance.now()){checkAbort(ctx.signal);if(now>=ctx.deadline)throw new DataError('TIMEOUT','Workbook task deadline exceeded');}
export function chargeWorkbookExpansion(ctx,bytes,limit=INGESTION_CEILINGS.maxExpandedBytes){if(!Number.isSafeInteger(bytes)||bytes<0||!Number.isSafeInteger(ctx.expandedRead)||ctx.expandedRead<0)throw new TypeError('Invalid workbook expansion accounting');if(bytes>limit-ctx.expandedRead)tooLarge('Cumulative workbook expansion limit exceeded');ctx.expandedRead+=bytes;return ctx.expandedRead;}
const checkTask=checkWorkbookTask;
async function inspect(ctx){
 checkTask(ctx);
 ctx.archive=await inspectBoundedZip(ctx.blob,{signal:ctx.signal});
 checkTask(ctx);ctx.parts=new Map();for(const e of ctx.archive.entries)if(!e.name.endsWith('/'))ctx.parts.set(partKey(e.name),e);
}
function progress(ctx,entry,seen){
 if(!ctx.onProgress)return;
 // Two-pass reads weight each pass of the worksheet part (ctx.scale) so the
 // reported value keeps advancing and never exceeds the part's compressed size.
 const frac=Math.min(1,seen/Math.max(1,entry.expandedBytes)),s=ctx.scale?.[partKey(entry.name)];
 const value=Math.floor(entry.compressedBytes*(s?s[0]+s[1]*frac:frac));
 const prior=ctx.consumed.get(entry.name)??0;
 if(value<=prior)return;
 ctx.consumed.set(entry.name,value);ctx.total+=value-prior;
 const report=Math.min(ctx.total,ctx.blob.size);
 if(report>ctx.reported){ctx.reported=report;ctx.onProgress(report);}
}
function finishProgress(ctx){if(ctx.onProgress&&ctx.reported<ctx.blob.size){ctx.reported=ctx.blob.size;ctx.onProgress(ctx.blob.size);}}
const hasPart=(ctx,name)=>ctx.parts.has(partKey(name));
// push(chunk) may return a promise; awaited before the next chunk is requested.
async function streamPart(ctx,name,push){
 const entry=ctx.parts.get(partKey(name));if(!entry)invalid('Missing workbook part');
 checkTask(ctx);
 chargeWorkbookExpansion(ctx,entry.expandedBytes);
 let seen=0;
 await readZipEntryCandidate(ctx.archive,entry,{signal:ctx.signal,onChunk:async chunk=>{
  checkTask(ctx);const r=push(chunk);if(r&&typeof r.then==='function')await r;
  seen+=chunk.length;progress(ctx,entry,seen);
  checkTask(ctx);await tick();checkTask(ctx);
 }});
 checkTask(ctx);return entry;
}
async function readTree(ctx,name){
 const entry=ctx.parts.get(partKey(name));if(!entry)invalid('Missing workbook part');
 if(entry.expandedBytes>SMALL_PART)tooLarge('Workbook metadata part exceeds 8 MiB');
 // Metadata parts are small semantically even when an attacker packs them with
 // unknown elements. Bound retained tree nodes independently of the byte cap.
 const b=createXmlTreeBuilder({...XML_OPTIONS,maxBytes:SMALL_PART,maxNodes:MAX_METADATA_NODES});
 await streamPart(ctx,name,c=>b.push(c));
 return b.end();
}
async function streamXml(ctx,name,handler,after){
 const reader=createXmlReader(handler,XML_OPTIONS);
 await streamPart(ctx,name,c=>{reader.push(c);return after?.();});
 reader.end();
}
const children=(el,local,ns=MAIN)=>el.children.filter(c=>c.ns===ns&&c.local===local);
const child=(el,local,ns=MAIN)=>el.children.find(c=>c.ns===ns&&c.local===local);
function dirOf(part){const i=part.lastIndexOf('/');return i<0?'':part.slice(0,i);}
function relsPartOf(part){const d=dirOf(part),b=part.slice(part.lastIndexOf('/')+1);return (d?d+'/':'')+'_rels/'+b+'.rels';}
export function resolveTarget(sourcePart,target){
 if(typeof target!=='string'||!target||target.length>2048||/^[A-Za-z][A-Za-z0-9+.-]*:/.test(target)||target.startsWith('//')||/[\\?#\u0000-\u001f]/.test(target)||/%(?![0-9A-Fa-f]{2})/.test(target)||/%(?:2f|5c)/i.test(target))invalid('Unsafe relationship target');
 let decoded;try{decoded=decodeURIComponent(target);}catch{invalid('Unsafe relationship target');}
 if(/^[A-Za-z][A-Za-z0-9+.-]*:/.test(decoded)||decoded.startsWith('//')||/[\\:?#\u0000-\u001f]/.test(decoded))invalid('Unsafe relationship target');
 const out=decoded.startsWith('/')?[]:dirOf(sourcePart).split('/').filter(Boolean);
 for(const seg of decoded.split('/')){
  if(seg===''||seg==='.')continue;
  if(seg==='..'){if(!out.length)invalid('Relationship target escapes the package');out.pop();continue;}
  out.push(seg);
 }
 if(!out.length)invalid('Unsafe relationship target');
 return out.join('/');
}
const FOLLOWED_RELATIONSHIPS=new Set([REL+'officeDocument',STRICT_DOC,...Object.keys(SHEET_TYPES),REL+'styles',REL+'sharedStrings',REL+'table']);
async function readRels(ctx,sourcePart,diag){
 const name=sourcePart===''?'_rels/.rels':relsPartOf(sourcePart);
 const rels={byId:new Map(),list:[]};
 if(!hasPart(ctx,name))return rels;
 const root=await readTree(ctx,name);
 if(root.ns!==PKG_REL||root.local!=='Relationships')invalid('Invalid relationships part');
 for(const r of children(root,'Relationship',PKG_REL)){
  const {Id:id,Type:type,Target:target,TargetMode:mode}=r.attrs;
  if(typeof id!=='string'||!id||typeof type!=='string'||typeof target!=='string'||rels.byId.has(id))invalid('Invalid or duplicate relationship');
  if(mode!==undefined&&mode!=='External'&&mode!=='Internal')invalid('Invalid relationship target mode');
  // External targets are counted for diagnostics only: never resolved or fetched.
  // Resolve only relationship types this adapter follows. Unknown relationship
  // targets are inert metadata and cannot make an otherwise valid workbook fail.
  const rel=mode==='External'?{id,type,external:true}:{id,type,external:false,part:FOLLOWED_RELATIONSHIPS.has(type)?resolveTarget(sourcePart,target):null};
  if(rel.external)diag.externalRelationships++;
  rels.byId.set(id,rel);rels.list.push(rel);
 }
 return rels;
}
async function readContentTypes(ctx){
 if(!hasPart(ctx,'[Content_Types].xml'))invalid('Missing [Content_Types].xml');
 const root=await readTree(ctx,'[Content_Types].xml');
 if(root.ns!==CT_NS||root.local!=='Types')invalid('Invalid content types part');
 const defaults=new Map(),overrides=new Map();
 for(const d of children(root,'Default',CT_NS)){const {Extension:x,ContentType:t}=d.attrs;if(!x||!t)invalid('Invalid content type default');defaults.set(x.toUpperCase(),t);}
 for(const o of children(root,'Override',CT_NS)){const {PartName:p,ContentType:t}=o.attrs;if(!p||!t||!p.startsWith('/'))invalid('Invalid content type override');overrides.set(partKey(p.slice(1)),t);}
 return part=>{const o=overrides.get(partKey(part));if(o)return o;const dot=part.lastIndexOf('.');return dot>part.lastIndexOf('/')?defaults.get(part.slice(dot+1).toUpperCase()):undefined;};
}

// ---- Styles and shared strings (streamed) ---------------------------------------
async function readStyles(ctx,part){
 const custom=new Map(),xfs=[];let d=0,section=null;
 await streamXml(ctx,part,e=>{
  if(e.type==='start'){
   d++;
   if(d===1){if(e.ns!==MAIN||e.local!=='styleSheet')invalid('Invalid styles part');return;}
   if(e.ns!==MAIN)return;
   if(d===2)section=e.local==='numFmts'||e.local==='cellXfs'?e.local:null;
   else if(d===3&&section==='numFmts'&&e.local==='numFmt'){
    const id=Number(e.attrs.numFmtId);if(!/^[0-9]{1,6}$/.test(e.attrs.numFmtId??'')||typeof e.attrs.formatCode!=='string'||e.attrs.formatCode.length>255)invalid('Invalid number format');
    if(custom.size>=4096)tooLarge('Workbook defines too many number formats');
    custom.set(id,classifyNumberFormat(e.attrs.formatCode));
   }else if(d===3&&section==='cellXfs'&&e.local==='xf'){
    const raw=e.attrs.numFmtId??'0';if(!/^[0-9]{1,6}$/.test(raw))invalid('Invalid cell format');
    if(xfs.length>=XLSX_LIMITS.maxCellXfs)tooLarge('Too many cell formats');
    xfs.push(Number(raw));
   }
  }else if(e.type==='end'){if(d===2)section=null;d--;}
 });
 return xfs.map(id=>custom.get(id)??BUILTIN_KINDS.get(id)??'general');
}
async function readSharedStrings(ctx,part){
 const out=[];let d=0,inSi=false,inRun=false,cap=false,text='',units=0;
 await streamXml(ctx,part,e=>{
  if(e.type==='text'){if(cap)text=appendBounded(text,e.text);return;}
  if(e.type==='start'){
   d++;
   if(d===1){if(e.ns!==MAIN||e.local!=='sst')invalid('Invalid shared strings part');return;}
   if(e.ns!==MAIN)return;
   if(d===2&&e.local==='si'){inSi=true;text='';}
   else if(d===3&&inSi){if(e.local==='t')cap=true;else if(e.local==='r')inRun=true;}
   else if(d===4&&inRun&&e.local==='t')cap=true;
   return;
  }
  if(e.ns===MAIN){
   if(d===2&&inSi&&e.local==='si'){
    inSi=false;const s=cellText(text);text='';
    units+=Math.max(1,s.length);
    if(units>DEFAULT_LIMITS.stringUnits||out.length>=XLSX_LIMITS.maxSharedStrings)tooLarge('Shared string table exceeds the string budget');
    out.push(s);
   }else if(e.local==='t'&&(d===3||d===4))cap=false;
   else if(d===3&&e.local==='r')inRun=false;
  }
  d--;
 });
 return out;
}

// ---- Workbook model ------------------------------------------------------------
const BUILTIN_NAME=/^_xl(nm|fn|pm|eta)\./i;
async function openWorkbook(ctx,options={}){
 const diag={externalRelationships:0,externalLinkParts:0,macroProject:false,isoDateCells:0,uncachedFormulaCells:0,formulaCells:0,tableHeaderMismatches:0,formulasEvaluated:false};
 await inspect(ctx);
 const typeOf=await readContentTypes(ctx);
 const root=await readRels(ctx,'',diag);
 if(root.list.some(r=>r.type===STRICT_DOC))unsupported('Strict Open XML workbooks are not supported');
 const docs=root.list.filter(r=>r.type===REL+'officeDocument'&&!r.external);
 if(docs.length!==1)invalid('Workbook part not found');
 const wbPart=docs[0].part;if(!hasPart(ctx,wbPart))invalid('Workbook part not found');
 const wbType=typeOf(wbPart);
 if(UNSUPPORTED_WORKBOOK_TYPES.includes(wbType))unsupported('Excel templates, add-ins and binary workbooks are not supported');
 const format=WORKBOOK_TYPES[wbType];if(!format)invalid('Workbook content type is not SpreadsheetML');
 if(options.format!==undefined&&options.format!==format)unsupported('Workbook type does not match the declared file format');
 const rels=await readRels(ctx,wbPart,diag);
 for(const r of rels.list){if(r.type===REL+'externalLink')diag.externalLinkParts++;if(r.type===MS_REL+'vbaProject')diag.macroProject=true;}
 const wb=await readTree(ctx,wbPart);
 if(wb.ns===STRICT_MAIN)unsupported('Strict Open XML workbooks are not supported');
 if(wb.ns!==MAIN||wb.local!=='workbook')invalid('Invalid workbook part');
 const pr=child(wb,'workbookPr'),d1904=pr?.attrs.date1904;
 if(d1904!==undefined&&!['0','1','true','false'].includes(d1904))invalid('Invalid workbook date system');
 const dateSystem=d1904==='1'||d1904==='true'?'1904':'1900';
 const sheets=[],ids=new Set(),names=new Set(),targets=new Set();
 for(const s of children(child(wb,'sheets')??{children:[]},'sheet')){
  const {name,sheetId,state='visible'}=s.attrs,rid=s.attrs[RID];
  if(typeof name!=='string'||!name||name.length>31||!/^[0-9]{1,9}$/.test(sheetId??'')||Number(sheetId)<1||typeof rid!=='string')invalid('Invalid sheet entry');
  if(!['visible','hidden','veryHidden'].includes(state))invalid('Invalid sheet visibility');
  if(ids.has(sheetId)||names.has(name.toUpperCase()))invalid('Duplicate sheet name or id');
  ids.add(sheetId);names.add(name.toUpperCase());
  const rel=rels.byId.get(rid);if(!rel||rel.external)invalid('Sheet relationship missing');
  const type=SHEET_TYPES[rel.type]??'unknown';
  if(type==='worksheet'){
   if(!hasPart(ctx,rel.part)||typeOf(rel.part)!==CT+'worksheet+xml')invalid('Worksheet part missing or of the wrong content type');
   if(targets.has(partKey(rel.part)))invalid('Worksheet part referenced twice');targets.add(partKey(rel.part));
  }
  sheets.push({index:sheets.length,sheetId:Number(sheetId),id:'sheet-'+sheetId,name,visibility:state,type,part:type==='worksheet'?rel.part:null});
 }
 if(!sheets.length)invalid('Workbook has no sheets');
 const definedNames=[],seen=new Set();
 for(const n of children(child(wb,'definedNames')??{children:[]},'definedName')){
  const {name,localSheetId,hidden}=n.attrs;
  if(typeof name!=='string'||!name||name.length>255)invalid('Invalid defined name');
  // XS-05: canonical sheet index (no leading zeros) so '1' and '01' cannot
  // pass the duplicate-name check as different scopes.
  if(localSheetId!==undefined&&!/^(?:0|[1-9][0-9]{0,4})$/.test(localSheetId))invalid('Invalid defined name scope');
  const scope=localSheetId===undefined?null:sheets[Number(localSheetId)]??false;
  const key=name.toUpperCase()+'\u0000'+(localSheetId??'');
  if(seen.has(key))invalid('Duplicate defined name');seen.add(key);
  definedNames.push({index:definedNames.length,name,scopeSheet:scope,hidden:hidden==='1'||hidden==='true',text:n.text,builtIn:BUILTIN_NAME.test(name)});
 }
 const styleRel=rels.list.find(r=>r.type===REL+'styles'&&!r.external),sstRel=rels.list.find(r=>r.type===REL+'sharedStrings'&&!r.external);
 let xfKinds=null,sst=[];
 if(styleRel&&hasPart(ctx,styleRel.part)){if(typeOf(styleRel.part)!==CT+'styles+xml')invalid('Styles part has the wrong content type');xfKinds=await readStyles(ctx,styleRel.part);}
 if(sstRel&&hasPart(ctx,sstRel.part)){if(typeOf(sstRel.part)!==CT+'sharedStrings+xml')invalid('Shared strings part has the wrong content type');sst=await readSharedStrings(ctx,sstRel.part);}
 return {format,dateSystem,sheets,definedNames,xfKinds,sst,diag,typeOf};
}
// XS-09: discovery parses at most `limit` table parts (the location budget);
// the rest are counted, not parsed. A read stops at the requested table.
// XS-04: table ids must be unique in the workbook (seen spans sheets).
async function readTables(ctx,model,sheet,{limit=Infinity,wantId=null,seen=new Set()}={}){
 const rels=await readRels(ctx,sheet.part,model.diag),tables=[];let skipped=0;
 for(const r of rels.list){
  if(r.external||r.type!==REL+'table')continue;
  if(tables.length>=limit){skipped++;continue;}
  if(!hasPart(ctx,r.part)||model.typeOf(r.part)!==CT+'table+xml')invalid('Table part missing or of the wrong content type');
  const t=await readTree(ctx,r.part);
  if(t.ns!==MAIN||t.local!=='table')invalid('Invalid table part');
  const {id,name,displayName,ref,headerRowCount='1',totalsRowCount='0'}=t.attrs,rect=parseRangeRef(ref);
  if(!/^[0-9]{1,9}$/.test(id??'')||typeof displayName!=='string'||!displayName||!rect||!/^[0-9]{1,7}$/.test(headerRowCount)||!/^[0-9]{1,7}$/.test(totalsRowCount))invalid('Invalid table definition');
  const columns=children(child(t,'tableColumns')??{children:[]},'tableColumn').map(c=>{if(typeof c.attrs.name!=='string')invalid('Invalid table column');return cellText(c.attrs.name);});
  if(columns.length!==rectCols(rect))invalid('Table column count does not match its range');
  const header=Number(headerRowCount),totals=Number(totalsRowCount);
  if(seen.has(id))invalid('Duplicate table id '+id);seen.add(id);
  tables.push({id:'table-'+id,tableId:Number(id),name:name??displayName,displayName,rect,header,totals,columns,sheet,supported:header<=1&&header+totals<=rectRows(rect)});
  if(wantId!==null&&'table-'+id===wantId)break;
 }
 tables.skipped=skipped;
 return tables;
}

// ---- Defined names ---------------------------------------------------------------
// Areas separated by top-level commas; -1 when the text contains a function call.
function topLevelAreas(text){let q=false,n=1;for(const c of text){if(c==="'")q=!q;else if(!q&&c==='(')return -1;else if(c===','&&!q)n++;}return n;}
const NAME_REF=/^(?:'((?:[^']|'')+)'|([^\s'!\[\]:*?\/\\,()=+\-&;<>{}"#^%@~`$]+))!(.+)$/u;
export function resolveDefinedName(text,sheets){
 if(typeof text!=='string'||!text)return {reason:'empty definition'};
 if(text.includes('['))return {reason:'external reference'};
 if(/#REF!/i.test(text))return {reason:'invalid reference (#REF!)'};
 const areas=topLevelAreas(text);
 if(areas<0)return {reason:'not a single range reference (formula or constant)'};
 if(areas>1)return {reason:'multiple areas'};
 const m=NAME_REF.exec(text);if(!m)return {reason:'not a single range reference (formula or constant)'};
 const sheetName=m[1]!==undefined?m[1].replace(/''/g,"'"):m[2];
 if(sheetName.includes(':'))return {reason:'3-D reference'};
 const ref=m[3].toUpperCase();let rect,clipRows=false,clipCols=false,p;
 if((p=/^\$?([A-Z]{1,3})\$?([0-9]{1,7})(?::\$?([A-Z]{1,3})\$?([0-9]{1,7}))?$/.exec(ref))){
  const a=[columnNumber(p[1]),Number(p[2])],b=p[3]?[columnNumber(p[3]),Number(p[4])]:a;
  rect={firstRow:Math.min(a[1],b[1]),lastRow:Math.max(a[1],b[1]),firstColumn:Math.min(a[0],b[0]),lastColumn:Math.max(a[0],b[0])};
 }else if((p=/^\$?([A-Z]{1,3}):\$?([A-Z]{1,3})$/.exec(ref))){
  const a=columnNumber(p[1]),b=columnNumber(p[2]);rect={firstRow:1,lastRow:MAX_ROW,firstColumn:Math.min(a,b),lastColumn:Math.max(a,b)};clipRows=true;
 }else if((p=/^\$?([0-9]{1,7}):\$?([0-9]{1,7})$/.exec(ref))){
  const a=Number(p[1]),b=Number(p[2]);rect={firstRow:Math.min(a,b),lastRow:Math.max(a,b),firstColumn:1,lastColumn:MAX_COL};clipCols=true;
 }else return {reason:'not a single range reference (formula or constant)'};
 if(rect.firstRow<1||rect.lastRow>MAX_ROW||rect.firstColumn<1||rect.lastColumn>MAX_COL)return {reason:'reference outside the sheet grid'};
 const sheet=sheets.find(s=>s.name===sheetName)??sheets.find(s=>s.name.toUpperCase()===sheetName.toUpperCase());
 if(!sheet)return {reason:'unknown sheet'};
 if(sheet.type!=='worksheet')return {reason:'refers to a non-worksheet sheet'};
 return {sheet,rect,clipRows,clipCols};
}
// Whole-column/row references are intersected with the sheet's used range
// (both axes); fixed rectangles are returned unchanged.
function clipRect(res,used){
 if(!res.clipRows&&!res.clipCols)return {...res.rect};
 if(!used)return null;
 const r={firstRow:Math.max(res.rect.firstRow,used.firstRow),lastRow:Math.min(res.rect.lastRow,used.lastRow),firstColumn:Math.max(res.rect.firstColumn,used.firstColumn),lastColumn:Math.min(res.rect.lastColumn,used.lastColumn)};
 return r.firstRow<=r.lastRow&&r.firstColumn<=r.lastColumn?r:null;
}

// ---- Worksheet streaming --------------------------------------------------------
const NUMBER=/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/;
// sink.cell(row,col,cell,spillRect) is called for every cell carrying a value
// (cells with only a style are blank and skipped); sink.end() after sheetData.
function createSheetParser(model,sink){
 const {sst,xfKinds,diag}=model;
 let d=0,dataSeen=false,inData=false,inRow=false,inCell=false,inIs=false,inRun=false,cap=0,ended=false;
 let row=0,lastCol=0,col=0,t='n',kind='general',cm=false,hasF=false,fType='',fRef='',hasV=false,v='',isSeen=false,isText='';
 const where=()=>'cell '+columnLetters(col)+row;
 function startRow(a){
  let r;
  if(a.r!==undefined){if(!/^[1-9][0-9]{0,6}$/.test(a.r))invalid('Invalid row reference');r=Number(a.r);}else r=row+1;
  if(r>MAX_ROW)invalid('Row outside the sheet grid');
  if(r<=row)invalid('Duplicate or decreasing row number at row '+r);
  row=r;lastCol=0;inRow=true;
 }
 function startCell(a){
  if(a.r!==undefined){
   const p=parseCellRef(a.r);if(!p)invalid('Invalid cell reference in row '+row);
   if(p.row!==row)invalid('Cell reference outside its row at row '+row);
   col=p.col;
  }else col=lastCol+1;
  if(col>MAX_COL)invalid('Cell outside the sheet grid in row '+row);
  if(col<=lastCol)invalid('Duplicate or decreasing cell reference at '+where());
  lastCol=col;
  t=a.t??'n';
  const s=a.s;
  if(s===undefined||s==='0'&&!xfKinds)kind='general';
  else{if(!/^[0-9]{1,7}$/.test(s)||!xfKinds||Number(s)>=xfKinds.length)invalid('Invalid cell style index at '+where());kind=xfKinds[Number(s)];}
  cm=a.cm!==undefined;hasF=false;fType='';fRef='';hasV=false;v='';isSeen=false;isText='';inCell=true;
 }
 function endCell(){
  inCell=false;let cell=null;
  // An empty <v/> carries no cached value except for formula string results.
  if(hasV&&v===''&&t!=='str')hasV=false;
  switch(t){
   case 'n':
    if(hasV){if(!NUMBER.test(v))invalid('Invalid number at '+where());const n=Number(v);if(!Number.isFinite(n))invalid('Invalid number at '+where());cell=TEMPORAL_KINDS.has(kind)?serialCell(n,kind):n;}
    break;
   case 's':
    if(hasV){if(!/^[0-9]{1,9}$/.test(v)||Number(v)>=sst.length)invalid('Shared string index out of range at '+where());cell=sst[Number(v)];}
    break;
   case 'str':if(hasV)cell=cellText(v);break;
   case 'inlineStr':if(isSeen)cell=cellText(isText);else if(hasV)cell=cellText(v);break;
   case 'b':if(hasV){if(v==='1')cell=true;else if(v==='0')cell=false;else invalid('Invalid boolean at '+where());}break;
   case 'e':if(hasV){try{cell=errorCell(v);}catch{invalid('Unsupported error value at '+where());}}break;
   case 'd':if(hasV){if(!/^[0-9T:.+\-Z]{1,64}$/.test(v))invalid('Invalid ISO date cell at '+where());cell=v;diag.isoDateCells++;}break;
   default:invalid('Unsupported cell type at '+where());
  }
  if(hasF){diag.formulaCells++;if(cell===null){cell=UNCACHED;diag.uncachedFormulaCells++;}}
  let spill=null;
  if(hasF&&cm&&fType==='array'){spill=parseRangeRef(fRef);if(!spill||spill.firstRow!==row||spill.firstColumn!==col)invalid('Invalid dynamic array range at '+where());}
  if(cell!==null)sink.cell(row,col,cell,spill);
 }
 const handler=e=>{
  if(e.type==='text'){if(cap===1)v=appendBounded(v,e.text);else if(cap===2)isText=appendBounded(isText,e.text);return;}
  if(e.type==='start'){
   d++;
   if(d===1){if(e.ns!==MAIN||e.local!=='worksheet')invalid('Part is not a worksheet');return;}
   if(e.ns!==MAIN)return;
   switch(d){
    case 2:if(e.local==='sheetData'){if(dataSeen)invalid('Duplicate sheet data');dataSeen=inData=true;}break;
    case 3:if(inData){if(e.local!=='row')invalid('Unexpected element in sheet data');startRow(e.attrs);}break;
    case 4:if(inRow&&e.local==='c')startCell(e.attrs);break;
    case 5:if(inCell){
     if(e.local==='v'){if(hasV)invalid('Duplicate cell value at '+where());hasV=true;cap=1;}
     else if(e.local==='f'){hasF=true;fType=e.attrs.t??'normal';fRef=e.attrs.ref??'';}
     else if(e.local==='is'){inIs=isSeen=true;}
    }break;
    case 6:if(inIs){if(e.local==='t')cap=2;else if(e.local==='r')inRun=true;}break;
    case 7:if(inRun&&e.local==='t')cap=2;break;
   }
   return;
  }
  if(e.ns===MAIN)switch(d){
   case 2:if(inData&&e.local==='sheetData'){inData=false;ended=true;sink.end();}break;
   case 3:if(inRow&&e.local==='row')inRow=false;break;
   case 4:if(inCell&&e.local==='c')endCell();break;
   case 5:if(e.local==='v')cap=0;else if(e.local==='is')inIs=false;break;
   case 6:if(e.local==='t')cap=0;else if(e.local==='r')inRun=false;break;
   case 7:if(e.local==='t')cap=0;break;
  }
  d--;
 };
 return {handler,finish(){if(!ended)sink.end();}};
}
async function streamSheet(ctx,model,sheet,sink,after){
 const p=createSheetParser(model,sink);
 await streamXml(ctx,sheet.part,p.handler,after);
 p.finish();
}
function usedTracker(){
 const u={firstRow:0,lastRow:0,firstColumn:0,lastColumn:0,cells:0};
 return {u,add(row,col){if(!u.cells){u.firstRow=row;u.firstColumn=col;u.lastColumn=col;}u.cells++;u.lastRow=row;if(col<u.firstColumn)u.firstColumn=col;if(col>u.lastColumn)u.lastColumn=col;},
  range:()=>u.cells?{firstRow:u.firstRow,lastRow:u.lastRow,firstColumn:u.firstColumn,lastColumn:u.lastColumn}:null};
}

// ---- Discovery previews -------------------------------------------------------------
const textUnits=c=>typeof c==='string'?c.length:0;
// V-03 / XS-01: route each cell only to collectors that can use it. A
// collector keeps at most PREVIEW.rows rows (after a table header) and
// PREVIEW.headerColumns columns, so a job is routed only over that span.
// Worksheet rows arrive in strictly increasing order (enforced by the sheet
// parser), so each job is activated and retired exactly once and its column
// buckets are updated incrementally: total routing work is bounded by
// jobs x span width, independent of how rectangles overlap or stagger.
function rectRouter(){
 const waiting=[],active=new Set(),buckets=new Map();let row=0,sorted=true;
 const spanOf=x=>({firstRow:x.firstRow,lastRow:Math.min(x.lastRow,x.firstRow+PREVIEW.rows+1),firstColumn:x.firstColumn,lastColumn:Math.min(x.lastColumn,x.firstColumn+PREVIEW.headerColumns-1,MAX_COL)});
 const activate=j=>{active.add(j);for(let c=j.span.firstColumn;c<=j.span.lastColumn;c++){let b=buckets.get(c);if(!b)buckets.set(c,b=[]);b.push(j);}};
 const retire=j=>{active.delete(j);for(let c=j.span.firstColumn;c<=j.span.lastColumn;c++){const b=buckets.get(c);if(!b)continue;const k=b.indexOf(j);if(k>=0)b.splice(k,1);if(!b.length)buckets.delete(c);}};
 const advance=r=>{
  if(!sorted){waiting.sort((x,y)=>y.span.firstRow-x.span.firstRow);sorted=true;}
  for(const j of active)if(j.span.lastRow<r)retire(j);
  while(waiting.length&&waiting[waiting.length-1].span.firstRow<=r){const j=waiting.pop();if(j.span.lastRow>=r)activate(j);}
  row=r;
 };
 return {
  add(job){job.span=spanOf(job.rect);if(job.span.lastRow<job.span.firstRow||job.span.lastColumn<job.span.firstColumn)return;
   if(job.span.firstRow<=row){if(job.span.lastRow>=row)activate(job);}else{waiting.push(job);sorted=false;}},
  get size(){return active.size+waiting.length;},
  at(r,c){if(r!==row)advance(r);return buckets.get(c)??EMPTY;}
 };
}
const EMPTY=Object.freeze([]);
function collector(rect,clipRows=false,clipCols=false){
 const rows=new Map();let units=0,cutoff=Infinity;
 return {rect,clipRows,clipCols,
  offer(row,col,cell,u){
   const start=clipRows?Math.max(rect.firstRow,u.firstRow):rect.firstRow;
   if(row<start||row>rect.lastRow||row>=start+PREVIEW.rows||row>=cutoff||col<rect.firstColumn||col>rect.lastColumn)return;
   const left=clipCols?Math.max(rect.firstColumn,u.firstColumn):rect.firstColumn;
   if(col>=left+(row===start?PREVIEW.headerColumns:PREVIEW.columns))return;
   units+=textUnits(cell);
   if(units>PREVIEW.textUnits){cutoff=row;rows.delete(row);return;}
   let list=rows.get(row);if(!list)rows.set(row,list=[]);list.push([col,cell]);
  },
  finish(final){
   if(!final)return {rows:[],rowCount:0,columnCount:0,truncated:false};
   const total=Math.max(0,rectRows(final)),width=rectCols(final);
   const pc=Math.min(PREVIEW.columns,width),hw=Math.min(PREVIEW.headerColumns,width),pr=Math.min(PREVIEW.rows,total,1+Math.floor(Math.max(0,PREVIEW.cells-hw)/Math.max(1,pc)));
   const out=[];let used=0;
   for(let r=final.firstRow;r<final.firstRow+pr&&r<cutoff;r++){
    const w=r===final.firstRow?Math.min(PREVIEW.headerColumns,width):pc;
    const a=new Array(w).fill(null);let n=0;
    for(const [c,cell] of rows.get(r)??[])if(c>=final.firstColumn&&c<final.firstColumn+w){a[c-final.firstColumn]=cell;n+=textUnits(cell);}
    if(used+n>PREVIEW.textUnits)break;used+=n;out.push(a);
   }
   return {rows:out,rowCount:total,columnCount:width,truncated:out.length<total||pc<width};
  }};
}
const headerText=c=>c===null||c===UNCACHED?null:typeof c==='string'?c:typeof c==='number'?String(c):typeof c==='boolean'?(c?'TRUE':'FALSE'):c.error??String(c.serial);
function probeSource(format,size){return {version:1,kind:'excel',id:'probe',format,fingerprint:{size,lastModified:0,sha256:'0'.repeat(64)}};}
function validDescriptor(loc,source){try{normalizeLocation({version:1,sourceId:'probe',...loc},source);return true;}catch{return false;}}

export async function discover(blob,options={},{signal,onProgress}={}){
 try{
  if(options===null||typeof options!=='object')throw new TypeError('options must be an object');
  // XS-14: unknown options are rejected, as in the CSV and JSON adapters.
  // hasHeaders is accepted and ignored here: header rows are decided per
  // location in the wizard, after discovery.
  for(const k of Object.keys(options))if(k!=='format'&&k!=='hasHeaders')throw new DataError('INVALID_CONFIGURATION','Unknown workbook option: '+String(k).slice(0,64));
  await preflight(blob,signal);
  const ctx=makeContext(blob,{signal,onProgress}),model=await openWorkbook(ctx,options);
  const source=probeSource(model.format,blob.size),locations=[],details={},previews={},unresolved=[],builtInNames=[],notes=[];
  let omitted=0;
  const add=(loc,detail,preview)=>{if(locations.length>=XLSX_LIMITS.maxLocations){omitted++;return false;}locations.push(loc);details[loc.id]=detail;previews[loc.id]=preview;return true;};
  const sheetOut=model.sheets.map(s=>({id:s.id,name:s.name,sheetId:s.sheetId,type:s.type,visibility:s.visibility,supported:s.type==='worksheet',usedRange:null}));
  // Resolve defined names up front (addresses are fixed or clipped later).
  const nameJobs=[];
  for(const n of model.definedNames){
   const scope=n.scopeSheet===null?{scope:'workbook'}:{scope:'worksheet',scopeSheet:n.scopeSheet};
   const label={name:n.name,scope:scope.scope,...(n.scopeSheet?{scopeSheet:{id:n.scopeSheet.id,name:n.scopeSheet.name}}:{}),hidden:n.hidden};
   if(n.builtIn){builtInNames.push(label);continue;}
   if(n.scopeSheet===false){unresolved.push({...label,scope:'worksheet',reason:'invalid scope sheet'});continue;}
   const res=resolveDefinedName(n.text,model.sheets);
   if(res.reason){unresolved.push({...label,reason:res.reason});continue;}
   // Bound per-cell work (SEC-04): at most 512 names are previewed as locations.
   if(nameJobs.length>=512){unresolved.push({...label,reason:'too many defined names to preview (limit 512)'});continue;}
   {const clip=res.clipRows||res.clipCols;nameJobs.push({n,res,label,col:collector(res.rect,clip,clip)});}
  }
  const tableIdsSeen=new Set();
  for(const sheet of model.sheets){
   checkAbort(signal);
   if(sheet.type!=='worksheet')continue;
   const tables=await readTables(ctx,model,sheet,{limit:Math.max(0,XLSX_LIMITS.maxLocations-locations.length),seen:tableIdsSeen}),track=usedTracker(),spills=[];
   if(tables.skipped)notes.push(tables.skipped+' further tables on sheet '+sheet.name.slice(0,64)+' were not examined (limit '+XLSX_LIMITS.maxLocations+' locations)');
   const ws=collector({firstRow:1,lastRow:MAX_ROW,firstColumn:1,lastColumn:MAX_COL},true,true);
   // Only as many tables as can still be offered as locations are previewed.
   const tjobs=tables.filter(t=>t.supported).slice(0,Math.max(0,XLSX_LIMITS.maxLocations-locations.length)).map(t=>({t,rect:t.rect,header:new Map(),col:collector({...t.rect,firstRow:t.rect.firstRow+t.header,lastRow:t.rect.lastRow-t.totals})}));
   const tableRoute=rectRouter(),spillRoute=rectRouter();for(const j of tjobs)tableRoute.add(j);
   for(const t of tables)if(!t.supported)notes.push('Table '+t.displayName.slice(0,64)+' has an unsupported header/totals layout');
   const njobs=nameJobs.filter(j=>j.res.sheet===sheet);
   // Offer cells only to names whose rows contain the current row.
   let activeRow=0,active=[];
   await streamSheet(ctx,model,sheet,{cell(row,col,cell,spill){
    if(row!==activeRow){activeRow=row;active=njobs.filter(j=>row>=j.res.rect.firstRow&&row<=j.res.rect.lastRow);}
    track.add(row,col);const u=track.u;
    ws.offer(row,col,cell,u);
    for(const j of tableRoute.at(row,col)){j.col.offer(row,col,cell,u);if(j.t.header&&row===j.t.rect.firstRow)j.header.set(col,cell);}
    for(const j of active)j.col.offer(row,col,cell,u);
    if(spill&&spills.length<XLSX_LIMITS.maxLocations){const c=collector(spill);const sj={rect:spill,col:c};spills.push(sj);spillRoute.add(sj);}
    for(const s of spillRoute.at(row,col))s.col.offer(row,col,cell,u);
   },end(){}});
   const used=track.range();sheetOut[sheet.index].usedRange=used;
   const sheetRef={id:sheet.id,name:sheet.name};
   const wsLoc={id:'ws-'+sheet.sheetId,kind:'worksheet',label:sheet.name,sheet:sheetRef};
   if(validDescriptor(wsLoc,source))add(wsLoc,{visibility:sheet.visibility,usedRange:used,rows:used?rectRows(used):0,columns:used?rectCols(used):0,empty:!used},{headers:null,...ws.finish(used)});
   else{sheetOut[sheet.index].supported=false;notes.push('A worksheet name is not supported by the location rules');}
   for(const {t,header,col} of tjobs){
    const data={...t.rect,firstRow:t.rect.firstRow+t.header,lastRow:t.rect.lastRow-t.totals};
    let mismatches=0;
    if(t.header)t.columns.forEach((name,k)=>{if(headerText(header.get(t.rect.firstColumn+k)??null)!==name)mismatches++;});
    if(mismatches){model.diag.tableHeaderMismatches+=mismatches;notes.push('Table '+t.displayName.slice(0,64)+': header cells differ from table column names; table column names are used');}
    const loc={id:t.id,kind:'table',label:t.displayName+' ('+sheet.name+')',sheet:sheetRef,table:{id:t.id,name:t.displayName}};
    if(!validDescriptor(loc,source)){notes.push('Table '+t.displayName.slice(0,64)+' is not supported by the location rules');continue;}
    const p=col.finish(rectRows(data)>0?data:null);
    add(loc,{visibility:sheet.visibility,range:formatRange(t.rect),address:t.rect,dataAddress:rectRows(data)>0?data:null,rows:Math.max(0,rectRows(data)),columns:rectCols(t.rect),headerRowCount:t.header,totalsRowCount:t.totals,totalsExcluded:t.totals>0,tableName:t.name,headerMismatches:mismatches},
     {headers:t.header?[...t.columns]:null,...p,columnCount:rectCols(t.rect)});
   }
   for(const j of njobs)j.used=used;
   for(const s of spills){
    const a=s.rect,id='spill-'+sheet.sheetId+'-'+columnLetters(a.firstColumn)+a.firstRow;
    const loc={id,kind:'spill-range',label:sheet.name+'!'+formatRange(a)+' (spill)',sheet:sheetRef,address:{...a},anchor:{row:a.firstRow,column:a.firstColumn}};
    if(validDescriptor(loc,source))add(loc,{visibility:sheet.visibility,rows:rectRows(a),columns:rectCols(a),cachedValuesOnly:true,formulasEvaluated:false},{headers:null,...s.col.finish(a)});
   }
  }
  for(const j of nameJobs){
   const final=clipRect(j.res,j.used??null);
   if(!final){unresolved.push({...j.label,reason:'empty after clipping to the used range'});continue;}
   const sheet=j.res.sheet,scopeSheet=j.n.scopeSheet;
   const loc={id:'name-'+j.n.index,kind:'named-range',label:j.n.name+(scopeSheet?' ['+scopeSheet.name+']':''),sheet:{id:sheet.id,name:sheet.name},name:j.n.name,scope:scopeSheet?'worksheet':'workbook',...(scopeSheet?{scopeSheet:{id:scopeSheet.id,name:scopeSheet.name}}:{}),address:final};
   if(!validDescriptor(loc,source)){unresolved.push({...j.label,reason:'name not supported by the location rules'});continue;}
   add(loc,{visibility:sheet.visibility,hidden:j.n.hidden,rows:rectRows(final),columns:rectCols(final),clipped:j.res.clipRows||j.res.clipCols},{headers:null,...j.col.finish(final)});
  }
  if(omitted)notes.push(omitted+' further locations were omitted (limit '+XLSX_LIMITS.maxLocations+')');
  const unsupportedSheets=sheetOut.filter(s=>s.type!=='worksheet').map(s=>({id:s.id,name:s.name,type:s.type,visibility:s.visibility}));
  if(model.diag.macroProject)notes.push('Macro project present; it was not read or executed');
  if(model.diag.externalRelationships)notes.push('External relationships are ignored and never fetched');
  notes.push('Formulas are not evaluated; cached values are used');
  finishProgress(ctx);
  return {format:model.format,dateSystem:model.dateSystem,sheets:sheetOut,locations,details,previews,unresolved,builtInNames,unsupportedSheets,notes,diagnostics:{...model.diag,omittedLocations:omitted}};
 }catch(e){throw mapError(e);}
}

// ---- Read -------------------------------------------------------------------------------
export async function read(blob,request,{signal,onProgress,onRow,onStart}={}){
 try{
  if(!request||typeof request!=='object')badLocation('Read request must be an object');
  for(const k of Object.keys(request))if(!['format','location','hasHeaders'].includes(k))throw new DataError('INVALID_CONFIGURATION','Unknown workbook option: '+String(k).slice(0,64));
  if(typeof onRow!=='function')throw new TypeError('onRow must be a function');
  if(onStart!==undefined&&typeof onStart!=='function')throw new TypeError('onStart must be a function');
  const hasHeaders=request.hasHeaders??false;if(typeof hasHeaders!=='boolean')badLocation('hasHeaders must be boolean');
  await preflight(blob,signal);
  const ctx=makeContext(blob,{signal,onProgress}),model=await openWorkbook(ctx,request.format===undefined?{}:{format:request.format});
  const source=probeSource(model.format,blob.size);
  const raw=request.location;if(!raw||typeof raw!=='object')badLocation('Location must be an object');
  const loc=normalizeLocation({...raw,version:1,sourceId:'probe',id:raw.id??'probe',label:raw.label??'probe'},source);
  const sheet=model.sheets.find(s=>s.id===loc.sheet.id);
  if(!sheet||sheet.name!==loc.sheet.name)badLocation('Worksheet does not match the workbook');
  if(sheet.type!=='worksheet')badLocation('Selected sheet is not a worksheet');
  let rect=null,needsUsed=false,named=null,table=null,anchor=null;
  switch(loc.kind){
   case 'worksheet':needsUsed=true;break;
   case 'cell-range':rect=loc.address;break;
   case 'spill-range':rect=loc.address;anchor=loc.anchor;break;
   case 'table':{
    const tables=await readTables(ctx,model,sheet,{wantId:loc.table.id});table=tables.find(t=>t.id===loc.table.id);
    if(!table||table.displayName!==loc.table.name)badLocation('Table does not match the workbook');
    if(!table.supported)unsupported('Table header/totals layout is not supported');
    rect={...table.rect,lastRow:table.rect.lastRow-table.totals};break;
   }
   case 'named-range':{
    const n=model.definedNames.find(d=>!d.builtIn&&d.name.toUpperCase()===loc.name.toUpperCase()&&(loc.scope==='workbook'?d.scopeSheet===null:d.scopeSheet&&d.scopeSheet.id===loc.scopeSheet.id&&d.scopeSheet.name===loc.scopeSheet.name));
    if(!n)badLocation('Defined name does not match the workbook');
    const res=resolveDefinedName(n.text,model.sheets);
    if(res.reason)badLocation('Defined name cannot be resolved: '+res.reason);
    if(res.sheet!==sheet)badLocation('Defined name refers to a different worksheet');
    named=res;needsUsed=res.clipRows||res.clipCols;if(!needsUsed)rect=res.rect;break;
   }
  }
  if(needsUsed){
   const track=usedTracker();ctx.scale={[partKey(sheet.part)]:[0,0.5]};
   await streamSheet(ctx,model,sheet,{cell:(r,c)=>track.add(r,c),end(){}});
   const used=track.range();
   rect=loc.kind==='worksheet'?used:clipRect(named,used);
   if(loc.kind==='named-range'&&(!rect||!sameRect(rect,loc.address)))badLocation('Defined name address does not match the workbook');
   await inspect(ctx);// each ZIP entry is readable once per archive handle
   ctx.scale={[partKey(sheet.part)]:[0.5,0.5]};
  }else if(loc.kind==='named-range'&&!sameRect(rect,loc.address))badLocation('Defined name address does not match the workbook');
  const dateSystem=model.dateSystem,diagnostics=model.diag;
  if(!rect){
   const headers=hasHeaders?[]:null;await onStart?.({headers,columns:0,dateSystem});checkAbort(signal);
   finishProgress(ctx);return {rows:0,columns:0,headers,dateSystem,diagnostics};
  }
  const width=rectCols(rect),dataRows=rectRows(rect)-(hasHeaders?1:0);
  if(width>DEFAULT_LIMITS.columns||dataRows>DEFAULT_LIMITS.rows||width*Math.max(0,dataRows)>DEFAULT_LIMITS.cells)tooLarge('Selected range exceeds the row, column or cell limit');
  // Emission: cells are buffered sparsely per source row for one input chunk
  // and densified one row at a time while draining (awaiting each onRow).
  const pending=[];let cur=null,nextRow=rect.firstRow,headers=null,started=false,emitted=0,units=0,verified=!anchor;
  const fc=rect.firstColumn;
  const start=async()=>{started=true;await onStart?.({headers,columns:width,dateSystem});checkAbort(signal);};
  const emit=async cells=>{
   if(hasHeaders&&headers===null){
    headers=table&&table.header?[...table.columns]:cells.map(headerText);
    if(table&&table.header){const m=table.columns.reduce((n,name,k)=>n+(headerText(cells[k])!==name?1:0),0);diagnostics.tableHeaderMismatches+=m;}
    await start();return;
   }
   if(!started)await start();
   for(const c of cells)if(typeof c==='string'){units+=c.length;if(units>DEFAULT_LIMITS.stringUnits)tooLarge('Selected range exceeds the string budget');}
   emitted++;const r=onRow(cells);if(r&&typeof r.then==='function')await r;checkAbort(signal);
  };
  const drain=async upTo=>{
   while(pending.length||nextRow<=upTo){
    const item=pending[0],target=item?item.row:upTo+1;
    let k=0;
    while(nextRow<target){await emit(new Array(width).fill(null));nextRow++;if(++k%4096===0){checkAbort(signal);await tick();}}
    if(!item)break;
    pending.shift();
    const a=new Array(width).fill(null);for(let i=0;i<item.cols.length;i++)a[item.cols[i]]=item.cells[i];
    await emit(a);nextRow=item.row+1;
   }
  };
  await streamSheet(ctx,model,sheet,{cell(row,col,cell,spill){
   if(anchor&&!verified){
    if(row===anchor.row&&col===anchor.column){if(!spill||!sameRect(spill,rect))badLocation('Spill range does not match the workbook');verified=true;}
    else if(row>anchor.row||row===anchor.row&&col>anchor.column)badLocation('Spill anchor not found');
   }
   if(row<rect.firstRow||row>rect.lastRow||col<fc||col>rect.lastColumn)return;
   if(!cur||cur.row!==row){cur={row,cols:[],cells:[]};pending.push(cur);}
   cur.cols.push(col-fc);cur.cells.push(cell);
  },end(){if(!verified)badLocation('Spill anchor not found');}},async()=>{
   // Rows before the newest (possibly incomplete) row are final.
   const last=pending.length&&pending[pending.length-1];
   if(pending.length>1||last&&last!==cur){const keep=last===cur?pending.pop():null;await drain(-1);if(keep)pending.push(keep);}
  });
  if(!verified)badLocation('Spill anchor not found');
  await drain(rect.lastRow);
  if(!started)await start();
  if(hasHeaders&&headers===null)headers=[];
  finishProgress(ctx);
  return {rows:emitted,columns:width,headers,dateSystem,diagnostics};
 }catch(e){throw mapError(e);}
}
// Discovery locations carry only selector fields; integrators add
// {version:1, sourceId} before normalizeLocation.
export function toLocationDescriptor(location,sourceId){return {version:1,sourceId,...location};}
