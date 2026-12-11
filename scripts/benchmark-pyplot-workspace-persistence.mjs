import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const engineFilter=process.env.PYPLOT_PERSISTENCE_ENGINE;
const engines=[chromium,webkit].filter(engine=>!engineFilter||engine.name()===engineFilter);
if(!engines.length)throw Error('Unknown persistence benchmark engine');
const shapes=[[10000,10,1000],[50000,20,3000],[100000,20,5000],[500000,10,10000],[2500,2000,10000]];
const fixture='/scripts/pyplot-fixtures/transformation-benchmark.worker.mjs';
const output=resolve(process.env.PYPLOT_PERSISTENCE_OUT??'artifacts/pyplot-benchmarks/workspace-persistence.json');
const report={revision:benchmarkRevision(),platform:process.platform,node:process.version,engines:[]};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/')return res.end('<title>Workspace persistence benchmark</title>');
 if(path!==fixture&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path))return res.writeHead(404).end();
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve('.'+path)));}
 catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));

async function pss(root){
 if(process.platform!=='linux')return null;
 const children=await Promise.all((await readdir('/proc')).filter(id=>/^\d+$/.test(id)).map(async id=>{
  try{const stat=await readFile('/proc/'+id+'/stat','utf8');return [Number(id),Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])];}
  catch{return null;}
 }));
 const tree=new Set([root]);
 for(let size;size!==tree.size;){size=tree.size;for(const child of children)if(child&&tree.has(child[1]))tree.add(child[0]);}
 let bytes=0;
 for(const pid of tree)try{
  const text=await readFile('/proc/'+pid+'/smaps_rollup','utf8'),match=/^Pss:\s+(\d+) kB/m.exec(text);
  if(match)bytes+=Number(match[1])*1024;
 }catch{}
 return bytes||null;
}

try{
 for(const engine of engines){
  const host=process.platform==='linux'?await engine.launchServer():null;
  const pid=host?.process().pid;
  const browser=host?await engine.connect(host.wsEndpoint()):await engine.launch();
  const cases=[];report.engines.push({name:engine.name(),version:browser.version(),cases});
  try{
   for(const [shape,[rows,columns,budgetMs]] of shapes.entries()){
    const page=await browser.newPage();
    let sampler,pending=null;
    try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     const emptyPss=await pss(pid);
     await page.evaluate(async({fixture,shape})=>{
      const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
      const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
      window.persistBench={client,dataset:await client.request('seed',{shape})};
     },{fixture,shape});
     const seededPss=await pss(pid);let peakPss=seededPss??0,memorySamples=0;
     sampler=setInterval(()=>{
      if(!pending)pending=pss(pid).then(value=>{if(value!==null){peakPss=Math.max(peakPss,value);memorySamples++;}}).finally(()=>{pending=null;});
     },100);
     const result=await page.evaluate(async()=>{
      const {client,dataset}=window.persistBench;
      const workspaceOwner='benchmark-owner-'+crypto.randomUUID();
      const call=(action,args={},opts={})=>client.request('workspacePersistence',{action,...args},{workspaceOwner,...opts});
      const configuration={explorer:{datasetPin:{datasetId:dataset.id,version:1},query:{}}};
      let previous=performance.now(),maximumGap=0,saved;
      const timer=setInterval(()=>{const now=performance.now();maximumGap=Math.max(maximumGap,now-previous);previous=now;},10);
      const trials=[];
      try{
       for(let trial=0;trial<3;trial++){
        await call('localEnable',{consent:true});
        const start=performance.now();
        saved=await call('localSave',{name:'Benchmark workspace',...(saved?{id:saved.workspace.id}:{}),
         expectedRevision:saved?.revision.id??null,requestId:crypto.randomUUID(),configuration});
        const saveMs=performance.now()-start;
        await call('new',{confirmed:true});
        const restoring=performance.now(),restored=await call('localRestore',{id:saved.workspace.id,confirmed:true});
        const restoreMs=performance.now()-restoring;
        if(restored.activePin?.datasetId!==dataset.id||restored.datasets[0]?.rowCount!==dataset.rowCount)
         throw Error('Exact restored identity or dimensions disagree');
        const roundTrip=await client.request('range',{datasetId:dataset.id,version:1,offset:dataset.rowCount-1,limit:1,
         columnIds:[dataset.columns.at(-1).id]});
        if(roundTrip.columns[0].values[0]!==dataset.rowCount-1+(dataset.columnCount-1)/4)
         throw Error('Exact final-cell observation disagrees');
        trials.push({trial,saveMs,restoreMs,archiveBytes:saved.revision.byteLength,retainedBytes:saved.workspace.retainedBytes});
       }
       await call('localEnable',{consent:true});
       const abort=new AbortController();let cancelledAt;
       const cancelled=await call('localSave',{name:'Cancel probe',expectedRevision:null,requestId:crypto.randomUUID(),configuration},
        {signal:abort.signal,onProgress:()=>{if(cancelledAt===undefined){cancelledAt=performance.now();abort.abort();}}}).then(()=>null,error=>error.code);
       const cancellationMs=performance.now()-cancelledAt;
       if(cancelled!=='ABORTED'||(await call('localList')).length!==1)throw Error('Cancelled save published a new workspace');
       await call('localRemove',{id:saved.workspace.id,expectedRevision:saved.revision.id,confirmed:true});
       if((await call('localList')).length)throw Error('Local workspace retained after deletion');
       return {trials,maximumGap,cancellationMs,cancelled};
      }finally{clearInterval(timer);}
     });
     clearInterval(sampler);await pending;
     await page.evaluate(()=>window.persistBench.client.close());
     await page.requestGC();const afterClosePss=await pss(pid);
     cases.push({rows,columns,budgetMs,...result,emptyPss,seededPss,peakPss:peakPss||null,afterClosePss,memorySamples});
     assert.ok(result.maximumGap<1000&&result.cancellationMs<2000);
     for(const t of result.trials)assert.ok(Math.max(t.saveMs,t.restoreMs)<=budgetMs,'Local persistence exceeded its shape budget');
     console.log(engine.name(),rows,columns,JSON.stringify(result));
    }finally{clearInterval(sampler);await pending;await page.close();}
   }
  }finally{await browser.close();await host?.close();}
 }
}finally{
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
