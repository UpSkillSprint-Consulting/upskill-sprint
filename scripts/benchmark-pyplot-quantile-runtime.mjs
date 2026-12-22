import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {arch,cpus,platform} from 'node:os';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const server=createServer(async(request,response)=>{
 const route=new URL(request.url,'http://localhost').pathname;
 if(route==='/'){
  response.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Quantile worker qualification</title>');
  return;
 }
 if(!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9.-]+\.mjs$/.test(route)||route.includes('..')){
  response.writeHead(404).end();
  return;
 }
 try{
  const source=await readFile(new URL('..'+route,import.meta.url));
  response.writeHead(200,{'Content-Type':'text/javascript'}).end(source);
 }catch{response.writeHead(404).end();}
});

await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const results=[];
try{
 const channel=process.env.PYPLOT_CHROMIUM_CHANNEL;
 for(const [engine,options] of [[chromium,channel?{channel}:{}],[webkit,{}]]){
  const browser=await engine.launch(options);
  try{
   const page=await browser.newPage();
   const externalRequests=[];
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin)return route.continue();
    externalRequests.push(url.origin);
    return route.abort();
   });
   await page.goto(origin);
   const cases=await page.evaluate(async()=>{
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    function input(n){
     return {name:'Synthetic quantile qualification',source:{kind:'sample'},
      columns:[{name:'X',type:'number'},{name:'Y',type:'number'}],
      rows:Array.from({length:n},(_,i)=>{
       const x=((i*47)%839)/73-5;
       return [x,1.7+1.2*x+(.6+.12*Math.abs(x))*Math.sin(i*1.839)];
      })};
    }
    const output=[];
    for(const n of [480,10000,10001]){
     let progress=0;
     const client=new DatasetWorkerClient({workerFactory:()=>new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'})});
     try{
      const start=performance.now(),sheet=await client.request('register',{input:input(n)}),registered=performance.now();
      const request={schemaVersion:1,method:'paired-alignment',methodVersion:1,source:{datasetId:sheet.id,version:sheet.version,
       datasetSchemaVersion:sheet.schemaVersion,xColumnId:sheet.columns[0].id,yColumnId:sheet.columns[1].id},options:{quantileRegression:{}}};
      const fit=options=>client.request('statisticalComputation',request,options);
      if(n>10000){
       try{await fit();throw Error('The worker accepted an over-limit worksheet.');}
       catch(error){if(error.code!=='STATISTICAL_RESOURCE_LIMIT')throw error;}
       output.push({eligibleRows:n,resourceLimitVerified:true});
       continue;
      }
      const first=await fit(),firstDone=performance.now();
      const repeat=await fit(),repeatDone=performance.now();
      const model=first.result.quantileRegression;
      if(first.observations.included!==n||model.models.length!==7||model.models.some(value=>value.reason)||
       JSON.stringify(model)!==JSON.stringify(repeat.result.quantileRegression))throw Error('Worker repeatability invariant failed.');
      const metrics={eligibleRows:n,coldRegistrationMs:Math.round(registered-start),firstFitMs:Math.round(firstDone-registered),
       repeatFitMs:Math.round(repeatDone-firstDone),identicalFits:true};
      if(n===10000){
       const controller=new AbortController();
       try{
        await fit({signal:controller.signal,onProgress(){
         progress++;
         controller.abort();
        }});
        throw Error('The worker completed a cancelled operation.');
       }catch(error){if(error.code!=='ABORTED')throw error;}
       const recovered=await fit();
       if(!progress||JSON.stringify(model)!==JSON.stringify(recovered.result.quantileRegression))
        throw Error('Cancellation recovery invariant failed.');
       metrics.workerRecoveryVerified=true;
      }
      output.push(metrics);
     }finally{client.close();}
    }
    return output;
   });
   assert.deepEqual(externalRequests,[]);
   results.push({engine:engine.name(),channel:engine===chromium?channel??'bundled':'bundled',
    version:browser.version(),externalRequests:externalRequests.length,cases});
  }finally{await browser.close();}
 }
}finally{server.close();}
console.log(JSON.stringify({schemaVersion:1,...benchmarkRevision(),node:process.version,
 platform:platform(),arch:arch(),cpu:cpus()[0]?.model,results},null,2));
