const {test}=require('node:test');const assert=require('node:assert/strict');const {deflateRawSync}=require('node:zlib');const mod=import('../pyplot/core/zip-container.mjs');
function crc32(b){let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;}
function zip(specs){const local=[],central=[];let offset=0;for(const spec of specs){const n=Buffer.from(spec.name),raw=Buffer.from(spec.data??'abc'),method=spec.method??0,data=method===8?deflateRawSync(raw):raw,crc=crc32(raw),flags=spec.flags??0;const l=Buffer.alloc(30),c=Buffer.alloc(46);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(flags,6);l.writeUInt16LE(method,8);if(!(flags&8)){l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(raw.length,22);}l.writeUInt16LE(n.length,26);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x314,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flags,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(spec.attr??0,38);c.writeUInt32LE(offset,42);const desc=Buffer.alloc(flags&8?16:0);if(desc.length){desc.writeUInt32LE(0x08074b50);desc.writeUInt32LE(crc,4);desc.writeUInt32LE(data.length,8);desc.writeUInt32LE(raw.length,12);}local.push(l,n,data,desc);central.push(c,n);offset+=l.length+n.length+data.length+desc.length;}const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(specs.length,8);e.writeUInt16LE(specs.length,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...local,cd,e]);}
const opts={maxSourceBytes:100000,maxExpandedBytes:100000,maxEntries:10,maxEntryRatio:100,ratioMinBytes:1024};const invalid=e=>e.code==='INVALID_ZIP';
test('ZIP stored and deflated entries stream with validated CRC, descriptor and size',async()=>{const {inspectZip,readZipEntry}=await mod;const a=await inspectZip(new Blob([zip([{name:'xl/workbook.xml',data:'hello'},{name:'xl/worksheets/sheet1.xml',data:'world',method:8,flags:8}])]),opts);assert.equal(a.expandedBytes,10);for(const [i,want] of ['hello','world'].entries()){const chunks=[];assert.equal(await readZipEntry(a,a.entries[i],{onChunk:b=>chunks.push(Buffer.from(b))}),5);assert.equal(Buffer.concat(chunks).toString(),want);}});
test('ZIP rejects traversal, duplicate canonical names, encryption, links, size and expansion limits',async()=>{const {inspectZip}=await mod;for(const specs of [[{name:'../a'}],[{name:'/a'}],[{name:'a%2fb'}],[{name:'A'},{name:'a'}],[{name:'a',flags:1}],[{name:'link',attr:0xa0000000}],[{name:'bomb',data:'a'.repeat(30000),method:8}]])await assert.rejects(inspectZip(new Blob([zip(specs)]),opts),invalid);await assert.rejects(inspectZip(new Blob([zip([{name:'a'}])]),{...opts,maxExpandedBytes:2}),invalid);});
test('ZIP rejects mismatched local names, hidden bytes, multidisk and forged descriptor',async()=>{const {inspectZip}=await mod;const b=zip([{name:'abc'}]);for(const mutate of [v=>v[30]=120,v=>v.writeUInt16LE(1,v.length-18),v=>v.writeUInt32LE(0xffffffff,18)]){const c=Buffer.from(b);mutate(c);await assert.rejects(inspectZip(new Blob([c]),opts),invalid);}const d=zip([{name:'a',flags:8}]);d[38]^=1;await assert.rejects(inspectZip(new Blob([d]),opts),invalid);});
test('ZIP detects actual CRC mismatch and cancellation; foreign handles rejected',async()=>{const {inspectZip,readZipEntry}=await mod;const b=zip([{name:'a'}]);b[31]^=1;const a=await inspectZip(new Blob([b]),opts);await assert.rejects(readZipEntry(a,a.entries[0],{onChunk:()=>{}}),invalid);await assert.rejects(readZipEntry(a,{...a.entries[0]},{onChunk:()=>{}}),invalid);const c=new AbortController();c.abort();const fresh=await inspectZip(new Blob([zip([{name:'b'}])]),opts);await assert.rejects(readZipEntry(fresh,fresh.entries[0],{signal:c.signal,onChunk:()=>{}}),e=>e.code==='ABORTED');});

test('ZIP hierarchy collisions and repeat extraction fail closed',async()=>{const {inspectZip,readZipEntry}=await mod;await assert.rejects(inspectZip(new Blob([zip([{name:'a'},{name:'a/b'}])]),opts),invalid);const a=await inspectZip(new Blob([zip([{name:'a'}])]),opts);await readZipEntry(a,a.entries[0],{onChunk:()=>{}});await assert.rejects(readZipEntry(a,a.entries[0],{onChunk:()=>{}}),invalid);});

test('ZIP delivery is bounded, independently owned and cancellation stops after first chunk',async()=>{
 const {inspectZip,readZipEntry,ZIP_DELIVERY_BYTES}=await mod;
 const data=Buffer.alloc(3*ZIP_DELIVERY_BYTES+17,65);
 const source=zip([{name:'large',data,method:8}]);
 const limits={...opts,maxExpandedBytes:data.length,ratioMinBytes:data.length+1};
 const a=await inspectZip(new Blob([source]),limits);let total=0,chunks=0;
 await readZipEntry(a,a.entries[0],{onChunk:b=>{assert.ok(b.byteLength<=ZIP_DELIVERY_BYTES);assert.equal(b.buffer.byteLength,b.byteLength);assert.ok(b.every(x=>x===65));total+=b.length;chunks++;b.fill(0);}});
 assert.equal(total,data.length);assert.ok(chunks>=4);
 const fresh=await inspectZip(new Blob([source]),limits),ctl=new AbortController();let delivered=0;
 await assert.rejects(readZipEntry(fresh,fresh.entries[0],{signal:ctl.signal,onChunk:b=>{delivered+=b.length;ctl.abort();}}),e=>e.code==='ABORTED');
 assert.ok(delivered>0&&delivered<=ZIP_DELIVERY_BYTES);
});
test('ZIP serializes entry extraction and invalidates archive after consumer failure',async()=>{
 const {inspectZip,readZipEntry}=await mod;
 const a=await inspectZip(new Blob([zip([{name:'a'},{name:'b'}])]),opts);
 let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const first=readZipEntry(a,a.entries[0],{onChunk:async()=>{entered();await gate;}});
 await started;
 try{await assert.rejects(readZipEntry(a,a.entries[1],{onChunk:()=>{}}),invalid);}finally{release();}
 await first;
 await assert.rejects(readZipEntry(a,a.entries[1],{onChunk:()=>{throw Error('consumer failure');}}),/consumer failure/);
 await assert.rejects(readZipEntry(a,a.entries[1],{onChunk:()=>{}}),invalid);
});

test('ZIP stored reads use bounded pull-driven Blob slices',async()=>{
 const {inspectZip,readZipEntry,ZIP_DELIVERY_BYTES}=await mod;
 const raw=Buffer.alloc(3*ZIP_DELIVERY_BYTES+13,91),source=zip([{name:'stored',data:raw}]);
 const reads=[];
 class TrackingBlob extends Blob {
  slice(start,end,type){reads.push(end-start);return super.slice(start,end,type);}
  stream(){throw Error('Whole-Blob stream must not be used');}
 }
 const a=await inspectZip(new TrackingBlob([source]),{...opts,maxSourceBytes:source.length,maxExpandedBytes:raw.length});
 let total=0;await readZipEntry(a,a.entries[0],{onChunk:b=>{total+=b.length;assert.ok(b.every(x=>x===91));}});
 assert.equal(total,raw.length);assert.deepEqual(reads,[ZIP_DELIVERY_BYTES,ZIP_DELIVERY_BYTES,ZIP_DELIVERY_BYTES,13]);
});
test('ZIP aggregate expansion limit rejects individually valid entries before extraction',async()=>{
 const {inspectZip}=await mod;
 const source=zip([{name:'a',data:Buffer.alloc(600,1)},{name:'b',data:Buffer.alloc(600,2)}]);
 await assert.rejects(inspectZip(new Blob([source]),{...opts,maxExpandedBytes:1000}),invalid);
 const a=await inspectZip(new Blob([source]),{...opts,maxExpandedBytes:1200});assert.equal(a.expandedBytes,1200);
});

test('integrated candidate shares CRC, ownership, cancellation and fail-closed handling',async()=>{
 const {inspectZip,readZipEntryCandidate,readZipEntry}=await mod;
 const raw=Buffer.alloc(200000,65),source=zip([{name:'first',data:raw,method:8},{name:'second',data:'abc'}]);
 const limits={...opts,maxExpandedBytes:raw.length+3,ratioMinBytes:raw.length+1};
 const a=await inspectZip(new Blob([source]),limits);let total=0;
 await readZipEntryCandidate(a,a.entries[0],{onChunk:b=>{assert.ok(b.length<=65536&&b.every(x=>x===65));total+=b.length;b.fill(0);}});
 assert.equal(total,raw.length);
 await assert.rejects(readZipEntry(a,a.entries[0],{onChunk(){}}),invalid);
 assert.equal(await readZipEntryCandidate(a,a.entries[1],{onChunk(){}}),3);
 const b=await inspectZip(new Blob([source]),limits),ctl=new AbortController();let delivered=0;
 await assert.rejects(readZipEntryCandidate(b,b.entries[0],{signal:ctl.signal,onChunk:x=>{delivered+=x.length;ctl.abort();}}),e=>e.code==='ABORTED');
 assert.equal(delivered,65536);await assert.rejects(readZipEntry(b,b.entries[1],{onChunk(){}}),invalid);
 // Forge matching local/central CRC fields while leaving compressed data intact.
 const damaged=Buffer.from(source),central=damaged.indexOf(Buffer.from([80,75,1,2]));
 damaged.writeUInt32LE(0,14);damaged.writeUInt32LE(0,central+16);
 const c=await inspectZip(new Blob([damaged]),limits);
 await assert.rejects(readZipEntryCandidate(c,c.entries[0],{onChunk(){}}),invalid);
 await assert.rejects(readZipEntry(c,c.entries[1],{onChunk(){}}),invalid);
});

test('bounded ZIP policy failures reject asynchronously (DZ-07)',async()=>{
 const {inspectBoundedZip}=await mod;
 const blob=new Blob([zip([{name:'a'}])]);
 const promise=inspectBoundedZip(blob,{maxEntries:10001});
 assert.ok(promise instanceof Promise);
 await assert.rejects(promise,e=>e.code==='DATASET_LIMIT');
 const archive=await inspectBoundedZip(blob,{maxEntries:1});
 assert.equal(archive.entries.length,1);
});

test('candidate archive shares its deadline across stored and deflated entries (DZ-03)',async()=>{
 const {inspectZip,readZipEntryCandidate}=await mod;
 const a=await inspectZip(new Blob([zip([{name:'a'},{name:'b',method:8},{name:'c'}])]),opts);
 const original=Object.getOwnPropertyDescriptor(globalThis,'performance');
 let now=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>now}});
 try{
  await readZipEntryCandidate(a,a.entries[0],{onChunk(){now=299999;}});
  now=300000;
  await assert.rejects(readZipEntryCandidate(a,a.entries[1],{onChunk(){assert.fail('expired archive delivered data');}}),e=>e.code==='TIMEOUT');
  await assert.rejects(readZipEntryCandidate(a,a.entries[2],{onChunk(){}}),invalid);
 }finally{Object.defineProperty(globalThis,'performance',original);}
});

test('ZIP rejects control and format characters in UTF-8 paths (DZ-06)',async()=>{
 const {inspectZip}=await mod;
 for(const name of ['a\u202eb','a\u200bb','a\u0085b'])await assert.rejects(inspectZip(new Blob([zip([{name,flags:0x800}])]),opts),invalid);
 const a=await inspectZip(new Blob([zip([{name:'caf\u00e9.xml',flags:0x800}])]),opts);
 assert.equal(a.entries[0].name,'caf\u00e9.xml');
});
test('ZIP rejects unsupported extraction versions in local and central headers (DZ-08)',async()=>{
 const {inspectZip}=await mod;
 const source=zip([{name:'a'}]),central=source.indexOf(Buffer.from([80,75,1,2]));
 for(const offset of [4,central+6]){const b=Buffer.from(source);b.writeUInt16LE(21,offset);await assert.rejects(inspectZip(new Blob([b]),opts),invalid);}
 const mismatch=Buffer.from(source);mismatch.writeUInt16LE(10,central+6);await assert.rejects(inspectZip(new Blob([mismatch]),opts),invalid);
 const stored10=Buffer.from(source);stored10.writeUInt16LE(10,4);stored10.writeUInt16LE(10,central+6);assert.equal((await inspectZip(new Blob([stored10]),opts)).entries.length,1);
 const stored0=Buffer.from(source);stored0.writeUInt16LE(0,4);stored0.writeUInt16LE(0,central+6);await assert.rejects(inspectZip(new Blob([stored0]),opts),invalid);
 for(const specs of [[{name:'a',method:8}],[{name:'a',flags:8}]]){const b=zip(specs),c=b.indexOf(Buffer.from([80,75,1,2]));b.writeUInt16LE(10,4);b.writeUInt16LE(10,c+6);await assert.rejects(inspectZip(new Blob([b]),opts),invalid);}
});

test('native corrupt DEFLATE stream rejects with INVALID_ZIP (DZ-05)',async()=>{
 const {inspectZip,readZipEntry}=await mod;
 const b=zip([{name:'a',method:8},{name:'b'}]);
 b[31]=7; // reserved DEFLATE block type
 const a=await inspectZip(new Blob([b]),opts);
 await assert.rejects(readZipEntry(a,a.entries[0],{onChunk(){}}),invalid);
 await assert.rejects(readZipEntry(a,a.entries[1],{onChunk(){}}),invalid);
});
