import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {cpus,totalmem} from 'node:os';
import assert from 'node:assert/strict';
import {SIZES} from './pyplot-fixtures/benchmark-data.mjs';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';
const root=process.cwd();
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>PyPlot benchmark</title>');return;}
 if(!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path)&&!['/scripts/pyplot-fixtures/benchmark-data.mjs','/scripts/pyplot-fixtures/benchmark-transfer.mjs'].includes(path)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,'.'+path)));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const report={version:1,...benchmarkRevision(),platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,hostMemoryBytes:totalmem(),engines:[]};
const maxCells=Number(process.env.PYPLOT_BENCH_MAX_CELLS??5000000);
if(!Number.isSafeInteger(maxCells)||maxCells<1||maxCells>5000000){server.close();throw Error('Invalid cell budget');}
try{
 for(const engine of [chromium,webkit]){
  const browser=await engine.launch({headless:true});
  const result={engine:engine.name(),version:browser.version(),cases:[]};report.engines.push(result);
  try{
   for(const [rows,columns] of SIZES){
    if(rows*columns>maxCells){result.cases.push({rows,columns,status:'skipped: cell budget'});continue;}
    const page=await browser.newPage();
    try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     const data=await page.evaluate(async({rows,columns})=>{
      const {makeInput,projectionWidth}=await import('/scripts/pyplot-fixtures/benchmark-data.mjs');
      const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
      const memory=()=>performance.memory?{scope:'browser-reported JS heap; not isolated worker or process peak',usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize}:null;
      const before=memory(),t=performance.now();let input=makeInput(rows,columns);const generationMs=performance.now()-t;
      let postMs=0,progress=0,maxGap=0,last=performance.now(),cancelAt=null,abortOnProgress=null;
      const timer=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now;},10);
      const client=new DatasetWorkerClient({workerFactory:()=>{
       const w=new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'}),post=w.postMessage.bind(w);
       w.postMessage=(...args)=>{const start=performance.now();post(...args);if(args[0]?.operation==='register')postMs=performance.now()-start;};
       w.addEventListener('message',({data:m})=>{if(m.kind==='progress'){progress++;if(abortOnProgress){const c=abortOnProgress;abortOnProgress=null;cancelAt=performance.now();c.abort();}}});return w;
      }});
      try{
       const start=performance.now(),d=await client.request('register',{input,registrationKey:'benchmark_original_01'}),registrationMs=performance.now()-start;
       const cloneDispatchMs=postMs,progressEvents=progress,registeredMemory=memory(),original=await client.request('list');
       if(d.rowCount!==rows||d.columnCount!==columns)throw Error('Registration dimensions incorrect');
       const width=projectionWidth(rows,columns),args={datasetId:d.id,version:1,columnIds:d.columns.slice(0,Math.max(width,1)).map(c=>c.id)};
       const rangeStart=performance.now(),range=await client.request('range',{...args,limit:Math.min(rows,1000)}),rangeMs=performance.now()-rangeStart;
       if(range.rowIds.length!==Math.min(rows,1000))throw Error('Range invariant');
       let projectionMs=null,projectionStatus='bounded: OUTPUT_LIMIT verified';
       try{const p0=performance.now(),p=await client.request('projectNumeric',args);if(!width||p.counts.included+p.counts.excluded!==rows||!(p.columns[0].values instanceof Float64Array))throw Error('Projection invariant');projectionMs=performance.now()-p0;projectionStatus='passed';}
       catch(e){if(width||e.code!=='OUTPUT_LIMIT')throw e;}
       // Cancellation starts after genuine worker progress, not after commit.
       // Small cases may have no progress event; run a fixed 100k-cell case.
       const cancellationInput=makeInput(10000,10),controller=new AbortController();
       abortOnProgress=controller;let cancellationCode;
       try{await client.request('register',{input:cancellationInput,registrationKey:'benchmark_cancelled_01'},{signal:controller.signal});cancellationCode='COMMITTED';}catch(e){cancellationCode=e.code;}
       const cancellationMs=cancelAt===null?null:performance.now()-cancelAt;
       const after=await client.request('list'),ledger=await client.request('registrationStatus',{registrationKey:'benchmark_cancelled_01'});
       const preserved=JSON.stringify(after)===JSON.stringify(original);
       if(cancellationCode!=='ABORTED'||!preserved||ledger.status!=='not-found')throw Error('Cancellation/registry invariant: '+cancellationCode);
       return {rows,columns,cells:rows*columns,status:'passed',generationMs,registrationMs,cloneDispatchMs,progressEvents,rangeMs,projectionMs,projectionStatus,cancellationMs,maxMainThreadTimerGapMs:maxGap,preserved,memory:{baseline:before,registered:registeredMemory,available:before!==null}};
      }finally{clearInterval(timer);client.close();input=null;}
     },{rows,columns});
     assert.equal(data.status,'passed');result.cases.push(data);console.log(engine.name(),JSON.stringify(data));
    }finally{await page.close();}
   }
   const page=await browser.newPage();
   try{
    await page.goto('http://127.0.0.1:'+server.address().port);
    result.transfer=await page.evaluate(async()=>{
     const {stats}=await import('/scripts/pyplot-fixtures/benchmark-data.mjs');
     const w=new Worker('/scripts/pyplot-fixtures/benchmark-transfer.mjs',{type:'module'});let id=0;
     try{
      const results=[];
      for(const bytes of [1024*1024,10*1024*1024,40*1024*1024]){
       const times=[];
       for(let i=0;i<3;i++){
        const buffer=new ArrayBuffer(bytes);new Uint8Array(buffer)[0]=7;const n=++id,t=performance.now();
        const result=await new Promise((resolve,reject)=>{
         const timer=setTimeout(()=>{w.removeEventListener('message',receive);reject(Error('Transfer timeout'));},10000);
         function receive({data:m}){if(m.id!==n)return;clearTimeout(timer);w.removeEventListener('message',receive);resolve(m);}
         w.addEventListener('message',receive);w.postMessage({id:n,buffer},[buffer]);if(buffer.byteLength!==0)reject(Error('Transfer did not detach'));
        });
        if(result.buffer.byteLength!==bytes||new Uint8Array(result.buffer)[0]!==7)throw Error('Transfer integrity failed');times.push(performance.now()-t);
       }
       results.push({bytes,roundTripMs:stats(times),detachmentVerified:true});
      }
      return results;
     }finally{w.terminate();}
    });
   }finally{await page.close();}
  }finally{await browser.close();}
 }
}finally{
 await mkdir('artifacts/pyplot-benchmarks',{recursive:true});await writeFile('artifacts/pyplot-benchmarks/browser.json',JSON.stringify(report,null,2));server.close();
}
