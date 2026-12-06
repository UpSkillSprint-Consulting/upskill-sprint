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

test('bounded DEFLATE deterministic differential corpus exercises lengths and history wrap',async()=>{
 const {inflateRawBounded}=await mod;let seed=0x13579bdf;
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
 for(let i=0;i<64;i++){
  const n=[0,1,2,3,257,32767,32768,32769,65535,65536,65537,131073][i%12]+(i>=12?next()%4096:0);
  const raw=Buffer.alloc(n);for(let j=0;j<n;j++){const r=next();raw[j]=j>32768&&i%3===0?raw[j-32768]:i%3===1?r%13:r>>>24;}
  const compressed=deflateRawSync(raw,{level:i%10,strategy:i%5});
  const out=Buffer.concat([...inflateRawBounded(compressed,raw.length)]);
  assert.deepEqual(out,raw,'corpus case '+i);
 }
});
test('bounded DEFLATE rejects malformed dynamic tree headers and checks final delivery cancellation',async()=>{
 const {inflateRawBounded}=await mod;
 const bitstream=(fields)=>{const bytes=[];let v=0,n=0;for(const [value,size] of fields)for(let j=0;j<size;j++){v|=((value>>>j)&1)<<n;if(++n===8){bytes.push(v);n=0;v=0;}}if(n)bytes.push(v);return Buffer.from(bytes);};
 // BFINAL=1, BTYPE=2, invalid HLIT; and four code-length entries of length one (oversubscribed).
 const badCount=bitstream([[1,1],[2,2],[31,5],[0,5],[0,4]]);
 const badTree=bitstream([[1,1],[2,2],[0,5],[0,5],[0,4],[1,3],[1,3],[1,3],[1,3]]);
 const emptyTree=bitstream([[1,1],[2,2],[0,5],[0,5],[0,4],[0,3],[0,3],[0,3],[0,3]]);
 for(const input of [badCount,badTree,emptyTree])assert.throws(()=>[...inflateRawBounded(input,0)],e=>e.code==='INVALID_ZIP');
 const ctl=new AbortController(),it=inflateRawBounded(deflateRawSync(Buffer.of(1)),1,{signal:ctl.signal});
 assert.deepEqual([...it.next().value],[1]);ctl.abort();assert.throws(()=>it.next(),e=>e.code==='ABORTED');
});

test('bounded DEFLATE enforces block and checkpoint budgets',async()=>{
 const {inflateRawBounded}=await mod;
 // Two empty stored blocks, then a final empty stored block.
 const bytes=Buffer.from([0,0,0,255,255,0,0,0,255,255,1,0,0,255,255]);
 assert.deepEqual([...inflateRawBounded(bytes,0,{maxBlocks:3})],[]);
 assert.throws(()=>[...inflateRawBounded(bytes,0,{maxBlocks:2})],e=>e.code==='INVALID_ZIP');
 assert.throws(()=>[...inflateRawBounded(bytes,0,{checkpoint(){throw Error('budget');}})],/budget/);
});

test('cooperative DEFLATE checkpoints interrupt long streams with no expanded output',async()=>{
 const {inflateRawBounded}=await mod;
 const blocks=Buffer.concat([...Array.from({length:128},()=>Buffer.from([0,0,0,255,255])),Buffer.from([1,0,0,255,255])]);
 assert.deepEqual([...inflateRawBounded(blocks,0)],[]);
 assert.deepEqual([...inflateRawBounded(blocks,0,{cooperative:true})],[null,null]);
 const ctl=new AbortController(),it=inflateRawBounded(blocks,0,{cooperative:true,signal:ctl.signal});
 assert.equal(it.next().value,null);ctl.abort();assert.throws(()=>it.next(),e=>e.code==='ABORTED');
});
