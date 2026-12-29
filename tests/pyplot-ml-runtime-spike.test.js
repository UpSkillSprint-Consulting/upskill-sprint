import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {CALIBRATION,EXPLAIN_CASES,FIT_CASES} from '../scripts/pyplot-ml-experiments/runtime/cases.mjs';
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
test('the recorded browser results are complete and agree with ordinary Python',async()=>{
 const {results}=await read('results.json');
 assert.deepEqual(results.map(result=>result.engine),['chromium','webkit']);
 for(const result of results){
  assert.deepEqual(result.fits.map(row=>row.id),FIT_CASES.map(item=>item.id));
  assert.deepEqual(result.explain.map(row=>row.id),EXPLAIN_CASES.map(item=>item.id));
  assert.deepEqual(result.calibration.map(row=>row.id),CALIBRATION.map(item=>item.id));
  for(const row of [...result.fits,...result.explain])assert.ok(row.relativeDifference<1e-6,result.engine+' '+row.id);
  assert.deepEqual(result.security,{evalBlocked:true,externalFetchBlocked:true});
  assert.equal(result.missing.code,'ML_ASSET_MISSING');assert.equal(result.corrupt.code,'ML_ASSET_CORRUPT');
  assert.equal(result.cancel.code,'ML_CANCELLED');assert.ok(result.cancel.acknowledgedMs<250);
  assert.ok(result.endurance.seconds>600);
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
