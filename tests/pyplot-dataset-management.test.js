const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([import('../pyplot/core/dataset.mjs'),import('../pyplot/core/dataset-management.mjs'),
 import('../pyplot/core/worker-service.mjs'),import('../pyplot/core/worker-client.mjs'),import('../pyplot/core/workspace-navigation.mjs')]);
const pin=d=>({id:d.id,version:d.version});
const fixture=(name,rows,type='number')=>({name,source:{kind:'sample'},columns:[{name:'Reading',type}],rows});
const key=n=>'manager_test_fixture_'+n;

test('bounded manager listing distinguishes duplicate names and preserves exact active pins',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService();
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const a=dispatch('register',{input:fixture('Assay',[[1],['<0.1'],[null]])});
 const b=dispatch('register',{input:fixture('Assay',[['USD 1,234']], 'text')});
 assert.deepEqual(manage('list').active,pin(b));
 manage('select',{pin:pin(a)});
 const renamed=manage('rename',{pin:pin(a),name:'Assay archive'}).dataset;
 assert.deepEqual(manage('list').active,pin(renamed));
 manage('select',{pin:pin(a)});
 assert.deepEqual(manage('list').active,pin(a));
 assert.equal(manage('details',{pin:pin(a)}).dataset.latestVersion,2);
 assert.equal(manage('details',{pin:pin(a)}).dataset.name,'Assay');
 const details=manage('details',{pin:pin(renamed)});
 assert.deepEqual(details.history.items.map(x=>[x.version,x.nameChanged]),[[2,true],[1,false]]);
 assert.ok(!Object.hasOwn(details,'rows'));
 assert.equal(dispatch('range',{datasetId:a.id,version:2,limit:3}).columns[0].values[1],'<0.1');
 assert.throws(()=>manage('rename',{pin:pin(a),name:'Stale'}),{code:'VERSION_CONFLICT'});
 manage('delete',{pin:pin(renamed),confirmed:true});
 assert.deepEqual(manage('list').active,pin(b));
});

test('duplication from historical pins shares storage and remains independently editable',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService();
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const a=dispatch('register',{input:fixture('Lab',[[1],[2]])});
 const col=a.columns[0].id;
 const source=dispatch('range',{datasetId:a.id,version:1,limit:2});
 const edited=await dispatch('explorerEdit',{datasetId:a.id,version:1,columnId:col,rowIndex:0,rowId:source.rowIds[0],value:12});
 const before=manage('list').resources;
 const copy=manage('duplicate',{pin:pin(a),expectedVersion:edited.version,name:'Lab copy',requestKey:key(1)}).dataset;
 assert.equal(manage('duplicate',{pin:pin(a),expectedVersion:edited.version,name:'Lab copy',requestKey:key(1)}).dataset.id,copy.id);
 assert.throws(()=>manage('duplicate',{pin:pin(a),expectedVersion:edited.version,name:'Changed',requestKey:key(1)}),{code:'REGISTRATION_CONFLICT'});
 assert.equal(manage('list').resources.trackedBytes,before.trackedBytes);
 assert.equal(manage('list').resources.logicalCells,4);
 const relation=dispatch('provenance',{datasetId:copy.id,version:1});
 assert.equal(relation.parentVersion,1);
 assert.equal(relation.rows[0].parentRowId,source.rowIds[0]);
 assert.notEqual(relation.columns[0].columnId,col);
 const clone=dispatch('range',{datasetId:copy.id,version:1,limit:1});
 assert.equal(clone.columns[0].values[0],1);
 assert.notEqual(clone.rowIds[0],source.rowIds[0]);
 const duplicateEdit=await dispatch('explorerEdit',{datasetId:copy.id,version:1,
  columnId:clone.columns[0].column.id,rowIndex:0,rowId:clone.rowIds[0],value:99});
 assert.equal(dispatch('range',{datasetId:a.id,version:2,limit:1}).columns[0].values[0],12);
 assert.ok(manage('list').resources.trackedBytes>before.trackedBytes);
 assert.throws(()=>manage('delete',{pin:pin(edited),confirmed:true}),{code:'DEPENDENT_DATASETS'});
 manage('delete',{pin:pin(duplicateEdit),confirmed:true});
 assert.equal(manage('list').resources.trackedBytes,before.trackedBytes);
 manage('delete',{pin:pin(edited),confirmed:true});
 assert.deepEqual(manage('list').resources,{datasets:0,logicalCells:0,chargedStringUnits:0,metadataUnits:0,trackedBytes:0});
});

test('replacement safeguards both pinned relationships and reports meaningful compatibility',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService();
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const recipe=fixture('Process baseline',[[1],[2]]);
 const a=dispatch('register',{input:recipe});
 const b=dispatch('register',{input:{...fixture('Process revision',[[11],[12],[13]]),columns:[{...recipe.columns[0],unit:'m'}]}});
 const args={pin:pin(a),source:pin(b)};
 assert.equal(manage('replacementPreview',args).schemaDifferences,1);
 assert.throws(()=>manage('replace',{...args,name:'Successor',requestKey:key(2)}),{code:'CONFIRMATION_REQUIRED'});
 const before=manage('list').resources.trackedBytes;
 const c=manage('replace',{...args,name:'Successor',requestKey:key(2),confirmed:true}).dataset;
 assert.equal(manage('list').resources.trackedBytes,before);
 assert.equal(manage('details',{pin:pin(c)}).lineage.replaces.id,a.id);
 assert.equal(manage('details',{pin:pin(c)}).lineage.source.id,b.id);
 assert.deepEqual(dispatch('range',{datasetId:c.id,version:1,limit:3}).columns[0].values,[11,12,13]);
 assert.equal(manage('deletePreview',{pin:pin(a)}).canDelete,false);
 assert.equal(manage('deletePreview',{pin:pin(b)}).canDelete,false);
 const d=manage('duplicate',{pin:pin(c),expectedVersion:1,name:'Successor QA',requestKey:key(3)}).dataset;
 assert.equal(manage('deletePreview',{pin:pin(a)}).transitiveCount,2);
 assert.equal(manage('details',{pin:pin(a)}).lineage.dependents[1].id,d.id);
 manage('rename',{pin:pin(b),name:'Renamed input'});
 assert.throws(()=>manage('replacementPreview',args),{code:'VERSION_CONFLICT'});
});

test('workspace ceilings and malformed request validation preserve snapshot and resource consistency',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService({workspaceLimits:{datasets:2,versions:2,cells:5}});
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const a=dispatch('register',{input:fixture('Baseline',[[1],[2],[3]])});
 const b=dispatch('register',{input:fixture('Other',[[3],[4]])});
 const before=manage('list');
 assert.throws(()=>manage('replace',{pin:pin(a),source:pin(b),name:'Too large',requestKey:key(4),confirmed:true}),{code:'WORKSPACE_LIMIT'});
 assert.throws(()=>manage('duplicate',{pin:pin(a),expectedVersion:1,name:'Too large',requestKey:key(5)}),{code:'WORKSPACE_LIMIT'});
 assert.throws(()=>manage('details',{pin:{id:a.id,version:1},columns:{offset:0,limit:25}}),{code:'INVALID_MANAGEMENT_REQUEST'});
 assert.throws(()=>manage('details',{pin:{id:a.id,version:1,workspaceId:'elsewhere'}}),{code:'INVALID_MANAGEMENT_REQUEST'});
 assert.throws(()=>manage('list',JSON.parse('{"__proto__":{}}')),{code:'INVALID_MANAGEMENT_REQUEST'});
 assert.throws(()=>manage('rename',{pin:pin(a),name:'   '}),{code:'INVALID_TEXT'});
 assert.throws(()=>manage('delete',{pin:pin(a)}),{code:'CONFIRMATION_REQUIRED'});
 assert.deepEqual(manage('list'),before);
 const v2=manage('rename',{pin:pin(a),name:'New name'}).dataset;
 assert.throws(()=>manage('rename',{pin:pin(v2),name:'Too many versions'}),{code:'WORKSPACE_LIMIT'});
 assert.equal(manage('details',{pin:pin(v2)}).history.total,2);
});

test('historical inference and policy overrides keep independently pinned exact badges',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService();
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const a=dispatch('register',{input:fixture('Calibration',[[1],['<0.001'],['NA']])});
 const v2=(await dispatch('validationRevision',{datasetId:a.id,version:1,columnId:a.columns[0].id,
  change:{validationPolicy:{missingTokens:['NA']}},apply:true})).version;
 const v2Pin={id:a.id,version:v2};
 const req={datasetId:a.id,version:v2};
 await dispatch('validationSummary',req);
 await dispatch('validationSummary',{datasetId:a.id,version:1,inferenceOnly:true});
 await dispatch('validationSummary',{...req,policy:{recognizeCensoring:false}});
 assert.equal(manage('list').datasets[0].validation,'exact');
 assert.equal(manage('details',{pin:pin(a)}).validation.mode,'inferred');
 assert.deepEqual(manage('details',{pin:v2Pin}).validation.counts,{valid:1,missing:1,invalid:0,censored:1,unresolved:0});
});

test('manager pages bound wide schemas and distinguish revision kinds',async()=>{
 const [,,{createWorkerService}]=await modules;
 const dispatch=createWorkerService();
 const manage=(action,args={})=>dispatch('manageDatasets',{action,...args});
 const columns=Array.from({length:72},(_,i)=>({name:'Column '+(i+1),type:'number'}));
 const d=dispatch('register',{input:{...fixture('Wide',[]),columns}});
 for(let version=1;version<=23;version++)manage('rename',{pin:{id:d.id,version},name:'Wide '+version});
 const report=manage('details',{pin:{id:d.id,version:2},columns:{offset:24},history:{offset:20}});
 assert.equal(report.columns.items.length,24);
 assert.equal(report.columns.items[0].name,'Column 25');
 assert.deepEqual(report.history.items.map(x=>x.version),[4,3,2,1]);
 assert.equal(report.dataset.latestVersion,24);
});

test('navigation waits for prior flight on access reset and rejects abandoned replies',async()=>{
 const [,,,,{createWorkspaceNavigation}]=await modules;
 let finish,started=0;
 const navigation=createWorkspaceNavigation(()=>new Promise(resolve=>{started++;finish=resolve;}));
 const old=navigation.request('list');
 await new Promise(resolve=>setImmediate(resolve));
 navigation.invalidate();
 const fresh=navigation.request('list');
 assert.equal(started,1);
 finish('old');
 await assert.rejects(old,{code:'ABORTED'});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(started,2);
 finish('new');
 assert.equal(await fresh,'new');
});

test('late manager reads are discarded while successful committed writes remain acknowledged',async()=>{
 const [,,,{DatasetWorkerClient}]=await modules;
 let receive,sent;
 const worker={addEventListener(kind,handler){if(kind==='message')receive=handler;},
  postMessage(message){if(!message.kind)sent=message;},terminate(){}};
 const client=new DatasetWorkerClient({workerFactory:()=>worker});
 for(const action of ['details','replace']){
  const abort=new AbortController();
  const result=client.request('manageDatasets',{action},{signal:abort.signal});
  abort.abort();
  receive({data:{id:sent.id,protocol:1,ok:true,value:'complete'}});
  if(action==='details')await assert.rejects(result,{code:'ABORTED'});
  else assert.equal(await result,'complete');
 }
 client.close();
});

test('a draft entered while the next dataset metadata loads survives the pending selection',async()=>{
 const [,,{createWorkerService}]=await modules;
 const {createManagedDatasetViews}=await import('../pyplot/core/managed-dataset-views.mjs');
 const {JSDOM}=require('jsdom');
 const {readFileSync}=require('node:fs');
 const {resolve}=require('node:path');
 const dom=new JSDOM(readFileSync(resolve(__dirname,'../pyplot/index.html'),'utf8'));
 const {document}=dom.window;
 const dispatch=createWorkerService();
 const b=dispatch('register',{input:fixture('B',[['old B']],'text')});
 const a=dispatch('register',{input:fixture('A',[['old\nA']],'text')});
 let complete;
 let hold=true;
 const views=createManagedDatasetViews({document,request:async(operation,args,options)=>{
  if(operation==='metadata'&&args.datasetId===b.id&&hold){
   await new Promise(resolve=>{complete=resolve;});
   hold=false;
  }
  return dispatch(operation,args,options?.signal);
 }});
 const until=async predicate=>{
  for(let attempt=0;attempt<300;attempt++){
   if(predicate())return;
   await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail('The expected dataset view was not rendered');
 };
 const el=id=>document.getElementById(id);
 try{
  views.show('ready');
  await until(()=>el('pe-caption').textContent.includes('of 1'));
  // Text with line breaks opens in the form below the grid.
  document.querySelector('#pe-body [data-pe-column]').dispatchEvent(new dom.window.MouseEvent('dblclick',{bubbles:true}));
  document.querySelector('#dm-rows button[data-dataset-id="'+b.id+'"]').click();
  await until(()=>complete);
  el('pe-value').value='new draft for A';
  complete();
  await until(()=>el('dm-status').textContent.includes('Save or discard'));
  assert.match(el('pe-pin').textContent,/^A · v1/);
  assert.equal(el('pe-value').value,'new draft for A');
  assert.equal(el('pe-edit').hidden,false);
  assert.deepEqual(dispatch('manageDatasets',{action:'list'}).active,pin(b));
  assert.equal(dispatch('range',{datasetId:a.id,version:1}).columns[0].values[0],'old\nA');
  el('pe-discard').click();
  await until(()=>el('pe-pin').textContent.startsWith('B · v1'));
 }finally{views.show('closed');dom.window.close();}
});

test('a chart opens in Results as soon as it is created and its setup window closes',async t=>{
 const [,,{createWorkerService}]=await modules;
 const {createManagedDatasetViews}=await import('../pyplot/core/managed-dataset-views.mjs');
 const {createApplicationShell}=await import('../pyplot/core/application-shell.mjs');
 const {JSDOM}=require('jsdom');
 const {readFileSync}=require('node:fs');
 const {resolve}=require('node:path');
 const dom=new JSDOM(readFileSync(resolve(__dirname,'../pyplot/index.html'),'utf8'),{pretendToBeVisual:true});
 const {document,Event}=dom.window;
 const scrolled=[];
 let narrow=false;
 dom.window.HTMLElement.prototype.scrollIntoView=function(){scrolled.push(this.id);};
 dom.window.matchMedia=query=>({matches:narrow&&query==='(max-width: 750px)',addEventListener(){},removeEventListener(){}});
 const el=id=>document.getElementById(id);
 const dispatch=createWorkerService();
 dispatch('register',{input:fixture('Readings',[[1],[2],[4],[8]],'number')});
 const shell=createApplicationShell(document);
 el('pyplot-member').hidden=false;
 let fail=true;
 const views=createManagedDatasetViews({document,resultSurface:shell.resultSurface,onReveal:shell.reveal,getOwner:()=>'owner',
  request:async(operation,args,options)=>{
   if(operation==='statisticalComputation'&&fail)throw new Error('Calculation refused');
   return dispatch(operation,args,options?.signal);
  }});
 const until=async(predicate,message)=>{
  for(let attempt=0;attempt<300;attempt++){
   if(predicate())return;
   await new Promise(done=>setTimeout(done,5));
  }
  assert.fail(message+': '+el('sp-state').textContent);
 };
 const setup=el('pp-statistical-profile'),host=setup.closest('.pp-shell-tool');
 const tabs=()=>[...document.querySelectorAll('.pp-result-tabs [role=tab]')];
 const runWith=async kind=>{
  shell.reveal(setup);
  el('sp-kind').value=kind;el('sp-kind').dispatchEvent(new Event('change'));
  el('sp-first').value=el('sp-first').options[1].value;el('sp-first').dispatchEvent(new Event('change'));
  assert.equal(host.hidden,false);
  el('sp-run').click();
 };
 try{
  shell.show('ready');views.show('ready');
  await until(()=>el('sp-first').options.length>1,'The dataset was not adopted');
  await runWith('reference-histogram');
  await until(()=>/Calculation refused/.test(el('sp-state').textContent),'The error was not shown');
  assert.equal(host.hidden,false,'a failed run keeps its settings and message in view');
  assert.equal(tabs().length,0);
  fail=false;
  await runWith('reference-histogram');
  await until(()=>tabs().length===1,'The histogram did not open');
  assert.equal(host.hidden,true,'the setup window no longer covers the chart');
  assert.equal(tabs()[0].getAttribute('aria-selected'),'true');
  assert.equal(document.activeElement,tabs()[0]);
  assert.deepEqual(scrolled,[],'side-by-side panes do not move the page');
  narrow=true;
  await runWith('reference-histogram');
  await until(()=>tabs().length===2,'The second histogram did not open');
  assert.deepEqual(scrolled,['pp-results-pane'],'stacked panes bring the result into view');
  await runWith('column');
  await until(()=>/profile complete/i.test(el('sp-state').textContent),'The profile did not finish');
  assert.equal(host.hidden,false,'a profile keeps showing its results in the window');
  assert.equal(tabs().length,2);
 }finally{views.show('closed');shell.show('closed');dom.window.close();}
});
