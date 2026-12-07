const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const mod=import('../pyplot/core/ingest/delimited-adapter.mjs');
const DIR=path.join(__dirname,'fixtures','delimited');const MANIFEST=JSON.parse(fs.readFileSync(path.join(DIR,'manifest.json'),'utf8'));
const bytesOf=f=>fs.readFileSync(path.join(DIR,f));
const invalid=e=>e.code==='INVALID_SOURCE_DATA',limited=e=>e.code==='DATASET_LIMIT',badConfig=e=>e.code==='INVALID_CONFIGURATION';
// Python's csv module does not distinguish "" from an empty unquoted field.
const flat=rows=>rows.map(r=>r.map(v=>v===null?'':v));
const reqFor=e=>({format:e.file.endsWith('.tsv')?'tsv':'csv',delimiter:e.delimiter,encoding:e.encoding??undefined,hasHeaders:false});
function rng(seed){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/2**32;};}
function streamChunks(createDelimitedStream,request,chunks){const s=createDelimitedStream(request);for(const c of chunks)s.write(new Uint8Array(c));return s.end();}
const text=(t,o={})=>mod.then(m=>m.parseDelimitedText(t,{hasHeaders:false,...o}));
const RECTANGULAR=MANIFEST.filter(e=>e.file!=='ragged.csv');

test('fixtures match independent Python csv results through read(), discover() and raw tokenization',async()=>{
 const {read,discover,tokenizeDelimited}=await mod;const {decodeText}=await import('../pyplot/core/ingest/text-decoder.mjs');
 assert.ok(MANIFEST.length>=16);
 for(const e of MANIFEST){
  const b=bytesOf(e.file),dec=decodeText(new Uint8Array(b),{encoding:e.encoding??undefined});
  assert.equal(dec.bom,e.bom??null,e.file);
  assert.deepEqual(flat(tokenizeDelimited(dec.text,{delimiter:e.delimiter}).records),e.records,e.file);
 }
 for(const e of RECTANGULAR){
  const r=await read(new Blob([bytesOf(e.file)]),reqFor(e));
  assert.deepEqual(flat(r.data),e.records,e.file);assert.equal(r.rows,e.records.length);assert.equal(r.columns,e.records[0].length);assert.equal(r.headers,null);
  for(const row of r.data)for(const v of row)assert.ok(v===null||typeof v==='string');
  // Detection (no explicit delimiter) agrees with the delimiter the fixture was written with.
  const {delimiter,...auto}=reqFor(e);const d=await discover(new Blob([bytesOf(e.file)]),{...auto,hasHeaders:true});
  assert.equal(d.diagnostics.delimiter,e.delimiter,e.file);assert.equal(d.previews.file.rowCount,e.records.length-1);assert.deepEqual(d.previews.file.headers,e.records[0].map(h=>h===''?null:h));
 }
});
test('every byte split point (small fixtures), single-byte chunks and seeded random chunking give identical rows',async()=>{
 const {createDelimitedStream}=await mod;let runs=0;
 for(const e of RECTANGULAR){
  const b=bytesOf(e.file),want=e.records,req=reqFor(e);
  if(e.allSplits){for(let p=0;p<=b.length;p++){assert.deepEqual(flat(streamChunks(createDelimitedStream,req,[b.subarray(0,p),b.subarray(p)]).data),want,e.file+' @'+p);runs++;}
   assert.deepEqual(flat(streamChunks(createDelimitedStream,req,Array.from(b,x=>[x])).data),want);}
  const r=rng(1303+b.length);
  for(let k=0;k<(e.allSplits?10:12);k++){const chunks=[];for(let o=0;o<b.length;){const n=1+Math.floor(r()*(e.allSplits?9:8191));chunks.push(b.subarray(o,o+n));o+=n;}assert.deepEqual(flat(streamChunks(createDelimitedStream,req,chunks).data),want);runs++;}
 }
 assert.ok(runs>2500,String(runs));
 // Hand cases where a chunk ends mid-quote, mid-CRLF and mid-doubled-quote; exact null/'' preserved.
 const src=Buffer.from('a,"b""c",""\r\n"x\r\ny",,""""\r\n');
 for(let p=0;p<=src.length;p++)for(let q=p;q<=src.length;q++)assert.deepEqual(streamChunks(createDelimitedStream,{delimiter:',',hasHeaders:false},[src.subarray(0,p),src.subarray(p,q),src.subarray(q)]).data,[['a','b"c',''],['x\r\ny',null,'"']]);
});
test('quoted vs unquoted empty fields, trailing delimiter, delimiter-only rows and exact string values',async()=>{
 const r=await text('a,"",,"x"\n,,,\n00123,1e3,TRUE,=SUM(A1:A2)\n+1,-2,@cmd, sp \n',{delimiter:','});
 assert.deepEqual(r.data,[['a','',null,'x'],[null,null,null,null],['00123','1e3','TRUE','=SUM(A1:A2)'],['+1','-2','@cmd',' sp ']]);
 const t=await text('h1,h2,\n1,2,\n',{delimiter:','});assert.deepEqual(t.data,[['h1','h2',null],['1','2',null]]);
 const big=await text('id\n9007199254740993\n0.1000\nfalse\n',{delimiter:','});assert.deepEqual(big.data.flat(),['id','9007199254740993','0.1000','false']);
});
test('trimWhitespace trims only unquoted surroundings, never inside quotes; strict mode rejects spaces around quotes',async()=>{
 const r=await text('  a  , " b " ,\t c\t,  \n',{delimiter:',',trimWhitespace:true});assert.deepEqual(r.data,[['a',' b ','c',null]]);
 const n=await text('  a  ,\t c\t\n',{delimiter:','});assert.deepEqual(n.data,[['  a  ','\t c\t']]);
 await assert.rejects(text('a, "b"\n',{delimiter:','}),invalid);await assert.rejects(text('"b" ,a\n',{delimiter:','}),invalid);
 await assert.rejects(text(' "b" x,a\n',{delimiter:',',trimWhitespace:true}),invalid);
});
test('quote errors and unterminated quotes fail with row/column and never echo source text',async()=>{
 const cases=[['a,b\nc,d"e\n',{row:2,column:2,line:2}],['a,"b"c\n',{row:1,column:2,line:1}],['x\n"multi\nline"y\n',{row:2,column:1,line:3}],['a,b\n"open,\nend\n',{row:2,column:1,line:4}],['"a""\n',{row:1,column:1,line:2}]];
 for(const [src,loc] of cases){await assert.rejects(text(src,{delimiter:','}),e=>{assert.ok(invalid(e),e.message);assert.deepEqual({...e.location},loc,src);assert.match(e.message,new RegExp('row '+loc.row+', column '+loc.column));assert.ok(!/multi|open|d"e/.test(e.message));return true;});}
 await assert.rejects(text('"abc',{delimiter:','}),e=>invalid(e)&&/Unterminated/.test(e.message));
});
test('ragged rows: error by default naming the row; pad mode pads short rows and drops only unquoted-empty extras',async()=>{
 const {read}=await mod;const b=bytesOf('ragged.csv');
 await assert.rejects(read(new Blob([b]),{hasHeaders:true}),e=>invalid(e)&&/Row 2 .*2 fields; expected 3/.test(e.message)&&e.location.row===2);
 const p=await read(new Blob([b]),{hasHeaders:true,raggedRows:'pad'});
 assert.deepEqual(p.data,[['1','2',null],['3','4','5'],['6','7','8'],['9',null,null]]);
 assert.deepEqual({...p.diagnostics.raggedRows},{short:2,long:1,padded:2,trimmedEmpty:1,firstRow:2});
 await assert.rejects(text('a,b\n1,2,\n',{delimiter:','}),e=>invalid(e)&&/Row 2/.test(e.message));
 await assert.rejects(text('a,b\n1,2,x\n',{delimiter:',',raggedRows:'pad'}),invalid);
 await assert.rejects(text('a,b\n1,2,""\n',{delimiter:',',raggedRows:'pad'}),invalid);
});
test('blank lines are skipped and counted (or rejected); mixed line endings are counted',async()=>{
 const r=await text('a,b\r\n\r\n1,2\n\n\r3,4\r\r\n',{delimiter:','});
 assert.deepEqual(r.data,[['a','b'],['1','2'],['3','4']]);assert.equal(r.diagnostics.blankLines,4);assert.deepEqual({...r.diagnostics.lineEndings},{crlf:3,lf:2,cr:2});assert.equal(r.diagnostics.finalNewline,true);
 await assert.rejects(text('a\n\nb\n',{delimiter:',',blankLines:'error'}),e=>invalid(e)&&/Blank line/.test(e.message));
 const last=await text('a,b\n1,2',{delimiter:','});assert.equal(last.diagnostics.finalNewline,false);assert.deepEqual(last.data,[['a','b'],['1','2']]);
});
test('headers: strings, empty → null, duplicates reported (not renamed), header excluded from rows',async()=>{
 const {read}=await mod;
 const r=await read(new Blob(['"",a,a,,b,A\n1,2,3,4,5,6\n']),{hasHeaders:true});
 assert.deepEqual(r.headers,[null,'a','a',null,'b','A']);assert.deepEqual([...r.diagnostics.emptyHeaderIndices],[0,3]);assert.deepEqual([...r.diagnostics.duplicateHeaderIndices],[1,2]);
 assert.equal(r.rows,1);assert.equal(r.columns,6);assert.deepEqual(r.data,[['1','2','3','4','5','6']]);
 const h=await read(new Blob(['x,y\r\n']),{hasHeaders:true});assert.equal(h.rows,0);assert.deepEqual(h.data,[]);
 await assert.rejects(read(new Blob(['']),{hasHeaders:true}),invalid);await assert.rejects(read(new Blob(['\n\r\n']),{hasHeaders:false}),invalid);
});
test('limits fail closed with DATASET_LIMIT: field, columns, rows, cells, string units, source size, clipboard size',async()=>{
 const {read,parseDelimitedText,DELIMITED_LIMITS,MAX_SOURCE_BYTES}=await mod;
 assert.equal(DELIMITED_LIMITS.fieldUnits,32767);
 await assert.rejects(read(new Blob(['a\n'+'x'.repeat(32768)+'\n']),{hasHeaders:true}),limited);
 assert.equal((await read(new Blob(['a\n"'+'x'.repeat(32767)+'"\n']),{hasHeaders:true})).data[0][0].length,32767);
 await assert.rejects(read(new Blob(['a\n"'+'x'.repeat(40000)+'"\n']),{hasHeaders:true,limits:{fieldUnits:32767}}),limited);
 await assert.rejects(read(new Blob([Array(2001).fill('c').join(',')+'\n']),{hasHeaders:true,delimiter:','}),limited);
 const L=(o,src)=>assert.throws(()=>parseDelimitedText(src,{hasHeaders:true,delimiter:',',limits:o}),limited);
 L({fieldUnits:3},'a\nabcd\n');L({columns:2},'a,b,c\n');L({rows:2},'a\n1\n2\n3\n');L({cells:5},'a,b\n1,2\n3,4\n5,6\n');L({stringUnits:5},'a\n123\n456\n');L({metadataUnits:3},'abcd\n1\n');
 assert.equal(parseDelimitedText('a\n1\n2\n',{hasHeaders:true,limits:{rows:2}}).rows,2);
 assert.throws(()=>parseDelimitedText('a',{hasHeaders:true,limits:{rows:500001}}),badConfig);
 await assert.rejects(read({size:MAX_SOURCE_BYTES+1,slice(){throw Error('not read');}},{hasHeaders:true}),limited);
 assert.throws(()=>parseDelimitedText('x'.repeat(10000001),{hasHeaders:false}),limited);
});
test('delimiter detection: semicolon with decimal commas, pipes, tabs, quote awareness, ties, single column',async()=>{
 const {detectDelimiter,read,parseDelimitedText}=await mod;
 const semi=detectDelimiter('lot;mass;yield\nA;1,5;98,2\nB;2,25;97,0\n');assert.equal(semi.delimiter,';');assert.equal(semi.confidence,1);assert.equal(semi.fieldCount,3);
 assert.equal(detectDelimiter('a|b|c\n1|2|3\n').delimiter,'|');assert.equal(detectDelimiter('a\tb\n1,5\t2\n').delimiter,'\t');
 assert.equal(detectDelimiter('a;b\n"1;2,3";4\n"x,y";5\n').delimiter,';');
 const tie=detectDelimiter('a,b;c\n1,2;3\n');assert.equal(tie.delimiter,',');assert.equal(tie.ambiguous,true);
 const one=detectDelimiter('name\nSmith\n"Jones, A"\n');assert.equal(one.delimiter,null);assert.equal(one.singleColumn,true);
 assert.deepEqual(parseDelimitedText('name\nSmith\n"Jones, A"\n',{hasHeaders:true}).data,[['Smith'],['Jones, A']]);
 const partial=detectDelimiter('a;b\n1;2\n'.repeat(20000));assert.equal(partial.delimiter,';');assert.equal(partial.candidates[1].records,100);
 const tsv=await read(new Blob(['a,b\tc\n1,2\t3\n']),{format:'tsv',hasHeaders:true});assert.equal(tsv.diagnostics.delimiter,'\t');assert.equal(tsv.diagnostics.delimiterSource,'format-default');
 const csv=await read(new Blob(['a;b\n1,5;2\n']),{hasHeaders:true});assert.equal(csv.diagnostics.delimiterSource,'detected');assert.deepEqual(csv.data,[['1,5','2']]);
 const ex=await read(new Blob(['a;b\n1;2\n']),{hasHeaders:false,delimiter:','});assert.equal(ex.diagnostics.delimiterSource,'explicit');assert.equal(ex.diagnostics.delimiterDetection,null);assert.deepEqual(ex.data,[['a;b'],['1;2']]);
 // A file whose detection window ends mid-record is still detected correctly.
 const longRows=Array.from({length:3000},(_,i)=>i+'|'+'v'.repeat(40)).join('\n');const big=await read(new Blob(['k|v\n'+longRows]),{hasHeaders:true});assert.equal(big.diagnostics.delimiter,'|');assert.equal(big.rows,3000);
});
test('encoding policy through the adapter: BOMs, windows-1252, invalid UTF-8, NUL and BOM conflicts',async()=>{
 const {read}=await mod;
 const w=await read(new Blob([Buffer.from([0x6e,0x2c,0x70,0x0a,0x43,0x61,0x66,0xe9,0x2c,0x80,0x35])]),{hasHeaders:true,encoding:'windows-1252'});assert.deepEqual(w.data,[['Café','€5']]);assert.equal(w.diagnostics.encoding,'windows-1252');
 await assert.rejects(read(new Blob([Buffer.from([0x6e,0x0a,0xe9,0x0a])]),{hasHeaders:true}),invalid);
 await assert.rejects(read(new Blob(['a,b\n1,\u00002\n']),{hasHeaders:true}),e=>invalid(e)&&/NUL/.test(e.message));
 await assert.rejects(read(new Blob([bytesOf('utf16le-bom.csv')]),{hasHeaders:true,encoding:'utf-8'}),e=>invalid(e)&&/conflicts/.test(e.message));
 const be=await read(new Blob([bytesOf('utf16be-bom.csv')]),{hasHeaders:true});assert.equal(be.diagnostics.bom,'utf-16be');assert.equal(be.headers[0],'id');
});
test('progress is monotonic to blob.size with 64 KiB slices; cancellation via AbortSignal stops reading',async()=>{
 const {read,discover,SLICE_BYTES}=await mod;const b=bytesOf('large-mixed.csv'),blob=new Blob([b]);
 for(const fn of [h=>read(blob,{hasHeaders:true},h),h=>discover(blob,{},h)]){const seen=[];await fn({onProgress:n=>seen.push(n)});assert.equal(seen.length,Math.ceil(b.length/SLICE_BYTES));assert.ok(seen.every((n,i)=>i===0||n>seen[i-1]));assert.equal(seen.at(-1),b.length);}
 const pre=new AbortController();pre.abort();await assert.rejects(read(blob,{hasHeaders:true},{signal:pre.signal}),e=>e.code==='ABORTED');
 const mid=new AbortController();let calls=0;await assert.rejects(read(blob,{hasHeaders:true},{signal:mid.signal,onProgress:()=>{calls++;mid.abort();}}),e=>e.code==='ABORTED');assert.equal(calls,1);
 const d=new AbortController();await assert.rejects(discover(blob,{},{signal:d.signal,onProgress:()=>d.abort()}),e=>e.code==='ABORTED');
 const queued=new AbortController(),offsets=[];
 await assert.rejects(read(blob,{hasHeaders:true},{signal:queued.signal,onProgress:n=>{
  offsets.push(n);
  if(offsets.length===1)setImmediate(()=>queued.abort());
 }}),e=>e.code==='ABORTED');
 assert.deepEqual(offsets,[SLICE_BYTES],'queued cancellation runs before the next slice');
 const slices=[];class Tracking extends Blob{slice(a,z){slices.push(z-a);return super.slice(a,z);}}
 await read(new Tracking([b]),{hasHeaders:true});assert.ok(slices.every(n=>n<=SLICE_BYTES));assert.equal(slices.reduce((x,y)=>x+y,0),b.length);
 const empty=[];await assert.rejects(read(new Blob([]),{hasHeaders:true},{onProgress:n=>empty.push(n)}),invalid);assert.deepEqual(empty,[0]);
});
test('malformed multiline CSV distinguishes the logical record from the physical line',async()=>{
 const {read}=await mod;
 const source=new Blob(['h,v\r\n"a\r\nb",1\r\noops",2']);
 await assert.rejects(read(source,{hasHeaders:true,delimiter:','},{sliceBytes:2}),e=>{
  assert.equal(e.code,'INVALID_SOURCE_DATA');
  assert.deepEqual(e.location,{row:3,column:1,line:4});
  assert.match(e.message,/row 3, column 1 \(line 4\)/);
  return true;
 });
});
test('async onStart/onRow are awaited in order: no row is delivered while a previous onRow is pending; abort re-checked after each',async()=>{
 const {read}=await mod;const e=MANIFEST.find(x=>x.file==='large-mixed.csv');const blob=new Blob([bytesOf(e.file)]);
 const events=[];let pending=false,rows=0;
 const r=await read(blob,{hasHeaders:true},{onStart:async info=>{events.push(['start',info.columns,[...info.headers]]);await new Promise(z=>setTimeout(z,2));},onRow:async row=>{assert.equal(pending,false);pending=true;if(rows%500===0)await new Promise(z=>setTimeout(z,1));else await null;pending=false;rows++;events.push(row);}});
 assert.deepEqual(events[0],['start',3,['k','text','num']]);assert.equal(rows,e.records.length-1);assert.deepEqual(flat(events.slice(1)),e.records.slice(1));assert.equal(r.data,undefined);
 const c=new AbortController();let delivered=0;
 await assert.rejects(read(blob,{hasHeaders:true},{signal:c.signal,onRow:async()=>{delivered++;await new Promise(z=>setTimeout(z,1));c.abort();}}),x=>x.code==='ABORTED');assert.equal(delivered,1);
 const s=new AbortController();await assert.rejects(read(blob,{hasHeaders:true},{signal:s.signal,onStart:()=>s.abort(),onRow:()=>assert.fail('row after abort')}),x=>x.code==='ABORTED');
 let startedBeforeEnd=false;await read(new Blob(['h\n']),{hasHeaders:true},{onStart:()=>{startedBeforeEnd=true;},onRow:()=>assert.fail('no rows')});assert.ok(startedBeforeEnd);
});
test('discover preview bounds: 50 rows, 10,000 cells, 100,000 text units; full counts and ragged rows reported',async()=>{
 const {discover,PREVIEW_LIMITS}=await mod;
 const d=await discover(new Blob(['a,b\n'+Array.from({length:120},(_,i)=>i+',x').join('\n')]));
 assert.equal(d.previews.file.rows.length,50);assert.equal(d.previews.file.rowCount,120);assert.equal(d.previews.file.columnCount,2);assert.equal(d.previews.file.truncated,true);
 assert.deepEqual(d.locations,[{id:'file',kind:'file',label:'CSV file'}]);assert.equal(d.format,'csv');
 const wide=await discover(new Blob([Array(300).fill('h').join(',')+'\n'+(Array(300).fill('1').join(',')+'\n').repeat(60)]));assert.equal(wide.previews.file.rows.length,Math.floor(PREVIEW_LIMITS.cells/300));assert.equal(wide.previews.file.rowCount,60);
 const long=await discover(new Blob(['a\n'+('y'.repeat(30000)+'\n').repeat(5)]));assert.equal(long.previews.file.rows.length,3);
 const rag=await discover(new Blob([bytesOf('ragged.csv')]));assert.deepEqual({...rag.diagnostics.raggedRows},{short:2,long:1,padded:0,trimmedEmpty:0,firstRow:2});assert.equal(rag.diagnostics.raggedPolicy,'report');assert.equal(rag.diagnostics.maxFieldCount,4);
 await assert.rejects(discover(new Blob(['a,"b\n'])),invalid);
 const {tsvAdapter,csvAdapter}=await mod;assert.equal((await tsvAdapter.discover(new Blob(['a\tb\n1\t2\n']))).diagnostics.delimiter,'\t');assert.equal((await csvAdapter.read(new Blob(['a\n1\n']),{hasHeaders:true})).rows,1);
});
test('Excel clipboard samples (TSV, CRLF, quotes only around tab/newline/quote) and clipboard safety checks',async()=>{
 const {parseDelimitedText,describeDelimitedText}=await mod;const e=MANIFEST.find(x=>x.file==='excel-clipboard.txt');const clip=bytesOf(e.file).toString('utf8');
 const r=parseDelimitedText(clip,{hasHeaders:true});assert.equal(r.diagnostics.delimiter,'\t');assert.deepEqual(r.headers,e.records[0]);assert.deepEqual(flat(r.data),e.records.slice(1));
 assert.deepEqual(r.data[2],['A125',null,'say "x"']);assert.equal(r.diagnostics.source,'clipboard');
 assert.deepEqual(parseDelimitedText('A\tB\r\n1\t"x\r\ny"',{hasHeaders:true,delimiter:'\t'}).data,[['1','x\r\ny']]);
 assert.deepEqual(parseDelimitedText('Value\r\n1,5\r\n2,25\r\n',{hasHeaders:true,delimiter:'\t'}).data,[['1,5'],['2,25']]);
 const bom=parseDelimitedText('﻿a\tb\r\n1\t2\r\n',{hasHeaders:true});assert.deepEqual(bom.headers,['a','b']);assert.equal(bom.diagnostics.bom,'U+FEFF');
 assert.throws(()=>parseDelimitedText('a\u0000b',{hasHeaders:false}),invalid);assert.throws(()=>parseDelimitedText('a\ud800b',{hasHeaders:false}),invalid);
 assert.throws(()=>parseDelimitedText('a',{hasHeaders:false,encoding:'utf-8'}),badConfig);assert.throws(()=>parseDelimitedText(5,{hasHeaders:false}),badConfig);
 const rows=[];let start=null;const cb=parseDelimitedText('h1\th2\r\n1\t2\r\n',{hasHeaders:true,onStart:x=>start=x,onRow:x=>rows.push(x)});assert.deepEqual(start,{headers:['h1','h2'],columns:2});assert.deepEqual(rows,[['1','2']]);assert.equal(cb.data,undefined);
 const d=describeDelimitedText(clip);assert.deepEqual(d.locations,[{id:'clipboard',kind:'clipboard',label:'Clipboard text'}]);assert.equal(d.previews.clipboard.rowCount,4);
});
test('options are validated strictly',async()=>{
 const {read,parseDelimitedText,createDelimitedStream}=await mod;
 for(const req of [{},{hasHeaders:'yes'},{hasHeaders:true,delimiter:':'},{hasHeaders:true,encoding:'utf-32'},{hasHeaders:true,raggedRows:'fill'},{hasHeaders:true,blankLines:'keep'},{hasHeaders:true,trimWhitespace:1},{hasHeaders:true,format:'json'},{hasHeaders:true,bogus:1},{hasHeaders:true,limits:{rows:0}},{hasHeaders:true,limits:{other:1}}])await assert.rejects(read(new Blob(['a\n']),req),badConfig,JSON.stringify(req));
 await assert.rejects(read('a,b',{hasHeaders:true}),badConfig);await assert.rejects(read(new Blob(['a']),{hasHeaders:true},{sliceBytes:65537}),badConfig);
 assert.equal(parseDelimitedText('a\n1\n',{hasHeaders:true,decimalSeparator:','}).rows,1);
 assert.throws(()=>createDelimitedStream({hasHeaders:true}).write('text'),badConfig);
 const s=createDelimitedStream({hasHeaders:false,delimiter:','});assert.throws(()=>s.write(new Uint8Array([0x22,0x61,0x22,0x62])),invalid);assert.throws(()=>s.write(new Uint8Array([0x61])),invalid);
});

test('DATA-06 blank lines are missing values in single-column text and skipped otherwise',async()=>{const m=await import('../pyplot/core/ingest/delimited-adapter.mjs');
 const rows=[];const r=await m.read(new Blob(['x\n1\n\n3\n\n5\n']),{format:'csv',hasHeaders:true},{onRow:c=>{rows.push(c);}});assert.deepEqual(rows,[['1'],[null],['3'],[null],['5']]);assert.equal(r.diagnostics.blankLinesAsMissing,2);
 const two=[];await m.read(new Blob(['a,b\n1,2\n\n3,4\n']),{format:'csv',hasHeaders:true},{onRow:c=>{two.push(c);}});assert.deepEqual(two,[['1','2'],['3','4']]);
 const skip=[];await m.read(new Blob(['x\n1\n\n3\n']),{format:'csv',hasHeaders:true,blankLines:'skip'},{onRow:c=>{skip.push(c);}});assert.deepEqual(skip,[['1'],['3']]);});
test('V-06 blank-line policy: terminal newline, trailing blanks, interior blanks, quoted empties; preview equals import',async()=>{
 const m=await mod;
 const cases=[
  // [text, hasHeaders, expected rows, trailingBlankLines]
  ['v\n1\n2\n',true,[['1'],['2']],0],               // normal terminal line ending
  ['v\n1\n2',true,[['1'],['2']],0],                 // no final newline
  ['v\n1\n2\n\n',true,[['1'],['2']],1],             // one trailing blank line (single column)
  ['v\n1\n2\n\n\n\r\n',true,[['1'],['2']],3],       // several trailing blank lines, mixed endings
  ['v\n1\n\n2\n',true,[['1'],[null],['2']],0],      // interior blank = missing value
  ['v\n1\n\n\n2\n\n',true,[['1'],[null],[null],['2']],1],
  ['v\n1\n""\n',true,[['1'],['']],0],               // quoted empty string is a value, never blank
  ['v\n1\n""\n\n',true,[['1'],['']],1],
  ['a,b\n1,2\n\n3,4\n\n',true,[['1','2'],['3','4']],0], // multi-column: blank lines skipped
 ];
 for(const [t,h,rows,trailing] of cases){
  const r=m.parseDelimitedText(t,{hasHeaders:h});
  assert.deepEqual(r.data,rows,JSON.stringify(t));
  assert.equal(r.diagnostics.trailingBlankLines,trailing,JSON.stringify(t));
  const d=m.describeDelimitedText(t,{hasHeaders:h});
  const pv=Object.values(d.previews)[0];assert.deepEqual(pv.rows,rows,'preview uses the same rule: '+JSON.stringify(t));assert.equal(pv.rowCount,rows.length);
 }
 const multi=m.parseDelimitedText('a,b\n1,2\n\n3,4\n\n',{hasHeaders:true});assert.equal(multi.diagnostics.skippedBlankLines,2);
});
