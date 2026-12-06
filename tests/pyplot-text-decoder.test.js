const {test}=require('node:test');const assert=require('node:assert/strict');const mod=import('../pyplot/core/ingest/text-decoder.mjs');
const invalid=e=>e.code==='INVALID_SOURCE_DATA';
const SAMPLE='a,é,€,中,😀,"𝄞x"\r\nß😀😀z';
const le=s=>Buffer.from(s,'utf16le'),be=s=>{const b=le(s);for(let i=0;i<b.length;i+=2){const t=b[i];b[i]=b[i+1];b[i+1]=t;}return b;};
const ENCODED=[['utf-8',null,Buffer.from(SAMPLE)],['utf-8','utf-8',Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(SAMPLE)])],['utf-16le','utf-16le',Buffer.concat([Buffer.from([0xff,0xfe]),le(SAMPLE)])],['utf-16be','utf-16be',Buffer.concat([Buffer.from([0xfe,0xff]),be(SAMPLE)])]];
function decodeChunks(createTextDecoder,chunks,options){const d=createTextDecoder(options);let out='';for(const c of chunks)out+=d.decode(new Uint8Array(c));out+=d.finish();return {out,encoding:d.encoding,bom:d.bom,units:d.units};}
function rng(seed){let s=seed>>>0;return ()=>{s=(s*1664525+1013904223)>>>0;return s/2**32;};}
test('BOM detection selects and strips UTF-8/UTF-16 BOMs; default is UTF-8 without guessing',async()=>{
 const {createTextDecoder,detectBom,decodeText}=await mod;
 for(const [enc,bom,bytes] of ENCODED){const r=decodeChunks(createTextDecoder,[bytes]);assert.equal(r.out,SAMPLE);assert.equal(r.encoding,enc);assert.equal(r.bom,bom);assert.equal(r.units,SAMPLE.length);}
 assert.deepEqual(detectBom(new Uint8Array([0xef,0xbb,0xbf,0x41])),{encoding:'utf-8',length:3});
 assert.equal(detectBom(new Uint8Array([0xef,0xbb])),null);
 assert.deepEqual(decodeText(new Uint8Array(0)),{text:'',encoding:'utf-8',bom:null});
 assert.equal(decodeText(new Uint8Array([0x41,0x42])).text,'AB');
 assert.equal(decodeText(new Uint8Array([0xff,0xfe])).text,'');assert.equal(decodeText(new Uint8Array([0xff,0xfe])).encoding,'utf-16le');
 // Explicit encodings that agree with the BOM are accepted.
 for(const [enc,bom,bytes] of ENCODED)if(bom)assert.equal(decodeText(bytes,{encoding:enc}).text,SAMPLE);
});
test('BOM that conflicts with an explicit encoding fails closed',async()=>{
 const {decodeText}=await mod;
 const [, ,u8bom]=ENCODED[1],[, , l]=ENCODED[2],[, , b]=ENCODED[3];
 for(const [bytes,encoding] of [[u8bom,'utf-16le'],[u8bom,'windows-1252'],[l,'utf-8'],[l,'utf-16be'],[b,'utf-16le'],[b,'windows-1252']])assert.throws(()=>decodeText(bytes,{encoding}),e=>invalid(e)&&/conflicts/.test(e.message));
 assert.throws(()=>decodeText(new Uint8Array([65]),{encoding:'latin1'}),e=>e.code==='INVALID_CONFIGURATION');
});
test('strict UTF-8 and UTF-16 reject malformed input, including truncation at end of stream',async()=>{
 const {decodeText,createTextDecoder}=await mod;
 for(const bytes of [[0xc3,0x28],[0xc0,0xaf],[0xed,0xa0,0x80],[0xf8,0x88,0x80,0x80,0x80],[0x41,0xe2,0x82],[0xff],[0xf0,0x9f,0x98]])assert.throws(()=>decodeText(new Uint8Array(bytes),{encoding:'utf-8'}),invalid);
 assert.throws(()=>decodeText(new Uint8Array([0xff,0xfe,0x41])),invalid);// odd UTF-16 length
 assert.throws(()=>decodeText(new Uint8Array([0xff,0xfe,0x3d,0xd8,0x41,0x00])),invalid);// lone high surrogate
 assert.throws(()=>decodeText(new Uint8Array([0xfe,0xff,0xde,0x00])),invalid);// lone low surrogate (BE)
 const d=createTextDecoder();assert.throws(()=>d.decode(new Uint8Array([0xc3,0x28,0x41])),invalid);assert.throws(()=>d.decode(new Uint8Array([0x41])),invalid);
 const f=createTextDecoder();f.decode(new Uint8Array([0x41,0x42,0x43]));f.finish();assert.throws(()=>f.finish(),invalid);assert.throws(()=>createTextDecoder().decode('abc'),invalid);
});
test('windows-1252 maps every non-NUL byte (é, €) and never fails; NUL is rejected in every encoding',async()=>{
 const {decodeText}=await mod;
 assert.equal(decodeText(new Uint8Array([0x43,0x61,0x66,0xe9,0x2c,0x80,0x35]),{encoding:'windows-1252'}).text,'Café,€5');
 const all=new Uint8Array(255).map((_,i)=>i+1);assert.equal(decodeText(all,{encoding:'windows-1252'}).text.length,255);
 for(const [bytes,encoding] of [[[0x41,0x00,0x42],'utf-8'],[[0x41,0x00],'windows-1252'],[[0xff,0xfe,0x00,0x00],undefined],[[0xfe,0xff,0x00,0x00],undefined]])assert.throws(()=>decodeText(new Uint8Array(bytes),{encoding}),e=>invalid(e)&&/NUL/.test(e.message));
 // UTF-16 without BOM is not guessed: as UTF-8 it shows NULs and is rejected as binary/wrong encoding.
 assert.throws(()=>decodeText(le('id,value\n1,2\n')),e=>invalid(e)&&/NUL/.test(e.message));
});
test('every two- and three-way chunk split, and single-byte chunks, decode identically (multibyte and surrogate pairs)',async()=>{
 const {createTextDecoder}=await mod;
 for(const [enc,,bytes] of ENCODED){
  for(let p=0;p<=bytes.length;p++)assert.equal(decodeChunks(createTextDecoder,[bytes.subarray(0,p),bytes.subarray(p)]).out,SAMPLE,enc+' split '+p);
  for(let p=0;p<=bytes.length;p+=3)for(let q=p;q<=bytes.length;q+=2)assert.equal(decodeChunks(createTextDecoder,[bytes.subarray(0,p),bytes.subarray(p,q),bytes.subarray(q)]).out,SAMPLE);
  assert.equal(decodeChunks(createTextDecoder,Array.from(bytes,b=>[b])).out,SAMPLE);
 }
 const cp=Buffer.from([0x43,0xe9,0x80,0x0d,0x0a]);for(let p=0;p<=cp.length;p++)assert.equal(decodeChunks(createTextDecoder,[cp.subarray(0,p),cp.subarray(p)],{encoding:'windows-1252'}).out,'Cé€\r\n');
 // Invalid bytes are detected regardless of where the stream is split.
 const bad=Buffer.from([0x61,0xe2,0x82,0x28,0x62]);for(let p=0;p<=bad.length;p++)assert.throws(()=>decodeChunks(createTextDecoder,[bad.subarray(0,p),bad.subarray(p)]),invalid);
});
test('random chunk sizes over a larger multibyte text are deterministic and exact',async()=>{
 const {createTextDecoder}=await mod;
 const r=rng(42),parts=[];for(let i=0;i<4000;i++)parts.push(['x','é','€','中','😀','𝄞','\r\n',','][Math.floor(r()*8)]);const text=parts.join('');
 for(const [enc,bytes] of [['utf-8',Buffer.from(text)],['utf-16le',Buffer.concat([Buffer.from([0xff,0xfe]),le(text)])],['utf-16be',Buffer.concat([Buffer.from([0xfe,0xff]),be(text)])]])for(let k=0;k<25;k++){const chunks=[];for(let o=0;o<bytes.length;){const n=1+Math.floor(r()*97);chunks.push(bytes.subarray(o,o+n));o+=n;}assert.equal(decodeChunks(createTextDecoder,chunks).out,text,enc);}
});
