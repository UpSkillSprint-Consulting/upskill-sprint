import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const fixture='/scripts/pyplot-fixtures/transformation-benchmark.worker.mjs';
const destination=resolve(process.env.PYPLOT_ANALYSIS_OUT??'artifacts/pyplot-benchmarks/analysis-data.json');
const report={revision:benchmarkRevision(),platform:process.platform,node:process.version,engines:[]};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/')return res.end('<title>Analysis Data Provider benchmark</title>');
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
 for(const engine of [chromium,webkit]){
  const host=await engine.launchServer(),pid=host.process().pid,browser=await engine.connect(host.wsEndpoint());
  const cases=[];report.engines.push({name:engine.name(),version:browser.version(),cases});
  try{
   for(const [shape,[rows,columns]] of shapes.entries()){
    const page=await browser.newPage();
    let sampler,pending=null;
    try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     const emptyPss=await pss(pid);
     await page.evaluate(async({fixture,shape})=>{
      const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
      const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
      window.analysisBenchmark={client,dataset:await client.request('seed',{shape})};
     },{fixture,shape});
     const seededPss=await pss(pid);let peakPss=seededPss??0,memorySamples=0;
     sampler=setInterval(()=>{
      if(!pending)pending=pss(pid).then(value=>{if(value!==null){peakPss=Math.max(peakPss,value);memorySamples++;}}).finally(()=>{pending=null;});
     },100);
     const result=await page.evaluate(async()=>{
      const {client,dataset}=window.analysisBenchmark,ids=dataset.columns.map(column=>column.id);
      const call=(action,args={},options)=>client.request('analysisData',{action,...args},options);
      const datasetPin={datasetId:dataset.id,version:1};
      const request=(analysisId,roles,pairing,policies,rowSelection={mode:'all'},selectionOptions,options)=>({
       providerSchemaVersion:1,selection:{schemaVersion:1,analysisSchemaVersion:1,analysisId,datasetPin,roles,pairing,policies,options:selectionOptions},
       rowSelection,output:{kind:'auto',delivery:'bounded'},options
      });
      const base=request('histogram',{measurement:[ids.at(-1)],group:[ids[1]]},undefined,undefined,{mode:'all'},undefined,
       {aggregates:[{operation:'sum',columnId:ids.at(-1)}]});
      const subset={mode:'range',offset:0,count:Math.min(dataset.rowCount,1000)};
      const pair=(x,y,mode,missingValues)=>request('scatter',{x,y,group:[ids[1]]},{mode},{missingValues},subset);
      const workloads=[
       ['fullGrouped',base],
       ['onePair',pair([ids[0]],[ids[3]],'one-to-one','pairwise-complete')],
       ['oneToMany',pair([ids[0]],[ids[3],ids[4]],'one-to-many','pairwise-complete')],
       ['listwise',pair([ids[0],ids[2]],[ids[3],ids[4]],'all-combinations','listwise-complete')],
       ['ordering',request('sequence',{measurement:[ids[5]],order:[ids[2],ids[4]]},undefined,
        {observationOrder:'column-order'},subset,{orderDirection:'desc'})],
       ['subgroup',request('subgroup',{measurement:[ids[5]],stage:[ids[1]]},undefined,undefined,
        {mode:'range',offset:0,count:60},
        {subgroupMode:'fixed',subgroupSize:10})],
       ['frequency',request('histogram',{measurement:[ids[4]],frequency:[ids[2]]},undefined,undefined,subset,undefined,
        {aggregates:[{operation:'frequency-total'},{operation:'weighted-mean',columnId:ids[4]}]})],
       ['weight',request('regression',{response:[ids[4]],continuousPredictor:[ids[5]],weight:[ids[3]]},undefined,
        undefined,subset,{weightType:'analytical'},{aggregates:[{operation:'weight-total'}]})]
      ];
      if(ids.length>=20)workloads.push(['twentyFivePairs',pair(ids.slice(2,7),ids.slice(7,12),'all-combinations','pairwise-complete')]);
      if(ids.length>=40)workloads.push(['maximumPlan',pair(ids.slice(2,18),ids.slice(18,34),'all-combinations','listwise-complete')]);
      const trials=[],encoder=new TextEncoder();let maximumPayload=0,maximumGap=0,previous=performance.now();
      const timer=setInterval(()=>{const now=performance.now();maximumGap=Math.max(maximumGap,now-previous);previous=now;},10);
      try{
       for(let trial=0;trial<3;trial++){
        for(const [name,input] of workloads){
         let start=performance.now();const planned=await call('plan',{request:input}),planMs=performance.now()-start;
         if(planned.status!=='planned')throw Error(name+' plan was invalid');
         start=performance.now();const output=await call('prepare',{request:input}),prepareMs=performance.now()-start;
         if(output.status!=='complete'||output.exactness!=='exact')throw Error(name+' was not exact');
         maximumPayload=Math.max(maximumPayload,encoder.encode(JSON.stringify(output)).byteLength);
         start=performance.now();const chunk=await call('page',{handle:output.handle,pairId:output.pairs[0]?.pairId,limit:20}),pageMs=performance.now()-start;
         if(chunk.rows.length!==20||chunk.exactness!=='exact-page')throw Error(name+' returned an incorrect first page');
         maximumPayload=Math.max(maximumPayload,encoder.encode(JSON.stringify(chunk)).byteLength);
         const resources=await call('resources');
         if(!resources.retainedBytes||resources.handles!==1)throw Error('Handle accounting disagrees with live state');
         start=performance.now();await call('release',{handle:output.handle});const releaseMs=performance.now()-start;
         trials.push({name,trial,planMs,prepareMs,pageMs,releaseMs,retainedBytes:resources.retainedBytes,pairs:output.pairs.length,
          sourceRows:output.diagnostics.sourceRows,selectedRows:output.diagnostics.selectedRows,
          eligible:output.diagnostics.outputs[0].eligible});
        }
       }
       let rejected=null;
       if(ids.length>=42){
        const input=pair(ids.slice(2,22),ids.slice(22,42),'all-combinations','pairwise-complete');
        rejected=(await call('plan',{request:input})).errors[0]?.code;
        if(rejected!=='PAIRING_LIMIT')throw Error('Excessive pair count was not rejected');
       }
       const controller=new AbortController();let cancelledAt;
       const cancelled=await call('prepare',{request:base},{signal:controller.signal,onProgress:()=>{
        cancelledAt=performance.now();controller.abort();
       }}).then(()=>null,error=>error.code);
       const cancelMs=performance.now()-cancelledAt,after=await call('resources');
       if(cancelled!=='ABORTED'||after.handles!==0||after.retainedBytes!==0)throw Error('Cancellation did not release retained state');
       return {trials,maximumPayload,maximumGap,cancelMs,cancelled,rejected,after};
      }finally{clearInterval(timer);}
     });
     clearInterval(sampler);await pending;
     await page.requestGC();const afterReleasePss=await pss(pid);
     await page.evaluate(()=>window.analysisBenchmark.client.close());
     await page.requestGC();const afterClosePss=await pss(pid);
     cases.push({rows,columns,...result,emptyPss,seededPss,peakPss:peakPss||null,afterReleasePss,afterClosePss,memorySamples});
     assert.ok(result.maximumPayload<=256*1024&&result.maximumGap<1000&&result.cancelMs<2000);
     for(const t of result.trials)assert.ok(t.planMs<1500&&t.prepareMs<15000&&t.pageMs<1500&&t.releaseMs<1500,t.name+' exceeded its budget');
     console.log(engine.name(),rows,columns,result.trials.length,Math.max(...result.trials.map(t=>t.prepareMs)),result.cancelMs);
    }finally{clearInterval(sampler);await pending;await page.close();}
   }
  }finally{await browser.close();await host.close();}
 }
}finally{
 await mkdir(dirname(destination),{recursive:true});await writeFile(destination,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
