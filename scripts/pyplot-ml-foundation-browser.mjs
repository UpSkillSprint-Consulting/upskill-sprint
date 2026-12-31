// Checks ML06 Parts 1 to 3 in real Chromium and WebKit: a worksheet, its rows, a split, the ML04 test model against ordinary Python, saved results,
// and how they are shown in PyPlot's results area.
//   node scripts/pyplot-ml-foundation-browser.mjs [--engine chromium|webkit] [--site FOLDER] [--out FILE]
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ASSET_FOLDER} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {buildRuntime} from './build-pyplot-ml-runtime.mjs';
import {openChromium,openWebKit,run} from './pyplot-ml-experiments/runtime/browsers.mjs';
import {headerRules,headersFor} from './pyplot-ml-runtime-browser.mjs';

const ROOT=new URL('../',import.meta.url),RUNTIME='/pyplot/core/ml/runtime/',FIXTURE='tests/fixtures/pyplot-reference/ml/',TYPES={html:'text/html',js:'text/javascript',mjs:'text/javascript',json:'application/json',py:'text/x-python',wasm:'application/wasm',zip:'application/zip'};
const TOLERANCE=JSON.parse(await readFile(new URL(FIXTURE+'runtime/ridge-probe.json',ROOT),'utf8')).tolerance;
const matches=answers=>{assert.equal(answers.status,'completed',JSON.stringify(answers));assert.ok(answers.chosen);for(const key of ['foldScores','foldPredictions','finalScores','finalPredictions'])assert.ok(answers[key]<=TOLERANCE,`${key}: ${answers[key]}`);};
export const CHECKS={
 answers(value){
  assert.deepEqual([value.usable,value.excluded,value.unconfirmed,value.uniqueRows],[480,{filtered:8,'missing-target':8,duplicate:4},'ML_DATA_CONFIRM',480]);
  assert.deepEqual(value.rows,{worksheet:500,used:480,train:384,test:96,leftOut:0});assert.equal(value.versionAfter,value.versionBefore);matches(value.stored);matches(value.own);
 },
 profile(value){assert.equal(value.read,value.training);assert.deepEqual([value.leaked,value.widened,value.wouldLeak,value.old,value.left],[0,'ML_DATA_REQUEST',true,'STALE_PROVIDER_HANDLE',0]);},
 saved(value){
  assert.deepEqual([value.tested,value.saved,value.saves,value.live],['evaluated',true,2,{refused:'UNSUPPORTED_WORKSPACE_VERSION',listed:1}],JSON.stringify(value));
  const {scores,...newest}=value.newest;assert.ok(scores<=TOLERANCE);assert.deepEqual(newest,{opened:{experiments:1,interrupted:false},status:'used',trained:false,same:true,state:'evaluated',events:['opened','scored']});
  // The older revision was saved before the score. Its rows still count as used.
  assert.deepEqual(value.older,{opened:{experiments:1,interrupted:false},status:'used',trained:false,same:false,state:'selected',events:['opened','scored'],scores:null});
  // The newest revision was damaged in the real database. The older one opens, and still nobody can use those rows again.
  const {newestCode,...damage}=value.damage;assert.ok(newestCode);assert.deepEqual(damage,{spoiled:true,flag:true,reopened:{experiments:1,interrupted:true,incomplete:true},status:'used',refused:'ML_CONTRACT_STATE'});
 },
 ordinary(value){assert.deepEqual(value,{first:'evaluated',after:1,held:true,blind:['not-saved','FINAL_TEST_RECORD_LOST'],version:1,before:'unknown',status:'used',again:'ML_CONTRACT_STATE',scored:1});},
 shown(value){
  const {numbers,again,before,themes,...rest}=value;assert.ok(numbers.folds<=TOLERANCE&&numbers.final<=TOLERANCE&&again.final<=TOLERANCE,JSON.stringify(value));assert.ok(themes>=10);
  // Before the final test only the training rows are drawn, and no label of a held-back row is on the page.
  assert.deepEqual(before,{cards:['probe-agreement','probe-residuals'],text:true,points:384,named:false},JSON.stringify(value));
  assert.deepEqual(rest,{same:true,mode:'not-qualified',tested:'evaluated',trained:true,cards:['probe-agreement','probe-final-agreement','probe-residuals'],wrong:[],kept:true},JSON.stringify(value));
  const {final:_,...restored}=again;assert.deepEqual(restored,{cards:true,same:true,theme:true,used:true,mlWorkers:0});
 },
 large(value){assert.deepEqual([value.rows,value.test,value.stopped,value.next],[10000,2000,'ABORTED',1]);assert.ok(value.ms<30000&&value.stoppedMs<5000&&value.longestPageStallMs<1500,JSON.stringify(value));},
 live(value){assert.deepEqual(value,{answer:'UNKNOWN_OPERATION',datasets:0});}
};
/** The page and its files, with the exact headers in netlify.toml. The page policy that is only reported in production is enforced here. */
async function serve(site){
 const rules=headerRules(await readFile(new URL('netlify.toml',ROOT),'utf8'));
 const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname,headers={...headersFor(rules,path)};
  if(path==='/pyplot/'){headers['Content-Security-Policy']=headers['Content-Security-Policy-Report-Only'];delete headers['Content-Security-Policy-Report-Only'];return response.writeHead(200,{'Content-Type':'text/html',...headers}).end(`<!doctype html><title>loading</title><script type="module" src="/${FIXTURE}foundation/harness.mjs"></script>`);}
  if(path.includes('..'))return response.writeHead(404).end();
  try{
   const read=file=>readFile(new URL(file,ROOT)),body=path.startsWith(ASSET_FOLDER)?await readFile(join(site,path)):await read(path.slice(1)).catch(error=>{if(path.startsWith(RUNTIME))return read(FIXTURE+'runtime/'+path.slice(RUNTIME.length));throw error;});
   response.writeHead(200,{'Content-Type':TYPES[path.split('.').at(-1)]??'application/octet-stream','Content-Length':body.length,...headers}).end(body);
  }catch{response.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}/pyplot/`,close(){server.closeAllConnections();server.close();}};
}
const option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;},own=option('site')??await mkdtemp(join(tmpdir(),'pyplot-ml-site-')),results=[];
try{
 await buildRuntime({site:own});
 for(const engine of option('engine')?[option('engine')]:['chromium','webkit']){
  const server=await serve(own),checks={},failures=[];
  try{
   for(const [name,verify] of Object.entries(CHECKS)){
    // Each check gets its own browser, so that a fault cannot spread. A WebKit crash is reported as a failure and is not hidden.
    const browser=await (engine==='webkit'?openWebKit:openChromium)(server.url),begin=Date.now();
    try{const value=checks[name]=await run(browser,name,{},{timeout:240000});verify(value);console.log(`${engine}: ${name} passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${JSON.stringify(value)}`);}
    catch(error){failures.push(name);console.error(`${engine}: ${name} FAILED: ${error.message}\n${JSON.stringify(checks[name])}`);}finally{await browser.close().catch(()=>{});}
   }
  }finally{server.close();}
  results.push({engine,failures,checks});
 }
}finally{if(!option('site'))await rm(own,{recursive:true,force:true});}
if(option('out'))await writeFile(option('out'),JSON.stringify({schemaVersion:1,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),results},null,1)+'\n');
const failed=results.flatMap(item=>item.failures.map(name=>item.engine+' '+name));
if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every ML data check passed.');
