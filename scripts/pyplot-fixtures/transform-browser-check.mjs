import assert from 'node:assert/strict';

export async function checkTransformations(browser,address,errors){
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
   let binding,role='administrator',next=null;
   const user={id:'transformation-browser-admin'};
   const views=createManagedDatasetViews({document,request:(operation,args,opts)=>binding.request(operation,args,
    operation==='transform'&&args.action==='preview'&&next?{...opts,onProgress(done,total){
     opts?.onProgress?.(done,total);
     const action=next;next=null;
     if(action==='cancel')document.getElementById('tr-cancel').click();
     if(action==='revoke'){role='premium';window.dispatchEvent(new Event('focus'));}
    }}:opts)});
   const session=new WorkspaceSession({verify:async()=>({data:role}),onState:state=>{
    document.getElementById('pyplot-member').hidden=state!=='ready';views.show(state);
   }});
   binding=bindWorkspace({auth:{getUser:()=>user,onChange:fn=>fn(user)},session,document,window,intervalMs:600000});
   window.transformBrowserTest={api:views.api,interrupt:action=>{next=action;}};
  });
  const panel=page.locator('#pp-transformation'),control=id=>panel.locator('#tr-'+id);
  const status=pattern=>page.waitForFunction(value=>document.getElementById('tr-status').textContent.includes(value),pattern);
  const source=await page.evaluate(()=>window.transformBrowserTest.api.register({
   name:'Preparation fixture',source:{kind:'sample'},columns:[{name:'Measurement',type:'number'},
    {name:'Laboratory',type:'text'}],rows:[[0,'Central'],[2,'<img onerror=x>'],[8,'West'],['<0.1','East'],[null,'Central']]
  },{registrationKey:'transform_browser_fixture_1'}));
  await page.waitForFunction(()=>document.getElementById('tr-context').textContent.includes('Preparation fixture · v1'));
  await status('Choose a transformation');
  await control('operation').selectOption('filter');
  await control('param-columnId').selectOption(source.columns[0].id);
  await control('param-operator').selectOption('gt');
  await control('param-value').fill('1');
  await control('name').fill('Retained measurements');
  await control('preview').focus();
  await page.keyboard.press('Enter');
  await status('Review the preview');
  const result=control('result');
  assert.match(await result.getByRole('table',{name:'Derived observations',exact:true}).textContent(),/West/);
  assert.equal(await result.locator('img').count(),0);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'tr-preview');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth),true);
  await control('commit').click();
  await page.waitForFunction(()=>document.getElementById('tr-context').textContent.includes('Retained measurements'));
  const derived=await page.evaluate(()=>window.transformBrowserTest.api.manageDatasets({action:'list'}));
  assert.equal(derived.datasets.length,2);assert.equal(derived.datasets.find(d=>d.id===source.id).rowCount,5);
  await control('history').click();
  await status('Transformation history loaded');
  await result.getByRole('button',{name:'Preview this recipe again',exact:true}).click();
  await status('Review this replay');
  assert.match(await result.getByRole('table',{name:'Derived observations',exact:true}).textContent(),/West/);
  await control('history').click();await status('Transformation history loaded');
  await result.getByRole('button',{name:'Return to Preparation fixture · v1',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('tr-context').textContent.includes('Preparation fixture · v1'));
  const journeys=await page.evaluate(async()=>{
   const api=window.transformBrowserTest.api;
   const register=(name,columns,rows)=>api.register({name,source:{kind:'sample'},columns,rows},{registrationKey:'fixture_'+crypto.randomUUID()});
   const pin=d=>({datasetId:d.id,version:d.version}),run=args=>api.transform(args);
   const cols=[{name:'Key',type:'text'},{name:'X',type:'number'},{name:'Y',type:'number'}];
   const a=await register('Wide source',cols,[['A',2,5],['B',4,7],['C',null,9]]);
   const b=await register('Matched source',cols,[['B',8,10],['D',9,11]]);
   const [key,x,y]=a.columns.map(c=>c.id),secondaryKey=b.columns[0].id;
   const derived=[];
   function spec(operation,parameters,sources=[a]){
    return {schemaVersion:1,operation,parameters,sourcePins:sources.map(pin),output:{name:'Fixture '+operation}};
   }
   async function perform(specification){
    const preview=await run({action:'preview',specification}),result=await run({action:'execute',token:preview.token,
     confirmed:true,acceptExpansion:true,requestKey:'browser_'+crypto.randomUUID()});
    derived.push(result.outputPin);
    return {preview,result,dataset:await api.metadata(result.outputPin)};
   }
   const sorted=await perform(spec('sort',{keys:[{columnId:y,direction:'desc'},{columnId:key}]}));
   const col=columnId=>({type:'column',columnId}),constant=value=>({type:'literal',value});
   const expression=(name,args)=>({type:'call',name,args});
   const invalid=await run({action:'preview',specification:spec('calculate',{outputName:'Invalid',expression:expression('divide',[col(x),constant(0)])})})
    .then(()=>null,error=>error.code);
   const calculation=await perform(spec('calculate',{outputName:'Revenue',expression:expression('add',[col(x),col(y)])}));
   const imputed=await perform(spec('impute',{columnId:x,outputName:'Filled',indicator:'Was imputed',method:'mean'}));
   const standardized=await perform(spec('math',{columnId:x,outputName:'Scaled',method:'sampleZ'}));
   const profile=await api.statisticalProfile({...pin(standardized.dataset),columnIds:[standardized.dataset.columns[3].id]});
   const stacked=await perform(spec('stack',{valueIds:[x,y],idIds:[key],valueName:'Value',labelName:'Variable'}));
   const [id,label,value]=stacked.dataset.columns.map(c=>c.id);
   const unstacked=await perform(spec('unstack',{idIds:[id],keyId:label,valueId:value},[stacked.dataset]));
   const joined=await perform(spec('join',{leftKeys:[key],rightKeys:[secondaryKey],kind:'full'},[a,b]));
   const appended=await perform(spec('append',{by:'name'},[a,b]));
   const grouped=await perform(spec('aggregate',{groupIds:[key],metrics:[{columnId:y,method:'sum',name:'Total'}]}));
   const repeated=await register('Amplification fixture',cols,Array.from({length:1000},()=>['A',1,2]));
   const rid=repeated.columns[0].id;
   const over=await run({action:'preview',specification:spec('join',{leftKeys:[rid],rightKeys:[rid]},[repeated,repeated])}).then(()=>null,e=>e.code);
   const lineage=await run({action:'lineage',pin:joined.result.outputPin,row:1});
   const protectedParent=await api.delete(b.id,1).then(()=>null,e=>e.code);
   const original=await api.range({...pin(a),limit:5});
   for(const result of derived.reverse())await api.delete(result.datasetId,result.version);
   for(const source of [repeated,b,a])await api.delete(source.id,source.version);
   return {sorted:sorted.preview.resultRows.map(r=>r[0]),invalid,calculated:calculation.preview.resultRows[0][3],
    imputed:imputed.preview.resultRows[2].slice(-2),mean:profile.columns[0].profile.metrics.mean.value,
    unstacked:unstacked.preview.resultRows,join:joined.result.output.rows,append:appended.result.output.rows,
    grouped:grouped.preview.resultRows,over,protectedParent,parents:lineage.sources.length,original:original.columns[1].values};
  });
  assert.deepEqual(journeys,{sorted:['C','B','A'],invalid:'TRANSFORMATION_DOMAIN',calculated:7,imputed:[3,true],mean:0,
   unstacked:[['A',2,5],['B',4,7],['C',null,9]],join:4,append:5,grouped:[['A',5],['B',7],['C',9]],
   over:'DATASET_LIMIT',protectedParent:'DEPENDENT_DATASETS',parents:2,original:[2,4,null]});
  await page.evaluate(id=>window.transformBrowserTest.api.manageDatasets({action:'select',pin:{id,version:1}}),source.id);
  await page.waitForFunction(()=>document.getElementById('tr-context').textContent.includes('Preparation fixture · v1'));
  await control('operation').selectOption('join');
  await control('version').fill('0');
  await control('operation').selectOption('filter');
  assert.equal(await control('version').isDisabled(),true);
  await control('operation').selectOption('filter');
  await control('param-columnId').selectOption(source.columns[0].id);
  await control('param-operator').selectOption('gt');
  await control('param-value').fill('1');
  await control('mode-label').click();
  await control('insert').click();
  assert.match(await control('mode-label').textContent(),/active/);
  await control('use-json').uncheck();
  await control('mode-label').click();
  await page.evaluate(()=>window.transformBrowserTest.interrupt('cancel'));
  await control('preview').click();
  await status('Transformation cancelled');
  await page.evaluate(()=>window.transformBrowserTest.interrupt('revoke'));
  await control('preview').click();
  await panel.waitFor({state:'hidden'});
  assert.equal(await result.textContent(),'');
 }finally{await page.close();}
}
