import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {asCloudAccount,cloudAccounts,cloudHistory,cloudRpc,createIsolatedCloudDatabase,isolatedCloudPublisher} from './pyplot-fixtures/workspace-cloud-database.mjs';

const db=await createIsolatedCloudDatabase();
const publisher=isolatedCloudPublisher(db);
const configPath='/pyplot/core/workspace-cloud-config.mjs';
const publishPath='/.netlify/functions/pyplot-workspace-publish';
const accounts=['owner','other','premium','nonPilot'];
const authScript=`
 const accounts=${JSON.stringify(cloudAccounts)};
 let actor=new URL(location.href).searchParams.get('actor') || 'owner';
 let listeners=[];
 window.changeWorkspaceFixtureAccount=next=>{actor=next;for(const listener of listeners)listener(window.UpskillAuth.getUser());};
 const client={auth:{getSession:async()=>({data:{session:actor?{access_token:'local.'+actor+'.token',user:{id:accounts[actor]}}:null}})},
  rpc(name,args){
   const current=actor;
   const abortSignal=signal=>fetch('/fixture/rpc',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({actor:current,name,args}),signal}).then(response=>response.json());
   return {abortSignal,then(resolve,reject){return abortSignal().then(resolve,reject);}};
  }};
 window.UpskillAuth={isConfigured:()=>true,getClient:()=>client,getUser:()=>actor?{id:accounts[actor]}:null,
  onChange(listener){listeners.push(listener);listener(this.getUser());}};
`;
let allowCloud=false,failAppend=false,lostCommit=false,requests=[],queue=Promise.resolve();
function enqueue(task){const scheduled=queue.then(task);queue=scheduled.catch(()=>{});return scheduled;}
const json=(res,data,status=200)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 try{
  if(req.method==='GET'){
   if(path==='/site-sections.js')return res.writeHead(200,{'Content-Type':'text/javascript'}).end(authScript);
   if(path===configPath)return res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'})
    .end(`export const CLOUD_WORKSPACES_ENABLED=${allowCloud};\n`);
   const file=path==='/pyplot/'?'pyplot/index.html':path.slice(1);
   if(!/^(?:style\.css|site-nav\.(?:css|js)|theme\.js|pyplot\/(?:core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs|index\.html|access\.js|(?:wizard|shell|application)\.css))$/.test(file))return res.writeHead(404).end();
   const data=await readFile(new URL('../'+file,import.meta.url));
   const kind=file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'text/javascript';
   return res.writeHead(200,{'Content-Type':kind,'Cache-Control':'no-store'}).end(data);
  }
  if(req.method!=='POST'||![publishPath,'/fixture/rpc'].includes(path))return res.writeHead(404).end();
  let body='';for await(const part of req){body+=part;if(body.length>550000){res.writeHead(413).end();return;}}
  if(path===publishPath){
   requests.push('publish');
   const result=await enqueue(()=>publisher(new Request('http://127.0.0.1'+path,{method:'POST',headers:req.headers,body})));
   if(lostCommit&&result.ok){lostCommit=false;return json(res,{error:'acknowledgement unavailable'},503);}
   return res.writeHead(result.status,Object.fromEntries(result.headers)).end(await result.text());
  }
  const {actor,name,args}=JSON.parse(body);
  if(!accounts.includes(actor))return json(res,{error:{code:'42501'},status:403},403);
  const user=cloudAccounts[actor];
  if(name==='current_access_level'){
   const data=await enqueue(()=>asCloudAccount(db,user,async()=>(await db.query('select public.current_access_level() as level')).rows[0].level));
   return json(res,{data,status:200});
  }
  // Nobody here has an individual PyPlot grant.
  if(name==='can_access_tool')return json(res,{data:false,status:200});
  requests.push(args.operation??'history');
  if(failAppend&&args.operation==='append'){failAppend=false;return json(res,{error:{},status:503},503);}
  const data=await enqueue(()=>name==='pyplot_workspace_cloud_history'?cloudHistory(db,user,args.workspace):cloudRpc(db,user,args.operation,args.input));
  return json(res,{data,status:200});
 }catch(error){return json(res,{error:{code:error.code??'FIXTURE_ERROR'},status:503},503);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const qualified=[];
const scratch=await realpath(tmpdir());
try{
 for(const engine of [chromium,webkit]){
  const profile=await mkdtemp(join(scratch,'pyplot-cloud-app-'));
  let context;
  try{
   let page;
   const startupErrors=[];
   const startBrowser=async()=>{
    context=await engine.launchPersistentContext(profile);
    page=context.pages()[0]??await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror',error=>startupErrors.push(error.message));
    page.on('response',response=>{
     if(response.status()>=400&&response.url().startsWith(base+'/pyplot/'))
      startupErrors.push(response.status()+' '+new URL(response.url()).pathname);
    });
   };
   await startBrowser();
   const workspace=id=>page.locator('#wp-'+id);
   const status=async(id,message)=>{
    try{await page.waitForFunction(({id,message})=>document.getElementById('wp-'+id)?.textContent.includes(message),{id,message});}
    catch(error){throw new Error(engine.name()+' expected '+message+'; reported '+await workspace(id).textContent()+
     '; workspace error '+await workspace('error').textContent()+'; requests '+requests.join(', '),{cause:error});}
   };
   const idle=()=>page.locator('#pp-workspace-persistence[aria-busy="false"]').waitFor();
   const openLibrary=async target=>{
    const openButton=target.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true});
    try{await openButton.waitFor();}
    catch(error){throw new Error(engine.name()+' workspace toolbar unavailable. '+startupErrors.slice(-12).join('; '),{cause:error});}
    await openButton.press('Enter');
    await target.locator('#pp-workspace-persistence').waitFor();
   };
   const open=async(actor='owner')=>{
    await page.goto(base+'/pyplot/?actor='+actor);
    if(actor!=='premium')await openLibrary(page);
   };
   const cloud=async()=>{await workspace('cloud-enable').click();await status('cloud-status','Cloud projects available');await idle();};
   const uploadConsent=async()=>{
    const control=workspace('cloud-consent');
    await control.waitFor();await idle();
    await control.check();
    assert.equal(await control.isChecked(),true);
   };
   const enableLocal=async()=>{
    await workspace('consent-check').check();await workspace('enable').click();
    await status('status','Browser-local saving enabled');await idle();
   };
   const cloudRow=name=>workspace('cloud-items').getByRole('listitem').filter({hasText:name});
   const openCloud=async name=>{
    await cloudRow(name).getByRole('button',{name:'Open '+name+' from cloud',exact:true}).click();
    if(await workspace('dialog-confirm').isVisible())await workspace('dialog-confirm').click();
    await status('cloud-status','Cloud project restored');await idle();
   };
   await enqueue(()=>db.exec('truncate pyplot_workspace_private.workspaces cascade; update pyplot_workspace_private.activation set enabled=false'));
   requests=[];allowCloud=false;await open();
   assert.equal(await workspace('cloud-enable').isVisible(),false);
   assert.deepEqual(requests,[]);
   allowCloud=true;await open();
   await workspace('cloud-enable').click();await status('error','Cloud projects are unavailable');await idle();
   assert.equal(await workspace('cloud').isVisible(),false);
   await enqueue(()=>db.exec('update pyplot_workspace_private.activation set enabled=true'));
   await cloud();
   assert.equal(await workspace('cloud-save').isDisabled(),true);
   await page.locator('.pp-shell-menubar summary').filter({hasText:/^Data$/}).click();
   await page.locator('.pp-shell-menubar').getByRole('link',{name:'Datasets',exact:true}).click();
   await page.locator('#dm-sample').click();await page.locator('#dm-list').waitFor();
   await page.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).click();
   await uploadConsent();
   await workspace('name').fill('Synthetic cloud workspace');
   failAppend=true;await workspace('cloud-save').click();await status('cloud-status','Cloud publication is unconfirmed');await idle();
   assert.equal((await enqueue(()=>cloudRpc(db,cloudAccounts.owner,'list'))).workspaces.length,0);
   const interruptedCalls=requests.length;
   await context.setOffline(true);await status('cloud-status','Offline. Cloud publication is unconfirmed');
   assert.equal(await workspace('cloud-retry').isDisabled(),true);
   await context.setOffline(false);await status('cloud-status','Online. Retry the pending upload');
   assert.equal(requests.length,interruptedCalls,'reconnection must not publish the pending upload automatically');
   await workspace('cloud-retry').click();await status('cloud-status','Cloud revision saved');await idle();
   const first=(await enqueue(()=>cloudRpc(db,cloudAccounts.owner,'list'))).workspaces[0];
   assert.equal(first.name,'Synthetic cloud workspace');

   // A separate browser has no session state or local copies from the first browser.
   const secondBrowser=await engine.launch();
   try{
    const secondPage=await secondBrowser.newPage();
    const secondWorkspace=id=>secondPage.locator('#wp-'+id);
    await secondPage.goto(base+'/pyplot/');
    await openLibrary(secondPage);
    await secondWorkspace('cloud-enable').click();
    await secondPage.getByRole('button',{name:'Open Synthetic cloud workspace from cloud',exact:true}).click();
    await secondWorkspace('cloud-status').getByText('Cloud project restored.').waitFor();
    await secondPage.getByRole('tab',{name:'Sample process measurements',exact:true}).waitFor();
    assert.equal(await secondWorkspace('name').inputValue(),first.name);

    await secondPage.route('**/fixture/rpc',route=>route.request().postDataJSON().name==='current_access_level'?
     route.continue():route.fulfill({status:503,json:{error:{}}}));
    await secondWorkspace('cloud-refresh').click();
    await secondWorkspace('cloud-status').getByText(/Cloud workspace request did not finish/).waitFor();
    await secondWorkspace('consent-check').check();
    await secondWorkspace('enable').click();
    await secondWorkspace('status').filter({hasText:'Browser-local saving enabled.'}).waitFor();
    await secondWorkspace('save-as').click();
    await secondWorkspace('dialog-name').fill('Pilot browser-local fallback');
    await secondWorkspace('dialog-confirm').click();
    await secondWorkspace('status').getByText('Project saved locally.',{exact:true}).waitFor();
    await secondPage.reload();
    await openLibrary(secondPage);
    await secondWorkspace('consent-check').check();
    await secondWorkspace('enable').click();
    await secondPage.getByText('Actions for Pilot browser-local fallback',{exact:true}).click();
    await secondWorkspace('rows').getByRole('button',{name:'Open',exact:true}).click();
    await secondWorkspace('status').filter({hasText:'Project restored.'}).waitFor();
    await secondPage.getByRole('tab',{name:'Sample process measurements',exact:true}).waitFor();
   }finally{await secondBrowser.close();}

   await workspace('name').fill('Synthetic cloud revision two');
   lostCommit=true;await workspace('cloud-save').click();await status('cloud-status','Cloud publication is unconfirmed');await idle();
   const second=(await enqueue(()=>cloudRpc(db,cloudAccounts.owner,'list'))).workspaces[0];
   assert.equal(second.parentRevision,first.revision);
   await workspace('cloud-retry').click();await status('cloud-status','Cloud revision saved');await idle();
   const revisions=(await enqueue(()=>cloudHistory(db,cloudAccounts.owner,first.workspaceId))).revisions;
   assert.deepEqual(revisions.map(item=>item.revision),[second.revision,first.revision]);
   await cloudRow(second.name).getByRole('button',{name:'History for '+second.name,exact:true}).click();
   await status('cloud-status','Cloud revision history loaded');await idle();
   assert.equal(await workspace('cloud-revisions').getByRole('button').count(),2);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'wp-cloud-history-title');

   await enableLocal();
   await cloudRow(second.name).getByRole('button',{name:'Copy '+second.name+' to this browser',exact:true}).click();
   await workspace('dialog-confirm').click();await status('cloud-status','Browser-local copy saved');await idle();
   const local=workspace('rows').getByRole('row').filter({hasText:second.name});
   // Tools open as floating windows (2026-12-14): bring the Workspaces window to the front.
   await page.locator('.pp-tool-window:has(#pp-workspace-persistence) .pp-tool-window-titlebar').focus();
   await local.locator('summary').click();await local.getByRole('button',{name:'Copy to cloud',exact:true}).click();
   await status('cloud-status','Cloud revision saved');await idle();
   const copied=(await enqueue(()=>cloudRpc(db,cloudAccounts.owner,'list'))).workspaces;
   assert.equal(copied.length,2);
   assert.ok(copied.some(copy=>copy.workspaceId===second.workspaceId&&copy.revision===second.revision));
   assert.ok(copied.every(copy=>copy.bytes===second.bytes&&copy.digest===second.digest));

   await open('other');await cloud();assert.equal(await cloudRow(second.name).count(),0);
   await open('nonPilot');
   await workspace('cloud-enable').click();await status('error','Cloud projects are unavailable');await idle();
   assert.equal(await workspace('cloud').isVisible(),false);
   await open('premium');
   await page.locator('#pyplot-access-status').getByText('This account does not have PyPlot access. An administrator can add it.',{exact:true}).waitFor();
   assert.equal(await page.locator('#pyplot-visitor').isVisible(),true);
   assert.equal(await page.locator('#pyplot-member').isVisible(),false);
   assert.equal(await workspace('cloud-enable').isVisible(),false);
   await open();await cloud();
   const sameName=cloudRow(second.name).first();
   await sameName.getByRole('button',{name:'Rename '+second.name+' in cloud',exact:true}).waitFor();
   await uploadConsent();
   await sameName.getByRole('button',{name:'Rename '+second.name+' in cloud',exact:true}).click();
   await workspace('dialog-name').fill('Renamed cloud workspace');await workspace('dialog-confirm').click();
   await status('cloud-status','Cloud revision saved');await idle();
   await openCloud('Renamed cloud workspace');
   assert.equal(await workspace('name').inputValue(),'Renamed cloud workspace');
   await page.getByRole('tab',{name:'Sample process measurements',exact:true}).waitFor();
   await cloudRow('Renamed cloud workspace').getByRole('button',{name:'Duplicate Renamed cloud workspace in cloud',exact:true}).click();
   const duplicate='Renamed cloud workspace copy';
   await workspace('dialog-name').fill(duplicate);await workspace('dialog-name').press('Enter');
   await status('cloud-status','Cloud revision saved');await idle();
   await cloudRow(duplicate).getByRole('button',{name:'Delete '+duplicate+' from cloud',exact:true}).click();
   await workspace('dialog-confirm').click();await status('cloud-status','Cloud project deleted');await idle();
   assert.equal(await cloudRow(duplicate).count(),0);

   const concurrent=await context.newPage();
   await concurrent.bringToFront();
   await concurrent.goto(base+'/pyplot/?actor=owner');
   await concurrent.locator('.pp-shell-toolbar').getByRole('button',{name:'Open',exact:true}).press('Enter');
   const concurrentWorkspace=concurrent.locator('#pp-workspace-persistence');
   await concurrentWorkspace.waitFor();
   const concurrentEnable=concurrentWorkspace.locator('#wp-cloud-enable');
   await concurrentEnable.waitFor();
   await concurrentEnable.press('Enter');
   await concurrentWorkspace.locator('#wp-cloud-consent').check();
   await concurrent.getByRole('button',{name:'Rename Renamed cloud workspace in cloud',exact:true}).click();
   await concurrent.locator('#wp-dialog-name').fill('Concurrent cloud head');
   await concurrent.locator('#wp-dialog-name').press('Enter');
   await concurrent.getByRole('button',{name:'Open Concurrent cloud head from cloud',exact:true}).waitFor();
   await concurrent.close();
   await workspace('name').fill('Conflicting snapshot copy');
   await workspace('cloud-save').click();await status('cloud-status','Cloud conflict detected');await idle();
   await workspace('cloud-copy').click();await status('cloud-status','Cloud revision saved');await idle();
   assert.equal(await cloudRow('Concurrent cloud head').count(),1);
   assert.equal(await cloudRow('Conflicting snapshot copy').count(),1);
   await cloudRow('Conflicting snapshot copy').getByRole('button',{name:'Delete Conflicting snapshot copy from cloud',exact:true}).click();
   await workspace('dialog-confirm').click();await status('cloud-status','Cloud project deleted');await idle();
   await status('dirty','Unsaved changes');
   await workspace('cloud-stop').click();
   assert.equal(await workspace('cloud').isVisible(),false);
   await cloud();await uploadConsent();await enableLocal();await workspace('cloud-retain').press('Space');
   assert.equal(await workspace('cloud-retain').isChecked(),true);
   await workspace('name').fill('Restart checkpoint');
   failAppend=true;await workspace('cloud-copy').click();await status('cloud-status','Cloud publication is unconfirmed');await idle();
   assert.equal(await cloudRow('Restart checkpoint').count(),0);
   await context.close();await startBrowser();
   await open('other');await cloud();await enableLocal();await workspace('cloud-recover').click();
   await status('cloud-status','There is no pending upload stored');await idle();
   await open();await cloud();await enableLocal();await workspace('cloud-recover').click();
   await status('cloud-status','Pending upload recovered');await idle();
   assert.equal(await workspace('cloud-retry').isDisabled(),true);
   assert.equal(await cloudRow('Restart checkpoint').count(),0);
   await uploadConsent();await workspace('cloud-retry').click();await status('cloud-status','Cloud revision saved');await idle();
   assert.equal(await cloudRow('Restart checkpoint').count(),1);
   await workspace('cloud-recover').click();await status('cloud-status','There is no pending upload stored');await idle();
   qualified.push(engine.name());
   console.log(engine.name()+': application cloud library, consent, retry, copies, history, restore, restart recovery and account boundaries passed');
  }finally{
   await context?.close();
   if(dirname(await realpath(profile))===scratch)await rm(profile,{recursive:true,maxRetries:3});
  }
 }
}finally{await new Promise(resolve=>server.close(resolve));await db.close();}
if(process.env.PYPLOT_PR_HEAD_SHA){
 await mkdir('artifacts/pyplot-benchmarks',{recursive:true});
 await writeFile('artifacts/pyplot-benchmarks/workspace-cloud-app.json',JSON.stringify({
  head:process.env.PYPLOT_PR_HEAD_SHA,base:process.env.PYPLOT_PR_BASE_SHA,
  engines:qualified,backend:'isolated PGlite',transport:'loopback fixture'
 },null,2)+'\n');
}
