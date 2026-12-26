const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,writeFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {spawnSync}=require('node:child_process');

const SCRIPT=join(__dirname,'..','scripts','compare-pyplot-registry.mjs');
const MiB=1048576;
const CASES={
 'numeric-10k':[1000,10],'numeric-100k':[10000,10],'numeric-500k':[50000,10],
 'numeric-1M':[100000,10],'numeric-2M':[200000,10],'numeric-5M':[50000,100],
 'tall-5M':[500000,10],'wide-5M':[2500,2000],'mixed-5M':[500000,10],
 'sparse-1M':[100000,10],'text-hc':[400000,4],'json-1M':[100000,10],
 'tsv-1M':[100000,10],'repeat-1Mx5':[100000,10],'cancel-5M':null
};
function report(label){
 const candidate=label==='candidate',cases={};
 for(const [name,shape] of Object.entries(CASES))cases[name]=Array.from({length:3},(_,trial)=>{
  const run={trial,peakIncrementalBytes:(candidate?100:200)*MiB,importPhaseIncrementBytes:(candidate&&['tall-5M','mixed-5M'].includes(name)?40:100)*MiB,retainedBytes:(candidate?80:160)*MiB,baselineBytes:300*MiB,preImportBytes:20*MiB,afterDeleteBytes:10*MiB,samples:10,maxMainThreadGapMs:20,ms:{discover:10,validate:10,import:100},jsHeap:{preImport:10*MiB,afterImport:(candidate?40:100)*MiB,afterDelete:10*MiB},registryBytes:40*MiB,invalid:0,error:null,usageAfterDelete:{datasets:0,cells:0,bytes:0}};
  if(name==='cancel-5M'){run.error='ABORTED';run.cancelMs=100;run.afterDeleteBytes=null;delete run.registered;}
  else run.registered={rows:shape[0],columns:shape[1]};
  if(name==='wide-5M'){run.recoveryWarmup={afterDeleteBytes:11*MiB,error:null,invalid:0,registered:{rows:shape[0],columns:shape[1]},registryBytes:40*MiB,usageAfterDelete:{datasets:0,cells:0,bytes:0}};run.recoveryProbes=[12,13].map(after=>({peakIncrementalBytes:100*MiB,afterDeleteBytes:after*MiB,error:null,invalid:0,registered:{rows:shape[0],columns:shape[1]},registryBytes:40*MiB,usageAfterDelete:{datasets:0,cells:0,bytes:0}}));}
  if(name==='repeat-1Mx5')run.repeats=Array.from({length:5},()=>({importMs:100,retainedBytes:80*MiB,afterDeleteBytes:10*MiB,error:null,invalid:0,registered:{rows:shape[0],columns:shape[1]},registryBytes:40*MiB,usageAfterDelete:{cells:0}}));
  return run;
 });
 return {version:7,label,root:'checkout',generatedAt:'2026-12-06T00:00:00Z',commit:(candidate?'b':'a').repeat(40),trials:3,workerGcEngines:['chromium'],repeatWarmups:1,wideRecoveryWarmups:1,wideRecoveryProbes:2,gcMethod:'Playwright page.requestGC before every post-delete PSS sample',memoryMethod:'sampled whole-browser process-tree PSS',engines:[{engine:'chromium',version:'1',cases}]};
}
function compare(base,candidate){
 const dir=mkdtempSync(join(tmpdir(),'pyplot-compare-')),b=join(dir,'base.json'),c=join(dir,'candidate.json');
 writeFileSync(b,JSON.stringify(base));writeFileSync(c,JSON.stringify(candidate));
 return spawnSync(process.execPath,[SCRIPT,b,c],{encoding:'utf8'});
}

test('registry comparator accepts only a complete, exact benchmark manifest',()=>{
 assert.equal(compare(report('baseline'),report('candidate')).status,0);
 const signedBase=report('baseline'),signedCandidate=report('candidate');
 for(const r of [...signedBase.engines[0].cases['repeat-1Mx5'],...signedCandidate.engines[0].cases['repeat-1Mx5']]){
  r.retainedBytes=-2*MiB;r.preImportBytes=-MiB;r.afterDeleteBytes=-3*MiB;
  for(const x of r.repeats){x.retainedBytes=-2*MiB;x.afterDeleteBytes=-3*MiB;}
 }
 for(const r of signedBase.engines[0].cases['repeat-1Mx5'])for(const x of r.repeats)x.registryBytes=null;
 assert.equal(compare(signedBase,signedCandidate).status,0,'signed PSS deltas below a warmed baseline are valid');
 const mutations=[
  r=>{r.engines=[];},
  r=>{delete r.engines[0].cases['numeric-2M'];},
  r=>{r.engines[0].cases['sparse-1M'].pop();},
  r=>{r.engines[0].cases['repeat-1Mx5'][0].repeats[2].registered.rows=1;},
  r=>{r.commit=null;},
  r=>{delete r.gcMethod;},
  r=>{delete r.workerGcEngines;},
  r=>{for(const run of r.engines[0].cases['mixed-5M'])run.importPhaseIncrementBytes=51*MiB;},
  r=>{r.engines[0].cases['repeat-1Mx5'][0].repeats[0].registryBytes=null;},
  r=>{r.engines[0].cases['repeat-1Mx5'][0].repeats[0].registryBytes=-1;},
  r=>{r.engines[0].cases['wide-5M'][0].recoveryProbes[0].usageAfterDelete.cells=1;},
  r=>{r.engines[0].cases['wide-5M'][1].recoveryProbes[1].afterDeleteBytes=200*MiB;},
  r=>{delete r.engines[0].cases['wide-5M'][0].recoveryWarmup;},
  r=>{r.engines[0].cases['wide-5M'][0].recoveryProbes.pop();},
  r=>{r.engines[0].cases['wide-5M'][0].recoveryProbes[0].peakIncrementalBytes=600*MiB;}
 ];
 for(const mutate of mutations){const candidate=report('candidate');mutate(candidate);const result=compare(report('baseline'),candidate);assert.notEqual(result.status,0,result.stdout+'\n'+result.stderr);}
});
