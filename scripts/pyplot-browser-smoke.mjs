import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');const html=await readFile(resolve(root,'pyplot/index.html'),'utf8');res.end(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));return;}
 if(!/^\/pyplot\/core\/[a-z-]+(?:\.worker)?\.mjs$/.test(path)){console.error('Fixture rejected module path:',path);res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'.'+path)));}catch{console.error('Fixture module not found:',path);res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port);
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
   assert.deepEqual(errors,[]);
   console.log(engine.name()+': browser Worker, retry, projection, role revocation, account isolation and logout passed (simulated role provider)');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
