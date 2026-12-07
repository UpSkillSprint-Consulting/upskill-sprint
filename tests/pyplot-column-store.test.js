// Columnar storage (ADR-131-1): encodings, zero-copy chunk segments, validation
// of staged chunks, lazy row view and registry acceptance rules.
const test=require('node:test');const assert=require('node:assert/strict');
const mod=import('../pyplot/core/column-store.mjs'),reg=import('../pyplot/core/dataset.mjs');
const noYield={yieldTask:null};
const num=(v,ok)=>({kind:'number',values:new Float64Array(v),valid:new Uint8Array(ok??v.map(()=>1))});
const txt=(codes,dictionary)=>({kind:'text',codes:new Uint32Array(codes),dictionary});
const flag=v=>({kind:'boolean',values:new Uint8Array(v)});
const mixed=(tags,numbers,codes,dictionary)=>({kind:'mixed',tags:new Uint8Array(tags),numbers:new Float64Array(numbers),codes:new Uint32Array(codes),dictionary});
test('row builder picks the smallest encoding and preserves every cell exactly',async()=>{
 const {storeFromRows,columnValue}=await mod;
 const rows=[[1,'a',true,null,1],[-0,null,false,null,'x'],[null,'a',null,null,true],[2.5,'b',true,null,null]];
 const s=storeFromRows(rows,5);
 assert.deepEqual(s.columns.map(c=>c.kind),['number','text','flag','flag','mixed']);
 for(let i=0;i<rows.length;i++)for(let j=0;j<5;j++)assert.ok(Object.is(columnValue(s.columns[j],i),rows[i][j]),i+','+j);
 assert.equal(s.columns[1].dictionary.length,2,'text is dictionary encoded');assert.equal(s.stringUnits,4);
 assert.equal(s.columns[0].segments[0].values.byteLength,32,'numeric column is one Float64Array');
 assert.throws(()=>storeFromRows([[NaN]],1),e=>e.code==='INVALID_CELL');assert.throws(()=>storeFromRows([[{}]],1),e=>e.code==='INVALID_CELL');
 assert.throws(()=>storeFromRows([[1,2]],1),e=>e.code==='ROW_WIDTH');
 assert.throws(()=>storeFromRows([['abc'],['def']],1,{maxStringUnits:5}),e=>e.code==='DATASET_LIMIT');
});
test('staged chunks become column segments without copying and are released',async()=>{
 const {storeFromChunks,columnValue}=await mod;
 const a=num([1,2,3],[1,0,1]),b=num([4,5],[1,1]);
 const chunks=[{rowCount:3,columns:[a,txt([1,0,2],['x','y']),flag([2,0,1]),mixed([1,2,0],[7,0,0],[0,1,0],['m'])]},{rowCount:2,columns:[b,txt([3,1],['z']),flag([1,1]),mixed([4,1],[0,-0],[0,0],[])]}];
 const s=await storeFromChunks(chunks,['number','text','boolean','mixed'],noYield);
 assert.deepEqual(chunks,[null,null],'chunks are released as they are consumed');
 assert.equal(s.columns[0].segments.length,2,'transferred chunks remain zero-copy segments for wide data');
 assert.equal(s.columns[0].segments[0].values,a.values);
 assert.equal(s.columns[0].segments[1].values,b.values);
 const col=(j)=>Array.from({length:5},(_,i)=>columnValue(s.columns[j],i));
 assert.deepEqual(col(0),[1,null,3,4,5]);assert.deepEqual(col(1),['x',null,'y','z','x']);assert.deepEqual(col(2),[true,null,false,false,false]);
 const m=col(3);assert.deepEqual(m.slice(0,4),[7,'m',null,true]);assert.ok(Object.is(m[4],-0));
 // Random access across segments (binary search, cursor cache).
 for(const i of [4,0,3,1,2,4,0])assert.equal(columnValue(s.columns[0],i),[1,null,3,4,5][i]);
 assert.equal(s.stringUnits,5);
});
test('a mixed column holding one kind of value is compacted in place',async()=>{
 const {storeFromChunks}=await mod;
 const kinds=async tags=>(await storeFromChunks([{rowCount:tags.length,columns:[mixed(tags,tags.map(()=>1),tags.map(t=>t===2?1:0),['s'])]}],['mixed'],noYield)).columns[0].kind;
 assert.equal(await kinds([1,0,1]),'number');assert.equal(await kinds([2,0]),'text');assert.equal(await kinds([3,4,0]),'flag');assert.equal(await kinds([0,0]),'flag');assert.equal(await kinds([1,2]),'mixed');
});
test('malformed staged chunks are rejected even though the stage validated them',async()=>{
 const {storeFromChunks}=await mod;
 const bad=async(columns,enc,rowCount=2)=>assert.rejects(storeFromChunks([{rowCount,columns}],enc,noYield),e=>e.code==='INVALID_DATASET');
 await bad([num([1,Infinity])],['number']);await bad([num([1,2],[1,2])],['number']);await bad([num([1])],['number']);
 await bad([flag([0,3])],['boolean']);await bad([txt([1,2],['a'])],['text']);await bad([txt([1,1],[5])],['text']);
 await bad([mixed([1,5],[1,1],[0,0],[])],['mixed']);await bad([mixed([2,0],[0,0],[0,0],[])],['mixed']);await bad([mixed([1,0],[NaN,0],[0,0],[])],['mixed']);
 await bad([num([1,2])],['text']);await bad([num([1,2])],['bogus']);
 await assert.rejects(storeFromChunks([{rowCount:2,columns:[txt([1,1],['abcdef'])]}],['text'],{maxStringUnits:10}),e=>e.code==='DATASET_LIMIT');
});
test('the row view is lazy, bounded and immutable',async()=>{
 const {DatasetRegistry}=await reg;const r=new DatasetRegistry();
 const d=r.register({name:'V',source:{kind:'manual'},columns:[{name:'a',type:'number'},{name:'b',type:'text'}],rows:[[1,'x'],[2,'y'],[3,null]]});
 assert.equal(d.rows.length,3);assert.deepEqual(d.rows[1].values,[2,'y']);assert.equal(d.rows[3],undefined);assert.deepEqual(d.rows.at(-1).values,[3,null]);
 assert.deepEqual([...d.rows].map(x=>x.values[0]),[1,2,3]);assert.deepEqual(d.rows.slice(-2).map(x=>x.values[0]),[2,3]);
 assert.ok(Object.isFrozen(d.rows[0])&&Object.isFrozen(d.rows[0].values));assert.equal(d.rows[0].id,d.rows[0].id);
 assert.equal(Reflect.set(d.rows,'0',{}),false);assert.equal(Reflect.set(d.rows,'length',0),false);assert.equal(Reflect.deleteProperty(d.rows,'0'),false);assert.equal(d.rows.length,3);
 assert.deepEqual(Object.keys(d.rows),[]);assert.equal(JSON.stringify(d.rows),'{"rowCount":3}');
 assert.equal(new Set(d.rows.map(x=>x.id)).size,3);
});
test('the registry accepts only column stores built by the column store module',async()=>{
 const {DatasetRegistry}=await reg;const {storeFromRows}=await mod;const r=new DatasetRegistry();
 const cols=[{name:'a',type:'number'}],good=storeFromRows([[1],[2]],1);
 assert.equal(r.register({name:'G',source:{kind:'manual'},columns:cols,columnar:good}).rowCount,2);
 const forged=structuredClone(good);
 assert.throws(()=>r.register({name:'F',source:{kind:'manual'},columns:cols,columnar:forged}),e=>e.code==='INVALID_DATASET');
 assert.throws(()=>r.register({name:'F',source:{kind:'manual'},columns:cols,columnar:good,rows:[[1],[2]]}),e=>e.code==='INVALID_DATASET');
 assert.throws(()=>r.register({name:'W',source:{kind:'manual'},columns:[...cols,{name:'b',type:'text'}],columnar:good}),e=>e.code==='ROW_WIDTH');
 const small=new DatasetRegistry({limits:{stringUnits:3}});
 assert.throws(()=>small.register({name:'S',source:{kind:'manual'},columns:[{name:'t',type:'text'}],columnar:storeFromRows([['abcd']],1)}),e=>e.code==='DATASET_LIMIT');
 assert.ok(r.usage.bytes>0);
});
test('large columns keep the transferred chunk buffers as segments (no copy)',async()=>{
 const {storeFromChunks,columnValue}=await mod;const R=40000;
 const mk=k=>num(Array.from({length:R},(_,i)=>i+k*R));const a=mk(0),b=mk(1);
 const s=await storeFromChunks([{rowCount:R,columns:[a]},{rowCount:R,columns:[b]}],['number'],noYield);
 assert.equal(s.columns[0].segments.length,2);assert.equal(s.columns[0].segments[0].values,a.values);assert.equal(s.columns[0].segments[1].values,b.values);
 for(const i of [0,R-1,R,2*R-1,12345,R+777])assert.equal(columnValue(s.columns[0],i),i);
});
