// The test model, its stored browser evidence, the pinned files, the content policy and what reaches the public site.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {ASSET_FOLDER,ASSETS_HASH,BUNDLE,CORE,LOADER,PACKAGES,RUNTIME,UPSTREAM,WHEELS} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {buildRuntime,checkFile} from '../scripts/build-pyplot-ml-runtime.mjs';
import {repeatable} from '../scripts/pyplot-ml-runtime-webkit.mjs';
import {CHECKS,codeHash,FILE_CHECKS,headerRules,headersFor,verifyEndurance,verifyReload} from '../scripts/pyplot-ml-runtime-browser.mjs';
import {matches} from '../scripts/pyplot-ml-runtime-claims.mjs';
import {stagePublicSite} from '../scripts/stage-public-site.mjs';
import {PROBE_SHA256,probeManifest} from './fixtures/pyplot-reference/ml/runtime/ridge-manifest.mjs';
import {makeSetup} from './fixtures/pyplot-reference/ml/runtime/setup.mjs';

const root=new URL('../',import.meta.url),FOLDER='tests/fixtures/pyplot-reference/ml/runtime/',read=path=>readFile(new URL(path,root),'utf8'),json=async path=>JSON.parse(await read(path));
const probe=await json(FOLDER+'ridge-probe.json'),evidence=await json(FOLDER+'evidence.json'),endurance=await json(FOLDER+'endurance.json'),rules=headerRules(await read('netlify.toml'));
const done={status:'completed',code:null,message:null,trials:4,state:'selected'};

test('the reference was made by the same package versions, and its parts agree with each other',()=>{
 for(const name of ['numpy','scipy','scikit-learn'])assert.equal(probe.versions[name],PACKAGES[name]);
 assert.equal(probe.tolerance,1e-9);
 const {split,columns,trials,foldPredictions,finalTest}=probe,heats=rows=>new Set(rows.map(row=>columns.heat[row]));
 for(const {train,check} of [{train:split.train,check:split.test},...split.folds])assert.deepEqual([...heats(train)].filter(heat=>heats(check).has(heat)),[]);
 const rmse=(rows,guess)=>Math.sqrt(rows.reduce((sum,row,index)=>sum+(columns.strength[row]-guess[index])**2,0)/rows.length),best=trials.find(item=>item.alpha===probe.best);
 // The scores can be worked out again from the stored predictions.
 split.folds.forEach(({check},index)=>assert.ok(Math.abs(rmse(check,check.map(row=>foldPredictions[split.train.indexOf(row)]))-best.folds[index])<1e-9));
 assert.ok(Math.abs(rmse(split.test,finalTest.predicted)-finalTest.rmse)<1e-9);assert.equal(Math.min(...trials.map(item=>item.mean)),best.mean);
 for(const name of ['finish','speed','line'])assert.ok(columns[name].includes(null),name+' has blanks');
 assert.ok(makeSetup(probe).split);
});
test('the test model is pinned, and stays out of the reference',async()=>{
 const source=await read(FOLDER+'ridge_probe.py');
 assert.equal(createHash('sha256').update(source).digest('hex'),PROBE_SHA256);
 assert.doesNotMatch(await read(FOLDER+'make_reference.py'),/import ridge_probe|from ridge_probe/);
 const manifest=readMLCapabilities(probeManifest(RUNTIME));assert.deepEqual(manifest.runtime,RUNTIME);assert.ok(manifest.methods.every(item=>item.evidence===FOLDER+'evidence.json'));
});
test('the browser evidence is complete, was made with these files, and still passes when checked again',async()=>{
 assert.deepEqual(evidence.results.map(item=>item.engine),['chromium','webkit']);assert.equal(evidence.assets,ASSETS_HASH);
 assert.equal(evidence.code,await codeHash(),'The code has changed since. Run scripts/pyplot-ml-runtime-browser.mjs --out '+FOLDER+'evidence.json');
 for(const {engine,failures,checks} of evidence.results){
  assert.deepEqual(failures,[]);assert.deepEqual(Object.keys(checks).sort(),[...Object.keys(CHECKS),...Object.keys(FILE_CHECKS),'reload','policy'].sort(),engine);
  for(const [name,[,verify]] of Object.entries(CHECKS))verify(checks[name],{hits:0,engine});
  for(const [name,verify] of Object.entries(FILE_CHECKS)){verify(checks[name]);assert.deepEqual(checks[name].good,done);}
  verifyReload(checks.reload);
  const {page,worker,control}=checks.policy;
  for(const key of ['eval','functionConstructor','timerText','dataImport','blobImport','outsideFetch']){assert.equal(page[key].ran,false);assert.equal(worker[key].ran,false);assert.equal(control[key].ran,true,engine+' control '+key);}
  assert.deepEqual([page.outsideServerHits,worker.outsideServerHits,control.outsideServerHits],[0,0,1]);
 }
});
test('one job ran for more than ten minutes in each engine while the worksheet was used',async()=>{
 assert.deepEqual(endurance.results.map(item=>[item.engine,item.failures]),[['chromium',[]],['webkit',[]]]);assert.equal(endurance.code,await codeHash(),'The code has changed since. Run it again with --endurance');
 for(const {checks} of endurance.results)verifyEndurance(checks.endurance);
});
test('evidence is tied to the content policies and to the test itself',async()=>{
 const source=(await read('scripts/pyplot-ml-runtime-browser.mjs')).split('export async function codeHash()')[1].split('\n}\n')[0];
 for(const part of ['headerRules','netlify.toml','pyplot-ml-runtime-browser.mjs','policy-probes.mjs','browsers.mjs','build-pyplot-ml-runtime.mjs','pyplot/core/session.mjs','FIXTURE'])assert.ok(source.includes(part),part);
});
test('the software inventory matches the pinned files, and says that it is incomplete',async()=>{
 const inventory=await json(FOLDER+'sbom.cdx.json'),byName=new Map(inventory.components.map(item=>[item.name,item]));
 assert.deepEqual([inventory.bomFormat,inventory.specVersion,inventory.compositions[0].aggregate],['CycloneDX','1.6','incomplete']);
 assert.ok(inventory.metadata.component.version.endsWith(ASSETS_HASH.slice(0,16)));assert.equal(byName.size,WHEELS.length+1);
 for(const item of WHEELS){const part=inventory.components.find(entry=>entry.hashes?.[0].content===item.sha256);assert.equal(part?.version,PACKAGES[part?.name],item.file);assert.ok(part.licenses.length&&part.properties.length,item.file+' has a licence and a licence text');}
 for(const item of [LOADER,...CORE])assert.ok(byName.get('Pyodide').properties.some(entry=>entry.value===`${item.file} sha256:${item.sha256}`),item.file);
 assert.equal(byName.get('Pyodide').components[0].version,PACKAGES.python);
});
test('the pinned files are the ones ML02 measured, and a changed file is refused',async()=>{
 const {assets,version}=await json('scripts/pyplot-ml-experiments/runtime/assets.lock.json'),{bundles}=await json('scripts/pyplot-ml-experiments/runtime/verification.json');
 for(const item of [LOADER,...CORE,...WHEELS]){
  const lock=assets.find(asset=>asset.file===item.file);assert.deepEqual([item.bytes,item.sha256,UPSTREAM+item.file],[lock.bytes,lock.sha256,lock.url]);if(item.license)assert.equal(item.license,lock.license);
 }
 assert.ok(WHEELS.every(item=>item.license));assert.deepEqual([BUNDLE.file,BUNDLE.sha256],[bundles.ml.file,bundles.ml.sha256]);assert.equal(RUNTIME.version,version);
 assert.ok(BUNDLE.file.includes(BUNDLE.sha256.slice(0,16))&&ASSET_FOLDER.includes(ASSETS_HASH.slice(0,16)));
 // The loader in the worker's own folder is an unchanged copy.
 const loader=await readFile(new URL('pyplot/core/ml/runtime/python-loader.mjs',root));assert.equal(checkFile(LOADER,loader),loader);
 const good=Buffer.from('file'),item={file:'x',bytes:4,sha256:createHash('sha256').update(good).digest('hex')};
 assert.equal(checkFile(item,good),good);assert.throws(()=>checkFile(item,Buffer.from('filE')),/hash/);assert.throws(()=>checkFile(item,Buffer.from('fil')),/expected 4 bytes/);
});
test('a build that finds a wrong file writes nothing',async()=>{
 const work=await mkdtemp(join(tmpdir(),'pyplot-ml-build-'));
 try{
  const source=join(work,'source'),site=join(work,'site');await mkdir(source);await writeFile(join(source,CORE[0].file),'changed');
  await assert.rejects(buildRuntime({site,source}),/pyodide\.asm\.mjs: expected/);await assert.rejects(readdir(site),{code:'ENOENT'});
 }finally{await rm(work,{recursive:true,force:true});}
});
test('the ML worker has a strict policy that is enforced, and the page policy is only reported for now',()=>{
 const worker=headersFor(rules,'/pyplot/core/ml/runtime/ml.worker.mjs'),policy=worker['Content-Security-Policy'];
 assert.match(policy,/^default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self';/);assert.doesNotMatch(policy,/'unsafe-eval'|'unsafe-inline'|\*|https?:|data:|blob:/);
 // WebKit applies this rule to the worker's own file.
 assert.match(policy,/worker-src 'self'/);
 const page=headersFor(rules,'/pyplot/');assert.equal(page['Content-Security-Policy'],undefined);
 const reported=page['Content-Security-Policy-Report-Only'];assert.match(reported,/^default-src 'none'; script-src 'self' 'wasm-unsafe-eval';/);assert.doesNotMatch(reported,/'unsafe-eval'|\*/);assert.match(reported,/worker-src 'self'/);
 assert.match(headersFor(rules,ASSET_FOLDER+'x')['Cache-Control'],/immutable/);
 // No other page gets a policy from this change.
 assert.deepEqual(rules.filter(rule=>Object.keys(rule.values).some(name=>/Content-Security/.test(name))).map(rule=>rule.path),['/pyplot/','/pyplot/core/ml/runtime/*']);
});
test('nothing in production can start an ML job, and nothing extra is published',async()=>{
 const names=(await readdir(new URL('pyplot/',root),{recursive:true})).filter(name=>/\.m?js$/.test(name)),users=[];
 for(const name of names)if(!name.startsWith('core/ml/')&&/core\/ml\/|\.\/ml\/|serveRuntime|MLJobLane/.test(await read('pyplot/'+name)))users.push(name);
 assert.deepEqual(users,[]);assert.doesNotMatch(await read('pyplot/access.js'),/mlFactory/);
 // There is no worker entry file yet. ML08 adds one with the real engine.
 assert.deepEqual(names.filter(name=>/^core\/ml\/.*worker\.mjs$/.test(name)),[]);
 const site=await mkdtemp(join(tmpdir(),'pyplot-ml-stage-'));
 try{
  await stagePublicSite(fileURLToPath(root),site);const files=await readdir(site,{recursive:true});assert.ok(files.includes('pyplot/index.html'));
  assert.deepEqual(files.filter(name=>/ridge|probe\.worker|faults|policy\.worker|ml-experiments|pyodide|ml-runtime\/|\.whl$|\.py$/.test(name)&&!/^lessons|^assets/.test(name)),[]);
 }finally{await rm(site,{recursive:true,force:true});}
 const output=execFileSync(process.execPath,['scripts/build-pyplot-ml-runtime.mjs'],{cwd:fileURLToPath(root),encoding:'utf8',env:{...process.env,PYPLOT_ML_RUNTIME_BUILD_ENABLED:''}});assert.match(output,/switched off, nothing built/);
 assert.match((await json('package.json')).scripts['build:site'],/node scripts\/stage-public-site\.mjs && .*&& node scripts\/build-pyplot-ml-runtime\.mjs && node scripts\/inject-/);
});
/** Every file that these modules load, directly or through others. */
async function reached(...start){
 const seen=new Set(),visit=async path=>{
  if(seen.has(path)||!/\.m?js$/.test(path))return;seen.add(path);
  const text=await read(path).catch(()=>'');
  for(const [,,to] of text.matchAll(/(?:from|import|new URL)\s*\(?\s*(['"])([^'"\n]+?\.m?js)(?:\?[^'"]*)?\1/g))if(/^[./]/.test(to))await visit(new URL(to,new URL(path,'https://x/')).pathname.slice(1));
 };
 for(const path of start)await visit(path);return seen;
}
test('a WebKit check is repeated only for a fault inside the browser',()=>{
 const crash="webkit: memory FAILED: page.evaluate: Target crashed \nundefined\n",start='webkit: damaged FAILED: x\n {"message":"Python could not start: Unreachable code should not be executed (evaluating \'f()\')"}\n',ours='webkit: recycle FAILED: Expected 1\n',log=(names,...parts)=>'webkit: parity passed\n'+parts.join('webkit: large passed\n')+'webkit: policy passed\nFailed: '+names.map(name=>'webkit '+name).join(', ')+'\n';
 assert.deepEqual(repeatable(log(['memory'],crash)),['memory']);assert.deepEqual(repeatable(log(['damaged','memory'],start,crash)),['files','memory']);
 for(const bad of [log(['recycle'],ours),log(['memory','recycle'],crash,ours),log(['memory','recycle'],crash),crash,'','webkit: parity passed\n',log(['memory','memory','memory','memory'],crash,crash,crash,crash),log(['x'],'webkit: x FAILED: Python could not start: ValueError\n')])assert.equal(repeatable(bad),null,bad);
});
test('GitHub runs the browser checks for every file they depend on, in both engines',async()=>{
 const workflow=await read('.github/workflows/pyplot-ml-runtime.yml'),paths=[...workflow.split('workflow_dispatch')[0].matchAll(/- '([^']+)'/g)].map(item=>item[1]);
 for(const path of ['pyplot/core/ml/runtime/job-lane.mjs','pyplot/core/ml/contracts/messages.mjs','pyplot/core/session.mjs','scripts/pyplot-ml-runtime-browser.mjs','scripts/build-pyplot-ml-runtime.mjs','scripts/pyplot-ml-experiments/runtime/browsers.mjs','netlify.toml',FOLDER+'ridge_probe.py','.github/workflows/pyplot-ml-runtime.yml'])assert.ok(paths.some(pattern=>matches(pattern,path)),path);
 const files=await reached('pyplot/core/worker-client.mjs','pyplot/core/dataset.worker.mjs',FOLDER+'harness.mjs',FOLDER+'faults.worker.mjs',FOLDER+'probe.worker.mjs','scripts/pyplot-ml-runtime-browser.mjs');
 assert.ok(files.size>60&&files.has('pyplot/core/worker-service.mjs')&&files.has('pyplot/core/ml/runtime/job-lane.mjs'),`${files.size} files`);
 assert.deepEqual([...files].filter(path=>!paths.some(pattern=>matches(pattern,path))),[]);
 const long=await read('.github/workflows/pyplot-ml-endurance.yml');assert.match(long,/--endurance --engine/);assert.match(long,/engine: \[chromium, webkit\]/);
 assert.match(workflow,/engine: \[chromium, webkit\]/);assert.doesNotMatch(workflow,/continue-on-error|--only/);
});
