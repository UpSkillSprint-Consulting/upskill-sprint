const {test}=require('node:test');const assert=require('node:assert/strict');const {JSDOM}=require('jsdom');const fs=require('node:fs');const path=require('node:path');
const viewMod=import('../pyplot/core/import-wizard-view.mjs');const live=import('../pyplot/core/import-wizard-live.mjs');
const sha='a'.repeat(64);
function fakeApi({failValidate=false,invalid=0,hold=false}={}){const calls=[];let release;return {calls,release:()=>release?.(),
 discoverSource:async a=>{calls.push(['discover',a]);return {fingerprint:{size:a.blob.size,sha256:sha},discovery:{format:a.format,locations:[{id:'file',kind:'file',label:'data'}],previews:{file:{headers:['Strength','Lot'],rows:[[500,'A'],[510,{error:'#N/A'}]],rowCount:2,columnCount:2}}}};},
 validateSource:async a=>{calls.push(['validate',a]);if(failValidate)throw Object.assign(new Error('Row 2 broken'),{code:'INVALID_SOURCE_DATA'});return {rows:2,invalid,columns:[{index:0,name:'Strength',present:2,invalid,error:0,uncached:0,blank:0,convertedText:0},{index:1,name:'Lot',present:1,invalid:0,error:1,uncached:0,blank:0,convertedText:0}],examples:invalid?[{row:2,column:0,columnName:'Strength',reason:'not a number'}]:[]};},
 importSource:(a,{signal}={})=>{calls.push(['import',a]);return new Promise((resolve,reject)=>{const done=()=>resolve({dataset:{id:'ds-1',name:a.configuration.name,version:1,rowCount:2,columnCount:2}});if(hold){release=done;signal?.addEventListener('abort',()=>reject(Object.assign(new Error('cancelled'),{code:'ABORTED'})));}else done();});}};}
async function fixture(api,options){const {createImportWizardView}=await viewMod;const dom=new JSDOM(fs.readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8'));const document=dom.window.document;const view=createImportWizardView({document,live:{api,...options}});const root=document.querySelector('#pyplot-import-wizard'),panel=root.querySelector('#pp-panel');
 const btn=t=>[...panel.querySelectorAll('button')].find(b=>b.textContent===t),next=()=>root.querySelector('#pp-next').click(),settle=()=>new Promise(r=>setTimeout(r,5));return {dom,document,view,root,panel,btn,next,settle,feedback:()=>root.querySelector('#pp-feedback').textContent,nextDisabled:()=>root.querySelector('#pp-next').disabled};}
async function toValidate(x,api){x.view.show('ready');x.document.querySelector('[value=clipboard]').click();x.next();const area=x.panel.querySelector('textarea');area.value='Strength\tLot\n500\tA\n510\t#N/A';x.btn('Read pasted data').click();await x.settle();x.btn('Use this data').click();x.next();x.btn('Load preview').click();x.next();x.btn('Apply configuration').click();x.next();}
test('clipboard flow: discovery, preview, full validation, explicit import and summary',async()=>{const api=fakeApi(),x=await fixture(api);try{await toValidate(x,api);
 assert.equal(api.calls[0][1].format,'tsv');assert.equal(api.calls[0][1].source.kind,'clipboard');
 x.btn('Validate all rows').click();await x.settle();assert.match(x.panel.textContent,/Full check: 0 errors, 1 warnings/);assert.equal(x.nextDisabled(),true);x.btn('Acknowledge warnings').click();x.next();
 assert.equal(api.calls[1][1].configuration.columns.length,2);x.btn('Import dataset').click();await x.settle();assert.match(x.panel.textContent,/Imported/);
 const key=api.calls[2][1].registrationKey;assert.match(key,/^[A-Za-z0-9_-]{16,128}$/);x.next();assert.match(x.panel.textContent,/Registered "/);}finally{x.view.dispose();}});
test('invalid values block import; demonstration reports are not accepted in live mode',async()=>{const api=fakeApi({invalid:1}),x=await fixture(api);try{await toValidate(x,api);x.btn('Validate all rows').click();await x.settle();assert.match(x.panel.textContent,/1 errors/);assert.match(x.panel.textContent,/row 2/);assert.equal(x.nextDisabled(),true);assert.equal(api.calls.some(c=>c[0]==='import'),false);}finally{x.view.dispose();}});
test('validation failure and import cancellation leave the wizard usable and unregistered',async()=>{const api=fakeApi({failValidate:true,hold:true}),x=await fixture(api);try{await toValidate(x,api);x.btn('Validate all rows').click();await x.settle();assert.match(x.feedback(),/Row 2 broken/);assert.ok(x.btn('Validate all rows'));}finally{x.view.dispose();}
 const api2=fakeApi({hold:true}),y=await fixture(api2);try{await toValidate(y,api2);y.btn('Validate all rows').click();await y.settle();y.btn('Acknowledge warnings').click();y.next();y.btn('Import dataset').click();await y.settle();y.root.querySelector('#pp-cancel').click();await y.settle();assert.ok(y.btn('Import dataset'));assert.equal(y.nextDisabled(),true);api2.release();await y.settle();assert.doesNotMatch(y.panel.textContent,/Imported/);}finally{y.view.dispose();}});
test('revocation during discovery discards the result; manual entry builds a JSON array-of-arrays Blob',async()=>{const api=fakeApi(),x=await fixture(api);try{x.view.show('ready');x.document.querySelector('[value=manual]').click();x.next();const inputs=x.panel.querySelectorAll('.pp-manual-grid input');const type=(n,v)=>{n.value=v;n.dispatchEvent(new x.dom.window.Event('input'));};type(inputs[0],'A');type(inputs[3],'1');x.btn('Use entered data').click();x.view.show('suspended');await x.settle();x.view.show('ready');assert.equal(x.panel.querySelector('.pp-manual-grid')?null:true,true);
 const blob=api.calls[0][1].blob;assert.equal(api.calls[0][1].format,'json');assert.deepEqual(JSON.parse(await blob.text()),[['A',null,null],['1',null,null]]);}finally{x.view.dispose();}});
test('preview conversion displays raw cells without interpreting them and reports map to diagnostics',async()=>{const m=await live;assert.deepEqual(m.previewFromDiscovery({headers:[null,'B'],rows:[[{error:'#N/A'},{serial:45000,kind:'date'}]],columnCount:2,rowCount:9}),{preview:{rowCount:9,columnCount:2,headers:['Column 1','B'],rows:[['#N/A',45000]]},headerRow:true});
 assert.deepEqual(m.previewFromDiscovery({headers:null,rows:[['Region','Units'],['N',1]],columnCount:2,rowCount:5}),{preview:{rowCount:4,columnCount:2,headers:['Region','Units'],rows:[['N',1]]},headerRow:true});
 assert.deepEqual(m.previewFromDiscovery({headers:null,rows:[[1,2],[3,4]],columnCount:2,rowCount:2}).headerRow,false);
 const d=m.reportToDiagnostics({rows:3,invalid:2,columns:[{index:0,name:'X',invalid:2,error:0,uncached:1,blank:0,convertedText:0}],examples:[{row:3,column:0,reason:'not a number'}]},{locationId:'l',rowCount:3});assert.equal(d.scope,'full');assert.equal(d.entries[0].occurrences,2);assert.equal(d.entries[0].rowIndex,2);assert.equal(d.entries[1].severity,'warning');});
test('type suggestions come from preview rows and keep identifiers as text',async()=>{const m=await live;assert.deepEqual(m.suggestColumnTypes([['500','A','001',true,'2026-01-01',{serial:1,kind:'date'},1.5],['NA','B','002','false','',{serial:2,kind:'date'},2],['1.5',null,'3','x','2026-01-02',null,null]],7),['mixed','text','text','mixed','date','date','number']);assert.deepEqual(m.suggestColumnTypes([[1],[2]],1),['integer']);assert.deepEqual(m.suggestColumnTypes([[null]],1),['text']);});

test('UI remediation: reversed ranges normalise, discovery notes are explained, manual grid grows incrementally',async()=>{const m=await live;
 assert.deepEqual(m.parseA1Range('D20:B2'),{firstColumn:2,firstRow:2,lastColumn:4,lastRow:20});
 const notes=m.discoveryNotes({diagnostics:{blankLines:3,duplicateHeaderIndices:[0,2],raggedRows:{short:1,long:2},macroProject:true,uncachedFormulaCells:2,delimiterDetection:{ambiguous:true}}});
 assert.equal(notes.length,6);assert.match(notes.join(' '),/3 rows have a different number/);assert.match(notes.join(' '),/macros; they are ignored/);
 const api=fakeApi(),x=await fixture(api);try{x.view.show('ready');x.document.querySelector('[value=manual]').click();x.next();
  const before=x.panel.querySelector('.pp-manual-grid input');x.btn('Add row').click();x.btn('Add column').click();
  assert.equal(x.panel.querySelector('.pp-manual-grid input'),before,'existing inputs are kept, not rebuilt');assert.equal(x.panel.querySelectorAll('.pp-manual-grid tr').length,5);assert.equal(x.panel.querySelectorAll('.pp-manual-grid tr')[0].children.length,4);
  assert.ok(x.root.querySelector('.pp-status progress'));}finally{x.view.dispose();}});
test('CSV files offer encoding and separator before reading (DATA-01)',async()=>{const api=fakeApi(),x=await fixture(api);try{x.view.show('ready');x.document.querySelector('[value=csv]').click();x.next();
 const selects=[...x.panel.querySelectorAll('select')];assert.equal(selects.length,2);selects[0].value='windows-1252';selects[1].value=';';
 const input=x.panel.querySelector('input[type=file]');const file=new x.dom.window.File(['a;b\n1;2'],'data.csv');Object.defineProperty(input,'files',{value:[file]});input.dispatchEvent(new x.dom.window.Event('change'));await x.settle();
 assert.deepEqual(api.calls[0][1].options,{encoding:'windows-1252',delimiter:';'});}finally{x.view.dispose();}});
test('CSV pilot preflight applies the worker limit and requires confirmation of a replacement',async()=>{
 const {PREVIEW_IMPORT_SOURCE_POLICY}=await import('../pyplot/core/csv-preview-config.mjs');
 const limit=PREVIEW_IMPORT_SOURCE_POLICY.maxSourceBytes;
 const api=fakeApi(),x=await fixture(api,{sources:['csv'],maxSourceBytes:limit});
 const choose=(name,bytes)=>{
  const input=x.panel.querySelector('input[type=file]');
  const file=new x.dom.window.File([new Uint8Array(bytes)],name);
  Object.defineProperty(input,'files',{value:[file]});
  input.dispatchEvent(new x.dom.window.Event('change'));
 };
 try{
  x.view.show('ready');
  assert.match(x.root.querySelector('.pp-wizard-header + .pp-note').textContent,/CSV file up to 5 MiB/);
  assert.deepEqual([...x.panel.querySelectorAll('input[type=radio]')].map(input=>input.value),['csv']);
  x.document.querySelector('[value=csv]').click();x.next();
  assert.match(x.panel.textContent,/Choose a CSV file \(up to 5 MiB\)/);
  choose('empty.csv',0);
  assert.match(x.feedback(),/file is empty/);
  choose('data.xlsx',8);
  assert.match(x.feedback(),/Choose a csv file/);
  assert.equal(api.calls.length,0);
  choose('at-limit.CSV',limit);await x.settle();
  assert.equal(api.calls[0][1].blob.size,limit);
  assert.match(x.panel.textContent,/Selected file: at-limit.CSV/);
  x.btn('Use this data').click();
  assert.equal(x.nextDisabled(),false);
  choose('too-large.csv',limit+1);
  assert.match(x.feedback(),/exceeds 5 MiB/);
  assert.equal(api.calls.length,1);
  assert.equal(x.nextDisabled(),true);
  assert.equal(x.btn('Use this data'),undefined);
  assert.equal(x.document.activeElement,x.panel.querySelector('input[type=file]'));
  x.root.querySelector('#pp-back').click();
  assert.equal(x.panel.querySelector('input[value=csv]').checked,true);
  x.next();
  assert.equal(x.nextDisabled(),true);
  choose('replacement.csv',8);await x.settle();
  assert.equal(x.feedback(),'');
  assert.match(x.panel.textContent,/Selected file: replacement.csv/);
  assert.equal(x.nextDisabled(),true);
  x.btn('Use this data').click();
  assert.equal(x.nextDisabled(),false);
 }finally{x.view.dispose();}
});
test('DATA-03 date cells kept as serial numbers are reported to the user',async()=>{const m=await live;
 const d=m.reportToDiagnostics({rows:4,invalid:0,columns:[{index:0,name:'When',invalid:0,error:0,uncached:0,blank:0,convertedText:0,dateAsNumber:3}],examples:[]},{locationId:'l',rowCount:4});
 const e=d.entries.find(x=>x.code==='DATE_AS_NUMBER');assert.equal(e.occurrences,3);assert.equal(e.severity,'warning');assert.match(e.message,/serial numbers/);});
test('XS-06/XS-07 bidi controls are neutralised for display and ill-formed text is refused',async()=>{const m=await live;
 assert.equal(m.displayCell('a‮txt.exe'),'a�txt.exe');assert.equal(m.safeText('Sheet⁦x⁩'),'Sheet�x�');assert.equal(m.displayCell(5),5);
 for(const t of ['ok','emoji 😀'])assert.equal(m.isWellFormed(t),true,t);
 for(const t of ['\uD83D','x\uDE00y','\uDE00\uD83D'])assert.equal(m.isWellFormed(t),false,JSON.stringify(t));
 const api=fakeApi(),x=await fixture(api);try{x.view.show('ready');x.document.querySelector('[value=clipboard]').click();x.next();
  const area=x.panel.querySelector('textarea');area.value='a,b\n1,\uD83D\n';x.btn('Read pasted data').click();await x.settle();
  assert.equal(api.calls.length,0,'nothing is sent to the worker');assert.match(x.root.textContent,/unpaired/);}finally{x.view.dispose();}});

test('Excel wizard imports checked sheets together and retries only the pending sheet',async()=>{
 const calls=[];
 const locations=['Sales','Pressure','Archive'].map((name,index)=>({
  id:'sheet-'+(index+1),kind:'worksheet',label:name,sheet:{id:'sheet-'+(index+1),name}
 }));
 const preview={headers:['Value','Lot'],rows:[[1,'A'],[2,'B']],rowCount:2,columnCount:2};
 let fail=true;
 const api={
  discoverSource:async({blob})=>({fingerprint:{size:blob.size,sha256:sha},discovery:{
   locations,previews:Object.fromEntries(locations.map(l=>[l.id,preview]))
  }}),
  validateSource:async()=>({rows:2,invalid:0,columns:[]}),
  importSource:async({location,configuration,registrationKey})=>{
   calls.push({id:location.id,registrationKey});
   if(location.id==='sheet-2'&&fail){fail=false;throw new Error('Retry Pressure');}
   return {dataset:{id:location.id,name:configuration.name,version:1,rowCount:2,columnCount:2}};
  }
 };
 const x=await fixture(api);
 try{
  x.view.show('ready');x.document.querySelector('[value=excel]').click();x.next();
  const file=x.panel.querySelector('input[type=file]');
  Object.defineProperty(file,'files',{value:[new File(['test workbook'],'multiple.xlsx')]});
  file.dispatchEvent(new x.dom.window.Event('change'));await x.settle();
  x.panel.querySelector('[value=sheet-2]').click();
  x.btn('Apply selected locations').click();x.next();
  x.root.querySelector('#pp-back').click();
  assert.deepEqual([...x.panel.querySelectorAll('input[type=checkbox]:checked')].map(el=>el.value),['sheet-1','sheet-2']);
  x.next();x.btn('Load selected previews').click();x.next();
  const pick=id=>{
   const select=x.panel.querySelector('.pp-dataset-switcher select');
   select.value=id;select.dispatchEvent(new x.dom.window.Event('change'));
  };
  x.btn('Apply configuration').click();
  pick('sheet-1');x.btn('Apply configuration').click();x.next();
  x.btn('Validate selected datasets').click();await x.settle();x.next();
  x.btn('Import selected datasets').click();await x.settle();
  assert.match(x.feedback(),/Retry Pressure/);
  assert.equal(x.nextDisabled(),true);
  x.btn('Import selected datasets').click();await x.settle();x.next();
  assert.deepEqual(calls.map(call=>call.id),['sheet-1','sheet-2','sheet-2']);
  assert.equal(calls[1].registrationKey,calls[2].registrationKey);
  assert.notEqual(calls[0].registrationKey,calls[1].registrationKey);
  assert.equal(x.panel.querySelectorAll('li').length,2);
 }finally{x.view.dispose();x.dom.window.close();}
});

test('Quick Import adds three checked Excel sheets directly and lets users skip a sheet that needs review',async()=>{
 const {quickImportFile}=await import('../pyplot/core/quick-import.mjs');
 const file=new File(['test workbook'],'multiple.xlsx');
 const checked=['one','two','three'];
 const locations=[...checked,'ignored'].map(id=>({id,kind:'worksheet',label:id,sheet:{id,name:id}}));
 const preview={headers:null,rows:[['Value','Lot'],[5,'A'],[6,'B']],rowCount:3,columnCount:2};
 const result={fingerprint:{size:file.size,sha256:sha},discovery:{
  locations,diagnostics:{tableHeaderMismatches:1,uncachedFormulaCells:5},
  notes:['Table Ignored: header cells differ from table column names; table column names are used'],
  previews:Object.fromEntries(locations.map(l=>[l.id,preview])),
  details:Object.fromEntries(locations.map(l=>[l.id,{visibility:'visible'}]))
 }};
 const calls=[];
 let failValidation=true,failImport=false,warn=false;
 const api={discoverSource:async()=>result,
  async validateSource({location}){
   calls.push('validate '+location.id);
   const columns=warn&&location.id==='three'?[{index:0,uncached:1}]:[];
   return {rows:2,invalid:Number(failValidation&&location.id==='two'),columns,examples:[]};
  },
  async importSource({location,configuration}){
   calls.push('import '+location.id);
   if(failImport&&location.id==='two')throw new Error('No space for the second worksheet');
   return {dataset:{id:location.id,name:configuration.name}};
  }
 };
 const run=(proceed=false)=>quickImportFile(file,{kind:'excel',format:'xlsx'},api,{ask:question=>{
  if(question.kind==='sheet-review'){
   if(warn){
    assert.equal(question.ready,3);
    assert.equal(question.issues[0].label,'three');
    assert.equal(question.issues[0].canImport,true);
    assert.match(question.issues[0].message,/Formulas without saved results/);
    return proceed;
   }
   assert.equal(question.ready,2);
   assert.deepEqual(question.issues.map(({label,canImport})=>[label,canImport]),[['two',false]]);
   return proceed;
  }
  assert.equal(question.kind,'sheet');
  return {ids:checked};
 }});
 const review=await run();
 assert.deepEqual(review.loaded.selectedLocationIds,checked);
 assert.deepEqual(calls,['validate one','validate two','validate three']);
 calls.length=0;
 const skipped=await run(true);
 assert.equal(skipped.total,3);
 assert.deepEqual(skipped.datasets.map(({id})=>id),['one','three']);
 assert.deepEqual(calls,['validate one','validate two','validate three','import one','import three']);
 failValidation=false;calls.length=0;
 const imported=await run();
 assert.deepEqual(calls,['validate one','validate two','validate three','import one','import two','import three']);
 assert.deepEqual(imported.datasets.map(({name})=>name),checked.map(name=>'multiple.xlsx · '+name));
 warn=true;
 assert.equal((await run(true)).datasets.length,3);
 warn=false;
 failImport=true;calls.length=0;
 const partial=await run();
 assert.equal(partial.total,3);
 assert.deepEqual(partial.datasets.map(({id})=>id),['one']);
 assert.match(partial.error,/second worksheet/);
});
