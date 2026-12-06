// XS probe 08: production activation gate (dataset.worker.mjs) and untrusted-message attempts to reach qualification paths.
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const CORE='file://'+ROOT+'/pyplot/core/';
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
let workerCtor=0;globalThis.Worker=class{constructor(u){workerCtor++;this.u=String(u);}postMessage(){}addEventListener(){}terminate(){}};
const self=new EventTarget();const replies=[];self.postMessage=(m)=>replies.push(m);self.close=()=>{};
globalThis.self=self;
await import(CORE+'dataset.worker.mjs');
const send=m=>self.dispatchEvent(new MessageEvent('message',{data:m}));
const wait=()=>new Promise(r=>setTimeout(r,50));
const blob=new Blob(['a\n1\n']);
let id=1;
const msgs=[
 {protocol:1,id:id++,operation:'discoverSource',cancellable:true,args:{blob,source:{kind:'csv'},format:'csv',options:{}}},
 {protocol:1,id:id++,operation:'discoverSource',cancellable:true,importsEnabled:true,args:{blob,source:{kind:'csv'},format:'csv',options:{},importsEnabled:true}},
 {protocol:1,id:id++,operation:'importSource',cancellable:true,args:{blob,source:{kind:'csv'},format:'csv',registrationKey:'k'.repeat(20)}},
 {protocol:1,id:id++,operation:'prepareInternal',args:{}},
 {protocol:1,id:id++,operation:'enableImports',args:{}},
 {protocol:1,id:id++,operation:'__proto__',args:{}},
 {protocol:1,id:id++,operation:'constructor',args:{}},
 {protocol:1,id:id++,operation:'preview',args:{id:'x'}},
 {protocol:1,id:id++,operation:'analysis',args:{}},
 {protocol:1,id:id++,operation:'discoverSource',args:{blob}},
];
for(const m of msgs){replies.length=0;send(m);await wait();out(m.operation+(m.importsEnabled?' (+importsEnabled flag)':'')+(m.cancellable?'':' (non-cancellable)'),{reply:replies.map(r=>r.ok===false?r.error.code+': '+r.error.message:JSON.stringify(r).slice(0,120))});}
out('Worker constructed (ingestion child)',{count:workerCtor});
// dedicated disabled child
const child=new EventTarget();const cr=[];child.postMessage=m=>cr.push(m);let closed=false;child.close=()=>{closed=true;};globalThis.self=child;
await import(CORE+'ingestion-disabled.worker.mjs');child.dispatchEvent(new MessageEvent('message',{data:{protocol:1,kind:'prepare'}}));
out('ingestion-disabled.worker',{replies:cr,closed});
// attachWorker default (no importsEnabled) with a real-looking factory
const {attachWorker}=await import(CORE+'worker-entry.mjs');
let listener;const r2=[];attachWorker({listen:f=>{listener=f;},send:m=>r2.push(m),ingestionWorkerFactory:()=>{throw new Error('must not be called');}});
listener({protocol:1,id:1,operation:'validateSource',cancellable:true,args:{blob}});await wait();
out('attachWorker default importsEnabled',{reply:r2.map(r=>r.error?.code)});
let listener3;const r3=[];attachWorker({listen:f=>{listener3=f;},send:m=>r3.push(m),ingestionWorkerFactory:()=>{throw new Error('x');},importsEnabled:'true'});
listener3({protocol:1,id:1,operation:'discoverSource',cancellable:true,args:{blob,source:{kind:'csv'},format:'csv'}});await wait();
out('attachWorker importsEnabled:"true" (string)',{reply:r3.map(r=>r.error?.code)});
process.exit(0);
