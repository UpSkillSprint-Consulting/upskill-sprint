import assert from 'node:assert/strict';

export async function checkVariableSelector(browser,address,errors){
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 const timings={},opened=performance.now();
 page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(address);
  await page.addStyleTag({url:'/style.css'});await page.addStyleTag({url:'/pyplot/wizard.css'});
  await page.evaluate(async()=>{
   const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
   const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
   const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
   let binding,role='administrator',holdAction=null,release=null,failureNext=false;
   const user={id:'variable-selector-browser-admin'};
   const views=createManagedDatasetViews({document,request:async(operation,args,opts)=>{
    if(operation==='variableSelection'&&args.action==='validate'&&failureNext){
     failureNext=false;throw Error('Temporary selection validation error.');
    }
    const result=await binding.request(operation,args,opts);
    if(operation==='variableSelection'&&args.action===holdAction){
     holdAction=null;await new Promise(resolve=>{release=resolve;});release=null;
    }
    return result;
   }});
   const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
    document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
   }});
   binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
   window.selectorBrowser={api:views.api,hold(action='variables'){holdAction=action;},waiting:()=>Boolean(release),release(){release?.();},
    failOnce(){failureNext=true;},revoke(){role='premium';window.dispatchEvent(new Event('focus'));}};
  });
  const selector=page.locator('#pp-variable-selector'),control=id=>selector.locator('#vs-'+id);
  const hasText=(id,text)=>page.waitForFunction(({id,text})=>document.getElementById('vs-'+id).textContent.includes(text),{id,text});
  const status=text=>hasText('status',text);
  const register=(name,columns,rows,key)=>page.evaluate(({name,columns,rows,key})=>window.selectorBrowser.api.register(
   {source:{kind:'sample'},name,columns,rows},{registrationKey:key}),{name,columns,rows,key});
  const fields=[
   {name:'Process temperature',type:'number',unit:'°C'},{name:'Line pressure',type:'number',unit:'kPa'},
   {name:'Yield strength',type:'number'},{name:'Tensile strength',type:'number'},
   {name:'<img onerror=x>',type:'text'},{name:'Count per row',type:'integer'},
   {name:'Weight coefficient',type:'number'},{name:'Sample sequence',type:'integer'},
   {name:'Observation timestamp',type:'datetime'},{name:'Work group',type:'text'},{name:'Category code',type:'integer',levels:['1','2']},
   {name:'Observed negative weight',type:'number'},{name:'Fractional repetition',type:'number'}
  ];
  const data=await register('Selection browser fixture',fields,[
   [1,101,30,60,'North',1,0.5,1,1704067200000,'G1',1,-1,1.5],
   [2,103,32,69,'South',2,1.5,2,1704067260000,'G1',2,2,2.5],
   [3,109,35,76,'East',3,2,3,1704067320000,'G2',2,3,3.5]
  ],'selection_browser_checkpoint');
  await hasText('pin','Selection browser fixture · v1');
  timings.openWithMetadataMs=performance.now()-opened;
  await control('analysis').selectOption('scatter');
  const add=async(role,search)=>{
   await control('role').selectOption(role);await status('Variables loaded');
   await control('search').fill(search);await hasText('count','1–1 of 1');
   const entry=control('variables').getByRole('option').filter({hasText:search});
   await entry.waitFor();
   await control('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  };
  const snapshot=()=>page.evaluate(async datasetId=>{
   const pin={datasetId,version:1},api=window.selectorBrowser.api;
   return {metadata:await api.metadata(pin),rows:await api.range({...pin,offset:0,limit:3})};
  },data.id);
  const sourceBefore=await snapshot();
  const exportedSelection=async()=>{
   await control('export').click();await status('ready to copy');
   return JSON.parse(await control('serialized').inputValue()).specification;
  };
  let started=performance.now();
  await add('x','Process temperature');
  timings.searchAndSingleAssignmentMs=performance.now()-started;
  await add('y','Yield strength');
  await control('mode').selectOption('one-to-one');
  await control('validate').press('Enter');await status('Selection reviewed');
  await control('confirm').press('Enter');await status('Selection confirmed');
  await control('transfer').getByText('Copy or restore a selection',{exact:true}).click();
  const simple=await exportedSelection();
  assert.deepEqual(simple.datasetPin,{datasetId:data.id,version:1});
  assert.deepEqual([simple.roles.x,simple.roles.y],[[data.columns[0].id],[data.columns[2].id]]);
  assert.equal(simple.pairing.mode,'one-to-one');
  assert.deepEqual(await snapshot(),sourceBefore);
  await add('x','Line pressure');await add('y','Tensile strength');
  await control('role').selectOption('group');await status('Variables loaded');
  await control('search').fill('');await control('type').selectOption('categorical');
  await control('variables').getByRole('option').filter({hasText:'Category code'}).waitFor();
  assert.equal(await control('variables').getByRole('option').filter({hasText:'Count per row'}).count(),0);
  await control('type').selectOption('all');await status('Variables loaded');
  await add('group','<img onerror=x>');
  assert.equal(await selector.locator('img').count(),0);
  await add('x','Sample sequence');
  await control('mode').selectOption('all-combinations');
  await control('presentation').selectOption('matrix');
  await control('preview-pairs').click();await status('Pair preview loaded');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),6);
  const rows=control('pair-preview').locator('tbody tr');
  assert.match(await rows.first().textContent(),/Process temperature/);
  started=performance.now();
  await control('roles').getByRole('button',{name:'Move Sample sequence up in X variables'}).click();
  await control('roles').getByRole('button',{name:'Move Sample sequence up in X variables'}).click();
  timings.twoReordersMs=performance.now()-started;
  await control('preview-pairs').click();await status('Pair preview loaded');
  assert.match(await rows.first().textContent(),/Sample sequence/);
  await control('roles').getByRole('button',{name:'Remove Sample sequence from X variables'}).click();
  await control('validate').click();await status('Selection reviewed');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),4);
  await control('mode').selectOption('corresponding');await control('validate').click();await status('Selection reviewed');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),2);
  await control('roles').getByRole('button',{name:'Remove Tensile strength from Y variables'}).click();
  await control('validate').click();await status('Review the selection issues');
  assert.equal(await control('confirm').isDisabled(),true);
  await add('y','Tensile strength');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  const moveUp=control('roles').getByRole('button',{name:'Move Line pressure up in X variables'});
  await moveUp.focus();await page.keyboard.press('Enter');
  assert.equal(await control('roles').getByRole('button',{name:'Remove Line pressure from X variables'}).evaluate(node=>document.activeElement===node),true);
  await control('roles').getByRole('button',{name:'Move Line pressure down in X variables'}).click();
  await control('mode').selectOption('custom');
  await control('custom-x').selectOption(data.columns[1].id);
  await control('custom-y').selectOption(data.columns[2].id);
  await control('add-pair').click();
  await control('custom-x').selectOption(data.columns[0].id);
  await control('custom-y').selectOption(data.columns[3].id);
  await control('add-pair').click();
  await control('custom-pairs').locator('li').nth(1).getByRole('button',{name:'Move up'}).click();
  assert.match(await control('custom-pairs').locator('li').first().textContent(),/Process temperature.*Tensile strength/);
  await control('roles').getByRole('button',{name:'Remove Tensile strength from Y variables'}).click();
  assert.equal(await control('custom-pairs').locator('li').count(),1);
  await add('y','Tensile strength');
  await add('size','Process temperature');await add('colour','Line pressure');await add('symbol','Work group');
  await add('facet','Work group');await add('label','Category code');await add('tooltip','Sample sequence');
  await selector.getByRole('button',{name:'Remove Process temperature from Size'}).click();
  assert.equal(await control('custom-pairs').locator('li').count(),1);
  await page.evaluate(()=>window.selectorBrowser.failOnce());
  await control('validate').click();await status('Temporary selection validation error');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  const diagnostics=control('diagnostics').getByRole('region',{name:'Observation eligibility by pair'});
  await diagnostics.focus();
  assert.equal(await diagnostics.evaluate(node=>document.activeElement===node&&node.scrollWidth>node.clientWidth),true);
  const parsed=await exportedSelection();
  assert.deepEqual(parsed.roles.x,[data.columns[0].id,data.columns[1].id]);
  assert.deepEqual(parsed.pairing.pairs,[{x:data.columns[1].id,y:data.columns[2].id}]);
  await control('reset').click();await status('Variables loaded');
  await control('restore').click();await status('restored as an editable draft');
  assert.equal(await control('mode').inputValue(),'custom');
  assert.equal(await control('custom-pairs').locator('li').count(),1);
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  assert.deepEqual(await exportedSelection(),parsed);
  const validSerialized=await control('serialized').inputValue();
  await control('serialized').fill(JSON.stringify({...parsed,datasetPin:{datasetId:'missing-source-fixture',version:1}}));
  await control('restore').click();await status('Dataset not found');
  await control('serialized').fill(JSON.stringify({...parsed,roles:{...parsed.roles,x:['missing-column-fixture']}}));
  await control('restore').click();await status('absent from this pinned version');
  await control('serialized').fill(validSerialized);
  await control('restore').click();await status('restored as an editable draft');
  await control('mode').selectOption('all-combinations');
  await control('cancel').click();await status('Variables loaded');
  assert.equal(await control('mode').inputValue(),'custom');
  assert.deepEqual(await exportedSelection(),parsed);
  await control('restore').click();await status('restored as an editable draft');
  await control('mode').selectOption('all-combinations');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  assert.equal((await exportedSelection()).pairing.mode,'all-combinations');
  await control('analysis').selectOption('correlation');await status('Variables loaded');
  await add('measurement','Yield strength');await add('measurement','Line pressure');
  await control('preview-pairs').click();await status('Pair preview loaded');
  await hasText('pair-preview','2 measurements');
  assert.equal(await control('pair-preview').getByRole('columnheader',{name:'First measurement'}).count(),1);
  await control('analysis').selectOption('regression');await status('Variables loaded');
  await add('response','Yield strength');await add('continuousPredictor','Line pressure');
  await add('categoricalPredictor','Work group');await add('weight','Observed negative weight');
  await control('advanced').getByText('Role options',{exact:true}).click();
  await selector.locator('#vs-option-weightType').selectOption('analytical');
  await control('validate').click();await status('Review the selection issues');
  await hasText('diagnostics','violate one or more role constraints');
  await selector.getByRole('button',{name:'Remove Observed negative weight from Weight'}).click();
  await add('weight','Weight coefficient');
  await add('continuousPredictor','Yield strength');
  await control('validate').click();await status('Review the selection issues');
  await hasText('diagnostics','cannot be used in these roles');
  await selector.getByRole('button',{name:'Remove Yield strength from Continuous predictor'}).click();
  await control('validate').click();await status('Selection reviewed');
  await control('analysis').selectOption('sequence');await status('Variables loaded');
  await add('measurement','Yield strength');await add('time','Observation timestamp');await add('order','Sample sequence');
  await control('policies').getByText('Observation policies',{exact:true}).click();
  await control('order').selectOption('column-order');
  if(!await selector.locator('#vs-option-orderDirection').isVisible())await control('advanced').getByText('Role options',{exact:true}).click();
  await selector.locator('#vs-option-orderDirection').selectOption('desc');
  await control('validate').click();await status('Selection reviewed');
  await control('analysis').selectOption('subgroup');await status('Variables loaded');
  await control('validate').click();await status('Review the selection issues');
  assert.equal(await control('confirm').isDisabled(),true);
  await add('measurement','Yield strength');await add('subgroup','Work group');
  if(!await selector.locator('#vs-option-subgroupMode').isVisible())await control('advanced').getByText('Role options',{exact:true}).click();
  await selector.locator('#vs-option-subgroupMode').selectOption('identifier');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  await control('analysis').selectOption('histogram');await status('Variables loaded');
  await add('measurement','Yield strength');await add('frequency','Fractional repetition');
  await control('validate').click();await status('Review the selection issues');
  await hasText('diagnostics','violate one or more role constraints');
  await selector.getByRole('button',{name:'Remove Fractional repetition from Frequency'}).click();
  await add('frequency','Count per row');
  await control('validate').click();await status('Selection reviewed');
  const lifecycle=await page.evaluate(async id=>{
   const api=window.selectorBrowser.api;
   const rename=await api.manageDatasets({action:'rename',pin:{id,version:1},name:'Renamed source'});
   const source=await api.manageDatasets({action:'list'});
   const version=source.datasets.find(item=>item.id===id).version;
   const transform=async(operation,parameters,sourcePin,name,key)=>{
    const preview=await api.transform({action:'preview',specification:{schemaVersion:1,operation,sourcePins:[sourcePin],parameters,output:{name}}});
    return (await api.transform({action:'execute',requestKey:key,token:preview.token,confirmed:true})).outputPin;
   };
   const pin={datasetId:id,version},metadata=await api.metadata(pin);
   const renamed=await transform('columns',{action:'rename',columnId:metadata.columns[0].id,name:'Recorded temperature'},pin,
    'Renamed variable fixture','selection_browser_rename');
   const renamedFields=(await api.metadata(renamed)).columns;
   const derived=await transform('calculate',{outputName:'Calculated temperature',unit:'°C',expression:
    {type:'call',name:'add',args:[{type:'column',columnId:renamedFields[0].id},{type:'literal',value:3}]}},renamed,
    'Derived selector fixture','selection_browser_derive');
   return {version:rename.dataset.version,derived:derived.datasetId,columns:(await api.metadata(derived)).columns};
  },data.id);
  assert.equal(lifecycle.version,2);
  const wide=await register('Wide selector fixture',Array.from({length:2000},(_,i)=>({name:'Variable '+String(i+1).padStart(4,'0'),type:'number'})),
   [Array.from({length:2000},(_,i)=>i+1)],'selection_browser_wide_fixture');
  // Entering edit mode keeps an explicitly chosen pin until the user changes it.
  await control('refresh-datasets').click();await status('Dataset list refreshed');
  await control('search').fill('');await hasText('count','1–13 of 13');
  started=performance.now();
  await control('dataset').selectOption(wide.id);await hasText('pin','Wide selector fixture');
  await hasText('count','1–24 of 2000');
  timings.switchAndWidePageMs=performance.now()-started;
  await control('role').selectOption('measurement');
  await control('search').fill('Variable 2000');await hasText('count','1–1 of 1');
  await control('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  assert.match(await selector.locator('#vs-roles').textContent(),/Variable 2000/);
  await control('type').selectOption('numeric');await status('Variables loaded');
  await add('measurement','Variable 1999');
  await control('roles').getByRole('button',{name:'Move Variable 1999 up in Measurement'}).press('Enter');
  assert.match(await control('roles').locator('li').first().textContent(),/Variable 1999/);
  await page.evaluate(()=>window.selectorBrowser.hold());
  await control('search').fill('Variable 0111');await page.waitForFunction(()=>window.selectorBrowser.waiting());
  await control('search').fill('Variable 2222');
  await page.evaluate(()=>window.selectorBrowser.release());
  await hasText('count','No matching variables');
  await control('analysis').selectOption('scatter');await status('Variables loaded');
  await control('search').fill('');await hasText('count','1–24 of 2000');
  await control('role').selectOption('x');await status('Variables loaded');
  started=performance.now();
  await control('page').click();await control('add').click();
  timings.bulk24AssignmentMs=performance.now()-started;
  await control('role').selectOption('y');await status('Variables loaded');
  await control('next').click();await hasText('count','25–48 of 2000');
  started=performance.now();
  await control('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
  timings.twoKeyboardAssignmentsMs=performance.now()-started;
  await control('mode').selectOption('all-combinations');
  await control('presentation').selectOption('matrix');
  await control('preview-pairs').click();await status('Pair preview loaded');
  await hasText('pair-preview','Showing the first 24 of 48 pairs');
  await control('page').click();await control('add').click();
  await control('preview-pairs').click();await status('The limit is 256');
  assert.equal(await control('pair-preview').getByRole('table').count(),0);
  await control('validate').click();await status('Review the selection issues');
  assert.equal(await control('confirm').isDisabled(),true);
  await control('dataset').selectOption(data.id);await hasText('pin','Renamed source · v2');
  await control('version').selectOption('1');await hasText('pin','Historical version');
  await add('x','Process temperature');await add('y','Yield strength');
  await control('mode').selectOption('one-to-one');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  const historical=await exportedSelection();
  assert.deepEqual(historical.datasetPin,{datasetId:data.id,version:1});
  const managerChoice=page.locator('#dm-rows').getByRole('button',{name:'Derived selector fixture',exact:true});
  await managerChoice.click();
  await page.waitForFunction(()=>document.querySelector('#dm-status').textContent.includes('Dataset selection updated.'));
  assert.equal(await managerChoice.getAttribute('aria-current'),'true');
  assert.deepEqual(await exportedSelection(),historical);
  await control('dataset').selectOption(lifecycle.derived);await hasText('pin','Derived selector fixture');
  await add('x','Recorded temperature');await add('y','Calculated temperature');
  await control('mode').selectOption('one-to-one');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  const derived=await exportedSelection();
  assert.deepEqual([derived.roles.x[0],derived.roles.y[0]],[lifecycle.columns[0].id,lifecycle.columns.at(-1).id]);
  assert.equal(lifecycle.columns.at(-1).unit,'°C');
  await page.evaluate(()=>window.selectorBrowser.hold('confirm'));
  await control('confirm').click();await page.waitForFunction(()=>window.selectorBrowser.waiting());
  started=performance.now();
  await page.evaluate(()=>window.selectorBrowser.revoke());
  await selector.waitFor({state:'hidden'});
  timings.revokeAndCloseMs=performance.now()-started;
  await page.evaluate(()=>window.selectorBrowser.release());
  await page.waitForFunction(()=>!window.selectorBrowser.waiting());
  assert.equal(await control('roles').textContent(),'');assert.equal(await control('serialized').inputValue(),'');
  assert.equal(await control('variables').textContent(),'');assert.equal(await control('status').textContent(),'');
  assert.equal(await control('confirm').isDisabled(),true);
  const denied=await page.evaluate(specification=>window.selectorBrowser.api.variableSelection({action:'confirm',specification})
   .then(()=>null,error=>error.code),historical);
  assert.equal(denied,'ACCESS_DENIED');
 }finally{await page.close();}
 return timings;
}
