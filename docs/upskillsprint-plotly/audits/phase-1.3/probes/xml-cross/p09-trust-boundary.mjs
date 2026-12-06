// XS probe 09: parent-side validation of child (untrusted) discovery/failure messages.
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const P=await import('file://'+ROOT+'/pyplot/core/ingestion-protocol.mjs');
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
const id={requestId:'r1',epoch:0,taskId:'t1'};
const env=(kind,f)=>({protocol:1,kind,...id,...f});
// discovery with prototype-named ids / detail keys
const v=P.validateDiscovery(env('discovery',{discovery:{format:'xlsx',locations:[{id:'constructor',kind:'worksheet',label:'x'}],details:{constructor:{rows:1}},previews:{constructor:{rows:[['a']]}}}}),id);
out('details prototype',{proto:Object.getPrototypeOf(v.details)===Object.prototype?'Object.prototype':'null',lookupToString:typeof v.details.toString,previewsProto:Object.getPrototypeOf(v.previews)===null?'null':'Object.prototype'});
try{P.validateDiscovery(env('discovery',{discovery:{locations:[],previews:{},['__proto__']:{x:1}}}),id);out('__proto__ key',{accepted:true});}catch(e){out('__proto__ key (own via JSON)',{rejected:e.message});}
const evil=JSON.parse('{"locations":[],"previews":{},"__proto__":{"polluted":1}}');
try{const r=P.validateDiscovery(env('discovery',{discovery:evil}),id);out('own __proto__ key',{accepted:true,polluted:({}).polluted});}catch(e){out('own __proto__ key',{rejected:e.message});}
// failure message sanitisation
for(const m of ['a\u0085b','x‮exe.txt','lone \uD800 surrogate','line sep','ok message']){try{const e=P.validateFailure(env('failure',{code:'INVALID_SOURCE_DATA',message:m}),id);out('failure '+JSON.stringify(m),{result:JSON.stringify(e.message),wellFormed:e.message.isWellFormed()});}catch(e){out('failure '+JSON.stringify(m),{rejected:e.message});}}
// child cannot claim parent-owned outcomes
for(const code of ['ABORTED','TIMEOUT','ACCESS_DENIED','IMPORTS_DISABLED']){try{P.validateFailure(env('failure',{code,message:'x'}),id);out('failure code '+code,{accepted:true});}catch(e){out('failure code '+code,{rejected:true});}}
// child-side truncation can split a surrogate pair (ingestion.worker.mjs: .slice(0,300))
const msg=('x'.repeat(299)+'\u{1F600}');const cut=msg.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,300);
try{const e=P.validateFailure(env('failure',{code:'INVALID_SOURCE_DATA',message:cut}),id);out('child slice(0,300) of emoji at 300',{wellFormed:e.message.isWellFormed()});}catch(e){out('child slice',{rejected:e.message});}
// normalizeIngestionRequest: extra keys / prototype objects
for(const [n,req] of [['extra key',{mode:'discover',format:'csv',options:{},x:1}],['class instance options',{mode:'discover',format:'csv',options:new (class A{})()}],['format __proto__',{mode:'discover',format:'__proto__',options:{}}],['options with getter',{mode:'discover',format:'csv',options:Object.defineProperty({},'delimiter',{get(){return ','},enumerable:true})}]]){try{P.normalizeIngestionRequest(req);out('request '+n,{accepted:true});}catch(e){out('request '+n,{rejected:e.message});}}
