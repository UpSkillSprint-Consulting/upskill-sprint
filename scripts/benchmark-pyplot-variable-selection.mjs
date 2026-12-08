import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const root=process.cwd(),fixture='/scripts/pyplot-fixtures/transformation-benchmark.worker.mjs';
const target=resolve(process.env.PYPLOT_SELECTOR_OUT??'artifacts/pyplot-benchmarks/variable-selection.json');
const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const report={revision:benchmarkRevision(),platform:process.platform,node:process.version,engines:[]};
const server=createServer(async(request,response)=>{
 const path=new URL(request.url,'http://localhost').pathname;
 if(path==='/'){response.setHeader('Content-Type','text/html');response.end('<title>PyPlot selector benchmark</title>');return;}
 if(path!==fixture&&!/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path)){response.writeHead(404).end();return;}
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
 for(const engine of [chromium,webkit]){
  const host=await engine.launchServer({headless:true}),pid=host.process().pid;
  try{
   const browser=await engine.connect(host.wsEndpoint()),cases=[];
   report.engines.push({name:engine.name(),version:browser.version(),cases});
   for(const [shape,[rows,columns]] of shapes.entries()){
    const page=await browser.newPage();
    try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     const emptyPss=await pss(pid);
     await page.evaluate(async({fixture,shape})=>{
      const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
      const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
      const dataset=await client.request('seed',{shape});
      window.selectorBenchmark={client,dataset};
     },{fixture,shape});
     const seededPss=await pss(pid);
     let peakPss=seededPss??0,samples=0,pending;
     const sampling=setInterval(()=>{
      if(pending)return;
      pending=pss(pid).then(value=>{if(value!==null){peakPss=Math.max(peakPss,value);samples++;}}).finally(()=>{pending=null;});
     },50);
     let trials;
     try{trials=await page.evaluate(async()=>{
      const {client,dataset}=window.selectorBenchmark;
      const datasetPin={datasetId:dataset.id,version:1},numeric=dataset.columns.filter(column=>column.type==='number').map(c=>c.id);
      const run=(args,opts)=>client.request('variableSelection',args,opts);
      const query=(query,roleId='x')=>run({action:'variables',datasetPin,analysisId:'scatter',roleId,query});
      const specification=(x,y,presentation='separate')=>({schemaVersion:1,analysisId:'scatter',analysisSchemaVersion:1,datasetPin,
       roles:{x,y,group:[dataset.columns[1].id]},pairing:{mode:x.length===1&&y.length===1?'one-to-one':'all-combinations',presentation},
       policies:{missingValues:'pairwise-complete'}});
      let maxBytes=0,maxGap=0,last=performance.now();
      const tick=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-last);last=now;},10);
      const samples=[];
      try{
       for(const runIndex of [0,1,2]){
        const timings={};const record=async(name,callback)=>{
         const start=performance.now(),result=await callback();timings[name]=performance.now()-start;
         maxBytes=Math.max(maxBytes,new TextEncoder().encode(JSON.stringify(result)).byteLength);return result;
        };
        const schemas=await record('openSchemas',()=>run({action:'schemas'}));
        const rule=await record('loadSchema',()=>run({action:'schema',analysisId:'scatter'}));
        if(!schemas.schemas.length||!rule.roles.length)throw Error('No schema metadata');
        const initial=await record('initialPage',()=>query({limit:40}));
        const wide=await record('lastVariableSearch',()=>query({search:'Column '+dataset.columnCount,types:['number'],limit:40}));
        const filtered=await record('roleAndTypeFilter',()=>query({types:['text'],sort:'name'},'group'));
        if(!initial.items.length||!wide.items.some(item=>item.ordinal===dataset.columnCount)||!filtered.items.length)throw Error('Variable discovery failed');
        const x=numeric.slice(0,3),y=numeric.slice(4,7);
        if(runIndex===1)x.reverse();
        if(runIndex===2)y.reverse();
        const spec=specification(x,y,runIndex===2?'matrix':'separate');
        const structure=await record('structuralValidation',()=>run({action:'pair',specification:spec,limit:1}));
        if(structure.status!=='pending'||structure.pairingSummary.pairCount!==9)throw Error('Structural qualification failed');
        const pairs=await record('pairPreview',()=>run({action:'pair',specification:spec,limit:4}));
        if(pairs.pairingSummary.pairCount!==9||!pairs.pairingSummary.truncated)throw Error('Pair preview limits failed');
        const result=await record('eligibility',()=>run({action:'validate',specification:spec}));
        if(result.status!=='valid'||result.diagnostics.totalRows!==dataset.rowCount)throw Error('Eligibility diagnostics failed');
        const cached=await record('cachedEligibility',()=>run({action:'validate',specification:spec}));
        const saved=await record('serialization',()=>run({action:'serialize',specification:spec}));
        const restore=await record('restoration',()=>run({action:'restore',serialized:saved.serialized}));
        if(cached.status!=='valid'||restore.status!=='valid')throw Error('Replay failed');
        samples.push({timings,selectedVariables:x.length+y.length+1,pairCount:pairs.pairingSummary.pairCount,
         examined:result.diagnostics.examinedRows,mode:result.diagnostics.mode});
       }
       let expansion=null,expansionMs=null;
       if(numeric.length>=40){
        const request=specification(numeric.slice(0,20),numeric.slice(20,40));
        const start=performance.now();
        const result=await run({action:'pair',specification:request});
        expansionMs=performance.now()-start;
        expansion=result.errors.find(error=>error.code==='PAIRING_LIMIT')?.code;
        if(expansion!=='PAIRING_LIMIT')throw Error('Excessive pairing was not rejected');
       }
       const abort=new AbortController();let when=performance.now();
       const cancelled=await run({action:'validate',specification:specification([numeric[1]],[numeric[3]])},{
        signal:abort.signal,onProgress:()=>{when=performance.now();abort.abort();}
       }).then(()=>null,error=>error.code);
       const cancellationMs=performance.now()-when;
       await client.request('manageDatasets',{action:'delete',pin:{id:dataset.id,version:1},confirmed:true});
       const resources=(await client.request('manageDatasets',{action:'list'})).resources;
       return {samples,expansion,expansionMs,cancelled,cancellationMs,maxBytes,maxGap,resources};
      }finally{clearInterval(tick);}
     });}finally{clearInterval(sampling);await pending;}
     await page.requestGC();
     const afterDeletePss=await pss(pid);
     await page.evaluate(()=>window.selectorBenchmark.client.close());
     await page.requestGC();
     const afterClosePss=await pss(pid);
     const timing=Object.fromEntries(Object.keys(trials.samples[0].timings).map(key=>{
      const values=trials.samples.map(sample=>sample.timings[key]).sort((a,b)=>a-b);
      return [key,{median:values[1],max:values[2]}];
     }));
     const item={rows,columns,timing,...trials,emptyPss,seededPss,peakPss:peakPss||null,memorySamples:samples,afterDeletePss,afterClosePss};
     cases.push(item);console.log(engine.name(),rows,columns,JSON.stringify(timing));
     assert.equal(trials.cancelled,'ABORTED');
     assert.deepEqual(trials.resources,{datasets:0,logicalCells:0,chargedStringUnits:0,metadataUnits:0,trackedBytes:0});
     assert.ok(trials.maxBytes<256*1024&&trials.maxGap<1000&&trials.cancellationMs<1000);
     if(trials.expansionMs!==null)assert.ok(trials.expansionMs<1500,'Pairing rejection exceeded its budget');
     for(const [stage,{max}] of Object.entries(timing))assert.ok(max<(stage==='eligibility'?15000:1500),stage+' exceeded its budget');
    }finally{await page.close();}
   }
   await browser.close();
  }finally{await host.close();}
 }
}finally{
 await mkdir(dirname(target),{recursive:true});
 await writeFile(target,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
