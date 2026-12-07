import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {chromium,webkit} from 'playwright';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';

const root=process.cwd(),fixture='/scripts/pyplot-fixtures/transformation-benchmark.worker.mjs';
const file=resolve(process.env.PYPLOT_TRANSFORM_OUT??'artifacts/pyplot-benchmarks/transformations.json');
const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const report={revision:benchmarkRevision(),platform:process.platform,node:process.version,engines:[]};
const server=createServer(async(request,response)=>{
 const path=new URL(request.url,'http://localhost').pathname;
 if(path==='/'){response.setHeader('Content-Type','text/html');response.end('<title>PyPlot transformation qualification</title>');return;}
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
 for(const type of [chromium,webkit]){
  const boundary=await type.launchServer({headless:true});
  try{
   const browser=await type.connect(boundary.wsEndpoint()),cases=[];
   report.engines.push({name:type.name(),version:browser.version(),cases});
   for(let shape=0;shape<shapes.length;shape++){
    const page=await browser.newPage();
    try{
     await page.goto('http://127.0.0.1:'+server.address().port);
     const pid=boundary.process().pid,emptyPss=await pss(pid);
     await page.evaluate(async({fixture,shape})=>{
      const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
      const client=new DatasetWorkerClient({workerFactory:()=>new Worker(fixture,{type:'module'})});
      window.transformationBenchmark={client,source:await client.request('seed',{shape})};
     },{fixture,shape});
     await page.requestGC();
     const seededPss=await pss(pid);
     let peakPss=seededPss??0,memorySamples=0,pending;
     const timer=setInterval(()=>{
      if(pending)return;
      pending=pss(pid).then(value=>{if(value!=null){memorySamples++;peakPss=Math.max(peakPss,value);}}).finally(()=>{pending=null;});
     },100);
     let evidence;
     try{
      evidence=await page.evaluate(async()=>{
       const {client,source}=window.transformationBenchmark;
       const run=(args,opts)=>client.request('transform',args,opts);
       const manage=args=>client.request('manageDatasets',args);
       const pin=d=>({datasetId:d.id,version:d.version});
       const clear=d=>manage({action:'delete',confirmed:true,pin:{id:d.datasetId,version:d.version}});
       const mk=(d,operation,parameters,other)=>({schemaVersion:1,operation,parameters,
        sourcePins:other?[pin(d),pin(other)]:[pin(d)],output:{name:'Benchmark '+operation}});
       const col=(d,n)=>d.columns[n].id,cond=(id,operator,value)=>({type:'comparison',columnId:id,operator,value});
       let heartbeat=performance.now(),gap=0,bytes=0;
       const ticker=setInterval(()=>{const now=performance.now();gap=Math.max(gap,now-heartbeat);heartbeat=now;},10);
       const trials=[];
       const size=value=>{bytes=Math.max(bytes,new TextEncoder().encode(JSON.stringify(value)).byteLength);};
       const timed=async task=>{const start=performance.now(),value=await task();return {value,ms:performance.now()-start};};
       async function exercise(name,specification,expectedCode=null,keep=false,repeat=true){
        const started=performance.now();
        if(expectedCode){
         const limit=await timed(()=>run({action:'preview',specification}).then(()=>null,error=>error.code));
         if(limit.value!==expectedCode)throw Error(name+' expected '+expectedCode+' received '+limit.value);
         trials.push({name,status:'correctly-rejected',code:limit.value,previewMs:limit.ms});return null;
        }
        const preflight=await timed(()=>run({action:'estimate',specification}));
        const preview=await timed(()=>run({action:'preview',specification}));
        const committed=await timed(()=>run({action:'execute',token:preview.value.token,confirmed:true,acceptExpansion:true,
         requestKey:'bench_transform_'+crypto.randomUUID()}));
        const result=committed.value;
        if(result.output.rows!==preview.value.output.rows||result.output.columns!==preview.value.output.columns)
         throw Error(name+' dimensions changed after preview');
        size(preflight.value);size(preview.value);size(result);
        const resources=(await manage({action:'list'})).resources;
        const deletion=keep?null:await timed(()=>clear(result.outputPin));
        trials.push({name,status:'executed',inputs:result.inputs,output:result.output,validationMs:preflight.value.validationMs,
         estimateMs:preflight.ms,previewMs:preview.ms,evaluationMs:result.timings.evaluationMs,commitMs:result.timings.commitMs,
         executeAndCommitMs:committed.ms,endToEndMs:performance.now()-started,deleteMs:deletion?.ms??null,resource:result.resource,registry:resources});
        if(!keep&&repeat&&name!=='repeat-filter'){
         await exercise(name,specification,null,false,false);await exercise(name,specification,null,false,false);
        }
        return result.outputPin;
       }
       try{
        const [x,label,group,value]=source.columns.map(c=>c.id);
        await exercise('filter',mk(source,'filter',{predicate:cond(x,'gt',source.rowCount/2)}));
        await exercise('compound-filter',mk(source,'filter',{predicate:{type:'and',children:[cond(x,'gt',source.rowCount/2),cond(label,'eq','Region 1')]}}));
        await exercise('multi-key-sort',mk(source,'sort',{keys:[{columnId:group},{columnId:x,direction:'desc'}]}));
        if(source.rowCount*source.columnCount===5000000)
         await exercise('wide-calculation-limit',mk(source,'calculate',{outputName:'Too wide',expression:{type:'column',columnId:x}}),'DATASET_LIMIT');
        const narrowPin=await exercise('narrow-projection',mk(source,'columns',{action:'keep',columnIds:[x,label,group,value]}),null,true);
        const narrow=await client.request('metadata',narrowPin);
        const [a,b,c,d]=narrow.columns.map(v=>v.id),ref=columnId=>({type:'column',columnId});
        const literal=value=>({type:'literal',value});
        const calcs=[
         ['calculated-numeric',mk(narrow,'calculate',{outputName:'Added',expression:{type:'call',name:'add',args:[ref(a),literal(5)]}})],
         ['calculated-text',mk(narrow,'calculate',{outputName:'Label',type:'text',expression:{type:'call',name:'concat',args:[ref(b),literal(' QC')]}})],
         ['imputation',mk(narrow,'impute',{columnId:a,outputName:'Filled',method:'median',indicator:'Filled?'})],
         ['standardization',mk(narrow,'math',{columnId:a,outputName:'Z',method:'sampleZ'})],
         ['recoding',mk(narrow,'recode',{columnId:b,outputName:'Group',type:'text',mappings:[{from:'Region 1',to:'Large'}]})],
         ['stack',mk(narrow,'stack',{valueIds:[a,d],valueName:'Value',labelName:'Variable'})],
         ['pivot',mk(narrow,'pivot',{idIds:[c],keyId:b,valueId:a,policy:'mean'})],
         ['group-aggregation',mk(narrow,'aggregate',{groupIds:[c],metrics:[{name:'Mean',columnId:a,method:'mean'}]})]
        ];
        for(const [name,request] of calcs)
         await exercise(name,request,name==='stack'&&source.rowCount*2>500000?'DATASET_LIMIT':null);
        for(let round=0;round<2;round++)await exercise('repeat-filter',mk(narrow,'filter',{predicate:cond(a,'gt',narrow.rowCount/2)}));
        await clear(narrowPin);
        await clear(pin(source));
        const rowcount=Math.min(10000,source.rowCount);
        const register=(name,rows)=>client.request('register',{input:{name,source:{kind:'sample'},columns:[{name:'Key',type:'integer'}],rows}});
        const left=await register('Unique keys',Array.from({length:rowcount},(_,i)=>[i]));
        const right=await register('Other keys',Array.from({length:rowcount},(_,i)=>[i]));
        const multiple=await register('Repeating keys',Array.from({length:rowcount*2},(_,i)=>[Math.floor(i/2)]));
        const repeated=await register('Highly repeating keys',Array.from({length:1000},()=>[7]));
        const join=(a,b)=>mk(a,'join',{leftKeys:[col(a,0)],rightKeys:[col(b,0)]},b);
        await exercise('join-one-to-one',join(left,right));await exercise('join-one-to-many',join(left,multiple));
        await exercise('join-amplification',join(repeated,repeated),'DATASET_LIMIT');
        await exercise('append',mk(left,'append',{by:'name'},right));
        const controller=new AbortController();let started=performance.now();
        const cancelled=await run({action:'preview',specification:mk(multiple,'sort',{keys:[{columnId:col(multiple,0)}]})},{
         signal:controller.signal,onProgress:()=>{started=performance.now();controller.abort();}
        }).then(()=>null,error=>error.code);
        const cancelMs=performance.now()-started;
        for(const item of [left,right,multiple,repeated])await clear(pin(item));
        return {trials,maxMainGap:gap,maxResponseBytes:bytes,cancelled,cancelMs,after:(await manage({action:'list'})).resources};
       }finally{clearInterval(ticker);}
      });
     }finally{clearInterval(timer);await pending;}
     await page.requestGC();
     const postDeletePss=await pss(pid);
     await page.evaluate(()=>window.transformationBenchmark.client.close());
     await page.requestGC();
     const postClosePss=await pss(pid);
     const samples=evidence.trials.filter(row=>row.name==='repeat-filter').map(row=>row.previewMs).sort((a,b)=>a-b);
     const names=[...new Set(evidence.trials.map(trial=>trial.name))];
     const operationTimings=names.map(name=>{
      const trials=evidence.trials.filter(trial=>trial.name===name),timings={};
      for(const metric of Object.keys(trials[0]).filter(key=>key.endsWith('Ms')&&typeof trials[0][key]==='number')){
       const ordered=trials.map(trial=>trial[metric]).sort((a,b)=>a-b),middle=Math.floor(ordered.length/2);
       timings[metric]={median:(ordered[middle]+ordered[Math.floor((ordered.length-1)/2)])/2,max:ordered.at(-1)};
      }
      return {name,trials:trials.length,timings};
     });
     const result={shape:shapes[shape],...evidence,operationTimings,emptyPss,seededPss,peakPss:peakPss||null,memorySamples,postDeletePss,postClosePss,
      repeatPreviewMedianMs:(samples[0]+samples[1])/2,repeatPreviewMaximumMs:samples.at(-1)};
     cases.push(result);console.log(type.name(),shapes[shape],JSON.stringify({preview:Math.max(...result.trials.map(x=>x.previewMs)),cancel:result.cancelMs}));
     assert.equal(result.cancelled,'ABORTED');
     assert.deepEqual(result.after,{datasets:0,logicalCells:0,chargedStringUnits:0,metadataUnits:0,trackedBytes:0});
     assert.ok(result.maxMainGap<1000&&result.cancelMs<1000&&result.maxResponseBytes<256*1024);
     for(const trial of result.trials){
      const slower=['multi-key-sort','imputation','standardization','pivot','group-aggregation'].includes(trial.name);
      assert.ok(trial.previewMs<(slower?20000:10000),'Preview exceeded gate for '+trial.name);
      if(trial.status==='executed')assert.ok(trial.estimateMs<15000&&trial.executeAndCommitMs<(slower?25000:15000),
       'Execution exceeded gate for '+trial.name);
     }
    }finally{await page.close();}
   }
   await browser.close();
  }finally{await boundary.close();}
 }
}finally{
 await mkdir(dirname(file),{recursive:true});
 await writeFile(file,JSON.stringify(report,null,2));
 await new Promise(done=>server.close(done));
}
