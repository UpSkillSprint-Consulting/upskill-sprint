import {DataError} from './dataset.mjs';
import {inflateRawBounded} from './deflate-bounded.mjs';
import {constrainArchive} from './ingestion-policy.mjs';
// Production-facing entry; low-level inspectZip remains available for stress tests.
export async function inspectBoundedZip(blob,options){return inspectZip(blob,constrainArchive(options));}
const fail=m=>{throw new DataError('INVALID_ZIP',m);};
const bounded=(n,label)=>{if(!Number.isSafeInteger(n)||n<1)fail('Invalid '+label);return n;};
const decode=new TextDecoder('utf-8',{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crcUpdate(crc,bytes){for(const b of bytes)crc=crcTable[(crc^b)&255]^(crc>>>8);return crc>>>0;}
function nameOf(bytes,utf8){if(!utf8&&bytes.some(n=>n>127))fail('Unsupported ZIP filename encoding');let n;try{n=decode.decode(bytes);}catch{fail('Invalid ZIP filename');}if(!n||n.length>4096||n.startsWith('/')||n.includes('\\')||n.includes(':')||n.includes('%')||/[\p{Cc}\p{Cf}]/u.test(n)||n.replace(/\/$/,'').split('/').some(c=>!c||c==='.'||c==='..'))fail('Unsafe ZIP path');return n;}
function extras(v,offset,length){const end=offset+length;while(offset<end){if(offset+4>end)fail('Truncated ZIP extra');const id=v.getUint16(offset,true),size=v.getUint16(offset+2,true);offset+=4;if(offset+size>end||id===1||id===0x7075||id===0x9901)fail('Unsupported ZIP extra');offset+=size;}}
const privateArchives=new WeakMap();
// Conservative OPC-compatible ZIP subset: single disk, no ZIP64, encryption,
// links, alternate names, overlap or hidden bytes. Data descriptors are supported
// with and without signature. No filesystem extraction.
export async function inspectZip(blob,{maxSourceBytes,maxExpandedBytes,maxEntries,maxEntryRatio,ratioMinBytes=1048576,signal}={}){
 for(const [k,v] of Object.entries({maxSourceBytes,maxExpandedBytes,maxEntries,maxEntryRatio,ratioMinBytes}))bounded(v,k);
 const abort=()=>{if(signal?.aborted)throw new DataError('ABORTED','ZIP inspection cancelled');};abort();
 if(!(blob instanceof Blob)||blob.size<22||blob.size>maxSourceBytes)fail('ZIP source size');
 const raw=new Uint8Array(await blob.arrayBuffer());abort();const v=new DataView(raw.buffer);
 const u16=o=>v.getUint16(o,true),u32=o=>v.getUint32(o,true);
 let e=-1;for(let i=raw.length-22;i>=Math.max(0,raw.length-65557);i--)if(u32(i)===0x06054b50&&i+22+u16(i+20)===raw.length){e=i;break;}
 if(e<0||u16(e+4)||u16(e+6)||u16(e+8)!==u16(e+10))fail('Invalid or multi-disk ZIP');
 const count=u16(e+10),size=u32(e+12),start=u32(e+16);
 if(!count||count===65535||count>maxEntries||start+size!==e)fail('Invalid central directory');
 const entries=[],seen=new Set(),ranges=[];let expanded=0,pos=start;
 for(let i=0;i<count;i++){
  abort();if(pos+46>e||u32(pos)!==0x02014b50)fail('Invalid central entry');
  const version=u16(pos+6),flags=u16(pos+8),method=u16(pos+10),crc=u32(pos+16),compressed=u32(pos+20),length=u32(pos+24),nl=u16(pos+28),xl=u16(pos+30),cl=u16(pos+32),disk=u16(pos+34),attr=u32(pos+38),offset=u32(pos+42),next=pos+46+nl+xl+cl;
  const requiredVersion=method===8||flags&8?20:10;
  if(next>e||disk||version<requiredVersion||version>20||flags&~0x080e||![0,8].includes(method)||[compressed,length,offset].includes(0xffffffff)||method===0&&(compressed!==length||flags&6))fail('Unsupported ZIP entry');
  const type=(attr>>>16)&0xf000;if(type&&![0x8000,0x4000].includes(type))fail('ZIP links or special entries forbidden');
  const name=nameOf(raw.subarray(pos+46,pos+46+nl),flags&0x800),key=name.replace(/\/$/,'').normalize('NFC').toUpperCase();
  if(seen.has(key)||type===0x4000&&!name.endsWith('/')||name.endsWith('/')&&(length||compressed))fail('Duplicate or invalid ZIP path');seen.add(key);
  extras(v,pos+46+nl,xl);expanded+=length;
  if(expanded>maxExpandedBytes||length>=ratioMinBytes&&length>compressed*maxEntryRatio)fail('ZIP expansion limit');
  if(offset+30>start||u32(offset)!==0x04034b50||u16(offset+4)!==version||u16(offset+6)!==flags||u16(offset+8)!==method)fail('Invalid local entry');
  const ln=u16(offset+26),lx=u16(offset+28),data=offset+30+ln+lx,end=data+compressed;
  if(end>start||ln!==nl||raw.subarray(offset+30,offset+30+ln).some((b,j)=>b!==raw[pos+46+j]))fail('Local ZIP name or bounds mismatch');extras(v,offset+30+ln,lx);
  let finish=end;
  if(flags&8){
   for(const [at,want] of [[offset+14,crc],[offset+18,compressed],[offset+22,length]])if(u32(at)!==0&&u32(at)!==want)fail('Local ZIP descriptor mismatch');
   const matches=o=>o+12<=start&&u32(o)===crc&&u32(o+4)===compressed&&u32(o+8)===length;
   if(end+16<=start&&u32(end)===0x08074b50&&matches(end+4))finish=end+16;else if(matches(end))finish=end+12;else fail('ZIP data descriptor mismatch');
  }else if(u32(offset+14)!==crc||u32(offset+18)!==compressed||u32(offset+22)!==length)fail('Local ZIP size or CRC mismatch');
  ranges.push([offset,finish]);entries.push(Object.freeze({name,method,crc,compressedBytes:compressed,expandedBytes:length,offset:data}));pos=next;
 }
 if(pos!==e)fail('Trailing central directory data');
 const files=new Set(entries.filter(x=>!x.name.endsWith('/')).map(x=>x.name.normalize('NFC').toUpperCase()));for(const entry of entries){const parts=entry.name.replace(/\/$/,'').normalize('NFC').toUpperCase().split('/');for(let j=1;j<parts.length;j++)if(files.has(parts.slice(0,j).join('/')))fail('ZIP file/directory collision');}
 ranges.sort((a,b)=>a[0]-b[0]);let end=0;for(const [a,b] of ranges){if(a!==end)fail('ZIP overlap or hidden data');end=b;}if(end!==start)fail('Hidden ZIP payload');
 const archive=Object.freeze({entries:Object.freeze(entries),expandedBytes:expanded});privateArchives.set(archive,{blob,used:new Set(),failed:false,deadline:null});return archive;
}
// Bound delivery to consumers even when native decompression emits huge chunks.
// Native browser allocation remains outside this bound; do not infer heap safety.
export const ZIP_DELIVERY_BYTES=65536;
// Pull-driven source slices avoid handing the native stream a whole large Blob.
// This bounds each input allocation, not native inflater output or queue size.
function zipInputStream(blob,offset,length,signal){
 let position=0,cancelled=false;
 return new ReadableStream({async pull(controller){
  if(cancelled)return;
  if(signal?.aborted)throw new DataError('ABORTED','ZIP input cancelled');
  if(position===length){controller.close();return;}
  const size=Math.min(ZIP_DELIVERY_BYTES,length-position);
  const bytes=new Uint8Array(await blob.slice(offset+position,offset+position+size).arrayBuffer());
  if(cancelled)return;
  if(signal?.aborted)throw new DataError('ABORTED','ZIP input cancelled');
  if(bytes.length!==size)fail('ZIP input size mismatch');
  position+=size;controller.enqueue(bytes);
 },cancel(){cancelled=true;}},{highWaterMark:0});
}
// CRC/size validation precedes successful return. Staged output must be discarded
// on any failure. Only one extraction per archive may be active at a time.
export async function readZipEntry(archive,entry,options){return readEntry(archive,entry,options,false);}
// Bounded-decoder route (owner-approved for qualification 2026-12-05; SEC-08):
// shares archive ownership, CRC and failure handling. Used by the xlsx adapter,
// which is reachable only when imports are enabled (production keeps them
// disabled pending independent security acceptance). Never choose this from
// untrusted archive metadata.
export async function readZipEntryCandidate(archive,entry,options){return readEntry(archive,entry,options,true);}
async function readEntry(archive,entry,{onChunk,signal}={},candidate){
 const state=privateArchives.get(archive);if(!state||state.failed||state.active||!archive.entries.includes(entry)||typeof onChunk!=='function'||state.used.has(entry))fail('Invalid, busy or consumed ZIP entry handle');
 state.used.add(entry);state.active=true;const {blob}=state;
 let reader,count=0,crc=0xffffffff;
 // A single wall-clock budget covers all reads on a candidate archive handle.
 if(candidate&&state.deadline===null)state.deadline=performance.now()+300000;
 const check=()=>{if(signal?.aborted)throw new DataError('ABORTED','ZIP extraction cancelled');if(state.deadline!==null&&performance.now()>=state.deadline)throw new DataError('TIMEOUT','ZIP candidate extraction deadline');};
 const abort=()=>reader?.cancel().catch(()=>{});
 try{
  check();
  if(candidate&&entry.method===8){
   const checkpoint=check;
   const input=new Uint8Array(await blob.slice(entry.offset,entry.offset+entry.compressedBytes).arrayBuffer());check();checkpoint();
   if(input.length!==entry.compressedBytes)fail('ZIP input size mismatch');
   let delivered=0;
   for(const chunk of inflateRawBounded(input,entry.expandedBytes,{signal,checkpoint,cooperative:true})){
    check();checkpoint();
    if(chunk===null){await new Promise(r=>setTimeout(r,0));check();checkpoint();continue;}
    count+=chunk.length;crc=crcUpdate(crc,chunk);await onChunk(chunk);check();checkpoint();
    if(++delivered%16===0){await new Promise(r=>setTimeout(r,0));check();checkpoint();}
   }
   if(count!==entry.expandedBytes||((crc^0xffffffff)>>>0)!==entry.crc)fail('ZIP size or CRC mismatch');
   check();checkpoint();return count;
  }
  let stream=zipInputStream(blob,entry.offset,entry.compressedBytes,signal);
  if(entry.method===8){try{stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));}catch{fail('Deflate unsupported');}}
  reader=stream.getReader();signal?.addEventListener('abort',abort,{once:true});
  while(true){
   check();let result;try{result=await reader.read();}catch(e){check();if(e instanceof DataError)throw e;fail('Invalid ZIP compressed stream');}const {done,value}=result;check();if(done)break;
   if(count+value.byteLength>entry.expandedBytes)fail('Actual ZIP expansion exceeded declaration');
   for(let offset=0;offset<value.byteLength;offset+=ZIP_DELIVERY_BYTES){
    check();const chunk=value.subarray(offset,offset+ZIP_DELIVERY_BYTES);
    count+=chunk.byteLength;crc=crcUpdate(crc,chunk);
    // Copy to prevent consumers retaining or modifying the native backing buffer.
    await onChunk(chunk.slice());check();
   }
  }
  if(count!==entry.expandedBytes||((crc^0xffffffff)>>>0)!==entry.crc)fail('ZIP size or CRC mismatch');
  check();return count;
 }catch(e){state.failed=true;throw e;}
 finally{signal?.removeEventListener('abort',abort);try{if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}}finally{state.active=false;}}
}
