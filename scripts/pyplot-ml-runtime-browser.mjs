// Checks the ML worker foundation in real Chromium and WebKit: answers, stopping, limits, files, content policy and access.
//   node scripts/pyplot-ml-runtime-browser.mjs [--engine chromium|webkit] [--only NAME] [--endurance] [--out FILE]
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
/**
 * Names everything that the evidence depends on: the runtime, its contracts, the session, the content policies, the test model and this
 * test itself. Evidence from any other version does not count. Only the header rules for PyPlot are used from netlify.toml.
 */
export async function codeHash(){
 const list=async(folder,keep=()=>true)=>(await readdir(new URL(folder,ROOT))).filter(keep).map(name=>folder+name),hash=createHash('sha256');
 const names=[...await list('pyplot/core/ml/runtime/'),...await list('pyplot/core/ml/contracts/'),...await list(FIXTURE,name=>/\.(?:mjs|py)$/.test(name)||name==='ridge-probe.json'),
  'pyplot/core/session.mjs','scripts/pyplot-ml-runtime-browser.mjs','scripts/build-pyplot-ml-runtime.mjs','scripts/pyplot-ml-experiments/runtime/browsers.mjs','scripts/pyplot-ml-experiments/runtime/policy-probes.mjs'].sort();
 for(const name of names)hash.update(name+'\n').update(await readFile(new URL(name,ROOT)));
 hash.update(JSON.stringify(headerRules(await readFile(new URL('netlify.toml',ROOT),'utf8')).filter(rule=>rule.path.startsWith('/pyplot'))));
 return hash.digest('hex');
}
const PAGE='<!doctype html><title>loading</title><script type="module" src="/'+FIXTURE+'harness.mjs"></script>';

async function serve(site){
 const rules=headerRules(await readFile(new URL('netlify.toml',ROOT),'utf8')),hits={outside:0},MAIN='pyodide.asm.mjs';let mode='ok',reads=0;
 const outside=createServer((request,response)=>{hits.outside++;response.writeHead(200,{'Access-Control-Allow-Origin':'*','Content-Type':'text/plain'}).end('reached');});
 await new Promise(resolve=>outside.listen(0,'127.0.0.1',resolve));
 const server=createServer(async(request,response)=>{
  const url=new URL(request.url,'http://localhost'),path=url.pathname,headers={...headersFor(rules,path)};
  if(path==='/pyplot/'){headers['Content-Security-Policy']=headers['Content-Security-Policy-Report-Only'];delete headers['Content-Security-Policy-Report-Only'];return response.writeHead(200,{'Content-Type':'text/html',...headers}).end(PAGE);}
  if(path==='/__mode'){mode=url.search.slice(1);reads=0;return response.writeHead(204).end();}
  if(path==='/__reads')return response.writeHead(200,{'Content-Type':TYPES.json}).end(String(reads));
  if(path==='/__outside'){hits.outside++;return response.writeHead(200).end('reached');}
  if(path.includes('..'))return response.writeHead(404).end();
  try{
   let body;
   if(path.startsWith(ASSET_FOLDER)){
    if(mode==='missing'&&path.endsWith(BUNDLE.file))return response.writeHead(404).end();
    body=await readFile(join(site,path));
    if(mode==='damaged'&&path.endsWith(BUNDLE.file)){body=Buffer.from(body);body[1000]^=1;}
    if(path.endsWith(MAIN)){
     reads++;
     if(mode==='damaged-code')body=Buffer.concat([body,Buffer.from('\n//')]);
     // The file changes after the worker has checked it. "cached" keeps the real caching rule; the others forbid caching.
     if(mode.startsWith('swap')&&mode!=='swap-cached')headers['Cache-Control']='no-store';
     const inside=()=>Buffer.from(body.toString().replace('var moduleRtn;','var moduleRtn,swapped=1;')),outside=()=>Buffer.concat([Buffer.from('globalThis.swapped=1;'),body]);
     if(['swap-cached','swap-inside'].includes(mode)&&reads>1)body=inside();
     if(mode==='swap-outside'&&reads>1||mode==='swap-once'&&reads===2)body=outside();
    }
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
const done={status:'completed',code:null,message:null,trials:4,state:'selected'},refused={status:'refused',code:'ML_LANE_CLOSED',message:'The sign-in or the project changed, so this job was dropped',trials:null,state:null};
/** After an endless loop, Chromium ends the worker and goes on. WebKit cannot, so the next job must be refused instead of starting a second runtime. */
function afterEndless(next,engine){
 if(engine==='chromium')assert.deepEqual(next,done);
 else{assert.equal(next.code,'RUNTIME_UNAVAILABLE');assert.match(next.message,/still running.*quit the browser completely/);}
}
const newSession=(fault,how)=>[{name:'newSession',args:{fault,how}},(value,{engine})=>{
 if(fault==='stall')afterEndless(value.next,engine);else assert.deepEqual(value.next,done);
 // The new runtime starts only after the old worker is gone. If that never happens, it never starts.
 if(value.workerGoneMs===null)assert.equal(value.runtimeStartedMs,null);else assert.ok(value.runtimeStartedMs===null||value.runtimeStartedMs>=value.workerGoneMs-60,JSON.stringify(value));
},{fresh:fault==='stall'}];
/** Each check runs in the browser, then says what must be true. */
export const CHECKS={
 product:[{name:'product'},(value,{engine})=>assert.deepEqual(value,engine==='webkit'?{refused:'ML_BROWSER_UNSUPPORTED',status:null,workers:0}:{refused:null,status:'completed',workers:1})],
 // The missing-file check comes first, while nothing is cached yet.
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
 'late-stop':[{name:'lateStop'},value=>{for(const item of value.seen)assert.deepEqual([item.accepted,item.status,item.trials,item.state,item.selected],[true,'cancelled',4,'partial',null]);assert.deepEqual(value.next,done);assert.equal(value.workers,1);}],
 // A long fit that does end. The page accepts the stop at once, the job is over soon, and the worker may take longer.
 'forced-stop':[{name:'forcedStop',args:{fault:'long'}},value=>{assert.deepEqual([value.status,value.trials,value.state,value.stateAfterStop],['cancelled',1,'partial','stopping']);assert.equal(value.workers,2);assert.ok(value.acceptedMs<250);assert.ok(value.overMs<3000);assert.ok(value.workerGoneMs!==null);assert.deepEqual(value.next,done);}],
 'endless-fit':[{name:'forcedStop',args:{fault:'stall'}},(value,{engine})=>{assert.deepEqual([value.status,value.trials,value.state],['cancelled',1,'partial']);assert.ok(value.acceptedMs<250);assert.ok(value.overMs<3000);assert.equal(value.workerGoneMs===null,engine!=='chromium');afterEndless(value.next,engine);},{fresh:true}],
 'new-sign-in':newSession('long','sign-in'),'new-account':newSession('long','account'),'new-session':newSession('long','session'),'new-project':newSession('long','project'),
 'endless-new-sign-in':newSession('stall','sign-in'),
 'time-limit':[{name:'timeLimit'},value=>{assert.deepEqual([value.slow.code,value.slow.trials,value.workersAfterSlow],['TIME_LIMIT',1,1]);assert.deepEqual([value.early.code,value.early.trials,value.workers],['TIME_LIMIT',null,1]);assert.ok(value.early.ms<6000,`A job that never reports was ended after ${value.early.ms} ms`);},{fresh:true}],
 'stall-limit':[{name:'stallLimit'},(value,{engine})=>{assert.deepEqual([value.code,value.trials],['TIME_LIMIT',1]);assert.ok(value.ms<6000);afterEndless(value.next,engine);},{fresh:true}],
 memory:[{name:'memory'},value=>{assert.deepEqual([value.status,value.code,value.trials],['failed','OUT_OF_MEMORY',1]);assert.ok(value.megabytes>300&&value.megabytes<1024,`${value.megabytes} MB`);assert.deepEqual(value.next,done);assert.equal(value.workers,2);}],
 crash:[{name:'crash'},value=>{assert.deepEqual([value.status,value.code,value.trials],['failed','INTERNAL',1]);assert.deepEqual(value.next,done);}],
 'wrong-answers':[{name:'wrongAnswers'},value=>{assert.equal(value.values.code,'INTERNAL');assert.match(value.values.message,/actual values/);assert.match(value.winner.message,/best average/);assert.deepEqual([value.values.trials,value.winner.trials],[null,null]);assert.deepEqual(value.next,done);}],
 'sign-out':[{name:'revoke',args:{how:'sign-out'}},value=>{assert.deepEqual([value.answer,value.second,value.after.refused,value.laneClosed],[refused,refused,'ACCESS_DENIED',true]);}],
 'role-lost':[{name:'revoke',args:{how:'role'}},value=>{assert.deepEqual([value.answer,value.second,value.after.refused,value.laneClosed,value.state],[refused,refused,'ACCESS_DENIED',true,'denied']);}],
 'project-closed':[{name:'revoke',args:{how:'project'}},value=>{assert.deepEqual([value.answer,value.second,value.after,value.laneClosed],[refused,refused,done,false]);}],
 locked:[{name:'locked'},value=>{assert.deepEqual([value.state,value.handed,value.waiting,value.session,value.keptLane],['suspended',false,'waiting','AUTH_SUSPENDED','AUTH_SUSPENDED']);assert.deepEqual([value.answer,value.second],[done,done]);}],
 recycle:[{name:'recycle'},value=>{assert.deepEqual([value.held,value.heldAfter,value.workers],[true,false,2]);assert.deepEqual(value.second,done);}],
 network:[{name:'network'},(value,{hits})=>{assert.deepEqual(value.status,'completed');for(const [name,answer] of Object.entries(value.answers))assert.match(answer,/^blocked/,name);assert.equal(Object.keys(value.answers).length,9);assert.equal(hits,0);}]
};
/** Files that are wrong, or that change between the check and the moment they run. Each needs an empty cache, so each gets a new browser. */
export const FILE_CHECKS={
 damaged:value=>assert.equal(value.bad.code,'ASSET_INVALID'),
 'damaged-code':value=>assert.equal(value.bad.code,'ASSET_INVALID'),
 // With the real caching rule a browser either never asks for the changed copy, or asks for it and refuses it.
 'swap-cached':value=>{if(value.reads===1)assert.deepEqual(value.bad,done);else{assert.equal(value.bad.code,'ASSET_INVALID');assert.match(value.bad.message,/changed while it was loading/);}},
 'swap-inside':value=>{assert.equal(value.bad.code,'ASSET_INVALID');assert.match(value.bad.message,/changed while it was loading/);},
 'swap-outside':value=>{assert.equal(value.bad.code,'ASSET_INVALID');assert.match(value.bad.message,/changed while it was loading/);},
 // The known gap: caching is off, only the middle read is changed, and only outside the one function. This is recorded, not solved.
 'swap-once':value=>{assert.deepEqual(value.bad,done);assert.equal(value.reads,3);}
};
/** After a reload, a job runs or is refused with advice. Quitting the browser, which is the advice, always ends the loop. */
export function verifyReload(value){assert.equal(value.left.status,'cancelled');if(value.after.status!=='completed')afterEndless(value.after,'webkit');assert.ok(value.processesBeforeQuit>0);assert.equal(value.processesAfterQuit,0);}
/** The process numbers of every page process of this kind of browser, from Linux. Empty on other systems. */
async function pageProcesses({engine}){
 // Playwright's WebKit without a window calls its page process WPEWebProcess.
 const found=[],names=engine==='webkit'?['WebKitWebProcess','WPEWebProcess']:['renderer'];
 for(const entry of await readdir('/proc').catch(()=>[])){
  if(!/^\d+$/.test(entry))continue;
  const command=await readFile('/proc/'+entry+'/cmdline','utf8').catch(()=>'');if(names.some(name=>command.includes(name)))found.push(entry);
 }
 return found;
}
/** How many page processes started since `before` are still there. Waits up to `limit` for them to end. */
async function leftProcesses(browser,before,limit=0){const start=Date.now();for(;;){const left=(await pageProcesses(browser)).filter(id=>!before.includes(id)).length;if(!left||Date.now()-start>=limit)return left;await new Promise(resolve=>setTimeout(resolve,250));}}
/** Reloads the test page and waits until it is ready again. */
async function reload(browser){
 await browser.evaluate('(window.old=1,setTimeout(()=>location.reload(),0),1)');
 for(let tries=0;tries<150;tries++){await new Promise(resolve=>setTimeout(resolve,200));if(await browser.evaluate("window.old===undefined&&document.title==='ready'").catch(()=>false))return true;}
 return false;
}
/** The content policy, on the page and in the worker folder, against a control with no policy. */
async function policy(browser,server){
 const args={outside:server.outside,asset:ASSET_FOLDER+'pyodide-lock.json'},ask=async(name,extra)=>{const before=server.hits.outside,value=await run(browser,name,{...args,...extra});return {...value,outsideServerHits:server.hits.outside-before};};
 const page=await ask('policyPage'),worker=await ask('policyWorker',{folder:RUNTIME}),control=await ask('policyWorker',{folder:'/relaxed/'});
 for(const [name,probe] of Object.entries({page,worker})){
  for(const key of BLOCKED)assert.equal(probe[key].ran,false,`${name}: ${key}`);
  assert.equal(probe.outsideServerHits,0);assert.ok(probe.assetFetch.ran);assert.equal(probe.webAssembly.value,42);
 }
 for(const key of BLOCKED)assert.equal(control[key].ran,true,'control: '+key);
 assert.equal(control.outsideServerHits,1);
 return {page,worker,control};
}
/** One synthetic job of more than ten minutes in each engine, while the worksheet is used. It runs apart from the other checks. */
export const verifyEndurance=value=>{assert.deepEqual([value.status,value.trials,value.state,value.workers],['completed',100,'selected',1]);assert.ok(value.seconds>600);assert.ok(value.sheetReads>=100);assert.ok(value.slowestSheetReadMs<2000&&value.longestPageStallMs<1500,JSON.stringify(value));};
async function endurance(browser){const value=await run(browser,'endurance',{stepMs:1550},{timeout:1500000});verifyEndurance(value);return value;}
export async function checkRuntime({engines=['chromium','webkit'],only=null,site,long=false}={}){
 const own=site??await mkdtemp(join(tmpdir(),'pyplot-ml-site-')),{built}=await buildRuntime({site:own}),results=[];
 try{
  for(const engine of engines){
   const server=await serve(own),launch=()=>(engine==='chromium'?openChromium:openWebKit)(server.origin+'/pyplot/'),browser=await launch(),checks={},failures=[];let peak=0;
   try{
    if(long){try{checks.endurance=await endurance(browser);console.log(`${engine}: endurance passed ${JSON.stringify(checks.endurance)}`);}catch(error){failures.push('endurance');console.error(`${engine}: endurance FAILED: ${error.message}`);}}
    else for(const [name,[{name:scenario,args},verify,{fresh=false}={}]] of Object.entries(CHECKS)){
     if(only&&!only.includes(name))continue;
     // A worker that cannot be ended would slow every later check, so those checks get their own browser. In WebKit every check does.
     const alone=fresh||engine==='webkit',target=alone?await launch():browser;
     const before=server.hits.outside,begin=Date.now();let value;
     try{value=await run(target,scenario,args,{timeout:180000});verify(value,{hits:server.hits.outside-before,engine});console.log(`${engine}: ${name} passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${JSON.stringify(value)}`);}
     catch(error){failures.push(name);console.error(`${engine}: ${name} FAILED: ${error.message}\n${JSON.stringify(value)}`);}
     checks[name]=value;peak=Math.max(peak,await peakPageMemory(target).catch(()=>0)??0);if(alone)await target.close().catch(()=>{});
    }
    if(!long&&(!only||only.includes('files'))){
     for(const [mode,verify] of Object.entries(FILE_CHECKS)){
      const fresh=await launch();
      try{const value=checks[mode]=await run(fresh,'files',{mode},{timeout:180000});verify(value);assert.deepEqual(value.good,done);console.log(`${engine}: ${mode} passed ${JSON.stringify(value)}`);}
      catch(error){failures.push(mode);console.error(`${engine}: ${mode} FAILED: ${error.message} ${JSON.stringify(checks[mode])}`);}finally{await fresh.close();}
     }
    }
    if(!long&&(!only||only.includes('reload'))){
     // Reloading the page is one way out of an endless loop. What it does is recorded for each engine.
     const before=await pageProcesses(browser),fresh=await launch();
     try{
      const left=await run(fresh,'leaveEndless'),again=await reload(fresh);const value=checks.reload={left,after:again?await run(fresh,'afterReload',{},{timeout:180000}):null};
      // The advice that people get has to work: quit the browser.
      value.processesBeforeQuit=await leftProcesses(fresh,before);await fresh.close();value.processesAfterQuit=await leftProcesses(fresh,before,15000);
      verifyReload(value);console.log(`${engine}: reload passed ${JSON.stringify(value)}`);
     }catch(error){failures.push('reload');console.error(`${engine}: reload FAILED: ${error.message}`);}finally{await fresh.close().catch(()=>{});}
    }
    if(!long&&(!only||only.includes('policy'))){try{checks.policy=await policy(browser,server);console.log(`${engine}: policy passed`);}catch(error){failures.push('policy');console.error(`${engine}: policy FAILED: ${error.message}`);}}
    results.push({engine,build:browser.build,driver:browser.driver,peakPageBytes:Math.max(peak,await peakPageMemory(browser)??0)||null,failures,checks});
   }finally{await browser.close();server.close();}
  }
  return {built,results};
 }finally{if(!site)await rm(own,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;};
 const code=await codeHash(),{results}=await checkRuntime({engines:option('engine')?[option('engine')]:undefined,only:option('only')?.split(',')??null,site:option('site')??undefined,long:process.argv.includes('--endurance')});
 const report={schemaVersion:1,assets:ASSETS_HASH,code,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),platform:`${process.platform} ${process.arch}, Node ${process.version}`,results};
 if(option('out'))await writeFile(option('out'),JSON.stringify(report,null,1)+'\n');
 const failed=results.flatMap(item=>item.failures.map(name=>item.engine+' '+name));
 if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every ML runtime check passed.');
}
