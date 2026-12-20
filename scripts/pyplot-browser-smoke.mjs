import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {checkDatasetManager} from './pyplot-fixtures/manager-browser-check.mjs';
import {checkStatisticalProfile} from './pyplot-fixtures/profile-browser-check.mjs';
import {checkTransformations} from './pyplot-fixtures/transform-browser-check.mjs';
import {checkVariableSelector} from './pyplot-fixtures/variable-selector-browser.mjs';
import {checkAnalysisDataProvider} from './pyplot-fixtures/analysis-data-browser.mjs';
import {checkWorkspaceLocalStorage,checkWorkspaceWorkerRecovery} from './pyplot-fixtures/workspace-local-browser.mjs';
import {checkWorkspacePersistence} from './pyplot-fixtures/workspace-persistence-browser.mjs';
import {checkApplicationIcons} from './pyplot-fixtures/application-icons-browser.mjs';
const root=process.cwd();
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');const html=await readFile(resolve(root,'pyplot/index.html'),'utf8');res.end(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));return;}
 if(['/style.css','/site-nav.css','/pyplot/wizard.css','/pyplot/application.css'].includes(path)){try{res.setHeader('Content-Type','text/css');res.end(await readFile(resolve(root,'.'+path)));}catch{res.writeHead(404).end();}return;}
 if(['/test-fixtures/preparation-parent.mjs','/test-fixtures/preparation-child.mjs','/test-fixtures/ingestion-parent.mjs','/test-fixtures/ingestion-child.mjs','/test-fixtures/live-import.worker.mjs','/test-fixtures/workspace-crash.worker.mjs'].includes(path)){res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'scripts/pyplot-fixtures',path.split('/').pop()),'utf8'));return;}
 if(!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path)){console.error('Fixture rejected module path:',path);res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'.'+path)));}catch{console.error('Fixture module not found:',path);res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   await checkApplicationIcons(browser,'http://127.0.0.1:'+server.address().port);
   console.log(engine.name()+': semantic application icon raster, theme and keyboard checks passed');
   const page=await browser.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
   const transport=await page.evaluate(async()=>{
    const run=(rows,mode)=>new Promise((resolve,reject)=>{const w=new Worker('/test-fixtures/ingestion-parent.mjs',{type:'module'});const timer=setTimeout(()=>{w.terminate();reject(Error('Ingestion fixture timeout'));},30000);w.onmessage=e=>{clearTimeout(timer);w.terminate();resolve(e.data);};w.onerror=e=>{clearTimeout(timer);w.terminate();reject(Error(e.message));};w.postMessage({rows,mode});});
    return {small:await run(10000,'success'),large:await run(100000,'success'),revoke:await run(100000,'revoke')};
   });
   for(const [key,n] of [['small',10000],['large',100000]]){const r=transport[key];assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.rows,n);assert.equal(r.bytes,n*9);assert.equal(r.first,7);assert.equal(r.chunks,Math.ceil(n/4096));}
   assert.deepEqual(transport.revoke,{ok:false,code:'ABORTED'});
   console.log(engine.name()+': phase 1.3.1 actual nested-worker transport, transfer, ACK, revocation and timing samples '+JSON.stringify(transport));
   const result=await page.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    let role='administrator';
    const session=new WorkspaceSession({verify:async()=>({data:role})});
    try{
     await session.update({id:'admin-a'});
     const input={name:'Smoke',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[null],[0]]};
     const args={input,registrationKey:'browser_smoke_0001'};
     const d=await session.request('register',args);
     const retry=await session.request('register',args);
     const p=await session.request('projectNumeric',{datasetId:d.id,version:1,columnIds:[d.columns[0].id]});
     await session.update({id:'admin-a'});
     const count=(await session.request('list')).datasets.length;
     role='registered';await session.update({id:'admin-a'});
     let denied=false;try{await session.request('list');}catch(e){denied=e.code==='ACCESS_DENIED';}
     role='administrator';await session.update({id:'admin-b'});
     const isolated=(await session.request('list')).datasets.length===0;
     await session.update(null);
     return {retry:retry.id===d.id,typed:p.columns[0].values instanceof Float64Array,values:[...p.columns[0].values],indices:[...p.sourceIndices],count,denied,isolated,signedOut:session.state==='signed-out'};
    }finally{session.dispose();}
   });
   assert.deepEqual(result,{retry:true,typed:true,values:[1,0],indices:[0,2],count:1,denied:true,isolated:true,signedOut:true});
   // B9.6: actual production worker and authorized binding; no synthetic dispatcher.
   const isolation=await page.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
    const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
    let rpc=0,dispatches=0,role='administrator';
    const user={id:'isolation-admin'};
    const session=new WorkspaceSession({verify:async()=>{rpc++;return {data:role};},workerFactory:opts=>new DatasetWorkerClient({...opts,workerFactory:()=>{
     const w=new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'});
     const post=w.postMessage.bind(w);w.postMessage=(...args)=>{dispatches++;return post(...args);};return w;
    }})});
    const binding=bindWorkspace({auth:{getUser:()=>user,onChange:f=>f(user)},session,document,window,intervalMs:600000});
    const api=createWorkspaceApi(binding);
    const blocked=['preview','analysis','constructor','__proto__','toString','hasOwnProperty','LIST','list ','',null,42,{},['list']];
    const code=p=>p.then(()=> 'SUCCESS',e=>e.code);
    const input={name:'Isolation',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[2]]};
    const key='isolation_fixture_001';
    let raw;
    try{
     for(let i=0;i<500&&session.state!=='ready';i++)await new Promise(r=>setTimeout(r,10));
     if(session.state!=='ready')throw Error('Isolation session not ready');
     const saved=await api.register(input,{registrationKey:key});
     const baseline=await api.list(),ledger=await api.registrationStatus(key);
     const priorRpc=rpc,priorDispatch=dispatches;
     const rejected=[];
     for(const op of blocked)rejected.push(await code(binding.request(op,{id:saved.id,datasetId:saved.id,version:1,columnIds:[saved.columns[0].id]})));
     const noRpc=rpc===priorRpc,noDispatch=dispatches===priorDispatch;
     const same=JSON.stringify(await api.list())===JSON.stringify(baseline)&&JSON.stringify(await api.registrationStatus(key))===JSON.stringify(ledger);
     const facadeHidden=['request','preview','analysis','registry'].every(k=>api[k]===undefined)&&Object.isFrozen(api);
     const projection=await api.projectNumeric({datasetId:saved.id,version:1,columnIds:[saved.columns[0].id]});
     const modernWorks=JSON.stringify([...projection.columns[0].values])==='[1,2]';
     // Test the actual worker entry independently of the binding. A raw worker
     // owns a separate empty registry; static modules are not auth credentials.
     raw=new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'});
     let id=0;
     const request=(operation,args={},extra={})=>new Promise((resolve,reject)=>{
      const n=++id,t=setTimeout(()=>{raw.removeEventListener('message',receive);reject(Error('Raw worker request timed out'));},10000);
      function receive({data:m}){if(m.id!==n||m.kind==='progress')return;clearTimeout(t);raw.removeEventListener('message',receive);resolve(m);}
      raw.addEventListener('message',receive);raw.postMessage({protocol:1,id:n,operation,args,...extra});
     });
     const registered=await request('register',{input,registrationKey:key});
     if(!registered.ok)throw Error('Raw fixture registration failed');
     const d=registered.value,rawBefore=await request('list'),rawLedger=await request('registrationStatus',{registrationKey:key});
     const rawRejected=[];
     for(const op of blocked)rawRejected.push((await request(op,{id:d.id,datasetId:d.id,version:1,columnIds:[d.columns[0].id]})).error?.code);
     const invalidProtocol=(await request('preview',{}, {protocol:2})).error?.code;
     const rawAfter=await request('list'),rawAfterLedger=await request('registrationStatus',{registrationKey:key});
     const rawSame=JSON.stringify(rawBefore.value)===JSON.stringify(rawAfter.value)&&JSON.stringify(rawLedger.value)===JSON.stringify(rawAfterLedger.value);
     const rawProjection=await request('projectNumeric',{datasetId:d.id,version:1,columnIds:[d.columns[0].id]});
     const rawModern=rawProjection.ok&&JSON.stringify([...rawProjection.value.columns[0].values])==='[1,2]';
     role='registered';await session.update(user);
     const denied=await code(binding.request('list'));
     return {count:blocked.length,rejected,rawRejected,noRpc,noDispatch,same,facadeHidden,modernWorks,invalidProtocol,rawSame,rawModern,denied};
    }finally{raw?.terminate();binding.dispose();}
   });
   assert.equal(isolation.count,13);
   assert.deepEqual(isolation.rejected,Array(13).fill('UNKNOWN_OPERATION'));
   assert.deepEqual(isolation.rawRejected,Array(13).fill('UNKNOWN_OPERATION'));
   for(const k of ['noRpc','noDispatch','same','facadeHidden','modernWorks','rawSame','rawModern'])assert.equal(isolation[k],true,k);
   assert.equal(isolation.invalidProtocol,'INVALID_MESSAGE');
   assert.equal(isolation.denied,'ACCESS_DENIED');
   console.log(engine.name()+': B9.6 legacy/arbitrary operation isolation at binding and production worker, registry/ledger integrity, modern projection and role denial passed');
   // B9.1: real nested workers, real supervisor and registry, synthetic data only.
   const nested=await page.evaluate(async()=>{
    const worker=new Worker('/test-fixtures/preparation-parent.mjs',{type:'module'});
    let next=0;
    const request=(mode)=>new Promise((resolve,reject)=>{
     const id=++next;
     const timer=setTimeout(()=>{worker.removeEventListener('message',receive);reject(Error('Nested fixture timeout: '+mode));},20000);
     function receive({data:m}){if(m.id!==id||m.kind==='progress')return;clearTimeout(timer);worker.removeEventListener('message',receive);resolve(m);}
     worker.addEventListener('message',receive);worker.postMessage({id,kind:'prepare',mode});
    });
    try{
     const out={};
     for(const mode of ['success','crash','stall','cancel','invalid'])out[mode]=await request(mode);
     const first=request('stall'),second=request('success');
     out.busy=await second;out.afterBusy=await first;
     return out;
    }finally{worker.terminate();}
   });
   for(const mode of ['success','crash','stall','cancel','invalid','afterBusy']){
    const r=nested[mode];assert.equal(r.preserved,true,mode);assert.equal(r.ledgerPreserved,true,mode);assert.equal(r.terminated,true,mode);assert.equal(r.detached,true,mode);
   }
   assert.deepEqual(nested.success.staged,{rows:[[7]]});
   assert.equal(nested.success.ok,true);
   for(const [mode,code] of Object.entries({crash:'PREPARATION_FAILED',stall:'PREPARATION_TIMEOUT',cancel:'ABORTED',invalid:'INVALID_STAGED',busy:'WORKER_BUSY',afterBusy:'PREPARATION_TIMEOUT'}))assert.equal(nested[mode].code,code,mode);
   console.log(engine.name()+': B9.1 nested worker success/crash/stall/cancel/invalid/busy, transferable detachment, registry and ledger preservation passed');
   // B9.2: real session/client lifecycle with an isolated synthetic transport.
   // Fixture maps register to staging only; production worker is unchanged.
   const lifecycle=await page.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    let role='administrator',offline=false,progress=null,created=0,closed=0;
    const states=[];
    const session=new WorkspaceSession({
     verify:async()=>offline?{status:0,error:{message:'Failed to fetch'}}:{data:role},
     onState:s=>states.push(s),
     workerFactory:opts=>new DatasetWorkerClient({...opts,workerFactory:()=>{
      created++;
      const w=new Worker('/test-fixtures/preparation-parent.mjs',{type:'module'});
      // Deliberately induced parent crash is handled by the actual client.
      w.addEventListener('error',e=>e.preventDefault());
      w.addEventListener('message',({data:m})=>{if(m.kind==='progress')progress?.();});
      const terminate=w.terminate.bind(w);w.terminate=()=>{closed++;terminate();};
      return w;
     }})
    });
    const user={id:'nested-admin'},args=mode=>({mode,input:{rows:[[7]]}});
    const waitProgress=()=>new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>{progress=null;reject(Error('No nested progress'));},6000);
     progress=()=>{clearTimeout(timer);progress=null;resolve();};
    });
    const code=p=>p.then(()=> 'SUCCESS',e=>e.code);
    const list=()=>session.request('list');
    const begin=()=>{const started=waitProgress(),result=code(session.request('register',args('hold')));return {started,result};};
    try{
     await session.update(user);
     const original=(await list()).datasets[0].id,epoch=session.epoch;
     const c=new AbortController(),started=waitProgress();
     const cancelled=code(session.request('register',args('hold'),{signal:c.signal}));
     await started;c.abort();
     const cancelCode=await cancelled,cancelPreserved=(await list()).datasets[0].id===original&&session.epoch===epoch;
     const failure=await code(session.request('register',args('crash')));
     const crashPreserved=(await list()).datasets[0].id===original&&session.epoch===epoch;
     const suspendedTask=begin();await suspendedTask.started;offline=true;await session.update(user);
     const suspended=session.state==='suspended'&&await code(list())==='AUTH_SUSPENDED';
     // A terminal preparation timeout while suspended cannot expose a result.
     const suspendedCode=await suspendedTask.result;offline=false;await session.update(user);
     const recovered=(await list()).datasets[0].id===original&&session.epoch===epoch;
     const revokedTask=begin();await revokedTask.started;role='registered';await session.update(user);
     const revokedCode=await revokedTask.result,revoked=session.state==='denied'&&closed===1;
     role='administrator';await session.update(user);
     const newId=(await list()).datasets[0].id;
     const switchTask=begin();await switchTask.started;await session.update({id:'other-admin'});
     const switchCode=await switchTask.result,isolated=(await list()).datasets[0].id!==newId&&closed===2;
     const logoutTask=begin();await logoutTask.started;await session.update(null);
     const logoutCode=await logoutTask.result,signedOut=session.state==='signed-out'&&closed===3;
     await session.update(user);
     const parentCode=await code(session.request('register',args('parent-crash')));
     const lost=session.state==='worker-lost'&&closed===4;
     const count=created;await session.update(user);
     const noRecreate=session.state==='worker-lost'&&created===count&&await code(list())==='WORKER_LOST';
     return {cancelCode,cancelPreserved,failure,crashPreserved,suspended,suspendedCode,recovered,revokedCode,revoked,switchCode,isolated,logoutCode,signedOut,parentCode,lost,noRecreate};
    }finally{session.dispose();}
   });
   assert.deepEqual(lifecycle,{cancelCode:'ABORTED',cancelPreserved:true,failure:'PREPARATION_FAILED',crashPreserved:true,suspended:true,suspendedCode:'AUTH_SUSPENDED',recovered:true,revokedCode:'STALE_SESSION',revoked:true,switchCode:'STALE_SESSION',isolated:true,logoutCode:'STALE_SESSION',signedOut:true,parentCode:'WORKER_LOST',lost:true,noRecreate:true});
   console.log(engine.name()+': B9.2 nested preparation cancellation, suspension/recovery, revocation, account switch, sign-out and parent loss passed (simulated role provider)');
   // Exercise actual landing markup and view controller with a controllable role provider.
   await page.evaluate(async()=>{
    const {createAccessView}=await import('/pyplot/core/access-view.mjs');
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    let role='administrator',session;
    const view=createAccessView({document,request:op=>session.request(op),redirect:()=>{}});
    session=new WorkspaceSession({verify:async()=>({data:role}),onState:view.show});
    window.smokeSession=session;
    window.smokeRole=v=>{role=v;return session.update({id:'focus-admin'});};
    await session.update({id:'focus-admin'});
   });
   const button=page.locator('#pyplot-test-workspace');
   await button.focus();
   await page.keyboard.press('Enter');
   await page.waitForFunction(()=>document.getElementById('pyplot-workspace-status').textContent.includes('Workspace connected'));
   await page.evaluate(()=>window.smokeRole('administrator'));
   assert.equal(await button.evaluate(el=>document.activeElement===el),true);
   assert.match(await page.locator('#pyplot-workspace-status').textContent(),/Workspace connected/);
   await page.evaluate(()=>window.smokeRole('registered'));
   assert.equal(await page.locator('#pyplot-member').isVisible(),false);
   await page.evaluate(()=>window.smokeSession.dispose());
   // Use the real binding and actual window events; role provider remains simulated.
   await page.reload();
   await page.evaluate(async()=>{
    const {createAccessView}=await import('/pyplot/core/access-view.mjs');
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    let user={id:'binding-admin'},role='administrator',offline=false,callback,binding,hold=null,calls=0,abortAfterDispatch=null;
    const auth={getUser:()=>user,onChange:f=>{callback=f;f(user)}};
    const view=createAccessView({document,request:op=>binding.request(op),redirect:()=>{}});
    const states=[];
    const session=new WorkspaceSession({
     verify:async()=>{calls++;if(hold)await hold;if(offline)return {status:0,error:{message:'Failed to fetch'}};return {data:role};},
     onState:s=>{states.push(s);view.show(s);},
     workerFactory:opts=>new DatasetWorkerClient({...opts,workerFactory:()=>{
      const worker=new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'});
      const post=worker.postMessage.bind(worker);
      worker.postMessage=m=>{post(m);if(m.operation==='register'&&m.cancellable&&abortAfterDispatch){const fn=abortAfterDispatch;abortAfterDispatch=null;fn();}};
      return worker;
     }})
    });
    binding=bindWorkspace({auth,session,document,window,intervalMs:600000});
    window.lifecycle={binding,session,states,calls:()=>calls,
     hold:()=>{let release;hold=new Promise(r=>release=r);return ()=>{hold=null;release();};},
     offline:v=>{offline=v;},role:v=>{role=v;},switchUser:id=>{user=id?{id}:null;callback(user);},
     cancelAfterDispatch:fn=>{abortAfterDispatch=fn;}};
   });
   await page.waitForFunction(()=>window.lifecycle.session.state==='ready');
   const connected=page.locator('#pyplot-workspace-status');
   const lifecycleButton=page.locator('#pyplot-test-workspace');
   await lifecycleButton.focus();
   await page.evaluate(()=>{window.releaseCheck=window.lifecycle.hold();window.dispatchEvent(new Event('focus'));});
   await page.keyboard.press('Enter');
   assert.equal(await lifecycleButton.getAttribute('aria-disabled'),'true');
   assert.equal(await connected.textContent(),'');
   await page.evaluate(()=>window.releaseCheck());
   await page.waitForFunction(()=>document.getElementById('pyplot-workspace-status').textContent.includes('Workspace connected'));
   assert.equal(await lifecycleButton.evaluate(el=>document.activeElement===el),true);
   const outcomes=await page.evaluate(async()=>{
    const h=window.lifecycle,wait=async state=>{for(let i=0;i<200;i++){if(h.session.state===state)return;await new Promise(r=>setTimeout(r,10));}throw Error('Expected '+state+', got '+h.session.state);};
    const input={name:'Preserved',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[2]]};
    const existing=await h.binding.request('register',{input,registrationKey:'lifecycle_existing_01'});
    const epoch=h.session.epoch;
    h.offline(true);window.dispatchEvent(new Event('focus'));await wait('suspended');
    let suspended=false;try{await h.binding.request('list');}catch(e){suspended=e.code==='AUTH_SUSPENDED';}
    const hidden=document.getElementById('pyplot-member').hidden;
    h.offline(false);window.dispatchEvent(new Event('online'));await wait('ready');
    // Allow the binding's verification finally handler to settle.
    await new Promise(r=>setTimeout(r,0));
    const recovered=(await h.binding.request('list')).datasets[0].id===existing.id&&h.session.epoch===epoch;
    const c=new AbortController(),args={input:{...input,rows:Array.from({length:30000},(_,i)=>[i])},registrationKey:'lifecycle_cancel_01'};
    h.cancelAfterDispatch(()=>c.abort());
    let cancelled=false;try{await h.binding.request('register',args,{signal:c.signal});}catch(e){cancelled=e.code==='ABORTED';}
    const retained=(await h.binding.request('list')).datasets.map(d=>d.id).join()===existing.id;
    const committed=await h.binding.request('register',args,{signal:new AbortController().signal});
    const replay=(await h.binding.request('register',args)).id===committed.id;
    h.role('special');window.dispatchEvent(new Event('focus'));await wait('denied');
    await new Promise(r=>setTimeout(r,0));
    const count=h.states.length,prior=h.calls();window.dispatchEvent(new Event('focus'));
    for(let i=0;i<100&&h.calls()===prior;i++)await new Promise(r=>setTimeout(r,10));
    await new Promise(r=>setTimeout(r,0));
    const quiet=h.states.length===count&&h.session.state==='denied'&&h.calls()>prior;
    let denied=false;try{await h.binding.request('list');}catch(e){denied=e.code==='ACCESS_DENIED';}
    h.role('administrator');h.switchUser('new-admin');await wait('ready');await new Promise(r=>setTimeout(r,0));
    const isolated=(await h.binding.request('list')).datasets.length===0;
    window.dispatchEvent(new Event('pagehide'));const closed=h.session.state==='closed';
    return {suspended,hidden,recovered,cancelled,retained,replay,quiet,denied,isolated,closed};
   });
   assert.deepEqual(outcomes,{suspended:true,hidden:true,recovered:true,cancelled:true,retained:true,replay:true,quiet:true,denied:true,isolated:true,closed:true});
   console.log(engine.name()+': real binding focus, online recovery, cooperative cancellation, quiet denial and pagehide passed (simulated role provider)');
   // Test the real wizard markup and all three production stylesheets.
   await page.reload();
   await page.evaluate(async()=>{
    const {createImportWizardView}=await import('/pyplot/core/import-wizard-view.mjs');
    const {createAccessView}=await import('/pyplot/core/access-view.mjs');
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
    let role='administrator',binding;const user={id:'wizard-admin'};
    const view=createImportWizardView({document});
    const access=createAccessView({document,request:op=>binding.request(op),redirect:()=>{}});
    const session=new WorkspaceSession({verify:async()=>({data:role}),onState:s=>{access.show(s);view.show(s);}});
    binding=bindWorkspace({auth:{getUser:()=>user,onChange:f=>f(user)},session,document,window,intervalMs:600000});
    window.wizardTest={session,binding,setRole:r=>{role=r;window.dispatchEvent(new Event('focus'));}};
   });
   await page.addStyleTag({url:'/style.css'});await page.addStyleTag({url:'/site-nav.css'});await page.addStyleTag({url:'/pyplot/wizard.css'});
   await page.waitForFunction(()=>window.wizardTest.session.state==='ready');
   const wiz=page.locator('#pyplot-import-wizard'),next=wiz.locator('#pp-next'),panel=wiz.locator('#pp-panel');
   assert.equal(await wiz.isVisible(),true);
   assert.equal(await next.isDisabled(),true);
   const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
   for(const width of [320,768,1280]){
    await page.setViewportSize({width,height:900});
    for(const theme of ['light','dark']){
     await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
     const metrics=await wiz.evaluate(el=>{
      // Convert computed colors to sRGB using the browser, including CSS Color 4.
      const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const rgba=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle='transparent';ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);};
      const get=n=>getComputedStyle(n),colors=n=>{const s=get(n);let p=n,bg=rgba(s.backgroundColor);while(p.parentElement&&bg[3]===0){p=p.parentElement;bg=rgba(get(p).backgroundColor);}return {label:n.textContent.trim(),text:rgba(s.color),bg,rawText:s.color,rawBg:get(p).backgroundColor};};
      return {width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,rootWidth:el.clientWidth,rootScroll:el.scrollWidth,grid:get(el.querySelector('.pp-source-grid')).gridTemplateColumns.split(' ').length,pairs:[...el.querySelectorAll('h2,h3,.pp-note,.pp-source-card strong,.pp-source-card small,[aria-current="step"]')].map(colors)};
     });
     assert.ok(metrics.scroll<=metrics.width+1,JSON.stringify({width,theme,metrics}));
     assert.ok(metrics.rootScroll<=metrics.rootWidth+1);
     assert.equal(metrics.grid,width===320?1:2);
     for(const pair of metrics.pairs){assert.equal(pair.text[3],255,JSON.stringify({theme,pair}));assert.equal(pair.bg[3],255,JSON.stringify({theme,pair}));const a=lum(pair.text),b=lum(pair.bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,JSON.stringify({theme,pair}));}
    }
   }
   const excel=wiz.locator('input[value="excel"]');await excel.focus();await page.keyboard.press('Space');
   assert.equal(await excel.isChecked(),true);assert.equal(await excel.evaluate(el=>document.activeElement===el),true);
   await next.click();assert.equal(await panel.locator('h3').textContent(),'Location');
   assert.equal(await panel.locator('h3').evaluate(el=>document.activeElement===el),true);
   assert.equal(await panel.locator('.pp-location-list input').count(),5);
   await panel.locator('[value="demo-sales"]').check();assert.equal(await next.isDisabled(),true);
   await panel.getByRole('button',{name:'Apply selected locations'}).click();await next.click();
   const picker=panel.getByLabel('Active dataset');
   await panel.getByRole('button',{name:'Generate synthetic preview'}).click();assert.equal(await panel.locator('tbody tr').count(),5);assert.equal(await next.isDisabled(),true);
   await picker.selectOption('demo-sales');await panel.getByRole('button',{name:'Generate synthetic preview'}).click();assert.match(await panel.textContent(),/Revenue/);
   await picker.selectOption('demo-production');assert.match(await panel.textContent(),/Cycle time/);await next.click();
   // B9.5: exercise every dirty-control family in the actual browser.
   const apply=panel.getByRole('button',{name:'Apply configuration',exact:true});
   const discard=panel.getByRole('button',{name:'Discard unapplied changes',exact:true});
   const back=wiz.locator('#pp-back'),restart=wiz.locator('#pp-restart');
   const feedback=wiz.locator('#pp-feedback');
   const col=panel.locator('details[data-column-index="1"]');
   const edit=async(label,value)=>{const input=col.getByLabel(label,{exact:true});await input.fill(value);};
   const open=async(label)=>{const d=label==='Column 2:'?col:panel.locator('details').filter({has:page.locator('summary',{hasText:label})}).first();if(!(await d.evaluate(e=>e.open)))await d.locator(':scope > summary').click();assert.equal(await d.evaluate(e=>e.open),true);return d;};
   await apply.click();assert.equal(await next.isDisabled(),true);
   await picker.selectOption('demo-sales');await apply.click();assert.equal(await next.isDisabled(),false);
   const originalName=await panel.getByLabel('Dataset name').inputValue();
   async function assertDirty(){
    assert.equal(await next.isDisabled(),true);
    await back.click();assert.match(await feedback.textContent(),/Apply or discard/);assert.equal(await panel.locator('h3').textContent(),'Configure');
    await restart.click();assert.match(await feedback.textContent(),/Apply or discard/);assert.equal(await panel.locator('h3').textContent(),'Configure');
    await picker.selectOption('demo-production');assert.equal(await picker.inputValue(),'demo-sales');assert.match(await feedback.textContent(),/Apply or discard/);
   }
   await panel.getByLabel('Dataset name').fill('Edited demo');
   await assertDirty();assert.equal(await panel.getByLabel('Dataset name').inputValue(),'Edited demo');
   await discard.click();assert.equal(await panel.getByLabel('Dataset name').inputValue(),originalName);assert.equal(await next.isDisabled(),false);
   await panel.getByLabel('First row contains headers').uncheck();await assertDirty();await discard.click();assert.equal(await panel.getByLabel('First row contains headers').isChecked(),true);
   await open('Column 2:');await edit('Measurement unit','CAD');await assertDirty();await apply.click();await open('Column 2:');assert.equal(await col.getByLabel('Measurement unit',{exact:true}).inputValue(),'CAD');
   await edit('Decimal places (display only)','2');await assertDirty();await apply.click();
   await open('Column 2:');await col.getByLabel('Data type',{exact:true}).selectOption('text');await assertDirty();await apply.click();assert.match(await feedback.textContent(),/precision/);assert.equal(await next.isDisabled(),true);assert.equal(await col.getByLabel('Data type',{exact:true}).inputValue(),'text');
   await discard.click();await open('Column 2:');assert.equal(await col.getByLabel('Data type',{exact:true}).inputValue(),'number');
   await col.getByLabel('response',{exact:true}).check();await assertDirty();await apply.click();
   await open('Column 2:');await edit('Category levels (JSON array, in declared order)','[1,2]');await assertDirty();await discard.click();
   await open('Column 2:');await edit('Missing-value tokens (JSON string array)','["NA"]');await assertDirty();await apply.click();
   await open('Column 2:');await col.locator('summary',{hasText:'Engineering specifications (optional)'}).click();
   await edit('Lower specification limit','100');await edit('Upper specification limit','50');await assertDirty();await apply.click();assert.match(await feedback.textContent(),/LSL must be less than USL/);assert.equal(await next.isDisabled(),true);assert.equal(await col.getByLabel('Lower specification limit',{exact:true}).inputValue(),'100');
   await edit('Upper specification limit','2000');await edit('Target','1000');await apply.click();assert.equal(await next.isDisabled(),false);
   const orderSection=await open('Observation order and SPC metadata');await orderSection.getByLabel('Ordering column',{exact:true}).selectOption('column-2');await assertDirty();await orderSection.getByLabel('Sort direction',{exact:true}).selectOption('desc');await apply.click();
   const col3=await open('Column 3:');await col3.getByRole('checkbox',{name:'subgroup',exact:true}).check();const spc=await open('Observation order and SPC metadata');assert.equal(await spc.getByLabel('Sort direction',{exact:true}).inputValue(),'desc');await spc.getByLabel('Subgroup column',{exact:true}).selectOption('column-3');await assertDirty();await apply.click();
   const stage=await open('Observation order and SPC metadata');await stage.getByLabel('Process stage column',{exact:true}).selectOption('column-3');await assertDirty();await apply.click();assert.match(await feedback.textContent(),/Subgroup and stage/);await discard.click();
   const parser=await open('Text parsing options');await parser.getByLabel('Encoding',{exact:true}).selectOption('utf-8');await assertDirty();await apply.click();
   await open('Column 2:');await col.locator('summary',{hasText:'Temporal interpretation (optional)'}).click();await edit('Time zone (IANA)','UTC');await assertDirty();await apply.click();assert.match(await feedback.textContent(),/Temporal settings/);await discard.click();
   await panel.getByLabel('Dataset name').fill('Edited demo');await apply.click();await picker.selectOption('demo-production');await picker.selectOption('demo-sales');assert.equal(await panel.getByLabel('Dataset name').inputValue(),'Edited demo');
   await next.click();await panel.getByRole('button',{name:'Run demonstration check'}).click();assert.equal(await next.isDisabled(),true);
   await picker.selectOption('demo-production');await panel.getByRole('button',{name:'Run demonstration check'}).click();await next.click();assert.match(await panel.textContent(),/Edited demo/);
   assert.equal(await next.isDisabled(),true);assert.match(await panel.textContent(),/No dataset has been registered/);
   assert.equal((await page.evaluate(()=>window.wizardTest.binding.request('list'))).datasets.length,0);
   // Return to Configure, edit, then revoke: the old draft must never reappear.
   await back.click();await back.click();await panel.getByLabel('Dataset name').fill('Discard on revoke');assert.equal(await next.isDisabled(),true);
   await page.evaluate(()=>{window.staleWizardInput=document.querySelector('#pp-panel input[type=text]');});
   console.log(engine.name()+': B9.5 dirty navigation, restart, dataset switching, advanced settings, invalid apply, discard and retained configurations passed');
   await page.evaluate(()=>window.wizardTest.setRole('premium'));await page.waitForFunction(()=>window.wizardTest.session.state==='denied');assert.equal(await wiz.isVisible(),false);assert.equal(await panel.locator('*').count(),0);
   await page.evaluate(()=>{window.staleWizardInput.dispatchEvent(new Event('change',{bubbles:true}));window.staleWizardInput.dispatchEvent(new Event('input',{bubbles:true}));});
   await page.evaluate(()=>window.wizardTest.setRole('administrator'));await page.waitForFunction(()=>window.wizardTest.session.state==='ready');assert.equal(await panel.locator('h3').textContent(),'Source');assert.equal(await wiz.locator('input:checked').count(),0);
   await page.evaluate(()=>window.wizardTest.binding.dispose());
   console.log(engine.name()+': wizard responsive layout, contrast, keyboard, demo flow, disabled registration and role reset passed (simulated role provider)');
   const explore=await browser.newPage({viewport:{width:390,height:780}});
   explore.on('pageerror',e=>errors.push(e.message));
   await explore.goto('http://127.0.0.1:'+server.address().port);
   await explore.addStyleTag({url:'/style.css'});await explore.addStyleTag({url:'/pyplot/wizard.css'});
   await explore.evaluate(async()=>{
    const {createExplorerView}=await import('/pyplot/core/explorer-view.mjs');
    const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
    const user={id:'explorer-admin'};let role='administrator',rpc=0,binding;
    const api=createWorkspaceApi({request:(...args)=>binding.request(...args)}),view=createExplorerView({document,api});
    const session=new WorkspaceSession({verify:async()=>{rpc++;return {data:role};},onState:s=>{
     document.getElementById('pyplot-member').hidden=s!=='ready';view.show(s);
    }});
    binding=bindWorkspace({auth:{getUser:()=>user,onChange:f=>f(user)},session,document,window,intervalMs:600000});
    window.explorerTest={api,session,rpc:()=>rpc,revoke:()=>{role='premium';window.dispatchEvent(new Event('focus'));}};
   });
   const e=explore.locator('#pp-explorer');
   await e.waitFor();
   await e.getByRole('button',{name:'Open sample dataset'}).focus();
   await explore.keyboard.press('Enter');
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('of 4'));
   assert.match(await e.locator('#pe-body').textContent(),/10.06/);
   await e.getByLabel('Search all columns',{exact:true}).fill('night');
   await e.getByRole('button',{name:'Apply view'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-status').textContent.includes('of 2 matching'));
   assert.doesNotMatch(await e.locator('#pe-body').textContent(),/Day/);
   await e.getByRole('button',{name:'Select source row 2'}).click();
   await e.getByLabel('Cell value').fill('<b>Literal</b>');
   await e.getByRole('button',{name:'Save cell revision'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-dataset').selectedOptions[0]?.textContent.endsWith('v2')&&document.querySelector('#pe-caption').textContent.includes('of 4'));
   assert.match(await e.locator('#pe-body').textContent(),/<b>Literal<\/b>/);
   assert.equal(await e.locator('#pe-body b').count(),0);
   const validationTools=e.locator('#pp-worksheet-advanced');
   if(await validationTools.count()&&await validationTools.getAttribute('open')===null){
    await validationTools.locator(':scope > summary').click();
   }
   await e.getByLabel('Selected column’s declared type').selectOption('mixed');
   await e.getByRole('button',{name:'Infer types'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-summary').textContent.includes('Inference only'));
   await e.getByRole('button',{name:'Validate dataset'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-summary').textContent.includes('12 cells evaluated'));
   await e.getByRole('button',{name:'Check proposed declaration'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-preview').textContent.includes('Proposed mixed'));
   await e.getByRole('button',{name:'Save declaration and policy'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-dataset').selectedOptions[0]?.textContent.endsWith('v3')&&document.querySelector('#pe-caption').textContent.includes('of 4'));
   const wide=await explore.evaluate(async()=>{
    const api=window.explorerTest.api;
    return api.register({name:'Explorer scale fixture',source:{kind:'sample'},
     columns:Array.from({length:26},(_,i)=>({name:'Column '+(i+1),type:'number'})),
     rows:Array.from({length:1000},(_,i)=>Array.from({length:26},(_,j)=>i===75&&j===0?'≤0.01':i===89&&j===0?'review':i*100+j))
    },{registrationKey:'explorer_wide_scale_01'});
   });
   await e.getByRole('button',{name:'Refresh datasets'}).click();
   await e.locator('#pe-dataset').selectOption(wide.id);
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('of 1000'));
   assert.ok(await e.locator('#pe-body tr').count()<=82,'row DOM is bounded');
   assert.equal(await e.locator('#pe-head th').count(),13);
   await e.getByRole('button',{name:'Next rows'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('Rows 65'));
   const beforeBack=await explore.evaluate(()=>window.explorerTest.rpc());
   await e.getByRole('button',{name:'Previous rows'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('Rows 1–'));
   assert.equal(await explore.evaluate(()=>window.explorerTest.rpc()),beforeBack,'cached tile does not repeat authorization RPC');
   await e.getByRole('button',{name:'Next columns'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('columns 13'));
   assert.equal(await e.locator('#pe-head th').count(),13);
   const cancellationFocus=await explore.evaluate(()=>{
    const validate=document.getElementById('pv-validate'),cancel=document.getElementById('pe-cancel');
    validate.focus();validate.click();const whileWorking=document.activeElement.id;
    cancel.click();return whileWorking;
   });
   assert.equal(cancellationFocus,'pe-cancel');
   await explore.waitForFunction(()=>document.querySelector('#pe-status').textContent==='Operation cancelled.'&&
    document.activeElement.id==='pv-validate');
   await e.getByRole('button',{name:'Validate dataset'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-summary').textContent.includes('26000 cells evaluated'));
   assert.match(await e.locator('#pv-summary').textContent(),/1 invalid.*1 censored/);
   await e.getByRole('button',{name:'Next validation columns'}).focus();
   await explore.keyboard.press('Enter');
   assert.equal(await explore.evaluate(()=>document.activeElement.id),'pv-prev');
   await explore.keyboard.press('Enter');
   assert.equal(await explore.evaluate(()=>document.activeElement.id),'pv-next');
   await e.getByRole('button',{name:'Inspect selected column'}).click();
   await e.getByRole('button',{name:'Go to source row 76'}).waitFor();
   assert.match(await e.locator('#pv-detail-rows').textContent(),/≤0.01.*censored.*At or below 0.01/);
   await e.getByRole('button',{name:'Go to source row 76'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('Rows 65'));
   await explore.waitForFunction(()=>document.querySelector('#pe-value').value==='≤0.01');
   await e.getByText('Selected column policy',{exact:true}).click();
   await e.getByLabel('Missing indicators, one per line').fill('review');
   await e.getByLabel('Numeric locale').selectOption('eu');
   await e.getByRole('button',{name:'Check proposed declaration'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-preview').textContent.includes('1 missing'));
   await e.getByRole('button',{name:'Save declaration and policy'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pv-preview').textContent.includes('Saved v2')&&
    document.querySelector('#pe-caption').textContent.includes('of 1000'));
   const validationLifecycle=await explore.evaluate(async id=>{
    const api=window.explorerTest.api,version=2;
    const controller=new AbortController();
    const code=await api.validationSummary({datasetId:id,version},{signal:controller.signal,onProgress:()=>controller.abort()})
     .then(()=>null,error=>error.code);
    const recovered=await api.validationSummary({datasetId:id,version});
    const previous=await api.validationSummary({datasetId:id,version:1});
    return {code,missing:recovered.counts.missing,previousInvalid:previous.counts.invalid};
   },wide.id);
   assert.deepEqual(validationLifecycle,{code:'ABORTED',missing:1,previousInvalid:1});
   assert.ok(await explore.evaluate(()=>document.documentElement.scrollWidth===innerWidth),'mobile explorer must not overflow the page');
   await explore.evaluate(async id=>{
    await window.explorerTest.api.delete(id,2);
    if((await window.explorerTest.api.list()).datasets.some(dataset=>dataset.id===id))throw Error('Dataset was not deleted');
   },wide.id);
   await e.getByRole('button',{name:'Refresh datasets'}).click();
   await explore.waitForFunction(()=>document.querySelector('#pe-caption').textContent.includes('of 4'));
   assert.equal(await e.locator('#pv-detail-rows').textContent(),'');
   await explore.evaluate(()=>window.explorerTest.revoke());
   await explore.waitForFunction(()=>document.querySelector('#pp-explorer').hidden);
   assert.equal(await e.locator('tbody tr').count(),0);
   assert.equal(await e.getByLabel('Cell value').inputValue(),'');
   assert.equal(await e.locator('#pe-edit-label').textContent(),'');
   assert.equal(await e.locator('#pv-summary').textContent(),'');
   assert.equal(await e.locator('#pv-detail-rows').textContent(),'');
   await explore.close();
   console.log(engine.name()+': explorer registered sample, view filtering, literal text, versioned editing, type override, bounded grid, cached paging, and role revocation passed');
   await checkDatasetManager(browser,'http://127.0.0.1:'+server.address().port,errors);
   console.log(engine.name()+': dataset manager keyboard and mobile flows, rapid switching, validation, lineage, lifecycle and revocation passed');
   await checkStatisticalProfile(browser,'http://127.0.0.1:'+server.address().port,errors);
   await checkTransformations(browser,'http://127.0.0.1:'+server.address().port,errors);
   const selectorTiming=await checkVariableSelector(browser,'http://127.0.0.1:'+server.address().port,errors);
   console.log(engine.name()+': universal variable selector journey passed '+JSON.stringify(selectorTiming));
   await checkAnalysisDataProvider(browser,'http://127.0.0.1:'+server.address().port,errors);
   console.log(engine.name()+': exact analysis data preparation and browser lifecycle passed');
   await checkWorkspaceLocalStorage(browser,'http://127.0.0.1:'+server.address().port,errors);
   await checkWorkspaceWorkerRecovery(browser,'http://127.0.0.1:'+server.address().port);
   await checkWorkspacePersistence(browser,'http://127.0.0.1:'+server.address().port,errors);
   console.log(engine.name()+': exact local workspace storage and restore passed');
   console.log(engine.name()+': transformation preview, commit, replay, focus, cancellation and revocation passed');
   console.log(engine.name()+': statistical profile worker, scope, keyboard focus, charts, history, cancellation and revocation passed');
   assert.deepEqual(errors,[]);
   console.log(engine.name()+': browser Worker, retry, projection, role revocation, account isolation and logout passed (simulated role provider)');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}

await import('./pyplot-shell-browser.mjs');
