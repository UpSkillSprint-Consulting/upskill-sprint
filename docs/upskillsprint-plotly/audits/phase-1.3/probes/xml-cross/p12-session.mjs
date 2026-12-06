// XS probe 12: session/workspace isolation on identity change and revocation during an import request.
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const {WorkspaceSession}=await import('file://'+ROOT+'/pyplot/core/session.mjs');
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
let made=0;const workers=[];
const factory=({onClose})=>{const w={n:++made,closed:false,close(){this.closed=true;},request:(op)=>new Promise(r=>setTimeout(()=>r({op,worker:w.n}),50))};workers.push(w);return w;};
const roles={alice:'administrator',bob:'administrator',eve:'viewer'};
const s=new WorkspaceSession({verify:async u=>({data:roles[u.id]}),workerFactory:factory});
await s.update({id:'alice'});
const p=s.request('importSource',{});
await s.update({id:'bob'});
try{const r=await p;out('in-flight request after user switch',{resolved:r});}catch(e){out('in-flight request after user switch',{code:e.code});}
out('alice worker closed, bob has new worker',{aliceClosed:workers[0].closed,workers:made});
const r2=await s.request('list');out('bob request served by',{worker:r2.worker});
const p3=s.request('importSource',{});await s.update({id:'eve'});
try{await p3;out('revocation (eve viewer)',{resolved:true});}catch(e){out('revocation (eve viewer)',{code:e.code,state:s.state,bobClosed:workers[1].closed});}
try{await s.request('list');}catch(e){out('request after denial',{code:e.code});}
await s.update({id:'alice'});out('alice again gets fresh worker',{worker:(await s.request('list')).worker,made});
