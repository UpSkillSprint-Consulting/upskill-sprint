import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium,webkit} from 'playwright';

const current=process.cwd(),out=resolve('artifacts/pyplot-benchmarks');
const fixture='/scripts/pyplot-fixtures/explorer-benchmark.worker.mjs';
const shapes=[[10000,4],[50000,8],[100000,12],[500000,10],[2500,2000]];
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>PyPlot explorer benchmark</title>');return;}
 if(path!==fixture&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+\.mjs$/.test(path)){res.writeHead(404).end();return;}
 try{const content=await readFile(resolve(current,'.'+path));res.setHeader('Content-Type','text/javascript');res.end(content);}
 catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));

async function pss(pid){
 if(process.platform!=='linux')return null;
 const records=await Promise.all((await readdir('/proc')).filter(id=>/^\d+$/.test(id)).map(async id=>{
  try{const stat=await readFile('/proc/'+id+'/stat','utf8');return [Number(id),Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])];}
  catch{return null;}
 }));
 const ids=new Set([pid]);
 for(let size;size!==ids.size;){size=ids.size;for(const record of records)if(record&&ids.has(record[1]))ids.add(record[0]);}
 let bytes=0;
 for(const id of ids)try{
  const m=/^Pss:\s+(\d+) kB/m.exec(await readFile('/proc/'+id+'/smaps_rollup','utf8'));
  if(m)bytes+=Number(m[1])*1024;
 }catch{}
 return bytes||null;
}

const report={candidate:process.env.PYPLOT_PR_HEAD_SHA??null,checkout:process.env.GITHUB_SHA??null,
 memory:'Linux sampled browser process-tree PSS. Includes workers and browser overhead, can miss short peaks.',engines:[]};
try{
 for(const engine of [chromium,webkit]){
  const boundary=await engine.launchServer({headless:true});
  try{
   const browser=await engine.connect(boundary.wsEndpoint());
   const page=await browser.newPage();
   await page.goto('http://127.0.0.1:'+server.address().port);
   const cases=[];report.engines.push({name:engine.name(),version:browser.version(),cases});
   for(const [shape,[rows,width]] of shapes.entries()){
    const setup=await page.evaluate(async({fixture,shape})=>{
     const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
     const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
     const start=performance.now(),data=await client.request('seed',{shape});
     window.benchmark={client,data};
     return {seedMs:performance.now()-start};
    },{fixture,shape});
    await page.requestGC();
    const pid=boundary.process().pid,baseline=await pss(pid);
    let peak=baseline,inFlight=false,sampleCount=baseline?1:0,sampleResult;
    const timer=setInterval(()=>{
     if(inFlight)return;inFlight=true;
     sampleResult=pss(pid).then(value=>{if(value!==null){peak=Math.max(peak??0,value);sampleCount++;}}).finally(()=>{inFlight=false;});
    },50);
    let result;
    try{result=await page.evaluate(async()=>{
     const {client,data}=window.benchmark,pin={datasetId:data.id,version:data.version},columnId=data.columns[0].id;
     const request=(op,args,signal)=>client.request(op,{...pin,...args},{signal});
     const elapsed=async fn=>{const started=performance.now(),value=await fn();return {ms:performance.now()-started,value};};
     let last=performance.now(),maxGap=0;
     const sampler=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now;},10);
     try{
      const initial=await elapsed(()=>request('explorerPage',{}));
      const samples=[];
      for(let i=0;i<3;i++){
       const sort=await elapsed(()=>request('explorerPage',{query:{sort:{columnId,direction:'asc'}}}));
       const cached=await elapsed(()=>request('explorerPage',{offset:64,query:{sort:{columnId,direction:'asc'}}}));
       const search=await elapsed(()=>request('explorerPage',{query:{search:'unmatched measurement '+i}}));
       const profile=await elapsed(()=>request('explorerProfile',{columnId}));
       if(sort.value.rows[0].values[0].value!==1||cached.value.rows[0].values[0].value!==65||
          search.value.total!==0||profile.value.counts.valid!==data.rowCount)throw Error('Explorer benchmark result mismatch');
       samples.push({sortMs:sort.ms,cachedTileMs:cached.ms,searchMs:search.ms,profileMs:profile.ms});
      }
      const control=new AbortController();
      const pending=request('explorerPage',{query:{search:'a new query for cancellation'}},control.signal);
      const begin=performance.now();control.abort();
      const code=await pending.then(()=>null,error=>error.code),cancelMs=performance.now()-begin;
      return {initialMs:initial.ms,initialRows:initial.value.rows.length,initialColumns:initial.value.columns.length,
       maxMainThreadGapMs:maxGap,samples,cancelMs,cancelCode:code};
     }finally{clearInterval(sampler);}
    });}finally{clearInterval(timer);await sampleResult;}
    assert.equal(result.initialRows,80);assert.equal(result.initialColumns,Math.min(12,width));
    assert.equal(result.cancelCode,'ABORTED');assert.ok(result.cancelMs<1000);
    assert.ok(result.maxMainThreadGapMs<1000);
    assert.ok(result.samples.every(s=>s.sortMs<10000&&s.searchMs<10000&&s.profileMs<10000&&s.cachedTileMs<1000));
    await page.evaluate(()=>{window.benchmark.client.close();delete window.benchmark;});
    await page.requestGC();
    const after=await pss(pid);
    const entry={rows,width,...setup,...result,baselinePss:baseline,peakPss:peak,afterWorkerClosePss:after,sampleCount};
    cases.push(entry);console.log(engine.name(),JSON.stringify(entry));
   }
   await page.close();await browser.close();
  }finally{await boundary.close();}
 }
}finally{
 await mkdir(out,{recursive:true});
 await writeFile(resolve(out,'explorer.json'),JSON.stringify(report,null,2));
 await new Promise(r=>server.close(r));
}
