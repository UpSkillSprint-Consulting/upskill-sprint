const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { JSDOM } = require('jsdom');
const root=join(__dirname,'..');
const read=name=>readFileSync(join(root,name),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve};};
function account(overrides={}) {
  return {found:true,user_id:'learner-id',email:'learner@example.invalid',can_receive_grants:true,is_administrator:false,
    exams:[{exam_key:'pmp',display_name:'Project Management Professional',badge:'PMP',publication_status:'published',access_status:'locked',grant_revision:0,request_revision:0,grant_status:null,request_status:null,expires_at:null},
      {exam_key:'cqa',display_name:'Certified Quality Auditor',badge:'CQA',publication_status:'coming_soon',access_status:'coming_soon',grant_revision:0,request_revision:0}],history:[],...overrides};
}
// Requests load by themselves when the page opens and after a decision. Those loads are kept apart in `auto`,
// answered as empty, so each test's `calls` holds only what the test did. `people` adds the people list.
function screen(handler=async()=>({data:account()}),scope='exam',people=null) {
  const dom=new JSDOM(read('admin-'+scope+'-access.html'),{runScripts:'outside-only',url:'https://example.invalid/admin-'+scope+'-access.html'});
  const {window}=dom; let change; const calls=[],auto=[],lists=[]; let expectQueue=false;
  window.confirm=()=>{throw new Error('Native browser confirmation must not be used');};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  // The shell is stubbed: these tests cover the page controller only (tests/admin-hub.test.js covers the shell).
  const shell={mounts:[],denied:[],toasts:[]};
  window.UpskillAdminShell={
    mount:options=>{shell.mounts.push(JSON.parse(JSON.stringify(options)));},
    unmount:()=>{window.document.getElementById('admin-shell-header').replaceChildren();},
    renderDenied:(container,options)=>{shell.denied.push(JSON.parse(JSON.stringify(options)));const box=window.document.createElement('section');box.className='adm-denied';box.textContent=options.signedOut?'Sign in to continue':'This area isn’t available';container.replaceChildren(box);},
    checkOwner:()=>Promise.resolve(false),
    toast:(message,options)=>{shell.toasts.push({message,tone:options.tone});}
  };
  window.UpskillAuth={isConfigured:()=>true,getUser:()=>({id:'admin'}),onChange:fn=>{change=fn;},getClient:()=>({rpc:(name,args)=>{
    const kind=scope==='pyplot'?'tool':scope,own=args.operation==='requests'&&expectQueue;
    if(name==='admin_list_'+kind+'_access')lists.push(args);
    else{assert.equal(name,'admin_manage_'+kind+'_access');(own?auto:calls).push(args);}
    if(own)expectQueue=false;else if(['status','grant','approve','revoke','decline'].includes(args.operation))expectQueue=true;
    const result=Promise.resolve(name.startsWith('admin_list_')?people(args):own?{data:{requests:[],next_cursor:null}}:args.operation==='status'?{data:{administrator:true}}:handler(args));
    result.abortSignal=signal=>{sSignals.push(signal);return result;};return result;
  }})};
  const sSignals=[];
  if(people)window.eval(read('admin-people.js'));
  window.eval(read('admin-exam-access.js'));
  const el=id=>window.document.getElementById(id);
  const submit=(id,button)=>el(id).dispatchEvent(new window.SubmitEvent('submit',{cancelable:true,submitter:button?el(button):null}));
  return {dom,window,el,submit,calls,auto,lists,shell,confirm:()=>el('exam-decision-confirm')?.click(),signals:sSignals,change:user=>change(user),async search(){el('exam-member-email').value='learner@example.invalid';submit('exam-member-search');await flush();},async start(){change({id:'admin'});await flush();await flush();}};
}
test('tool administration reuses review guards and sends only tool keys and revisions',async()=>{
  const data={...account(),tools:[{tool_key:'material_checker',display_name:'Material Specification Compliance Checker',badge:'Checker',publication_status:'published',access_status:'pending',grant_revision:0,request_revision:3,request_status:'pending'}]};delete data.exams;
  const s=screen(async()=>({data}),'tool');await s.start();await s.search();
  s.window.document.querySelector('[data-exam=material_checker]').click();
  s.el('exam-grant-expiry').value='2099-05-01T14:30';s.submit('exam-access-edit','exam-approve');
  assert.match(s.el('exam-decision-summary').textContent,/Tool: Material Specification Compliance Checker/);
  assert.equal(s.calls.length,2);s.confirm();await flush();
  assert.equal(s.calls.at(-1).requested_tool_key,'material_checker');
  assert.equal(s.calls.at(-1).requested_exam_key,undefined);
  assert.equal(s.calls.at(-1).expected_request_revision,3);
  assert.match(s.el('exam-member-note').textContent,/selected tool/);s.dom.window.close();
});
test('signed-out and missing admin services never reveal controls; requests load explicitly',async()=>{
  const s=screen(); await s.start();
  assert.equal(s.el('exam-admin-controls').hidden,false); assert.equal(s.calls.length,1);
  assert.deepEqual(s.shell.mounts,[{page:'exams',isOwner:false}]);
  s.change(null); assert.equal(s.el('exam-admin-controls'),null);
  assert.deepEqual(s.shell.denied.at(-1),{signedOut:true,next:'/admin-exam-access'});
  assert.match(s.window.document.querySelector('.adm-denied').textContent,/Sign in/); s.dom.window.close();
  const denied=screen(); denied.window.UpskillAuth.getClient=()=>({rpc:()=>({abortSignal:()=>Promise.resolve({error:{message:'denied',code:'42501'}})})});
  await denied.start(); assert.equal(denied.el('exam-admin-controls'),null); assert.deepEqual(denied.shell.mounts,[]);
  assert.deepEqual(denied.shell.denied.at(-1),{signedOut:false,next:'/admin-exam-access'}); denied.dom.window.close();
});
test('grant confirmation includes learner, exam and expiry and sends both revisions',async()=>{
  const s=screen(); await s.start(); await s.search();
  s.window.document.querySelector('[data-exam=pmp]').click();
  s.el('exam-grant-expiry').value='2099-05-01T14:30';s.submit('exam-access-edit','exam-grant');
  assert.equal(s.calls.length,2);assert.equal(s.el('exam-decision-dialog').open,true);
  assert.equal(s.window.document.activeElement,s.el('exam-decision-cancel'));
  assert.match(s.el('exam-decision-summary').textContent,/learner@example.invalid/);
  assert.match(s.el('exam-decision-summary').textContent,/Project Management Professional \(PMP\)/);
  assert.match(s.el('exam-decision-summary').textContent,/Expiry:/);
  s.confirm();await flush();
  assert.deepEqual(s.shell.toasts.at(-1),{message:'Decision saved. Access is checked on the next protected request.',tone:'success'});
  const call=s.calls.at(-1);assert.equal(call.operation,'grant');assert.equal(call.target_id,'learner-id');assert.equal(call.requested_exam_key,'pmp');
  assert.equal(call.expected_grant_revision,0);assert.equal(call.expected_request_revision,0);assert.ok(call.expiry.endsWith('Z'));
  assert.equal(s.el('exam-decision-dialog').open,false);s.dom.window.close();
});
test('cancelled confirmation and invalid expiry produce no writes',async()=>{
  const s=screen();await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  s.el('exam-grant-expiry').value='2000-01-01T00:00';s.submit('exam-access-edit','exam-grant');assert.equal(s.calls.length,2);
  s.el('exam-grant-expiry').value='';s.submit('exam-access-edit','exam-grant');
  s.el('exam-decision-cancel').click();s.confirm();assert.equal(s.calls.length,2);
  s.submit('exam-access-edit','exam-grant');s.el('exam-decision-dialog').dispatchEvent(new s.window.Event('cancel',{cancelable:true}));
  assert.equal(s.el('exam-decision-dialog').open,false);s.confirm();assert.equal(s.calls.length,2);s.dom.window.close();
});
test('approval and decline use fresh account details after opening a request',async()=>{
  const pending=account();pending.exams[0].request_status='pending';pending.exams[0].request_revision=7;
  const s=screen(async args=>({data:args.operation==='requests'?{requests:[{user_id:'learner-id',email:pending.email,badge:'PMP',exam_key:'pmp',requested_at:'2026-01-01'}],next_cursor:null}:pending}));
  await s.start();s.el('exam-requests-refresh').click();await flush();s.el('exam-request-list').querySelector('button').click();await flush();
  assert.equal(s.calls.at(-1).operation,'account');assert.equal(s.el('exam-grant').hidden,true);assert.equal(s.el('exam-approve').hidden,false);
  s.submit('exam-access-edit','exam-decline');assert.match(s.el('exam-decision-summary').textContent,/does not revoke/);
  s.confirm();await flush();assert.equal(s.calls.at(-1).expected_request_revision,7);assert.equal(s.calls.at(-1).operation,'decline');
  assert.equal(s.el('exam-request-list').children.length,0);s.dom.window.close();
});
test('next-page cursor is passed unchanged and only one page is retained',async()=>{
  const cursor={after_time:'2026-01-01T00:00:00Z',after_user:'user',after_exam:'pmp'};
  const s=screen(async args=>({data:{requests:[],next_cursor:args.after_time?null:cursor}}));await s.start();
  s.el('exam-requests-refresh').click();await flush();s.el('exam-requests-next').click();await flush();
  assert.deepEqual(JSON.parse(JSON.stringify(s.calls.at(-1))),{operation:'requests',...cursor});assert.equal(s.el('exam-requests-next').hidden,true);s.dom.window.close();
});
test('account switches discard late personal data and an old completion cannot unlock new work',async()=>{
  const pending=deferred(),current=deferred();let n=0;
  const s=screen(()=>++n===1?pending.promise:current.promise);await s.start();s.el('exam-member-email').value='old@example.invalid';s.submit('exam-member-search');
  s.change({id:'new-admin'});await flush();s.el('exam-member-email').value='new@example.invalid';s.submit('exam-member-search');
  pending.resolve({data:account()});await flush();assert.equal(s.el('exam-member').hidden,true);assert.equal(s.el('exam-admin-controls').inert,true);
  current.resolve({data:account({email:'new@example.invalid'})});await flush();assert.equal(s.el('exam-member-title').textContent,'new@example.invalid');
  s.change(null);assert.equal(s.el('exam-member-title'),null);assert.equal(s.el('exam-request-list'),null);
  assert.doesNotMatch(s.window.document.body.textContent,/example\.invalid/);s.dom.window.close();
});
test('double submits are coalesced and failure clears stale editing state',async()=>{
  const pending=deferred();const s=screen(args=>args.operation==='grant'?pending.promise:Promise.resolve({data:account()}));
  await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  s.submit('exam-access-edit','exam-grant');s.submit('exam-access-edit','exam-grant');assert.equal(s.calls.filter(c=>c.operation==='grant').length,0);
  s.confirm();s.confirm();s.submit('exam-access-edit','exam-grant');assert.equal(s.calls.filter(c=>c.operation==='grant').length,1);
  pending.resolve({error:{message:'This exam access changed.',code:'40001'}});await flush();
  assert.equal(s.el('exam-access-edit').hidden,true);assert.equal(s.el('exam-access-panel').hidden,true);assert.equal(s.el('exam-member').hidden,true);assert.match(s.el('exam-admin-status').textContent,/Reload/);
  assert.equal(s.shell.toasts.at(-1).tone,'error');assert.match(s.shell.toasts.at(-1).message,/Reload/);s.dom.window.close();
});
test('unpublished exams and administrator inheritance cannot be changed from the form',async()=>{
  const s=screen();await s.start();await s.search();s.window.document.querySelector('[data-exam=cqa]').click();
  assert.equal(s.el('exam-grant').disabled,true);assert.equal(s.el('exam-grant').hidden,true);assert.equal(s.el('exam-revoke').hidden,true);
  assert.match(s.el('exam-edit-reason').textContent,/isn’t published/);
  s.submit('exam-access-edit','exam-grant');assert.equal(s.calls.length,2);s.dom.window.close();
  const a=account({is_administrator:true,can_receive_grants:false});a.exams[0].access_status='administrator';a.exams[0].grant_status='active';
  const admin=screen(async()=>({data:a}));await admin.start();await admin.search();admin.window.document.querySelector('[data-exam=pmp]').click();
  assert.equal(admin.el('exam-revoke').disabled,true);assert.equal(admin.el('exam-grant').disabled,true);
  assert.equal(admin.el('exam-revoke').hidden,true);assert.equal(admin.el('exam-grant').hidden,true);
  assert.match(admin.el('exam-edit-reason').textContent,/Administrators inherit access to published certifications/);admin.dom.window.close();
});
test('untrusted email and history render as text; there is no polling or local account storage',async()=>{
  const payload='<img src=x onerror=alert(1)>';
  const s=screen(async()=>({data:account({email:payload})}));await s.start();await s.search();
  assert.equal(s.el('exam-member-title').textContent,payload);assert.equal(s.el('exam-member-title').children.length,0);
  assert.doesNotMatch(read('admin-exam-access.js'),/innerHTML|setInterval|localStorage|sessionStorage|\.channel\(/);s.dom.window.close();
});
test('an uncertain write times out, aborts, clears stale controls and permits a fresh lookup',async()=>{
  const pending=deferred();const s=screen(args=>args.operation==='grant'?pending.promise:{data:account()});
  await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  let expire;const setTimeout=s.window.setTimeout;
  s.window.setTimeout=fn=>{expire=fn;return 1;};
  s.submit('exam-access-edit','exam-grant');s.confirm();assert.equal(s.el('exam-admin-controls').inert,true);
  expire();await flush();s.window.setTimeout=setTimeout;
  assert.equal(s.signals.at(-1).aborted,true);assert.equal(s.el('exam-admin-controls').inert,false);
  assert.equal(s.el('exam-member').hidden,true);assert.match(s.el('exam-admin-status').textContent,/unconfirmed.*Reload/);
  await s.search();assert.equal(s.el('exam-member').hidden,false);
  pending.resolve({data:account({email:'late@example.invalid'})});await flush();
  assert.equal(s.el('exam-member-title').textContent,'learner@example.invalid');s.dom.window.close();
});
test('sign-out aborts an outstanding admin lookup and ignores its late response',async()=>{
  const pending=deferred(),s=screen(()=>pending.promise);await s.start();await s.search();
  const signal=s.signals.at(-1);s.change(null);assert.equal(signal.aborted,true);
  pending.resolve({data:account()});await flush();assert.equal(s.el('exam-member'),null);
  assert.equal(s.el('exam-admin-controls'),null);assert.doesNotMatch(s.window.document.body.textContent,/learner@example\.invalid/);s.dom.window.close();
});
test('an account switch invalidates an open decision and clears its personal data',async()=>{
  const s=screen();await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  s.submit('exam-access-edit','exam-grant');assert.equal(s.el('exam-decision-dialog').open,true);
  const dialog=s.el('exam-decision-dialog');
  s.change(null);assert.equal(dialog.open,false);assert.equal(dialog.isConnected,false);assert.equal(s.el('exam-decision-summary'),null);
  assert.doesNotMatch(s.window.document.body.textContent,/learner@example\.invalid/);
  s.confirm();assert.equal(s.calls.filter(c=>c.operation==='grant').length,0);s.dom.window.close();
});
test('confirmation uses the reviewed expiry and rejects expiry elapsed during review',async()=>{
  const s=screen();await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  s.el('exam-grant-expiry').value='2099-05-01T14:30';s.submit('exam-access-edit','exam-grant');
  s.el('exam-grant-expiry').value='';s.confirm();await flush();assert.ok(s.calls.at(-1).expiry.endsWith('Z'));
  s.window.document.querySelector('[data-exam=pmp]').click();s.el('exam-grant-expiry').value='2099-05-01T14:30';
  s.submit('exam-access-edit','exam-grant');
  const RealDate=s.window.Date;s.window.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2100-01-01T00:00:00Z']));}};
  s.confirm();assert.equal(s.calls.filter(c=>c.operation==='grant').length,1);assert.match(s.el('exam-admin-status').textContent,/future expiry/);s.dom.window.close();
});

test('PyPlot has its own page: a found account opens at Grant access, and the Tools page leaves PyPlot out',async()=>{
  const row=(tool_key,badge)=>({tool_key,display_name:badge,badge,publication_status:'published',access_status:'locked',grant_revision:0,request_revision:0,grant_status:null,request_status:null,expires_at:null});
  const data={...account(),tools:[row('material_checker','Checker'),row('pyplot','PyPlot')],
    history:['material_checker','pyplot'].map(tool_key=>({tool_key,event_kind:'grant',changed_at:'2026-12-01T00:00:00Z',next_status:'active'}))};
  const keys=s=>[...s.window.document.querySelectorAll('#exam-member-cards [data-exam]')].map(card=>card.dataset.exam);
  const s=screen(async()=>({data}),'pyplot');await s.start();
  assert.deepEqual(s.shell.mounts,[{page:'pyplot',isOwner:false}]);assert.equal(s.el('exam-admin-title').textContent,'PyPlot access');
  assert.equal(s.el('exam-requests-refresh').closest('section').hidden,false);
  await s.search();assert.deepEqual(keys(s),['pyplot']);assert.equal(s.el('exam-member-history').children.length,1);
  assert.equal(s.el('exam-access-panel').hidden,false);assert.equal(s.el('exam-grant').hidden,false);
  s.submit('exam-access-edit','exam-grant');assert.match(s.el('exam-decision-summary').textContent,/learner@example\.invalid[^]*PyPlot[^]*No expiry/);
  assert.equal(s.calls.length,2,'nothing is saved before confirming');s.confirm();await flush();
  assert.equal(s.calls.at(-1).operation,'grant');assert.equal(s.calls.at(-1).requested_tool_key,'pyplot');
  s.change(null);assert.deepEqual(s.shell.denied.at(-1),{signedOut:true,next:'/admin-pyplot-access'});s.dom.window.close();
  const tools=screen(async()=>({data}),'tool');await tools.start();await tools.search();
  assert.deepEqual(keys(tools),['material_checker']);assert.equal(tools.el('exam-member-history').children.length,1);assert.equal(tools.el('exam-access-panel').hidden,true);tools.dom.window.close();
});

test('PyPlot requests are answered on the PyPlot page, wherever they sit in the shared queue',async()=>{
  const ask=(tool_key,badge,n)=>({user_id:'u'+n,email:n+'@example.invalid',tool_key,badge,requested_at:'2026-12-0'+n+'T00:00:00Z',revision:1});
  const data={...account(),tools:[{tool_key:'pyplot',display_name:'PyPlot Workspace',badge:'PyPlot',publication_status:'published',access_status:'locked',grant_revision:0,request_revision:1,grant_status:null,request_status:'pending',requested_at:'2026-12-02T00:00:00Z',expires_at:null}]};
  const s=screen(async args=>args.operation!=='requests'?{data}:args.after_tool?{data:{requests:[ask('pyplot','PyPlot',2)],next_cursor:null}}:
    {data:{requests:[ask('material_checker','Checker',1)],next_cursor:{after_time:'2026-12-01T00:00:00Z',after_user:'u1',after_tool:'material_checker'}}},'pyplot');
  await s.start();s.el('exam-requests-refresh').click();for(let i=0;i<4;i++)await flush();
  const rows=[...s.el('exam-request-list').children];assert.equal(rows.length,1);assert.match(rows[0].textContent,/2@example\.invalid[^]*Requested/);
  rows[0].querySelector('button').click();await flush();assert.equal(s.el('exam-approve').hidden,false);
  s.submit('exam-access-edit','exam-approve');s.confirm();await flush();
  assert.equal(s.calls.at(-1).operation,'approve');assert.equal(s.calls.at(-1).requested_tool_key,'pyplot');assert.equal(s.calls.at(-1).expected_request_revision,1);s.dom.window.close();
});

test('requests and people load on opening and again after a decision, without locking the page',async()=>{
  const row=(n,extra)=>({user_id:'p'+n,email:n+'@example.invalid',exam_key:'pmp',badge:'PMP',access_status:'granted',expires_at:null,...extra});
  const s=screen(undefined,'exam',async()=>({data:{total:3,items:[{key:'pmp',badge:'PMP'}],people:[row(1),row(2,{expires_at:new Date(Date.now()+3*864e5).toISOString()}),row(3,{access_status:'revoked'})]}}));
  await s.start();assert.equal(s.auto.length,1);assert.deepEqual(JSON.parse(JSON.stringify(s.lists)),[{find_email:null,page_offset:0,requested_exam_key:null}]);
  assert.equal(s.el('exam-admin-controls').hasAttribute('aria-busy'),false);
  const rows=[...s.window.document.querySelectorAll('.adm-people tbody tr')];
  assert.deepEqual(rows.map(r=>r.querySelector('.adm-chip').textContent),['Active','Ends soon','Ended']);
  rows[0].querySelector('button').click();await flush();
  assert.equal(s.calls.at(-1).target_id,'p1','Manage opens that account');assert.match(s.el('exam-edit-title').textContent,/^PMP/);
  s.submit('exam-access-edit','exam-grant');s.confirm();await flush();await flush();
  assert.equal(s.auto.length,2);assert.equal(s.lists.length,2);assert.equal(s.el('exam-member').hidden,false,'the account stays open');
  s.change(null);assert.doesNotMatch(s.window.document.body.textContent,/example\.invalid/);s.dom.window.close();
});
test('a people list that is unavailable says so and leaves everything else working; a lost permission closes the page',async()=>{
  let code='PGRST202';const s=screen(undefined,'pyplot',async()=>({error:{message:'no function',code}}));await s.start();
  const box=s.window.document.querySelector('.adm-people');assert.match(box.textContent,/isn’t available right now/);
  assert.equal(s.lists[0].requested_tool_key,'pyplot');assert.equal(s.shell.toasts.length,0);
  code='42501';[...box.querySelectorAll('button')].find(b=>b.textContent==='Try again').click();await flush();await flush();
  assert.equal(s.el('exam-admin-controls'),null);assert.deepEqual(s.shell.denied.at(-1),{signedOut:false,next:'/admin-pyplot-access'});s.dom.window.close();
});
test('quick choices fill in the end date, and Choose a date needs a date',async()=>{
  const s=screen();await s.start();await s.search();s.window.document.querySelector('[data-exam=pmp]').click();
  const pick=value=>{const radio=s.window.document.querySelector('input[name=exam-expiry-choice][value="'+value+'"]');radio.checked=true;radio.dispatchEvent(new s.window.Event('change'));};
  const value=()=>s.el('exam-grant-expiry').value;
  assert.equal(value(),'');assert.equal(s.el('exam-expiry-date').hidden,true);
  pick('30');const days=(new Date(value())-Date.now())/864e5;assert.ok(days>29.9&&days<30.1);assert.equal(s.el('exam-expiry-date').hidden,true);
  pick('none');assert.equal(value(),'');
  pick('date');assert.equal(s.el('exam-expiry-date').hidden,false);s.submit('exam-access-edit','exam-grant');
  assert.ok(!s.el('exam-decision-dialog').open);assert.match(s.el('exam-admin-status').textContent,/Choose a date/);
  pick('90');s.submit('exam-access-edit','exam-grant');assert.equal(s.el('exam-decision-dialog').open,true);s.confirm();await flush();
  assert.ok(new Date(s.calls.at(-1).expiry)-Date.now()>89*864e5);s.dom.window.close();
});
