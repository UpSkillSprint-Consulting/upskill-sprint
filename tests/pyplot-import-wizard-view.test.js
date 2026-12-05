const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const fs=require('node:fs');
const path=require('node:path');
const modulePromise=import('../pyplot/core/import-wizard-view.mjs');
async function fixture(wizard){const {createImportWizardView}=await modulePromise;const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8'));const document=dom.window.document;const view=createImportWizardView({document,wizard});return {dom,document,view,root:document.querySelector('#pyplot-import-wizard'),click:s=>document.querySelector(s).click(),next:()=>document.querySelector('#pp-next').click(),panel:document.querySelector('#pp-panel')};}
test('wizard is hidden until administrator-ready and clears on suspension',async()=>{const x=await fixture();try{assert.equal(x.root.hidden,true);x.view.show('ready');assert.equal(x.root.hidden,false);assert.equal(x.panel.querySelectorAll('input[type=radio]').length,7);x.document.querySelector('[value=excel]').click();x.next();assert.match(x.panel.textContent,/demonstration location/);x.view.show('suspended');assert.equal(x.root.hidden,true);assert.equal(x.panel.childElementCount,0);x.view.show('ready');assert.equal(x.panel.querySelector('h3').textContent,'Source');assert.equal(x.panel.querySelector(':checked'),null);}finally{x.view.dispose();x.dom.window.close();}});
test('synthetic wizard flow ends at disabled import without any registration capability',async()=>{const x=await fixture();try{x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();x.panel.querySelector('button').click();x.next();x.panel.querySelector('button').click();assert.equal(x.panel.querySelectorAll('tbody tr').length,5);x.next();x.panel.querySelector('button').click();x.next();x.panel.querySelector('button').click();x.next();assert.equal(x.document.querySelector('#pp-next').disabled,true);assert.match(x.panel.textContent,/No dataset has been registered/);}finally{x.view.dispose();x.dom.window.close();}});

test('multi-location selection gates every stage and retains independent data and configuration',async()=>{const x=await fixture();try{const button=t=>[...x.panel.querySelectorAll('button')].find(b=>b.textContent===t);const pick=id=>{const n=x.panel.querySelector('.pp-dataset-switcher select');n.value=id;n.dispatchEvent(new x.dom.window.Event('change',{bubbles:true}));};const next=x.document.querySelector('#pp-next');x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();x.panel.querySelector('[value=demo-sales]').click();button('Apply selected locations').click();x.next();button('Generate synthetic preview').click();assert.equal(next.disabled,true);pick('demo-sales');button('Generate synthetic preview').click();assert.match(x.panel.textContent,/Revenue/);assert.equal(next.disabled,false);pick('demo-production');assert.match(x.panel.textContent,/Cycle time/);x.next();button('Apply configuration').click();assert.equal(next.disabled,true);pick('demo-sales');const name=x.panel.querySelector('input[type=text]');name.value='Sales analysis';name.dispatchEvent(new x.dom.window.Event('input',{bubbles:true}));pick('demo-production');assert.equal(x.panel.querySelector('.pp-dataset-switcher select').value,'demo-sales');assert.equal(x.panel.querySelector('input[type=text]').value,'Sales analysis');button('Apply configuration').click();assert.equal(next.disabled,false);x.next();button('Run demonstration check').click();assert.equal(next.disabled,true);pick('demo-production');button('Run demonstration check').click();x.next();assert.match(x.panel.textContent,/Sales analysis/);assert.match(x.panel.textContent,/No dataset has been registered/);assert.equal(next.disabled,true);}finally{x.view.dispose();x.dom.window.close();}});

test('advanced configuration persists and synthetic type mismatch blocks progression',async()=>{const x=await fixture();try{const button=t=>[...x.panel.querySelectorAll('button')].find(b=>b.textContent===t);const label=t=>[...x.panel.querySelectorAll('label.pp-field')].find(l=>l.firstChild.textContent===t).querySelector('input,select');x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();button('Apply selected locations').click();x.next();button('Generate synthetic preview').click();x.next();label('Measurement unit').value='count';label('Decimal places (display only)').value='2';button('Apply configuration').click();assert.equal(label('Measurement unit').value,'count');assert.equal(label('Decimal places (display only)').value,'2');label('Data type').value='text';label('Decimal places (display only)').value='';label('Data type').dispatchEvent(new x.dom.window.Event('change',{bubbles:true}));button('Apply configuration').click();assert.equal(x.document.querySelector('#pp-feedback').textContent,'');assert.equal(label('Data type').value,'text');x.next();button('Run demonstration check').click();assert.match(x.panel.textContent,/TYPE_MISMATCH/);assert.equal(x.document.querySelector('#pp-next').disabled,true);x.document.querySelector('#pp-back').click();label('Data type').value='integer';button('Apply configuration').click();x.next();button('Run demonstration check').click();assert.match(x.panel.textContent,/DEMO_ONLY/);assert.equal(x.document.querySelector('#pp-next').disabled,false);}finally{x.view.dispose();x.dom.window.close();}});

test('configuration field accessible names exclude select option text',async()=>{const x=await fixture();try{x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();x.panel.querySelector('button').click();x.next();x.panel.querySelector('button').click();x.next();for(const n of x.panel.querySelectorAll('select')){const id=n.getAttribute('aria-labelledby');assert.ok(id);assert.ok(x.document.getElementById(id));assert.equal(x.document.getElementById(id).tagName,'SPAN');}const column=x.panel.querySelector('[data-column-index="1"]');const type=column.querySelector('select');assert.equal(x.document.getElementById(type.getAttribute('aria-labelledby')).textContent,'Data type');}finally{x.view.dispose();x.dom.window.close();}});

test('late input and change events from removed controls cannot dirty a revoked or replacement draft',async()=>{const x=await fixture();try{const event=type=>new x.dom.window.Event(type,{bubbles:true});const errors=[];x.dom.window.addEventListener('error',e=>errors.push(e.message));x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();const oldCheck=x.panel.querySelector('[value=demo-sales]');x.panel.querySelector('button').click();x.next();x.panel.querySelector('button').click();x.next();const oldName=x.panel.querySelector('input[type=text]');oldName.value='Unapplied';oldName.dispatchEvent(event('input'));x.view.show('denied');oldName.dispatchEvent(event('change'));oldCheck.dispatchEvent(event('change'));assert.deepEqual(errors,[]);assert.equal(x.root.hidden,true);x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();x.panel.querySelector('button').click();oldName.dispatchEvent(event('input'));oldCheck.dispatchEvent(event('change'));assert.equal(x.document.querySelector('#pp-next').disabled,false);assert.deepEqual(errors,[]);}finally{x.view.dispose();x.dom.window.close();}});

test('initial authorization does not steal focus and obsolete source controls cannot mutate replacement state',async()=>{const x=await fixture();try{const outside=x.document.createElement('button');x.document.body.prepend(outside);outside.focus();x.view.show('ready');assert.equal(x.document.activeElement,outside);const old=x.panel.querySelector('[value=excel]');old.click();x.next();const oldApply=x.panel.querySelector('button');x.view.show('denied');x.view.show('ready');old.dispatchEvent(new x.dom.window.Event('change',{bubbles:true}));oldApply.click();assert.equal(x.panel.querySelector(':checked'),null);assert.equal(x.document.querySelector('#pp-next').disabled,true);}finally{x.view.dispose();x.dom.window.close();}});

// A10-03: use the real controller and real view, injecting invalid completion
// payloads rather than mocking cancellation or success. Preserve original tokens
// to prove that the failed task cannot subsequently publish stale results.
async function recoveryFixture({kind,revoke=false}={}){
 const {createImportWizard}=await import('../pyplot/core/import-wizard.mjs');
 const controller=createImportWizard();
 const captures=[];
 let armed=false,x;
 const method=kind==='preview'?'completePreview':'completeValidation';
 const wizard={...controller,[method](token,value){
  if(!armed)return controller[method](token,value);
  armed=false;captures.push({token,value});
  // Force genuine controller schema rejection while the task is pending.
  const invalid=kind==='preview'?{...value,columnCount:0}:{...value,locationId:'wrong-location'};
  try{return controller[method](token,invalid);}
  catch(error){if(revoke)x.view.show('denied');throw error;}
 }};
 x=await fixture(wizard);
 const button=label=>{const b=[...x.panel.querySelectorAll('button')].find(b=>b.textContent===label);assert.ok(b,'Missing button '+label);return b;};
 const pick=id=>{const n=x.panel.querySelector('.pp-dataset-switcher select');assert.ok(n);n.value=id;n.dispatchEvent(new x.dom.window.Event('change',{bubbles:true}));};
 const draft=id=>controller.getState().drafts.find(d=>d.location.id===id);
 const errors=[];x.dom.window.addEventListener('error',e=>errors.push(e.message));
 return {...x,controller,captures,button,pick,draft,errors,arm(){armed=true;},method};
}
function openRecoveryWorkbook(x){
 x.view.show('ready');x.click('[value=excel]');x.next();
 x.click('[value=demo-sales]');x.button('Apply selected locations').click();x.next();
}
function assertRecovered(x,step,message,retryLabel){
 const state=x.controller.getState();
 assert.equal(state.step,step);assert.equal(state.pending,null);
 assert.equal(x.captures.length,1);assert.equal(x.captures[0].token.signal.aborted,true);
 assert.match(x.document.querySelector('#pp-feedback').textContent,message);
 assert.equal(x.document.querySelector('#pp-next').disabled,true);
 assert.equal(x.document.querySelector('#pp-back').disabled,false);
 assert.equal(x.document.querySelector('#pp-restart').disabled,false);
 assert.equal(x.document.querySelector('#pp-cancel').hidden,true);
 assert.equal(x.button(retryLabel).disabled,false);
 assert.equal(x.panel.querySelector('.pp-dataset-switcher select').disabled,false);
 assert.equal(x.controller[x.method](x.captures[0].token,x.captures[0].value),false);
 assert.deepEqual(x.errors,[]);
}
test('A10-03 invalid preview completion aborts pending work, keeps other dataset, and allows retry',async()=>{
 const x=await recoveryFixture({kind:'preview'});
 try{
  openRecoveryWorkbook(x);x.button('Generate synthetic preview').click();
  const production=x.draft('demo-production').preview;assert.ok(production);
  x.pick('demo-sales');x.arm();x.button('Generate synthetic preview').click();
  assertRecovered(x,'preview',/Preview dimensions exceed supported bounds/,'Generate synthetic preview');
  assert.equal(x.draft('demo-sales').preview,null);assert.strictEqual(x.draft('demo-production').preview,production);
  x.button('Generate synthetic preview').click();
  assert.equal(x.document.querySelector('#pp-feedback').textContent,'');
  assert.match(x.panel.textContent,/Revenue/);assert.equal(x.controller.getState().pending,null);
  assert.equal(x.document.querySelector('#pp-next').disabled,false);
  x.next();assert.equal(x.controller.getState().step,'configure');assert.deepEqual(x.errors,[]);
 }finally{x.view.dispose();x.dom.window.close();}
});
test('A10-03 invalid validation completion preserves applied configurations and other validation, then retries',async()=>{
 const x=await recoveryFixture({kind:'validation'});
 try{
  openRecoveryWorkbook(x);x.button('Generate synthetic preview').click();x.pick('demo-sales');x.button('Generate synthetic preview').click();x.next();
  x.button('Apply configuration').click();x.pick('demo-production');x.button('Apply configuration').click();x.next();
  x.button('Run demonstration check').click();const production=x.draft('demo-production');assert.ok(production.validation);
  x.pick('demo-sales');const sales=x.draft('demo-sales');x.arm();x.button('Run demonstration check').click();
  assertRecovered(x,'validate',/Invalid diagnostic report/,'Run demonstration check');
  assert.equal(x.draft('demo-sales').validation,null);assert.strictEqual(x.draft('demo-sales').config,sales.config);
  assert.strictEqual(x.draft('demo-sales').preview,sales.preview);
  assert.strictEqual(x.draft('demo-production').config,production.config);
  assert.strictEqual(x.draft('demo-production').validation,production.validation);
  x.button('Run demonstration check').click();assert.equal(x.document.querySelector('#pp-feedback').textContent,'');
  assert.equal(x.controller.getState().pending,null);assert.equal(x.document.querySelector('#pp-next').disabled,false);
  x.next();assert.equal(x.controller.getState().step,'import');assert.equal(x.document.querySelector('#pp-next').disabled,true);
  assert.equal(x.controller.importsEnabled,false);assert.deepEqual(x.errors,[]);
 }finally{x.view.dispose();x.dom.window.close();}
});
for(const kind of ['preview','validation'])test('A10-03 authorization revocation during '+kind+' failure prevents recovery from restoring drafts',async()=>{
 const x=await recoveryFixture({kind,revoke:true});
 try{
  openRecoveryWorkbook(x);
  if(kind==='validation'){
   x.button('Generate synthetic preview').click();x.pick('demo-sales');x.button('Generate synthetic preview').click();x.next();
   x.button('Apply configuration').click();x.pick('demo-production');x.button('Apply configuration').click();x.next();
  }
  const label=kind==='preview'?'Generate synthetic preview':'Run demonstration check';
  const obsolete=x.button(label);x.arm();obsolete.click();
  assert.equal(x.root.hidden,true);assert.equal(x.panel.childElementCount,0);
  assert.equal(x.document.querySelector('#pp-feedback').textContent,'');
  assert.equal(x.controller.getState().locked,true);assert.equal(x.controller.getState().pending,null);
  assert.equal(x.controller.getState().drafts.length,0);assert.equal(x.captures.length,1);
  const {token,value}=x.captures[0];assert.equal(token.signal.aborted,true);
  assert.equal(x.controller[x.method](token,value),false);
  x.view.show('ready');assert.equal(x.controller.getState().step,'source');
  assert.equal(x.controller.getState().drafts.length,0);assert.equal(x.controller.getState().source,null);
  assert.equal(x.document.querySelector('#pp-feedback').textContent,'');
  obsolete.click();assert.equal(x.controller.getState().step,'source');
  assert.equal(x.controller[x.method](token,value),false);assert.deepEqual(x.errors,[]);
 }finally{x.view.dispose();x.dom.window.close();}
});
