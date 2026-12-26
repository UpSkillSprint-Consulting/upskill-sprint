// Compares baseline and candidate registry benchmark reports (PERF-04, A7/A8)
// and applies the acceptance criteria recorded in
// docs/upskillsprint-plotly/PHASE_1_3_EXECUTION_REGISTER.md. Writes a Markdown
// summary and exits non-zero when a criterion fails.
//   node scripts/compare-pyplot-registry.mjs baseline.json candidate.json [summary.md]
import {readFile,writeFile} from 'node:fs/promises';
const [bPath,cPath,outPath]=process.argv.slice(2);
const base=JSON.parse(await readFile(bPath,'utf8')),cand=JSON.parse(await readFile(cPath,'utf8'));
const MiB=1048576;
const CASES=Object.freeze({
 'numeric-10k':[1000,10],'numeric-100k':[10000,10],'numeric-500k':[50000,10],
 'numeric-1M':[100000,10],'numeric-2M':[200000,10],'numeric-5M':[50000,100],
 'tall-5M':[500000,10],'wide-5M':[2500,2000],'mixed-5M':[500000,10],
 'sparse-1M':[100000,10],'text-hc':[400000,4],'json-1M':[100000,10],
 'tsv-1M':[100000,10],'repeat-1Mx5':[100000,10],'cancel-5M':null
});
const REQUIRED_CASES=Object.keys(CASES),EXPECTED_TRIALS=3;
const finite=(value,label,{nullable=false,signed=false}={})=>{if(nullable&&value===null)return;if(typeof value!=='number'||!Number.isFinite(value)||!signed&&value<0)throw Error(label+' must be a finite '+(signed?'number':'non-negative number'));};
function validateReport(report,label){
 if(!report||report.version!==7||report.label!==label)throw Error(label+' report must use schema version 7 and label '+label);
 if(typeof report.commit!=='string'||!/^[a-f0-9]{40}$/i.test(report.commit))throw Error(label+' report has no exact commit SHA');
 if(report.trials!==EXPECTED_TRIALS)throw Error(label+' report must contain exactly '+EXPECTED_TRIALS+' trials per case');
 if(report.repeatWarmups!==1)throw Error(label+' report must contain exactly one unmeasured repeat warm-up');
 if(report.wideRecoveryWarmups!==1)throw Error(label+' report must contain exactly one unmeasured wide recovery warm-up');
 if(report.wideRecoveryProbes!==2)throw Error(label+' report must contain exactly two measured wide recovery probes');
 if(report.gcMethod!=='Playwright page.requestGC before every post-delete PSS sample')throw Error(label+' report must request engine GC before post-delete PSS samples');
 if(typeof report.memoryMethod!=='string'||!report.memoryMethod.includes('PSS'))throw Error(label+' report has no PSS measurement method');
 if(!Array.isArray(report.engines)||report.engines.length!==1||!['chromium','webkit'].includes(report.engines[0]?.engine))throw Error(label+' report must contain exactly one supported engine');
 const engine=report.engines[0],names=Object.keys(engine.cases??{}).sort(),required=[...REQUIRED_CASES].sort();
 if(JSON.stringify(names)!==JSON.stringify(required))throw Error(label+' '+engine.engine+' cases are incomplete or unexpected');
 for(const name of REQUIRED_CASES){
  const runs=engine.cases[name];if(!Array.isArray(runs)||runs.length!==EXPECTED_TRIALS)throw Error(label+' '+engine.engine+' '+name+' must have '+EXPECTED_TRIALS+' trials');
  if(new Set(runs.map(r=>r.trial)).size!==EXPECTED_TRIALS||runs.some((r,i)=>r.trial!==i))throw Error(label+' '+engine.engine+' '+name+' has invalid trial identities');
  for(const r of runs){
   for(const [key,value] of Object.entries({peakIncrementalBytes:r.peakIncrementalBytes,importPhaseIncrementBytes:r.importPhaseIncrementBytes,baselineBytes:r.baselineBytes,samples:r.samples,maxMainThreadGapMs:r.maxMainThreadGapMs,discoverMs:r.ms?.discover,validateMs:r.ms?.validate,importMs:r.ms?.import}))finite(value,label+' '+engine.engine+' '+name+' '+key);
   for(const [key,value] of Object.entries({retainedBytes:r.retainedBytes,preImportBytes:r.preImportBytes}))finite(value,label+' '+engine.engine+' '+name+' '+key,{signed:true});
   if(name==='cancel-5M'){if(r.error!=='ABORTED')throw Error(label+' '+engine.engine+' cancel-5M must end ABORTED');finite(r.cancelMs,label+' '+engine.engine+' cancel-5M cancelMs');continue;}
   const [rows,columns]=CASES[name];if(r.error!==null&&r.error!==undefined)throw Error(label+' '+engine.engine+' '+name+' contains '+r.error);if(r.invalid!==0||r.registered?.rows!==rows||r.registered?.columns!==columns)throw Error(label+' '+engine.engine+' '+name+' did not register the exact dataset');
   finite(r.afterDeleteBytes,label+' '+engine.engine+' '+name+' afterDeleteBytes',{signed:true});
   if(r.usageAfterDelete?.datasets!==0||r.usageAfterDelete?.cells!==0||r.usageAfterDelete?.bytes!==0&&r.usageAfterDelete?.bytes!==undefined)throw Error(label+' '+engine.engine+' '+name+' did not empty the registry after delete');
   if(name==='wide-5M'){
    if(!Array.isArray(r.recoveryProbes)||r.recoveryProbes.length!==2)throw Error(label+' '+engine.engine+' '+name+' must contain two recovery probes');
    for(const [kind,p] of [['recoveryWarmup',r.recoveryWarmup],...r.recoveryProbes.map((p,i)=>['recoveryProbe'+(i+1),p])]){finite(p?.afterDeleteBytes,label+' '+engine.engine+' '+name+' '+kind+' afterDeleteBytes',{signed:true});finite(p?.registryBytes,label+' '+engine.engine+' '+name+' '+kind+' registryBytes',{nullable:label==='baseline'});if(kind!=='recoveryWarmup')finite(p?.peakIncrementalBytes,label+' '+engine.engine+' '+name+' '+kind+' peakIncrementalBytes');
     if(p?.error!==null&&p?.error!==undefined||p?.invalid!==0||p?.registered?.rows!==rows||p?.registered?.columns!==columns||p?.usageAfterDelete?.datasets!==0||p?.usageAfterDelete?.cells!==0||p?.usageAfterDelete?.bytes!==0&&p?.usageAfterDelete?.bytes!==undefined)throw Error(label+' '+engine.engine+' '+name+' '+kind+' was not exact or did not empty the registry');}
   }
   if(name==='repeat-1Mx5'){if(!Array.isArray(r.repeats)||r.repeats.length!==5)throw Error(label+' '+engine.engine+' '+name+' must contain five repeats');for(const x of r.repeats){finite(x.importMs,label+' repeat importMs');finite(x.retainedBytes,label+' repeat retainedBytes',{signed:true});finite(x.afterDeleteBytes,label+' repeat afterDeleteBytes',{signed:true});finite(x.registryBytes,label+' repeat registryBytes',{nullable:label==='baseline'});if(x.error!==null&&x.error!==undefined||x.invalid!==0||x.registered?.rows!==rows||x.registered?.columns!==columns||x.usageAfterDelete?.cells!==0)throw Error(label+' '+engine.engine+' '+name+' contains an invalid repeat');}}
  }
 }
 return engine;
}
const baseEngine=validateReport(base,'baseline'),candEngine=validateReport(cand,'candidate');
if(baseEngine.engine!==candEngine.engine)throw Error('Baseline and candidate engines differ');
if(base.commit===cand.commit)throw Error('Baseline and candidate commits must differ');
if(JSON.stringify(base.preImportGcCases??[])!==JSON.stringify(cand.preImportGcCases??[]))
 throw Error('Baseline and candidate pre-import collection policies differ');
for(const report of [base,cand])if(baseEngine.engine==='chromium'&&!report.workerGcEngines?.includes('chromium'))
 throw Error(report.label+' report must collect workspace workers in Chromium');
const stats=xs=>{const v=xs.filter(x=>typeof x==='number'&&Number.isFinite(x)).sort((a,b)=>a-b);if(!v.length)return null;const m=v.length>>1;return {n:v.length,median:v.length%2?v[m]:(v[m-1]+v[m])/2,min:v[0],max:v[v.length-1]};};
const metrics={
 peakIncMiB:r=>r.peakIncrementalBytes/MiB,
 importPhaseIncMiB:r=>r.importPhaseIncrementBytes/MiB,
 retainedMiB:r=>r.retainedBytes/MiB,
 jsAfterImportMiB:r=>r.jsHeap?.afterImport==null?null:r.jsHeap.afterImport/MiB,
 jsAfterDeleteMiB:r=>r.jsHeap?.afterDelete==null?null:r.jsHeap.afterDelete/MiB,
 jsPreImportMiB:r=>r.jsHeap?.preImport==null?null:r.jsHeap.preImport/MiB,
 registryMiB:r=>r.registryBytes==null?null:r.registryBytes/MiB,
 importMs:r=>r.ms?.import,discoverMs:r=>r.ms?.discover,validateMs:r=>r.ms?.validate,registerAfterParseMs:r=>r.ms?.registerAfterParse,
 range1000Ms:r=>r.ms?.range1000,projectNumericMs:r=>r.ms?.projectNumeric,statsPageMs:r=>r.ms?.statsPage,
 mainThreadMaxGapMs:r=>r.maxMainThreadGapMs,cancelMs:r=>r.cancelMs,
 preImportPssMiB:r=>r.preImportBytes/MiB,afterDeletePssMiB:r=>r.afterDeleteBytes==null?null:r.afterDeleteBytes/MiB
};
const fmt=x=>x==null?'—':Math.abs(x)>=100?x.toFixed(0):x.toFixed(1);
const lines=['# PyPlot registry benchmark: baseline vs candidate','',
 'Baseline: `'+(base.commit??base.root)+'`. Candidate: `'+(cand.commit??cand.root)+'`. Trials per case: '+cand.trials+'.','',
 'Memory: '+cand.memoryMethod+'. JS heap: performance.measureUserAgentSpecificMemory (Chromium, cross-origin isolated; includes workers; measured after GC).',''];
const failures=[],checks=[];
for(const ce of cand.engines){
 const be=base.engines.find(e=>e.engine===ce.engine);if(!be){failures.push('No baseline for '+ce.engine);continue;}
 lines.push('## '+ce.engine+' '+(ce.version??''),'','| Case | Metric | Baseline median (min–max) | Candidate median (min–max) | Change |','|---|---|---|---|---|');
 for(const [c,runs] of Object.entries(ce.cases)){
  const bRuns=be.cases[c]??[];
  for(const [m,f] of Object.entries(metrics)){
   const b=stats(bRuns.map(f)),k=stats(runs.map(f));if(!b&&!k)continue;
   const ch=b&&k&&b.median?((k.median-b.median)/b.median*100).toFixed(0)+'%':'—';
   lines.push('| '+c+' | '+m+' | '+(b?fmt(b.median)+' ('+fmt(b.min)+'–'+fmt(b.max)+')':'—')+' | '+(k?fmt(k.median)+' ('+fmt(k.min)+'–'+fmt(k.max)+')':'—')+' | '+ch+' |');
  }
  const med=(list,f)=>stats(list.map(f))?.median;
  const check=(ok,text)=>{checks.push((ok?'PASS ':'FAIL ')+ce.engine+' '+c+': '+text);if(!ok)failures.push(ce.engine+' '+c+': '+text);};
  const gaps=stats(runs.map(metrics.mainThreadMaxGapMs));check(!!gaps&&gaps.max<1000,'main-thread timer gap remains below 1 s (max '+fmt(gaps?.max)+' ms)');
  if(/5M$/.test(c)&&c!=='cancel-5M'){
   const peak=med(runs,metrics.peakIncMiB);check(peak<500,'median peak incremental PSS '+fmt(peak)+' MiB < 500 MiB');
   // Registration-path increment: the tall reference must improve by at least
   // 35% after accounting for the immutable source and staged-transfer floor;
   // mixed data must improve by 50%. On wide shapes the row baseline already
   // stored packed doubles near the 8-byte floor, so the criterion is no
   // material regression (<= 110% of baseline).
   const bi=med(bRuns,metrics.importPhaseIncMiB),ci=med(runs,metrics.importPhaseIncMiB);
   if(c==='tall-5M')check(ci<=0.65*bi,'registration-path increment '+fmt(ci)+' MiB is at least 35% below baseline '+fmt(bi)+' MiB');
   else if(c==='mixed-5M')check(ci<=0.5*bi,'registration-path increment '+fmt(ci)+' MiB <= 50% of baseline '+fmt(bi)+' MiB');
   else check(ci<=1.1*bi,'registration-path increment '+fmt(ci)+' MiB <= 110% of baseline '+fmt(bi)+' MiB (no material regression)');
   // Retained JS heap: half the baseline, or within 25% of the column data
   // itself (the registry's typed-array bytes), whichever is reached.
   const bj=med(bRuns,metrics.jsAfterImportMiB),cj=med(runs,metrics.jsAfterImportMiB),floor=med(runs,r=>r.registryBytes==null?null:r.registryBytes/MiB);
   if(bj!=null&&cj!=null)check(cj<=0.5*bj||(floor!=null&&cj<=1.25*floor),'retained JS heap after import '+fmt(cj)+' MiB <= 50% of baseline '+fmt(bj)+' MiB or <= 125% of column data '+fmt(floor)+' MiB');
   const pre=med(runs,metrics.jsPreImportMiB),del=med(runs,metrics.jsAfterDeleteMiB);
   if(pre!=null&&del!=null)check(del-pre<=16,'JS heap recovered after delete ('+fmt(del)+' MiB vs '+fmt(pre)+' MiB before import)');
   const prePss=med(runs,metrics.preImportPssMiB),delPss=med(runs,metrics.afterDeletePssMiB);
   if(c==='wide-5M'){
    for(const r of runs){let prior=r.recoveryWarmup.afterDeleteBytes;for(const p of r.recoveryProbes){const step=(p.afterDeleteBytes-prior)/MiB;check(step<96,'steady-state single-cycle PSS growth '+fmt(step)+' MiB < 96 MiB');const recoveryPeak=p.peakIncrementalBytes/MiB;check(recoveryPeak<500,'steady-state peak incremental PSS '+fmt(recoveryPeak)+' MiB < 500 MiB');prior=p.afterDeleteBytes;}const total=(prior-r.recoveryWarmup.afterDeleteBytes)/MiB;check(total<96,'two-cycle steady-state PSS growth '+fmt(total)+' MiB < 96 MiB (average < 48 MiB/cycle)');}
   }else check(delPss-prePss<=128,'PSS recovered after delete within 128 MiB of pre-import ('+fmt(delPss)+' MiB vs '+fmt(prePss)+' MiB)');
   const bt=med(bRuns,metrics.importMs),ct=med(runs,metrics.importMs);check(ct<=1.1*bt,'import time '+fmt(ct)+' ms not more than 10% slower than baseline '+fmt(bt)+' ms');
  }
  if(c==='cancel-5M'){const cm=stats(runs.map(metrics.cancelMs));check(!!cm&&cm.max<1000,'cancellation settles within 1 s (max '+fmt(cm?.max)+' ms)');}
  if(c==='repeat-1Mx5'){for(const r of runs){const rs=r.repeats??[];const growth=rs.length>1?(rs.at(-1).afterDeleteBytes-rs[0].afterDeleteBytes)/MiB:0;check(growth<64,'repeated import/delete PSS growth '+fmt(growth)+' MiB < 64 MiB');}}
 }
 lines.push('');
}
lines.push('## Acceptance criteria','',...checks.map(x=>'- '+x),'');
const text=lines.join('\n');
if(outPath)await writeFile(outPath,text);console.log(text);
if(failures.length){console.error('\nFAILED:\n'+failures.join('\n'));process.exitCode=1;}
