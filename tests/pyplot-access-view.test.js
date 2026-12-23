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
  assert.match(status.textContent,/does not have administrator access/);
 }finally{session.dispose();dom.window.close();}
});
