// Packs a few text files into one ZIP, without compression. The same files always give the same bytes.
import {refuse} from '../contracts/base.mjs';

const TABLE=Uint32Array.from({length:256},(_,byte)=>{let value=byte;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
const crc32=bytes=>{let value=0xffffffff;for(const byte of bytes)value=TABLE[(value^byte)&255]^(value>>>8);return (value^0xffffffff)>>>0;};
/** 1 January 1980, the earliest date that a ZIP can hold. */
const DATE=0x21;
function record(size,fields){const view=new DataView(new ArrayBuffer(size));for(const [at,width,value] of fields)view[width===4?'setUint32':'setUint16'](at,value,true);return new Uint8Array(view.buffer);}
/** `files` is a list of {name, text}. A name is one plain file name inside `folder`, so nothing can be written elsewhere when it is unpacked. */
export function zipFiles(files,folder){
 if([folder,...files.map(file=>file.name)].some(name=>!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(name)||name.includes('..')))refuse('invalid','A file name in the ZIP is not allowed');
 if(new Set(files.map(file=>file.name)).size!==files.length)refuse('invalid','Two files in the ZIP share a name');
 const encoder=new TextEncoder(),parts=[],central=[];let offset=0;
 for(const {name,text} of files){
  const path=encoder.encode(`${folder}/${name}`),data=encoder.encode(text),sum=crc32(data);
  parts.push(record(30,[[0,4,0x04034b50],[4,2,20],[6,2,0x800],[12,2,DATE],[14,4,sum],[18,4,data.length],[22,4,data.length],[26,2,path.length]]),path,data);
  central.push(record(46,[[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[14,2,DATE],[16,4,sum],[20,4,data.length],[24,4,data.length],[28,2,path.length],[42,4,offset]]),path);
  offset+=30+path.length+data.length;
 }
 const size=central.reduce((total,part)=>total+part.length,0),all=[...parts,...central,record(22,[[0,4,0x06054b50],[8,2,files.length],[10,2,files.length],[12,4,size],[16,4,offset]])],bytes=new Uint8Array(offset+size+22);
 let at=0;for(const part of all){bytes.set(part,at);at+=part.length;}
 return bytes;
}
