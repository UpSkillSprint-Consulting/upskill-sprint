// Compares baseline and candidate registry benchmark reports (PERF-04, A7/A8)
// and applies the acceptance criteria recorded in
// docs/upskillsprint-plotly/PHASE_1_3_COLUMNAR_REGISTRY.md. Writes a Markdown
// summary and exits non-zero when a criterion fails.
//   node scripts/compare-pyplot-registry.mjs baseline.json candidate.json [summary.md]
import {readFile,writeFile} from 'node:fs/promises';
const [bPath,cPath,outPath]=process.argv.slice(2);
const base=JSON.parse(await readFile(bPath,'utf8')),cand=JSON.parse(await readFile(cPath,'utf8'));
const MiB=1048576;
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
 mainThreadMaxGapMs:r=>r.maxMainThreadGapMs,cancelMs:r=>r.cancelMs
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
  if(/5M$/.test(c)&&c!=='cancel-5M'){
   const peak=med(runs,metrics.peakIncMiB);check(peak<500,'median peak incremental PSS '+fmt(peak)+' MiB < 500 MiB');
   // Registration-path increment: at least 50% lower on the PERF-04 reference
   // shapes (tall-5M is the original csv-numeric-5M shape, 500,000 x 10) and
   // mixed data; on wide shapes the row baseline already stored packed double
   // arrays near the 8-byte floor, so the criterion there is no material
   // regression (<= 110% of baseline).
   const bi=med(bRuns,metrics.importPhaseIncMiB),ci=med(runs,metrics.importPhaseIncMiB);
   if(c==='tall-5M'||c==='mixed-5M')check(ci<=0.5*bi,'registration-path increment '+fmt(ci)+' MiB <= 50% of baseline '+fmt(bi)+' MiB');
   else check(ci<=1.1*bi,'registration-path increment '+fmt(ci)+' MiB <= 110% of baseline '+fmt(bi)+' MiB (no material regression)');
   // Retained JS heap: half the baseline, or within 25% of the column data
   // itself (the registry's typed-array bytes), whichever is reached.
   const bj=med(bRuns,metrics.jsAfterImportMiB),cj=med(runs,metrics.jsAfterImportMiB),floor=med(runs,r=>r.registryBytes==null?null:r.registryBytes/MiB);
   if(bj!=null&&cj!=null)check(cj<=0.5*bj||(floor!=null&&cj<=1.25*floor),'retained JS heap after import '+fmt(cj)+' MiB <= 50% of baseline '+fmt(bj)+' MiB or <= 125% of column data '+fmt(floor)+' MiB');
   const pre=med(runs,metrics.jsPreImportMiB),del=med(runs,metrics.jsAfterDeleteMiB);
   if(pre!=null&&del!=null)check(del-pre<=16,'JS heap recovered after delete ('+fmt(del)+' MiB vs '+fmt(pre)+' MiB before import)');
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
