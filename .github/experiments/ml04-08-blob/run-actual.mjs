// Experimental test only. Runs the actual pinned PyPlot loader and bundle, with a single
// experimental substitution of loadMain. The production tree is never edited.
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {ASSET_FOLDER,ASSETS_HASH,CORE,BUNDLE,LOADER,PACKAGES,RUNTIME_VERSION} from '../../../pyplot/core/ml/runtime/asset-list.mjs';
import {deriveCandidate} from './derive.mjs';

const ROOT=fileURLToPath(new URL('../../../',import.meta.url));
const dir=process.argv[2];if(!dir)throw new Error('Pass the directory built by build-pyplot-ml-runtime.mjs');
const sha=data=>createHash('sha256').update(data).digest('hex');
const main='pyodide.asm.mjs';
const sourcePath='pyplot/core/ml/runtime/python-runtime.mjs';
const original=await readFile(join(ROOT,sourcePath),'utf8');
const candidate=deriveCandidate(original);
const loader=await readFile(join(ROOT,'pyplot/core/ml/runtime/python-loader.mjs'));
assert.equal(loader.length,LOADER.bytes);
assert.equal(sha(loader),LOADER.sha256);
const rules=await readFile(join(ROOT,'netlify.toml'),'utf8');
const workerBlock=rules.split(/^\[\[headers\]\]$/m).find(s=>s.includes('for = "/pyplot/core/ml/runtime/*"'));
const strict=/Content-Security-Policy\s*=\s*"([^"]+)"/.exec(workerBlock||'')?.[1];
assert.equal(strict,"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'");
const scoped=strict.replace("script-src 'self' 'wasm-unsafe-eval';","script-src 'self' 'wasm-unsafe-eval' blob:;");
assert.equal(scoped.replace(' blob:',''),strict);
const assetFiles=new Map();
for(const item of [...CORE,BUNDLE]){
 const data=await readFile(join(dir,ASSET_FOLDER,item.file));
 assert.equal(data.length,item.bytes,item.file);assert.equal(sha(data),item.sha256,item.file);
 assetFiles.set(item.file,data);
}
const metadata={
 sourceRevision:'4896b73505fc2438e7a6ce95fd4f9b4ea4e0001d',experimentCommit:process.env.GITHUB_SHA||null,
 runtime:RUNTIME_VERSION,assetsHash:ASSETS_HASH,packages:PACKAGES,loader:LOADER,files:[...CORE,BUNDLE],
 originalInitializerSha256:sha(original),candidateInitializerSha256:sha(candidate),strict,scoped,
 note:'Synthetic training input; actual hash-pinned Pyodide, bundle and initializer. No deployment, repeated stop/endurance or security review certification.'
};
const evidence={metadata,results:[]};
console.log('PINNED_RUNTIME '+JSON.stringify(metadata));
const save=()=>writeFile('results-pyodide.json',JSON.stringify(evidence,null,2)+'\n');
await save();
const routeFiles=new Map();
for(const f of ['pyplot/core/ml/runtime/asset-list.mjs','pyplot/core/ml/runtime/budgets.mjs','pyplot/core/ml/runtime/python-loader.mjs',sourcePath,'pyplot/core/ml/contracts/base.mjs','pyplot/core/data-error.mjs','pyplot/core/sha256.mjs']){
 routeFiles.set('/'+f,await readFile(join(ROOT,f)));
}
routeFiles.set('/pyplot/core/ml/runtime/poc-verified-runtime.mjs',candidate);
routeFiles.set('/poc-page.mjs',await readFile(new URL('./actual-page.mjs',import.meta.url)));
const worker=await readFile(new URL('./actual-worker.mjs',import.meta.url));
const page='<!doctype html><title>Pinned runtime proof</title><pre id="progress"></pre><pre id="result"></pre><script type="module" src="/poc-page.mjs"></script>';
const active=new Map();
const modes=['baseline','strict','scoped','tampered','swap'];
const TYPES={mjs:'text/javascript',wasm:'application/wasm',zip:'application/zip',json:'application/json'};
function response(res,status,body,headers={}){
 res.writeHead(status,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
 res.end(body);
}
const server=createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1'),p=u.pathname;
 if(p==='/')return response(res,200,page,{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; worker-src 'self'"});
 if(p==='/pyplot/core/ml/runtime/poc-worker.mjs'){
  const state=active.get(u.searchParams.get('token'));
  if(!state||state.mode!==u.searchParams.get('mode'))return response(res,404,'Unknown test');
  return response(res,200,worker,{'Content-Type':'text/javascript','Content-Security-Policy':['baseline','strict'].includes(state.mode)?strict:scoped});
 }
 const asset=/^\/assets\/([a-z0-9-]+)\/([a-z0-9_.-]+)$/i.exec(p);
 if(asset){
  const state=active.get(asset[1]),file=asset[2],original=assetFiles.get(file);
  if(!state||!original)return response(res,404,'Unknown asset');
  const hits=state.reads[file]=(state.reads[file]||0)+1;
  let bytes=original;
  if(file===main && state.mode==='tampered'){
   // Equal size, wrong hash. The production verifier must refuse both reads.
   bytes=Buffer.from(original);bytes[1000]^=1;
  }else if(file===main && state.mode==='swap' && hits>1){
   // Harmless marker if a regression fetches the executable twice.
   bytes=Buffer.concat([Buffer.from('globalThis.__pocUnverified=true;\n'),original]);
  }
  return response(res,200,bytes,{'Content-Type':TYPES[file.split('.').at(-1)]});
 }
 if(p.startsWith('/blocked-probe/')){
  const state=active.get(p.split('/').at(-1));if(state)state.closedNetworkHits++;
  return response(res,200,'unexpected outbound request',{'Content-Type':'text/plain'});
 }
 if(routeFiles.has(p))return response(res,200,routeFiles.get(p),{'Content-Type':'text/javascript',...(p.startsWith('/pyplot/core/ml/runtime/')?{'Content-Security-Policy':strict}:{})});
 return response(res,404,'Not found');
});
await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).on('error',reject));
const origin='http://127.0.0.1:'+server.address().port;
const near=(a,b)=>typeof a==='number'&&Number.isFinite(a)&&Math.abs(a-b)<1e-8;
function evaluate(mode,got,state){
 const checks=[];
 function check(name,pass){checks.push({name,pass:!!pass});}
 check('secure worker context',got.secure===true);
 check('no unverified module execution',got.marker===false);
 check('no HTTP fetch after network closure',state.closedNetworkHits===0);
 if(mode==='tampered'){
  check('wrong SHA-256 rejected as ASSET_INVALID',got.status==='ERROR'&&got.code==='ASSET_INVALID'&&got.stage==='startup');
  check('bounded retry (real production behavior)',state.reads[main]===2);
 }else if(mode==='strict'){
  check('original CSP refuses verified Blob import',got.status==='ERROR'&&got.code==='RUNTIME_UNAVAILABLE'&&got.stage==='startup'&&String(got.detail).includes('Verified Blob module import failed'));
  check('main fetched once',state.reads[main]===1);
 }else{
  check('real runtime starts and fits',got.status==='OK');
  check('all pinned package versions match',got.fits?.length===2&&got.fits.every(f=>Object.entries(PACKAGES).every(([k,v])=>f.versions?.[k]===v)));
  const fits=[[2,3,15,17],[-4,10,-14,-18]];
  check('two independent regression fits match exact expected outputs',got.fits?.length===2&&fits.every(([a,b,p,q],i)=>{
   const f=got.fits[i];return near(f.coefficient,a)&&near(f.intercept,b)&&near(f.predictions?.[0],p)&&near(f.predictions?.[1],q)&&near(f.r2,1);
  }));
  check('production fetch gate still blocks unknown files',got.blocked===true&&got.globalsBlocked===true);
  check('production heap limit observable',Number.isFinite(got.heapBytes)&&got.heapBytes>0&&got.heapBytes<=1024*1024*1024);
  check('all non-main assets downloaded only once', [...CORE,BUNDLE].filter(x=>x.file!==main).every(x=>state.reads[x.file]===1));
  check(mode==='baseline'?'original main check/import/recheck reads':'verified main downloaded exactly once',state.reads[main]===(mode==='baseline'?3:1));
 }
 return checks;
}
try{
 for(const [engine,type] of Object.entries({chromium,firefox,webkit})){
  for(const mode of modes){
   let browser;const token=randomUUID(),state={mode,reads:{},closedNetworkHits:0};
   active.set(token,state);
   const row={engine,mode,pass:false,logs:[],result:null};
   const log=(type,text)=>{if(row.logs.length<75)row.logs.push({type,text:String(text).slice(0,1200)});};
   try {
    browser=await type.launch({headless:true,timeout:30000});
    row.version=browser.version();
    const ctx=await browser.newContext({bypassCSP:false});
    const p=await ctx.newPage();
    p.on('console',m=>{if(['warning','error'].includes(m.type()))log(m.type(),m.text());});
    p.on('pageerror',e=>log('pageerror',e.message));
    p.on('requestfailed',r=>log('requestfailed',r.url()+' '+r.failure()?.errorText));
    const u=new URL(origin);u.search=new URLSearchParams({token,mode}).toString();
    const http=await p.goto(u.href,{waitUntil:'load',timeout:15000});assert.equal(http.status(),200);
    await p.waitForFunction(()=>document.querySelector('#result')?.textContent?.startsWith('{'),undefined,{timeout:75000});
    row.result=JSON.parse(await p.locator('#result').textContent());
    row.checks=evaluate(mode,row.result,state);row.pass=row.checks.every(c=>c.pass);
    await ctx.close();
   }catch(error){row.error=String(error.stack??error).slice(0,2500);}
   finally{
    if(browser)await browser.close().catch(()=>{});
    row.reads=state.reads;row.closedNetworkHits=state.closedNetworkHits;
    evidence.results.push(row);
    await save();
    console.log('ACTUAL_POC_RESULT '+JSON.stringify(row));
    active.delete(token);
   }
  }
 }
 console.log('ACTUAL_POC_SUMMARY '+JSON.stringify(Object.fromEntries(['chromium','firefox','webkit'].map(e=>[e,{passed:evidence.results.filter(x=>x.engine===e&&x.pass).length,total:modes.length}]))));
 if(evidence.results.length!==15||evidence.results.some(x=>!x.pass))process.exitCode=1;
}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
