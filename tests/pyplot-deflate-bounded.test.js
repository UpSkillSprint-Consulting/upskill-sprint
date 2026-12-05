const {test}=require('node:test');const assert=require('node:assert/strict');const {deflateRawSync,constants}=require('node:zlib');
const mod=import('../pyplot/core/deflate-bounded.mjs');
test('bounded DEFLATE matches zlib across stored, fixed and dynamic blocks',async()=>{
 const {inflateRawBounded}=await mod;let seed=2345;
 const random=Buffer.alloc(262144);for(let i=0;i<random.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;random[i]=seed>>>24;}
 for(const source of [Buffer.alloc(0),Buffer.from('hello world'),Buffer.alloc(350000,65),random,Buffer.concat([random,random,random.subarray(0,5000)])]){
  for(const opts of [{level:0},{level:1},{level:6},{level:9},{strategy:constants.Z_FIXED},{strategy:constants.Z_HUFFMAN_ONLY},{strategy:constants.Z_RLE}]){
   const data=deflateRawSync(source,opts),chunks=[...inflateRawBounded(data,source.length)];
   assert.ok(chunks.every(b=>b.length<=65536&&b.buffer.byteLength===b.length));assert.deepEqual(Buffer.concat(chunks),source);
  }
 }
});
test('bounded DEFLATE rejects truncated, trailing, reserved and oversized streams',async()=>{
 const {inflateRawBounded}=await mod,raw=Buffer.alloc(200000,88),packed=deflateRawSync(raw),invalid=e=>e.code==='INVALID_ZIP';
 for(const input of [packed.subarray(0,packed.length-1),Buffer.concat([packed,Buffer.of(0)]),Buffer.of(7),Buffer.of(1,1,0,0,0,65)])assert.throws(()=>[...inflateRawBounded(input,raw.length)],invalid);
 assert.throws(()=>[...inflateRawBounded(packed,100)],invalid);
 assert.throws(()=>[...inflateRawBounded(packed,raw.length+1)],invalid);
});
test('bounded DEFLATE checks cancellation between chunks and isolates yielded memory',async()=>{
 const {inflateRawBounded}=await mod,raw=Buffer.alloc(200000,65),packed=deflateRawSync(raw),ctl=new AbortController();
 const iterator=inflateRawBounded(packed,raw.length,{signal:ctl.signal});const first=iterator.next().value;assert.equal(first.length,65536);first.fill(0);ctl.abort();assert.throws(()=>iterator.next(),e=>e.code==='ABORTED');
 const chunks=[];for(const b of inflateRawBounded(packed,raw.length)){assert.ok(b.every(x=>x===65));chunks.push(b);b.fill(0);}assert.equal(chunks.reduce((n,b)=>n+b.length,0),raw.length);
});
