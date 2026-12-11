import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';
import {cloudAccounts,cloudRpc,createIsolatedCloudDatabase,createWorkspaceFixture,isolatedCloudPublisher} from './pyplot-fixtures/workspace-cloud-database.mjs';

const archives=new Map(await Promise.all([['/fixture-first','Initial observations'],['/fixture-next','New observations']].map(async([path,name])=>{
 const {blob}=await createWorkspaceFixture(name,40000);
 return [path,Buffer.from(await blob.arrayBuffer())];
})));
const db=await createIsolatedCloudDatabase();
const report={revision:benchmarkRevision(),engine:'PostgreSQL in PGlite',database:(await db.query('select version()')).rows[0].version,
 gateway:'Loopback synthetic identity bridge',engines:[]};
const routes=new Map([
 ['/workspace-cloud-storage.mjs','../pyplot/core/workspace-cloud-storage.mjs'],
 ['/workspace-cloud-limits.mjs','../pyplot/core/workspace-cloud-limits.mjs'],
 ['/data-error.mjs','../pyplot/core/data-error.mjs'],
 ['/workspace-portable.mjs','../pyplot/core/workspace-portable.mjs'],
 ['/ingest/yield-to-event-loop.mjs','../pyplot/core/ingest/yield-to-event-loop.mjs']
]);
let queue=Promise.resolve();
const publishPath='/.netlify/functions/pyplot-workspace-publish';
const publisher=isolatedCloudPublisher(db);
function dropReply(res){
 res.writeHead(200,{'content-type':'application/json','content-length':128});
 res.flushHeaders();res.write('{"data":',()=>res.destroy());
}
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://127.0.0.1').pathname;
 try{
  if(path==='/'&&req.method==='GET'){
   res.setHeader('content-type','text/html');res.end('<title>PyPlot cloud storage qualification</title>');return;
  }
  if(archives.has(path)&&req.method==='GET'){
   res.setHeader('content-type','application/vnd.pyplot.workspace');res.end(archives.get(path));return;
  }
  if(routes.has(path)&&req.method==='GET'){
   res.setHeader('content-type','application/javascript');
   res.end(await readFile(new URL(routes.get(path),import.meta.url)));return;
  }
  if(![publishPath,'/rpc'].includes(path)||req.method!=='POST'){res.writeHead(404).end();return;}
  let body='';
  for await(const part of req){body+=part;if(body.length>550000){res.writeHead(413).end();return;}}
  if(path===publishPath){
   const task=queue.then(()=>publisher(new Request('http://localhost'+path,{method:'POST',headers:req.headers,body})));
   queue=task.catch(()=>{});
   const response=await task;
   if(req.headers['x-pyplot-drop-reply']==='commit'){dropReply(res);return;}
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return;
  }
  const {operation,input}=JSON.parse(body),fixture=req.headers['x-pyplot-fixture-user'];
  const actor=typeof fixture==='string'&&Object.hasOwn(cloudAccounts,fixture)?cloudAccounts[fixture]:null;
  const task=queue.then(()=>cloudRpc(db,actor,operation,input,actor?'authenticated':'anon'));
  queue=task.catch(()=>{});
  const data=await task;
  if(['append','read','commit'].includes(operation)&&req.headers['x-pyplot-drop-reply']===operation){
   dropReply(res);return;
  }
  res.setHeader('content-type','application/json');res.end(JSON.stringify({data,error:null,status:200}));
 }catch(error){
  res.setHeader('content-type','application/json');
  const status=error.code==='42501'?403:400;
  res.writeHead(status).end(JSON.stringify({data:null,error:{code:error.code??'TEST_BRIDGE_ERROR'},status}));
 }
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const address='http://127.0.0.1:'+server.address().port;
try{
 for(const browserType of [chromium,webkit]){
  const browser=await browserType.launch();
  try{
   const page=await browser.newPage();
   await page.goto(address);
   await db.exec('update pyplot_workspace_private.activation set enabled=false');
   const early=await page.evaluate(async()=>{
    const {createWorkspaceCloudStorage}=await import('/workspace-cloud-storage.mjs');
    let count=0;
    const client={rpc(_name,body){count++;return fetch('/rpc',{method:'POST',headers:{
     'content-type':'application/json','x-pyplot-fixture-user':'owner'
    },body:JSON.stringify(body)}).then(result=>result.json());}};
    const config={client,isCurrent:()=>true,hasCloudConsent:()=>true};
    const code=async action=>action().catch(error=>error.code);
    return {clientGate:await code(()=>createWorkspaceCloudStorage(config).list()),countBefore:count,
     databaseGate:await code(()=>createWorkspaceCloudStorage({...config,enabled:true}).list()),countAfter:count};
   });
   assert.deepEqual(early,{clientGate:'CLOUD_PERSISTENCE_DISABLED',countBefore:0,databaseGate:'CLOUD_PERSISTENCE_DISABLED',countAfter:1});
   await db.exec('update pyplot_workspace_private.activation set enabled=true');
   const outcome=await page.evaluate(async()=>{
    const {createWorkspaceCloudStorage,createWorkspaceCloudPublisher,CLOUD_WORKSPACE_CHUNK_BYTES}=await import('/workspace-cloud-storage.mjs');
    const {deserializeWorkspace}=await import('/workspace-portable.mjs');
    let consent=false,interruption='',requests=0;
    const client=context=>({rpc(_name,body){
     requests++;
     return {then(done,reject){return this.abortSignal().then(done,reject);},async abortSignal(signal){
      const headers={'content-type':'application/json','x-pyplot-fixture-user':context};
      if(interruption==='before-append'&&body.operation==='append'){
       interruption='';throw new TypeError('Synthetic disconnect before append');
      }
      if(interruption===body.operation){headers['x-pyplot-drop-reply']=interruption;interruption='';}
      return (await fetch('/rpc',{method:'POST',headers,body:JSON.stringify(body),signal})).json();
     }};
    }});
    const storage=context=>createWorkspaceCloudStorage({client:client(context),isCurrent:()=>true,enabled:true,hasCloudConsent:()=>consent,
     publish:createWorkspaceCloudPublisher({getAccessToken:()=> 'local.'+context+'.token',request:(url,init)=>{
      requests++;
      if(interruption==='commit'){init.headers['x-pyplot-drop-reply']='commit';interruption='';}
      return fetch(url,init);
     }})});
    const owner=storage('owner'),other=storage('other'),anonymous=storage('anonymous'),premium=storage('premium'),expired=storage('expired');
    const workspaceId=crypto.randomUUID(),a=crypto.randomUUID(),b=crypto.randomUUID(),c=crypto.randomUUID(),d=crypto.randomUUID();
    const fetchArchive=async path=>{
     const response=await fetch(path);if(!response.ok)throw Error('Workspace archive unavailable');
     return {blob:await response.blob()};
    };
    const first=await fetchArchive('/fixture-first'),second=await fetchArchive('/fixture-next');
    const args=(transactionId,expectedRevision,snapshot)=>({workspaceId,name:'Cloud fixture',blob:snapshot.blob,expectedRevision,transactionId});
    const code=async action=>action().then(()=>null,error=>error.code);
    const readFault=(snapshot,readNumber,interrupt)=>{
     const blob=snapshot.blob.slice(),slice=blob.slice.bind(blob);
     let reads=0;
     blob.slice=(...bounds)=>{
      const part=slice(...bounds);
      if(++reads===readNumber){
       const read=part.arrayBuffer.bind(part);
       part.arrayBuffer=async()=>{interrupt();return read();};
      }
      return part;
     };
     return {blob};
    };
    const unreadable=()=>{throw new DOMException('Synthetic unavailable Blob slice','NotReadableError');};
    const before=requests;
    const noConsent=await code(()=>owner.save(args(a,null,first)));
    const consentNetworkCalls=requests-before;
    consent=true;
    const beforeDigest=requests;
    const digestFailure=await owner.save(args(a,null,readFault(first,1,unreadable)))
     .then(()=>null,error=>error.code==='CLOUD_TRANSPORT_UNAVAILABLE'&&error.transactionId===a);
    const digestNetworkCalls=requests-beforeDigest;
    const base=await owner.save(args(a,null,first));
    const received=await owner.read(workspaceId);
    const decoded=await deserializeWorkspace(received.blob);
    const exact=new Uint8Array(await first.blob.arrayBuffer()),restored=new Uint8Array(await received.blob.arrayBuffer());
    const identical=decoded.datasetGraph.datasets[0].versions[0].meta.rowCount===40000&&
     exact.length===restored.length&&exact.every((value,i)=>value===restored[i]);
    const otherRead=await code(()=>other.read(workspaceId));
    const otherDelete=(await other.delete(workspaceId,base.revision));
    const otherListing=(await other.list()).length;
    const anonymousDenial=await code(()=>anonymous.list()),premiumDenial=await code(()=>premium.list()),expiredDenial=await code(()=>expired.list());

    interruption='before-append';
    const beforeAppend=await code(()=>owner.save(args(b,base.revision,second)));
    const parts=Math.ceil(second.blob.size/CLOUD_WORKSPACE_CHUNK_BYTES);
    const multipartReadFailure=await owner.save(args(b,base.revision,readFault(second,parts+2,unreadable)))
     .then(()=>null,error=>error.code==='CLOUD_TRANSPORT_UNAVAILABLE'&&error.transactionId===b);
    interruption='append';
    const uploadInterrupted=await code(()=>owner.save(args(b,base.revision,second)));
    const afterUpload=(await owner.describe(workspaceId)).revision===base.revision;
    const stagedHidden=await code(()=>owner.describe(workspaceId,{revision:b}));
    const retry=await owner.save(args(b,base.revision,second));
    const retrySame=(await owner.save(args(b,base.revision,second))).revision===retry.revision&&retry.revision===b;
    const conflict=await code(()=>owner.save(args(c,base.revision,first)));
    interruption='read';
    const downloadInterrupted=await code(()=>owner.read(workspaceId));
    const afterDownload=(await owner.describe(workspaceId)).revision===retry.revision;
    const cancelled=new AbortController();
    const cancelCode=await code(()=>owner.save(args(c,b,readFault(second,parts+2,()=>cancelled.abort())),{signal:cancelled.signal}));
    const afterCancel=(await owner.describe(workspaceId)).revision===retry.revision;
    const cancelStage=await code(()=>owner.describe(workspaceId,{revision:c}));
    interruption='commit';
    const lostReceipt=await code(()=>owner.save(args(d,b,first)));
    const recovered=await owner.save(args(d,b,first));
    const recoveredCommit=recovered.revision===d&&recovered.parentRevision===b;
    const prior=(await owner.read(workspaceId,{revision:base.revision})).revision===base.revision;
    const deletion=await owner.delete(workspaceId,recovered.revision);
    const gone=(await owner.list()).every(entry=>entry.workspaceId!==workspaceId);
    return {scope:'browser adapter and real database; test gateway injects account claims',bytes:received.bytes,identical,noConsent,consentNetworkCalls,
     digestFailure,digestNetworkCalls,beforeAppend,multipartReadFailure,
     otherRead,otherDelete,otherListing,anonymousDenial,premiumDenial,expiredDenial,uploadInterrupted,afterUpload,stagedHidden,retrySame,
     conflict,downloadInterrupted,afterDownload,cancelCode,afterCancel,cancelStage,lostReceipt,recoveredCommit,prior,deletion,gone};
   });
   const {bytes,scope,...checks}=outcome;
   assert.ok(bytes>262144);
   assert.deepEqual(checks,{identical:true,noConsent:'CLOUD_CONSENT_REQUIRED',consentNetworkCalls:0,
    digestFailure:true,digestNetworkCalls:0,beforeAppend:'CLOUD_TRANSPORT_UNAVAILABLE',multipartReadFailure:true,otherRead:'WORKSPACE_NOT_FOUND',
    otherDelete:'not-found',otherListing:0,anonymousDenial:'ACCESS_DENIED',premiumDenial:'ACCESS_DENIED',expiredDenial:'ACCESS_DENIED',
    uploadInterrupted:'CLOUD_TRANSPORT_UNAVAILABLE',afterUpload:true,stagedHidden:'WORKSPACE_NOT_FOUND',retrySame:true,
    conflict:'WORKSPACE_CONFLICT',downloadInterrupted:'CLOUD_TRANSPORT_UNAVAILABLE',afterDownload:true,cancelCode:'ABORTED',afterCancel:true,
    cancelStage:'WORKSPACE_NOT_FOUND',lostReceipt:'CLOUD_TRANSPORT_UNAVAILABLE',recoveredCommit:true,prior:true,deletion:'deleted',gone:true});
   report.engines.push({name:browserType.name(),version:browser.version(),...outcome});
   console.log(browserType.name()+': isolated cloud PostgreSQL and browser lifecycle passed');
  }finally{await browser.close();}
 }
}finally{
 server.closeAllConnections();
 await new Promise(done=>server.close(done));
 await db.close();
 const destination=resolve(process.env.PYPLOT_WORKSPACE_CLOUD_OUT??'artifacts/pyplot-benchmarks/workspace-cloud.json');
 await mkdir(dirname(destination),{recursive:true});
 await writeFile(destination,JSON.stringify(report,null,2)+'\n');
}
