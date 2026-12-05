const {test}=require('node:test');
const assert=require('node:assert/strict');
const mod=import('../pyplot/core/import-wizard.mjs');
const preview={rowCount:2,columnCount:1,headers:['X'],rows:[[1],[2]]};
async function setup(){const {createImportWizard}=await mod;return createImportWizard();}
function toPreview(w,source='excel',kind='worksheet'){w.source(source);w.next();w.location({kind,label:'Sheet1',sourceId:'local-1'});w.next();}
function toValidate(w){toPreview(w);w.completePreview(w.beginPreview(),preview);w.next();w.configure({name:'Example',hasHeaders:true,columnTypes:['number']});w.next();}
test('wizard supports all source kinds and rejects cross-source locations',async()=>{
 const {IMPORT_SOURCES}=await mod;assert.equal(IMPORT_SOURCES.length,7);const w=await setup();
 assert.throws(()=>w.next(),e=>e.code==='WIZARD_STEP');w.source('excel');w.next();
 assert.throws(()=>w.location({kind:'file',label:'x',sourceId:'x'}),e=>e.code==='INVALID_WIZARD_INPUT');
 w.location({kind:'named-range',label:'Data',sourceId:'local'});w.next();assert.equal(w.getState().step,'preview');
});
test('back navigation retains valid state and changed source clears downstream state',async()=>{
 const w=await setup();toValidate(w);w.completeValidation(w.beginValidation(),{errors:0,warnings:1});w.back();w.back();assert.equal(w.getState().preview.rowCount,2);w.back();w.back();w.source('csv');assert.equal(w.getState().location,null);assert.equal(w.getState().preview,null);assert.equal(w.getState().config,null);assert.equal(w.getState().validation,null);
});
test('cancelled and superseded preview completions cannot modify state',async()=>{
 const w=await setup();toPreview(w);const a=w.beginPreview();assert.throws(()=>w.back(),e=>e.code==='WIZARD_BUSY');w.cancelTask();assert.equal(a.signal.aborted,true);const b=w.beginPreview();assert.equal(w.completePreview(a,preview),false);assert.equal(w.completePreview(b,preview),true);
});
test('validation errors block progression and successful validation never enables imports',async()=>{
 const w=await setup();toValidate(w);w.completeValidation(w.beginValidation(),{errors:1,warnings:0});assert.throws(()=>w.next(),e=>e.code==='WIZARD_STEP');w.completeValidation(w.beginValidation(),{errors:0,warnings:1});assert.throws(()=>w.next(),e=>e.code==='WIZARD_STEP');w.acknowledgeWarnings();w.next();assert.equal(w.getState().step,'import');assert.equal(w.importsEnabled,false);assert.throws(()=>w.next(),e=>e.code==='WIZARD_STEP');
});
test('authorization lock discards staged preview and prevents late completion',async()=>{
 const w=await setup();toPreview(w);const token=w.beginPreview();w.lock();assert.equal(token.signal.aborted,true);assert.equal(w.completePreview(token,preview),false);assert.equal(w.getState().source,null);assert.throws(()=>w.source('csv'),e=>e.code==='WIZARD_UNAVAILABLE');w.unlock();w.source('csv');assert.equal(w.getState().source,'csv');w.dispose();assert.throws(()=>w.unlock(),e=>e.code==='WIZARD_UNAVAILABLE');
});
test('preview is bounded and immutable, invalid input cannot replace valid state',async()=>{
 const w=await setup();toPreview(w);const t=w.beginPreview();assert.throws(()=>w.completePreview(t,{...preview,rows:[[{}]]}),e=>e.code==='INVALID_WIZARD_INPUT');assert.equal(w.completePreview(t,preview),true);assert.equal(Object.isFrozen(w.getState().preview.rows[0]),true);assert.equal(w.getState().preview.rows[0][0],1);
});

test('sparse arrays cannot bypass preview and type validation',async()=>{const w=await setup();toPreview(w);const t=w.beginPreview();assert.throws(()=>w.completePreview(t,{...preview,headers:Array(1)}),e=>e.code==='INVALID_WIZARD_INPUT');assert.throws(()=>w.completePreview(t,{...preview,rows:[Array(1)]}),e=>e.code==='INVALID_WIZARD_INPUT');assert.equal(w.completePreview(t,preview),true);w.next();assert.throws(()=>w.configure({name:'D',hasHeaders:true,columnTypes:Array(1)}),e=>e.code==='INVALID_WIZARD_INPUT');});

test('disposed wizard rejects new subscriptions',async()=>{const {createImportWizard}=await import('../pyplot/core/import-wizard.mjs');const w=createImportWizard();w.dispose();assert.throws(()=>w.subscribe(()=>{}),e=>e.code==='WIZARD_UNAVAILABLE');});
