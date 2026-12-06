const {test}=require('node:test');const assert=require('node:assert/strict');
const typing=import('../pyplot/core/ingest/typing.mjs');const cells=import('../pyplot/core/ingest/cells.mjs');const enc=import('../pyplot/core/ingest/batch-encoder.mjs');const proto=import('../pyplot/core/ingestion-protocol.mjs');
const cfg=(...cols)=>({columns:cols.map((c,i)=>({name:'C'+i,...c}))});
test('typing applies explicit grammars and counts missing, blank, token, error and uncached cells',async()=>{const {createTyping}=await typing,{errorCell,serialCell,UNCACHED}=await cells;
 const t=createTyping(cfg({type:'number',missingTokens:['NA']},{type:'text'},{type:'boolean'},{type:'integer'}));
 assert.deepEqual(t.row(['1.5','00123','TRUE','42'],1),[1.5,'00123',true,42]);
 assert.deepEqual(t.row(['NA',7,'false',null],2),[null,'7',false,null]);
 assert.deepEqual(t.row([errorCell('#N/A'),null,'',UNCACHED],3),[null,null,null,null]);
 assert.deepEqual(t.row(['-2e3',true,'True',5],4),[-2000,'TRUE',true,5]);
 const r=t.report();assert.equal(r.invalid,0);assert.equal(r.columns[0].token,1);assert.equal(r.columns[0].error,1);assert.equal(r.columns[2].blank,1);assert.equal(r.columns[3].uncached,1);assert.equal(r.columns[1].convertedText,2);});
test('typing rejects instead of coercing',async()=>{const {createTyping}=await typing,{serialCell}=await cells;
 const t=createTyping(cfg({type:'number'},{type:'integer'},{type:'boolean'},{type:'date'},{type:'text'}));
 for(const [row,col] of [[['1,5',1,true,null,'x'],0],[[' 1',1,true,null,'x'],0],[['0x10',1,true,null,'x'],0],[['1',1.5,true,null,'x'],1],[['1',1,1,null,'x'],2],[['1',1,'yes',null,'x'],2],[['1',1,true,45000,'x'],3],[['1',1,true,'2026-13-01','x'],3],[['1',1,true,null,serialCell(1,'date')],4]]){const before=t.invalidCount;t.row(row,9);assert.equal(t.invalidCount,before+1,JSON.stringify(row));}
 assert.ok(t.report().examples.length>0);});
test('decimal comma, trimming and Excel serial dates/times/datetimes in both date systems',async()=>{const {createTyping}=await typing,{serialCell}=await cells;
 const t=createTyping(cfg({type:'number'},{type:'date'},{type:'time'},{type:'datetime'}),{parser:{decimalSeparator:',',trimWhitespace:true}});
 assert.deepEqual(t.row(['1,25',serialCell(45658,'date'),serialCell(0.5,'time'),serialCell(45658.25,'datetime')],1),[1.25,20089,43200000,20089*86400000+21600000]);
 const t60=createTyping(cfg({type:'date'}));t60.row([serialCell(60,'date')],1);assert.equal(t60.invalidCount,1);
 const t1904=createTyping(cfg({type:'date'}),{dateSystem:'1904'});assert.deepEqual(t1904.row([serialCell(0,'date')],1),[-24107]);});
test('datetime wall times resolve in the declared zone; DST gaps and folds are invalid',async()=>{const {createTyping}=await typing;
 const t=createTyping(cfg({type:'datetime',temporal:{timezone:'America/New_York'}}));
 assert.deepEqual(t.row(['2026-06-01T12:00:00'],1),[Date.UTC(2026,5,1,16)]);assert.deepEqual(t.row(['2026-06-01T12:00:00Z'],2),[Date.UTC(2026,5,1,12)]);
 t.row(['2026-03-08T02:30:00'],3);t.row(['2026-11-01T01:30:00'],4);assert.equal(t.invalidCount,2);});
test('durations need a unit and whole milliseconds',async()=>{const {createTyping}=await typing;const t=createTyping(cfg({type:'duration',temporal:{durationUnit:'s'}}));assert.deepEqual(t.row(['1.5'],1),[1500]);t.row(['0.0001'],2);assert.equal(t.invalidCount,1);const u=createTyping(cfg({type:'duration'}));u.row([5],1);assert.equal(u.invalidCount,1);});
test('mixed columns keep each kind exactly',async()=>{const {createTyping}=await typing,{serialCell}=await cells;const t=createTyping(cfg({type:'mixed'}));assert.deepEqual(t.row(['a'],1),['a']);assert.deepEqual(t.row([3],1),[3]);assert.deepEqual(t.row([false],1),[false]);assert.deepEqual(t.row([serialCell(2,'date')],1),[2]);});
test('batch encoder produces protocol-valid batches within the byte budget',async()=>{const {createBatchEncoder}=await enc,{validateBatch,createDictionaryState}=await proto;
 const e=createBatchEncoder({encodings:['number','text','boolean','mixed','date'],maxBatchBytes:4096});const id={requestId:'r',epoch:1,taskId:'t'};let seq=0,rows=0;const batches=[];const dicts=createDictionaryState(5);let metadata=0;
 for(let i=0;i<1000;i++){const b=e.push([i%7?i:null,'v'+(i%50),i%3?i%2===0:null,i%4===0?'x'+i:i%4===1?i:i%4===2?true:null,i]);if(b)batches.push(b);}
 const last=e.flush();if(last)batches.push(last);
 for(const b of batches){const v=validateBatch({protocol:1,kind:'batch',...id,sequence:++seq,rowCount:b.rowCount,columns:b.columns},id,{width:5,maxBatchBytes:4096,dictionaries:dicts.state});dicts.apply(v.additions);metadata+=v.metadataUnits;rows+=v.rows;assert.ok(v.bytes<=4096);}
 assert.equal(rows,1000);assert.ok(batches.length>1);
 // 50 repeated labels are charged once per task, not once per batch.
 assert.equal(dicts.state[1].list.length,50);assert.ok(metadata<5*batches.length+50*4+250*6+batches.length*4);
 const first=batches[0].columns;assert.equal(first[0].valid[0],0);assert.equal(first[2].values[0],0);assert.equal(first[2].values[1],1);assert.equal(first[3].tags[0],2);assert.equal(first[3].tags[2],4);});
test('a single row larger than the batch budget fails closed',async()=>{const {createBatchEncoder}=await enc;const e=createBatchEncoder({encodings:['text'],maxBatchBytes:128});assert.throws(()=>e.push(['x'.repeat(100)]),e=>e.code==='DATASET_LIMIT');});
test('protocol revives preview cells, rejects forged ones and bounds discovery/failure messages',async()=>{const p=await proto;const id={requestId:'r',epoch:1,taskId:'t'};
 assert.deepEqual(p.reviveRawCell({error:'#N/A'}),{error:'#N/A'});assert.ok(Object.isFrozen(p.reviveRawCell({serial:1,kind:'date'})));
 for(const bad of [{error:'#EVIL'},{serial:1,kind:'date',x:1},{uncached:1},NaN,[1],{__proto__:{error:'#N/A'}}])assert.throws(()=>p.reviveRawCell(bad));
 const d=p.validateDiscovery({protocol:1,kind:'discovery',...id,discovery:{format:'csv',locations:[{id:'file',kind:'file'}],previews:{file:{headers:['a'],rows:[[1,'x',null,{error:'#N/A'}]],rowCount:1,columnCount:4}}}},id);
 assert.equal(d.previews.file.rows[0][3].error,'#N/A');
 assert.throws(()=>p.validateDiscovery({protocol:1,kind:'discovery',...id,discovery:{locations:[],previews:{x:{rows:Array(51).fill([1])}}}},id));
 assert.throws(()=>p.validateDiscovery({protocol:1,kind:'discovery',...id,discovery:{locations:[{a:'x'.repeat(500000)}],previews:{}}},id));
 assert.equal(p.validateFailure({protocol:1,kind:'failure',...id,code:'INVALID_SOURCE_DATA',message:'Row 2 bad'},id).code,'INVALID_SOURCE_DATA');
 for(const f of [{code:'EVIL',message:'x'},{code:'DATASET_LIMIT',message:'a\nb'},{code:'DATASET_LIMIT',message:'x'.repeat(301)}])assert.throws(()=>p.validateFailure({protocol:1,kind:'failure',...id,...f},id));
 const req=p.normalizeIngestionRequest({mode:'import',format:'csv',options:{hasHeaders:true},import:{columns:[{name:'A',type:'number',missingTokens:['NA']}],headers:['A'],parser:{decimalSeparator:','}}});assert.equal(req.import.columns[0].type,'number');
 for(const bad of [{mode:'run',format:'csv',options:{}},{mode:'discover',format:'exe',options:{}},{mode:'discover',format:'csv',options:{},extra:1},{mode:'import',format:'csv',options:{},import:{columns:[{name:'A',type:'evil'}],headers:[null],parser:{}}}])assert.throws(()=>p.normalizeIngestionRequest(bad));});
test('stage accounts numeric, boolean, text, mixed and missing values independently of the child',async()=>{const {validateBatch}=await proto;const id={requestId:'r',epoch:1,taskId:'t'};
 const v=validateBatch({protocol:1,kind:'batch',...id,sequence:1,rowCount:2,columns:[{kind:'number',values:new Float64Array([1,0]),valid:new Uint8Array([1,0])},{kind:'boolean',values:new Uint8Array([0,2])},{kind:'text',codes:new Uint32Array([1,0]),dictionary:['a']},{kind:'mixed',tags:new Uint8Array([0,3]),numbers:new Float64Array(2),codes:new Uint32Array(2),dictionary:[]}]},id,{width:4,maxBatchBytes:4096});
 assert.deepEqual({...v.values},{numeric:1,boolean:1,text:1,mixed:1,missing:4});});
test('task-scoped dictionaries reject repeated, unused or out-of-range entries across batches',async()=>{const {validateBatch,createDictionaryState}=await proto;const id={requestId:'r',epoch:1,taskId:'t'};const d=createDictionaryState(1);
 const b=(seq,codes,dictionary)=>({protocol:1,kind:'batch',...id,sequence:seq,rowCount:codes.length,columns:[{kind:'text',codes:Uint32Array.from(codes),dictionary}]});
 const v1=validateBatch(b(1,[1,2,1],['a','b']),id,{width:1,maxBatchBytes:4096,dictionaries:d.state});d.apply(v1.additions);
 const v2=validateBatch(b(2,[2,3,0],['c']),id,{width:1,maxBatchBytes:4096,dictionaries:d.state});assert.equal(v2.metadataUnits,1+2);d.apply(v2.additions);
 for(const [codes,dict] of [[[1],['a']],[[4],[]],[[1],['z']],[[5],['z']]])assert.throws(()=>validateBatch(b(3,codes,dict),id,{width:1,maxBatchBytes:4096,dictionaries:d.state}),e=>e.code==='INVALID_INGESTION_PROTOCOL',JSON.stringify([codes,dict]));});

test('audit remediation: serials, rounding, tokens, precision and durations (DATA-02/03/04/05/09/10/11/12)',async()=>{const {createTyping}=await typing,{serialCell}=await cells;
 const n=createTyping(cfg({type:'number',missingTokens:['-999']},{type:'mixed'}));
 n.row([serialCell(45292,'date'),serialCell(45292,'date')],1);assert.equal(n.invalidCount,1);assert.equal(n.report().columns[1].dateAsNumber,1);
 assert.deepEqual(n.row([-999,'x'],2),[null,'x']);assert.deepEqual(n.row(['-999','y'],3),[null,'y']);
 n.row(['12345678901234567890',1],4);assert.equal(n.invalidCount,2);assert.deepEqual(n.row(['1234567890123456',1],5),[1234567890123456,1]);
 const d=createTyping(cfg({type:'duration',temporal:{durationUnit:'h'}},{type:'duration',temporal:{durationUnit:'s'}},{type:'duration',temporal:{durationUnit:'d'}}));
 assert.deepEqual(d.row(['1.15','1.005',45296/86400],1),[4140000,1005,45296000]);d.row(['0.0000001','1',1],2);assert.equal(d.invalidCount,1);
 const t=createTyping(cfg({type:'time'},{type:'datetime'},{type:'date'},{type:'datetime'},{type:'text'}));
 assert.deepEqual(t.row([serialCell(0.9999999999,'time'),serialCell(45292.9999999999,'datetime'),serialCell(1,'date'),serialCell(1.5,'datetime'),-0],1),[0,Date.UTC(2024,0,2),-25567,Date.UTC(1900,0,1,12),'-0']);
 t.row([serialCell(1.5,'time'),serialCell(0.5,'time'),serialCell(0,'date'),null,null],2);assert.equal(t.invalidCount,3);});
test('SEC-01/02/06/07: discovery, failure and report messages are bounded and prototype-safe',async()=>{const p=await proto;const id={requestId:'r',epoch:1,taskId:'t'};
 const disc=previews=>({protocol:1,kind:'discovery',...id,discovery:{format:'xlsx',locations:[],previews}});
 const big='x'.repeat(4097);assert.throws(()=>p.validateDiscovery(disc({a:{headers:null,rows:[[big]]}}),id),/text/i);
 const rows=Array.from({length:30},()=>Array(4).fill('y'.repeat(1000)));assert.throws(()=>p.validateDiscovery(disc({a:{headers:null,rows}}),id));
 const many={};for(let i=0;i<30;i++)many['p'+i]={headers:null,rows:Array.from({length:25},()=>['z'.repeat(4000)])};assert.throws(()=>p.validateDiscovery(disc(many),id),/bounds/);
 const evil=JSON.parse('{"__proto__":{"headers":["evil"],"rows":[]}}');assert.throws(()=>p.validateDiscovery(disc(evil),id));
 const ok=p.validateDiscovery(disc({file:{headers:['a'],rows:[[1]]}}),id);assert.equal(Object.getPrototypeOf(ok.previews),null);
 for(const code of ['ABORTED','TIMEOUT'])assert.throws(()=>p.validateFailure({protocol:1,kind:'failure',...id,code,message:'x'},id));
 assert.equal(p.validateFailure({protocol:1,kind:'failure',...id,code:'INVALID_SOURCE_DATA',message:'‮txt.exe​ bad'},id).message,'txt.exe bad');
 const col={index:0,present:1,missing:0,blank:0,token:0,error:0,uncached:0,convertedText:0,dateAsNumber:0,invalid:0};
 assert.equal(p.validateReport({protocol:1,kind:'report',...id,report:{rows:1,invalid:0,columns:[col],examples:[]}},id).rows,1);
 for(const bad of [{columns:[{...col,index:'constructor'}],examples:[]},{columns:[{...col,invalid:'lots'}],examples:[]},{columns:[col],examples:[{row:'x',column:0,reason:'r'}]},{columns:[col],examples:[{row:1,column:5,reason:'r'}]}])assert.throws(()=>p.validateReport({protocol:1,kind:'report',...id,report:{rows:1,invalid:0,...bad}},id));});
test('V-07 time columns never drop a date part; time-only cells convert exactly in both date systems',async()=>{const {createTyping}=await typing,{serialCell}=await cells;
 for(const dateSystem of ['1900','1904']){
  const t=createTyping(cfg({type:'time'}),{dateSystem});
  assert.deepEqual(t.row([serialCell(0.5,'time')],1),[43200000]);
  assert.deepEqual(t.row([serialCell(0.25,'datetime')],2),[21600000],'a datetime-formatted cell with no date part is a time');
  assert.deepEqual(t.row([serialCell(0.999999999,'time')],3),[0],'a fraction rounding to 24:00 becomes 00:00 (DATA-10)');
  t.row([serialCell(45658.25,'datetime')],4);t.row([serialCell(1.5,'time')],5);t.row([serialCell(45658,'date')],6);
  assert.equal(t.invalidCount,3,dateSystem);
  assert.match(JSON.stringify(t.report().examples),/date would be lost/);
  const dt=createTyping(cfg({type:'datetime'}),{dateSystem});
  assert.equal(dt.row([serialCell(45658.25,'datetime')],1)[0]%86400000,21600000,'datetime columns keep date and time');
 }
});
test('V-15 every typed cell has exactly one outcome, and inconsistent reports are rejected at the trust boundary',async()=>{
 const {createTyping}=await typing,{serialCell,errorCell,UNCACHED}=await cells,p=await import('../pyplot/core/ingestion-protocol.mjs');
 const types=['number','integer','text','boolean','date','time','datetime','duration','mixed','unknown'];
 const pool=[null,'','NA',' 1','1','1.5','-0','abc','TRUE','false',0,-0,2.5,1e300,true,false,serialCell(45000,'date'),serialCell(0.5,'time'),serialCell(45000.5,'datetime'),errorCell('#N/A'),UNCACHED,'2026-01-02','10:30','2026-01-02T10:30:00','P1D','1e400','123456789012345678'];
 let s=7;const r=()=>(s=(s*1103515245+12345)>>>0)/2**32;
 const t=createTyping({columns:types.map((type,i)=>({name:'C'+i,type,...(i%3===0?{missingTokens:['NA']}:{})}))});
 const rows=500;for(let i=1;i<=rows;i++)t.row(types.map(()=>pool[Math.floor(r()*pool.length)]),i);
 const rep=t.report();
 for(const c of rep.columns){const outcomes=c.present+c.missing+c.blank+c.token+c.error+c.uncached+c.invalid;assert.equal(outcomes,rows,'column '+c.index);assert.ok(c.convertedText+c.dateAsNumber<=c.present);}
 const id={requestId:'r',epoch:1,taskId:'t'},msg=report=>({protocol:1,kind:'report',...id,report});
 const clean={rows,invalid:rep.invalid,columns:rep.columns.map(({name,...c})=>c),examples:rep.examples.map(({row,column,reason})=>({row,column,reason}))};
 assert.equal(p.validateReport(msg(clean),id).rows,rows);
 const col=clean.columns[0];
 const forged=[
  {...clean,rows:rows+1},                                              // counters no longer cover every row
  {...clean,invalid:clean.invalid+1},                                  // total differs from column sum
  {...clean,columns:clean.columns.map((c,i)=>i?c:{...c,present:c.present+1})},
  {...clean,columns:clean.columns.map((c,i)=>i?c:{...c,convertedText:c.present+1})},
  {...clean,examples:[...clean.examples.slice(0,1).map(e=>({...e,row:rows+5}))]},
  {rows:1,invalid:0,columns:[{...col,present:1,missing:0,blank:0,token:0,error:0,uncached:0,invalid:0,convertedText:0,dateAsNumber:0}],examples:[{row:1,column:0,reason:'r'}]},
  {rows:600000,invalid:0,columns:[{...col,present:600000,missing:0,blank:0,token:0,error:0,uncached:0,invalid:0,convertedText:0,dateAsNumber:0}],examples:[]},
  {...clean,columns:clean.columns.map((c,i)=>i?c:{...c,present:-1})},
 ];
 for(const f of forged)assert.throws(()=>p.validateReport(msg(f),id),JSON.stringify(f).slice(0,80));
});
