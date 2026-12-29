// ML02 runtime test. Synthetic data, local files, no production route.
// Usage: node scripts/benchmark-pyplot-ml-runtime.mjs [--engine chromium|webkit] [--endurance 620] [--quick] [--verify-only] [--out file]
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {arch,cpus,platform,totalmem} from 'node:os';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {buildBundles} from './pyplot-ml-experiments/runtime/build-bundle.mjs';
import {ASSETS,readLock} from './pyplot-ml-experiments/runtime/fetch-assets.mjs';
import {openChromium,openWebKit,pageProcess,peakPageMemory,processorShare,run,timeUntilIdle} from './pyplot-ml-experiments/runtime/browsers.mjs';
import {compareCase,TOLERANCE} from './pyplot-ml-experiments/runtime/compare.mjs';
import {CALIBRATION,EXPLAIN_CASES,FIT_CASES} from './pyplot-ml-experiments/runtime/cases.mjs';

const {values:options}=parseArgs({options:{engine:{type:'string'},endurance:{type:'string',default:'0'},quick:{type:'boolean',default:false},'verify-only':{type:'boolean',default:false},out:{type:'string'}}});
const ROOT=new URL('./pyplot-ml-experiments/runtime/',import.meta.url);
const CSP="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'";
const TYPES={html:'text/html',mjs:'text/javascript',wasm:'application/wasm',json:'application/json',zip:'application/zip',py:'text/plain'};
const {bundles}=await buildBundles(),lock=await readLock();
const core=lock.assets.filter(asset=>asset.group==='core').map(({file,sha256})=>({file,sha256}));
const served=new Set([...core.map(item=>item.file),...Object.values(bundles).map(item=>item.file)]);
// A second address that really answers and allows every site to read it. A blocked request never reaches it.
let outsideHits=0;
const outside=createServer((request,response)=>{outsideHits++;response.writeHead(200,{'Access-Control-Allow-Origin':'*','Content-Type':'text/plain','Cache-Control':'no-store'}).end('reached');});
await new Promise(resolve=>outside.listen(0,'127.0.0.1',resolve));
const outsideOrigin='http://127.0.0.1:'+outside.address().port;
// Rules for the control worker only. The ML worker and the page always get CSP.
const POLICIES={
 strict:CSP,
 open:`default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:; connect-src 'self' ${outsideOrigin}`,
 nowasm:"default-src 'none'; script-src 'self'; connect-src 'self'"
};
let sent=0;
const server=createServer(async(request,response)=>{
 const route=new URL(request.url,'http://localhost').pathname,[,folder,file]=/^\/(?:(assets|missing|corrupt|strict|open|nowasm)\/)?([\w.-]*)$/.exec(route)??[];
 const reply=(status,body='',type='html',cache='no-store',policy=CSP)=>{sent+=body.length;response.writeHead(status,{'Content-Type':TYPES[type],'Content-Security-Policy':policy,'Cache-Control':cache}).end(body);};
 try{
  if(route==='/')return reply(200,'<!doctype html><title>loading</title><script type="module" src="harness.mjs"></script>');
  if(file==='config.json')return reply(200,JSON.stringify({base:origin+'/assets/',core,bundles,probes:{outside:outsideOrigin+'/',asset:origin+'/assets/pyodide-lock.json'}}),'json');
  if(Object.hasOwn(POLICIES,folder)&&['control.worker.mjs','policy-probes.mjs'].includes(file))return reply(200,await readFile(new URL(file,ROOT)),'mjs','no-store',POLICIES[folder]);
  if(['assets','missing','corrupt'].includes(folder)&&served.has(file)){
   const wheel=file===bundles.ml.file;
   if(folder==='missing'&&wheel)return reply(404);
   const bytes=await readFile(join(ASSETS,file));
   if(folder==='corrupt'&&wheel)bytes[bytes.length>>1]^=255;
   return reply(200,bytes,file.split('.').at(-1),'public, max-age=31536000, immutable');
  }
  if(!folder&&['harness.mjs','ml-spike.worker.mjs','policy-probes.mjs','spike.py'].includes(file))return reply(200,await readFile(new URL(file,ROOT)),file.split('.').at(-1));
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
const compared=(id,value)=>{assert.ok(reference.cases[id],'No reference for '+id);return compareCase(id,reference.cases[id],value);};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
/** Security, stopping and memory, in a fresh browser so that nothing earlier affects the numbers. */
async function verify(open){
 const browser=await open(origin+'/'),step=(name,args)=>run(browser,name,args,{timeout:1200000}),log=(id,value)=>console.error(browser.engine,'verify',id,JSON.stringify(value));
 const memory=[],mark=async(stage,wasmAllocatedBytes=null)=>{const now=await pageProcess(browser);memory.push({stage,wasmAllocatedBytes,residentBytes:now?.residentBytes??null,peakBytes:now?.peakBytes??null});};
 const fit=async(id,extra={})=>{const test=FIT_CASES.find(item=>item.id===id),value=await step('call',{name:test.name,args:{...test.args,repeats:1,...extra}});return {value,difference:compared(id,value)};};
 try{
  const result={engine:browser.engine,build:browser.build,driver:browser.driver};
  await mark('page open');
  const started=await step('start');await mark('runtime ready',started.heapBytes);result.versions=started.versions;
  const probe=async(name,args)=>{const before=outsideHits,value=await step(name,args);return {...value,outsideServerHits:outsideHits-before};};
  result.security={policy:CSP,page:await probe('pageProbe'),mlWorker:await probe('workerProbe'),controls:{}};
  for(const policy of Object.keys(POLICIES))result.security.controls[policy]={policy:POLICIES[policy],...await probe('controlProbe',{policy})};
  const trained=await fit('ridge/2000');result.security.trainedAfterProbes={id:'ridge/2000',metrics:trained.value.metrics,difference:trained.difference};
  log('security',result.security);
  let last=await fit('hist-gradient-boosting/2000');await mark('one fit',last.value.heapBytes);
  for(const batch of ['25 more fits','50 more fits']){last=await fit('hist-gradient-boosting/2000',{repeats:25,budget:120});await mark(batch,last.value.heapBytes);}
  last=await fit('random-forest-100/10000');await mark('random forest, 10,000 rows',last.value.heapBytes);
  const added=await step('explainPackage');await mark('SHAP loaded',added.heapBytes);
  for(const id of ['explain/hist-gradient-boosting/200','explain/random-forest-100/200']){
   const test=EXPLAIN_CASES.find(item=>item.id===id),value=await step('call',{name:test.name,args:test.args});compared(id,value);await mark('SHAP, '+id.split('/')[1].replaceAll('-',' '),value.heapBytes);
  }
  const busy=await step('beginBusy');busy.processorShare=await processorShare(browser);
  const stopped=await step('stopBusy');stopped.workerIdleAfterMs=await timeUntilIdle(browser);
  await wait(40000);await mark('40 s after stopping');
  const replaced=await step('replaceBusy'),again=await fit('hist-gradient-boosting/2000');await mark('replacement ready, one fit',again.value.heapBytes);
  result.lifecycle={busy,stopped,replaced,fitAfterReplacement:{id:'hist-gradient-boosting/2000',metrics:again.value.metrics,difference:again.difference}};
  result.memory=memory;log('lifecycle',result.lifecycle);log('memory',memory);
  return result;
 }finally{await browser.close();}
}
function assertVerified({engine,security,lifecycle}){
 const blocked=['eval','functionConstructor','timerText','dataImport','blobImport','outsideFetch'],where=(scope,key)=>`${engine} ${scope}: ${key}`;
 for(const [scope,probe] of [['page',security.page],['ML worker',security.mlWorker],['control, same policy',security.controls.strict]]){
  assert.equal(probe.scope,scope==='page'?'page':'worker');
  for(const key of blocked)assert.equal(probe[key].ran,false,where(scope,key)+' ran');
  assert.equal(probe.outsideServerHits,0,where(scope,'the outside server was reached'));
  assert.ok(probe.assetFetch.ran&&probe.assetFetch.value>100000,where(scope,'assetFetch'));
  assert.equal(probe.webAssembly.value,42,where(scope,'webAssembly'));
 }
 // With the rules relaxed the same probes succeed, so nothing above failed for want of a network, an answer or CORS.
 for(const key of blocked)assert.equal(security.controls.open[key].ran,true,where('open control',key)+' did not run');
 assert.equal(security.controls.open.outsideFetch.value,'reached');assert.equal(security.controls.open.outsideServerHits,1);
 assert.equal(security.controls.nowasm.webAssembly.ran,false,where('control','WebAssembly ran without its permission'));
 const {busy,stopped,replaced}=lifecycle;
 assert.ok(busy.jobStarted&&busy.workerBusy,engine+': the job was not running when it was stopped');
 assert.equal(stopped.code,'ML_CANCELLED');assert.ok(stopped.acknowledgedMs<250);assert.equal(stopped.openRequests,0);assert.ok(stopped.forgedAnswerRefused);
 if(busy.processorShare!==null){assert.ok(busy.processorShare>.7,engine+': the worker was not busy');assert.ok(stopped.workerIdleAfterMs<5000,engine+': work went on after the stop');}
 assert.equal(replaced.lateMessages,0);assert.ok(replaced.newEpoch&&replaced.oldEpochRefused);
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
   const row={id:test.id,fitMs:summary(value.fitMs),scoreMs:summary(value.scoreMs),encodedWidth:value.encodedWidth,sparse:value.sparse,metrics:value.metrics,predictions:value.predictions,
    difference:compared(test.id,value),longestPageStallMs:value.longestPageStallMs,heapBytes:value.heapBytes,warnings:value.warnings};
   result.fits.push(row);log(test.id,row);
  }
  if(!options.quick){
   result.calibration=[];
   for(const test of CALIBRATION){const value=await step('call',{name:test.name,args:test.args});result.calibration.push({id:test.id,probeMs:round(value.probeMs),estimateMs:round(value.estimateMs),actualMs:round(value.actualMs),ratio:Math.round(value.ratio*100)/100});log(test.id,result.calibration.at(-1));}
  }
  result.explainPackage=await step('explainPackage');result.explain=[];
  for(const test of options.quick?EXPLAIN_CASES.slice(0,1):EXPLAIN_CASES){
   const value=await step('call',{name:test.name,args:test.args});
   const row={id:test.id,explainMs:round(value.explainMs),additivityError:value.additivityError,metrics:value.metrics,shape:value.shape,inputShape:value.inputShape,namesMatch:value.namesMatch,firstRow:value.firstRow,baseValue:value.baseValue,
    difference:compared(test.id,value),heapBytes:value.heapBytes};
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
 const results=[],verification=[];
 for(const [,open] of engines){const value=await verify(open);verification.push(value);if(!options['verify-only'])results.push(await qualify(open));}
 const report={schemaVersion:1,measuredAt:new Date().toISOString(),host:{platform:platform(),arch:arch(),cpu:cpus()[0].model,cores:cpus().length,memoryBytes:totalmem()},
  bundles,tolerance:TOLERANCE,reference:reference.versions,verification,results};
 // Number lists stay on one line, so the file can be read.
 const text=JSON.stringify(report,null,1).replace(/\[\s+(-?[\d.][^\[\]{}"]*?)\s+\]/g,(_,list)=>'['+list.replace(/\s+/g,'')+']')+'\n';
 if(options.out)await writeFile(options.out,text);else console.log(text);
 verification.forEach(assertVerified);
 for(const result of results){
  assert.deepEqual(result.security,{evalBlocked:true,externalFetchBlocked:true});
  assert.deepEqual(result.missing,{code:'ML_ASSET_MISSING',originalStillWorks:true});
  assert.deepEqual(result.corrupt,{code:'ML_ASSET_CORRUPT',originalStillWorks:true});
  assert.ok(result.transfer.complete&&result.transfer.sourceReleased);
  assert.equal(result.groupedFolds.sharedGroups,0);
  assert.equal(result.cancel.code,'ML_CANCELLED');
  assert.ok(result.cancel.acknowledgedMs<250,'Cancellation took too long');
 }
}finally{server.close();outside.close();}
