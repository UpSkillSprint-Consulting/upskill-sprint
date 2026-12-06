// RFC 1951 raw DEFLATE candidate. No native decompression or third-party code.
// Fixed 32 KiB history, 64 KiB output and bounded Huffman tables. Input is a
// caller-owned byte array; ZIP source policy bounds its allocation separately.
// SEC-08: the owner approved this optimized bounded decoder for qualification on
// 2026-12-05 (Phase 1.3 mandate), subject to independent security acceptance.
// Production use stays behind the import activation gate until that acceptance.
import {DataError} from './dataset.mjs';
const fail=m=>{throw new DataError('INVALID_ZIP','DEFLATE: '+m);};
const LB=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
const LE=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
const DB=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
const DE=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
const ORDER=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
// DZ-01: table-building work per block is bounded. Codes of up to FAST bits
// are decoded from a lookup table of at most 2^FAST entries (Kraft's
// inequality bounds the fill to that size); longer codes use canonical
// bit-by-bit decoding over a count/symbol list (as in zlib's puff). A flood of
// dynamic headers therefore costs O(2^FAST + symbols) per block instead of
// O(2^15), and decoding results are unchanged.
// Eight root bits keep dynamic-block construction cheap under hostile header
// floods while retaining a direct path for the most common literal codes.
const FAST=8;
function tree(lengths,kind){
 const counts=new Uint16Array(16);let max=0;
 for(const n of lengths){if(n>15)fail('code length');if(n){counts[n]++;max=Math.max(max,n);}}
 if(!max){if(kind==='distance')return null;fail('empty tree');}
 let left=1;for(let i=1;i<=15;i++){left=left*2-counts[i];if(left<0)fail('oversubscribed tree');}
 if(left&&!(kind!=='code'&&max===1&&counts[1]===1))fail('incomplete tree');
 const next=new Uint16Array(16);let code=0;
 for(let i=1;i<=15;i++){code=(code+counts[i-1])*2;next[i]=code;}
 // Canonical order: symbols sorted by code length, then by symbol value.
 const offs=new Uint16Array(17);for(let i=1;i<=15;i++)offs[i+1]=offs[i]+counts[i];
 const symbols=new Uint16Array(offs[16]),fill=offs.slice();
 const bitsFast=Math.min(max,FAST);
 // 288 symbols x 16 fit in a signed 16-bit lookup entry; -1 means "longer
 // code or invalid", resolved by the canonical path.
 const table=new Int16Array(1<<bitsFast);table.fill(-1);
 for(let s=0;s<lengths.length;s++){
  const n=lengths[s];if(!n)continue;symbols[fill[n]++]=s;
  let x=next[n]++;if(n>bitsFast)continue;let rev=0;
  for(let i=0;i<n;i++){rev=(rev<<1)|(x&1);x>>>=1;}
  for(let i=rev;i<table.length;i+=1<<n)table[i]=(s<<4)|n;
 }
 return {table,max,counts,symbols};
}
const fixedLit=tree(Uint8Array.from({length:288},(_,i)=>i<144?8:i<256?9:i<280?7:8),'literal');
const fixedDist=tree(new Uint8Array(32).fill(5),'distance');
export function* inflateRawBounded(input,expected,{signal,maxBlocks=1000000,checkpoint,cooperative=false}={}){
 if(!(input instanceof Uint8Array)||!Number.isSafeInteger(expected)||expected<0||!Number.isSafeInteger(maxBlocks)||maxBlocks<1||maxBlocks>1000000||typeof cooperative!=='boolean'||(checkpoint!==undefined&&typeof checkpoint!=='function'))fail('invalid input');
 let pos=0,bits=0,held=0,total=0,used=0,head=0;
 const history=new Uint8Array(32768);let output=new Uint8Array(65536);
 const check=()=>{if(signal?.aborted)throw new DataError('ABORTED','DEFLATE cancelled');checkpoint?.();};
 function fill(n){while(held<n&&pos<input.length){bits|=input[pos++]<<held;held+=8;}}
 function take(n){fill(n);if(held<n)fail('truncated stream');const v=bits&((1<<n)-1);bits>>>=n;held-=n;return v;}
 function symbol(t){
  if(!t)fail('missing distance tree');fill(t.max);
  const v=t.table[bits&(t.table.length-1)];
  if(v>=0){if((v&15)>held)fail('invalid or truncated code');bits>>>=v&15;held-=v&15;return v>>>4;}
  // Canonical decoding for codes longer than the fast table (DZ-01).
  let code=0,first=0,index=0;
  for(let len=1;len<=t.max;len++){
   if(len>held)fail('invalid or truncated code');
   code|=(bits>>>(len-1))&1;const count=t.counts[len];
   if(code-first<count){bits>>>=len;held-=len;return t.symbols[index+code-first];}
   index+=count;first=(first+count)<<1;code<<=1;
  }
  fail('invalid or truncated code');
 }
 function put(v){if(total>=expected)fail('actual expansion exceeded declaration');history[head]=v;head=(head+1)&32767;output[used++]=v;total++;}
 function dynamic(){
  const nl=take(5)+257,nd=take(5)+1,nc=take(4)+4;
  // DZ-02: RFC 1951 defines 30 distance codes; HDIST > 29 is rejected as by zlib.
  if(nl>286||nd>30)fail('invalid tree counts');
  const cl=new Uint8Array(19);for(let i=0;i<nc;i++)cl[ORDER[i]]=take(3);
  const ct=tree(cl,'code'),lens=new Uint8Array(nl+nd);let i=0;
  while(i<lens.length){const s=symbol(ct);if(s<16){lens[i++]=s;continue;}
   let n,v=0;if(s===16){if(!i)fail('repeat without previous code');n=take(2)+3;v=lens[i-1];}
   else if(s===17)n=take(3)+3;else if(s===18)n=take(7)+11;else fail('bad repeat');
   if(i+n>lens.length)fail('code repeat overflow');lens.fill(v,i,i+n);i+=n;
  }
  if(!lens[256])fail('missing end code');
  return [tree(lens.subarray(0,nl),'literal'),tree(lens.subarray(nl),'distance')];
 }
 let final=0,blocks=0;
 // Internal cooperative mode emits null work checkpoints (never data) so a
 // stream of empty blocks cannot starve the worker event loop.

 do{
  check();if(++blocks>maxBlocks||blocks>input.length*8+1)fail('block limit');
  if(cooperative&&blocks%64===0){yield null;check();}
  final=take(1);const type=take(2);
  if(type===0){
   take(held&7);const n=take(16),inv=take(16);if((n^65535)!==inv)fail('stored length mismatch');
   for(let i=0;i<n;i++){put(take(8));if(used===output.length){check();yield output;check();output=new Uint8Array(65536);used=0;}}
  }else if(type===1||type===2){
   const [lit,dist]=type===1?[fixedLit,fixedDist]:dynamic();
   for(;;){
    const s=symbol(lit);if(s===256)break;
    if(s<256){put(s);if(used===output.length){check();yield output;check();output=new Uint8Array(65536);used=0;}continue;}
    if(s>285)fail('reserved length');
    const n=LB[s-257]+take(LE[s-257]),d=symbol(dist);
    if(d>29)fail('reserved distance');
    const distance=DB[d]+take(DE[d]);if(distance>Math.min(total,32768))fail('distance before history');
    if(n>expected-total)fail('actual expansion exceeded declaration');
    // Copy overlapping history in runs bounded by distance and both ring edges.
    // No temporary output-sized buffer; subarray is a view, and TypedArray.set
    // handles overlap. Each run uses already-produced history only.
    let remaining=n;
    while(remaining){
     const from=(head-distance)&32767;
     const run=Math.min(remaining,distance,32768-from,32768-head,output.length-used);
     if(run<8){for(let i=0;i<run;i++)put(history[(head-distance)&32767]);}
     else{const src=history.subarray(from,from+run);output.set(src,used);history.set(src,head);head=(head+run)&32767;used+=run;total+=run;}
     remaining-=run;
     if(used===output.length){check();yield output;check();output=new Uint8Array(65536);used=0;}
    }
   }
  }else fail('reserved block type');
 }while(!final);
 check();if(total!==expected)fail('expanded size mismatch');
 // A final block may leave padding bits, but no complete trailing byte.
 if(pos-Math.floor(held/8)!==input.length)fail('trailing compressed bytes');
 if(used){yield output.slice(0,used);check();}
}
