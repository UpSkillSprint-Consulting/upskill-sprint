import assert from 'node:assert/strict';

export async function checkDatasetManager(browser,address,errors){
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.goto(address);
  await page.addStyleTag({url:'/style.css'});await page.addStyleTag({url:'/pyplot/wizard.css'});
  await page.evaluate(async()=>{
   const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
   const {bindWorkspace}=await import('/pyplot/core/workspace-binding.mjs');
   const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
   let binding,role='administrator';
   const user={id:'data-manager-admin'};
   const views=createManagedDatasetViews({document,request:(...args)=>binding.request(...args)});
   const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
    document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
   }});
   binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
   window.managerTest={api:views.api,revoke:()=>{role='premium';window.dispatchEvent(new Event('focus'));}};
  });
  const manager=page.locator('#pp-dataset-manager');
  const dialog=page.locator('#dm-dialog');
  const button=name=>manager.getByRole('button',{name,exact:true});
  const dialogButton=name=>dialog.getByRole('button',{name,exact:true});
  const act=async(id,description)=>page.waitForFunction(({id,description})=>
   document.getElementById(id).textContent.includes(description),{id,description});
  await manager.getByText('No datasets are registered in this project.').waitFor({timeout:10000}).catch(async error=>{
   throw new Error('Dataset manager did not initialize: '+(await page.locator('#dm-status').textContent())+
    ' | '+errors.join(' | '),{cause:error});
  });
  await button('Load sample dataset').focus();
  await page.keyboard.press('Enter');
  await act('dm-caption','1 of 1');
  await button('Load sample dataset').click();
  await act('dm-caption','2 of 2');
  const ids=await page.evaluate(async()=>(await window.managerTest.api.manageDatasets({action:'list'})).datasets.map(d=>d.id));
  for(const id of ids)await manager.getByRole('button',{name:new RegExp('Sample process measurements · '+id.slice(0,8))}).waitFor();
  await manager.getByLabel('Search datasets').fill('no matching dataset');
  await act('dm-caption','0 of 2');
  await manager.getByLabel('Search datasets').fill('');
  await act('pe-caption','of 4');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth),true);
  const explorer=page.locator('#pp-explorer');
  // A value that its column cannot hold keeps the cell open, and nothing else happens until it is settled.
  const cell=explorer.locator('.pp-cell-box');
  // The second sample can still be taking the place of the first, which closes a cell opened too early.
  for(let attempt=0;attempt<20&&!await cell.isVisible();attempt++){
   await page.waitForFunction(()=>document.querySelector('#pe-scroll').getAttribute('aria-busy')==='false'&&document.querySelector('#dm-details').getAttribute('aria-busy')!=='true');
   await explorer.locator('[data-pe-position="0"][data-pe-column="1"]').dblclick();
   await page.waitForTimeout(250);
  }
  await cell.fill('Unsaved shift');
  await button('Load sample dataset').click();
  await explorer.locator('.pp-cell-note').filter({hasText:'Type a number'}).waitFor();
  assert.equal(await cell.inputValue(),'Unsaved shift');
  assert.match(await page.locator('#dm-caption').textContent(),/2 of 2/);
  await cell.press('Escape');
  await manager.getByText('Dataset actions',{exact:true}).click();
  await button('Rename dataset').click();
  await dialog.getByLabel('Dataset name').fill('Quality measurements');
  await dialogButton('Save name').click();
  await act('dm-pin','v2');
  await act('pe-pin','Quality measurements · v2');
  await manager.getByText('Version history',{exact:true}).click();
  await button('Version 1').focus();
  await page.keyboard.press('Enter');
  await act('pe-pin','Historical version (read-only)');
  assert.equal(await page.locator('#pe-override').isHidden(),true);
  await button('Go to validation').click();
  await page.waitForFunction(()=>document.activeElement.id==='pv-panel'&&
   document.getElementById('pv-panel').getAttribute('aria-busy')==='false');
  const validate=page.getByRole('button',{name:'Validate dataset',exact:true});
  await validate.focus();
  await page.keyboard.press('Enter');
  await act('pv-summary','12 cells evaluated').catch(async error=>{
   const details=await page.evaluate(()=>Object.fromEntries(['pe-status','pe-pin','pv-summary','dm-status'].map(id=>
    [id,document.getElementById(id)?.textContent])));
   throw new Error('Historical dataset validation did not complete. '+JSON.stringify(details),{cause:error});
  });
  await act('dm-description','Exact validation');
  await page.waitForFunction(()=>document.getElementById('dm-details').getAttribute('aria-busy')==='false');
  await button('Duplicate selected version').focus();
  await page.keyboard.press('Enter');
  await dialog.getByLabel('Dataset name').fill('Review copy');
  await dialogButton('Create duplicate').click();
  await act('dm-pin','v1');
  await act('dm-detail-title','Review copy');
  await button('Quality measurements').click();
  await act('dm-pin','v2');
  await button('Review deletion').click();
  await act('dm-impact','Remove its dependent datasets');
  assert.equal(await dialogButton('Delete dataset and versions').isDisabled(),true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await button('Create linked replacement').click();
  await dialog.getByLabel('Registered replacement source').selectOption(ids[0]);
  await dialogButton('Review replacement').click();
  await act('dm-impact','protected from deletion');
  await dialogButton('Confirm linked replacement').click();
  await act('dm-caption','4 of 4');
  await act('dm-detail-title','replacement');
  const successor=await page.evaluate(async()=>(await window.managerTest.api.manageDatasets({action:'list'})).active);
  await page.locator('#dm-actions').evaluate(details=>details.open=true);
  await button('Review deletion').click();
  await act('dm-impact','permanent');
  await dialogButton('Delete dataset and versions').click();
  await act('dm-caption','3 of 3');
  assert.equal(await page.evaluate(async id=>(await window.managerTest.api.manageDatasets({action:'list'})).datasets.some(d=>d.id===id),successor.id),false);
  await page.evaluate(()=>{
   const buttons=[...document.querySelectorAll('#dm-rows button')];
   for(const button of [buttons[0],buttons[1],buttons[2],buttons[0]])button.click();
   window.expectedManagerPin=buttons[0].dataset.datasetId;
  });
  await page.waitForFunction(()=>document.querySelector('#dm-rows button[aria-current]')?.dataset.datasetId===window.expectedManagerPin);
  await act('dm-status','Dataset selection updated.');
  await page.evaluate(()=>window.managerTest.revoke());
  await manager.waitFor({state:'hidden'});
  assert.equal(await page.locator('#dm-rows').textContent(),'');
  assert.equal(await page.locator('#dm-detail-title').textContent(),'');
  assert.equal(await page.locator('#pe-pin').textContent(),'');
  assert.equal(await page.locator('#pv-summary').textContent(),'');
 }finally{await page.close();}
}
