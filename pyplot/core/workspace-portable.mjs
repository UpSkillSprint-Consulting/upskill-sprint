import {DataError} from './data-error.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

export const WORKSPACE_MEDIA_TYPE='application/vnd.pyplot.workspace';
export const WORKSPACE_MAX_BYTES=160*1024*1024;
const MAGIC='PYPLOTWS1\n',MAX_MANIFEST=24*1024*1024,MAX_FRAME=4*1024*1024,MAX_FRAMES=120000;
const HEADER=MAGIC.length+4+32,LEGACY_SCHEMA=2,SCHEMA=3;
const SIZE=new Map([[Uint8Array,'u8'],[Uint32Array,'u32'],[Float64Array,'f64']]);
const TYPES={u8:Uint8Array,u32:Uint32Array,f64:Float64Array};
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const LITTLE_ENDIAN=new Uint8Array(new Uint16Array([1]).buffer)[0]===1;
const unsafe=new Set(['__proto__','prototype','constructor']);
const fail=(code,message)=>{throw new DataError(code,message);};
const invalid=()=>fail('INVALID_WORKSPACE_PAYLOAD','Workspace file failed validation');
async function readRestoreBytes(blob,start,end){
 try{return new Uint8Array(await blob.slice(start,end).arrayBuffer());}
 catch(error){
  if(error instanceof RangeError)fail('WORKSPACE_RESOURCE_LIMIT','Temporary memory is insufficient to open this workspace. Close other tabs or choose a smaller workspace and try again.');
  throw error;
 }
}
const equal=(a,b)=>a.length===b.length&&a.every((value,i)=>value===b[i]);
const digest=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
const hex=bytes=>Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
const record=value=>value&&Object.getPrototypeOf(value)===Object.prototype;
const exact=(object,allowed)=>record(object)&&Object.keys(object).every(key=>allowed.includes(key));
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const maxInteger=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
const textId=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
function flip(bytes,width){
 for(let offset=0;offset<bytes.length;offset+=width)
  for(let i=0;i<width/2;i++)[bytes[offset+i],bytes[offset+width-i-1]]=[bytes[offset+width-i-1],bytes[offset+i]];
}
export function persistenceCheckpoint(signal){
 let last=-Infinity;
 return async(force=false)=>{
  if(signal?.aborted)fail('ABORTED','Workspace persistence cancelled');
  if(force||performance.now()-last>8){
   await yieldToEventLoop();last=performance.now();
   if(signal?.aborted)fail('ABORTED','Workspace persistence cancelled');
  }
 };
}
function checkDescriptor(frame){
 if(!exact(frame,['kind','size','sha256'])||!Object.hasOwn(TYPES,frame.kind)||!maxInteger(frame.size,MAX_FRAME)||
    frame.size%TYPES[frame.kind].BYTES_PER_ELEMENT||!validHash(frame.sha256))invalid();
}
function validateEnvelope(parsed){
 if(!record(parsed)||!Number.isSafeInteger(parsed.version))invalid();
 if(parsed.version>SCHEMA||parsed.version<1)fail('UNSUPPORTED_WORKSPACE_VERSION','This workspace version cannot be opened by this release');
 if(parsed.version===1){
  if(!exact(parsed,['version','kind','datasetGraph','configuration','frames']))invalid();
  parsed={version:LEGACY_SCHEMA,mode:parsed.kind,datasetGraph:parsed.datasetGraph,configuration:parsed.configuration,frames:parsed.frames,
   dependencies:[]};
 }
 if(!exact(parsed,['version','mode','datasetGraph','configuration','frames','dependencies'])||
    !['complete','configuration','selected'].includes(parsed.mode)||!record(parsed.configuration)||
    !Array.isArray(parsed.dependencies)||parsed.dependencies.length>96||!Array.isArray(parsed.frames)||parsed.frames.length>MAX_FRAMES)
  invalid();
 for(const pin of parsed.dependencies){
  if(!exact(pin,['datasetId','version'])||!textId(pin.datasetId)||!Number.isSafeInteger(pin.version)||pin.version<1)invalid();
 }
 if(parsed.mode==='configuration'?parsed.datasetGraph!==null||parsed.frames.length:!record(parsed.datasetGraph))invalid();
 if(parsed.version<SCHEMA&&includesWorksheetStructure(parsed.datasetGraph))invalid();
 for(const frame of parsed.frames)checkDescriptor(frame);
 return parsed;
}
export function includesWorksheetStructure(datasetGraph){
 return Array.isArray(datasetGraph?.datasets)&&datasetGraph.datasets.some(dataset=>
  Array.isArray(dataset?.versions)&&dataset.versions.some(version=>record(version)&&Object.hasOwn(version,'structure')));
}
function inspectTree(root){
 const stack=[[root,0]];let nodes=0;
 while(stack.length){
  const [value,depth]=stack.pop();
  if(++nodes>7_000_000||depth>45)invalid();
  if(value===null||['string','boolean'].includes(typeof value))continue;
  if(typeof value==='number'){if(!Number.isFinite(value))invalid();continue;}
  if(Array.isArray(value)){for(const item of value)stack.push([item,depth+1]);continue;}
  if(!record(value))invalid();
  for(const [key,item] of Object.entries(value)){
   if(unsafe.has(key))invalid();
   stack.push([item,depth+1]);
  }
 }
}
function decodeFrames(root,frames){
 if(root===null||typeof root!=='object')return root;
 if(Array.isArray(root))return root.map(item=>decodeFrames(item,frames));
 if(Object.hasOwn(root,'$pyplot')){
  if(root.$pyplot==='negative-zero'&&Object.keys(root).length===1)return -0;
  if(root.$pyplot==='frame'&&Object.keys(root).length===2&&maxInteger(root.index,frames.length-1))return frames[root.index];
  invalid();
 }
 for(const [key,value] of Object.entries(root))root[key]=decodeFrames(value,frames);
 return root;
}
export async function serializeWorkspace({mode,datasetGraph,configuration,dependencies=[]},{signal,onProgress}={}){
 const checkpoint=persistenceCheckpoint(signal);
 await checkpoint(true);
 const frames=[],views=[],references=new Map();
 const wrap=(_key,value)=>{
  if(Object.is(value,-0))return {$pyplot:'negative-zero'};
  const kind=ArrayBuffer.isView(value)?SIZE.get(value.constructor):undefined;
  if(!kind)return value;
  if(value.byteLength>MAX_FRAME||views.length>=MAX_FRAMES)fail('WORKSPACE_RESOURCE_LIMIT','Workspace binary frame limit exceeded');
  if(!references.has(value))references.set(value,views.push({kind,value})-1);
  return {$pyplot:'frame',index:references.get(value)};
 };
 // Avoid ever materializing a whole-workspace ArrayBuffer on the UI thread.
 const graphText=JSON.stringify({datasetGraph,configuration,dependencies},wrap),parts=[];
 let total=HEADER+encoder.encode(graphText).byteLength;
 if(total>WORKSPACE_MAX_BYTES||total-HEADER>MAX_MANIFEST)fail('WORKSPACE_RESOURCE_LIMIT','Workspace manifest exceeds its size limit');
 for(const [index,frame] of views.entries()){
  const {value,kind}=frame,source=new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
  const bytes=LITTLE_ENDIAN||kind==='u8'?source:source.slice();
  if(bytes!==source)flip(bytes,value.BYTES_PER_ELEMENT);
  total+=bytes.byteLength;
  if(total>WORKSPACE_MAX_BYTES)fail('WORKSPACE_RESOURCE_LIMIT','Workspace snapshot exceeds its size limit');
  frames.push({kind,size:bytes.byteLength,sha256:hex(await digest(bytes))});
  parts.push(bytes);
  if((index&15)===0){onProgress?.(index+1,views.length+1);await checkpoint();}
 }
 const version=includesWorksheetStructure(datasetGraph)?SCHEMA:LEGACY_SCHEMA;
 const manifest=encoder.encode('{"version":'+version+',"mode":'+JSON.stringify(mode)+',"frames":'+JSON.stringify(frames)+','+graphText.slice(1));
 if(manifest.length>MAX_MANIFEST||HEADER+manifest.length+parts.reduce((n,x)=>n+x.byteLength,0)>WORKSPACE_MAX_BYTES)
  fail('WORKSPACE_RESOURCE_LIMIT','Workspace snapshot exceeds its size limit');
 const hash=await digest(manifest),header=new Uint8Array(HEADER);
 header.set(encoder.encode(MAGIC));new DataView(header.buffer).setUint32(MAGIC.length,manifest.length);
 header.set(hash,MAGIC.length+4);
 await checkpoint();
 const blob=new Blob([header,manifest,...parts],{type:WORKSPACE_MEDIA_TYPE});
 onProgress?.(views.length+1,views.length+1);
 return {blob,fingerprint:hex(hash)};
}

export async function deserializeWorkspace(blob,{signal,onProgress}={}){
 if(!(blob instanceof Blob)||blob.size<HEADER||blob.size>WORKSPACE_MAX_BYTES)
  fail('INVALID_WORKSPACE_FILE','Choose a bounded PyPlot workspace file');
 const checkpoint=persistenceCheckpoint(signal);
 await checkpoint(true);
 const header=await readRestoreBytes(blob,0,HEADER);
 if(!equal(header.subarray(0,MAGIC.length),encoder.encode(MAGIC)))invalid();
 const length=new DataView(header.buffer).getUint32(MAGIC.length);
 if(!length||length>MAX_MANIFEST||HEADER+length>blob.size)invalid();
 const manifest=await readRestoreBytes(blob,HEADER,HEADER+length);
 const hash=await digest(manifest);
 if(!equal(hash,header.subarray(MAGIC.length+4)))fail('CORRUPT_WORKSPACE','Workspace manifest integrity check failed');
 let env;
 try{env=JSON.parse(decoder.decode(manifest));}catch{invalid();}
 inspectTree(env);env=validateEnvelope(env);
 if(HEADER+length+env.frames.reduce((n,frame)=>n+frame.size,0)!==blob.size)invalid();
 const frames=[];let offset=HEADER+length,lastProgress=performance.now();
 onProgress?.(offset,blob.size);
 await checkpoint();
 for(const [i,frame] of env.frames.entries()){
  const bytes=await readRestoreBytes(blob,offset,offset+frame.size);
  if(hex(await digest(bytes))!==frame.sha256)fail('CORRUPT_WORKSPACE','Workspace data integrity check failed');
  const Ctor=TYPES[frame.kind];
  if(!LITTLE_ENDIAN&&Ctor.BYTES_PER_ELEMENT>1)flip(bytes,Ctor.BYTES_PER_ELEMENT);
  frames.push(new Ctor(bytes.buffer));offset+=frame.size;
  if((i&7)===0){
   if(performance.now()-lastProgress>200){onProgress?.(offset,blob.size);lastProgress=performance.now();}
   await checkpoint();
  }
 }
 await checkpoint();
 return {version:env.version,mode:env.mode,datasetGraph:decodeFrames(env.datasetGraph,frames),
  configuration:decodeFrames(env.configuration,[]),dependencies:env.dependencies,fingerprint:hex(hash)};
}
