import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {CALIBRATION,EXPLAIN_CASES,FIT_CASES} from '../scripts/pyplot-ml-experiments/runtime/cases.mjs';
import {TOLERANCE,compareCase,listDifference,metricDifference} from '../scripts/pyplot-ml-experiments/runtime/compare.mjs';
import {fetchAssets,readLock,sha256,verifyAsset} from '../scripts/pyplot-ml-experiments/runtime/fetch-assets.mjs';
import {stagePublicSite} from '../scripts/stage-public-site.mjs';

const folder=new URL('../scripts/pyplot-ml-experiments/runtime/',import.meta.url);
const read=async name=>JSON.parse(await readFile(new URL(name,folder),'utf8'));

test('every runtime file is pinned by version, size, hash and licence',async()=>{
 const {assets}=await readLock();
 assert.equal(new Set(assets.map(asset=>asset.file)).size,assets.length);
 for(const asset of assets){
  assert.match(asset.sha256,/^[0-9a-f]{64}$/,asset.file);
  assert.ok(Number.isInteger(asset.bytes)&&asset.bytes>0,asset.file);
  assert.ok(asset.license,asset.file);
  assert.match(asset.url,/^https:\/\/(?:cdn\.jsdelivr\.net\/pyodide\/v314\.0\.8\/|files\.pythonhosted\.org\/)/);
 }
});
test('a changed or shortened file is refused and never written',async()=>{
 const good=Buffer.from('runtime'),asset={file:'a.bin',bytes:good.length,sha256:sha256(good),url:'https://invalid.invalid/a.bin'};
 assert.equal(verifyAsset(asset,good),good);
 assert.throws(()=>verifyAsset(asset,Buffer.from('runtimE')),/hash/);
 assert.throws(()=>verifyAsset(asset,good.subarray(1)),/expected 7 bytes/);
 const directory=await mkdtemp(join(tmpdir(),'pyplot-ml-assets-'));
 try{
  const source=join(directory,'source'),target=join(directory,'target');
  await mkdir(source);await writeFile(join(source,'a.bin'),'runtimE');
  await assert.rejects(fetchAssets({source,target,lock:{assets:[asset]}}),/hash/);
  assert.deepEqual(await readdir(target),[]);
  await writeFile(join(source,'a.bin'),good);
  await fetchAssets({source,target,lock:{assets:[asset]}});
  assert.deepEqual(await readFile(join(target,'a.bin')),good);
 }finally{await rm(directory,{recursive:true,force:true});}
});
test('the reference covers every compared case with the same package versions',async()=>{
 const reference=await read('reference.json'),{assets}=await readLock();
 const version=name=>assets.find(asset=>asset.name===name).version;
 assert.deepEqual(Object.keys(reference.cases).sort(),[...FIT_CASES,...EXPLAIN_CASES].map(item=>item.id).sort());
 assert.equal(reference.versions.sklearn,version('scikit-learn'));
 for(const name of ['numpy','scipy','shap'])assert.equal(reference.versions[name],version(name));
});
test('the tolerances are fixed',()=>{
 assert.deepEqual(TOLERANCE,{metric:1e-6,prediction:1e-6,explanation:1e-6,additivity:1e-6});
});
test('the first recorded run is complete, and its scores still match when compared again',async()=>{
 const {results}=await read('results.json'),{cases}=await read('reference.json');
 assert.deepEqual(results.map(result=>result.engine),['chromium','webkit']);
 for(const result of results){
  assert.deepEqual(result.fits.map(row=>row.id),FIT_CASES.map(item=>item.id));
  assert.deepEqual(result.explain.map(row=>row.id),EXPLAIN_CASES.map(item=>item.id));
  assert.deepEqual(result.calibration.map(row=>row.id),CALIBRATION.map(item=>item.id));
  for(const row of result.fits)assert.ok(metricDifference(cases[row.id].metrics,row.metrics)<=TOLERANCE.metric,result.engine+' '+row.id);
 }
});
test('the second run matches ordinary Python score by score, row by row and explanation by explanation',async()=>{
 const run=await read('verification.json'),{cases,versions}=await read('reference.json');
 assert.deepEqual(run.reference,versions);assert.deepEqual(run.tolerance,TOLERANCE);
 assert.deepEqual(run.results.map(result=>result.engine),['chromium','webkit']);
 for(const result of run.results){
  assert.deepEqual(result.fits.map(row=>row.id),FIT_CASES.map(item=>item.id));
  assert.deepEqual(result.explain.map(row=>row.id),EXPLAIN_CASES.map(item=>item.id));
  for(const row of [...result.fits,...result.explain])assert.doesNotThrow(()=>compareCase(row.id,cases[row.id],row),result.engine+' '+row.id);
  for(const row of result.fits)assert.ok(row.predictions.length>=25,row.id);
  for(const row of result.explain)assert.deepEqual(row.shape,[EXPLAIN_CASES.find(item=>item.id===row.id).args.rows,20]);
  assert.ok(result.endurance.seconds>600);
 }
});
test('the comparison notices wrong, missing and misaligned results',async()=>{
 const {cases}=await read('reference.json'),{results}=await read('verification.json');
 const changed=(row,edit)=>{const copy=structuredClone(row);edit(copy);return ()=>compareCase(row.id,cases[row.id],copy);};
 const fit=results[0].fits.find(row=>row.id==='ridge/480'),explained=results[0].explain[0];
 assert.throws(changed(fit,row=>{row.metrics.r2+=1e-5;}),/metric difference/);
 assert.throws(changed(fit,row=>{row.predictions[3]+=1e-4;}),/prediction difference/);
 assert.throws(changed(fit,row=>{row.predictions.pop();}),/different lengths/);
 assert.throws(changed(fit,row=>{delete row.predictions;}),/missing/);
 assert.throws(changed(fit,row=>{row.metrics.r2=null;}),/missing or not numbers/);
 assert.throws(changed(explained,row=>{row.additivityError=1e-3;}),/additivity difference/);
 assert.throws(changed(explained,row=>{delete row.additivityError;}),/no additivity error/);
 assert.throws(changed(explained,row=>{row.namesMatch=false;}),/column names/);
 assert.throws(changed(explained,row=>{row.shape=[200,19];}),/different shape/);
 assert.throws(()=>listDifference([1],[NaN]),/not numbers/);
});
test('both runs used the same runtime files and the pinned versions',async()=>{
 const first=await read('results.json'),second=await read('verification.json'),{assets,version,python}=await readLock();
 assert.deepEqual(first.bundles,second.bundles);
 for(const bundle of Object.values(second.bundles)){assert.match(bundle.sha256,/^[0-9a-f]{64}$/);assert.ok(bundle.file.includes(bundle.sha256.slice(0,16)));}
 const pinned=name=>assets.find(asset=>asset.name===name).version;
 assert.equal(version,'314.0.8');
 for(const item of second.verification)assert.deepEqual(item.versions,{python,numpy:pinned('numpy'),scipy:pinned('scipy'),sklearn:pinned('scikit-learn')});
 for(const result of second.results)assert.equal(result.explainPackage.shap,pinned('shap'));
});
test('the content policy was tested inside the ML worker, with controls that rule out a network fault',async()=>{
 const {verification}=await read('verification.json'),blocked=['eval','functionConstructor','timerText','dataImport','blobImport','outsideFetch'];
 assert.deepEqual(verification.map(item=>item.engine),['chromium','webkit']);
 for(const {engine,security} of verification){
  const {page,mlWorker,controls}=security;
  assert.doesNotMatch(security.policy,/'unsafe-eval'|\*|https?:/);
  assert.equal(page.scope,'page');assert.equal(mlWorker.scope,'worker');
  for(const probe of [page,mlWorker,controls.strict]){
   for(const key of blocked)assert.equal(probe[key].ran,false,engine+' '+key);
   assert.equal(probe.outsideServerHits,0);assert.ok(probe.assetFetch.ran);assert.equal(probe.webAssembly.value,42);
  }
  for(const key of blocked)assert.equal(controls.open[key].ran,true,engine+' open control '+key);
  assert.equal(controls.open.outsideServerHits,1);assert.equal(controls.open.outsideFetch.value,'reached');
  assert.equal(controls.nowasm.webAssembly.ran,false);
  assert.ok(security.trainedAfterProbes.difference.metric<=TOLERANCE.metric);
 }
});
test('a running job was stopped, refused, ended and replaced',async()=>{
 const {verification}=await read('verification.json');
 for(const {engine,lifecycle:{busy,stopped,replaced,fitAfterReplacement}} of verification){
  assert.ok(busy.jobStarted&&busy.workerBusy&&busy.processorShare>.7,engine);
  assert.equal(stopped.code,'ML_CANCELLED');assert.ok(stopped.acknowledgedMs<250);assert.equal(stopped.openRequests,0);
  assert.ok(stopped.forgedAnswerRefused&&stopped.workerIdleAfterMs<5000,engine);
  assert.equal(replaced.lateMessages,0);assert.ok(replaced.newEpoch&&replaced.oldEpochRefused,engine);
  assert.ok(fitAfterReplacement.difference.prediction<=TOLERANCE.prediction,engine);
 }
});
test('the runtime spike never reaches the published site',async()=>{
 const destination=await mkdtemp(join(tmpdir(),'pyplot-ml-runtime-'));
 try{
  await stagePublicSite(fileURLToPath(new URL('..',import.meta.url)),destination);
  const files=await readdir(destination,{recursive:true});
  assert.ok(files.includes('index.html'));
  assert.deepEqual(files.filter(file=>/pyplot-ml-experiments|pyodide|ml-spike|benchmark-pyplot-ml/i.test(file)),[]);
 }finally{await rm(destination,{recursive:true,force:true});}
});
