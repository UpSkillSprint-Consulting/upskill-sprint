// PERF-04 before/after qualification benchmark (Work Package A7).
// Runs the real session, worker client, workspace worker, ingestion child,
// adapters, transport and registry in Chromium or WebKit with the TEST-ONLY
// enabled bootstrap (scripts/pyplot-fixtures/live-import.worker.mjs).
//
// PYPLOT_ROOT selects the source tree that is served, so the same script and
// workloads measure a baseline checkout and the candidate on the same runner.
// Memory is sampled whole-browser process-tree PSS from Linux /proc (all
// workers and browser overhead). Polling can miss short peaks; it is not a JS
// heap measurement and implies no device guarantee.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,normalize} from 'node:path';
const root=resolve(process.env.PYPLOT_ROOT??process.cwd());
const label=process.env.PYPLOT_LABEL??'candidate';
const out=resolve(process.env.PYPLOT_OUT??'artifacts/pyplot-benchmarks/registry-'+label+'.json');
const {chromium,webkit}=await import(process.env.PYPLOT_PLAYWRIGHT_MODULE??'playwright');
const engines=(process.env.PYPLOT_ENGINES??'chromium,webkit').split(',');
const trials=Number(process.env.PYPLOT_TRIALS??3);
const executablePath=process.env.PYPLOT_CHROME_PATH;
const ALL='numeric-10k,numeric-100k,numeric-500k,numeric-1M,numeric-2M,numeric-5M,tall-5M,wide-5M,mixed-5M,sparse-1M,text-hc,json-1M,tsv-1M,repeat-1Mx5,cancel-5M';
const cases=(process.env.PYPLOT_REGISTRY_CASES??ALL).split(',');
async function treePss(pid){
 const all=await readdir('/proc');const records=await Promise.all(all.filter(x=>/^\d+$/.test(x)).map(async x=>{try{const s=await readFile('/proc/'+x+'/stat','utf8');return [Number(x),Number(s.slice(s.lastIndexOf(')')+2).split(' ')[1])];}catch{return null;}}));
 const ids=new Set([pid]);let changed=true;while(changed){changed=false;for(const r of records){if(r&&ids.has(r[1])&&!ids.has(r[0])){ids.add(r[0]);changed=true;}}}
 let bytes=0;for(const id of ids){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8');const m=/^Pss:\s+(\d+) kB/m.exec(s);if(m)bytes+=Number(m[1])*1024;}catch{}}
 return bytes;
}
// Sources are generated in Node, written to disk and fetched by the page as a
// Blob, as a user's File would be: the page never holds the source as strings,
// so the measurement covers the import pipeline rather than test-data creation.
import {createWriteStream} from 'node:fs';import {tmpdir} from 'node:os';
const sourceDir=resolve(process.env.PYPLOT_SOURCE_DIR??tmpdir()+'/pyplot-registry-sources');
function cell(kind,i,j){return kind==='mixed'?(j%3===1?'t'+((i*7+j)%5000):j%3===2?(i%11?'':(i%2?'true':'false')):String(i*0.25+j)):kind==='text-hc'?(j===0?String(i):'u'+(i%30000).toString(36)+'_'+j):kind==='sparse'?((i+j)%20?'':String(i+j)):String(i*0.25+j);}
async function writeSource(name,spec){
 await mkdir(sourceDir,{recursive:true});const file=resolve(sourceDir,name+'.src');
 const out=createWriteStream(file);const write=t=>new Promise(r=>out.write(t)?r():out.once('drain',r));
 const {format,rows,width,kind}=spec,sep=format==='tsv'?'\t':',';
 if(format==='json'){await write('[');for(let i=0;i<rows;i++){const o={};for(let j=0;j<width;j++)o['c'+j]=j%2?'v'+(i%1000):i+j;await write((i?',':'')+JSON.stringify(o));}await write(']');}
 else{await write(Array.from({length:width},(_,j)=>'c'+j).join(sep)+'\n');let buf='';for(let i=0;i<rows;i++){let line='';for(let j=0;j<width;j++)line+=(j?sep:'')+cell(kind,i,j);buf+=line+'\n';if(buf.length>1<<20){await write(buf);buf='';}}await write(buf);}
 await new Promise(r=>out.end(r));return file;
}
const sources=new Map();
const types={'.mjs':'text/javascript','.js':'text/javascript','.html':'text/html'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 // Cross-origin isolation enables performance.measureUserAgentSpecificMemory
 // (Chromium): JS heap of the page and its workers after a garbage collection.
 res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 try{
  if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>bench</title>');return;}
  if(path.startsWith('/source/')&&sources.has(path.slice(8))){res.setHeader('Content-Type','application/octet-stream');res.end(await readFile(sources.get(path.slice(8))));return;}
  let file=null;
  if(/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path))file='.'+path;
  else if(path==='/test-fixtures/live-import.worker.mjs')file='scripts/pyplot-fixtures/live-import.worker.mjs';
  if(!file){res.writeHead(404).end();return;}
  const abs=normalize(resolve(root,file));if(!abs.startsWith(root)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type',types[abs.slice(abs.lastIndexOf('.'))]??'application/octet-stream');res.end(await readFile(abs));
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port;

// In-page workload: build the source, then discover, validate and import it.
// Returns timings; the dataset stays registered for the retained-memory sample.
async function pageImport(spec){
 const {WorkspaceSession}=await import('/pyplot/core/session.mjs');const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
 if(!window.__bench){
  const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:o=>new DatasetWorkerClient({...o,workerFactory:()=>new Worker('/test-fixtures/live-import.worker.mjs',{type:'module'})})});
  await session.update({id:'bench'});window.__bench={session,api:createWorkspaceApi({request:(op,args,opts)=>session.request(op,args,opts)})};
 }
 const {session,api}=window.__bench;
 const {format,rows,width,kind}=spec;
 const sep=format==='tsv'?'\t':',';let colTypes;
 colTypes=Array.from({length:width},(_,j)=>kind==='mixed'?(j%3===1?'text':j%3===2?'mixed':'number'):kind==='text-hc'?(j===0?'integer':'text'):'number');
 if(format==='json')colTypes=Array.from({length:width},(_,j)=>j%2?'text':'integer');
 const blob=await (await fetch('/source/'+spec.name)).blob();
 const fmt=format==='json'?'json':format;const source={kind:format==='json'?'manual':'clipboard'};const options=format==='json'?{}:{delimiter:sep};
 window.__pending={blob,colTypes,fmt,source,options,rows,width,spec};return {sourceBytes:blob.size};
}
async function pageDiscover(){
 const {api}=window.__bench;const {blob,colTypes,fmt,source,options,rows,width}=window.__pending;
 const t0=performance.now();const d=await api.discoverSource({blob,source,format:fmt,options});const tDiscover=performance.now()-t0;
 const p=Object.values(d.discovery.previews)[0];
 const preview={rowCount:rows,columnCount:width,headers:p.headers.map((h,j)=>h??'Column '+(j+1)),rows:p.rows};
 const configuration={version:1,name:'b'+Math.random().toString(36).slice(2,8),hasHeaders:true,columns:preview.headers.map((h,j)=>({id:'k'+j,name:h,type:colTypes[j],roles:[]}))};
 const args={blob,source,format:fmt,options,configuration,preview};
 Object.assign(window.__pending,{args,tDiscover});return {};
}
async function pageValidate(){
 const {api}=window.__bench;const {args,tDiscover,blob,rows,width,spec}=window.__pending;
 const t1=performance.now();const v=await api.validateSource(args);const tValidate=performance.now()-t1;
 window.__pending={args,v,tDiscover,tValidate,blob,rows,width,spec};return {sourceBytes:blob.size};
}
async function pageImportPhase(){
 const {session,api}=window.__bench;const {args,v,tDiscover,tValidate,blob,rows,width,spec}=window.__pending;window.__pending=null;
 let gap=0,last=performance.now(),run=true;(function tick(){const n=performance.now();gap=Math.max(gap,n-last);last=n;if(run)setTimeout(tick,10);})();
 const total=blob.size;let readDone=null;const controller=new AbortController();
 if(spec.cancelAt)setTimeout(()=>controller.abort(),spec.cancelAt);
 const t2=performance.now();let r=null,error=null,cancelMs=null;
 try{r=await api.importSource({...args,registrationKey:'bench_'+crypto.randomUUID().replace(/-/g,'')},{signal:controller.signal,onProgress:(c,t)=>{if(readDone===null&&c>=t-total)readDone=performance.now()-t2;}});}
 catch(e){error=e.code;if(controller.signal.aborted)cancelMs=performance.now()-t2-spec.cancelAt;}
 const tImport=performance.now()-t2;run=false;
 const out={rows,width,cells:rows*width,sourceBytes:blob.size,ms:{discover:tDiscover,validate:tValidate,import:tImport,parseAndStage:readDone,registerAfterParse:readDone===null?null:tImport-readDone},maxMainThreadGapMs:gap,invalid:v.invalid,error,cancelMs};
 if(r){
  out.registered={rows:r.dataset.rowCount,columns:r.dataset.columnCount};
  const ids=r.dataset.columns.map(c=>c.id),numeric=r.dataset.columns.filter(c=>['number','integer'].includes(c.type)).map(c=>c.id).slice(0,10);
  const q=async f=>{const s=performance.now();for(let k=0;k<10;k++)await f(k);return (performance.now()-s)/10;};
  const pageCols=ids.slice(0,Math.min(10,ids.length));
  out.ms.range1000=await q(k=>session.request('range',{datasetId:r.dataset.id,version:1,offset:(k*7919)%Math.max(1,rows-1000),limit:Math.min(1000,Math.floor(100000/pageCols.length)),columnIds:pageCols}));
  if(numeric.length){const lim=Math.min(rows,Math.floor(100000/numeric.length));
   // Bounded statistical path: numeric projection (<=100,000 cells per the
   // response budget) and a mean/variance computed from the transferred buffers.
   if(rows*numeric.length<=100000){out.ms.projectNumeric=await q(()=>session.request('projectNumeric',{datasetId:r.dataset.id,version:1,columnIds:numeric}));}
   const s=performance.now();const pr=await session.request('range',{datasetId:r.dataset.id,version:1,offset:0,limit:Math.min(1000,lim),columnIds:numeric});let sum=0,sq=0,n=0;for(const c of pr.columns)for(const x of c.values)if(typeof x==='number'){sum+=x;sq+=x*x;n++;}out.ms.statsPage=performance.now()-s;out.statsCheck={n,mean:sum/n};
  }
  out.datasetId=r.dataset.id;out.registryBytes=(await session.request('list')).usage.bytes??null;
 }
 return out;
}
async function pageJsMemory(){if(!self.crossOriginIsolated||typeof performance.measureUserAgentSpecificMemory!=='function')return null;try{return (await performance.measureUserAgentSpecificMemory()).bytes;}catch{return null;}}
async function pageDelete(id){const {session}=window.__bench;const l=await session.request('list');for(const d of l.datasets)if(!id||d.id===id)await session.request('delete',{id:d.id,version:d.version});return (await session.request('list')).usage;}
const specs={
 'numeric-10k':{format:'csv',rows:1000,width:10},'numeric-100k':{format:'csv',rows:10000,width:10},'numeric-500k':{format:'csv',rows:50000,width:10},
 'numeric-1M':{format:'csv',rows:100000,width:10},'numeric-2M':{format:'csv',rows:200000,width:10},'numeric-5M':{format:'csv',rows:50000,width:100},'tall-5M':{format:'csv',rows:500000,width:10},
 'wide-5M':{format:'csv',rows:2500,width:2000},'mixed-5M':{format:'csv',rows:500000,width:10,kind:'mixed'},
 'sparse-1M':{format:'csv',rows:100000,width:10,kind:'sparse'},'text-hc':{format:'csv',rows:400000,width:4,kind:'text-hc'},'json-1M':{format:'json',rows:100000,width:10},'tsv-1M':{format:'tsv',rows:100000,width:10},
 'repeat-1Mx5':{format:'csv',rows:100000,width:10,repeat:5},'cancel-5M':{format:'csv',rows:500000,width:10,cancelAt:1500}
};
// text-hc: 3 text columns x 30,000 distinct labels each (about 0.7M dictionary
// metadata units, within the 1M ceiling).
// Shapes at the 5,000,000-cell ceiling: numeric-5M 50,000 x 100 (balanced),
// tall-5M 500,000 x 10 (row ceiling), wide-5M 2,500 x 2,000 (column ceiling).
const settle=ms=>new Promise(r=>setTimeout(r,ms));

async function openBenchmarkPage(browser,description){
 const page=await browser.newPage();
 const url='http://127.0.0.1:'+port+'/';
 const options={waitUntil:'domcontentloaded'};
 try{
  await page.goto(url,options);
 }catch(error){
  if(error.name!=='TimeoutError')throw error;
  // Retry startup before loading the worker or recording a baseline sample.
  console.warn(description+': benchmark navigation timed out before measurement; retrying once.');
  await page.goto(url,options);
 }
 return page;
}

const report={version:7,label,root,generatedAt:new Date().toISOString(),commit:process.env.PYPLOT_COMMIT??null,trials,repeatWarmups:1,wideRecoveryWarmups:1,wideRecoveryProbes:2,gcMethod:'Playwright page.requestGC before every post-delete PSS sample',preImportGcCases:['mixed-5M'],workerGcEngines:['chromium'],memoryMethod:'sampled whole-browser process-tree PSS (Linux /proc smaps_rollup), 50 ms polling; post-delete and mixed-5M pre-import samples follow requested GC; misses short peaks; not a JS heap measurement',engines:[]};
try{
 for(const name of engines){
  const engine={chromium,webkit}[name];const entry={engine:name,cases:{}};report.engines.push(entry);
  for(const c of cases){
   const spec={...specs[c],name:c};if(!specs[c])throw Error('Unknown case '+c);entry.cases[c]=[];
   if(!sources.has(c))sources.set(c,await writeSource(c,spec));
   for(let t=0;t<trials;t++){
    const host=await engine.launchServer({headless:true,...(name==='chromium'?{args:['--js-flags=--expose-gc','--enable-blink-features=ForceEagerMeasureMemory'],...(executablePath?{executablePath}:{})}:{})});
    const browser=await engine.connect(host.wsEndpoint());const pid=host.process().pid;
    try{try{
     const page=await openBenchmarkPage(browser,label+' '+name+' '+c+' #'+t);entry.version=browser.version();
     await page.evaluate(()=>import('/pyplot/core/session.mjs'));await settle(300);
     // Post-delete PSS is a retained-memory signal only after the engine has
     // had an explicit collection opportunity. Without this, WebKit can keep
     // an entire unreachable typed-array store until a later heuristic GC and
     // make collection timing look like a live registry leak.
     // The page request does not reach workers. In Chromium the workspace worker
     // could keep about 50 MiB of finished validation work, or not, so the same
     // import measured near 95 or 150 MiB. Collect there too, in both trees.
     const collect=async()=>{
      await page.requestGC();
      if(name==='chromium'){
       const workers=page.workers();if(!workers.length)throw Error('No workspace worker to collect');
       await Promise.all(workers.map(worker=>worker.evaluate(()=>{globalThis.gc();globalThis.gc();})));
      }
      await settle(1500);
     };
     // A browser's first full import initializes parser modules, workers, JIT
     // code and allocator arenas. Exclude that one-time startup cost from the
     // repeat leak signal, then keep the original five measured cycles and
     // strict post-delete growth gate. The warm-up itself must import exactly
     // and leave the registry empty or the trial fails before measurement.
     if(spec.repeat){
      await page.evaluate(pageImport,spec);await page.evaluate(pageDiscover);await page.evaluate(pageValidate);
      const warm=await page.evaluate(pageImportPhase);
      if(warm.error||warm.invalid!==0||warm.registered?.rows!==spec.rows||warm.registered?.columns!==spec.width)throw Error('Repeat warm-up import was not exact');
      const usage=await page.evaluate(pageDelete,warm.datasetId);if(usage?.cells!==0)throw Error('Repeat warm-up did not release registry cells');
      await collect();
     }
     const baseline=await treePss(pid);let peak=baseline,stop=false,samples=0,phase=false,phasePeak=0,recoverySampling=false,recoveryPeak=0;
     const sampler=(async()=>{while(!stop){const v=await treePss(pid);peak=Math.max(peak,v);if(phase)phasePeak=Math.max(phasePeak,v);if(recoverySampling)recoveryPeak=Math.max(recoveryPeak,v);samples++;await settle(50);}})();
     const runs=[];
     for(let k=0;k<(spec.repeat??1);k++){
      // Settled PSS after each preparation phase (generation, discovery, validation).
      const phasePss={};
      for(const [name,fn,arg] of [['load',pageImport,spec],['discover',pageDiscover],['validate',pageValidate]]){await page.evaluate(fn,arg);await settle(800);phasePss[name]=await treePss(pid)-baseline;}
      // Registration-path increment: peak during the import phase above the
      // settled level after the source was generated, discovered and validated.
      // Mixed validation can leave about 50 MiB of short-lived allocations until
      // the next collection. Measure after the same collection opportunity in
      // both trees so leftover validation work cannot hide registration memory.
      if(report.preImportGcCases.includes(c))await collect();
      const jsPre=await page.evaluate(pageJsMemory);
      const preImport=await treePss(pid);phasePeak=preImport;phase=true;
      const r=await page.evaluate(pageImportPhase);phase=false;r.preImportBytes=preImport-baseline;r.phaseSettledBytes=phasePss;r.importPhaseIncrementBytes=phasePeak-preImport;
      await settle(1000);r.retainedBytes=await treePss(pid)-baseline;
      r.jsHeap={preImport:jsPre,afterImport:await page.evaluate(pageJsMemory)};
      if(spec.repeat){r.usageAfterDelete=await page.evaluate(pageDelete,r.datasetId);await collect();r.afterDeleteBytes=await treePss(pid)-baseline;}
      runs.push(r);
     }
     const first=runs[0];let afterDelete=null;
     if(!spec.repeat&&first.datasetId){first.usageAfterDelete=await page.evaluate(pageDelete,first.datasetId);await collect();afterDelete=await treePss(pid)-baseline;first.jsHeap.afterDelete=await page.evaluate(pageJsMemory);}
     // Freeze the one-shot peak before any recovery cycles. Mixing later cycles
     // into this value double-counts allocator reuse and is not the documented
     // incremental peak measurement.
     const firstPeak=peak;
     // A one-shot wide import initializes allocator arenas. Run one exact
     // unmeasured recovery warm-up, then a third exact cycle whose peak and
     // post-delete plateau measure steady-state reuse/leak behavior.
     let recoveryWarmup=null,recoveryProbes=null;
     if(c==='wide-5M'&&first.datasetId){
      await page.evaluate(pageImport,spec);await page.evaluate(pageDiscover);await page.evaluate(pageValidate);
      const warm=await page.evaluate(pageImportPhase);
      warm.usageAfterDelete=await page.evaluate(pageDelete,warm.datasetId);await collect();
      warm.afterDeleteBytes=await treePss(pid)-baseline;
      recoveryWarmup={afterDeleteBytes:warm.afterDeleteBytes,error:warm.error,invalid:warm.invalid,registered:warm.registered,registryBytes:warm.registryBytes,usageAfterDelete:warm.usageAfterDelete};
      recoveryProbes=[];
      for(let q=0;q<report.wideRecoveryProbes;q++){
       const recoveryBase=await treePss(pid);recoveryPeak=recoveryBase;recoverySampling=true;
       await page.evaluate(pageImport,spec);await page.evaluate(pageDiscover);await page.evaluate(pageValidate);
       const probe=await page.evaluate(pageImportPhase);
       probe.usageAfterDelete=await page.evaluate(pageDelete,probe.datasetId);await collect();recoverySampling=false;
       probe.afterDeleteBytes=await treePss(pid)-baseline;
       recoveryProbes.push({peakIncrementalBytes:recoveryPeak-recoveryBase,afterDeleteBytes:probe.afterDeleteBytes,error:probe.error,invalid:probe.invalid,registered:probe.registered,registryBytes:probe.registryBytes,usageAfterDelete:probe.usageAfterDelete});
      }
     }
     stop=true;await sampler;
     const rec={trial:t,...first,peakIncrementalBytes:firstPeak-baseline,baselineBytes:baseline,afterDeleteBytes:spec.repeat?runs.at(-1).afterDeleteBytes:afterDelete,samples,...(recoveryProbes?{recoveryWarmup,recoveryProbes}:{})};
     if(spec.repeat)rec.repeats=runs.map(r=>({importMs:r.ms.import,retainedBytes:r.retainedBytes,afterDeleteBytes:r.afterDeleteBytes,error:r.error,invalid:r.invalid,registered:r.registered,registryBytes:r.registryBytes,usageAfterDelete:r.usageAfterDelete}));
     entry.cases[c].push(rec);
     console.log(label+' '+name+' '+c+' #'+t+': '+JSON.stringify({phasesMB:Object.fromEntries(Object.entries(first.phaseSettledBytes??{}).map(([k,v])=>[k,Math.round(v/1048576)])),importMs:Math.round(first.ms.import),importPhaseIncMB:Math.round(first.importPhaseIncrementBytes/1048576),jsMB:first.jsHeap&&Object.fromEntries(Object.entries(first.jsHeap).map(([k,v])=>[k,v==null?null:Math.round(v/1048576)])),peakMB:Math.round(rec.peakIncrementalBytes/1048576),retainedMB:Math.round(first.retainedBytes/1048576),afterDeleteMB:rec.afterDeleteBytes===null?null:Math.round(rec.afterDeleteBytes/1048576),error:first.error,cancelMs:first.cancelMs}));
    }catch(e){entry.cases[c].push({trial:t,error:'HARNESS: '+String(e.message).slice(0,300)});console.log(label+' '+name+' '+c+' #'+t+': harness error '+String(e.message).slice(0,200));}
    }finally{await browser.close();await host.close();}
   }
  }
 }
 await mkdir(resolve(out,'..'),{recursive:true});await writeFile(out,JSON.stringify(report,null,1));
 // A case fails when the import was not exact (or a cancellation did not cancel).
 const broken=[];
 for(const e of report.engines)for(const [c,list] of Object.entries(e.cases))for(const r of list){
  const spec=specs[c];
  if(spec.cancelAt){if(r.error!=='ABORTED')broken.push(e.engine+' '+c+': expected ABORTED, got '+r.error);continue;}
  if(r.error||r.invalid!==0||r.registered?.rows!==spec.rows||r.registered?.columns!==spec.width)broken.push(e.engine+' '+c+': '+JSON.stringify({error:r.error,invalid:r.invalid,registered:r.registered}));
  for(const x of r.repeats??[])if(x.error||x.invalid!==0||x.registered?.rows!==spec.rows||x.registered?.columns!==spec.width||x.usageAfterDelete?.cells!==0)broken.push(e.engine+' '+c+' repeat: '+JSON.stringify({error:x.error,invalid:x.invalid,registered:x.registered,usageAfterDelete:x.usageAfterDelete}));
 }
 if(broken.length){console.error('Registry benchmark failures:\n'+broken.join('\n'));process.exitCode=1;}
}finally{server.close();}
