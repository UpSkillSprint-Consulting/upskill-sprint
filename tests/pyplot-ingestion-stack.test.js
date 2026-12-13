// V-05: exercises the REAL ingestion child worker, workspace entry, transport,
// stage, worker client and workspace API together (Node message shims).
const test=require('node:test');const assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const H=import(pathToFileURL(path.join(__dirname,'helpers','pyplot-ingestion-stack.mjs')).href);
let makeStack,CORE,previewFromDiscovery,discoveryNotes;
test.before(async()=>{({makeStack,CORE}=await H);({previewFromDiscovery,discoveryNotes}=await import(CORE+'import-wizard-live.mjs'));});
const csvSource=d=>({version:1,kind:'csv',id:'src-'+crypto.randomUUID().replace(/-/g,''),format:'csv',fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}});
const key=()=>'k_'+crypto.randomUUID().replace(/-/g,'');
function crc32(bytes){let c=0xffffffff;for(const x of bytes){c^=x;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;}return (c^0xffffffff)>>>0;}
function storedZip(parts){const local=[],central=[];let offset=0;for(const [name,text] of Object.entries(parts)){const n=Buffer.from(name),data=Buffer.from(text),crc=crc32(data),l=Buffer.alloc(30),c=Buffer.alloc(46);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(data.length,22);l.writeUInt16LE(n.length,26);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(0x314,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);local.push(l,n,data);central.push(c,n);offset+=l.length+n.length+data.length;}const cd=Buffer.concat(central),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(central.length/2,8);e.writeUInt16LE(central.length/2,10);e.writeUInt32LE(cd.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...local,cd,e]);}
function columnName(n){let s='';while(n){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=(n-r-1)/26;}return s;}
function numericWorkbook(rows=15000,width=10){let sheet='<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">';for(let c=1;c<=width;c++)sheet+='<c r="'+columnName(c)+'1" t="inlineStr"><is><t>c'+c+'</t></is></c>';sheet+='</row>';for(let r=2;r<=rows+1;r++){sheet+='<row r="'+r+'">';for(let c=1;c<=width;c++)sheet+='<c r="'+columnName(c)+r+'"><v>'+((r-2)*width+c)+'</v></c>';sheet+='</row>';}sheet+='</sheetData></worksheet>';return storedZip({
 '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet
 });}
function corruptWorksheetCrc(input){
 const b=Buffer.from(input),sig=Buffer.from([0x50,0x4b,0x05,0x06]),e=b.lastIndexOf(sig);assert.ok(e>=0);let pos=b.readUInt32LE(e+16);
 for(let i=0;i<b.readUInt16LE(e+10);i++){
  assert.equal(b.readUInt32LE(pos),0x02014b50);const nl=b.readUInt16LE(pos+28),xl=b.readUInt16LE(pos+30),cl=b.readUInt16LE(pos+32),name=b.subarray(pos+46,pos+46+nl).toString();
  if(name.startsWith('xl/worksheets/')&&name.endsWith('.xml')){const local=b.readUInt32LE(pos+42),wrong=(b.readUInt32LE(pos+16)^0xffffffff)>>>0;b.writeUInt32LE(wrong||1,pos+16);b.writeUInt32LE(wrong||1,local+14);return b;}
  pos+=46+nl+xl+cl;
 }
 assert.fail('worksheet entry not found');
}
async function fingerprint(blob){return Buffer.from(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())).toString('hex');}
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
test('real stack: the final role decision gates the registry and retry ledger',async()=>{
 const {promise:requested,resolve:requestCheck}=Promise.withResolvers();
 const {promise:decision,resolve:decide}=Promise.withResolvers();
 let checks=0;
 const {api,client}=await makeStack({authorizeImportCommit:()=>{
  checks++;
  if(checks===1){requestCheck();return decision;}
  return true;
 }});
 const {blob,preview,source}=await prepare(api,'x\n1\n2\n');
 const configuration={version:1,name:'Revoked import',hasHeaders:true,
  columns:[{id:'c0',name:preview.headers[0],type:'number',roles:[]}]};
 const registrationKey=key();
 const args={blob,source,format:'csv',options:{},configuration,preview,registrationKey};
 const pending=api.importSource(args);
 const rejected=assert.rejects(pending,{code:'ACCESS_DENIED'});
 await requested;
 decide(false);
 await rejected;
 const empty=await client.request('list');
 assert.equal(empty.datasets.length,0);
 assert.equal(empty.usage.cells,0);
 assert.deepEqual(await client.request('registrationStatus',{registrationKey}),{status:'not-found'});
 const retry=await api.importSource(args);
 assert.equal(retry.dataset.rowCount,2);
 assert.equal((await api.importSource(args)).dataset.id,retry.dataset.id);
 assert.equal(checks,3);
});
test('real stack: cancellation while the final role check waits discards a late approval',async()=>{
 const {promise:requested,resolve:requestCheck}=Promise.withResolvers();
 const {promise:decision,resolve:decide}=Promise.withResolvers();
 const {api,client}=await makeStack({authorizeImportCommit:()=>{requestCheck();return decision;}});
 const {blob,preview,source}=await prepare(api,'x\n1\n');
 const configuration={version:1,name:'Cancelled import',hasHeaders:true,
  columns:[{id:'c0',name:preview.headers[0],type:'number',roles:[]}]};
 const controller=new AbortController(),registrationKey=key();
 const pending=api.importSource({blob,source,format:'csv',options:{},configuration,preview,registrationKey},{signal:controller.signal});
 const rejected=assert.rejects(pending,{code:'ABORTED'});
 await requested;
 controller.abort();
 decide(true);
 await rejected;
 assert.equal((await client.request('list')).datasets.length,0);
 assert.deepEqual(await client.request('registrationStatus',{registrationKey}),{status:'not-found'});
});
test('real stack: invalid value blocks the import and nothing is registered',async()=>{
 const {api,client}=await makeStack();
 const {blob,preview,source}=await prepare(api,'x\n1\nabc\n');
 const configuration={version:1,name:'Bad',hasHeaders:true,columns:[{id:'c0',name:preview.headers[0],type:'number',roles:[]}]};
 await assert.rejects(api.importSource({blob,source,format:'csv',options:{},configuration,preview,registrationKey:key()}));
 assert.equal((await client.request('list')).datasets.length,0);
});
test('DZ-09 late worksheet CRC failure rolls back staged batches and leaves the workspace reusable',async()=>{
 const {api,client}=await makeStack();const bytes=numericWorkbook(),validBlob=new Blob([bytes]);
 const d=await api.discoverSource({blob:validBlob,source:{kind:'excel'},format:'xlsx',options:{}}),loc=d.discovery.locations.find(x=>x.kind==='worksheet'),id='src-'+crypto.randomUUID().replace(/-/g,''),validSource={version:1,kind:'excel',id,format:'xlsx',fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}},location={...loc,version:1,sourceId:id};
 const {preview,headerRow}=previewFromDiscovery(d.discovery.previews[loc.id],d.discovery.details[loc.id]);const configuration={version:1,name:'CRC rollback',hasHeaders:headerRow,columns:preview.headers.map((h,j)=>({id:'c'+j,name:h,type:'number',roles:[]}))};
 const corruptBlob=new Blob([corruptWorksheetCrc(bytes)]),corruptSource={...validSource,fingerprint:{...validSource.fingerprint,sha256:await fingerprint(corruptBlob)}};
 const common={format:'xlsx',location,options:{},configuration,preview,filename:'late-crc.xlsx'};
 await assert.rejects(api.importSource({...common,blob:corruptBlob,source:corruptSource,registrationKey:key()}),e=>e.code==='INVALID_SOURCE_DATA');
 let state=await client.request('list');assert.equal(state.datasets.length,0);assert.equal(state.usage.cells,0);
 const recovered=await api.importSource({...common,blob:validBlob,source:validSource,registrationKey:key()});assert.ok(recovered.dataset.rowCount>0);await client.request('delete',{id:recovered.dataset.id,version:recovered.dataset.version});
 state=await client.request('list');assert.equal(state.datasets.length,0);assert.equal(state.usage.cells,0);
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
