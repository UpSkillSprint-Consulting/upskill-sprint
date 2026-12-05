import {chromium,webkit} from 'playwright';
import {deflateRawSync} from 'node:zlib';
import {createServer} from 'node:http';
import {readFile,readdir,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';
const MiB=1048576;
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(b){let c=0xffffffff;for(const x of b)c=crcTable[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function archive(specs){
 const local=[],central=[];let offset=0;
 for(const [i,{raw,method}] of specs.entries()){
  const n=Buffer.from('xl/entry-'+i+'.xml'),b=method===8?deflateRawSync(raw):raw,check=crc(raw),l=Buffer.alloc(30),c=Buffer.alloc(46);
  l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(check,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(raw.length,22);l.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(check,16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  local.push(l,n,b);central.push(c,n);offset+=l.length+n.length+b.length;
 }
 const e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(specs.length,8);e.writeUInt16LE(specs.length,10);e.writeUInt32LE(central.reduce((n,b)=>n+b.length,0),12);e.writeUInt32LE(offset,16);
 return new Blob([...local,...central,e]);
}
async function treePss(pid){
 const all=await readdir('/proc');const records=await Promise.all(all.filter(x=>/^\d+$/.test(x)).map(async x=>{try{const s=await readFile('/proc/'+x+'/stat','utf8');return [Number(x),Number(s.slice(s.lastIndexOf(')')+2).split(' ')[1])];}catch{return null;}}));
 const ids=new Set([pid]);let changed=true;while(changed){changed=false;for(const r of records){if(r&&ids.has(r[1])&&!ids.has(r[0])){ids.add(r[0]);changed=true;}}}
 let bytes=0,read=0;for(const id of ids){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8');const m=/^Pss:\s+(\d+) kB/m.exec(s);if(m){bytes+=Number(m[1])*1024;read++;}}catch{}}
 return {bytes,processes:read,expectedProcesses:ids.size};
}

// The generated fixture is intentionally neither real workbook content nor parser evidence.
// Vary the first 256 bytes of each 4096-byte block to keep deflate below 100:1.
function fixture(mib,method,mode,entries=1){
 const raw=Buffer.alloc(mib*MiB/entries);let x=12345;
 if(mode!=='ratio-reject'){
  const pattern=Buffer.alloc(4096);
  for(let i=0;i<pattern.length;i++){x=(Math.imul(x,1664525)+1013904223)>>>0;pattern[i]=x>>>24;}
  for(let i=0;i<raw.length;i+=pattern.length){
   pattern.copy(raw,i);
   for(let j=0;j<256;j++){x=(Math.imul(x,1664525)+1013904223)>>>0;raw[i+j]=x>>>24;}
  }
 }
 const blob=archive(Array.from({length:entries},()=>({raw,method})));
 return blob;
}
let payload=null;
const workerSource=`import {inspectBoundedZip,readZipEntry} from '/pyplot/core/zip-container.mjs';
import {inflateRawBounded} from '/pyplot/core/deflate-bounded.mjs';
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
self.onmessage=async({data:{mode,decoder}})=>{
 const ctl=new AbortController();let bytes=0,chunks=0,maxChunkBytes=0,sourceBytes=0,inspectMs=null,extractMs=null,stage='fetch';
 const t=performance.now();
 try{
  const response=await fetch('/archive.zip',{cache:'no-store'});
  if(!response.ok)throw Error('fixture fetch failed');
  const blob=await response.blob();sourceBytes=blob.size;
  stage='inspect';const start=performance.now();
  const a=await inspectBoundedZip(blob,{signal:ctl.signal});inspectMs=performance.now()-start;
  stage='extract';const extract=performance.now();
  let count=0,entriesRead=0;
  const consume=b=>{bytes+=b.byteLength;chunks++;maxChunkBytes=Math.max(maxChunkBytes,b.byteLength);if(mode==='cancel')ctl.abort();};
  for(const entry of a.entries){
   if(decoder==='bounded-candidate'){
    if(entry.method!==8)throw Error('candidate fixture requires DEFLATE');
    const input=new Uint8Array(await blob.slice(entry.offset,entry.offset+entry.compressedBytes).arrayBuffer());
    let entryBytes=0,crc=0xffffffff,delivered=0;
    for(const b of inflateRawBounded(input,entry.expandedBytes,{signal:ctl.signal})){
     for(const x of b)crc=crcTable[(crc^x)&255]^(crc>>>8);
     entryBytes+=b.length;consume(b);
     if(ctl.signal.aborted){const e=Error('candidate extraction cancelled');e.code='ABORTED';throw e;}
     if(++delivered%16===0)await new Promise(r=>setTimeout(r,0));
    }
    if(entryBytes!==entry.expandedBytes||((crc^0xffffffff)>>>0)!==entry.crc)throw Error('candidate fixture CRC or size mismatch');
    count+=entryBytes;
   }else count+=await readZipEntry(a,entry,{signal:ctl.signal,onChunk:consume});
   entriesRead++;
  }
  extractMs=performance.now()-extract;
  self.postMessage({ok:true,stage,sourceBytes,bytes,chunks,maxChunkBytes,count,entriesRead,declaredBytes:a.expandedBytes,inspectMs,extractMs,totalMs:performance.now()-t});
 }catch(e){self.postMessage({ok:false,stage,code:e.code??null,message:e.message,sourceBytes,bytes,chunks,maxChunkBytes,inspectMs,extractMs,totalMs:performance.now()-t});}
};`;
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 res.setHeader('Cache-Control','no-store');
 if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Archive benchmark</title>');return;}
 if(path==='/archive-worker.mjs'){res.setHeader('Content-Type','text/javascript');res.end(workerSource);return;}
 if(path==='/archive.zip'&&payload){res.setHeader('Content-Type','application/zip');res.setHeader('Content-Length',payload.length);res.end(payload);return;}
 if(!/^\/pyplot\/core\/[a-z-]+\.mjs$/.test(path)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(await readFile(resolve(process.cwd(),'.'+path)));}catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const report={version:1,...benchmarkRevision(),memoryMethod:'Linux whole-browser process-tree sampled PSS, including worker and blob; server excluded; not exact peak or isolated heap',policy:{sourceMiB:50,expandedMiB:200,entryRatio:100},engines:[]};
try{
 for(const engine of [chromium,webkit]){
  const entry={engine:engine.name(),cases:[]};report.engines.push(entry);
  for(const [mib,method,mode='success',entries=1,repeats=1,decoder='native'] of [[1,0],[16,0],[32,0],[16,8],[64,8],[200,8],[16,8,'cancel'],[16,8,'ratio-reject'],[201,8,'expanded-reject'],[200,8,'success',8],[201,8,'expanded-reject',3],[32,8,'success',8,3],[16,8,'success',1,1,'bounded-candidate'],[64,8,'success',1,1,'bounded-candidate'],[200,8,'success',1,1,'bounded-candidate'],[200,8,'success',8,1,'bounded-candidate'],[16,8,'cancel',1,1,'bounded-candidate'],[32,8,'success',8,3,'bounded-candidate']]){
   payload=Buffer.from(await fixture(mib,method,mode,entries).arrayBuffer());
   assert.ok(payload.length<=50*MiB,'fixture source exceeds policy');
   // Single-entry ZIP: local header contains compressed size.
   const compressed=payload.readUInt32LE(18),ratio=mib*MiB/entries/compressed;
   if(mode==='ratio-reject')assert.ok(ratio>100);else assert.ok(ratio<=100);
   const host=await engine.launchServer({headless:true});let browser;
   try{
    browser=await engine.connect(host.wsEndpoint());entry.version=browser.version();
    const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
    const pid=host.process().pid,baseline=await treePss(pid);
    let peak=baseline.bytes,samples=0,partialSamples=0,maxSampleGapMs=0,lastSample=performance.now(),stop=false;
    const sampler=(async()=>{while(!stop){const v=await treePss(pid);const now=performance.now();maxSampleGapMs=Math.max(maxSampleGapMs,now-lastSample);lastSample=now;if(v.processes){peak=Math.max(peak,v.bytes);samples++;if(v.processes!==v.expectedProcesses)partialSamples++;}await new Promise(r=>setTimeout(r,10));}})();
    let outcome;const iterations=[];
    try{for(let iteration=0;iteration<repeats;iteration++){const before=await treePss(pid);outcome=await page.evaluate(({mode,decoder})=>new Promise((resolve,reject)=>{
     let last=performance.now(),maxGap=0;
     const timer=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now;},10);
     const worker=new Worker('/archive-worker.mjs',{type:'module'});
     const cleanup=()=>{clearInterval(timer);clearTimeout(timeout);worker.terminate();};
     const timeout=setTimeout(()=>{cleanup();reject(Error('archive benchmark timeout'));},90000);
     worker.onmessage=e=>{cleanup();resolve({...e.data,maxMainThreadTimerGapMs:maxGap});};
     worker.onerror=e=>{cleanup();reject(Error(e.message));};
     worker.postMessage({mode,decoder});
    }),{mode,decoder});await new Promise(r=>setTimeout(r,500));const after=await treePss(pid);iterations.push({iteration:iteration+1,outcome,beforePssBytes:before.bytes,after500msPssBytes:after.bytes,beforeComplete:before.processes===before.expectedProcesses,afterComplete:after.processes===after.expectedProcesses});}}finally{stop=true;await sampler;}
    const result={mib,method,mode,decoder,ratio,entries,repeats,iterations,...outcome,memory:{baselinePssBytes:baseline.bytes,peakSampledPssBytes:peak,peakDeltaBytes:Math.max(0,peak-baseline.bytes),samples,partialSamples,maxSampleGapMs}};
    entry.cases.push(result);console.log(engine.name(),JSON.stringify(result));
    assert.ok(baseline.processes&&samples,'PSS sampling unavailable');
    for(const {outcome} of iterations){assert.equal(outcome.sourceBytes,payload.length);
    if(mode==='success'){assert.equal(outcome.ok,true,JSON.stringify(outcome));assert.equal(outcome.bytes,mib*MiB);assert.equal(outcome.count,outcome.bytes);assert.equal(outcome.declaredBytes,outcome.bytes);assert.equal(outcome.entriesRead,entries);assert.ok(outcome.chunks>0);assert.ok(outcome.maxChunkBytes<=65536);}
    else if(mode==='cancel'){assert.equal(outcome.ok,false);assert.equal(outcome.code,'ABORTED');assert.equal(outcome.stage,'extract');assert.equal(outcome.chunks,1);assert.ok(outcome.bytes>0&&outcome.bytes<=65536);assert.equal(outcome.maxChunkBytes,outcome.bytes);}
    else{assert.equal(outcome.ok,false);assert.equal(outcome.code,'INVALID_ZIP');assert.equal(outcome.stage,'inspect');assert.equal(outcome.bytes,0);assert.match(outcome.message,/expansion limit/i);}}
   }finally{await browser?.close();await host.close();payload=null;}
  }
 }
}finally{await mkdir('artifacts/pyplot-benchmarks',{recursive:true});await writeFile('artifacts/pyplot-benchmarks/browser-archive.json',JSON.stringify(report,null,2));await new Promise(r=>server.close(r));}
