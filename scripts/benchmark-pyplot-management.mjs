import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const root=process.cwd();
const output=resolve(process.env.PYPLOT_MANAGEMENT_OUT??'artifacts/pyplot-benchmarks/management.json');
const fixture='/scripts/pyplot-fixtures/validation-benchmark.worker.mjs';
const report={revision:benchmarkRevision(),platform:process.platform,
 memory:'Linux sampled process-tree PSS; storage accounting is reported separately',engines:[]};
const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 try{
  if(path==='/'){
   const html=await readFile(resolve(root,'pyplot/index.html'),'utf8');
   res.setHeader('Content-Type','text/html');
   res.end(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));
  }else if(path===fixture||/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+\.mjs$/.test(path)){
   res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'.'+path)));
  }else res.writeHead(404).end();
 }catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));

async function pss(rootPid){
 if(process.platform!=='linux')return null;
 const ids=(await readdir('/proc')).filter(id=>/^\d+$/.test(id));
 const relations=await Promise.all(ids.map(async id=>{
  try{const stat=await readFile('/proc/'+id+'/stat','utf8');return [Number(id),Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])];}
  catch{return null;}
 }));
 const tree=new Set([rootPid]);
 for(let size;size!==tree.size;){
  size=tree.size;
  for(const link of relations)if(link&&tree.has(link[1]))tree.add(link[0]);
 }
 let bytes=0;
 for(const pid of tree)try{
  const result=/^Pss:\s+(\d+) kB/m.exec(await readFile('/proc/'+pid+'/smaps_rollup','utf8'));
  if(result)bytes+=Number(result[1])*1024;
 }catch{}
 return bytes||null;
}

try{
 for(const engine of [chromium,webkit]){
  const boundary=await engine.launchServer({headless:true});
  try{
   const browser=await engine.connect(boundary.wsEndpoint());
   const cases=[];
   report.engines.push({name:engine.name(),version:browser.version(),cases});
   for(const [shape,[rows,columns]] of shapes.entries()){
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port);
    const pid=boundary.process().pid,emptyPss=await pss(pid);
    await page.evaluate(async({fixture,shape})=>{
     const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
     const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
     const source=await client.request('seed',{shape});
     const target=await client.request('register',{input:{name:'Previous specification',source:{kind:'sample'},
      columns:[{name:'Criterion',type:'text'}],rows:[]}});
     window.managerBench={client,source,target};
    },{fixture,shape});
    await page.requestGC();
    const seededPss=await pss(pid);
    let peakPss=seededPss,sampleCount=seededPss===null?0:1,pending;
    const sampler=setInterval(()=>{
     if(pending)return;
     pending=pss(pid).then(value=>{if(value!==null){peakPss=Math.max(peakPss??0,value);sampleCount++;}})
      .finally(()=>{pending=null;});
    },50);
    let result;
    try{
     result=await page.evaluate(async()=>{
      const {client,source,target}=window.managerBench;
      const call=(action,args={},options)=>client.request('manageDatasets',{action,...args},options);
      const sourcePin={id:source.id,version:1},targetPin={id:target.id,version:1};
      const trials=[];
      let prior=performance.now(),maxGap=0,maxBytes=0;
      const timer=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-prior);prior=now;},10);
      const size=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
      try{
       const before=(await call('list')).resources;
       for(let i=0;i<3;i++){
        const times={};
        const measure=async(action,args)=>{
         const start=performance.now(),value=await call(action,args);
         times[action]=Math.max(times[action]??0,performance.now()-start);
         maxBytes=Math.max(maxBytes,size(value));
         return value;
        };
        await measure('list');
        await measure('select',{pin:sourcePin});
        await measure('select',{pin:targetPin});
        await measure('select',{pin:sourcePin});
        await measure('details',{pin:sourcePin});
        const {dataset:copy}=await measure('duplicate',{pin:sourcePin,expectedVersion:1,
         name:'Shared copy',requestKey:'management_duplicate_'+i});
        const afterCopy=(await measure('list')).resources;
        if(afterCopy.trackedBytes!==before.trackedBytes||afterCopy.logicalCells!==2*before.logicalCells)
         throw Error('Shared-copy resource accounting changed');
        const {dataset:renamed}=await measure('rename',{pin:{id:copy.id,version:1},name:'Independent revision'});
        const pin={id:copy.id,version:renamed.version};
        const details=await measure('details',{pin});
        if(details.history.total!==2||details.lineage.source.id!==source.id)throw Error('History or lineage mismatch');
        const blocked=await measure('deletePreview',{pin:sourcePin});
        if(blocked.canDelete)throw Error('Source with a dependent copy could be deleted');
        await measure('delete',{pin,confirmed:true});
        const preview=await measure('replacementPreview',{pin:targetPin,source:sourcePin});
        if(!preview.requiresNewIds)throw Error('Replacement identity contract missing');
        const {dataset:successor}=await measure('replace',{pin:targetPin,source:sourcePin,name:'Linked successor',
         requestKey:'management_replacement_'+i,confirmed:true});
        await measure('deletePreview',{pin:{id:successor.id,version:1}});
        await measure('delete',{pin:{id:successor.id,version:1},confirmed:true});
        const afterCycle=(await measure('list')).resources;
        if(afterCycle.trackedBytes!==before.trackedBytes||afterCycle.logicalCells!==before.logicalCells)
         throw Error('Retained registry accounting after lifecycle');
        trials.push(times);
       }
       const controller=new AbortController();
       const start=performance.now();
       const pending=call('details',{pin:sourcePin},{signal:controller.signal});
       controller.abort();
       const cancelCode=await pending.then(()=>null,error=>error.code);
       const cancelMs=performance.now()-start;
       await call('select',{pin:sourcePin});
       const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');
       document.getElementById('pyplot-member').hidden=false;
       const uiStart=performance.now();
       const view=createManagedDatasetViews({document,request:(...args)=>client.request(...args)});
       view.show('ready');
       const managerMs=await new Promise((done,reject)=>{
        const observer=new MutationObserver(()=>{
         if(document.getElementById('pe-caption').textContent.includes('of '+source.rowCount)){
          clearTimeout(timeout);observer.disconnect();done(performance.now()-uiStart);
         }
        });
        const timeout=setTimeout(()=>{observer.disconnect();reject(Error('Manager did not initialize'));},5000);
        observer.observe(document.getElementById('pe-caption'),{childList:true,subtree:true});
       });
        await view.show('closed');
       await call('delete',{pin:sourcePin,confirmed:true});await call('delete',{pin:targetPin,confirmed:true});
       return {before,trials,after:(await call('list')).resources,maxGap,maxBytes,cancelCode,cancelMs,managerMs};
      }finally{clearInterval(timer);}
     });
    }finally{clearInterval(sampler);await pending;}
    await page.requestGC();
    const afterDeletionPss=await pss(pid);
    await page.evaluate(()=>window.managerBench.client.close());
    await page.close();
    const entry={rows,columns,...result,emptyPss,seededPss,peakPss,afterDeletionPss,sampleCount};
    cases.push(entry);console.log(engine.name(),JSON.stringify(entry));
    assert.equal(result.cancelCode,'ABORTED');
    assert.deepEqual(result.after,{datasets:0,logicalCells:0,chargedStringUnits:0,metadataUnits:0,trackedBytes:0});
    assert.ok(result.maxGap<1000&&result.cancelMs<1000&&result.managerMs<5000&&result.maxBytes<256*1024);
    assert.ok(result.trials.every(trial=>Object.values(trial).every(ms=>ms<1000)));
   }
   await browser.close();
  }finally{await boundary.close();}
 }
}finally{
 await mkdir(dirname(output),{recursive:true});
 await writeFile(output,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
