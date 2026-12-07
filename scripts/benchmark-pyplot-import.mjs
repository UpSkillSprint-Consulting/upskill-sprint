// Phase 1.3.1I/1.3.4/1.3.5 import capacity benchmark in real Chromium and WebKit.
// Uses the real session, worker client, workspace worker, ingestion child,
// adapters, typing, transport and registry, with a TEST-ONLY enabled bootstrap
// (scripts/pyplot-fixtures/live-import.worker.mjs). Role checks are simulated.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,normalize} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const playwrightModule=process.env.PYPLOT_PLAYWRIGHT_MODULE??'playwright';
const {chromium,webkit}=await import(playwrightModule);
const engines=(process.env.PYPLOT_ENGINES??'chromium,webkit').split(',');
const executablePath=process.env.PYPLOT_CHROME_PATH;
// Linux /proc PSS of the whole browser process tree (both workers, browser
// overhead); sampled, so short peaks can be missed. Not a JS heap measurement.
async function treePss(pid){
 const all=await readdir('/proc');const records=await Promise.all(all.filter(x=>/^\d+$/.test(x)).map(async x=>{try{const s=await readFile('/proc/'+x+'/stat','utf8');return [Number(x),Number(s.slice(s.lastIndexOf(')')+2).split(' ')[1])];}catch{return null;}}));
 const ids=new Set([pid]);let changed=true;while(changed){changed=false;for(const r of records){if(r&&ids.has(r[1])&&!ids.has(r[0])){ids.add(r[0]);changed=true;}}}
 let bytes=0;for(const id of ids){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8');const m=/^Pss:\s+(\d+) kB/m.exec(s);if(m)bytes+=Number(m[1])*1024;}catch{}}
 return bytes;
}
const types={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 try{
  if(path==='/'){res.setHeader('Content-Type','text/html');const html=await readFile(resolve(root,'pyplot/index.html'),'utf8');res.end(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));return;}
  let file=null;
  if(/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path))file='.'+path;
  else if(path==='/test-fixtures/live-import.worker.mjs')file='scripts/pyplot-fixtures/live-import.worker.mjs';
  else if(/^\/fixtures\/(?:xlsx|delimited|json)\/[A-Za-z0-9_.-]+$/.test(path))file='tests'+path;
  else if(path==='/pyplot/wizard.css')file='pyplot/wizard.css';
  if(!file){res.writeHead(404).end();return;}
  const abs=normalize(resolve(root,file));if(!abs.startsWith(root)){res.writeHead(404).end();return;}
  const ext=abs.slice(abs.lastIndexOf('.'));res.setHeader('Content-Type',types[ext]??'application/octet-stream');res.end(await readFile(abs));
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port;
// Each case runs in a fresh browser: generate the source in the page, then
// discover, validate and import through the real enabled workspace pipeline.
const cases=(process.env.PYPLOT_IMPORT_CASES??'csv-numeric-1M,csv-numeric-5M,csv-mixed-1M,json-records-1M,csv-wide-2M').split(',');
const report={version:1,generatedAt:new Date().toISOString(),commit:process.env.GITHUB_SHA??null,pullRequestHead:process.env.PYPLOT_PR_HEAD_SHA??null,memoryMethod:'sampled Linux whole-browser process-tree PSS (both workers and browser overhead); polling can miss short peaks; not a JS heap measurement',engines:[]};
try{
 for(const name of engines){
  const engine={chromium,webkit}[name];const entry={engine:name,cases:[]};report.engines.push(entry);
  for(const c of cases){
   const host=await engine.launchServer({headless:true,...(name==='chromium'&&executablePath?{executablePath}:{})});
   const browser=await engine.connect(host.wsEndpoint());const pid=host.process().pid;
   try{
    const page=await browser.newPage();await page.goto('http://127.0.0.1:'+port+'/');entry.version=browser.version();
    const baseline=await treePss(pid);let peak=baseline,samples=0,stop=false;
    const sampler=(async()=>{while(!stop){peak=Math.max(peak,await treePss(pid));samples++;await new Promise(r=>setTimeout(r,50));}})();
    const out=await page.evaluate(async c=>{
     const {WorkspaceSession}=await import('/pyplot/core/session.mjs');const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
     const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:o=>new DatasetWorkerClient({...o,workerFactory:()=>new Worker('/test-fixtures/live-import.worker.mjs',{type:'module'})})});
     await session.update({id:'bench'});const api=createWorkspaceApi({request:(op,args,opts)=>session.request(op,args,opts)});
     const [fmt,shape,size]=c.split('-');const cells=size==='5M'?5000000:size==='2M'?2000000:1000000;
     const width=shape==='wide'?2000:10,rows=cells/width;let blob,types;
     if(fmt==='csv'){const parts=[Array.from({length:width},(_,j)=>'c'+j).join(',')+'\n'];let chunk='';for(let i=0;i<rows;i++){let line='';for(let j=0;j<width;j++){line+=(j?',':'')+(shape==='mixed'&&j%3===1?'t'+((i*7+j)%5000):shape==='mixed'&&j%3===2?(i%11?'':(i%2?'true':'false')):(i*0.25+j));}chunk+=line+'\n';if(chunk.length>1<<20){parts.push(chunk);chunk='';}}parts.push(chunk);blob=new Blob(parts);types=Array.from({length:width},(_,j)=>shape==='mixed'&&j%3===1?'text':shape==='mixed'&&j%3===2?'boolean':'number');}
     else{const parts=['['];for(let i=0;i<rows;i++){const o={};for(let j=0;j<width;j++)o['c'+j]=j%2?'v'+(i%1000):i+j;parts.push((i?',':'')+JSON.stringify(o));}parts.push(']');blob=new Blob(parts);types=Array.from({length:width},(_,j)=>j%2?'text':'integer');}
     const phase=async(n,f)=>{try{return await f();}catch(e){throw Error(n+': '+e.code+' '+e.message);}};
     const t0=performance.now();const d=await phase('discover',()=>api.discoverSource({blob,source:{kind:fmt==='csv'?'clipboard':'manual'},format:fmt,options:fmt==='csv'?{delimiter:','}:{}}));const tDiscover=performance.now()-t0;
     const p=Object.values(d.discovery.previews)[0];
     const preview={rowCount:rows,columnCount:width,headers:p.headers.map((h,j)=>h??'Column '+(j+1)),rows:p.rows};
     const configuration={version:1,name:c,hasHeaders:true,columns:preview.headers.map((h,j)=>({id:'k'+j,name:h,type:types[j],roles:[]}))};
     const args={blob,source:{kind:fmt==='csv'?'clipboard':'manual'},format:fmt,options:fmt==='csv'?{delimiter:','}:{},configuration,preview};
     const t1=performance.now();const v=await phase('validate',()=>api.validateSource(args));const tValidate=performance.now()-t1;
     let gap=0,last=performance.now(),run=true;(function tick(){const n=performance.now();gap=Math.max(gap,n-last);last=n;if(run)setTimeout(tick,10);})();
     const t2=performance.now();let r,error=null;try{r=await api.importSource({...args,registrationKey:'bench_'+crypto.randomUUID().replace(/-/g,'')});}catch(e){error=e.code+': '+e.message;}const tImport=performance.now()-t2;run=false;
     return {case:c,sourceBytes:blob.size,rows,width,cells,ms:{discover:tDiscover,validate:tValidate,import:tImport},cellsPerSecondImport:error?null:Math.round(cells/(tImport/1000)),maxMainThreadGapMs:gap,invalid:v.invalid,registered:r?{rows:r.dataset.rowCount,columns:r.dataset.columnCount,bytes:r.bytes}:null,error};
    },c);
    stop=true;await sampler;await new Promise(r=>setTimeout(r,500));const after=await treePss(pid);
    entry.cases.push({...out,memory:{baselineBytes:baseline,peakBytes:peak,incrementalBytes:peak-baseline,afterBytes:after,samples}});
    console.log(name+' '+c+': '+JSON.stringify({ms:out.ms,error:out.error,incrementalPss:peak-baseline}));
   }finally{await browser.close();await host.close();}
  }
 }
 await mkdir(resolve(root,'artifacts/pyplot-benchmarks'),{recursive:true});
 await writeFile(resolve(root,'artifacts/pyplot-benchmarks/import.json'),JSON.stringify(report,null,1));
 // V-05/ARC-06: the benchmark fails when any case did not import exactly.
 const broken=report.engines.flatMap(e=>e.cases.filter(c=>c.error||c.invalid!==0||c.registered?.rows!==c.rows||c.registered?.columns!==c.width).map(c=>e.engine+' '+c.case+': '+(c.error??'registered '+JSON.stringify(c.registered)+' invalid '+c.invalid)));
 if(broken.length){console.error('Import benchmark failures:\n'+broken.join('\n'));process.exitCode=1;}
}finally{server.close();}
