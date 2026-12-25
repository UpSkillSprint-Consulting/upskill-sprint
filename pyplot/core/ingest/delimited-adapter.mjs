// Phase 1.3 CSV/TSV and clipboard-text adapter. One strict RFC 4180 state
// machine serves files (streamed from Blob slices through text-decoder.mjs)
// and clipboard strings. Cells are raw: null (unquoted empty field), '' (quoted
// empty field) or the exact source string. Nothing is trimmed (unless
// trimWhitespace), coerced, evaluated or repaired. Values beginning with
// = + - @ stay plain text; export protection belongs to export features.
// See docs/upskillsprint-plotly/PHASE_1_3_PARSER_CONTRACT.md.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';
import {DELIMITERS,INGESTION_CEILINGS,MAX_CLIPBOARD_UNITS,TEXT_ENCODINGS} from '../ingestion-policy.mjs';
import {createTextDecoder} from './text-decoder.mjs';
import {yieldToEventLoop} from './yield-to-event-loop.mjs';
export {DELIMITERS,MAX_CLIPBOARD_UNITS};
export const DELIMITED_FORMATS=Object.freeze(['csv','tsv']);
export const SLICE_BYTES=65536;
export const MAX_SOURCE_BYTES=INGESTION_CEILINGS.maxSourceBytes;
export const DETECTION_UNITS=65536,DETECTION_RECORDS=100;
// Raw field text is not dataset text: numbers arrive as text and are typed later.
// It is bounded by the 50 MiB source (units <= bytes); the 16M dataset text
// budget is enforced on typed text by the ingestion stage and the registry.
export const DELIMITED_LIMITS=Object.freeze({fieldUnits:32767,columns:DEFAULT_LIMITS.columns,rows:DEFAULT_LIMITS.rows,cells:DEFAULT_LIMITS.cells,stringUnits:52428800,metadataUnits:DEFAULT_LIMITS.metadataUnits});
export const PREVIEW_LIMITS=Object.freeze({rows:50,cells:10000,units:100000});
const CR=13,LF=10,QUOTE=34,SP=32,TAB=9;
const REC=0,FIELD=1,UNQ=2,QUO=3,QQ=4,POSTQ=5,CRWAIT=6;
const invalid=(m,location)=>{const e=new DataError('INVALID_SOURCE_DATA',m);if(location)e.location=Object.freeze(location);throw e;};
const limit=m=>{throw new DataError('DATASET_LIMIT',m);};
const config=m=>{throw new DataError('INVALID_CONFIGURATION',m);};
const aborted=signal=>{if(signal?.aborted)throw new DataError('ABORTED','Import cancelled');};
const where=(row,column,line)=>'row '+row+', column '+column+' (line '+line+')';
function checkLimits(value){
 if(value===undefined)return DELIMITED_LIMITS;
 if(!value||typeof value!=='object'||Array.isArray(value))config('Invalid parser limits');
 const out={...DELIMITED_LIMITS};
 for(const [k,v] of Object.entries(value)){if(!Object.hasOwn(DELIMITED_LIMITS,k)||!Number.isSafeInteger(v)||v<1||v>DELIMITED_LIMITS[k])config('Parser limits may only lower the defaults');out[k]=v;}
 return Object.freeze(out);
}
const OPTION_KEYS=['format','delimiter','encoding','hasHeaders','raggedRows','trimWhitespace','blankLines','decimalSeparator','limits','skipRows'];
function checkOptions(v,{text=false,requireHeaders=false}={}){
 if(v===undefined||v===null)v={};
 if(typeof v!=='object'||Array.isArray(v))config('Expected parser options object');
 for(const k of Object.keys(v))if(!OPTION_KEYS.includes(k)||text&&['format','encoding'].includes(k))config('Unknown parser option: '+k);
 if(v.format!==undefined&&!DELIMITED_FORMATS.includes(v.format))config('Unsupported delimited format');
 if(v.delimiter!==undefined&&!DELIMITERS.includes(v.delimiter))config('Invalid delimiter');
 if(v.encoding!==undefined&&!TEXT_ENCODINGS.includes(v.encoding))config('Invalid encoding');
 if(requireHeaders?typeof v.hasHeaders!=='boolean':v.hasHeaders!==undefined&&typeof v.hasHeaders!=='boolean')config('Header setting must be boolean');
 if(v.raggedRows!==undefined&&!['error','pad'].includes(v.raggedRows))config('Invalid ragged-row policy');
 // 'auto' (default): in single-column data a blank line is a missing value
 // (spreadsheets export empty cells that way, DATA-06); otherwise it is skipped.
 if(v.blankLines!==undefined&&!['auto','skip','error'].includes(v.blankLines))config('Invalid blank-line policy');
 if(v.trimWhitespace!==undefined&&typeof v.trimWhitespace!=='boolean')config('Invalid whitespace option');
 if(v.decimalSeparator!==undefined&&!['.',','].includes(v.decimalSeparator))config('Invalid decimal separator');
 if(v.skipRows!==undefined&&(!Number.isSafeInteger(v.skipRows)||v.skipRows<0||v.skipRows>DELIMITED_LIMITS.rows))config('Invalid first row');
 return {format:v.format??'csv',delimiter:v.delimiter,encoding:v.encoding,hasHeaders:v.hasHeaders??true,raggedRows:v.raggedRows??'error',trimWhitespace:v.trimWhitespace===true,blankLines:v.blankLines??'auto',skipRows:v.skipRows??0,limits:checkLimits(v.limits)};
}
// Strict RFC 4180 tokenizer over arbitrary text pieces. onRecord(fields,row,line)
// receives each non-blank record; row is the 1-based record number (blank lines
// excluded), line the 1-based physical line where the record starts.
class Tokenizer{
 constructor({delimiter,trimWhitespace=false,blankLines='auto',fieldUnits=DELIMITED_LIMITS.fieldUnits,columns=DELIMITED_LIMITS.columns},onRecord){
  this.d=delimiter==null?-1:delimiter.charCodeAt(0);this.trim=trimWhitespace;this.blankError=blankLines==='error';this.blankAuto=blankLines==='auto';this.maxField=fieldUnits;this.maxColumns=columns;this.onRecord=onRecord;
  this.st=REC;this.field='';this.fields=[];this.records=0;this.line=1;this.recordLine=1;this.prevCR=false;this.blank=0;this.endings={crlf:0,lf:0,cr:0};this.chars=0;this.failed=false;this.closed=false;
 }
 loc(){return where(this.records+1,this.fields.length+1,this.line);}
 locObj(){return {row:this.records+1,column:this.fields.length+1,line:this.line};}
 append(s){if(this.field.length+s.length>this.maxField)limit('Field exceeds '+this.maxField+' characters at '+this.loc());this.field+=s;}
 endField(quoted){
  if(this.fields.length>=this.maxColumns)limit('More than '+this.maxColumns+' columns at row '+(this.records+1));
  let v=this.field;this.field='';
  if(!quoted){if(this.trim)v=v.replace(/^[ \t]+|[ \t]+$/g,'');if(v==='')v=null;}
  this.fields.push(v);
 }
 endRecord(){const f=this.fields;this.fields=[];this.records++;this.onRecord(f,this.records,this.recordLine);}
 push(s){
  if(this.failed||this.closed)invalid('Parser is closed');
  try{this.run(s);}catch(e){this.failed=true;throw e;}
 }
 run(s){
  const n=s.length,D=this.d,T=this.trim;let st=this.st,start=0;
  this.chars+=n;
  for(let i=0;i<n;i++){
   const c=s.charCodeAt(i);
   if(c===CR||c===LF&&!this.prevCR)this.line++;
   this.prevCR=c===CR;
   if(st===CRWAIT){st=REC;if(c===LF){this.endings.crlf++;continue;}this.endings.cr++;}
   switch(st){
    case UNQ:
     if(c===D){this.append(s.slice(start,i));this.endField(false);st=FIELD;}
     else if(c===CR||c===LF){this.append(s.slice(start,i));this.endField(false);this.st=st=c===CR?CRWAIT:REC;if(c===LF)this.endings.lf++;this.endRecord();}
     else if(c===QUOTE){
      this.append(s.slice(start,i));
      if(T&&/^[ \t]*$/.test(this.field)){this.field='';st=QUO;start=i+1;}
      else{this.st=st;invalid('Quote inside unquoted field at '+this.loc(),this.locObj());}
     }
     break;
    case QUO:
     if(c===QUOTE){this.append(s.slice(start,i));st=QQ;}
     break;
    case QQ:
     if(c===QUOTE){this.append('"');st=QUO;start=i+1;}
     else if(c===D){this.endField(true);st=FIELD;}
     else if(c===CR||c===LF){this.endField(true);this.st=st=c===CR?CRWAIT:REC;if(c===LF)this.endings.lf++;this.endRecord();}
     else if(T&&(c===SP||c===TAB))st=POSTQ;
     else invalid('Unexpected character after closing quote at '+this.loc(),this.locObj());
     break;
    case POSTQ:
     if(c===SP||c===TAB)break;
     if(c===D){this.endField(true);st=FIELD;}
     else if(c===CR||c===LF){this.endField(true);this.st=st=c===CR?CRWAIT:REC;if(c===LF)this.endings.lf++;this.endRecord();}
     else invalid('Unexpected character after closing quote at '+this.loc(),this.locObj());
     break;
    default: // REC or FIELD
     if(c===CR||c===LF){
      if(st===REC){
       this.blank++;
       if(this.blankError)invalid('Blank line before row '+(this.records+1)+' (line '+(this.line-1)+')',{row:this.records+1,line:this.line-1});
       if(c===CR)st=CRWAIT;else this.endings.lf++;
       if(this.blankAuto)this.onRecord(BLANK_RECORD,this.records+1,this.line-1);
       this.recordLine=this.line;break;
      }
      this.endField(false);this.st=st=c===CR?CRWAIT:REC;if(c===LF)this.endings.lf++;this.endRecord();break;
     }
     if(st===REC)this.recordLine=this.line;
     if(c===D){st=FIELD;this.endField(false);}
     else if(c===QUOTE){st=QUO;start=i+1;}
     else{st=UNQ;start=i;}
   }
   if(st===REC)this.recordLine=this.line;
  }
  if(st===UNQ||st===QUO)this.append(s.slice(start,n));
  this.st=st;
 }
 end(){
  if(this.failed||this.closed)invalid('Parser is closed');
  try{
   const st=this.st;
   if(st===QUO)invalid('Unterminated quoted field at '+this.loc(),this.locObj());
   if(st===CRWAIT)this.endings.cr++;
   this.finalNewline=st===REC||st===CRWAIT;
   if(st===UNQ||st===FIELD){this.endField(false);this.endRecord();}
   else if(st===QQ||st===POSTQ){this.endField(true);this.endRecord();}
   this.st=REC;this.closed=true;
  }catch(e){this.failed=true;throw e;}
 }
}
// Raw tokenization of a complete string (no width, header or limit policy other
// than field/column bounds). Exposed for diagnostics and independent testing.
export function tokenizeDelimited(text,{delimiter=',',trimWhitespace=false,limits}={}){
 if(typeof text!=='string')config('Text required');
 if(delimiter!==null&&!DELIMITERS.includes(delimiter))config('Invalid delimiter');
 const l=checkLimits(limits),records=[];
 const t=new Tokenizer({delimiter,trimWhitespace,fieldUnits:l.fieldUnits,columns:l.columns},f=>{if(f!==BLANK_RECORD)records.push(f);});
 t.push(text);t.end();
 return {records,blankLines:t.blank,lineEndings:{...t.endings}};
}
// Quote-aware delimiter detection over ≤64 KiB / 100 records. complete=true
// means sampleText is the whole source (the final unterminated record counts).
export function detectDelimiter(sampleText,{complete=false}={}){
 if(typeof sampleText!=='string')config('Text required');
 const sample=sampleText.length>DETECTION_UNITS?sampleText.slice(0,DETECTION_UNITS):sampleText,whole=complete&&sample.length===sampleText.length;
 const STOP={};
 const candidates=DELIMITERS.map(delimiter=>{
  const counts=[];
  const t=new Tokenizer({delimiter,fieldUnits:Infinity,columns:Infinity},f=>{counts.push(f.length);if(counts.length>=DETECTION_RECORDS)throw STOP;});
  let valid=true;
  try{t.push(sample);if(whole)t.end();}catch(e){if(e!==STOP)valid=false;}
  if(!valid||!counts.length)return Object.freeze({delimiter,valid,records:counts.length,fieldCount:0,consistency:0});
  const freq=new Map();for(const c of counts)freq.set(c,(freq.get(c)??0)+1);
  let fieldCount=0,best=0;for(const [c,k] of freq)if(k>best||k===best&&c>fieldCount){best=k;fieldCount=c;}
  return Object.freeze({delimiter,valid,records:counts.length,fieldCount,consistency:best/counts.length});
 });
 const eligible=candidates.filter(c=>c.valid&&c.fieldCount>1);
 if(!eligible.length)return Object.freeze({delimiter:null,confidence:0,fieldCount:1,ambiguous:false,singleColumn:true,candidates:Object.freeze(candidates)});
 const top=Math.max(...eligible.map(c=>c.consistency)),tied=eligible.filter(c=>c.consistency===top);
 const winner=tied.find(c=>c.delimiter===',')??tied[0];
 return Object.freeze({delimiter:winner.delimiter,confidence:winner.consistency,fieldCount:winner.fieldCount,ambiguous:tied.length>1,singleColumn:false,candidates:Object.freeze(candidates)});
}
// Width, header, ragged-row and dataset-limit policy over tokenized records.
const BLANK_RECORD=Object.freeze([]);
class Assembler{
 constructor(o,mode,emit){this.o=o;this.mode=mode;this.emit=emit;this.l=o.limits;this.width=undefined;this.headers=null;this.rows=0;this.cells=0;this.units=0;this.short=0;this.long=0;this.padded=0;this.trimmed=0;this.firstRagged=null;this.maxFields=0;this.preview=[];this.previewCells=0;this.previewUnits=0;this.previewFull=false;this.emptyHeaders=[];this.duplicateHeaders=[];}
 // Blank-line policy (DATA-06, V-06), identical for preview and import:
 // - the line ending that terminates the last record is not a record;
 // - in multi-column data every unquoted blank line is skipped (counted);
 // - in single-column data a blank line between records is a missing value,
 //   but blank lines after the last non-blank record are trailing padding and
 //   are ignored (counted as trailingBlankLines). They are held back until a
 //   later record shows that they are interior.
 // - a quoted empty field ("") is a record holding an empty string, never blank.
 record(fields,row,line){
  // Rows above the data, such as a report title, do not set the number of columns.
  if(row<=this.o.skipRows)return;
  if(fields===BLANK_RECORD){
   if(this.width!==1){this.skippedBlank=(this.skippedBlank??0)+1;return;}
   this.pendingBlank=(this.pendingBlank??0)+1;return;
  }
  if(this.pendingBlank){const n=this.pendingBlank;this.pendingBlank=0;for(let k=0;k<n;k++){this.blankAsMissing=(this.blankAsMissing??0)+1;this.accept([null],row,line);}}
  this.accept(fields,row,line);
 }
 accept(fields,row,line){
  if(fields.length>this.maxFields)this.maxFields=fields.length;
  if(this.width===undefined){
   this.width=fields.length;
   if(this.o.hasHeaders){
    let units=0;const seen=new Map(),dups=new Set();
    this.headers=fields.map((h,i)=>{if(h===null||h===''){this.emptyHeaders.push(i);return null;}units+=h.length;if(seen.has(h)){dups.add(seen.get(h));dups.add(i);}else seen.set(h,i);return h;});
    if(units>this.l.metadataUnits)limit('Header row exceeds metadata budget');
    this.duplicateHeaders=[...dups].sort((a,b)=>a-b);
    this.emit(null,true,this);return;
   }
   this.emit(null,true,this);
  }
  let r=fields;const w=this.width;
  if(fields.length!==w){
   this.firstRagged??=row;
   if(fields.length<w){this.short++;if(this.mode==='pad'){r=fields.concat(new Array(w-fields.length).fill(null));this.padded++;}else if(this.mode==='error')invalid('Row '+row+' (line '+line+') has '+fields.length+' fields; expected '+w,{row,line});}
   else{this.long++;const empty=fields.slice(w).every(v=>v===null);if(this.mode==='pad'&&empty){r=fields.slice(0,w);this.trimmed++;}else if(this.mode!=='count')invalid('Row '+row+' (line '+line+') has '+fields.length+' fields; expected '+w,{row,line});}
  }
  if(this.rows>=this.l.rows)limit('More than '+this.l.rows+' data rows');
  const cellsHere=Math.max(w,r.length);
  if(this.cells+cellsHere>this.l.cells)limit('More than '+this.l.cells+' cells');
  let u=0;for(const v of r)if(v!==null)u+=v.length;
  if(this.units+u>this.l.stringUnits)limit('Text exceeds '+this.l.stringUnits+' string units');
  this.rows++;this.cells+=cellsHere;this.units+=u;
  if(this.mode==='count'){
   if(!this.previewFull&&this.preview.length<PREVIEW_LIMITS.rows&&this.previewCells+r.length<=PREVIEW_LIMITS.cells&&this.previewUnits+u<=PREVIEW_LIMITS.units){this.preview.push(r);this.previewCells+=r.length;this.previewUnits+=u;}
   else this.previewFull=true;
  }else this.emit(r,false);
 }
}
// Streaming core used by read(), discover() and the clipboard functions.
// mode: 'error' | 'pad' (read with that ragged policy) or 'count' (discover).
function createCore(o,mode,emit,{text=false}={}){
 const decoder=text?null:createTextDecoder({encoding:o.encoding});
 let tokenizer=null,pending='',detection=null,delimiter=o.delimiter??(o.format==='tsv'?'\t':undefined);
 const asm=new Assembler(o,mode,emit);
 const begin=(sample,complete)=>{
  if(delimiter===undefined){detection=detectDelimiter(sample,{complete});delimiter=detection.delimiter;}
  tokenizer=new Tokenizer({delimiter,trimWhitespace:o.trimWhitespace,blankLines:o.blankLines,fieldUnits:o.limits.fieldUnits,columns:o.limits.columns},(f,row,line)=>asm.record(f,row,line));
 };
 const feed=(s,final)=>{
  if(tokenizer){if(s)tokenizer.push(s);return;}
  pending+=s;
  if(delimiter!==undefined||pending.length>=DETECTION_UNITS||final){const p=pending;pending='';begin(p,final);tokenizer.push(p);}
 };
 return {
  bytes(u8){feed(decoder.decode(u8),false);},
  text(s){feed(s,false);},
  end(){
   if(decoder)feed(decoder.finish(),true);else feed('',true);
   tokenizer.end();
   if(asm.width===undefined)invalid('The text source contains no records');
   return {
    headers:asm.headers,columns:asm.width,rows:asm.rows,
    diagnostics:Object.freeze({
     encoding:decoder?decoder.encoding:null,bom:decoder?decoder.bom:null,delimiter,delimiterSource:o.delimiter!==undefined?'explicit':detection?'detected':'format-default',delimiterDetection:detection,
     hasHeaders:o.hasHeaders,records:tokenizer.records,rows:asm.rows,columns:asm.width,maxFieldCount:asm.maxFields,cells:asm.cells,stringUnits:asm.units,
     raggedRows:Object.freeze({short:asm.short,long:asm.long,padded:asm.padded,trimmedEmpty:asm.trimmed,firstRow:asm.firstRagged}),
     blankLines:tokenizer.blank,blankLinesAsMissing:asm.blankAsMissing??0,trailingBlankLines:asm.pendingBlank??0,skippedBlankLines:asm.skippedBlank??0,lineEndings:Object.freeze({...tokenizer.endings}),finalNewline:tokenizer.finalNewline,
     emptyHeaderIndices:Object.freeze(asm.emptyHeaders),duplicateHeaderIndices:Object.freeze(asm.duplicateHeaders),trimWhitespace:o.trimWhitespace,raggedPolicy:mode==='count'?'report':mode
    })
   };
  },
  asm
 };
}
function checkBlob(blob){
 if(!blob||typeof blob.slice!=='function'||!Number.isSafeInteger(blob.size))config('Blob source required');
 if(blob.size>MAX_SOURCE_BYTES)limit('Source exceeds '+MAX_SOURCE_BYTES+' bytes');
}
async function pump(blob,core,{signal,onProgress,sliceBytes=SLICE_BYTES},afterSlice){
 if(!Number.isSafeInteger(sliceBytes)||sliceBytes<1||sliceBytes>SLICE_BYTES)config('Invalid slice size');
 aborted(signal);
 for(let offset=0;offset<blob.size;){
  const end=Math.min(blob.size,offset+sliceBytes);
  const bytes=new Uint8Array(await blob.slice(offset,end).arrayBuffer());aborted(signal);
  if(bytes.length!==end-offset)invalid('Source size changed during read');
  core.bytes(bytes);offset=end;
  await afterSlice?.();
  onProgress?.(offset);
  await yieldToEventLoop();aborted(signal);
 }
 if(blob.size===0)onProgress?.(0);
 const result=core.end();await afterSlice?.();aborted(signal);return result;
}
const locationFor=format=>Object.freeze({id:'file',kind:'file',label:format==='tsv'?'TSV file':'CSV file'});
function previewOf(core,result){
 const a=core.asm;
 return Object.freeze({headers:result.headers,rows:Object.freeze(a.preview),rowCount:result.rows,columnCount:result.columns,truncated:a.preview.length<result.rows});
}
// discover(blob,{format,delimiter?,encoding?,hasHeaders=true,trimWhitespace?,blankLines?,limits?},{signal,onProgress})
// Full counting pass; ragged rows are counted (not fatal) so the wizard can
// show them. Malformed quoting, encoding errors and limits are fatal.
export async function discover(blob,options={},{signal,onProgress,sliceBytes}={}){
 checkBlob(blob);const o=checkOptions(options);
 const core=createCore(o,'count',()=>{});
 const result=await pump(blob,core,{signal,onProgress,sliceBytes});
 return Object.freeze({format:o.format,locations:Object.freeze([locationFor(o.format)]),previews:Object.freeze({file:previewOf(core,result)}),diagnostics:result.diagnostics});
}
// read(blob,{format?,delimiter?,encoding?,hasHeaders,raggedRows?,trimWhitespace?,blankLines?,limits?},
//      {signal,onProgress,onRow,onStart,sliceBytes}) → {rows,columns,headers,diagnostics[,data]}
// onStart({headers,columns}) and every onRow(cells) are awaited in order, and
// the signal is re-checked after each. Without onRow, rows are returned in data.
export async function read(blob,request={},{signal,onProgress,onRow,onStart,sliceBytes}={}){
 checkBlob(blob);const o=checkOptions(request,{requireHeaders:true});
 if(onRow!==undefined&&typeof onRow!=='function'||onStart!==undefined&&typeof onStart!=='function')config('Invalid row callback');
 const queue=[],data=onRow?null:[];let started=false,startQueued=false,core;
 core=createCore(o,o.raggedRows,(row,isStart)=>{if(isStart)startQueued=true;else queue.push(row);});
 const drain=async()=>{
  if(startQueued&&!started){started=true;await onStart?.({headers:core.asm.headers,columns:core.asm.width});aborted(signal);}
  for(let i=0;i<queue.length;i++){
   const row=queue[i];queue[i]=undefined;
   if(onRow){await onRow(row);aborted(signal);}else data.push(row);
  }
  queue.length=0;
 };
 const result=await pump(blob,core,{signal,onProgress,sliceBytes},drain);
 const out={rows:result.rows,columns:result.columns,headers:result.headers,diagnostics:result.diagnostics};
 if(data)out.data=data;
 return Object.freeze(out);
}
// createDelimitedStream(request,{onRow,onStart}) → {write(Uint8Array), end()→result}
// Synchronous byte-level streaming with read() semantics, for callers that own
// chunking (and for chunk-boundary tests). Callbacks are called synchronously.
export function createDelimitedStream(request={},{onRow,onStart}={}){
 const o=checkOptions(request,{requireHeaders:true});
 if(onRow!==undefined&&typeof onRow!=='function'||onStart!==undefined&&typeof onStart!=='function')config('Invalid row callback');
 const data=onRow?null:[];
 const core=createCore(o,o.raggedRows,(row,isStart,asm)=>{if(isStart)onStart?.({headers:asm.headers,columns:asm.width});else if(onRow)onRow(row);else data.push(row);});
 return Object.freeze({
  write(bytes){if(!(bytes instanceof Uint8Array))config('Bytes required');core.bytes(bytes);},
  end(){const r=core.end();const out={rows:r.rows,columns:r.columns,headers:r.headers,diagnostics:r.diagnostics};if(data)out.data=data;return Object.freeze(out);}
 });
}
function checkText(text){
 if(typeof text!=='string')config('Clipboard text required');
 if(text.length>MAX_CLIPBOARD_UNITS)limit('Clipboard text exceeds '+MAX_CLIPBOARD_UNITS+' characters');
 const nul=text.indexOf('\u0000');if(nul>=0)invalid('NUL character at text position '+(nul+1));
 if(!text.isWellFormed())invalid('Clipboard text contains an unpaired surrogate');
 const bom=text.charCodeAt(0)===0xfeff;
 return {body:bom?text.slice(1):text,bom};
}
function textRun(text,o,mode,emit){
 const {body,bom}=checkText(text);
 const core=createCore(o,mode,emit,{text:true});
 core.text(body);const result=core.end();
 return {core,result:{...result,diagnostics:Object.freeze({...result.diagnostics,bom:bom?'U+FEFF':null,source:'clipboard'})}};
}
// parseDelimitedText(text,{delimiter?,hasHeaders,raggedRows?,trimWhitespace?,blankLines?,limits?,onRow?,onStart?})
// Synchronous clipboard parse with the same state machine and policies. A
// leading U+FEFF is removed and reported. Without onRow, rows are returned in data.
export function parseDelimitedText(text,options={}){
 const {onRow,onStart,...rest}=options??{};
 if(onRow!==undefined&&typeof onRow!=='function'||onStart!==undefined&&typeof onStart!=='function')config('Invalid row callback');
 const o=checkOptions(rest,{text:true,requireHeaders:true});
 const data=onRow?null:[];
 const {result}=textRun(text,o,o.raggedRows,(row,isStart,asm)=>{if(isStart)onStart?.({headers:asm.headers,columns:asm.width});else if(onRow)onRow(row);else data.push(row);});
 const out={rows:result.rows,columns:result.columns,headers:result.headers,diagnostics:result.diagnostics};
 if(data)out.data=data;
 return Object.freeze(out);
}
// describeDelimitedText(text,options): discover() equivalent for clipboard text.
export function describeDelimitedText(text,options={}){
 const o=checkOptions(options,{text:true});
 const {core,result}=textRun(text,o,'count',()=>{});
 return Object.freeze({format:'clipboard',locations:Object.freeze([Object.freeze({id:'clipboard',kind:'clipboard',label:'Clipboard text'})]),previews:Object.freeze({clipboard:previewOf(core,result)}),diagnostics:result.diagnostics});
}
const bind=format=>Object.freeze({format,discover:(blob,options={},hooks)=>discover(blob,{...options,format},hooks),read:(blob,request={},hooks)=>read(blob,{...request,format},hooks)});
export const csvAdapter=bind('csv'),tsvAdapter=bind('tsv');
