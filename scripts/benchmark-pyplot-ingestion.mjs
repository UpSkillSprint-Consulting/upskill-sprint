import {chromium,webkit} from 'playwright';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';
const root=process.cwd();
const server=createServer(async(req,res)=>{const path=new URL(req.url,'http://localhost').pathname;if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Ingestion benchmark</title>');return;}const fixture=['/test-fixtures/ingestion-parent.mjs','/test-fixtures/ingestion-child.mjs'].includes(path);if(!fixture&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+\.mjs$/.test(path)){res.writeHead(404).end();return;}try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(root,fixture?'scripts/pyplot-fixtures/'+path.split('/').pop():'.'+path)));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
// Linux /proc PSS sums proportional resident pages of the entire browser
// process tree, including both workers, not an isolated JS heap measurement.
// Polling can miss short peaks. Record sample count and cadence.
async function treePss(pid){
 const all=await readdir('/proc');const records=await Promise.all(all.filter(x=>/^\d+$/.test(x)).map(async x=>{try{const s=await readFile('/proc/'+x+'/stat','utf8');return [Number(x),Number(s.slice(s.lastIndexOf(')')+2).split(' ')[1])];}catch{return null;}}));
 const ids=new Set([pid]);let changed=true;while(changed){changed=false;for(const r of records){if(r&&ids.has(r[1])&&!ids.has(r[0])){ids.add(r[0]);changed=true;}}}
 let bytes=0,read=0;for(const id of ids){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8');const m=/^Pss:\s+(\d+) kB/m.exec(s);if(m){bytes+=Number(m[1])*1024;read++;}}catch{}}
 return {bytes,processes:read,expectedProcesses:ids.size};
}
const report={version:1,...benchmarkRevision(),memoryMethod:'Linux browser process-tree sampled PSS; includes parent and child workers, browser overhead; not exact peak',engines:[]};
try{
 for(const engine of [chromium,webkit]){
  // launchServer exposes the browser root process PID; fresh browser per case.
  const entry={engine:engine.name(),cases:[]};report.engines.push(entry);
  for(const [rows,columns,profile='numeric'] of [[10000,10],[50000,10],[100000,10],[500000,10],[2500,2000],[500000,10,'mixed'],[2500,2000,'mixed'],[10000,10,'text'],[14000,10,'text'],[70,2000,'text']]){
   const host=await engine.launchServer({headless:true});let browser;try{
    browser=await engine.connect(host.wsEndpoint());entry.version=browser.version();const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);const pid=host.process().pid;
    const baseline=await treePss(pid);let peak=baseline.bytes,samples=0,partialSamples=0,maxSampleGapMs=0,lastSample=performance.now(),stop=false;
    const sampler=(async()=>{while(!stop){const v=await treePss(pid);const now=performance.now();maxSampleGapMs=Math.max(maxSampleGapMs,now-lastSample);lastSample=now;if(v.processes){peak=Math.max(peak,v.bytes);samples++;if(v.processes!==v.expectedProcesses)partialSamples++;}await new Promise(r=>setTimeout(r,10));}})();
    let outcome;try{outcome=await page.evaluate(async({rows,columns,profile})=>{
     let last=performance.now(),maxGap=0;const timer=setInterval(()=>{const n=performance.now();maxGap=Math.max(maxGap,n-last);last=n;},10);
     const run=mode=>new Promise((resolve,reject)=>{const w=new Worker('/test-fixtures/ingestion-parent.mjs',{type:'module'});let cancelAt=null;const t=setTimeout(()=>{w.terminate();reject(Error('Ingestion benchmark timeout'));},60000);w.onmessage=e=>{if(e.data.kind==='cancelling'){cancelAt=performance.now();return;}clearTimeout(t);w.terminate();resolve({...e.data,cancelNotificationToResultMs:cancelAt===null?null:performance.now()-cancelAt});};w.onerror=e=>{clearTimeout(t);w.terminate();reject(Error(e.message));};w.postMessage({rows,columns,mode,profile});});
     try{const success=await run('success'),cancel=await run('cancel-after-batch');return {success,cancel,maxMainThreadTimerGapMs:maxGap};}finally{clearInterval(timer);}
    },{rows,columns,profile});}finally{stop=true;await sampler;}
    assert.equal(outcome.success.ok,true,JSON.stringify(outcome));assert.equal(outcome.success.rows,rows);assert.equal(outcome.success.cells,rows*columns);if(profile==='numeric')assert.equal(outcome.success.bytes,rows*columns*9);else if(profile==='text'){assert.equal(outcome.success.bytes,rows*columns*20);assert.equal(outcome.success.stringUnits,rows*columns*6);assert.ok(outcome.success.metadataUnits<=1000000);}else{assert.ok(outcome.success.bytes>=rows*columns*13);assert.ok(outcome.success.stringUnits>0&&outcome.success.stringUnits<=16000000);}assert.equal(outcome.success.first,profile==='text'?'000000':7);assert.equal(outcome.cancel.ok,false);assert.equal(outcome.cancel.code,'ABORTED');assert.ok(outcome.cancel.cancelNotificationToResultMs!==null);assert.ok(baseline.processes&&samples,'PSS sampling unavailable');
    const result={rows,columns,profile,cells:rows*columns,...outcome,memory:{baselinePssBytes:baseline.bytes,peakSampledPssBytes:peak,peakDeltaBytes:Math.max(0,peak-baseline.bytes),samples,partialSamples,maxSampleGapMs}};entry.cases.push(result);console.log(engine.name(),JSON.stringify(result));
   }finally{await browser?.close();await host.close();}
  }
 }
}finally{await mkdir('artifacts/pyplot-benchmarks',{recursive:true});await writeFile('artifacts/pyplot-benchmarks/ingestion.json',JSON.stringify(report,null,2));await new Promise(r=>server.close(r));}
