// ML02 runtime test. Synthetic data, local files, no production route.
// Usage: node scripts/benchmark-pyplot-ml-runtime.mjs [--engine chromium|webkit] [--endurance 620] [--quick] [--out file]
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {arch,cpus,platform,totalmem} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {buildBundles} from './pyplot-ml-experiments/runtime/build-bundle.mjs';
import {ASSETS,readLock} from './pyplot-ml-experiments/runtime/fetch-assets.mjs';
import {openChromium,openWebKit,peakPageMemory,run} from './pyplot-ml-experiments/runtime/browsers.mjs';
import {CALIBRATION,EXPLAIN_CASES,FIT_CASES} from './pyplot-ml-experiments/runtime/cases.mjs';

const {values:options}=parseArgs({options:{engine:{type:'string'},endurance:{type:'string',default:'0'},quick:{type:'boolean',default:false},out:{type:'string'}}});
const ROOT=new URL('./pyplot-ml-experiments/runtime/',import.meta.url);
const CSP="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'";
const TYPES={html:'text/html',mjs:'text/javascript',wasm:'application/wasm',json:'application/json',zip:'application/zip',py:'text/plain'};
const {bundles}=await buildBundles(),lock=await readLock();
const core=lock.assets.filter(asset=>asset.group==='core').map(({file,sha256})=>({file,sha256}));
const served=new Set([...core.map(item=>item.file),...Object.values(bundles).map(item=>item.file)]);
let sent=0;
const server=createServer(async(request,response)=>{
 const route=new URL(request.url,'http://localhost').pathname,[,folder,file]=/^\/(?:(assets|missing|corrupt)\/)?([\w.-]*)$/.exec(route)??[];
 const reply=(status,body='',type='html',cache='no-store')=>{sent+=body.length;response.writeHead(status,{'Content-Type':TYPES[type],'Content-Security-Policy':CSP,'Cache-Control':cache}).end(body);};
 try{
  if(route==='/')return reply(200,'<!doctype html><title>loading</title><script type="module" src="harness.mjs"></script>');
  if(file==='config.json')return reply(200,JSON.stringify({base:origin+'/assets/',core,bundles}),'json');
  if(folder&&served.has(file)){
   const wheel=file===bundles.ml.file;
   if(folder==='missing'&&wheel)return reply(404);
   const bytes=await readFile(join(ASSETS,file));
   if(folder==='corrupt'&&wheel)bytes[bytes.length>>1]^=255;
   return reply(200,bytes,file.split('.').at(-1),'public, max-age=31536000, immutable');
  }
  if(!folder&&['harness.mjs','ml-spike.worker.mjs','spike.py'].includes(file))return reply(200,await readFile(new URL(file,ROOT)),file.split('.').at(-1));
  reply(404);
 }catch{reply(500);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const reference=JSON.parse(await readFile(new URL('reference.json',ROOT),'utf8'));
const round=value=>Math.round(value*10)/10;
function summary(values){
 const sorted=[...values].sort((a,b)=>a-b),at=share=>round(sorted[Math.min(sorted.length-1,Math.ceil(share*sorted.length)-1)]);
 return {n:sorted.length,p50:at(.5),...(sorted.length>=20?{p95:at(.95)}:{max:at(1)})};
}
/** Largest relative difference from ordinary Python over the case's metrics. */
function difference(id,metrics){
 const expected=reference.cases[id];assert.ok(expected,'No reference for '+id);
 return Math.max(...Object.keys(expected).map(key=>Math.abs(metrics[key]-expected[key])/Math.max(1e-12,Math.abs(expected[key]))));
}
async function qualify(open){
 sent=0;
 const browser=await open(origin+'/'),step=(name,args)=>run(browser,name,args,{timeout:1200000});
 const log=(id,value)=>console.error(browser.engine,id,JSON.stringify(value));
 try{
  const result={engine:browser.engine,build:browser.build,driver:browser.driver};
  result.coldStart=await step('start');result.coldBytes=sent;log('cold',result.coldStart);
  result.warmStarts=[];
  for(let index=0;index<(options.quick?1:3);index++)result.warmStarts.push((await step('start')).totalMs);
  result.security={...await step('inline'),externalFetchBlocked:(await step('external')).blocked};
  result.missing=await step('badAsset',{mode:'missing'});result.corrupt=await step('badAsset',{mode:'corrupt'});
  result.transfer=await step('transfer',{rows:10000,columns:30});
  result.groupedFolds=await step('call',{name:'group_folds',args:{}});
  log('safety',{warm:result.warmStarts,security:result.security,missing:result.missing,corrupt:result.corrupt,transfer:result.transfer});
  result.fits=[];
  for(const test of options.quick?FIT_CASES.filter(item=>item.args.rows===480):FIT_CASES){
   const value=await step('call',{name:test.name,args:test.args});
   const row={id:test.id,fitMs:summary(value.fitMs),scoreMs:summary(value.scoreMs),encodedWidth:value.encodedWidth,sparse:value.sparse,metrics:value.metrics,
    relativeDifference:difference(test.id,value.metrics),longestPageStallMs:value.longestPageStallMs,heapBytes:value.heapBytes,warnings:value.warnings};
   result.fits.push(row);log(test.id,row);
  }
  if(!options.quick){
   result.calibration=[];
   for(const test of CALIBRATION){const value=await step('call',{name:test.name,args:test.args});result.calibration.push({id:test.id,probeMs:round(value.probeMs),estimateMs:round(value.estimateMs),actualMs:round(value.actualMs),ratio:Math.round(value.ratio*100)/100});log(test.id,result.calibration.at(-1));}
  }
  result.explainPackage=await step('explainPackage');result.explain=[];
  for(const test of options.quick?EXPLAIN_CASES.slice(0,1):EXPLAIN_CASES){
   const value=await step('call',{name:test.name,args:test.args});
   const row={id:test.id,explainMs:round(value.explainMs),additivityError:value.additivityError,relativeDifference:difference(test.id,value.metrics),heapBytes:value.heapBytes};
   result.explain.push(row);log(test.id,row);
  }
  result.peakPageMemoryBytes=await peakPageMemory(browser);
  result.cancel=await step('cancel');log('cancel',result.cancel);
  const seconds=Number(options.endurance);
  if(seconds){result.endurance=await run(browser,'call',{name:'endurance',args:{seconds}},{timeout:(seconds+300)*1000});log('endurance',result.endurance);}
  return result;
 }finally{await browser.close();}
}
try{
 const engines=[['chromium',openChromium],['webkit',openWebKit]].filter(([name])=>!options.engine||options.engine===name);
 const results=[];
 for(const [,open] of engines)results.push(await qualify(open));
 const report={schemaVersion:1,measuredAt:new Date().toISOString(),host:{platform:platform(),arch:arch(),cpu:cpus()[0].model,cores:cpus().length,memoryBytes:totalmem()},
  bundles,reference:reference.versions,results};
 const text=JSON.stringify(report,null,1)+'\n';
 if(options.out)await writeFile(options.out,text);else console.log(text);
 for(const result of results){
  assert.deepEqual(result.security,{evalBlocked:true,externalFetchBlocked:true});
  assert.deepEqual(result.missing,{code:'ML_ASSET_MISSING',originalStillWorks:true});
  assert.deepEqual(result.corrupt,{code:'ML_ASSET_CORRUPT',originalStillWorks:true});
  assert.ok(result.transfer.complete&&result.transfer.sourceReleased);
  assert.equal(result.groupedFolds.sharedGroups,0);
  assert.equal(result.cancel.code,'ML_CANCELLED');
  assert.ok(result.cancel.acknowledgedMs<250,'Cancellation took too long');
  for(const row of [...result.fits,...result.explain])assert.ok(row.relativeDifference<1e-6,result.engine+' '+row.id+' differs from the reference by '+row.relativeDifference);
 }
}finally{server.close();}
