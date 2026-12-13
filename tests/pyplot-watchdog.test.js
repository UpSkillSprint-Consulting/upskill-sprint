const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([import('../pyplot/core/worker-client.mjs'),import('../pyplot/core/worker-entry.mjs')]);
function clock(t){
 let now=0;
 t.mock.method(performance,'now',()=>now);
 t.mock.timers.enable({apis:['setTimeout']});
 return ms=>{now+=ms;t.mock.timers.tick(ms);};
}
function fake(){const listeners={};return {messages:[],terminated:false,addEventListener(k,f){listeners[k]=f;},postMessage(m){this.messages.push(m);},terminate(){this.terminated=true;},emit(m){listeners.message({data:m});}};}
const input={name:'D',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[2],[3],[4]]};
const progress=(w,completed,total=4,id=1)=>w.emit({protocol:1,id,kind:'progress',completed,total});
const reply=(w,id,ok=true)=>w.emit(ok?{protocol:1,id,ok:true,value:'committed'}:{protocol:1,id,ok:false,error:{code:'ABORTED',message:'Cancelled'}});
test('progress extends idle budget without settling the request',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:100,maxTaskMs:1000,cancelGraceMs:100});try{const p=c.request('register',{input});for(let i=1;i<=3;i++){advance(45);progress(w,i);}assert.equal(w.messages.length,1);reply(w,1);assert.equal(await p,'committed');}finally{c.close();}});
test('stalled registration cancels cooperatively and retains worker when acknowledged',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:20,maxTaskMs:200,cancelGraceMs:100});try{const p=c.request('register',{input});const caught=assert.rejects(p,e=>e.code==='ABORTED');advance(40);assert.equal(w.messages[1].kind,'cancel');reply(w,1,false);await caught;assert.equal(c.closed,false);const q=c.request('list');reply(w,2);assert.equal(await q,'committed');}finally{c.close();}});
test('unresponsive cooperative task is terminated after cancellation grace',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:15,maxTaskMs:100,cancelGraceMs:20});const caught=assert.rejects(c.request('register',{input}),e=>e.code==='WORKER_TIMEOUT');advance(15);advance(20);await caught;assert.equal(w.messages[1].kind,'cancel');assert.equal(w.terminated,true);});
test('wrong id, repeated or invalid progress cannot renew idle budget',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:60,maxTaskMs:500,cancelGraceMs:100});try{const p=c.request('register',{input});const caught=assert.rejects(p,e=>e.code==='ABORTED');progress(w,1);advance(35);progress(w,1);progress(w,3,9);progress(w,3,4,999);advance(45);assert.equal(w.messages[1].kind,'cancel');reply(w,1,false);await caught;}finally{c.close();}});
test('late committed response remains truthful after watchdog cancellation',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:20,maxTaskMs:200,cancelGraceMs:100});try{const p=c.request('register',{input});advance(40);assert.equal(w.messages[1].kind,'cancel');reply(w,1);assert.equal(await p,'committed');assert.equal(c.closed,false);}finally{c.close();}});
test('absolute task budget cannot be extended by continuing progress',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:100,maxTaskMs:140,cancelGraceMs:100});try{const p=c.request('register',{input});const caught=assert.rejects(p,e=>e.code==='ABORTED');advance(45);progress(w,1);advance(45);progress(w,2);advance(65);assert.equal(w.messages[1].kind,'cancel');reply(w,1,false);await caught;}finally{c.close();}});
test('actual worker entry emits correlated progress and terminal success',async()=>{const [, {attachWorker}]=await modules;let receive;const messages=[];let done;const terminal=new Promise(r=>done=r);attachWorker({listen:f=>receive=f,send:m=>{messages.push(m);if(typeof m.ok==='boolean')done(m);}});receive({protocol:1,id:7,operation:'register',args:{input:{...input,rows:Array.from({length:17000},(_,i)=>[i])}},cancellable:true});assert.equal((await terminal).ok,true);const events=messages.filter(m=>m.kind==='progress');assert.ok(events.length>=2);assert.ok(events.every(m=>m.id===7&&m.total===17000));assert.ok(events[1].completed>events[0].completed);});
// V-10: activity after the last source byte keeps a source task alive but never
// beyond the absolute deadline; activity for non-cooperative or unknown tasks,
// or with an unknown phase, is ignored.
const blobArgs={blob:new Blob(['a,b\n1,2\n']),source:{kind:'clipboard'},format:'csv'};
const activity=(w,id=1,phase='process')=>w.emit({protocol:1,id,kind:'activity',phase});
test('V-10 activity renews only the idle budget of a source task',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:60,maxTaskMs:1000,cancelGraceMs:100});
 try{const seen=[];const p=c.request('validateSource',blobArgs,{onActivity:x=>seen.push(x)});for(let i=0;i<5;i++){advance(40);activity(w);}assert.equal(w.messages.length,1,'no cancellation while work is reported');w.emit({protocol:1,id:1,ok:true,value:'done'});assert.equal(await p,'done');assert.equal(seen.length,5);}finally{c.close();}});
test('V-10 activity cannot extend a task past the absolute deadline',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:50,maxTaskMs:150,cancelGraceMs:50});
 try{const p=c.request('validateSource',blobArgs);const caught=assert.rejects(p,e=>e.code==='ABORTED');
  for(let elapsed=20;elapsed<150;elapsed+=20){advance(20);activity(w);}
  advance(10);assert.equal(w.messages[1]?.kind,'cancel','cancelled at the absolute deadline despite activity');
  reply(w,1,false);await caught;
 }finally{c.close();}});
test('V-10 invalid activity does not renew the idle budget',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:50,maxTaskMs:500,cancelGraceMs:100});
 try{const p=c.request('validateSource',blobArgs);const caught=assert.rejects(p,e=>e.code==='ABORTED');for(let i=0;i<4;i++){advance(20);activity(w,1,'bogus');activity(w,99);}assert.equal(w.messages[1]?.kind,'cancel');reply(w,1,false);await caught;}finally{c.close();}});
test('V-10 register (non-source) tasks ignore activity',async t=>{const [{DatasetWorkerClient}]=await modules;const advance=clock(t);const w=fake(),c=new DatasetWorkerClient({workerFactory:()=>w,timeoutMs:50,maxTaskMs:500,cancelGraceMs:100});
 try{const p=c.request('register',{input});const caught=assert.rejects(p,e=>e.code==='ABORTED');for(let i=0;i<4;i++){advance(20);activity(w);}assert.equal(w.messages[1]?.kind,'cancel');reply(w,1,false);await caught;}finally{c.close();}});
