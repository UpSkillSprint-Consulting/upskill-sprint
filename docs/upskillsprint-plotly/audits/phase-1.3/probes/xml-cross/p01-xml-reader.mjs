// XS probe 01: XML tokenizer conformance and limits (read-only import of the reviewed module).
import {rootUrl} from './probe-root.mjs';
const {createXmlReader,parseXmlTree,XML_LIMITS}=await import(rootUrl('pyplot','core','ingest','xml-reader.mjs'));
const enc=s=>new TextEncoder().encode(s);
function run(bytes,chunk=65536,opts={}){const ev=[];try{const r=createXmlReader(e=>ev.push(e),opts);for(let i=0;i<bytes.length;i+=chunk)r.push(bytes.subarray(i,i+chunk));r.end();return {ok:true,ev};}catch(e){return {ok:false,code:e.code??e.name,msg:e.message};}}
const results=[];const T=(name,bytes,expectOk,opts)=>{const r=run(typeof bytes==='string'?enc(bytes):bytes,65536,opts);results.push({name,expectOk,ok:r.ok,code:r.code,msg:r.msg,pass:r.ok===expectOk});return r;};
// DTD / entities / PIs
T('doctype','<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>',false);
T('doctype-lower','<!doctype a><a/>',false);
T('external-entity-sys','<!DOCTYPE a SYSTEM "http://x/"><a/>',false);
T('undeclared entity','<a>&x;</a>',false);
T('PI mid-doc','<a><?php x?></a>',false);
T('PI before root not at 0',' <?xml version="1.0"?><a/>',false);
T('xml-stylesheet PI','<?xml-stylesheet href="x"?><a/>',false);
T('decl at 0','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a/>',true);
T('decl encoding latin1','<?xml version="1.0" encoding="ISO-8859-1"?><a/>',false);
T('decl version 1.1','<?xml version="1.1"?><a/>',false);
// char refs
T('charref ok','<a>&#65;&#x42;&#x1F600;</a>',true);
T('charref NUL','<a>&#0;</a>',false);
T('charref C0','<a>&#x1;</a>',false);
T('charref surrogate','<a>&#xD800;</a>',false);
T('charref FFFE','<a>&#xFFFE;</a>',false);
T('charref >10FFFF','<a>&#x110000;</a>',false);
T('charref in attr','<a b="&#x9;&lt;"/>',true);
T('raw C0 in text','<a>\u0001</a>',false);
T('raw FFFF','<a>￿</a>',false);
// encoding
T('utf8 BOM',new Uint8Array([0xEF,0xBB,0xBF,...enc('<a/>')]),true);
T('utf8 BOM + decl utf-16',new Uint8Array([0xEF,0xBB,0xBF,...enc('<?xml version="1.0" encoding="UTF-16"?><a/>')]),false);
const u16=s=>{const b=new Uint8Array(2+s.length*2);b[0]=0xFF;b[1]=0xFE;for(let i=0;i<s.length;i++){b[2+2*i]=s.charCodeAt(i)&255;b[3+2*i]=s.charCodeAt(i)>>8;}return b;};
T('utf16le BOM decl utf-16',u16('<?xml version="1.0" encoding="UTF-16"?><a>x</a>'),true);
T('utf16le BOM decl utf-8 (mismatch)',u16('<?xml version="1.0" encoding="UTF-8"?><a/>'),false);
T('utf16 no BOM',u16('<a>x</a>').subarray(2),false);
T('invalid utf8',new Uint8Array([...enc('<a>'),0xC3,0x28,...enc('</a>')]),false);
T('overlong utf8',new Uint8Array([...enc('<a>'),0xC0,0xAF,...enc('</a>')]),false);
T('utf8 encoded surrogate',new Uint8Array([...enc('<a>'),0xED,0xA0,0x80,...enc('</a>')]),false);
T('utf32le BOM',new Uint8Array([0xFF,0xFE,0,0,0x3C,0,0,0]),false);
// namespaces
T('unbound prefix','<p:a/>',false);
T('xmlns:xml rebound','<a xmlns:xml="urn:x"/>',false);
T('xmlns:xmlns','<a xmlns:xmlns="urn:x"/>',false);
T('empty prefixed ns','<a xmlns:p=""/>',false);
T('dup attr via ns','<a xmlns:p="urn:x" xmlns:q="urn:x" p:b="1" q:b="2"/>',false);
T('dup attr plain','<a b="1" b="2"/>',false);
T('__proto__ attr','<a __proto__="1" constructor="2"/>',true);
const nsr=run(enc('<a xmlns="urn:d" xmlns:p="urn:p"><p:b p:c="1" d="2"/></a>'));
results.push({name:'ns resolution',pass:nsr.ok&&nsr.ev[1].ns==='urn:p'&&nsr.ev[1].attrs['{urn:p}c']==='1'&&nsr.ev[1].attrs.d==='2'&&Object.getPrototypeOf(nsr.ev[1].attrs)===null,ok:nsr.ok});
// structure
T('mismatched','<a><b></a></b>',false);
T('two roots','<a/><b/>',false);
T('text after root','<a/>x',false);
T('CDATA outside root','<![CDATA[x]]><a/>',false);
T('cdata ok','<a><![CDATA[<&]]]]></a>',true);
const cd=run(enc('<a><![CDATA[x]]]>y</a>'));results.push({name:'cdata ]]]> value',pass:cd.ok&&cd.ev[1].text==='x]y',got:cd.ev?.[1]?.text});
T('"]]>" in text (XML 1.0 forbids)','<a>]]></a>',false);
T('comment "--->" (XML 1.0 forbids)','<a><!-- x ---></a>',false);
T('comment content may begin with a single hyphen','<a><!---> x --></a>',true);
T('comment -- inside','<a><!-- a -- b --></a>',false);
T('lt in attr','<a b="<"/>',false);
T('unquoted attr','<a b=1/>',false);
// limits
T('depth 256','<a>'.repeat(256)+'</a>'.repeat(256),true);
T('depth 257','<a>'.repeat(257)+'</a>'.repeat(257),false);
T('64 attrs','<a '+Array.from({length:64},(_,i)=>'x'+i+'="1"').join(' ')+'/>',true);
T('65 attrs','<a '+Array.from({length:65},(_,i)=>'x'+i+'="1"').join(' ')+'/>',false);
T('name 257','<'+'a'.repeat(257)+'/>',false);
T('attr 65537','<a b="'+'x'.repeat(65537)+'"/>',false);
T('text 65535 default','<a>'+'x'.repeat(65535)+'</a>',false);
T('text via char refs over limit','<a>'+'&#65;'.repeat(65535)+'</a>',false);
T('maxBytes',enc('<a>'+'x'.repeat(100)+'</a>'),false,{maxBytes:50});
T('option above cap rejected',enc('<a/>'),false,{maxDepth:1000});
// Billion laughs is impossible without DTD; confirm fixture rejected
// chunk-boundary equivalence fuzz
const docs=['<?xml version="1.0" encoding="UTF-8"?>\r\n<r xmlns="urn:m" xmlns:x="urn:x"><x:c a="1&amp;2" b=\'q&#x1F600;\'>t&lt;\r\n€😀<![CDATA[]]]]><!-- c --></x:c><e/></r>',
 '﻿<a>\r\r\n'+'é'.repeat(50)+'</a>'];
let fuzzOk=true,fuzzFail='';
for(const d of docs){const b=enc(d);const ref=JSON.stringify(run(b,1e9));for(let c=1;c<=17;c++){const r=JSON.stringify(run(b,c));if(r!==ref){fuzzOk=false;fuzzFail='chunk '+c;}}}
results.push({name:'chunk-boundary equivalence (sizes 1..17)',pass:fuzzOk,detail:fuzzFail});
const crlf=run(enc('<a b="x\r\ny">p\r\nq\rr</a>'));results.push({name:'EOL normalization',pass:crlf.ok&&crlf.ev[0].attrs.b==='x y'&&crlf.ev[1].text==='p\nq\nr',got:[crlf.ev?.[0]?.attrs?.b,crlf.ev?.[1]?.text]});
// Tree builder memory: many tiny nodes within 8 MiB
const many='<a>'+'<b/>'.repeat(1_000_000)+'</a>';const t0=process.memoryUsage().heapUsed;let tr;const tt=performance.now();try{tr=parseXmlTree(enc(many));}catch(e){tr=e;}
results.push({name:'tree 1M nodes in 4 MB (default maxNodes 100k)',info:true,outcome:tr instanceof Error?tr.code+': '+tr.message:'built '+tr.children.length+' children',heapDeltaMB:Math.round((process.memoryUsage().heapUsed-t0)/1048576),ms:Math.round(performance.now()-tt)});
for(const r of results)console.log(JSON.stringify(r));
const failures=results.filter(r=>r.pass===false);console.log('SUMMARY',failures.map(r=>r.name));if(failures.length)process.exitCode=1;
