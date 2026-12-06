// Streaming, bounded text decoding for Phase 1.3 text sources (CSV/TSV).
// Encoding is decided only by an explicit choice and/or a byte order mark;
// there is no guessing. UTF-8 and UTF-16 decode strictly (fatal); windows-1252
// maps every byte, so it never fails. NUL characters are rejected because a
// text source containing them is binary data or was decoded with the wrong
// encoding (for example UTF-16 without a BOM read as UTF-8).
import {DataError} from '../dataset.mjs';
export const TEXT_ENCODINGS=Object.freeze(['utf-8','utf-16le','utf-16be','windows-1252']);
export const DEFAULT_TEXT_ENCODING='utf-8';
const invalid=m=>{throw new DataError('INVALID_SOURCE_DATA',m);};
// Returns {encoding,length} for a UTF-8/UTF-16 BOM at the start of bytes, else null.
// Callers must supply at least 3 bytes unless the source is shorter.
export function detectBom(bytes){
 if(bytes.length>=3&&bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)return {encoding:'utf-8',length:3};
 if(bytes.length>=2&&bytes[0]===0xff&&bytes[1]===0xfe)return {encoding:'utf-16le',length:2};
 if(bytes.length>=2&&bytes[0]===0xfe&&bytes[1]===0xff)return {encoding:'utf-16be',length:2};
 return null;
}
// createTextDecoder({encoding}) → {decode(Uint8Array)→string, finish()→string,
// encoding, bom, bytes, units}. Chunks may split multibyte sequences and
// surrogate pairs anywhere. Any error leaves the decoder permanently failed.
export function createTextDecoder({encoding}={}){
 if(encoding!==undefined&&!TEXT_ENCODINGS.includes(encoding))throw new DataError('INVALID_CONFIGURATION','Unsupported text encoding');
 let head=new Uint8Array(0),decoder=null,state={encoding:encoding??DEFAULT_TEXT_ENCODING,bom:null,bytes:0,units:0},done=false,failed=false;
 const start=final=>{
  const bom=detectBom(head);
  if(bom){if(encoding!==undefined&&encoding!==bom.encoding)invalid('Byte order mark ('+bom.encoding+') conflicts with the selected encoding ('+encoding+')');state.encoding=bom.encoding;state.bom=bom.encoding;}
  try{decoder=new TextDecoder(state.encoding,{fatal:true,ignoreBOM:true});}catch{throw new DataError('UNSUPPORTED_SOURCE','Text encoding unavailable in this runtime');}
  const rest=bom?head.subarray(bom.length):head;head=null;
  return run(rest,!final);
 };
 const run=(bytes,stream)=>{
  let text;
  try{text=decoder.decode(bytes,{stream});}catch{invalid('Invalid '+state.encoding.toUpperCase()+' byte sequence near byte '+(state.bytes+1));}
  const nul=text.indexOf('\u0000');
  if(nul>=0)invalid('NUL character at text position '+(state.units+nul+1)+': binary data or wrong encoding');
  state.units+=text.length;return text;
 };
 const guard=f=>(...a)=>{if(failed||done)throw new DataError('INVALID_SOURCE_DATA','Text decoder is closed');try{return f(...a);}catch(e){failed=true;throw e;}};
 return {
  decode:guard(bytes=>{
   if(!(bytes instanceof Uint8Array))throw new DataError('INVALID_SOURCE_DATA','Text chunk must be bytes');
   let out;
   if(decoder)out=run(bytes,true);
   else{const merged=new Uint8Array(head.length+bytes.length);merged.set(head);merged.set(bytes,head.length);head=merged;out=head.length>=3?start(false):'';}
   state.bytes+=bytes.length;return out;
  }),
  finish:guard(()=>{const out=decoder?run(new Uint8Array(0),false):start(true);done=true;return out;}),
  get encoding(){return state.encoding;},get bom(){return state.bom;},get bytes(){return state.bytes;},get units(){return state.units;}
 };
}
// Convenience: decode a complete byte array.
export function decodeText(bytes,options){const d=createTextDecoder(options);const text=d.decode(bytes)+d.finish();return {text,encoding:d.encoding,bom:d.bom};}
