// Checks the base regression engine (ML08) in real Chromium and WebKit: every number against plain numpy, held-back rows, limits, refusals and stops.
//   node scripts/pyplot-ml-regression-engine-browser.mjs [--engine chromium|webkit] [--only NAME] [--site FOLDER] [--out FILE]
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ASSET_FOLDER,ASSETS_HASH} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {buildRuntime} from './build-pyplot-ml-runtime.mjs';
import {openChromium,openWebKit,run} from './pyplot-ml-experiments/runtime/browsers.mjs';
import {headerRules,headersFor} from './pyplot-ml-runtime-browser.mjs';

const ROOT=new URL('../',import.meta.url),RUNTIME='/pyplot/core/ml/runtime/',FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/',TYPES={html:'text/html',js:'text/javascript',mjs:'text/javascript',json:'application/json',py:'text/x-python',wasm:'application/wasm',zip:'application/zip'};
const reference=JSON.parse(await readFile(new URL(FIXTURE+'reference.json',ROOT),'utf8')),evaluation=JSON.parse(await readFile(new URL(FIXTURE+'evaluation-reference.json',ROOT),'utf8'));
/** One hash over every file that decides the results: the engine, its cases, and the contracts and the worker that it stands on. */
export async function codeHash(){
 const list=async folder=>(await readdir(new URL(folder,ROOT))).filter(name=>/\.(?:mjs|py|json)$/.test(name)).map(name=>folder+name),hash=createHash('sha256');
 const names=[...await list('pyplot/core/ml/slices/regression-base/engine/'),...await list('pyplot/core/ml/contracts/'),...await list(RUNTIME.slice(1)),...(await list(FIXTURE)).filter(name=>!/\/(?:python-)?evidence\.json$/.test(name)),'pyplot/core/session.mjs','pyplot/core/quantile-random.mjs','pyplot/core/ml/splits/split-planner.mjs','scripts/pyplot-ml-regression-engine-browser.mjs'].sort();
 for(const name of names)hash.update(name+'\n').update(await readFile(new URL(name,ROOT)));
 return hash.digest('hex');
}
const WARNINGS={'linear-all':['constant-column'],'ridge-all':['constant-column'],'ridge-rare-mean-unscaled':['constant-column'],'ridge-weak-unscaled':['constant-column'],'linear-numbers-unscaled':['constant-column'],'linear-wide':['unseen-category','more-columns-than-rows'],'ridge-wide':['unseen-category']};
export const CHECKS={
 answers({cases,workers}){
  assert.deepEqual(Object.keys(cases),Object.keys(reference.answers));assert.equal(workers,1);
  for(const [name,value] of Object.entries(cases)){
   for(const key of ['folds','foldPredictions','final','finalPredictions'])assert.ok(value[key]<=reference.tolerance,`${name} ${key}: ${JSON.stringify(value)}`);
   assert.deepEqual([value.sameSplit,value.features,value.warnings],[true,true,WARNINGS[name]??[]],name);
  }
 },
 sealed(value){assert.deepEqual(value,['linear-all','ridge-rare-mean-unscaled','baseline-median'].map(name=>({name,hidden:true,same:true,finalDiffers:true})));},
 scales({found,zeros,smallest,huge,far,close,units,held}){
  assert.deepEqual(Object.keys(found),Object.keys(reference.scaled));assert.equal(held,8);
  for(const [name,value] of Object.entries(found)){for(const key of ['folds','foldPredictions','final','finalPredictions'])assert.ok(value[key]<=reference.tolerance,`${name} ${key}: ${JSON.stringify(value)}`);assert.ok(value.scores.rmse>0&&value.scores.mae>0&&value.scores.r2<.9,name);}
  const near=(actual,expected)=>assert.ok(Math.abs(actual/expected-1)<1e-12,`${actual} is not ${expected}`),small='The model is not perfect, but this score is too small to be written as a number',large='This score is too large to be written as a number';
  assert.deepEqual(zeros.map(item=>item[2]),[null,null,null]);near(zeros[0][1],Math.sqrt(2.5)*1e-200);near(zeros[1][1],1.5e-200);near(zeros[2][1],-9);
  // One error of the smallest number there is, divided among 8 rows, rounds to 0. That is not a perfect model.
  assert.deepEqual(smallest.slice(0,2),[['rmse',null,small],['mae',null,small]]);near(smallest[2][1],-1/7);
  near(huge[0][1],1.5e308);near(huge[1][1],1.5e308);assert.ok(Math.abs(huge[2][1])<1e-12);near(far[0][1],1);assert.ok(units<=reference.tolerance,String(units));
  // Two neighbouring numbers. Their average is not a number of its own, and R² is still -1.
  near(close[0][1],Math.SQRT1_2*2**-52);near(close[1][1],2**-53);near(close[2][1],-1);assert.deepEqual(far[2],['r2',null,large]);
 },
 transfers({out,train,held,workers}){
  assert.equal(workers,1);assert.deepEqual(out.map(item=>item.name),['linear-all','ridge-rare-mean-unscaled','baseline-median']);
  for(const {name,...item} of out)assert.deepEqual(item,{status:'tested',before:['setup','Run','check','fold','fold','fold','fold','finish'],leaks:[],heldRows:0,rowsInRun:train,after:['test'],finalRows:true,finalTargets:true,finalCells:held*6},name);
 },
 stepNames(value){assert.equal(value.length,4);for(const {ids,...item} of value)assert.deepEqual(item,{status:'tested',same:true,kept:true},ids.join());},
 names(value){assert.deepEqual(value,[{minRows:1,total:10,unique:true,cut:2,blank:2,rare:0,sameNames:true,imitated:true},{minRows:10,total:9,unique:true,cut:2,blank:1,rare:1,sameNames:true,imitated:true}]);},
 evaluation({cases,workers}){
  assert.deepEqual(Object.keys(cases),Object.keys(evaluation.answers));assert.equal(workers,1);
  for(const [name,value] of Object.entries(cases)){
   const known=evaluation.answers[name].intervals,plan=evaluation.plans[name.startsWith('linear-later')?'grouped-gap':name.startsWith('baseline-target')?'random':name.includes('target')?'grouped':name.slice(name.indexOf('-')+1)];
   for(const key of ['folds','foldPredictions','final','finalPredictions'])assert.ok(value[key]<=reference.tolerance,`${name} ${key}: ${JSON.stringify(value)}`);
   if(known==='time')assert.match(value.interval,/one later period/,name);else if(known==='few')assert.match(value.interval,/^The held-back rows come from \d+ groups.* needs at least 20$/,name);else assert.ok(value.interval<=reference.tolerance,`${name}: ${value.interval}`);
   assert.deepEqual([value.sameSplit,value.again,value.quick,value.leftOut,value.units,value.warnings],[true,true,true,plan.leftOut,plan.units,name.includes('target')?['target-transform']:[]],name);
  }
 },
 later(value){assert.deepEqual(value,['ridge-grouped-gap','linear-later-target-log'].map(name=>({name,leftRun:true,leftFinal:true,leftSeen:false,heldRun:true,heldFinal:false,heldBefore:false,heldAfter:true})));},
 boundaries({out,workers}){
  assert.equal(workers,1);assert.equal(Object.keys(out).length,30);
  const limit=above=>`The model predicted a value so close to ${above} that it cannot be told apart from it. With this target transform every value has to be above ${above}`,over='The model predicted something that is not a number',near=(actual,expected,name)=>assert.ok(typeof actual==='number'&&Math.abs(actual-expected)<=1e-9*Math.max(1e-30,Math.abs(expected)),`${name}: ${actual}`);
  for(const place of ['fold','final']){
   // exp(-40) is small and still a number of its own. expm1(-40) is not: it is rounded to -1.
   assert.equal(out[`target-log ${place} -1000`],limit(0));assert.equal(out[`target-log1p ${place} -1000`],limit(-1));assert.equal(out[`target-log1p ${place} -40`],limit(-1));
   for(const name of ['target-log','target-log1p'])assert.equal(out[`${name} ${place} 1000`],over);
   near(out[`target-log ${place} -40`],Math.exp(-40),'log -40');near(out[`target-log ${place} -5`],Math.exp(-5),'log -5');near(out[`target-log1p ${place} -5`],Math.expm1(-5),'log1p -5');near(out[`target-log ${place} 0`],1,'log 0');assert.ok(Math.abs(out[`target-log1p ${place} 0`])<1e-9);
   for(const far of [-1000,-40,-5,1000])near(out[`none ${place} ${far}`],far,'none');assert.ok(Math.abs(out[`none ${place} 0`])<1e-9);
  }
 },
 large({out,workers}){assert.equal(out.length,5);assert.equal(workers,1);for(const item of out)assert.ok(item.grewMB<=item.allowedMB&&item.longestSeconds<=item.allowedSeconds,JSON.stringify(item));assert.ok(out.some(item=>item.columns>800));},
 refusals(value){
  const none={state:null,trials:null},text=JSON.stringify(value);
  assert.deepEqual(value.sameTarget,{status:'failed',code:'UNSUPPORTED',message:'R² cannot be worked out for fold 3, because all its actual values are the same. Choose another measure, or fewer folds',...none});
  for(const name of ['hugeTarget','hugePredictor'])assert.deepEqual(value[name],{status:'failed',code:'FIT_FAILED',message:'A chosen column holds numbers above 1e100. Such numbers cannot be used for training',...none},text);
  for(const name of ['tinyRidge','tinyLinear','tinyInOneFold'])assert.deepEqual(value[name],{status:'failed',code:'FIT_FAILED',message:'The values of a number column are less than 1e-140 apart, which is too close to put them on one scale. Use a smaller unit for that column',...none},name);
  for(const [name,above] of [['logOfZero',0],['log1pOfMinusOne',-1]])assert.deepEqual(value[name],{status:'failed',code:'FIT_FAILED',message:`The target transform needs values above ${above}, and a training row has one that is not`,...none},name);
  for(const name of ['tinyBaseline','tinyUnscaled','tinyConstant','log1pOfZero','logOfHeldBack'])assert.deepEqual([value[name].status,value[name].state],['completed','selected'],name);
  assert.deepEqual([value.tooManyColumns.code,value.tooManyColumns.trials],['UNSUPPORTED',null]);assert.match(value.tooManyColumns.message,/^The table has 3200 training rows and \d+ columns after encoding, which is over the limit/);assert.doesNotMatch(text,/1\.2345|e\+?200|e\+?307|Line \d|X52|Traceback|Error/);
  assert.deepEqual([value.next.status,value.next.state],['completed','selected']);assert.deepEqual(value.finalScores,[['rmse','number'],['mae','number'],['r2','All actual values are the same, so R² cannot be worked out']]);
 },
 stopped({stop,same,grew}){assert.deepEqual(stop,{status:'cancelled',code:null,message:null,state:null,trials:null});assert.ok(same);assert.ok(grew<=16*1048576,String(grew));}
};
/** The page and its files, with the exact headers in netlify.toml. The page policy that is only reported in production is enforced here. */
async function serve(site){
 const rules=headerRules(await readFile(new URL('netlify.toml',ROOT),'utf8'));
 const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname,headers={...headersFor(rules,path)};
  if(path==='/pyplot/'){headers['Content-Security-Policy']=headers['Content-Security-Policy-Report-Only'];delete headers['Content-Security-Policy-Report-Only'];return response.writeHead(200,{'Content-Type':'text/html',...headers}).end(`<!doctype html><title>loading</title><script type="module" src="/${FIXTURE}harness.mjs"></script>`);}
  if(path.includes('..'))return response.writeHead(404).end();
  try{
   const read=file=>readFile(new URL(file,ROOT)),body=path.startsWith(ASSET_FOLDER)?await readFile(join(site,path)):await read(path===RUNTIME+'base.worker.mjs'?FIXTURE+'base.worker.mjs':path.slice(1));
   response.writeHead(200,{'Content-Type':TYPES[path.split('.').at(-1)]??'application/octet-stream','Content-Length':body.length,...headers}).end(body);
  }catch{response.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}/pyplot/`,close(){server.closeAllConnections();server.close();}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;},own=option('site')??await mkdtemp(join(tmpdir(),'pyplot-ml-site-')),results=[],code=await codeHash();
 try{
  await buildRuntime({site:own});
  for(const engine of option('engine')?[option('engine')]:['chromium','webkit']){
   const server=await serve(own),checks={},failures=[];
   try{
    for(const [name,verify] of Object.entries(CHECKS)){
     if(option('only')&&option('only')!==name)continue;
     const browser=await(engine==='webkit'?openWebKit:openChromium)(server.url),begin=Date.now();
     try{const value=checks[name]=await run(browser,name,{},{timeout:400000});verify(value);console.log(`${engine}: ${name} passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${JSON.stringify(value)}`);}
     catch(error){failures.push(name);console.error(`${engine}: ${name} FAILED: ${error.message}\n${JSON.stringify(checks[name])}`);}finally{await browser.close().catch(()=>{});}
    }
   }finally{server.close();}
   results.push({engine,failures,checks});
  }
 }finally{if(!option('site'))await rm(own,{recursive:true,force:true});}
 if(option('out'))await writeFile(option('out'),JSON.stringify({schemaVersion:1,assets:ASSETS_HASH,code,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),results},null,1)+'\n');
 const failed=results.flatMap(item=>item.failures.map(name=>item.engine+' '+name));
 if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every check of the regression engine passed.');
}
