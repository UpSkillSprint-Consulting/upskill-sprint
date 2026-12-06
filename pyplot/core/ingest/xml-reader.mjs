// Bounded streaming (push/SAX) XML 1.0 tokenizer for OOXML parts. No DOM, no
// DTD, no external entities, no processing instructions beyond the leading XML
// declaration. Input: Uint8Array chunks; UTF-8 (strict) or BOM-declared UTF-16.
// Events: {type:'start',ns,local,attrs,selfClosing} {type:'end',ns,local}
// {type:'text',text}. attrs is a null-prototype object keyed by local name for
// unprefixed attributes and '{namespace}local' for prefixed ones; namespace
// declarations are consumed, not reported. ns is '' for no namespace.
import {DataError} from '../dataset.mjs';
export const XML_NS='http://www.w3.org/XML/1998/namespace';
const XMLNS_NS='http://www.w3.org/2000/xmlns/';
export const XML_LIMITS=Object.freeze({maxDepth:256,maxAttributes:64,maxNameLength:256,maxAttributeLength:65536,maxTextLength:65534,maxTreeNodes:100000});
const MAX_TEXT_CAP=1<<24;
const MAX_TREE_NODES=1000000;
const bad=m=>{throw new DataError('INVALID_SOURCE_DATA','XML: '+m);};
const limit=m=>{throw new DataError('DATASET_LIMIT','XML: '+m);};
const EMPTY=Object.freeze(Object.create(null));
// XML 1.0 Char production minus what a fatal decoder already excludes (lone surrogates).
const BAD_CHAR=/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/;
const NC_START='A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\u{10000}-\\u{EFFFF}';
const NC_CHAR=NC_START+'\\-.0-9\\u00B7\\u0300-\\u036F\\u203F\\u2040';
const QNAME=new RegExp(`^[${NC_START}][${NC_CHAR}]*(?::[${NC_START}][${NC_CHAR}]*)?$`,'u');
const DECL=/^<\?xml\s+version\s*=\s*(["'])1\.0\1(?:\s+encoding\s*=\s*(["'])([A-Za-z][A-Za-z0-9._-]*)\2)?(?:\s+standalone\s*=\s*(["'])(?:yes|no)\4)?\s*\?>$/;
const PREDEFINED={lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"};
const isWs=c=>c===32||c===10||c===9||c===13;
function resolveRef(body){
 const named=PREDEFINED[body];if(named!==undefined)return named;
 let cp;
 if(/^#[0-9]{1,7}$/.test(body))cp=Number(body.slice(1));
 else if(/^#x[0-9A-Fa-f]{1,6}$/.test(body))cp=parseInt(body.slice(2),16);
 else bad(body[0]==='#'?'invalid character reference':'undeclared entity reference');
 if(!(cp===9||cp===10||cp===13||cp>=0x20&&cp<=0xD7FF||cp>=0xE000&&cp<=0xFFFD||cp>=0x10000&&cp<=0x10FFFF))bad('character reference to a forbidden code point');
 return String.fromCodePoint(cp);
}
function bound(v,def,max,label){if(v===undefined)return def;if(!Number.isSafeInteger(v)||v<1||v>max)throw new DataError('DATASET_LIMIT','XML: invalid '+label);return v;}
// States
const TEXT=0,LT=1,BANG=2,COMMENT=3,CDATA=4,DECLS=5,START_NAME=6,IN_TAG=7,ATTR_NAME=8,ATTR_EQ=9,ATTR_QUOTE=10,ATTR_VALUE=11,SELF_CLOSE=12,END_NAME=13,END_WS=14,REF=15;
export function createXmlReader(onEvent,options={}){
 if(typeof onEvent!=='function')throw new TypeError('onEvent must be a function');
 const maxDepth=bound(options.maxDepth,XML_LIMITS.maxDepth,XML_LIMITS.maxDepth,'depth');
 const maxAttributes=bound(options.maxAttributes,XML_LIMITS.maxAttributes,XML_LIMITS.maxAttributes,'attribute count');
 const maxName=bound(options.maxNameLength,XML_LIMITS.maxNameLength,XML_LIMITS.maxNameLength,'name length');
 const maxAttr=bound(options.maxAttributeLength,XML_LIMITS.maxAttributeLength,XML_LIMITS.maxAttributeLength,'attribute length');
 const maxText=bound(options.maxTextLength,XML_LIMITS.maxTextLength,MAX_TEXT_CAP,'text length');
 const maxBytes=options.maxBytes===undefined?Infinity:bound(options.maxBytes,0,Number.MAX_SAFE_INTEGER,'byte limit');
 let decoder=null,head=new Uint8Array(0),utf16=false,bytes=0,ended=false,failed=false,pendingCR=false;
 let state=TEXT,consumed=0,ltAt=-1,rootSeen=false,rootDone=false;
 let text='',textLen=0,textTail='',buf='',refBody='',refReturn=TEXT,dashes=0,quote=0;
 let name='',attrs=[],attrName='',attrValue='',sawSpace=true;
 const stack=[];let scope=new Map([['xml',XML_NS],['',''] ]);
 let ltPos=-1,ampPos=-1;
 function appendText(s){if(!s)return;textLen+=s.length;if(textLen>maxText)limit('text node too long');text+=s;}
 function flushText(){
  if(!textLen)return;
  const t=text;text='';textLen=0;
  if(!stack.length){if(/[^ \n\t\r]/.test(t))bad('text outside the root element');return;}
  onEvent({type:'text',text:t});
 }
 function checkName(n){if(!QNAME.test(n))bad('invalid name');}
 function startTag(selfClosing){
  checkName(name);
  if(rootDone)bad('content after the root element');
  if(stack.length>=maxDepth)limit('element depth exceeds '+maxDepth);
  let next=scope,copied=false;
  for(const [q,v] of attrs){
   if(q==='xmlns'||q.startsWith('xmlns:')){
    if(!copied){next=new Map(scope);copied=true;}
    const p=q==='xmlns'?'':q.slice(6);
    if(p==='xmlns'||v===XMLNS_NS)bad('reserved namespace declaration');
    if(p==='xml'?v!==XML_NS:v===XML_NS)bad('reserved namespace declaration');
    if(p&&!v)bad('empty prefixed namespace declaration');
    next.set(p,v);
   }
  }
  const colon=name.indexOf(':');let ns,local;
  if(colon>0){const p=name.slice(0,colon);ns=next.get(p);if(ns===undefined||p==='xmlns')bad('unbound namespace prefix');local=name.slice(colon+1);}
  else{ns=next.get('');local=name;}
  let out=EMPTY;
  for(const [q,v] of attrs){
   if(q==='xmlns'||q.startsWith('xmlns:'))continue;
   const c=q.indexOf(':');let key;
   if(c>0){const p=q.slice(0,c),u=next.get(p);if(u===undefined||p==='xmlns')bad('unbound attribute prefix');key='{'+u+'}'+q.slice(c+1);}
   else key=q;
   if(out===EMPTY)out=Object.create(null);
   if(key in out)bad('duplicate attribute');
   out[key]=v;
  }
  flushText();
  rootSeen=true;
  stack.push({name,scope});scope=next;
  onEvent({type:'start',ns,local,attrs:out,selfClosing});
  if(selfClosing)endTag(name);
  attrs=[];
 }
 function endTag(n){
  const top=stack[stack.length-1];if(!top||top.name!==n)bad('mismatched end tag');
  flushText();stack.pop();
  const colon=n.indexOf(':'),ns=colon>0?scope.get(n.slice(0,colon)):scope.get('');
  onEvent({type:'end',ns,local:colon>0?n.slice(colon+1):n});
  scope=top.scope;if(!stack.length)rootDone=true;
 }
 function feed(s){
  const n=s.length;let i=0;ltPos=-1;ampPos=-1;
  while(i<n){
   switch(state){
    case TEXT:{
     if(ltPos<i){ltPos=s.indexOf('<',i);if(ltPos<0)ltPos=n;}
     if(ampPos<i){ampPos=s.indexOf('&',i);if(ampPos<0)ampPos=n;}
     const j=ltPos<ampPos?ltPos:ampPos;
     if(j>i){const seg=s.slice(i,j);if((textTail+seg).includes(']]>'))bad(']]> is not allowed in character data');textTail=(textTail+seg).slice(-2);if(!stack.length){if(/[^ \n\t\r]/.test(seg))bad('text outside the root element');}else appendText(seg);}
     i=j;if(i>=n)break;
     textTail='';
     if(s.charCodeAt(i)===38){state=REF;refBody='';refReturn=TEXT;i++;}
     else{state=LT;ltAt=consumed+i;i++;}
     break;
    }
    case REF:{
     const c=s[i++];
     if(c===';'){const v=resolveRef(refBody);if(refReturn===TEXT){if(!stack.length)bad('reference outside the root element');appendText(v);}else{attrValue+=v;if(attrValue.length>maxAttr)limit('attribute value too long');}state=refReturn;}
     else{refBody+=c;if(refBody.length>9)bad('invalid reference');}
     break;
    }
    case LT:{
     const c=s.charCodeAt(i);
     if(c===47){state=END_NAME;name='';i++;}
     else if(c===33){state=BANG;buf='';i++;}
     else if(c===63){if(ltAt!==0)bad('processing instructions are not allowed');state=DECLS;buf='<?';i++;}
     else{state=START_NAME;name='';attrs=[];}
     break;
    }
    case BANG:{
     buf+=s[i++];
     if(buf==='--'){state=COMMENT;dashes=0;}
     else if(buf==='[CDATA['){if(!stack.length)bad('CDATA outside the root element');state=CDATA;dashes=0;}
     else if(!('--'.startsWith(buf)||'[CDATA['.startsWith(buf)))bad(/^D/i.test(buf)?'DOCTYPE/DTD is not allowed':'unsupported markup declaration');
     break;
    }
    case COMMENT:{
     const c=s.charCodeAt(i++);
     if(c===45)dashes++;
     else{if(dashes>=2){if(dashes===2&&c===62){state=TEXT;textTail='';dashes=0;break;}bad('double hyphen in comment');}dashes=0;}
     break;
    }
    case CDATA:{
     // dashes counts trailing ']' characters (max meaningful 2)
     const c=s.charCodeAt(i);
     if(c===62&&dashes>=2){text=text.slice(0,-2);textLen-=2;state=TEXT;textTail='';dashes=0;i++;break;}
     if(c===93){dashes++;appendText(']');i++;break;}
     dashes=0;
     let j=i;while(j<n){const d=s.charCodeAt(j);if(d===93||d===62)break;j++;}
     if(j===i){appendText(s[i]);i++;}else{appendText(s.slice(i,j));i=j;}
     break;
    }
    case DECLS:{
     buf+=s[i++];
     if(buf.length>=5&&!buf.startsWith('<?xml'))bad('processing instructions are not allowed');
     if(buf.length>256)bad('XML declaration too long');
     if(buf.endsWith('?>')){
      const m=DECL.exec(buf);if(!m)bad('malformed XML declaration');
      const enc=m[3];
      if(enc!==undefined){const ok=utf16?/^utf-16(le|be)?$/i.test(enc):/^utf-8$/i.test(enc);if(!ok)throw new DataError('UNSUPPORTED_SOURCE','XML: unsupported or mismatched encoding declaration');}
      state=TEXT;buf='';
     }
     break;
    }
    case START_NAME:{
     const c=s.charCodeAt(i);
     if(isWs(c)||c===47||c===62){if(!name)bad('empty element name');state=IN_TAG;sawSpace=false;break;}
     name+=s[i++];if(name.length>maxName)limit('name too long');
     break;
    }
    case IN_TAG:{
     const c=s.charCodeAt(i);
     if(isWs(c)){sawSpace=true;i++;break;}
     if(c===62){i++;state=TEXT;startTag(false);break;}
     if(c===47){i++;state=SELF_CLOSE;break;}
     if(!sawSpace)bad('missing whitespace between attributes');
     if(attrs.length>=maxAttributes)limit('too many attributes');
     state=ATTR_NAME;attrName='';break;
    }
    case ATTR_NAME:{
     const c=s.charCodeAt(i);
     if(isWs(c)||c===61){checkName(attrName);state=ATTR_EQ;break;}
     if(c===62||c===47||c===60||c===34||c===39)bad('malformed attribute');
     attrName+=s[i++];if(attrName.length>maxName)limit('name too long');
     break;
    }
    case ATTR_EQ:{
     const c=s.charCodeAt(i++);
     if(isWs(c))break;
     if(c!==61)bad('expected = in attribute');
     state=ATTR_QUOTE;break;
    }
    case ATTR_QUOTE:{
     const c=s.charCodeAt(i++);
     if(isWs(c))break;
     if(c!==34&&c!==39)bad('unquoted attribute value');
     quote=c;attrValue='';state=ATTR_VALUE;break;
    }
    case ATTR_VALUE:{
     let j=i;
     while(j<n){const d=s.charCodeAt(j);if(d===quote||d===38||d===60||d===9||d===10||d===13)break;j++;}
     if(j>i){attrValue+=s.slice(i,j);if(attrValue.length>maxAttr)limit('attribute value too long');i=j;}
     if(i>=n)break;
     const d=s.charCodeAt(i++);
     if(d===quote){for(const [q] of attrs)if(q===attrName)bad('duplicate attribute');attrs.push([attrName,attrValue]);state=IN_TAG;sawSpace=false;}
     else if(d===38){state=REF;refBody='';refReturn=ATTR_VALUE;}
     else if(d===60)bad('< in attribute value');
     else{attrValue+=' ';if(attrValue.length>maxAttr)limit('attribute value too long');}
     break;
    }
    case SELF_CLOSE:{
     if(s.charCodeAt(i++)!==62)bad('malformed empty-element tag');
     state=TEXT;startTag(true);break;
    }
    case END_NAME:{
     const c=s.charCodeAt(i);
     if(isWs(c)||c===62){if(!name)bad('empty end tag');state=END_WS;break;}
     name+=s[i++];if(name.length>maxName)limit('name too long');
     break;
    }
    case END_WS:{
     const c=s.charCodeAt(i++);
     if(isWs(c))break;
     if(c!==62)bad('malformed end tag');
     state=TEXT;endTag(name);break;
    }
   }
  }
  consumed+=n;
 }
 function decodeChunk(chunk,final){
  let s;
  try{s=decoder.decode(chunk,{stream:!final});}catch{bad(utf16?'invalid UTF-16':'invalid UTF-8');}
  if(pendingCR){s='\r'+s;pendingCR=false;}
  if(!final&&s.endsWith('\r')){pendingCR=true;s=s.slice(0,-1);}
  if(BAD_CHAR.test(s))bad('forbidden control character');
  if(s.indexOf('\r')>=0)s=s.replace(/\r\n?/g,'\n');
  if(s)feed(s);
 }
 function guard(f){if(ended||failed)bad('reader is closed');try{f();}catch(e){failed=true;throw e;}}
 return {
  push(chunk){guard(()=>{
   if(!(chunk instanceof Uint8Array))throw new TypeError('XML chunk must be a Uint8Array');
   bytes+=chunk.length;if(bytes>maxBytes)limit('part exceeds byte limit');
   if(!decoder){
    const h=new Uint8Array(head.length+chunk.length);h.set(head);h.set(chunk,head.length);
    if(h.length<4){head=h;return;}
    if(h[0]===0xFF&&h[1]===0xFE){utf16=true;decoder=new TextDecoder('utf-16le',{fatal:true});}
    else if(h[0]===0xFE&&h[1]===0xFF){utf16=true;decoder=new TextDecoder('utf-16be',{fatal:true});}
    else if(h[0]===0||h[1]===0)throw new DataError('UNSUPPORTED_SOURCE','XML: unsupported encoding (UTF-16 requires a byte order mark)');
    else decoder=new TextDecoder('utf-8',{fatal:true});
    head=null;decodeChunk(h,false);return;
   }
   decodeChunk(chunk,false);
  });},
  end(){guard(()=>{
   if(!decoder){if(!head.length)bad('empty document');if(head[0]===0||head[1]===0)throw new DataError('UNSUPPORTED_SOURCE','XML: unsupported encoding');decoder=new TextDecoder('utf-8',{fatal:true});const h=head;head=null;decodeChunk(h,true);}
   else decodeChunk(new Uint8Array(0),true);
   ended=true;
   if(state!==TEXT)bad('unexpected end of document');
   if(stack.length||!rootSeen)bad('unclosed or missing root element');
   flushText();
  });}
 };
}
// Minimal element tree for small parts. Each element: {ns,local,attrs,children,text}
// where text concatenates the element's direct character data.
export function createXmlTreeBuilder(options={}){
 const maxBytes=options.maxBytes??8388608,maxNodes=bound(options.maxNodes,XML_LIMITS.maxTreeNodes,MAX_TREE_NODES,'tree node count');
 let root=null,nodes=0;const stack=[];
 const reader=createXmlReader(e=>{
  if(e.type==='start'){
   if(++nodes>maxNodes)limit('too many elements');
   const el={ns:e.ns,local:e.local,attrs:e.attrs,children:[],text:''};
   if(stack.length)stack[stack.length-1].children.push(el);else root=el;
   stack.push(el);
  }else if(e.type==='end')stack.pop();
  else stack[stack.length-1].text+=e.text;
 },{...options,maxBytes});
 return {push:c=>reader.push(c),end(){reader.end();return root;}};
}
export function parseXmlTree(bytes,options={}){
 const b=createXmlTreeBuilder(options);
 for(let i=0;i<bytes.length;i+=65536)b.push(bytes.subarray(i,i+65536));
 return b.end();
}
