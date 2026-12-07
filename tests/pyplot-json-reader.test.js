const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../pyplot/core/ingest/json-reader.mjs');
const code=(fn,expected,reason)=>{let err;try{fn();}catch(e){err=e;}assert.ok(err,'expected failure');assert.equal(err.name,'DataError');assert.equal(err.code,expected,err.message);if(reason)assert.equal(err.reason,reason,err.message);return err;};
const acode=async(p,expected,reason)=>{let err;try{await p;}catch(e){err=e;}assert.ok(err,'expected failure');assert.equal(err.code,expected,err.message);if(reason)assert.equal(err.reason,reason);return err;};
const nullProto=v=>{
 if(Array.isArray(v))return v.map(nullProto);
 if(v&&typeof v==='object'){const o=Object.create(null);for(const k of Object.keys(v))Object.defineProperty(o,k,{value:nullProto(v[k]),enumerable:true,writable:true,configurable:true});return o;}
 return v;
};
const utf8=s=>new TextEncoder().encode(s);

// ---- deterministic fuzz corpus -------------------------------------------
function mulberry32(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
class GObj{constructor(pairs){this.pairs=pairs;}}
const CHARS=['a','Z','0',' ','"','\\','/','\b','\f','\n','\r','\t','\u0000','\u001f','\u007f','\u00e9','\u4e2d','\u2028','\u2029','\ufeff','\ud83d\ude00','\ud800\udc00','\udbff\udfff','~','{','[',':',','];
function generate(rnd,depth){
 const pick=a=>a[Math.floor(rnd()*a.length)];
 const kind=depth>5?Math.floor(rnd()*4):Math.floor(rnd()*7);
 const str=()=>{let s='';const n=Math.floor(rnd()*8);for(let k=0;k<n;k++)s+=pick(CHARS);return s;};
 switch(kind){
  case 0:return pick([null,true,false]);
  case 1:return str();
  case 2:{const r=rnd();
   if(r<0.3)return Math.floor((rnd()*2-1)*Number.MAX_SAFE_INTEGER);
   if(r<0.4)return pick([0,-0,1,-1,Number.MAX_SAFE_INTEGER,-Number.MAX_SAFE_INTEGER,5e-324,1.7976931348623157e308,2.2250738585072014e-308,0.1,1e21,1e-7]);
   const b=new Uint8Array(8);for(let k=0;k<8;k++)b[k]=Math.floor(rnd()*256);const x=new Float64Array(b.buffer)[0];
   return Number.isFinite(x)?x:0.5;}
  case 3:return Math.floor(rnd()*1000)-500;
  case 4:case 5:{const n=Math.floor(rnd()*5),a=[];for(let k=0;k<n;k++)a.push(generate(rnd,depth+1));return a;}
  default:{const n=Math.floor(rnd()*5),pairs=[],seen=new Set();
   for(let k=0;k<n;k++){let key=rnd()<0.3?pick(['__proto__','constructor','prototype','toString','10','2','','hasOwnProperty']):str();if(seen.has(key))continue;seen.add(key);pairs.push([key,generate(rnd,depth+1)]);}
   return new GObj(pairs);}
 }
}
const bigIntegers=[];
function numberText(rnd,x){
 if(Object.is(x,-0))return rnd()<0.5?'-0':'-0.0e0';
 let s=JSON.stringify(x);
 // Integer tokens above 2^53 are rejected by policy; exact large values use exponent form.
 if(/^-?\d+$/.test(s)&&Math.abs(x)>Number.MAX_SAFE_INTEGER){bigIntegers.push(s);s=x.toExponential();}
 const r=rnd();
 if(/e/.test(s)){if(r<0.3)s=s.replace('e+','e');else if(r<0.6)s=s.replace('e','E');}
 else if(r<0.3&&/\./.test(s))s=s+'00';
 else if(r<0.5&&Number.isInteger(x)&&Math.abs(x)<1e15&&x!==0)s=s+'e0';
 return s;
}
function stringText(rnd,s){
 let out='"';
 for(const ch of s){
  const units=ch.length===2?[ch.charCodeAt(0),ch.charCodeAt(1)]:[ch.charCodeAt(0)];
  const r=rnd();
  if(units[0]<32||ch==='"'||ch==='\\'||r<0.25){
   const short={'"':'\\"','\\':'\\\\','\b':'\\b','\f':'\\f','\n':'\\n','\r':'\\r','\t':'\\t','/':'\\/'}[ch];
   if(short&&rnd()<0.6)out+=short;
   else for(const u of units){const h=u.toString(16).padStart(4,'0');out+='\\u'+(rnd()<0.5?h:h.toUpperCase());}
  }else out+=ch;
 }
 return out+'"';
}
function render(rnd,v){
 const ws=()=>{let s='';while(rnd()<0.2)s+=[' ','\t','\n','\r'][Math.floor(rnd()*4)];return s;};
 if(v===null||typeof v==='boolean')return String(v);
 if(typeof v==='number')return numberText(rnd,v);
 if(typeof v==='string')return stringText(rnd,v);
 if(Array.isArray(v))return '['+ws()+v.map(x=>ws()+render(rnd,x)+ws()).join(',')+ws()+']';
 return '{'+ws()+v.pairs.map(([k,x])=>ws()+stringText(rnd,k)+ws()+':'+ws()+render(rnd,x)+ws()).join(',')+ws()+'}';
}
function sameAsModel(R,got,model,where='$'){
 if(model instanceof GObj){
  assert.ok(got instanceof R.JsonObject,where);
  assert.deepEqual([...got.keys],model.pairs.map(p=>p[0]),where+' key order');
  model.pairs.forEach(([k,v],i)=>sameAsModel(R,got.values[i],v,where+'.'+k));
 }else if(Array.isArray(model)){
  assert.ok(Array.isArray(got),where);assert.equal(got.length,model.length,where);
  model.forEach((v,i)=>sameAsModel(R,got[i],v,where+'['+i+']'));
 }else assert.ok(Object.is(got,model),where+': '+String(got)+' vs '+String(model));
}

test('differential fuzz: reader matches JSON.parse and the generating model (600 seeded cases)',async()=>{
 const R=await load();const rnd=mulberry32(0x5eed1234);let count=0;
 for(let k=0;k<600;k++){
  const model=generate(rnd,0),text=render(rnd,model);
  const got=R.parseJsonText(text);
  sameAsModel(R,got,model);
  assert.deepStrictEqual(R.toPlainValue(got),nullProto(JSON.parse(text)),text.slice(0,80));
  // byte path (UTF-8 encode, optional BOM) and cooperative path agree
  sameAsModel(R,R.parseJsonBytes(utf8((k%3===0?'\ufeff':'')+text)),model);
  if(k%10===0)sameAsModel(R,await R.parseJsonTextAsync(text,{sliceUnits:7}),model);
  count++;
 }
 assert.equal(count,600);
 assert.ok(bigIntegers.length>0);
 for(const s of bigIntegers)code(()=>R.parseJsonText(s),'UNSUPPORTED_SOURCE','precision');
});

const INVALID=[
 '',' ','\n\t','[',']','{','}','[1,]','[,1]','[1,,2]','{"a":1,}','{,"a":1}','{"a" 1}','{"a":}','{a:1}',"{'a':1}","['a']",
 '[01]','[-01]','[00]','[1.]','[.5]','[1.e5]','[1e]','[1e+]','[+1]','[-]','[0x10]','[NaN]','[Infinity]','[-Infinity]',
 '[nul]','[True]','tru','nul','[undefined]','["\\x41"]','["\\u12"]','["\\u12G4"]','["\\a"]','["\\U0041"]','["\t"]','["\n"]',
 '["\u0000"]','["\u001f"]','["abc]','"abc','[1 2]','{"a":1 "b":2}','1 2','[] []','{}x','[1]]','[[1]','{"a":1}}',
 '/* c */ []','[] // c','[1,/*c*/2]','# x\n[]','[\u00a01]','[\u000b1]','[\f1]','\ufeff[]','[1;2]','{"a"=1}','{"a"::1}',
 '["a" "b"]','{"a":[}','[}','{]','[1}','{"a":1]','[.]','[e5]','[--1]','["\\"]','[true false]','[1e5e5]','[0.1.2]',
 '{"":}','{null:1}','{1:1}','[\u20281]','\u3000[]','[1_000]','{"a":1,"b"}','"\\u"','[-.5]','[1.5e-]','["a"\n,]'
];
test('every hand-written RFC 8259 violation is rejected by the reader and by JSON.parse',async()=>{
 const R=await load();
 assert.ok(INVALID.length>=60,'at least 60 cases ('+INVALID.length+')');
 assert.equal(new Set(INVALID).size,INVALID.length);
 for(const s of INVALID){
  assert.throws(()=>JSON.parse(s),SyntaxError,'JSON.parse accepted '+JSON.stringify(s));
  const e=code(()=>R.parseJsonText(s),'INVALID_SOURCE_DATA','syntax');
  assert.ok(e.message.length<120&&/at line \d+, column \d+$/.test(e.message),e.message);
 }
});

test('policy rejections that JSON.parse accepts: duplicates, depth, lone surrogates, precision, non-finite',async()=>{
 const R=await load();
 const cases=[
  ['{"a":1,"a":2}','INVALID_SOURCE_DATA','duplicate-key'],
  ['{"a":1,"\\u0061":2}','INVALID_SOURCE_DATA','duplicate-key'],
  ['['+'['.repeat(64)+']'.repeat(64)+']','DATASET_LIMIT','depth'],
  ['"\\ud800"','INVALID_SOURCE_DATA','syntax'],['"\\udc00"','INVALID_SOURCE_DATA','syntax'],
  ['"\\ud800\\u0041"','INVALID_SOURCE_DATA','syntax'],['"\\ud83d\\ud83d"','INVALID_SOURCE_DATA','syntax'],['"\\ude00\\ud83d"','INVALID_SOURCE_DATA','syntax'],
  ['"\ud800"','INVALID_SOURCE_DATA','syntax'],['"a\udc00"','INVALID_SOURCE_DATA','syntax'],['"\\ud83d\ude00x\ud83d"','INVALID_SOURCE_DATA','syntax'],
  ['9007199254740992','UNSUPPORTED_SOURCE','precision'],['-9007199254740993','UNSUPPORTED_SOURCE','precision'],
  ['123456789012345678901234567890','UNSUPPORTED_SOURCE','precision'],
  ['3.14159265358979323846','UNSUPPORTED_SOURCE','precision'],['0.123456789012345678','UNSUPPORTED_SOURCE','precision'],
  ['9007199254740993.0','UNSUPPORTED_SOURCE','precision'],['1e-400','UNSUPPORTED_SOURCE','precision'],['-2e-330','UNSUPPORTED_SOURCE','precision'],
  ['1.2345678e-320','UNSUPPORTED_SOURCE','precision'],
  ['1e999','UNSUPPORTED_SOURCE','non-finite'],['-1e309','UNSUPPORTED_SOURCE','non-finite'],
 ];
 for(const [s,c,r] of cases){
  assert.doesNotThrow(()=>JSON.parse(s),s);
  code(()=>R.parseJsonText(s),c,r);
 }
});

test('precision policy accepts exact values and preserves -0',async()=>{
 const R=await load();
 const ok={'9007199254740991':9007199254740991,'-9007199254740991':-9007199254740991,'0.1':0.1,'1e300':1e300,'1.5E+300':1.5e300,
  '0.30000000000000004':0.30000000000000004,'0.12345678901234566':0.12345678901234566,'0.1000000000000000000000':0.1,
  '3.1415926535897930000':3.141592653589793,'9007199254740994.0':9007199254740994,'1e21':1e21,'5e-324':5e-324,
  '2.2250738585072014e-308':2.2250738585072014e-308,'1.7976931348623157e308':1.7976931348623157e308,'0e999999':0,'0.000e-99999':0,'123.456e-2':1.23456};
 for(const [s,v] of Object.entries(ok))assert.ok(Object.is(R.parseJsonText(s),v),s);
 for(const s of ['-0','-0.0','-0e10','-0.000E-5'])assert.ok(Object.is(R.parseJsonText(s),-0),s);
 assert.ok(Object.is(R.parseJsonText('[-0]')[0],-0));
 // XS-03: like delimited text (DATA-09), digits that are not the double's own
 // digits at the written precision are rejected instead of silently rounded.
 for(const s of ['0.30000000000000001','0.12345678901234567','1.00000000000000001'])assert.throws(()=>R.parseJsonText(s),/represented exactly/,s);
 assert.ok(Object.is(R.toPlainValue(R.parseJsonText('{"z":-0}')).z,-0));
 assert.equal(R.serializeJson(R.parseJsonText('[-0,0,1.5,1e21]')),'[-0,0,1.5,1e+21]');
 code(()=>R.parseJsonText('1'.repeat(1025)),'DATASET_LIMIT','limit');
 code(()=>R.parseJsonText('0.'+'0'.repeat(20),{limits:{maxNumberUnits:10}}),'DATASET_LIMIT','limit');
});

test('depth: 64 nested containers accepted, 65 rejected; 100000 deep fails without stack overflow',async()=>{
 const R=await load();
 const arr=n=>'['.repeat(n)+']'.repeat(n),obj=n=>'{"a":'.repeat(n)+'null'+'}'.repeat(n),mix=n=>'[{"k":'.repeat(n/2)+'1'+'}]'.repeat(n/2);
 let v=R.parseJsonText(arr(64));for(let k=1;k<64;k++)v=v[0];assert.deepEqual(v,[]);
 v=R.parseJsonText(obj(64));for(let k=0;k<64;k++)v=v.get('a');assert.equal(v,null);
 R.parseJsonText(mix(64));
 for(const s of [arr(65),obj(65),mix(66)]){const e=code(()=>R.parseJsonText(s),'DATASET_LIMIT','depth');assert.match(e.message,/column \d+$/);}
 code(()=>R.parseJsonText(arr(10),{limits:{maxDepth:9}}),'DATASET_LIMIT','depth');
 R.parseJsonText(arr(9),{limits:{maxDepth:9}});
 for(const s of ['['.repeat(100000),arr(100000),'{"a":'.repeat(100000)])code(()=>R.parseJsonText(s),'DATASET_LIMIT','depth');
 await acode(R.parseJsonTextAsync(arr(100000)),'DATASET_LIMIT','depth');
});

test('duplicate keys are rejected in small and large objects; same key in sibling objects is fine',async()=>{
 const R=await load();
 const many=n=>'{'+Array.from({length:n},(_,k)=>'"k'+k+'":'+k).join(',');
 R.parseJsonText(many(40)+'}');
 code(()=>R.parseJsonText(many(40)+',"k3":1}'),'INVALID_SOURCE_DATA','duplicate-key');
 code(()=>R.parseJsonText(many(40)+',"k39":1}'),'INVALID_SOURCE_DATA','duplicate-key');
 code(()=>R.parseJsonText('{"__proto__":1,"__proto__":2}'),'INVALID_SOURCE_DATA','duplicate-key');
 code(()=>R.parseJsonText('{"\\ud83d\\ude00":1,"\ud83d\ude00":2}'),'INVALID_SOURCE_DATA','duplicate-key');
 const v=R.parseJsonText('[{"a":1},{"a":2},{"a":{"a":3}}]');assert.equal(v[2].get('a').get('a'),3);
 R.parseJsonText('{"a":1,"A":2,"a ":3}');
});

test('__proto__/constructor/prototype keys are data and never touch Object.prototype',async()=>{
 const R=await load();
 const before=Object.getOwnPropertyNames(Object.prototype).sort();
 const text='{"__proto__":{"polluted":"yes","toString":1},"constructor":{"prototype":{"polluted":"yes"}},"prototype":null,"hasOwnProperty":"x"}';
 const v=R.parseJsonText(text);
 assert.ok(v instanceof R.JsonObject);assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.keys)&&Object.isFrozen(v.values));
 assert.deepEqual([...v.keys],['__proto__','constructor','prototype','hasOwnProperty']);
 assert.equal(v.get('__proto__').get('polluted'),'yes');
 assert.equal(Object.getPrototypeOf(v),R.JsonObject.prototype);
 assert.equal(Object.hasOwn(v,'polluted'),false);
 const plain=R.toPlainValue(v);
 assert.equal(Object.getPrototypeOf(plain),null);
 assert.ok(Object.hasOwn(plain,'__proto__'));assert.equal(plain.__proto__.polluted,'yes');
 assert.equal(Object.getPrototypeOf(plain.__proto__),null);
 assert.equal({}.polluted,undefined);assert.equal(Object.prototype.polluted,undefined);
 assert.equal(typeof {}.toString,'function');assert.equal(typeof Object.prototype.hasOwnProperty,'function');
 assert.deepEqual(Object.getOwnPropertyNames(Object.prototype).sort(),before);
 assert.equal(R.serializeJson(v),text);
});

test('unicode: escapes, surrogate pairs, raw astral text, U+2028 and DEL',async()=>{
 const R=await load();
 assert.equal(R.parseJsonText('"\\ud83d\\ude00\\uD83D\\uDE00\ud83d\ude00"'),'\ud83d\ude00'.repeat(3));
 assert.equal(R.parseJsonText('"\\u00E9\\u00e9\u00e9"'),'ééé');
 assert.equal(R.parseJsonText('"\\"\\\\\\/\\b\\f\\n\\r\\t"'),'"\\/\b\f\n\r\t');
 assert.equal(R.parseJsonText('"\u2028\u2029\u007f\\u0000"'),'\u2028\u2029\u007f\u0000');
 assert.equal(R.parseJsonText('"\ufeff"'),'\ufeff');
 assert.equal(R.parseJsonBytes(utf8('["\u4e2d\u6587 \ud83d\ude00"]'))[0],'\u4e2d\u6587 \ud83d\ude00');
});

test('string, key, member, element, total-text, value and container limits (defaults and lowered)',async()=>{
 const R=await load();
 assert.equal(R.parseJsonText('"'+'x'.repeat(32767)+'"').length,32767);
 code(()=>R.parseJsonText('"'+'x'.repeat(32768)+'"'),'DATASET_LIMIT','limit');
 assert.equal(R.parseJsonText('"'+'\\u0041'.repeat(32767)+'"').length,32767);
 code(()=>R.parseJsonText('"'+'\\u0041'.repeat(32768)+'"'),'DATASET_LIMIT','limit');
 assert.equal(R.parseJsonText('"'+'\ud83d\ude00'.repeat(16383)+'x"').length,32767);
 code(()=>R.parseJsonText('"'+'\ud83d\ude00'.repeat(16384)+'"'),'DATASET_LIMIT','limit');
 R.parseJsonText('{"'+'k'.repeat(256)+'":1}');
 const e=code(()=>R.parseJsonText('{"'+'k'.repeat(257)+'":1}'),'DATASET_LIMIT','limit');assert.match(e.message,/key/);
 R.parseJsonText('["'+'k'.repeat(257)+'"]');
 code(()=>R.parseJsonText('"abcdef"',{limits:{maxStringUnits:5}}),'DATASET_LIMIT','limit');
 code(()=>R.parseJsonText('{"abc":1}',{limits:{maxKeyUnits:2}}),'DATASET_LIMIT','limit');
 const members=n=>'{'+Array.from({length:n},(_,k)=>'"c'+k+'":0').join(',')+'}';
 assert.equal(R.parseJsonText(members(2000)).size,2000);
 code(()=>R.parseJsonText(members(2001)),'DATASET_LIMIT','limit');
 code(()=>R.parseJsonText(members(4),{limits:{maxObjectMembers:3}}),'DATASET_LIMIT','limit');
 const elements=n=>'['+'0,'.repeat(n-1)+'0]';
 assert.equal(R.parseJsonText(elements(500000)).length,500000);
 code(()=>R.parseJsonText(elements(500001)),'DATASET_LIMIT','limit');
 code(()=>R.parseJsonText('[[1,2,3,4]]',{limits:{maxArrayElements:3}}),'DATASET_LIMIT','limit');
 R.parseJsonText('[[1,2,3]]',{limits:{maxArrayElements:3}});
 code(()=>R.parseJsonText('["abcde","fghij","k"]',{limits:{maxTotalStringUnits:10}}),'DATASET_LIMIT','limit');
 R.parseJsonText('["abcde","fghij"]',{limits:{maxTotalStringUnits:10}});
 R.parseJsonText('{"keys-do-not-count":"abcde"}',{limits:{maxTotalStringUnits:5}});
 code(()=>R.parseJsonText('[1,2,3,4]',{limits:{maxValues:3}}),'DATASET_LIMIT','limit');
 R.parseJsonText('[1,2,3]',{limits:{maxValues:3}});
 code(()=>R.parseJsonText('[[],[],[]]',{limits:{maxContainers:3}}),'DATASET_LIMIT','limit');
 for(const bad of [{maxDepth:65},{maxDepth:0},{maxStringUnits:1.5},{maxKeyUnits:'8'},{unknown:1},[],null])code(()=>R.parseJsonText('[]',{limits:bad}),'DATASET_LIMIT','limit');
 assert.equal(R.JSON_LIMITS.maxDepth,64);
});

test('encoding: BOM skipped once, UTF-16/32 BOMs unsupported, invalid UTF-8 rejected',async()=>{
 const R=await load();
 assert.deepEqual(R.parseJsonBytes(new Uint8Array([0xEF,0xBB,0xBF,0x5B,0x31,0x5D])),[1]);
 assert.deepEqual(R.parseJsonBytes(new Uint8Array([0xEF,0xBB,0xBF,0x31])),1);
 code(()=>R.parseJsonBytes(new Uint8Array([0xEF,0xBB,0xBF,0xEF,0xBB,0xBF,0x5B,0x5D])),'INVALID_SOURCE_DATA','syntax');
 code(()=>R.parseJsonBytes(new Uint8Array([0xEF,0xBB,0xBF])),'INVALID_SOURCE_DATA','syntax');
 for(const b of [[0xFE,0xFF,0,0x5B,0,0x5D],[0xFF,0xFE,0x5B,0,0x5D,0],[0xFF,0xFE,0,0,0x5B,0,0,0],[0,0,0xFE,0xFF,0,0,0,0x5B]])code(()=>R.parseJsonBytes(new Uint8Array(b)),'UNSUPPORTED_SOURCE','encoding');
 code(()=>R.parseJsonBytes(new Uint8Array([0x5B,0,0x5D,0])),'INVALID_SOURCE_DATA','syntax');
 for(const b of [[0x22,0xC3,0x22],[0x22,0xC0,0xAF,0x22],[0x22,0xED,0xA0,0x80,0x22],[0x22,0xF4,0x90,0x80,0x80,0x22],[0x22,0xFF,0x22],[0x22,0x80,0x22],[0x5B,0xE2,0x82]])
  code(()=>R.parseJsonBytes(new Uint8Array(b)),'INVALID_SOURCE_DATA','encoding');
});

test('decoder: every split point (two- and three-way) of small inputs decodes identically',async()=>{
 const R=await load();
 const inputs=['\ufeff[{"\u00e9":"\ud83d\ude00\u4e2d"}]','\ufeff"x"','["a\u0080\u07ff\u0800\uffff\ud800\udc00"]','[1]'];
 for(const s of inputs){
  const bytes=utf8(s),expected=s.replace(/^\ufeff/,'');
  for(let a=0;a<=bytes.length;a++)for(let b=a;b<=bytes.length;b++){
   const d=R.createUtf8Decoder();
   const out=d.push(bytes.subarray(0,a))+d.push(bytes.subarray(a,b))+d.push(bytes.subarray(b))+d.end();
   assert.equal(out,expected,s+' @'+a+','+b);
  }
 }
 for(const b of [[0xFE,0xFF,0,0x5B],[0xFF,0xFE,0x5B,0]])for(let a=0;a<=4;a++){
  const d=R.createUtf8Decoder();
  assert.throws(()=>{d.push(new Uint8Array(b.slice(0,a)));d.push(new Uint8Array(b.slice(a)));d.end();},e=>e.code==='UNSUPPORTED_SOURCE');
 }
 const bad=new Uint8Array([0x5B,0x22,0xE2,0x82,0x22,0x5D]);
 for(let a=0;a<=bad.length;a++){const d=R.createUtf8Decoder();assert.throws(()=>{d.push(bad.subarray(0,a));d.push(bad.subarray(a));d.end();},e=>e.code==='INVALID_SOURCE_DATA');}
});

test('async parse yields to the event loop and honours AbortSignal',async()=>{
 const R=await load();
 const big='['+Array.from({length:60000},(_,k)=>'{"k":'+k+',"s":"v'+k+'"}').join(',')+']';
 assert.ok(big.length>1000000);
 let ticks=0,stop=false;const spin=()=>{if(stop)return;ticks++;setImmediate(spin);};setImmediate(spin);
 const v=await R.parseJsonTextAsync(big);stop=true;
 assert.equal(v.length,60000);assert.ok(ticks>=10,'yielded '+ticks+' times');
 const pre=new AbortController();pre.abort();
 await acode(R.parseJsonTextAsync('[]',{signal:pre.signal}),'ABORTED');
 const mid=new AbortController(),p=R.parseJsonTextAsync(big,{signal:mid.signal});mid.abort();
 await acode(p,'ABORTED');
 await acode(R.parseJsonTextAsync('[]',{sliceUnits:0}),'DATASET_LIMIT');
});

test('serializeJson preserves key order, escapes like JSON.stringify and is bounded',async()=>{
 const R=await load();
 const v=R.parseJsonText('{"z":1,"10":[true,null,"\\u0001\\"\\u2028"],"a":{"__proto__":-0}}');
 assert.equal(R.serializeJson(v),'{"z":1,"10":[true,null,"\\u0001\\"\u2028"],"a":{"__proto__":-0}}');
 assert.equal(R.serializeJson(R.parseJsonText('"'+'x'.repeat(8)+'"'),{maxUnits:10}),'"xxxxxxxx"');
 code(()=>R.serializeJson(R.parseJsonText('"'+'x'.repeat(9)+'"'),{maxUnits:10}),'DATASET_LIMIT');
});
