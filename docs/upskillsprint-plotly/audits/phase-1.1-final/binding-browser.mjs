// Real Chrome: actual landing markup + access-view + bindWorkspace + session + module Worker.
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {resolve} from 'node:path';
const root=process.cwd();
const server=createServer(async(req,res)=>{const p=new URL(req.url,'http://x').pathname;
 if(p==='/'){res.setHeader('Content-Type','text/html');const h=await readFile(resolve(root,'pyplot/index.html'),'utf8');res.end(h.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));return;}
 if(!/^\/pyplot\/core\/[a-z-]+(\.worker)?\.mjs$/.test(p)){res.writeHead(404).end();return;}
 res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'.'+p)));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome'});
const out={};
try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{
  const {createAccessView}=await import('/pyplot/core/access-view.mjs');
  const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
  const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
  let binding;window.rpc=0;window.rpcDelay=250;window.rpcFail=false;
  const view=createAccessView({document,request:op=>binding.request(op),redirect:()=>{}});
  const session=new WorkspaceSession({onState:view.show,verify:async()=>{window.rpc++;await new Promise(r=>setTimeout(r,window.rpcDelay));if(window.rpcFail)throw new Error('net');return {data:'administrator'}}});
  const user={id:'admin-x'};
  binding=bindWorkspace({auth:{getUser:()=>user,onChange:f=>f(user)},session,document,window,intervalMs:600000});
  window.binding=binding;window.session=session;
 });
 await page.waitForFunction(()=>window.session.state==='ready');
 const btn=page.locator('#pyplot-test-workspace');const status=()=>page.locator('#pyplot-workspace-status').textContent();
 // 1. keyboard activation works
 await btn.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>/Workspace connected|failed/.test(document.getElementById('pyplot-workspace-status').textContent));
 out.keyboardActivation=await status();
 // 2. focus re-check while button focused: focus retained, result retained
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.waitForTimeout(400);
 out.focusRetainedAfterRecheck=await btn.evaluate(el=>document.activeElement===el);
 out.resultRetainedAfterRecheck=await status();
 out.memberVisible=await page.locator('#pyplot-member').isVisible();
 // 3. N-03: window focus immediately followed by Enter (user returns to tab and activates)
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await page.keyboard.press('Enter');
 await page.waitForTimeout(600);
 out.enterRightAfterFocus=await status();
 // 4. N-04: register data, then a transient RPC failure on routine re-check
 await page.evaluate(async()=>{await window.binding.request('register',{input:{name:'D',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[2]]}});});
 out.datasetsBefore=(await page.evaluate(()=>window.binding.request('list'))).datasets.length;
 await page.evaluate(()=>{window.rpcFail=true;window.dispatchEvent(new Event('focus'));});
 await page.waitForTimeout(500);
 out.stateAfterBlip=await page.evaluate(()=>window.session.state);
 out.statusAfterBlip=await page.locator('#pyplot-access-status').textContent();
 await page.evaluate(()=>{window.rpcFail=false;window.dispatchEvent(new Event('focus'));});
 await page.waitForFunction(()=>window.session.state==='ready');
 out.datasetsAfterRecovery=(await page.evaluate(()=>window.binding.request('list'))).datasets.length;
 out.pageErrors=errors;
}finally{await browser.close();server.close();}
console.log(JSON.stringify(out,null,1));
