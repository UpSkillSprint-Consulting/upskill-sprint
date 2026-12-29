import assert from 'node:assert/strict';

async function bindFixture(page,address){
 await page.goto(address);
 await page.addStyleTag({url:'/style.css'});
 await page.addStyleTag({url:'/pyplot/wizard.css'});
 await page.evaluate(async()=>{
  const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
  const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
  const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
  const {createAccessView}=await import('/pyplot/core/access-view.mjs');
  const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
  const user={id:'analysis-data-browser-admin'},calls=[],outcomes=[];
  let binding,client,role='administrator',armed=null,corruptPage=false;
  const access=createAccessView({document,request:(...args)=>binding.request(...args),redirect:()=>{}});
  const views=createManagedDatasetViews({document,request:async(operation,args,options)=>{
   if(operation!=='analysisData')return binding.request(operation,args,options);
   calls.push(args);
   const result=await binding.request(operation,args,{...options,onProgress:(done,total)=>{
    options?.onProgress?.(done,total);
    if(args.action!=='prepare'||!armed)return;
    const action=armed;
    armed=null;
    if(action==='cancel')document.getElementById('adp-cancel').click();
    if(action==='revoke'){role='premium';window.dispatchEvent(new Event('focus'));}
    if(action==='terminate')client.close('WORKER_FAILURE');
   }});
   outcomes.push({action:args.action,result});
   if(args.action==='page'&&corruptPage){
    corruptPage=false;
    return {...result,selectionIdentity:'invalid fixture identity'};
   }
   return result;
  }});
  const session=new WorkspaceSession({
   verify:async()=>({data:role}),
   workerFactory:options=>{client=new DatasetWorkerClient(options);return client;},
   onState:state=>{access.show(state);views.show(state);}
  });
  binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
  window.adpBrowser={api:views.api,calls,outcomes,state:()=>session.state,arm:action=>{armed=action;},
   corruptPage(){corruptPage=true;}};
 });
}

function controls(page){
 const view=page.locator('#pp-analysis-data'),selector=page.locator('#pp-variable-selector');
 const adp=id=>view.locator('#adp-'+id),vs=id=>selector.locator('#vs-'+id);
 const has=(id,text)=>page.waitForFunction(({id,text})=>document.getElementById(id)?.textContent.includes(text),{id,text});
 const vsStatus=text=>has('vs-status',text),status=text=>has('adp-status',text);
 const register=(name,columns,rows,key)=>page.evaluate(({name,columns,rows,key})=>window.adpBrowser.api.register(
  {source:{kind:'sample'},name,columns,rows},{registrationKey:key}),{name,columns,rows,key});
 const active=async(id,version)=>{
  await vs('refresh-datasets').click();await vsStatus('Dataset list refreshed');
  await vs('dataset').selectOption(id);await vsStatus('Variables loaded');
  if(version!==undefined){await vs('version').selectOption(String(version));await vsStatus('Variables loaded');}
 };
 const analysis=async(id)=>{
  await vs('analysis').selectOption(id);await vsStatus('Variables loaded');
 };
 const assign=async(role,label)=>{
  await vs('role').selectOption(role);await vsStatus('Variables loaded');
  await vs('search').fill(label);
  await has('vs-count','1–1 of 1');
  await vs('variables').getByRole('option').filter({hasText:label}).waitFor();
  await vs('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  await vsStatus('variable assigned');
 };
 const confirm=async()=>{
  await vs('validate').press('Enter');await vsStatus('Selection reviewed');
  await vs('confirm').press('Enter');await vsStatus('Selection confirmed');
 };
 const plan=async()=>{
  await adp('plan').press('Enter');await status('Preparation plan ready.');
 };
 const prepare=async()=>{
  await adp('prepare').press('Enter');await status('Exact preparation complete.');
  await adp('page').getByRole('table',{name:'Bounded prepared observations'}).waitFor();
  return page.evaluate(()=>window.adpBrowser.outcomes.findLast(item=>item.action==='prepare').result);
 };
 const exact=async()=>{
  await plan();
  return prepare();
 };
 const snapshot=(datasetId,limit=16)=>page.evaluate(async({datasetId,limit})=>{
  const pin={datasetId,version:1},api=window.adpBrowser.api;
  return {metadata:await api.metadata(pin),rows:await api.range({...pin,offset:0,limit})};
 },{datasetId,limit});
 return {view,selector,adp,vs,has,status,vsStatus,register,active,analysis,assign,confirm,plan,prepare,exact,snapshot};
}

async function keyboardTo(page,target,key,direction='Tab'){
 for(let i=0;i<140;i++){
  if(await target.evaluate(element=>document.activeElement===element)){
   if(key)await page.keyboard.press(key);
   return;
  }
  await page.keyboard.press(direction);
 }
 throw Error('Tab order did not reach '+await target.evaluate(element=>element.id||element.textContent));
}

export async function checkAnalysisDataProvider(browser,address,errors,{capture}={}){
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 page.setDefaultTimeout(20000);
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await bindFixture(page,address);
  const f=controls(page);
  const fields=[
   {name:'Temperature',type:'number'},{name:'Line pressure',type:'number'},{name:'Machine rate',type:'number'},
   {name:'Yield strength',type:'number'},{name:'Tensile response',type:'number'},
   {name:'Work group',type:'text'},{name:'Point size',type:'number'},
   {name:'Observation order',type:'integer'},{name:'Shift category',type:'text'},
   {name:'Stage label',type:'text'},{name:'Sampling frequency',type:'integer'},
   {name:'Analytical weight',type:'number'},{name:'Invalid weight',type:'number'},
   {name:'Defective units',type:'integer'},{name:'Inspected sample',type:'integer'},
   {name:'Inspection exposure',type:'number'},{name:'Observation note',type:'text'}
  ];
  const source=await f.register('Regional inspection fixture',fields,Array.from({length:16},(_,i)=>[
   100+i,i===0?null:20+i,i===2?null:48+i,40+i,i===1?null:60+i,i%2?'North':'South',i===0?null:i+1,
   i===0?2:i===1?1:i===2?2:i+1,i<5?'Batch one':'Batch two',i<7?'Baseline':'Adjusted',
   i%3,i+.5,i===0?-1:1,i%3,4,8,i===1?'<img onerror=fixture>':'Note '+(i+1)
  ]),'adp_browser_source_fixture');
  await f.has('vs-pin','Regional inspection fixture · v1');
  const before=await f.snapshot(source.id);
  await f.analysis('histogram');
  await f.assign('measurement','Yield strength');
  await f.confirm();
  const first=await f.exact();
  assert.equal(first.diagnostics.outputs[0].eligible,16);
  assert.equal(first.diagnostics.outputs[0].excluded,0);
  assert.equal(await f.adp('page').locator('tbody tr').count(),12);
  assert.deepEqual(await f.snapshot(source.id),before);
  assert.match(await f.adp('selection').textContent(),/Regional inspection fixture · v1.*Yield strength/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  const resultFocused=await f.adp('result-title').evaluate(node=>document.activeElement===node);
  assert.equal(resultFocused,true);
  await f.adp('next').press('Enter');
  await f.has('adp-page-status','13–16 of 16');
  assert.equal(await f.adp('page').locator('tbody tr').count(),4);
  if(capture)await capture(page,'narrow');
  const other=await browser.newPage();
  try{
   await bindFixture(other,address);
   const code=await other.evaluate(async handle=>{
    try{await window.adpBrowser.api.analysisData({action:'page',handle,pairId:'main',offset:0,limit:1});return null;}
    catch(error){return error.code;}
   },first.handle);
   assert.equal(code,'STALE_PROVIDER_HANDLE');
  }finally{await other.close();}
  await page.evaluate(()=>window.adpBrowser.corruptPage());
  await f.adp('prev').press('Enter');
  await f.has('adp-error','invalid prepared preview');
  assert.equal(await f.adp('page').getByRole('table').count(),0);
  await f.adp('release').press('Enter');
  await f.status('Prepared data released.');
  await keyboardTo(page,f.adp('scope'),'ArrowDown','Shift+Tab');
  assert.equal(await f.adp('scope').inputValue(),'range');
  await keyboardTo(page,f.adp('first'),'Control+a');
  await page.keyboard.type('0');
  await keyboardTo(page,f.adp('count'),'Control+a');
  await page.keyboard.type('3');
  await keyboardTo(page,f.adp('plan'),'Enter');
  await f.has('adp-error','positive first source row');
  assert.equal(await f.adp('error').getAttribute('role'),'alert');
  assert.equal(await f.adp('first').evaluate(node=>document.activeElement===node),true);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('2');
  await keyboardTo(page,f.adp('plan'),'Enter');
  await f.status('Preparation plan ready.');
  assert.equal(await f.adp('prepare').evaluate(node=>document.activeElement===node),true);
  await page.keyboard.press('Enter');
  await f.status('Exact preparation complete.');
  await f.has('adp-page-status','1–3 of 3');
  const rangeRows=await f.adp('page').locator('tbody tr td:first-child').allTextContents();
  assert.deepEqual(rangeRows,['2','3','4']);
  await keyboardTo(page,f.adp('page').getByRole('region',{name:'Bounded prepared observations'}));
  assert.equal(await f.adp('page').getByRole('region').evaluate(node=>document.activeElement===node),true);
  await keyboardTo(page,f.adp('scope'),'ArrowUp','Shift+Tab');
  await f.exact();
  await f.adp('next').press('Enter');await f.has('adp-page-status','13–16 of 16');
  const editableHandle=await page.evaluate(()=>window.adpBrowser.outcomes.findLast(item=>item.action==='prepare').result.handle);
  await f.adp('edit').press('Enter');
  await f.vsStatus('restored as an editable draft');
  await f.assign('group','Work group');
  await f.vs('cancel').press('Enter');
  await f.vsStatus('Variables loaded');
  assert.match(await f.adp('page-status').textContent(),/13–16 of 16/);
  await f.assign('group','Work group');
  await f.assign('frequency','Sampling frequency');
  await f.confirm();
  assert.equal(await f.adp('result').isVisible(),false);
  const released=await page.evaluate(async handle=>{
   try{await window.adpBrowser.api.analysisData({action:'page',handle,pairId:'main',offset:0,limit:1});return false;}
   catch{return true;}
  },editableHandle);
  assert.equal(released,true);
  const grouped=await f.exact();
  assert.equal(grouped.diagnostics.outputs[0].eligible,16);
  await f.has('adp-result-facts','Represented observations15');
  await f.adp('partitions').getByText('Groups (2)',{exact:true}).click();
  assert.match(await f.adp('partitions').getByRole('table',{name:'Groups in this output'}).textContent(),/North.*South|South.*North/);
  const groupedRows=await page.evaluate(({handle,pairId})=>window.adpBrowser.api.analysisData({action:'page',handle,pairId,offset:0,limit:16}),
   {handle:grouped.handle,pairId:grouped.diagnostics.outputs[0].pairId});
  assert.equal(new Set(groupedRows.rows.map(row=>row.groupId)).size,2);
  const frequencies=groupedRows.columns.findIndex(column=>column.id===source.columns[10].id);
  assert.equal(groupedRows.rows.reduce((n,row)=>n+row.values[frequencies].value,0),15);

  await f.analysis('scatter');
  for(const label of ['Temperature','Line pressure','Machine rate'])await f.assign('x',label);
  for(const label of ['Yield strength','Tensile response'])await f.assign('y',label);
  await f.vs('mode').selectOption('all-combinations');
  await f.vs('policies').locator('summary').click();
  await f.vs('missing').selectOption('pairwise-complete');
  await f.confirm();
  const pairwise=await f.exact();
  const selected=[0,1,2].flatMap(x=>[3,4].map(y=>[source.columns[x].id,source.columns[y].id]));
  assert.deepEqual(pairwise.pairs.map(({x,y})=>[x,y]),selected);
  assert.deepEqual(pairwise.diagnostics.outputs.map(item=>item.eligible),[16,15,15,14,15,14]);
  assert.equal(await f.adp('pairs').locator('tbody tr').count(),6);
  await f.adp('pair').selectOption(pairwise.pairs[5].pairId);
  await f.status('Prepared preview loaded.');
  assert.match(await f.adp('page').textContent(),/Machine rate.*Tensile response/);
  await f.vs('missing').selectOption('listwise-complete');
  await f.confirm();
  const listwise=await f.exact();
  assert.deepEqual(listwise.diagnostics.outputs.map(item=>item.eligible),Array(6).fill(13));

  await f.analysis('scatter');
  await f.assign('x','Temperature');await f.assign('y','Yield strength');
  for(const [role,label] of [['colour','Work group'],['symbol','Shift category'],['size','Point size'],['facet','Stage label'],
   ['label','Observation note'],['tooltip','Observation note']])await f.assign(role,label);
  await f.confirm();
  const graphical=await f.exact();
  assert.equal(graphical.diagnostics.outputs[0].eligible,15);
  assert.match(await f.adp('page').textContent(),/<img onerror=fixture>/);
  assert.equal(await f.adp('page').locator('img').count(),0);

  await f.analysis('sequence');
  await f.assign('measurement','Tensile response');await f.assign('order','Observation order');
  if(!await f.vs('order').isVisible())await f.vs('policies').locator('summary').click();
  await f.vs('order').selectOption('column-order');
  if(!await f.vs('option-orderDirection').isVisible())await f.vs('advanced').locator('summary').click();
  await f.vs('option-orderDirection').selectOption('asc');
  await f.confirm();
  await f.exact();
  const firstOrderedRows=(await f.adp('page').locator('tbody tr td:first-child').allTextContents()).slice(0,3);
  assert.deepEqual(firstOrderedRows,['1','3','4']);
  await f.adp('page').getByRole('columnheader',{name:'Excluded rows since previous position'}).waitFor();
  const gapColumn=(await f.adp('page').getByRole('columnheader').allTextContents()).indexOf('Excluded rows since previous position');
  assert.equal(await f.adp('page').locator('tbody tr').first().locator('td').nth(gapColumn).textContent(),'1');

  await f.analysis('subgroup');
  await f.assign('measurement','Yield strength');await f.assign('subgroup','Shift category');await f.assign('stage','Stage label');
  await f.confirm();
  await f.exact();
  assert.match(await f.adp('page').getByRole('row').first().textContent(),/SubgroupStage/);
  assert.match(await f.adp('partitions').textContent(),/Subgroups.*Stages/);

  await f.analysis('regression');
  await f.assign('response','Yield strength');await f.assign('continuousPredictor','Temperature');await f.assign('weight','Analytical weight');
  if(!await f.vs('option-weightType').isVisible())await f.vs('advanced').locator('summary').click();
  await f.vs('option-weightType').selectOption('analytical');
  await f.confirm();
  await f.exact();
  await f.has('adp-result-facts','Total weight128');
  const badWeight=await page.evaluate(async columnId=>{
   const fixture=window.adpBrowser,request=structuredClone(fixture.calls.findLast(item=>item.action==='prepare').request);
   request.selection.roles.weight=[columnId];
   request.selection.policies.invalidValues='reject';
   try{return (await fixture.api.analysisData({action:'prepare',request})).status;}
   catch(error){return error.code;}
  },source.columns[12].id);
  assert.equal(badWeight,'rejected');
  await f.analysis('binomial');
  await f.assign('defectiveCount','Defective units');await f.assign('sampleSize','Inspected sample');
  await f.confirm();
  assert.equal((await f.exact()).diagnostics.outputs[0].eligible,16);
  await f.analysis('count-exposure');
  await f.assign('defectCount','Defective units');await f.assign('exposure','Inspection exposure');
  await f.confirm();
  assert.equal((await f.exact()).diagnostics.outputs[0].eligible,16);

  const lifecycle=await page.evaluate(async({id,columnId})=>{
   const api=window.adpBrowser.api;
   const renamed=await api.manageDatasets({action:'rename',pin:{id,version:1},name:'Revised inspection'});
   const plan=await api.transform({action:'preview',specification:{schemaVersion:1,operation:'columns',
    sourcePins:[{datasetId:id,version:2}],parameters:{action:'rename',columnId,name:'Temperature adjusted'},output:{name:'Authorized derivative'}}});
   const derived=await api.transform({action:'execute',requestKey:'adp_browser_derive_output',token:plan.token,confirmed:true});
   return {version:renamed.dataset.version,derived:derived.outputPin.datasetId};
  },{id:source.id,columnId:source.columns[0].id});
  await f.active(source.id,1);
  await f.analysis('histogram');await f.assign('measurement','Yield strength');await f.confirm();
  assert.equal((await f.exact()).datasetPin.version,1);
  await page.locator('#dm-rows').getByRole('button',{name:'Authorized derivative',exact:true}).click();
  await f.has('dm-status','Dataset selection updated.');
  assert.match(await f.adp('selection').textContent(),/Regional inspection fixture · v1/);
  await f.active(lifecycle.derived);
  await f.assign('measurement','Temperature adjusted');await f.confirm();
  const derived=await f.exact();
  assert.equal(derived.datasetPin.datasetId,lifecycle.derived);
  const wide=await f.register('Wide analysis fixture',Array.from({length:2000},(_,i)=>({name:'Measure '+String(i+1).padStart(4,'0'),type:'number'})),
   [Array.from({length:2000},(_,i)=>i+1)],'adp_browser_wide_fixture');
  await f.active(wide.id);await f.assign('measurement','Measure 2000');await f.confirm();
  await f.exact();
  assert.match(await f.adp('page').textContent(),/Measure 2000.*2000/);
  await f.vs('search').clear();await f.has('vs-count','1–24 of 2000');
  await f.vs('page').click();await f.vs('add').click();
  await f.confirm();await f.exact();
  await f.has('adp-page-status','Selected columns 1–16 of 25.');
  await f.adp('next-columns').press('Enter');await f.status('Prepared preview loaded.');
  await f.has('adp-page-status','Selected columns 17–25 of 25.');
  assert.match(await f.adp('page').textContent(),/Measure 0024/);
  await f.adp('prev-columns').press('Enter');await f.status('Prepared preview loaded.');
  await f.has('adp-page-status','Selected columns 1–16 of 25.');
  assert.match(await f.adp('page').textContent(),/Measure 2000/);
  if(capture){await page.setViewportSize({width:1440,height:1024});await capture(page,'desktop');}

  const tall=await page.evaluate(()=>window.adpBrowser.api.register({source:{kind:'sample'},name:'Tall analysis fixture',
   columns:[{name:'Tall measurement',type:'number'}],rows:Array.from({length:500000},(_,i)=>[i+1])},
  {registrationKey:'adp_browser_tall_fixture'}));
  await f.active(tall.id);await f.assign('measurement','Tall measurement');await f.confirm();
  const tallResult=await f.exact();
  assert.equal(tallResult.diagnostics.outputs[0].eligible,500000);
  assert.equal(await f.adp('page').locator('tbody tr').count(),12);
  await page.evaluate(()=>window.adpBrowser.arm('cancel'));
  await f.adp('prepare').press('Enter');await f.status('Request cancelled.');
  assert.equal(await f.adp('result').isVisible(),false);
  assert.equal(await f.adp('prepare').evaluate(node=>document.activeElement===node),true);
  assert.equal((await page.evaluate(()=>window.adpBrowser.api.analysisData({action:'resources'}))).handles,0);
  await page.evaluate(()=>window.adpBrowser.arm('revoke'));
  await f.adp('prepare').press('Enter');
  await f.view.waitFor({state:'hidden'});
  assert.equal(await f.adp('page').textContent(),'');
  const denial=await page.evaluate(async handle=>{
   try{await window.adpBrowser.api.analysisData({action:'page',handle,pairId:'main',offset:0,limit:1});return null;}
   catch(error){return error.code;}
  },tallResult.handle);
  assert.equal(denial,'ACCESS_DENIED');
 }finally{await page.close();}

 const recovery=await browser.newPage({viewport:{width:900,height:780}});
 recovery.setDefaultTimeout(20000);
 recovery.on('pageerror',error=>errors.push(error.message));
 try{
  await bindFixture(recovery,address);
  const f=controls(recovery);
  await f.register('Recovery fixture',[{name:'Recovery measure',type:'number'}],Array.from({length:3000},(_,i)=>[i]),
   'adp_browser_worker_recovery');
  await f.has('vs-pin','Recovery fixture');
  await f.analysis('histogram');await f.assign('measurement','Recovery measure');await f.confirm();await f.plan();
  await recovery.evaluate(()=>window.adpBrowser.arm('terminate'));
  await f.adp('prepare').press('Enter');
  await f.has('pyplot-access-status','Unsaved data was discarded');
  assert.equal(await f.view.isVisible(),false);
  assert.equal(await recovery.evaluate(()=>window.adpBrowser.state()),'worker-lost');
  await bindFixture(recovery,address);
  await f.view.waitFor();
  await f.status('Confirm a variable selection');
  assert.equal((await recovery.evaluate(()=>window.adpBrowser.api.manageDatasets({action:'list'}))).datasets.length,0);
 }finally{await recovery.close();}
}
