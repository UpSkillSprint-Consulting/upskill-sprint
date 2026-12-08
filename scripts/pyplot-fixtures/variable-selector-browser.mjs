import assert from 'node:assert/strict';

export async function checkVariableSelector(browser,address,errors){
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
 page.setDefaultTimeout(15000);
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(address);
  await page.addStyleTag({url:'/style.css'});await page.addStyleTag({url:'/pyplot/wizard.css'});
  await page.evaluate(async()=>{
   const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
   const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
   const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
   let binding,role='administrator',holdNext=false,release=null,failureNext=false;
   const user={id:'variable-selector-browser-admin'};
   const views=createManagedDatasetViews({document,request:async(operation,args,opts)=>{
    if(operation==='variableSelection'&&args.action==='validate'&&failureNext){
     failureNext=false;throw Error('Temporary selection validation error.');
    }
    const result=await binding.request(operation,args,opts);
    if(operation==='variableSelection'&&args.action==='variables'&&holdNext){
     holdNext=false;await new Promise(resolve=>{release=resolve;});release=null;
    }
    return result;
   }});
   const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
    document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
   }});
   binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
   window.selectorBrowser={api:views.api,hold(){holdNext=true;},waiting:()=>Boolean(release),release(){release?.();},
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
   {name:'Observation timestamp',type:'datetime'},{name:'Work group',type:'text'},{name:'Category code',type:'integer',levels:['1','2']}
  ];
  const data=await register('Selection browser fixture',fields,[
   [1,101,30,60,'North',1,0.5,1,1704067200000,'G1',1],
   [2,103,32,69,'South',2,1.5,2,1704067260000,'G1',2],
   [3,109,35,76,'East',3,2,3,1704067320000,'G2',2]
  ],'selection_browser_checkpoint');
  await hasText('pin','Selection browser fixture · v1');
  await control('analysis').selectOption('scatter');
  const add=async(role,search)=>{
   await control('role').selectOption(role);await status('Variables loaded');
   await control('search').fill(search);await hasText('count','1–1 of 1');
   const entry=control('variables').getByRole('option').filter({hasText:search});
   await entry.waitFor();
   await control('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  };
  await add('x','Process temperature');await add('x','Line pressure');
  await add('y','Yield strength');await add('y','Tensile strength');
  await control('role').selectOption('group');await status('Variables loaded');
  await control('search').fill('');await control('type').selectOption('categorical');
  await control('variables').getByRole('option').filter({hasText:'Category code'}).waitFor();
  assert.equal(await control('variables').getByRole('option').filter({hasText:'Count per row'}).count(),0);
  await control('type').selectOption('all');await status('Variables loaded');
  await add('group','<img onerror=x>');
  assert.equal(await selector.locator('img').count(),0);
  await control('mode').selectOption('all-combinations');
  await control('presentation').selectOption('matrix');
  await control('preview-pairs').click();await status('Pair preview loaded');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),4);
  await control('validate').click();await status('Selection reviewed');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),4);
  await control('mode').selectOption('corresponding');await control('validate').click();await status('Selection reviewed');
  assert.equal(await control('pair-preview').getByRole('table',{name:'Pairing preview'}).locator('tbody tr').count(),2);
  const moveUp=control('roles').getByRole('button',{name:'Move Line pressure up in X variables'});
  await moveUp.focus();await page.keyboard.press('Enter');
  assert.equal(await control('roles').getByRole('button',{name:'Remove Line pressure from X variables'}).evaluate(node=>document.activeElement===node),true);
  await control('roles').getByRole('button',{name:'Move Line pressure down in X variables'}).click();
  await control('mode').selectOption('custom');
  await control('custom-x').selectOption(data.columns[1].id);
  await control('custom-y').selectOption(data.columns[2].id);
  await control('add-pair').click();
  await page.evaluate(()=>window.selectorBrowser.failOnce());
  await control('validate').click();await status('Temporary selection validation error');
  await control('validate').click();await status('Selection reviewed');
  await control('confirm').click();await status('Selection confirmed');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth),true);
  const diagnostics=control('diagnostics').getByRole('region',{name:'Observation eligibility by pair'});
  await diagnostics.focus();
  assert.equal(await diagnostics.evaluate(node=>document.activeElement===node&&node.scrollWidth>node.clientWidth),true);
  await control('transfer').getByText('Copy or restore a selection',{exact:true}).click();
  await control('export').click();await status('ready to copy');
  const serialized=await control('serialized').inputValue();
  const parsed=JSON.parse(serialized).specification;
  assert.deepEqual(parsed.roles.x,[data.columns[0].id,data.columns[1].id]);
  assert.deepEqual(parsed.pairing.pairs,[{x:data.columns[1].id,y:data.columns[2].id}]);
  await control('reset').click();await status('Variables loaded');
  await control('restore').click();await status('restored as an editable draft');
  assert.equal(await control('mode').inputValue(),'custom');
  assert.equal(await control('custom-pairs').locator('li').count(),1);
  await control('cancel').click();await status('Variables loaded');
  assert.equal(await control('mode').inputValue(),'custom');
  await control('analysis').selectOption('correlation');await status('Variables loaded');
  await add('measurement','Yield strength');await add('measurement','Line pressure');
  await control('preview-pairs').click();await status('Pair preview loaded');
  await hasText('pair-preview','2 measurements');
  assert.equal(await control('pair-preview').getByRole('columnheader',{name:'First measurement'}).count(),1);
  await control('analysis').selectOption('regression');await status('Variables loaded');
  await add('response','Yield strength');await add('continuousPredictor','Line pressure');await add('weight','Weight coefficient');
  await control('advanced').getByText('Role options',{exact:true}).click();
  await selector.locator('#vs-option-weightType').selectOption('analytical');
  await control('validate').click();await status('Selection reviewed');
  await control('analysis').selectOption('sequence');await status('Variables loaded');
  await add('measurement','Yield strength');await add('time','Observation timestamp');await add('order','Sample sequence');
  await control('policies').getByText('Observation policies',{exact:true}).click();
  await control('order').selectOption('column-order');
  if(!await selector.locator('#vs-option-orderDirection').isVisible())await control('advanced').getByText('Role options',{exact:true}).click();
  await selector.locator('#vs-option-orderDirection').selectOption('desc');
  await control('validate').click();await status('Selection reviewed');
  await control('analysis').selectOption('histogram');await status('Variables loaded');
  await add('measurement','Yield strength');await add('frequency','Count per row');
  await control('validate').click();await status('Selection reviewed');
  const lifecycle=await page.evaluate(async id=>{
   const api=window.selectorBrowser.api;
   const rename=await api.manageDatasets({action:'rename',pin:{id,version:1},name:'Renamed source'});
   const source=await api.manageDatasets({action:'list'});
   const version=source.datasets.find(item=>item.id===id).version;
   const spec={schemaVersion:1,operation:'columns',sourcePins:[{datasetId:id,version}],parameters:{action:'keep',
    columnIds:(await api.metadata({datasetId:id,version})).columns.slice(0,2).map(c=>c.id)},output:{name:'Derived selector fixture'}};
   const preview=await api.transform({action:'preview',specification:spec});
   const result=await api.transform({action:'execute',requestKey:'selection_browser_derive',token:preview.token,confirmed:true});
   return {version:rename.dataset.version,derived:result.outputPin.datasetId};
  },data.id);
  assert.equal(lifecycle.version,2);
  const wide=await register('Wide selector fixture',Array.from({length:220},(_,i)=>({name:'Variable '+String(i+1).padStart(3,'0'),type:'number'})),
   [Array.from({length:220},(_,i)=>i+1)],'selection_browser_wide_fixture');
  // Entering edit mode keeps an explicitly chosen pin until the user changes it.
  await control('refresh-datasets').click();await status('Dataset list refreshed');
  await control('dataset').selectOption(wide.id);await hasText('pin','Wide selector fixture');
  await control('role').selectOption('measurement');
  await control('search').fill('Variable 220');await hasText('count','1–1 of 1');
  await control('variables').focus();await page.keyboard.press('Home');await page.keyboard.press('Enter');
  assert.match(await selector.locator('#vs-roles').textContent(),/Variable 220/);
  await page.evaluate(()=>window.selectorBrowser.hold());
  await control('search').fill('Variable 111');await page.waitForFunction(()=>window.selectorBrowser.waiting());
  await control('search').fill('Variable 222');
  await page.evaluate(()=>window.selectorBrowser.release());
  await hasText('count','No matching variables');
  await control('dataset').selectOption(data.id);await hasText('pin','Renamed source · v2');
  await control('version').selectOption('1');await hasText('pin','Historical version');
  await control('dataset').selectOption(lifecycle.derived);await hasText('pin','Derived selector fixture');
  await page.evaluate(()=>window.selectorBrowser.revoke());
  await selector.waitFor({state:'hidden'});
  assert.equal(await control('roles').textContent(),'');assert.equal(await control('serialized').inputValue(),'');
 }finally{await page.close();}
}
