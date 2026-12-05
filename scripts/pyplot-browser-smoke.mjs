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
   assert.deepEqual(errors,[]);
   console.log(engine.name()+': browser Worker, retry, projection, role revocation, account isolation and logout passed (simulated role provider)');
  }finally{await browser.close();}
 }
}finally{await new Promise(r=>server.close(r));}
