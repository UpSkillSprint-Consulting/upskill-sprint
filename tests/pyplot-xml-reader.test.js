const {test}=require('node:test');const assert=require('node:assert/strict');
const mod=import('../pyplot/core/ingest/xml-reader.mjs');
const enc=s=>new TextEncoder().encode(s);
const code=c=>e=>e.code===c;
function events(bytes,options,step=bytes.length||1){
 return mod.then(({createXmlReader})=>{const out=[];const r=createXmlReader(e=>out.push(e.type==='start'?{...e,attrs:{...e.attrs}}:e),options);for(let i=0;i<bytes.length;i+=step)r.push(bytes.subarray(i,i+step));r.end();return out;});
}
async function rejects(doc,want,options){const {parseXmlTree}=await mod;assert.throws(()=>parseXmlTree(typeof doc==='string'?enc(doc):doc,options),code(want),String(doc).slice(0,80));}

test('XML reader emits namespaced events identically for any chunking',async()=>{
 const doc='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<!-- lead --><w:a xmlns:w="urn:w" xmlns="urn:d" xmlns:r="urn:r" r:id="rId1" plain=\'1 &amp; 2\'><b x="&#x41;&#66;&lt;&gt;&quot;&apos;">t&amp;<![CDATA[<raw> & ]]]>z</b><c xml:space="preserve">  a\r\nb\rc  </c><w:e/><f xmlns="">u</f></w:a>\n';
 const whole=await events(enc(doc));
 for(const step of [1,2,3,7,64])assert.deepEqual(await events(enc(doc),undefined,step),whole);
 assert.deepEqual(whole,[
  {type:'start',ns:'urn:w',local:'a',attrs:{'{urn:r}id':'rId1',plain:'1 & 2'},selfClosing:false},
  {type:'start',ns:'urn:d',local:'b',attrs:{x:'AB<>"\''},selfClosing:false},
  {type:'text',text:'t&<raw> & ]z'},
  {type:'end',ns:'urn:d',local:'b'},
  {type:'start',ns:'urn:d',local:'c',attrs:{'{http://www.w3.org/XML/1998/namespace}space':'preserve'},selfClosing:false},
  {type:'text',text:'  a\nb\nc  '},
  {type:'end',ns:'urn:d',local:'c'},
  {type:'start',ns:'urn:w',local:'e',attrs:{},selfClosing:true},
  {type:'end',ns:'urn:w',local:'e'},
  {type:'start',ns:'',local:'f',attrs:{},selfClosing:false},
  {type:'text',text:'u'},
  {type:'end',ns:'',local:'f'},
  {type:'end',ns:'urn:w',local:'a'}]);
 const start=whole[0];assert.equal(Object.getPrototypeOf(start.attrs),Object.prototype);// copied in helper
});
test('XML attribute values normalise whitespace but keep character references',async()=>{
 const [e]=await events(enc('<a v="x\ty\nz&#13;&#10;&#9;"/>'));assert.equal(e.attrs.v,'x y z\r\n\t');
 const {createXmlReader}=await mod;let attrs;createXmlReader(e=>{if(e.type==='start')attrs=e.attrs;}).push(enc('<a k="1"/>'));
 assert.equal(Object.getPrototypeOf(attrs),null);
});
test('XML encodings: UTF-8 with/without BOM, UTF-16 only with BOM, other declarations rejected',async()=>{
 const doc='<?xml version="1.0" encoding="UTF-16"?><a>é\u{1F600}</a>';
 const le=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from(doc,'utf16le')]);
 const be=Buffer.from(le);for(let i=0;i<be.length;i+=2)[be[i],be[i+1]]=[be[i+1],be[i]];
 for(const b of [le,be])for(const step of [1,3,1000])assert.equal((await events(new Uint8Array(b),undefined,step))[1].text,'é\u{1F600}');
 assert.equal((await events(new Uint8Array([0xef,0xbb,0xbf,...enc('<a>x</a>')])))[1].text,'x');
 await rejects(new Uint8Array(Buffer.from('<a>x</a>','utf16le')),'UNSUPPORTED_SOURCE');
 await rejects('<?xml version="1.0" encoding="ISO-8859-1"?><a/>','UNSUPPORTED_SOURCE');
 await rejects(new Uint8Array(Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('<?xml version="1.0" encoding="UTF-8"?><a/>','utf16le')])),'UNSUPPORTED_SOURCE');
 await rejects('<?xml version="1.1"?><a/>','INVALID_SOURCE_DATA');
 // A multi-byte character split across chunks is valid; truncated or invalid bytes are not.
 assert.equal((await events(enc('<a>€</a>'),undefined,1))[1].text,'€');
 for(const bad of [[0x3c,0x61,0x3e,0xc3,0x28,0x3c,0x2f,0x61,0x3e],[0x3c,0x61,0x3e,0xed,0xa0,0x80,0x3c,0x2f,0x61,0x3e],[...enc('<a/>'),0xe2,0x82]])await rejects(new Uint8Array(bad),'INVALID_SOURCE_DATA');
});
test('XML rejects DTDs, entities, PIs, invalid references and control characters',async()=>{
 for(const d of [
  '<!DOCTYPE a><a/>','<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>',
  '<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;">]><lolz>&lol2;</lolz>',
  '<a><!ENTITY x "y"></a>','<a>&nbsp;</a>','<a v="&x;"/>','<a>&#0;</a>','<a>&#xD800;</a>','<a>&#x110000;</a>','<a>&#xFFFE;</a>','<a>&#;</a>','<a>&amp</a>',
  '<a>\u0001</a>','<a v="\u000b"/>','<a>￿</a>',' <?xml version="1.0"?><a/>','<a/><?pi x?>','<a><?pi x?></a>','<?xml-stylesheet href="x"?><a/>','<?pi?><a/>',
 ])await rejects(d,'INVALID_SOURCE_DATA');
});
test('XML rejects malformed structure',async()=>{
 for(const d of ['','   ','<a>','<a></b>','</a>','<a><b></a></b>','<a/><b/>','x<a/>','<a/>x','<a x="1" x="2"/>','<a xmlns:p="u" xmlns:q="u" p:x="1" q:x="2"/>',
  '<p:a/>','<a p:x="1"/>','<a x=1/>','<a x="1"y="2"/>','<a x="<"/>','<a x="1/>','<a><!-- x -- y --></a>','<a><!-- x ---></a>','<a>]]></a>','<1a/>','<a:b:c/>','<a xmlns:p=""/>','<a xmlns:xmlns="u"/>',
  '<a xmlns:xml="urn:not-xml"/>','<a><![CDATA[x]]></b>','<![CDATA[x]]><a/>','<a>&</a>','< a/>','<a></ a>','<a x/>','<a !/>'])
  await rejects(d,'INVALID_SOURCE_DATA');
 const {parseXmlTree}=await mod;assert.equal(parseXmlTree(enc('<a><!---> x -->ok</a>')).text,'ok');
 for(const step of [1,2,3])await assert.rejects(events(enc('<a>]]></a>'),undefined,step),code('INVALID_SOURCE_DATA'));
});
test('XML structural limits are enforced at the boundary',async()=>{
 const {parseXmlTree,XML_LIMITS}=await mod;
 const nest=n=>'<a>'.repeat(n)+'</a>'.repeat(n);
 assert.ok(parseXmlTree(enc(nest(256))));await rejects(nest(257),'DATASET_LIMIT');
 const attrs=n=>'<a '+Array.from({length:n},(_,i)=>`a${i}="1"`).join(' ')+'/>';
 assert.ok(parseXmlTree(enc(attrs(64))));await rejects(attrs(65),'DATASET_LIMIT');
 assert.ok(parseXmlTree(enc(`<${'n'.repeat(256)}/>`)));await rejects(`<${'n'.repeat(257)}/>`,'DATASET_LIMIT');
 await rejects(`<a ${'n'.repeat(257)}="1"/>`,'DATASET_LIMIT');
 assert.ok(parseXmlTree(enc(`<a v="${'x'.repeat(65536)}"/>`)));await rejects(`<a v="${'x'.repeat(65537)}"/>`,'DATASET_LIMIT');
 assert.equal(XML_LIMITS.maxTextLength,32767*2);
 assert.equal(parseXmlTree(enc(`<a>${'x'.repeat(65534)}</a>`)).text.length,65534);
 await rejects(`<a>${'x'.repeat(65535)}</a>`,'DATASET_LIMIT');
 await rejects(`<a>${'&amp;'.repeat(65535)}</a>`,'DATASET_LIMIT');
 await rejects(`<a><![CDATA[${'x'.repeat(65535)}]]></a>`,'DATASET_LIMIT');
 assert.equal(parseXmlTree(enc(`<a>${'x'.repeat(100000)}</a>`),{maxTextLength:100000}).text.length,100000);
 for(const o of [{maxTextLength:(1<<24)+1},{maxDepth:257},{maxAttributes:65},{maxDepth:0}])assert.throws(()=>parseXmlTree(enc('<a/>'),o),code('DATASET_LIMIT'));
 await rejects('<a>'+'x'.repeat(100)+'</a>','DATASET_LIMIT',{maxBytes:50});
 assert.ok(parseXmlTree(enc('<r><a/><b/></r>'),{maxNodes:3}));
 await rejects('<r><a/><b/><c/></r>','DATASET_LIMIT',{maxNodes:3});
 // Text split by child elements is bounded per text node, not per element.
 assert.ok(parseXmlTree(enc(`<a>${('x'.repeat(60000)+'<b/>').repeat(3)}</a>`)));
});
test('XML reader is closed after end or failure; tree builder collects direct text',async()=>{
 const {createXmlReader,parseXmlTree}=await mod;
 const r=createXmlReader(()=>{});r.push(enc('<a/>'));r.end();assert.throws(()=>r.push(enc(' ')),code('INVALID_SOURCE_DATA'));
 const f=createXmlReader(()=>{});assert.throws(()=>f.push(enc('<a><!DOCTYPE')),code('INVALID_SOURCE_DATA'));assert.throws(()=>f.end(),code('INVALID_SOURCE_DATA'));
 assert.throws(()=>createXmlReader(()=>{}).push('<a/>'),TypeError);
 const t=parseXmlTree(enc('<r xmlns="urn:x"><n k="v">a<i/>b</n><n/></r>'));
 assert.equal(t.local,'r');assert.equal(t.children.length,2);assert.equal(t.children[0].text,'ab');assert.equal(t.children[0].attrs.k,'v');assert.equal(t.children[0].children[0].ns,'urn:x');
});
test('XML streaming handles a multi-megabyte document in bounded chunks',async()=>{
 const {createXmlReader}=await mod;
 const row='<row r="1"><c r="A1" t="s"><v>123</v></c><c r="B1"><v>4.5</v></c></row>';
 const doc=enc('<sheetData>'+row.repeat(60000)+'</sheetData>');let starts=0,texts=0;
 const r=createXmlReader(e=>{if(e.type==='start')starts++;else if(e.type==='text')texts++;});
 const t0=performance.now();for(let i=0;i<doc.length;i+=65536)r.push(doc.subarray(i,i+65536));r.end();
 assert.equal(starts,1+60000*5);assert.equal(texts,120000);
 assert.ok(performance.now()-t0<10000,'parsing took too long');
});
