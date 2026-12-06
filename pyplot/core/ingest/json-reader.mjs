// Bounded RFC 8259 JSON reader for the Phase 1.3 JSON adapter. Written from
// scratch on purpose: JSON.parse has no depth, duplicate-key or size controls
// and creates prototype-bearing objects. This reader is iterative (an explicit
// container stack, never recursion), enforces every limit while parsing, and
// represents objects as frozen JsonObject records holding ordered key/value
// arrays, so "__proto__", "constructor" or "prototype" are ordinary data that
// never become properties of anything. No DOM, no dependencies; runs in browser
// workers and Node 22. See docs/upskillsprint-plotly/PHASE_1_3_PARSER_CONTRACT.md.
//
// Encoding: strict UTF-8 only (fatal decoder). One leading UTF-8 BOM is
// skipped. UTF-16/UTF-32 BOMs are detected and rejected as UNSUPPORTED_SOURCE
// (no transcoding); BOM-less UTF-16/32 fails as malformed JSON because NUL is
// neither whitespace nor allowed raw inside strings.
//
// Number policy (fail closed, never silently lossy). The lexeme is converted
// with Number(); the value is rejected (UNSUPPORTED_SOURCE, reason 'precision')
// when (a) the lexeme is an integer token (no fraction/exponent) whose
// magnitude exceeds Number.MAX_SAFE_INTEGER; (b) a non-zero lexeme underflows
// to zero; or (c) the shortest round-trip decimal of the double (String(n))
// does not denote exactly the lexeme's decimal value, checked whenever the
// lexeme has more than 17 significant digits, the result is subnormal, or the
// magnitude exceeds MAX_SAFE_INTEGER. Non-finite results (1e999) are rejected
// (reason 'non-finite'). -0 is preserved as -0.
import {DataError,DEFAULT_LIMITS} from '../dataset.mjs';
import {INGESTION_CEILINGS} from '../ingestion-policy.mjs';

export const JSON_LIMITS=Object.freeze({
 maxDepth:INGESTION_CEILINGS.jsonDepth,   // open containers; the 65th fails
 maxStringUnits:32767,                    // UTF-16 code units per string value
 maxKeyUnits:256,                         // code units per object key (column names)
 maxArrayElements:DEFAULT_LIMITS.rows,    // elements per array
 maxObjectMembers:DEFAULT_LIMITS.columns, // members per object
 maxTotalStringUnits:DEFAULT_LIMITS.stringUnits, // sum over string values (keys excluded)
 maxValues:DEFAULT_LIMITS.cells,          // scalar values (cells-equivalent)
 maxContainers:2000000,                   // arrays + objects
 maxNumberUnits:1024                      // characters per number lexeme
});
export const SLICE_UNITS=65536;
const fail=(code,message,reason)=>{const e=new DataError(code,message);if(reason)e.reason=reason;throw e;};
// Limits may only be lowered: each must be a safe integer in [1, default].
export function jsonLimits(overrides){
 if(overrides===undefined)return JSON_LIMITS;
 if(!overrides||typeof overrides!=='object'||Array.isArray(overrides))fail('DATASET_LIMIT','Invalid JSON limits','limit');
 const out={...JSON_LIMITS};
 for(const key of Object.keys(overrides)){
  const v=overrides[key];
  if(!Object.hasOwn(JSON_LIMITS,key)||!Number.isSafeInteger(v)||v<1||v>JSON_LIMITS[key])fail('DATASET_LIMIT','Invalid JSON limit','limit');
  out[key]=v;
 }
 return Object.freeze(out);
}
export class JsonObject{
 constructor(keys,values){this.keys=Object.freeze(keys);this.values=Object.freeze(values);Object.freeze(this);}
 get size(){return this.keys.length;}
 has(key){return this.keys.includes(key);}
 get(key){const i=this.keys.indexOf(key);return i<0?undefined:this.values[i];}
}
export const yieldToEventLoop=typeof setImmediate==='function'?()=>new Promise(r=>setImmediate(r))
 :typeof MessageChannel==='function'?()=>new Promise(r=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();r();};c.port2.postMessage(0);})
 :()=>new Promise(r=>setTimeout(r,0));
const checkAbort=signal=>{if(signal?.aborted)fail('ABORTED','JSON parsing cancelled');};

// Streaming strict UTF-8 decoder. push(bytes) returns decoded text; end()
// flushes and fails on a truncated sequence. The first 4 bytes are buffered so
// BOM detection is independent of chunk boundaries.
export function createUtf8Decoder(){
 const d=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
 let head=new Uint8Array(0),started=false,consumed=0;
 const decode=(bytes,stream)=>{try{return d.decode(bytes,{stream});}catch{fail('INVALID_SOURCE_DATA','Invalid UTF-8 byte sequence near byte '+consumed,'encoding');}};
 const start=final=>{
  const b=head;started=true;head=null;
  if(b[0]===0xFE&&b[1]===0xFF||b[0]===0xFF&&b[1]===0xFE||b[0]===0&&b[1]===0&&b[2]===0xFE&&b[3]===0xFF)fail('UNSUPPORTED_SOURCE','UTF-16/UTF-32 JSON is not supported; save the file as UTF-8','encoding');
  const skip=b[0]===0xEF&&b[1]===0xBB&&b[2]===0xBF?3:0;
  return decode(b.subarray(skip),!final);
 };
 return {
  push(bytes){
   if(!(bytes instanceof Uint8Array))fail('INVALID_SOURCE_DATA','Decoder input must be bytes','encoding');
   if(started){const s=decode(bytes,true);consumed+=bytes.length;return s;}
   const merged=new Uint8Array(head.length+bytes.length);merged.set(head);merged.set(bytes,head.length);head=merged;
   if(head.length<4)return '';
   const n=head.length,s=start(false);consumed+=n;return s;
  },
  end(){const s=started?decode(new Uint8Array(0),false):start(true);started=true;return s;}
 };
}
export function decodeUtf8(bytes){const d=createUtf8Decoder();return d.push(bytes instanceof Uint8Array?bytes:new Uint8Array(bytes))+d.end();}

// Normalized decimal value of an unsigned numeric string (JSON lexeme or
// String(number) output): significant digits without leading/trailing zeros
// and the exponent of 0.DIGITS x 10^exp. Zero normalizes to {digits:''}.
function decimal(s){
 const m=/^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
 let digits=m[1]+(m[2]||''),exp=(m[3]?Number(m[3]):0)+m[1].length,a=0,b=digits.length;
 while(a<b&&digits.charCodeAt(a)===48)a++;
 while(b>a&&digits.charCodeAt(b-1)===48)b--;
 return a===b?{digits:'',exp:0}:{digits:digits.slice(a,b),exp:exp-a};
}
const MIN_NORMAL=2.2250738585072014e-308;
function number(lex,integer){
 const n=Number(lex);
 if(!Number.isFinite(n))return 'Number is not finite';
 const a=Math.abs(n);
 if(integer){if(a>Number.MAX_SAFE_INTEGER)return 'Integer exceeds the exactly representable range';if(a!==0)return n;}
 const L=decimal(lex.charCodeAt(0)===45?lex.slice(1):lex);
 if(L.digits===''){return n;} // any spelling of zero; sign preserved by Number()
 if(a===0)return 'Number underflows to zero';
 // XS-03: the same exactness rule as delimited text (typing.parseDecimal):
 // with more than 15 significant digits the written digits must equal the
 // double's own digits at that precision, so 0.30000000000000001 is rejected
 // rather than silently stored as 0.3.
 if(L.digits.length>15){
  const R=decimal(a.toPrecision(Math.min(100,L.digits.length)));
  if(R.digits!==L.digits||R.exp!==L.exp)return 'Number cannot be represented exactly';
 }else if(a<MIN_NORMAL||a>Number.MAX_SAFE_INTEGER){
  const R=decimal(String(a));
  if(R.digits!==L.digits||R.exp!==L.exp)return 'Number cannot be represented exactly';
 }
 return n;
}

const VALUE=0,ARR_FIRST=1,OBJ_FIRST=2,KEY=3,COLON=4,AFTER=5,END=6;
class Parser{
 constructor(text,limits){
  if(typeof text!=='string')fail('INVALID_SOURCE_DATA','JSON text must be a string','syntax');
  this.t=text;this.n=text.length;this.i=0;this.L=limits;this.stack=[];this.state=VALUE;this.root=undefined;this.done=false;
  this.strUnits=0;this.values=0;this.containers=0;this.p=0;
 }
 fail(i,msg,code='INVALID_SOURCE_DATA',reason='syntax'){
  const t=this.t,end=Math.min(i,this.n);let line=1,from=0,k;
  while((k=t.indexOf('\n',from))!==-1&&k<end){line++;from=k+1;}
  fail(code,msg+' at line '+line+', column '+(end-from+1),reason);
 }
 // Parses a string starting at the opening quote; sets this.p past the closing quote.
 str(i,max,key){
  const t=this.t,n=this.n;let start=++i,out='',len=0,hi=false,u;
  for(;;){
   if(i>=n)this.fail(i,'Unterminated string');
   let c=t.charCodeAt(i);
   if(c===34){
    if(hi)this.fail(i,'Unpaired surrogate in string');
    this.p=i+1;return start===i?out:out+t.slice(start,i);
   }
   if(c===92){
    if(start<i)out+=t.slice(start,i);
    const e=t.charCodeAt(i+1);
    switch(e){
     case 34:u='"';c=34;break;case 92:u='\\';c=92;break;case 47:u='/';c=47;break;
     case 98:u='\b';c=8;break;case 102:u='\f';c=12;break;case 110:u='\n';c=10;break;
     case 114:u='\r';c=13;break;case 116:u='\t';c=9;break;
     case 117:{
      const h=t.slice(i+2,i+6);
      if(!/^[0-9A-Fa-f]{4}$/.test(h))this.fail(i,'Invalid \\u escape');
      c=parseInt(h,16);u=String.fromCharCode(c);i+=4;break;
     }
     default:this.fail(i,'Invalid escape sequence');
    }
    i+=2;start=i;
    if(hi){if(c<0xDC00||c>0xDFFF)this.fail(i,'Unpaired surrogate in string');hi=false;}
    else if(c>=0xD800&&c<=0xDBFF)hi=true;
    else if(c>=0xDC00&&c<=0xDFFF)this.fail(i,'Unpaired surrogate in string');
    if(++len>max)this.fail(i,key?'Object key exceeds length limit':'String exceeds length limit','DATASET_LIMIT','limit');
    out+=u;continue;
   }
   if(c<32)this.fail(i,'Unescaped control character in string');
   if(hi){if(c<0xDC00||c>0xDFFF)this.fail(i,'Unpaired surrogate in string');hi=false;}
   else if(c>=0xD800&&c<=0xDBFF)hi=true;
   else if(c>=0xDC00&&c<=0xDFFF)this.fail(i,'Unpaired surrogate in string');
   if(++len>max)this.fail(i,key?'Object key exceeds length limit':'String exceeds length limit','DATASET_LIMIT','limit');
   i++;
  }
 }
 num(i){
  const t=this.t,s=i;let c=t.charCodeAt(i),integer=true;
  if(c===45)c=t.charCodeAt(++i);
  if(c===48)c=t.charCodeAt(++i);
  else if(c>=49&&c<=57){do c=t.charCodeAt(++i);while(c>=48&&c<=57);}
  else this.fail(i,'Invalid number');
  if(c===46){integer=false;c=t.charCodeAt(++i);if(!(c>=48&&c<=57))this.fail(i,'Invalid number');do c=t.charCodeAt(++i);while(c>=48&&c<=57);}
  if(c===101||c===69){integer=false;c=t.charCodeAt(++i);if(c===43||c===45)c=t.charCodeAt(++i);if(!(c>=48&&c<=57))this.fail(i,'Invalid number');do c=t.charCodeAt(++i);while(c>=48&&c<=57);}
  if(i-s>this.L.maxNumberUnits)this.fail(s,'Number exceeds length limit','DATASET_LIMIT','limit');
  const v=number(t.slice(s,i),integer);
  if(typeof v==='string')this.fail(s,v,'UNSUPPORTED_SOURCE',v==='Number is not finite'?'non-finite':'precision');
  this.p=i;return v;
 }
 open(i,isObject){
  if(this.stack.length>=this.L.maxDepth)this.fail(i,'JSON nesting exceeds depth limit','DATASET_LIMIT','depth');
  if(++this.containers>this.L.maxContainers)this.fail(i,'JSON container count exceeds limit','DATASET_LIMIT','limit');
  this.stack.push(isObject?{o:true,keys:[],values:[],seen:null}:{o:false,items:[]});
 }
 scalar(i){if(++this.values>this.L.maxValues)this.fail(i,'JSON value count exceeds limit','DATASET_LIMIT','limit');}
 // Delivers a completed value to its parent (or the root) and returns the next state.
 put(v){
  const s=this.stack;
  if(!s.length){this.root=v;return END;}
  const top=s[s.length-1];
  if(top.o)top.values.push(v);else top.items.push(v);
  return AFTER;
 }
 // Parses until position >= limit (token granularity) or input end. Returns true when complete.
 run(limit){
  if(this.done)return true;
  const t=this.t,n=this.n,L=this.L,stack=this.stack;let i=this.i,state=this.state;
  while(i<n&&i<limit){
   const c=t.charCodeAt(i);
   if(c===32||c===10||c===13||c===9){i++;continue;}
   switch(state){
    case END:this.fail(i,'Unexpected data after JSON value');
    case COLON:
     if(c!==58)this.fail(i,'Expected colon after object key');
     i++;state=VALUE;continue;
    case AFTER:{
     const top=stack[stack.length-1];
     if(c===44){
      if(top.o){state=KEY;}
      else{if(top.items.length>=L.maxArrayElements)this.fail(i,'Array exceeds element limit','DATASET_LIMIT','limit');state=VALUE;}
      i++;continue;
     }
     if(top.o?c===125:c===93){
      stack.pop();i++;
      state=this.put(top.o?new JsonObject(top.keys,top.values):top.items);continue;
     }
     this.fail(i,top.o?'Expected comma or closing brace':'Expected comma or closing bracket');
    }
    case OBJ_FIRST:
     if(c===125){stack.pop();i++;state=this.put(new JsonObject([],[]));continue;}
     // fall through: a key is required
    case KEY:{
     if(c!==34)this.fail(i,'Expected string object key');
     const top=stack[stack.length-1];
     if(top.keys.length>=L.maxObjectMembers)this.fail(i,'Object exceeds member limit','DATASET_LIMIT','limit');
     const key=this.str(i,L.maxKeyUnits,true),keys=top.keys;
     let dup;
     if(keys.length<16)dup=keys.includes(key);
     else{if(!top.seen)top.seen=new Set(keys);dup=top.seen.has(key);top.seen.add(key);}
     if(dup)this.fail(i,'Duplicate object key','INVALID_SOURCE_DATA','duplicate-key');
     keys.push(key);i=this.p;state=COLON;continue;
    }
    case ARR_FIRST:
     if(c===93){stack.pop();i++;state=this.put([]);continue;}
     // fall through: a value is required
    case VALUE:
     switch(c){
      case 91:this.open(i,false);i++;state=ARR_FIRST;continue;
      case 123:this.open(i,true);i++;state=OBJ_FIRST;continue;
      case 34:{
       this.scalar(i);const s=this.str(i,L.maxStringUnits,false);
       if((this.strUnits+=s.length)>L.maxTotalStringUnits)this.fail(i,'Total string length exceeds limit','DATASET_LIMIT','limit');
       i=this.p;state=this.put(s);continue;
      }
      case 116:if(t.startsWith('true',i)){this.scalar(i);i+=4;state=this.put(true);continue;}break;
      case 102:if(t.startsWith('false',i)){this.scalar(i);i+=5;state=this.put(false);continue;}break;
      case 110:if(t.startsWith('null',i)){this.scalar(i);i+=4;state=this.put(null);continue;}break;
      default:
       if(c===45||c>=48&&c<=57){this.scalar(i);const v=this.num(i);i=this.p;state=this.put(v);continue;}
     }
     this.fail(i,'Unexpected character');
   }
  }
  this.i=i;this.state=state;
  if(i<n)return false;
  if(state!==END)this.fail(i,n===0||state===VALUE&&!stack.length&&!/[^ \t\r\n]/.test(t)?'Empty JSON input':'Unexpected end of JSON input');
  this.done=true;return true;
 }
}
// Synchronous parse of BOM-free JSON text.
export function parseJsonText(text,{limits}={}){
 const p=new Parser(text,jsonLimits(limits));p.run(Infinity);return p.root;
}
// Cooperative parse: yields to the event loop and checks the signal every
// sliceUnits (default 64 Ki) code units of input.
export async function parseJsonTextAsync(text,{limits,signal,sliceUnits=SLICE_UNITS,onActivity}={}){
 if(!Number.isSafeInteger(sliceUnits)||sliceUnits<1||sliceUnits>SLICE_UNITS)fail('DATASET_LIMIT','Invalid slice size','limit');
 const p=new Parser(text,jsonLimits(limits));checkAbort(signal);
 for(let limit=sliceUnits;!p.run(limit);limit=p.i+sliceUnits){try{onActivity?.();}catch{}await yieldToEventLoop();checkAbort(signal);}
 return p.root;
}
// Bytes (Uint8Array/ArrayBuffer) -> strict UTF-8 decode -> parse.
export function parseJsonBytes(bytes,options={}){return parseJsonText(decodeUtf8(bytes),options);}
// Converts a reader value to plain JS data with null-prototype objects (own
// data properties only, defined without invoking setters). Order of
// integer-like keys follows JS property order, so use JsonObject.keys for
// source order. Depth is bounded by the reader, so recursion is safe here.
export function toPlainValue(v){
 if(Array.isArray(v))return v.map(toPlainValue);
 if(v instanceof JsonObject){
  const o=Object.create(null);
  for(let k=0;k<v.keys.length;k++)Object.defineProperty(o,v.keys[k],{value:toPlainValue(v.values[k]),enumerable:true,writable:true,configurable:true});
  return o;
 }
 return v;
}
// Compact JSON text preserving source key order (no sorting). Strings are
// escaped exactly as JSON.stringify does; -0 is written as "-0". Fails with
// DATASET_LIMIT as soon as the output would exceed maxUnits code units.
export function serializeJson(value,{maxUnits=JSON_LIMITS.maxStringUnits}={}){
 const parts=[];let units=0;
 const emit=s=>{if((units+=s.length)>maxUnits)fail('DATASET_LIMIT','Serialized JSON exceeds length limit','limit');parts.push(s);};
 const walk=(v,depth)=>{
  if(depth>JSON_LIMITS.maxDepth)fail('DATASET_LIMIT','JSON nesting exceeds depth limit','depth');
  if(v===null)emit('null');
  else if(typeof v==='string')emit(JSON.stringify(v));
  else if(typeof v==='boolean')emit(v?'true':'false');
  else if(typeof v==='number'){if(!Number.isFinite(v))fail('INVALID_SOURCE_DATA','Number is not finite','non-finite');emit(Object.is(v,-0)?'-0':String(v));}
  else if(Array.isArray(v)){emit('[');v.forEach((x,k)=>{if(k)emit(',');walk(x,depth+1);});emit(']');}
  else if(v instanceof JsonObject){emit('{');v.keys.forEach((key,k)=>{if(k)emit(',');emit(JSON.stringify(key));emit(':');walk(v.values[k],depth+1);});emit('}');}
  else fail('INVALID_SOURCE_DATA','Unsupported JSON value','syntax');
 };
 walk(value,0);return parts.join('');
}
