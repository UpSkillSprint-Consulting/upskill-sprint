import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const root=process.cwd(),fixture='/scripts/pyplot-fixtures/validation-benchmark.worker.mjs';
const output=resolve(process.env.PYPLOT_PROFILING_OUT??'artifacts/pyplot-benchmarks/profiling.json');
const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const report={revision:benchmarkRevision(),platform:process.platform,
 memory:'Linux whole browser process-tree PSS, sampled at 50 ms. Data registry bytes and algorithm workspace ceilings are separate.',engines:[]};
const server=createServer(async(request,response)=>{
 const path=new URL(request.url,'http://localhost').pathname;
 if(path==='/'){response.setHeader('Content-Type','text/html');response.end('<!doctype html><title>PyPlot statistical benchmark</title>');return;}
 if(path!==fixture&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+\.mjs$/.test(path)){response.writeHead(404).end();return;}
 try{response.setHeader('Content-Type','text/javascript');response.end(await readFile(resolve(root,'.'+path)));}
 catch{response.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));

async function pss(rootPid){
 if(process.platform!=='linux')return null;
 const children=await Promise.all((await readdir('/proc')).filter(id=>/^\d+$/.test(id)).map(async id=>{
  try{const stat=await readFile('/proc/'+id+'/stat','utf8');return [Number(id),Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[1])];}
  catch{return null;}
 }));
 const tree=new Set([rootPid]);
 for(let count;count!==tree.size;){count=tree.size;for(const child of children)if(child&&tree.has(child[1]))tree.add(child[0]);}
 let bytes=0;
 for(const pid of tree)try{
  const value=/^Pss:\s+(\d+) kB/m.exec(await readFile('/proc/'+pid+'/smaps_rollup','utf8'));
  if(value)bytes+=Number(value[1])*1024;
 }catch{}
 return bytes||null;
}

try{
 for(const type of [chromium,webkit]){
  const boundary=await type.launchServer({headless:true});
  try{
   const browser=await type.connect(boundary.wsEndpoint()),cases=[];
   report.engines.push({name:type.name(),version:browser.version(),cases});
   for(const [shape,[rows,columns]] of shapes.entries()){
    const page=await browser.newPage();
    await page.goto('http://127.0.0.1:'+server.address().port);
    const pid=boundary.process().pid,emptyPss=await pss(pid);
    const seedMs=await page.evaluate(async({fixture,shape})=>{
     const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
     const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
     const start=performance.now(),data=await client.request('seed',{shape});
     const category=await client.request('register',{input:{name:'Campaign labels',source:{kind:'sample'},columns:[
      {name:'Unique ID',type:'text',roles:['identifier']},{name:'Segment',type:'text',roles:['nominal']}
     ],rows:Array.from({length:25000},(_,i)=>['unique-'+i,i%4===0?'Long label '.repeat(180):['Organic','Paid','Referral'][i%3]])}});
     window.profileQualification={client,data,category};
     return performance.now()-start;
    },{fixture,shape});
    await page.requestGC();
    const seededPss=await pss(pid);
    let peakPss=seededPss,sampleCount=seededPss===null?0:1,pending;
    const sampler=setInterval(()=>{
     if(pending)return;
     pending=pss(pid).then(value=>{if(value!==null){peakPss=Math.max(peakPss??0,value);sampleCount++;}}).finally(()=>{pending=null;});
    },50);
    let results;
    try{
     results=await page.evaluate(async()=>{
      const {client,data,category}=window.profileQualification;
      const pin={datasetId:data.id,version:1},other={datasetId:category.id,version:1};
      const one=data.columns[0].id,two=data.columns[4].id,categoryIds=category.columns.map(column=>column.id);
      const run=(args,options)=>client.request('statisticalProfile',args,options);
      const manage=args=>client.request('manageDatasets',args);
      let last=performance.now(),maxGap=0,maxResponseBytes=0;
      const timer=setInterval(()=>{const current=performance.now();maxGap=Math.max(maxGap,current-last);last=current;},10);
      const measure=async fn=>{
       const start=performance.now(),value=await fn(),ms=performance.now()-start;
       const serializationStart=performance.now(),json=JSON.stringify(value),serializationMs=performance.now()-serializationStart;
       maxResponseBytes=Math.max(maxResponseBytes,new TextEncoder().encode(json).byteLength);
       return {value,ms,serializationMs};
      };
      const samples=[];
      try{
       const before=(await manage({action:'list'})).resources;
       for(const bins of [12,23,40]){
        await manage({action:'select',pin:{id:data.id,version:1}});
        const overview=await measure(()=>run({...pin,kind:'overview',bins}));
        const basic=await measure(()=>run({...pin,columnIds:[one],detail:'summary',bins}));
        const distribution=await measure(()=>run({...pin,columnIds:[one],bins}));
        const cached=await measure(()=>run({...pin,columnIds:[one],bins}));
        const pair=await measure(()=>run({...pin,kind:'pair',columnIds:[one,two],bins}));
        await manage({action:'select',pin:{id:category.id,version:1}});
        const categories=await measure(()=>run({...other,columnIds:categoryIds,bins}));
        const duplicates=await measure(()=>run({...other,kind:'duplicates',columnIds:[categoryIds[1]],bins}));
        const measurement=distribution.value.columns[0];
        if(overview.value.overview.cells!==data.rowCount*data.columnCount||basic.value.columns[0].profile.histogram!==null||
          measurement.profile.histogram.bins.reduce((count,bin)=>count+bin.count,0)!==measurement.eligible||
          !cached.value.cached||!categories.value.columns[0].profile.limited||duplicates.value.duplicates.groups!==4||
          pair.value.pair.eligible+pair.value.pair.excluded!==data.rowCount||pair.value.pair.eligible<data.rowCount*.9||
          !Number.isFinite(pair.value.pair.metrics.pearson.value)||!Number.isFinite(pair.value.pair.metrics.spearman.value))
          throw Error('A benchmark invariant failed');
        samples.push({overviewMs:overview.ms,summaryMs:basic.ms,distributionMs:distribution.ms,pairMs:pair.ms,
         pairRows:pair.value.pair.eligible,categoriesMs:categories.ms,duplicatesMs:duplicates.ms,cachedMs:cached.ms,
         serializationMs:Math.max(...[overview,basic,distribution,pair,categories,duplicates,cached].map(stage=>stage.serializationMs))});
       }
       const revised=await manage({action:'rename',pin:{id:data.id,version:1},name:'Revised measurements'});
       const version=revised.dataset.version;
       const fresh=await run({...pin,version,columnIds:[one],bins:40});
       if(fresh.cached||fresh.version!==version)throw Error('Stale cache after rename');
       const control=new AbortController();
       let cancelledAt=performance.now();
       const cancelCode=await run({...pin,version,kind:'overview',bins:14},{signal:control.signal,onProgress:()=>{
        cancelledAt=performance.now();control.abort();
       }}).then(()=>null,error=>error.code);
       const cancelMs=performance.now()-cancelledAt;
       window.profileQualification.cleanupPins=[{id:data.id,version},{id:category.id,version:1}];
       const timings=Object.fromEntries(Object.keys(samples[0]).filter(key=>key.endsWith('Ms')).map(key=>{
        const ordered=samples.map(sample=>sample[key]).sort((a,b)=>a-b);
        return [key,{median:ordered[1],max:ordered[2]}];
       }));
       return {samples,timings,maxGap,maxResponseBytes,cancelMs,cancelCode,retainedBefore:before};
      }finally{clearInterval(timer);}
     });
    }finally{clearInterval(sampler);await pending;}
    const afterCancellationPss=await pss(pid);
    const after=await page.evaluate(async()=>{
     const {client,cleanupPins}=window.profileQualification;
     for(const pin of cleanupPins)await client.request('manageDatasets',{action:'delete',pin,confirmed:true});
     return (await client.request('manageDatasets',{action:'list'})).resources;
    });
    await page.requestGC();
    const afterDeletionPss=await pss(pid);
    await page.evaluate(()=>window.profileQualification.client.close());
    await page.requestGC();
    const afterWorkerClosePss=await pss(pid);
    await page.close();
    const entry={rows,columns,seedMs,...results,after,emptyPss,seededPss,peakPss,afterCancellationPss,afterDeletionPss,afterWorkerClosePss,sampleCount,
     workspaceCeilings:{oneColumnTypedBytes:rows*16,pairTypedBytes:rows*36,frequencyTextUnits:262144,cacheUnits:384000}};
    cases.push(entry);console.log(type.name(),JSON.stringify(entry));
    assert.equal(results.cancelCode,'ABORTED');
    assert.deepEqual(after,{datasets:0,logicalCells:0,chargedStringUnits:0,metadataUnits:0,trackedBytes:0});
    assert.ok(results.cancelMs<1000&&results.maxGap<1000&&results.maxResponseBytes<256*1024);
    for(const s of results.samples)assert.ok(s.overviewMs<15000&&s.summaryMs<5000&&s.distributionMs<5000&&s.pairMs<15000&&
     s.categoriesMs<5000&&s.duplicatesMs<5000&&s.cachedMs<1000&&s.serializationMs<1000);
   }
   await browser.close();
  }finally{await boundary.close();}
 }
}finally{
 await mkdir(dirname(output),{recursive:true});
 await writeFile(output,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
