import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {arch,cpus,platform} from 'node:os';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const server=createServer(async(request,response)=>{
 const route=new URL(request.url,'http://localhost').pathname;
 const csp="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'";
 if(route==='/'){
  response.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':csp}).end('<!doctype html><title>Quantile worker qualification</title>');
  return;
 }
 const solver=/^\/vendor\/highs-1\.15\.4\/highs\.(mjs|wasm)$/.test(route);
 if((!solver&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9.-]+\.mjs$/.test(route))||route.includes('..')){
  response.writeHead(404).end();
  return;
 }
 try{
  const source=await readFile(new URL('..'+route,import.meta.url));
  response.writeHead(200,{'Content-Type':route.endsWith('.wasm')?'application/wasm':'text/javascript',
   'Content-Security-Policy':csp}).end(source);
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
   const multivariable=await page.evaluate(async()=>{
    const {runMultivariableQuantiles}=await import('/pyplot/core/quantile-multivariable-client.mjs');
    const counts=[336,2000],measurements=[];
    for(const n of counts){
     const rows=Array.from({length:n},(_,i)=>{
      const x=(i*37%401-200)/37,group=i%3===1?1:0,other=(i*19%71-35)/64;
      return [1,x,x*x,group,x*group,other,...(n===2000?
       Array.from({length:10},(_,j)=>Math.sin((j+1)*(i+1)*.119)):[])];
     });
     const terms=rows[0].length;
     const design=Array.from({length:terms},(_,j)=>Float64Array.from(rows,row=>row[j]));
     const response=Float64Array.from(rows,(row,i)=>4+.6*row[1]+.1*row[2]+row[3]+.4*row[4]+row[5]+Math.sin(i*1.91));
     const request={design,response,quantiles:[.05,.1,.25,.5,.75,.9,.95]};
     const start=performance.now(),first=await runMultivariableQuantiles(request),end=performance.now();
     const second=await runMultivariableQuantiles(request),done=performance.now();
     const issue=fit=>fit.models.filter(model=>model.reason)
      .map(({q,solverStatus,reason})=>'q='+q+' (status '+solverStatus+'): '+reason).join('; ');
     if(first.rows!==n||first.models.length!==7||issue(first)||issue(second)||
      JSON.stringify(first)!==JSON.stringify(second)){
      throw Error('Multivariable benchmark failed at '+n+' rows × '+terms+' terms. First: '+
       (issue(first)||first.rows+' rows, '+first.models.length+' quantiles')+'. Repeat: '+
       (issue(second)||second.rows+' rows, '+second.models.length+' quantiles')+'.');
     }
     const cancel=new AbortController();
     let running=false;
     try{
      await runMultivariableQuantiles(request,{signal:cancel.signal,onProgress(){running=true;cancel.abort();}});
      throw Error('The multivariable worker ignored cancellation.');
     }catch(error){if(error.code!=='ABORTED'||!running)throw error;}
     if(JSON.stringify(first)!==JSON.stringify(await runMultivariableQuantiles(request)))
      throw Error('The local adapter did not recover after cancellation.');
     measurements.push({rows:n,terms,quantiles:7,firstMs:Math.round(end-start),repeatMs:Math.round(done-end),
      identicalFits:true,workerCancellationVerified:true});
    }
    return measurements;
   });
   const worksheetModel=await page.evaluate(async()=>{
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    const client=new DatasetWorkerClient({workerFactory:()=>new Worker('/pyplot/core/dataset.worker.mjs',{type:'module'})});
    try{
     const rows=Array.from({length:16},(_,i)=>{
      const x=(i>>1)+1,active=i%2;
      return [2+x*1.5+active*.6+x*active*.25,x,active?'B':'A'];
     });
     rows.splice(3,0,[17,null,'B']);
     const sheet=await client.request('register',{input:{name:'QR05 connected worker fixture',source:{kind:'sample'},
      columns:[{name:'Response',type:'number'},{name:'Predictor',type:'number'},{name:'Treatment',type:'text'}],rows}});
     const [y,x,group]=sheet.columns.map(column=>column.id);
     const fit=await client.request('statisticalComputation',{
      schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
      source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
      options:{numeric:[x],factors:[group],terms:{interactions:[[x,group]]},quantiles:[.25,.5,.75]},
     });
     const expected=[2,1.5,.6,.25];
     if(fit.observations.excluded!==1||fit.result.rowIds.length!==16||fit.result.sourceIndices.includes(3)||
      fit.result.fit.models.length!==3||fit.result.fit.models.some(model=>model.reason||
       model.coefficients.some((value,i)=>Math.abs(value-expected[i])>1e-8))){
      throw Error('The pinned worksheet model did not match its exact synthetic coefficients.');
     }
     return {eligibleRows:16,excludedRows:1,terms:fit.result.terms.length,quantiles:3};
    }finally{client.close();}
   });
   assert.deepEqual(externalRequests,[]);
   results.push({engine:engine.name(),channel:engine===chromium?channel??'bundled':'bundled',
    version:browser.version(),externalRequests:externalRequests.length,cases,multivariable,worksheetModel});
  }finally{await browser.close();}
 }
}finally{server.close();}
console.log(JSON.stringify({schemaVersion:1,...benchmarkRevision(),node:process.version,
 platform:platform(),arch:arch(),cpu:cpus()[0]?.model,results},null,2));
