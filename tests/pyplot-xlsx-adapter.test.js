const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const adapter=import('../pyplot/core/ingest/xlsx-adapter.mjs');
const locations=import('../pyplot/core/source-location.mjs');
const cellsMod=import('../pyplot/core/ingest/cells.mjs');
// Fixtures and expected.json are produced by scripts/pyplot-fixtures/make-xlsx-fixtures.py
// (xlsxwriter, openpyxl, LibreOffice, hand-written OPC) independently of this parser.
const DIR=path.join(__dirname,'fixtures','xlsx');
const EXPECTED=JSON.parse(fs.readFileSync(path.join(DIR,'expected.json'),'utf8'));
const bytes=name=>fs.readFileSync(path.join(DIR,name));
const load=name=>new Blob([bytes(name)]);
const code=c=>e=>e.code===c;
const fakeSource=format=>({version:1,kind:'excel',id:'src-1',format,fingerprint:{size:1,lastModified:0,sha256:'a'.repeat(64)}});
function encode(cell){
 if(cell===null)return null;
 switch(typeof cell){case 'string':return {t:'s',v:cell};case 'number':return {t:'n',v:cell};case 'boolean':return {t:'b',v:cell};}
 if(cell.uncached)return {t:'uncached'};
 if(cell.error)return {t:'e',v:cell.error};
 return {t:'serial',v:cell.serial,kind:cell.kind};
}
// xlsxwriter writes numbers with 16 significant digits; allow 1e-15 relative error.
function same(actual,expected,where){
 if(expected===null||actual===null)return assert.equal(actual,expected,where);
 assert.equal(actual.t,expected.t,where);
 if(actual.t==='n'||actual.t==='serial'){
  assert.ok(Math.abs(actual.v-expected.v)<=Math.abs(expected.v)*1e-15+1e-12,where+': '+actual.v+' vs '+expected.v);
  if(actual.t==='serial')assert.equal(actual.kind,expected.kind,where);
 }else{
  // SEC-05 policy: _xHHHH_ escapes for characters XML 1.0 forbids become U+FFFD.
  const e=typeof expected.v==='string'?{...expected,v:expected.v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'\ufffd')}:expected;
  assert.deepEqual(actual,e,where);
 }
}
function letters(n){let s='';while(n>0){const r=(n-1)%26;s=String.fromCharCode(65+r)+s;n=(n-1-r)/26;}return s;}
function parseRange(ref){const m=/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref);const col=l=>[...l].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);const a={r:+m[2],c:col(m[1])},b=m[3]?{r:+m[4],c:col(m[3])}:a;return {firstRow:a.r,lastRow:b.r,firstColumn:a.c,lastColumn:b.c};}
async function sheetRef(blob,name){const {discover}=await adapter;const d=await discover(blob);const s=d.sheets.find(x=>x.name===name);return {id:s.id,name:s.name};}
async function readAll(blob,location,hasHeaders=false,extra={}){
 const {read}=await adapter;const rows=[];
 const result=await read(blob,{location:{version:1,id:'loc-1',sourceId:'src-1',label:'x',...location},hasHeaders},{onRow:r=>{rows.push(r);},...extra});
 return {...result,data:rows};
}
async function checkGrid(file,grid){
 const blob=load(file),sheet=await sheetRef(blob,grid.sheet),address=parseRange(grid.range);
 const {data,columns,rows}=await readAll(blob,{kind:'cell-range',sheet,address});
 assert.equal(rows,address.lastRow-address.firstRow+1);assert.equal(columns,address.lastColumn-address.firstColumn+1);
 for(let r=0;r<data.length;r++){
  assert.equal(data[r].length,columns);
  for(let c=0;c<columns;c++){const ref=letters(address.firstColumn+c)+(address.firstRow+r);same(encode(data[r][c]),grid.cells[ref]??null,file+' '+ref);}
 }
}

test('xlsxwriter workbook: every value type, number format and visibility',async()=>{
 const {discover}=await adapter;const exp=EXPECTED['types.xlsx'];
 const d=await discover(load('types.xlsx'));
 assert.equal(d.format,'xlsx');assert.equal(d.dateSystem,'1900');
 assert.deepEqual(d.sheets.map(s=>({name:s.name,type:s.type,visibility:s.visibility,usedRange:s.usedRange&&(()=>{const u=s.usedRange;const a=letters(u.firstColumn)+u.firstRow,b=letters(u.lastColumn)+u.lastRow;return a===b?a:a+':'+b;})()})),exp.sheets);
 assert.deepEqual(d.unsupportedSheets.map(s=>[s.name,s.type]),[['Chart1','chartsheet']]);
 assert.deepEqual(d.locations.map(l=>[l.kind,l.sheet.name]),[['worksheet','Types'],['worksheet','Hidden'],['worksheet','Secret']]);
 assert.equal(d.details['ws-2'].visibility,'hidden');assert.equal(d.details['ws-3'].visibility,'veryHidden');
 const p=d.previews['ws-1'];assert.equal(p.headers,null);assert.equal(p.columnCount,4);assert.equal(p.rows.length,Math.min(50,p.rowCount));
 same(encode(p.rows[0][0]),{t:'s',v:'Label'},'preview');
 for(const g of exp.grids)await checkGrid('types.xlsx',g);
 assert.equal(d.diagnostics.formulasEvaluated,false);
 const {cells}=exp.grids[0];assert.deepEqual(cells[Object.keys(cells).find(k=>cells[k].t==='serial'&&cells[k].v===60)],{t:'serial',v:60,kind:'date'});
});
test('1904 date system, inline strings, LibreOffice output and hand-written OPC features',async()=>{
 const {discover}=await adapter;
 assert.equal((await discover(load('dates1904.xlsx'))).dateSystem,'1904');
 for(const file of ['dates1904.xlsx','inline.xlsx','lo-roundtrip.xlsx','raw-features.xlsx','macro.xlsm'])for(const g of EXPECTED[file].grids)await checkGrid(file,g);
 const raw=EXPECTED['raw-features.xlsx'],d=await discover(load('raw-features.xlsx'));
 const u=d.sheets[0].usedRange;assert.equal(letters(u.firstColumn)+u.firstRow+':'+letters(u.lastColumn)+u.lastRow,raw.usedRange);
 assert.equal(d.diagnostics.externalRelationships,raw.externalRelationships);assert.equal(d.diagnostics.externalLinkParts,raw.externalLinkParts);
 assert.equal(d.diagnostics.isoDateCells,raw.isoDateCells);
 assert.deepEqual(d.unresolved.map(x=>[x.name,x.reason]),[['Ext','external reference']]);
 const {read}=await adapter;const r=await readAll(load('dates1904.xlsx'),{kind:'worksheet',sheet:await sheetRef(load('dates1904.xlsx'),'Dates')});
 assert.equal(r.dateSystem,'1904');
});
test('every discovered location normalizes with source-location rules',async()=>{
 const {discover}=await adapter;const {normalizeLocation,normalizeSelection}=await locations;let n=0;
 for(const file of fs.readdirSync(DIR).filter(f=>/^(?!adv-).*\.xls[xm]$/.test(f))){
  const d=await discover(load(file)),source=fakeSource(d.format);
  for(const loc of d.locations){
   assert.deepEqual(Object.keys(loc).filter(k=>!['id','kind','label','sheet','table','name','scope','scopeSheet','address','anchor'].includes(k)),[],file);
   const n1=normalizeLocation({version:1,sourceId:'src-1',...loc},source);assert.equal(n1.id,loc.id);
   assert.ok(d.details[loc.id]&&d.previews[loc.id],file+' '+loc.id);n++;
   const p=d.previews[loc.id];assert.ok(p.rows.length<=50&&p.rows.reduce((s,r)=>s+r.length,0)<=10000);
  }
  if(d.locations.length)normalizeSelection(source,d.locations.slice(0,32).map(l=>({version:1,sourceId:'src-1',...l})));
 }
 assert.ok(n>=20);
});
test('Excel tables: header/totals policy, previews, reads and header mismatch',async()=>{
 const {discover}=await adapter;const d=await discover(load('tables.xlsx'));
 for(const t of EXPECTED['tables.xlsx'].tables){
  const loc=d.locations.find(l=>l.kind==='table'&&l.table.name===t.name),det=d.details[loc.id];
  assert.equal(loc.sheet.name,t.sheet);assert.equal(det.range,t.ref);assert.equal(det.headerRowCount,t.headerRowCount);assert.equal(det.totalsRowCount,t.totalsRowCount);
  assert.deepEqual(d.previews[loc.id].headers,t.headers);assert.equal(d.previews[loc.id].rowCount,t.rows.length);
  const r=await readAll(load('tables.xlsx'),loc,t.headerRowCount===1);
  assert.deepEqual(r.headers,t.headers);assert.equal(r.rows,t.rows.length);
  r.data.forEach((row,i)=>row.forEach((c,j)=>same(encode(c),t.rows[i][j],t.name)));
 }
 // Without hasHeaders the header row of a table is data; totals stay excluded.
 const sales=d.locations.find(l=>l.table?.name==='SalesTbl');
 const plain=await readAll(load('tables.xlsx'),sales,false);assert.equal(plain.headers,null);assert.equal(plain.rows,5);assert.equal(plain.data[0][0],'Region');
 const m=EXPECTED['mismatch.xlsx'].table,dm=await discover(load('mismatch.xlsx'));
 const ml=dm.locations.find(l=>l.kind==='table');
 assert.deepEqual(dm.previews[ml.id].headers,m.headers);assert.equal(dm.details[ml.id].headerMismatches,1);assert.equal(dm.diagnostics.tableHeaderMismatches,1);
 const mr=await readAll(load('mismatch.xlsx'),ml,true);assert.deepEqual(mr.headers,m.headers);assert.equal(mr.diagnostics.tableHeaderMismatches,1);
 mr.data.forEach((row,i)=>row.forEach((c,j)=>same(encode(c),m.rows[i][j],'mismatch')));
 await assert.rejects(readAll(load('tables.xlsx'),{...sales,table:{id:sales.table.id,name:'Other'}}),code('INVALID_SOURCE_LOCATION'));
 await assert.rejects(readAll(load('tables.xlsx'),{...sales,table:{id:'table-99',name:'SalesTbl'}}),code('INVALID_SOURCE_LOCATION'));
});
test('defined names: scopes, whole rows/columns clipped, unresolved and built-in names',async()=>{
 const {discover}=await adapter;const d=await discover(load('tables.xlsx')),exp=EXPECTED['tables.xlsx'];
 const fmt=a=>{const x=letters(a.firstColumn)+a.firstRow,y=letters(a.lastColumn)+a.lastRow;return x===y?x:x+':'+y;};
 const got={};for(const l of d.locations.filter(l=>l.kind==='named-range'))got[l.name+(l.scope==='worksheet'?'@'+l.scopeSheet.name:'')]={scope:l.scope,sheet:l.sheet.name,address:fmt(l.address)};
 assert.deepEqual(got,exp.names);
 assert.deepEqual(Object.fromEntries(d.unresolved.map(u=>[u.name,u.reason])),exp.unresolved);
 assert.deepEqual(d.builtInNames.map(b=>b.name),exp.builtIn);
 const block=d.locations.find(l=>l.name==='DataBlock'),r=await readAll(load('tables.xlsx'),block,true);
 assert.deepEqual(r.headers,['Region','Units','Price']);assert.equal(r.rows,4);
 const cols=d.locations.find(l=>l.name==='WholeCols'),rc=await readAll(load('tables.xlsx'),cols,false);
 assert.equal(rc.rows,6);assert.equal(rc.data[5][0],'Total');
 const local=d.locations.find(l=>l.name==='LocalName'&&l.scopeSheet.name==="It's"),rl=await readAll(load('tables.xlsx'),local,true);
 assert.deepEqual(rl.headers,['k','v']);assert.deepEqual(rl.data,[['a',1],['b',2]]);
 await assert.rejects(readAll(load('tables.xlsx'),{...block,address:{...block.address,lastRow:9}}),code('INVALID_SOURCE_LOCATION'));
 await assert.rejects(readAll(load('tables.xlsx'),{...block,name:'Konst'}),code('INVALID_SOURCE_LOCATION'));
 await assert.rejects(readAll(load('tables.xlsx'),{...local,scopeSheet:{id:'sheet-1',name:'Sales Data'}}),code('INVALID_SOURCE_LOCATION'));
});
test('dynamic-array spill ranges expose cached values only and verify the anchor',async()=>{
 const {discover}=await adapter;const d=await discover(load('spill.xlsx'));
 const spills=d.locations.filter(l=>l.kind==='spill-range');assert.equal(spills.length,1);// legacy CSE array (no cm) is not a spill
 const s=spills[0],exp=EXPECTED['spill.xlsx'].spills[0];
 assert.deepEqual(s.address,parseRange(exp.address));assert.deepEqual(s.anchor,{row:2,column:2});assert.equal(d.details[s.id].formulasEvaluated,false);
 const r=await readAll(load('spill.xlsx'),s);r.data.forEach((row,i)=>row.forEach((c,j)=>same(encode(c),exp.rows[i][j],'spill')));
 assert.deepEqual(d.previews[s.id].rows,[[1,2],[3,4],[5,6]]);
 await assert.rejects(readAll(load('spill.xlsx'),{...s,address:{...s.address,lastRow:5}}),code('INVALID_SOURCE_LOCATION'));
 await assert.rejects(readAll(load('spill.xlsx'),{...s,address:{firstRow:1,lastRow:2,firstColumn:5,lastColumn:5},anchor:{row:1,column:5}}),code('INVALID_SOURCE_LOCATION'));
});
test('sparse sheet with XFD1048576 is never densified; selections are limit-checked first',async()=>{
 const {discover}=await adapter;const blob=load('sparse.xlsx'),exp=EXPECTED['sparse.xlsx'];
 const before=process.memoryUsage().heapUsed,d=await discover(blob);
 const u=d.sheets[0].usedRange;assert.equal('A1:'+letters(u.lastColumn)+u.lastRow,exp.usedRange);
 const p=d.previews['ws-1'];assert.equal(p.rowCount,1048576);assert.equal(p.columnCount,16384);assert.equal(p.rows[0].length,2000,'header candidate row spans the dataset column ceiling (V-02)');assert.equal(p.rows[1].length,200);assert.equal(p.rows.length,41);assert.ok(p.rows.reduce((n,r)=>n+r.length,0)<=10000);assert.equal(p.truncated,true);
 assert.ok(process.memoryUsage().heapUsed-before<64*1048576);
 for(const g of exp.grids)await checkGrid('sparse.xlsx',g);
 const sheet=await sheetRef(blob,'Sparse');let called=0,started=0;
 const over=[{kind:'worksheet',sheet},{kind:'cell-range',sheet,address:{firstRow:1,lastRow:10,firstColumn:1,lastColumn:2001}},
  {kind:'cell-range',sheet,address:{firstRow:1,lastRow:500002,firstColumn:1,lastColumn:1}},{kind:'cell-range',sheet,address:{firstRow:1,lastRow:5001,firstColumn:1,lastColumn:1000}}];
 for(const loc of over)await assert.rejects(readAll(blob,loc,false,{onRow:()=>{called++;},onStart:()=>{started++;}}),code('DATASET_LIMIT'));
 assert.equal(called,0);assert.equal(started,0);
 const ok=await readAll(blob,{kind:'cell-range',sheet,address:{firstRow:1,lastRow:500001,firstColumn:1,lastColumn:1}},true,{onRow:()=>{}});
 assert.equal(ok.rows,500000);assert.deepEqual(ok.headers,['start']);
});
test('read: async onRow is awaited, onStart precedes rows, progress is monotonic and bounded',async()=>{
 const {read}=await adapter;const blob=load('types.xlsx'),sheet=await sheetRef(blob,'Types');
 let active=0,max=0,rows=0;const order=[],progress=[];
 const result=await read(blob,{location:{version:1,id:'l',sourceId:'s',label:'x',kind:'worksheet',sheet},hasHeaders:true},{
  onStart:async info=>{order.push(['start',info]);await new Promise(r=>setTimeout(r,2));},
  onRow:async cells=>{if(!rows)order.push(['row']);active++;max=Math.max(max,active);rows++;await new Promise(r=>setTimeout(r,1));active--;},
  onProgress:b=>progress.push(b)});
 assert.equal(max,1);assert.equal(rows,result.rows);assert.equal(order[0][0],'start');assert.equal(order[1][0],'row');
 assert.deepEqual(order[0][1].headers,['Label','Value',null,'Note']);assert.equal(order[0][1].columns,4);assert.equal(order[0][1].dateSystem,'1900');
 assert.equal(result.dateSystem,'1900');assert.deepEqual(result.headers,['Label','Value',null,'Note']);
 assert.ok(progress.length>1);for(let i=1;i<progress.length;i++)assert.ok(progress[i]>progress[i-1]);
 assert.equal(progress.at(-1),blob.size);
 const big=load('large.xlsx'),large=await sheetRef(big,'Large');let n=0;const prog=[];
 let atFirstRow=-1;
 const r=await readAll(big,{kind:'worksheet',sheet:large},true,{onRow:c=>{if(atFirstRow<0)atFirstRow=prog.at(-1);assert.deepEqual(c,[n,n*2,n%7]);n++;},onProgress:b=>prog.push(b)});
 assert.ok(atFirstRow<big.size*0.75,'two-pass read keeps progress headroom for the emitting pass');
 assert.equal(r.rows,EXPECTED['large.xlsx'].rows);assert.deepEqual(r.headers,['i','double','mod']);
 assert.ok(prog.every((b,i)=>b<=big.size&&(!i||b>prog[i-1])));assert.equal(prog.at(-1),big.size);
});
test('cancellation stops discovery and reading mid-sheet',async()=>{
 const {discover,read}=await adapter;const blob=load('large.xlsx'),sheet=await sheetRef(blob,'Large');
 const c1=new AbortController();let seen=0;
 await assert.rejects(discover(blob,{},{signal:c1.signal,onProgress:b=>{seen=b;if(b>2000)c1.abort();}}),code('ABORTED'));
 assert.ok(seen<blob.size);
 const c2=new AbortController();let rows=0;
 await assert.rejects(read(blob,{location:{version:1,id:'l',sourceId:'s',label:'x',kind:'worksheet',sheet},hasHeaders:false},{signal:c2.signal,onRow:async()=>{if(++rows===100)c2.abort();}}),code('ABORTED'));
 assert.equal(rows,100);
 const c3=new AbortController();c3.abort();await assert.rejects(discover(blob,{},{signal:c3.signal}),code('ABORTED'));
});
test('adversarial packages fail closed with contract error codes',async()=>{
 const {discover}=await adapter;
 const want={'adv-doctype.xlsx':'INVALID_SOURCE_DATA','adv-billion-laughs.xlsx':'INVALID_SOURCE_DATA','adv-entity.xlsx':'INVALID_SOURCE_DATA','adv-deep.xlsx':'DATASET_LIMIT',
  'adv-attributes.xlsx':'DATASET_LIMIT','adv-utf8.xlsx':'INVALID_SOURCE_DATA','adv-traversal.xlsx':'INVALID_SOURCE_DATA','adv-absolute-target.xlsx':'INVALID_SOURCE_DATA',
  'adv-no-content-types.xlsx':'INVALID_SOURCE_DATA','adv-duplicate-cell.xlsx':'INVALID_SOURCE_DATA','adv-decreasing-cell.xlsx':'INVALID_SOURCE_DATA','adv-decreasing-row.xlsx':'INVALID_SOURCE_DATA',
  'adv-sst-range.xlsx':'INVALID_SOURCE_DATA','adv-unknown-error.xlsx':'INVALID_SOURCE_DATA','adv-bad-boolean.xlsx':'INVALID_SOURCE_DATA','adv-bad-number.xlsx':'INVALID_SOURCE_DATA',
  'adv-pi.xlsx':'INVALID_SOURCE_DATA','adv-template.xlsx':'UNSUPPORTED_SOURCE','adv-bad-ref.xlsx':'INVALID_SOURCE_DATA','adv-ratio.xlsx':'DATASET_LIMIT'};
 assert.deepEqual(Object.keys(want).sort(),EXPECTED.adversarial);
 for(const [file,c] of Object.entries(want))await assert.rejects(discover(load(file)),e=>e.code===c&&e.message.length<120&&!e.message.includes('passwd'),file);
 await assert.rejects(discover(load('legacy-ole.xls')),code('UNSUPPORTED_SOURCE'));
 const ole=Buffer.alloc(1024);Buffer.from([0xD0,0xCF,0x11,0xE0,0xA1,0xB1,0x1A,0xE1]).copy(ole);await assert.rejects(discover(new Blob([ole])),code('UNSUPPORTED_SOURCE'));
 const full=bytes('types.xlsx');
 for(const cut of [full.length-1,full.length-30,Math.floor(full.length/2),100])await assert.rejects(discover(new Blob([full.subarray(0,cut)])),code('INVALID_SOURCE_DATA'));
 await assert.rejects(discover(new Blob([Buffer.alloc(100,7)])),code('INVALID_SOURCE_DATA'));
 await assert.rejects(discover(new Blob([])),code('INVALID_SOURCE_DATA'));
 await assert.rejects(discover(load('macro.xlsm'),{format:'xlsx'}),code('UNSUPPORTED_SOURCE'));
 await assert.rejects(discover(load('types.xlsx'),{format:'xlsm'}),code('UNSUPPORTED_SOURCE'));
});
test('xlsm macro project, external link parts and connections are never read',async()=>{
 const {discover}=await adapter;
 // Corrupt the CRC of vbaProject.bin in both headers: any extraction would fail.
 const corrupt=(buf,name)=>{const b=Buffer.from(buf),n=Buffer.from(name);let hits=0;
  for(let i=0;i<b.length-4;i++){const sig=b.readUInt32LE(i);
   if(sig===0x04034b50&&b.subarray(i+30,i+30+n.length).equals(n)&&b.readUInt16LE(i+26)===n.length){b.writeUInt32LE((b.readUInt32LE(i+14)^1)>>>0,i+14);hits++;}
   if(sig===0x02014b50&&b.subarray(i+46,i+46+n.length).equals(n)&&b.readUInt16LE(i+28)===n.length){b.writeUInt32LE((b.readUInt32LE(i+16)^1)>>>0,i+16);hits++;}}
  assert.equal(hits,2,name);return new Blob([b]);};
 const d=await discover(corrupt(bytes('macro.xlsm'),'xl/vbaProject.bin'));
 assert.equal(d.format,'xlsm');assert.equal(d.diagnostics.macroProject,true);
 const r=await readAll(corrupt(bytes('macro.xlsm'),'xl/vbaProject.bin'),{kind:'worksheet',sheet:d.locations[0].sheet});assert.deepEqual(r.data,[['m',1]]);
 const e=await discover(corrupt(bytes('raw-features.xlsx'),'xl/externalLinks/externalLink1.xml'));assert.equal(e.diagnostics.externalLinkParts,1);
});
test('read validates the location against the workbook',async()=>{
 const blob=load('types.xlsx'),sheet=await sheetRef(blob,'Types');
 for(const loc of [{kind:'worksheet',sheet:{id:sheet.id,name:'Renamed'}},{kind:'worksheet',sheet:{id:'sheet-99',name:'Types'}},{kind:'worksheet',sheet:{id:'sheet-4',name:'Chart1'}},
  {kind:'table',sheet,table:{id:'table-1',name:'Nope'}},{kind:'bogus',sheet},{kind:'cell-range',sheet,address:{firstRow:0,lastRow:1,firstColumn:1,lastColumn:1}}])
  await assert.rejects(readAll(blob,loc),code('INVALID_SOURCE_LOCATION'),JSON.stringify(loc));
 const {read}=await adapter;
 await assert.rejects(read(blob,{location:{kind:'worksheet',sheet},hasHeaders:'yes'},{onRow(){}}),code('INVALID_SOURCE_LOCATION'));
 await assert.rejects(read(blob,{location:{kind:'worksheet',sheet}},{}),TypeError);
 // A user-typed cell range outside the used range yields all-null rows.
 const r=await readAll(blob,{kind:'cell-range',sheet,address:{firstRow:100,lastRow:102,firstColumn:7,lastColumn:8}});
 assert.deepEqual(r.data,[[null,null],[null,null],[null,null]]);
});
test('number format classification and safe relationship resolution',async()=>{
 const {classifyNumberFormat:k,resolveTarget,resolveDefinedName}=await adapter;
 const cases={'General':'general','0.00':'general','0%':'percent','0.0E+00':'general','@':'general','yyyy-mm-dd':'date','d/m/yy':'date','mmm':'date','mm/dd':'date',
  'hh:mm':'time','h:mm AM/PM':'time','mm:ss':'time','[h]:mm:ss':'general','[mm]:ss':'general','[ss]':'general','m/d/yyyy h:mm':'datetime','yyyy-mm-dd hh:mm:ss.000':'datetime',
  '"Date: "0':'general','\\d0':'general','[Red]0.00;[Blue]-0.00':'general','[$-409]mmmm d, yyyy':'date','[$€-2] #,##0.00':'general','_(* #,##0_)':'general','0.00" h"':'general',
  'dd" days"':'date','#,##0;"m"':'general','A/P':'time','[<=9999999]###-####;(###) ###-####':'general'};
 for(const [f,want] of Object.entries(cases))assert.equal(k(f),want,f);
 assert.equal(resolveTarget('xl/workbook.xml','worksheets/sheet1.xml'),'xl/worksheets/sheet1.xml');
 assert.equal(resolveTarget('xl/workbook.xml','worksheets/sheet%31.xml'),'xl/worksheets/sheet1.xml');
 assert.equal(resolveTarget('xl/worksheets/sheet1.xml','../tables/table1.xml'),'xl/tables/table1.xml');
 assert.equal(resolveTarget('xl/workbook.xml','/xl/styles.xml'),'xl/styles.xml');
 for(const t of ['../../x.xml','http://evil/x','file:///etc/passwd','//host/share','a\\b.xml','%2e%2e/%2e%2e/x','a%2fb.xml','a%5cb.xml','x.xml?y','x.xml#f','%zz','','/'])assert.throws(()=>resolveTarget('xl/workbook.xml',t),code('INVALID_SOURCE_DATA'),t);
 const sheets=[{name:'Data',type:'worksheet'},{name:"It's here",type:'worksheet'},{name:'Chart',type:'chartsheet'}];
 assert.deepEqual(resolveDefinedName("'It''s here'!$A$1:$B$2",sheets).rect,{firstRow:1,lastRow:2,firstColumn:1,lastColumn:2});
 assert.deepEqual(resolveDefinedName('data!B9:A1',sheets).rect,{firstRow:1,lastRow:9,firstColumn:1,lastColumn:2});
 for(const [t,reason] of [['Chart!$A$1','refers to a non-worksheet sheet'],['Nope!A1','unknown sheet'],["'Data:Other'!A1",'3-D reference'],['Data!$A$1:$C','not a single range reference (formula or constant)'],['Data!XFE1','reference outside the sheet grid'],['Data!A0','reference outside the sheet grid'],['OFFSET(Data!A1,0,0,2)','not a single range reference (formula or constant)']])
  assert.equal(resolveDefinedName(t,sheets).reason,reason,t);
});
test('raw cells satisfy the shared cell contract',async()=>{
 const {rawCellKind}=await cellsMod;const {discover}=await adapter;
 for(const file of ['types.xlsx','raw-features.xlsx']){const d=await discover(load(file));for(const p of Object.values(d.previews))for(const row of p.rows)for(const c of row)assert.notEqual(rawCellKind(c),'invalid');}
});

test('SEC-03/05: number format classification is linear and escapes cannot smuggle control characters',async()=>{const m=await import('../pyplot/core/ingest/xlsx-adapter.mjs');
 const t=performance.now();for(let i=0;i<10;i++)m.classifyNumberFormat('m'.repeat(65534));assert.ok(performance.now()-t<2000,'classification should be linear');
 assert.equal(m.classifyNumberFormat('yyyy-mm-dd hh:mm'),'datetime');assert.equal(m.classifyNumberFormat('mm:ss'),'time');assert.equal(m.classifyNumberFormat('d mmm'),'date');});
test('DZ-03/04 workbook deadline and expansion budget remain cumulative across archive passes',async()=>{const {checkWorkbookTask,chargeWorkbookExpansion}=await adapter;const MiB=1048576,ctx={signal:null,deadline:100,expandedRead:0};checkWorkbookTask(ctx,99);assert.throws(()=>checkWorkbookTask(ctx,100),code('TIMEOUT'));assert.equal(chargeWorkbookExpansion(ctx,120*MiB),120*MiB);assert.equal(chargeWorkbookExpansion(ctx,80*MiB),200*MiB);assert.throws(()=>chargeWorkbookExpansion(ctx,1),code('DATASET_LIMIT'));assert.equal(ctx.expandedRead,200*MiB);const ctl=new AbortController();ctl.abort();assert.throws(()=>checkWorkbookTask({...ctx,signal:ctl.signal},0),code('ABORTED'));});
