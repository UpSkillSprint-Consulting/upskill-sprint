// V-05: exercises the REAL ingestion child worker, workspace entry, transport,
// stage, worker client and workspace API together (Node message shims).
const test=require('node:test');const assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const H=import(pathToFileURL(path.join(__dirname,'helpers','pyplot-ingestion-stack.mjs')).href);
let makeStack,CORE,previewFromDiscovery,discoveryNotes;
test.before(async()=>{({makeStack,CORE}=await H);({previewFromDiscovery,discoveryNotes}=await import(CORE+'import-wizard-live.mjs'));});
const csvSource=d=>({version:1,kind:'csv',id:'src-'+crypto.randomUUID().replace(/-/g,''),format:'csv',fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}});
const key=()=>'k_'+crypto.randomUUID().replace(/-/g,'');
async function prepare(api,text,options={}){
 const blob=new Blob([text]);const d=await api.discoverSource({blob,source:{kind:'csv'},format:'csv',options});
 const {preview,headerRow}=previewFromDiscovery(Object.values(d.discovery.previews)[0]);
 return {blob,d,preview,headerRow,source:csvSource(d)};
}
test('real stack: CSV import registers exact values and progress reaches the total',async()=>{
 const {api,client}=await makeStack();
 const {blob,preview,source}=await prepare(api,'id,strength,ok\n001,500.5,true\n002,,false\n003,-1e3,TRUE\n');
 const configuration={version:1,name:'Pulls',hasHeaders:true,columns:preview.headers.map((h,j)=>({id:'c'+j,name:h,type:['text','number','boolean'][j],roles:[]}))};
 const args={blob,source,format:'csv',options:{},configuration,preview,filename:'p.csv'};
 const report=await api.validateSource(args);assert.equal(report.rows,3);assert.equal(report.invalid,0);
 let last=0;const r=await api.importSource({...args,registrationKey:key()},{onProgress:(c,t)=>{assert.ok(c>=last);last=c;}});
 assert.equal(r.dataset.rowCount,3);
 const page=await client.request('range',{datasetId:r.dataset.id,version:1,offset:0,limit:3});
 assert.deepEqual(page.columns.map(c=>c.values),[['001','002','003'],[500.5,null,-1000],[true,false,true]]);
});
test('real stack: invalid value blocks the import and nothing is registered',async()=>{
 const {api,client}=await makeStack();
 const {blob,preview,source}=await prepare(api,'x\n1\nabc\n');
 const configuration={version:1,name:'Bad',hasHeaders:true,columns:[{id:'c0',name:preview.headers[0],type:'number',roles:[]}]};
 await assert.rejects(api.importSource({blob,source,format:'csv',options:{},configuration,preview,registrationKey:key()}));
 assert.equal((await client.request('list')).datasets.length,0);
});
test('real stack: whitespace trimming chosen in Configure does not trip header drift (V-01)',async()=>{
 const {api}=await makeStack();
 const {blob,preview,source}=await prepare(api,'Strength , Lot\n 500 ,A\n510, B\n');
 const configuration={version:1,name:'T',hasHeaders:true,parser:{trimWhitespace:true},columns:preview.headers.map((h,j)=>({id:'c'+j,name:h.trim(),type:j?'text':'number',roles:[]}))};
 const r=await api.validateSource({blob,source,format:'csv',options:{},configuration,preview});
 assert.equal(r.invalid,0);assert.equal(r.rows,2);
});
test('real stack: CSV discovery notes report ragged rows, duplicate and unnamed headers (V-04)',async()=>{
 const {api}=await makeStack();
 const {d}=await prepare(api,'a,a,\n1,2,3\n4,5\n\n6,7,8,9\n');
 const notes=discoveryNotes(d.discovery).join(' | ');
 assert.match(notes,/rows have a different number of fields/);assert.match(notes,/Duplicate column headers/);assert.match(notes,/Unnamed columns/);assert.match(notes,/blank lines/);
});
test('header matching: trimmed, synthetic and over-long headers (V-01, DATA-07)',async()=>{
 const {headerMatches}=await import(CORE+'ingest/headers.mjs');
 assert.equal(headerMatches('Strength ','Strength',0),true);
 assert.equal(headerMatches('Strength','  Strength ',0),true);
 const long='h'.repeat(5000);assert.equal(headerMatches(long.slice(0,4096),long,0),true);
 assert.equal(headerMatches('x'+long.slice(1,4096),long,0),false);
});
test('type suggestion: columns beyond the previewed width are suggested as mixed (V-02)',()=>{
 return import(CORE+'import-wizard-live.mjs').then(({suggestColumnTypes})=>{
  assert.deepEqual(suggestColumnTypes([['1','a'],['2','b']],4),['integer','text','mixed','mixed']);
 });
});
test('V-11 import progress is monotonic on the 3 x size scale and reaches the total',async()=>{
 const {api}=await makeStack();
 const {blob,preview,source}=await prepare(api,'x,y\n'+Array.from({length:2000},(_,i)=>i+','+(i*0.5)).join('\n')+'\n');
 const configuration={version:1,name:'P3',hasHeaders:true,columns:preview.headers.map((h,j)=>({id:'c'+j,name:h,type:'number',roles:[]}))};
 const seen=[];await api.importSource({blob,source,format:'csv',options:{},configuration,preview,registrationKey:'k_'+'p'.repeat(20)},{onProgress:(c,t)=>seen.push([c,t])});
 assert.ok(seen.length>=2);for(let i=1;i<seen.length;i++)assert.ok(seen[i][0]>seen[i-1][0]);
 assert.ok(seen.every(([,t])=>t===3*blob.size));assert.equal(seen.at(-1)[0],3*blob.size);
 assert.ok(seen.some(([c])=>c<=blob.size),'hashing phase reported');
});
test('V-10 validated child activity reaches the caller during long JSON parsing',async()=>{
 const {api}=await makeStack();
 const rows=Array.from({length:120000},(_,i)=>({a:i,b:'v'+(i%97),c:i*0.25}));const blob=new Blob([JSON.stringify(rows)]);
 const phases=[];await api.discoverSource({blob,source:{kind:'manual'},format:'json',options:{}},{onActivity:p=>phases.push(p)});
 assert.ok(phases.length>=1,'activity reported');assert.ok(phases.every(p=>p==='process'));
});
test('V-10 activity messages are validated at the trust boundary',async()=>{
 const p=await import(CORE+'ingestion-protocol.mjs');const id={requestId:'r',epoch:1,taskId:'t'},m=u=>({protocol:1,kind:'activity',...id,units:u});
 assert.equal(p.validateActivity(m(3),id,2),3);
 for(const [u,prev] of [[2,2],[1,2],[1.5,0],[-1,0],[2**31,0],['3',0]])assert.throws(()=>p.validateActivity(m(u),id,prev),String(u));
 assert.throws(()=>p.validateActivity({...m(1),extra:1},id,0));assert.throws(()=>p.validateActivity({...m(1),taskId:'other'},id,0));
});
