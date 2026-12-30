// Checks the ML worker foundation in real Chromium and WebKit: answers, stopping, limits, files, content policy and access.
//   node scripts/pyplot-ml-runtime-browser.mjs [--engine chromium|webkit] [--only NAME] [--out FILE]
// The page and the worker get the exact headers in netlify.toml. The page's report-only policy is enforced here, so a problem shows up as a failure.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ASSET_FOLDER,ASSETS_HASH,BUNDLE} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {buildRuntime} from './build-pyplot-ml-runtime.mjs';
import {openChromium,openWebKit,peakPageMemory,run} from './pyplot-ml-experiments/runtime/browsers.mjs';

const ROOT=new URL('../',import.meta.url),RUNTIME='/pyplot/core/ml/runtime/',FIXTURE='tests/fixtures/pyplot-reference/ml/runtime/';
const TYPES={html:'text/html',js:'text/javascript',mjs:'text/javascript',json:'application/json',py:'text/x-python',wasm:'application/wasm',zip:'application/zip',css:'text/css'};
/** Reads the header rules from netlify.toml. Only exact paths and a final "*" are used there. */
export function headerRules(toml){
 return toml.split(/^\[\[headers\]\]$/m).slice(1).map(part=>{
  const block=part.split(/^\[\[|^\[(?!headers\.values)/m)[0].replace(/^\s*\[headers\.values\]/m,'');
  return {path:/^\s*for\s*=\s*"([^"]+)"/m.exec(block)[1],values:Object.fromEntries([...block.matchAll(/^\s*([A-Za-z-]+)\s*=\s*"([^"]*)"\s*$/gm)].filter(item=>item[1]!=='for').map(item=>[item[1],item[2]]))};
 });
}
export const headersFor=(rules,path)=>Object.assign({},...rules.filter(rule=>rule.path.endsWith('*')?path.startsWith(rule.path.slice(0,-1)):path===rule.path).map(rule=>rule.values));
/** Names the exact code that was checked. Evidence from other code does not count. */
export async function codeHash(){
 const names=[...(await readdir(new URL('pyplot/core/ml/runtime/',ROOT))).map(name=>'pyplot/core/ml/runtime/'+name),...(await readdir(new URL('pyplot/core/ml/contracts/',ROOT))).map(name=>'pyplot/core/ml/contracts/'+name),
  ...(await readdir(new URL(FIXTURE,ROOT))).filter(name=>/\.(?:mjs|py)$/.test(name)||name==='ridge-probe.json').map(name=>FIXTURE+name),'pyplot/core/session.mjs'].sort(),hash=createHash('sha256');
 for(const name of names)hash.update(name+'\n').update(await readFile(new URL(name,ROOT)));
 return hash.digest('hex');
}
const PAGE='<!doctype html><title>loading</title><script type="module" src="/'+FIXTURE+'harness.mjs"></script>';

async function serve(site){
 const rules=headerRules(await readFile(new URL('netlify.toml',ROOT),'utf8')),hits={outside:0};let mode='ok';
 const outside=createServer((request,response)=>{hits.outside++;response.writeHead(200,{'Access-Control-Allow-Origin':'*','Content-Type':'text/plain'}).end('reached');});
 await new Promise(resolve=>outside.listen(0,'127.0.0.1',resolve));
 const server=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost'),path=url.pathname,headers={...headersFor(rules,path)};
  if(path==='/pyplot/'){headers['Content-Security-Policy']=headers['Content-Security-Policy-Report-Only'];delete headers['Content-Security-Policy-Report-Only'];return response.writeHead(200,{'Content-Type':'text/html',...headers}).end(PAGE);}
  if(path==='/__mode'){mode=url.search.slice(1);return response.writeHead(204).end();}
  if(path==='/__outside'){hits.outside++;return response.writeHead(200).end('reached');}
  if(path.includes('..'))return response.writeHead(404).end();
  try{
   let body;
   if(path.startsWith(ASSET_FOLDER)){
    if(mode==='missing'&&path.endsWith(BUNDLE.file))return response.writeHead(404).end();
    body=await readFile(join(site,path));
    if(mode==='damaged'&&path.endsWith(BUNDLE.file)){body=Buffer.from(body);body[1000]^=1;}
    if(mode==='damaged-code'&&path.endsWith('pyodide.asm.mjs'))body=Buffer.concat([body,Buffer.from('\n//')]);
   }else{
    // Test files are offered next to the real ones, so they get the same policy. The relaxed folder is a control with no policy.
    const file=path.startsWith('/relaxed/')?FIXTURE+path.slice(9):path.slice(1);
    body=await readFile(new URL(file,ROOT)).catch(error=>{if(path.startsWith(RUNTIME))return readFile(new URL(FIXTURE+path.slice(RUNTIME.length),ROOT));throw error;});
    headers['Cache-Control']='no-store';
   }
   response.writeHead(200,{'Content-Type':TYPES[path.split('.').at(-1)]??'application/octet-stream','Content-Length':body.length,...headers}).end(body);
  }catch{response.writeHead(404).end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin=port=>'http://127.0.0.1:'+port;
 return {origin:origin(server.address().port),outside:origin(outside.address().port)+'/',hits,rules,close(){server.closeAllConnections();server.close();outside.closeAllConnections();outside.close();}};
}
const TOLERANCE=JSON.parse(await readFile(new URL(FIXTURE+'ridge-probe.json',ROOT),'utf8')).tolerance;
const BLOCKED=['eval','functionConstructor','timerText','dataImport','blobImport','outsideFetch'];
const done={status:'completed',code:null,message:null,trials:4,state:'selected'};
function afterEndless(next,engine){
 if(engine==='chromium'||next.status==='completed')assert.deepEqual(next,done);
 else{assert.equal(next.code,'RUNTIME_UNAVAILABLE');assert.match(next.message,/reload the page/);}
}
/** Each check runs in the browser, then says what must be true. */
export const CHECKS={
 // The damaged-file checks come first, while nothing is cached yet.
 'files-missing':[{name:'files',args:{mode:'missing'}},value=>{assert.equal(value.bad.code,'RUNTIME_UNAVAILABLE');assert.ok(value.worksheetStillWorks);assert.deepEqual(value.good,done);}],
 parity:[{name:'parity'},value=>{
  for(const key of ['foldScores','alphas','foldPredictions','finalScores','finalPredictions'])assert.ok(value[key]<=TOLERANCE,`${key}: ${value[key]}`);
  assert.equal(value.rows,0);assert.equal(value.selected,'trial-3');assert.deepEqual(value.features,['carbon','finish','speed','line: (blank)','line: Line 1','line: Line 2','line: Line 3','line: Line 4']);
  assert.deepEqual(value.ledger,['opened','scored']);assert.equal(value.state,'evaluated');
  assert.deepEqual([value.secondFinalTest.status,value.secondFinalTest.message],['failed','This final test was already scored']);
 }],
 repeat:[{name:'repeat',args:{runs:12}},value=>{assert.equal(value.workers,1);assert.ok(value.heap.at(-1)<=value.heap[1]*1.25,'Memory keeps growing');}],
 large:[{name:'large'},value=>{assert.equal(value.status,'completed');assert.ok(value.longestPageStallMs<1500,`The page froze for ${value.longestPageStallMs} ms`);}],
 worksheet:[{name:'worksheet'},value=>{assert.deepEqual([value.during,value.after,value.datasets,value.state],[5000,5000,1,'ready']);assert.ok(value.duringMs<2000);assert.equal(value.status,'cancelled');},{fresh:true}],
 'polite-stop':[{name:'politeStop'},value=>{assert.deepEqual([value.status,value.trials,value.state],['cancelled',1,'partial']);assert.equal(value.workers,1,'The worker should have been kept');assert.ok(value.stoppedMs<1500);assert.ok(value.estimate.low<value.estimate.high);assert.deepEqual(value.next,done);}],
 // A long fit that does end. The next runtime starts once the old one is gone.
 'forced-stop':[{name:'forcedStop',args:{fault:'long'}},value=>{assert.deepEqual([value.status,value.trials,value.state],['cancelled',1,'partial']);assert.equal(value.workers,2);assert.ok(value.stoppedMs<3000);assert.deepEqual(value.next,done);}],
 // An endless loop. Chromium ends it. WebKit cannot, so the next job must be refused instead of starting a second runtime.
 'endless-fit':[{name:'forcedStop',args:{fault:'stall'}},(value,{engine})=>{assert.deepEqual([value.status,value.trials,value.state],['cancelled',1,'partial']);assert.ok(value.stoppedMs<3000);afterEndless(value.next,engine);},{fresh:true}],
 'time-limit':[{name:'timeLimit'},(value,{engine})=>{assert.deepEqual([value.slow.code,value.slow.trials,value.workersAfterSlow],['TIME_LIMIT',1,1]);assert.deepEqual([value.stall.code,value.stall.trials],['TIME_LIMIT',1]);assert.ok(value.stallMs<6000);afterEndless(value.next,engine);},{fresh:true}],
 memory:[{name:'memory'},value=>{assert.deepEqual([value.status,value.code,value.trials],['failed','OUT_OF_MEMORY',1]);assert.deepEqual(value.next,done);assert.equal(value.workers,2);}],
 crash:[{name:'crash'},value=>{assert.deepEqual([value.status,value.code,value.trials],['failed','INTERNAL',1]);assert.deepEqual(value.next,done);}],
 'wrong-answers':[{name:'wrongAnswers'},value=>{assert.equal(value.values.code,'INTERNAL');assert.match(value.values.message,/actual values/);assert.match(value.winner.message,/best average/);assert.deepEqual([value.values.trials,value.winner.trials],[null,null]);assert.deepEqual(value.next,done);}],
 'sign-out':[{name:'revoke',args:{how:'sign-out'}},value=>{assert.deepEqual([value.answer.refused,value.second.refused,value.after.refused],['STALE_SESSION','STALE_SESSION','ACCESS_DENIED']);assert.equal(value.keptResult,null);assert.ok(value.laneClosed);}],
 'role-lost':[{name:'revoke',args:{how:'role'}},value=>{assert.deepEqual([value.answer.refused,value.state,value.after.refused],['STALE_SESSION','denied','ACCESS_DENIED']);assert.equal(value.keptResult,null);assert.ok(value.laneClosed);}],
 'project-closed':[{name:'revoke',args:{how:'project'}},value=>{assert.deepEqual([value.answer.status,value.answer.code,value.answer.trials],['cancelled','ML_LANE_CLOSED',null]);assert.equal(value.second.code,'ML_LANE_CLOSED');assert.deepEqual(value.after,done);}],
 locked:[{name:'locked'},value=>{assert.deepEqual([value.state,value.held,value.refused],['suspended',true,'AUTH_SUSPENDED']);assert.deepEqual(value.after,done);}],
 recycle:[{name:'recycle'},value=>{assert.deepEqual([value.held,value.heldAfter,value.workers],[true,false,2]);assert.deepEqual(value.second,done);}],
 network:[{name:'network'},(value,{hits})=>{assert.deepEqual(value.status,'completed');for(const [name,answer] of Object.entries(value.answers))assert.match(answer,/^blocked/,name);assert.equal(Object.keys(value.answers).length,9);assert.equal(hits,0);}]
};
/** The content policy, on the page and in the worker folder, against a control with no policy. */
async function policy(browser,server){
 const args={outside:server.outside,asset:ASSET_FOLDER+'pyodide.mjs'},ask=async(name,extra)=>{const before=server.hits.outside,value=await run(browser,name,{...args,...extra});return {...value,outsideServerHits:server.hits.outside-before};};
 const page=await ask('policyPage'),worker=await ask('policyWorker',{folder:RUNTIME}),control=await ask('policyWorker',{folder:'/relaxed/'});
 for(const [name,probe] of Object.entries({page,worker})){
  for(const key of BLOCKED)assert.equal(probe[key].ran,false,`${name}: ${key}`);
  assert.equal(probe.outsideServerHits,0);assert.ok(probe.assetFetch.ran);assert.equal(probe.webAssembly.value,42);
 }
 for(const key of BLOCKED)assert.equal(control[key].ran,true,'control: '+key);
 assert.equal(control.outsideServerHits,1);
 return {page,worker,control};
}
export async function checkRuntime({engines=['chromium','webkit'],only=null,site}={}){
 const own=site??await mkdtemp(join(tmpdir(),'pyplot-ml-site-')),{built}=await buildRuntime({site:own}),results=[];
 try{
  for(const engine of engines){
   const server=await serve(own),browser=await (engine==='chromium'?openChromium:openWebKit)(server.origin+'/pyplot/'),checks={},failures=[];
   try{
    for(const [name,[{name:scenario,args},verify,{fresh=false}={}]] of Object.entries(CHECKS)){
     if(only&&!only.includes(name))continue;
     // A worker that cannot be ended would slow every later check, so those checks get their own browser.
     const target=fresh?await (engine==='chromium'?openChromium:openWebKit)(server.origin+'/pyplot/'):browser;
     const before=server.hits.outside,begin=Date.now();let value;
     try{value=await run(target,scenario,args,{timeout:180000});verify(value,{hits:server.hits.outside-before,engine});console.log(`${engine}: ${name} passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${JSON.stringify(value)}`);}
     catch(error){failures.push(name);console.error(`${engine}: ${name} FAILED: ${error.message}\n${JSON.stringify(value)}`);}
     checks[name]=value;if(fresh)await target.close();
    }
    if(!only||only.includes('damaged')){
     // Each damaged copy needs an empty cache, so it gets a new browser.
     for(const mode of ['damaged','damaged-code']){
      const fresh=await (engine==='chromium'?openChromium:openWebKit)(server.origin+'/pyplot/');
      try{const value=checks[mode]=await run(fresh,'files',{mode},{timeout:180000});assert.equal(value.bad.code,'ASSET_INVALID');assert.deepEqual(value.good,done);console.log(`${engine}: ${mode} passed ${JSON.stringify(value)}`);}
      catch(error){failures.push(mode);console.error(`${engine}: ${mode} FAILED: ${error.message} ${JSON.stringify(checks[mode])}`);}finally{await fresh.close();}
     }
    }
    if(!only||only.includes('policy')){try{checks.policy=await policy(browser,server);console.log(`${engine}: policy passed`);}catch(error){failures.push('policy');console.error(`${engine}: policy FAILED: ${error.message}`);}}
    results.push({engine,build:browser.build,driver:browser.driver,peakPageBytes:await peakPageMemory(browser),failures,checks});
   }finally{await browser.close();server.close();}
  }
  return {built,results};
 }finally{if(!site)await rm(own,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;};
 const code=await codeHash(),{results}=await checkRuntime({engines:option('engine')?[option('engine')]:undefined,only:option('only')?.split(',')??null,site:option('site')??undefined});
 const report={schemaVersion:1,assets:ASSETS_HASH,code,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),platform:`${process.platform} ${process.arch}, Node ${process.version}`,results};
 if(option('out'))await writeFile(option('out'),JSON.stringify(report,null,1)+'\n');
 const failed=results.flatMap(item=>item.failures.map(name=>item.engine+' '+name));
 if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every ML runtime check passed.');
}
