const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const path=require('node:path');
test('same-user verification and connectivity operation preserve focus and result',async()=>{
 const [{createAccessView},{WorkspaceSession}]=await Promise.all([import('../pyplot/core/access-view.mjs'),import('../pyplot/core/session.mjs')]);
 const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8'),{pretendToBeVisual:true});
 const document=dom.window.document;let session,verify=async()=>({data:'administrator'}),reply;
 const view=createAccessView({document,request:op=>session.request(op)});
 session=new WorkspaceSession({verify:()=>verify(),onState:view.show,workerFactory:()=>({closed:false,close(){this.closed=true},request(){return new Promise(r=>reply=r)}})});
 try{
  const visitor=document.getElementById('pyplot-visitor');
  const status=document.getElementById('pyplot-access-status');
  await session.update(null);
  assert.equal(visitor.hidden,false);
  assert.equal(document.getElementById('pyplot-member').hidden,true);
  assert.equal(status.hidden,true);
  assert.equal(visitor.querySelector('a[href^="/sign-in.html"]').getAttribute('href'),'/sign-in.html?next=%2Fpyplot%2F');
  await session.update({id:'admin'});
  assert.equal(visitor.hidden,true);
  const button=document.getElementById('pyplot-test-workspace'),member=document.getElementById('pyplot-member'),output=document.getElementById('pyplot-workspace-status');
  button.focus();button.click();
  assert.equal(document.activeElement,button);assert.equal(button.disabled,false);assert.equal(button.getAttribute('aria-disabled'),'true');
  let allow;verify=()=>new Promise(r=>allow=r);const check=session.update({id:'admin'});await Promise.resolve();
  assert.equal(member.hidden,false);assert.equal(document.activeElement,button);
  reply({datasets:[]});allow({data:'administrator'});await check;await new Promise(r=>setImmediate(r));
  assert.equal(output.textContent,'Workspace connected. 0 datasets registered.');
  verify=async()=>({data:'administrator'});await session.update({id:'admin'});
  assert.equal(document.activeElement,button);assert.equal(output.textContent,'Workspace connected. 0 datasets registered.');
  verify=async()=>({data:'registered'});await session.update({id:'admin'});
  assert.equal(member.hidden,true);assert.equal(output.textContent,'');assert.equal(button.disabled,true);
  assert.equal(visitor.hidden,false);
  assert.equal(status.hidden,false);
  assert.match(status.textContent,/does not have PyPlot access/);
 }finally{session.dispose();dom.window.close();}
});

test('a signed-in account without access is offered Request Access instead of Sign in',async()=>{
 const {createAccessView}=await import('../pyplot/core/access-view.mjs'),flush=()=>new Promise(resolve=>setImmediate(resolve));
 const open=async(requests={load:async()=>null})=>{
  const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8')),el=id=>dom.window.document.getElementById('pyplot-'+id),view=createAccessView({document:dom.window.document,request(){},requests});
  return {view,signIn:el('sign-in'),ask:el('request-access'),text:()=>el('access-status').textContent};
 };
 let row=null,sent=0;
 const x=await open({load:async()=>row,send:async()=>{sent++;return row={status:'pending',revision:1};}});
 assert.deepEqual([x.signIn.hidden,x.ask.hidden],[true,true],'neither shows before the account is known');
 x.view.show('signed-out');assert.deepEqual([x.signIn.hidden,x.ask.hidden],[false,true]);
 x.view.show('checking');assert.equal(x.signIn.hidden,true);
 x.view.show('denied');await flush();assert.deepEqual([x.signIn.hidden,x.ask.hidden],[true,false]);
 assert.equal(x.text(),'This account does not have PyPlot access. Please Request Access.');
 x.ask.click();x.ask.click();await flush();assert.equal(sent,1);assert.equal(x.ask.hidden,true);assert.match(x.text(),/^Request sent\. .*waiting for an administrator/);
 x.view.show('checking');x.view.show('denied');await flush();assert.equal(x.ask.hidden,true,'it stays sent after a reload');assert.match(x.text(),/waiting/);
 const declined=await open({load:async()=>({status:'declined',revision:2,requested_at:new Date().toISOString()})});declined.view.show('denied');await flush();
 assert.equal(declined.ask.disabled,true);assert.match(declined.text(),/declined\. You can request access again after/);
 const failing=await open({load:async()=>{throw Error('offline');},send:async()=>{throw Error('offline');}});failing.view.show('denied');await flush();failing.ask.click();await flush();
 assert.equal(failing.ask.disabled,false);assert.match(failing.text(),/could not be confirmed/);
});
