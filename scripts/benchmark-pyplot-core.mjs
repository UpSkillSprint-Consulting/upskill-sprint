import { performance } from 'node:perf_hooks';
import { DatasetRegistry, selectAnalysisData } from '../pyplot/core/dataset.mjs';
const sizes = [[1000,10],[10000,20],[50000,30],[100000,50],[500000,50],[1000000,50]];
const maxCells = Number(process.env.PYPLOT_BENCH_MAX_CELLS ?? 5000000);
if (!Number.isSafeInteger(maxCells)||maxCells<1) throw Error('Invalid benchmark cell budget');
const results=[];
for(const [rows,columns] of sizes) {
 if(rows*columns>maxCells){results.push({rows,columns,status:'skipped: cell budget'});continue;}
 global.gc?.();
 const baseline=process.memoryUsage();
 const input={name:'Synthetic benchmark',source:{kind:'sample'},columns:Array.from({length:columns},(_,i)=>({name:'C'+i,type:'number'})),rows:Array.from({length:rows},(_,i)=>Array.from({length:columns},(_,j)=>(i+j)%97===0?null:(i*17+j)%1000))};
 const reg=new DatasetRegistry({limits:{rows:1000000,cells:maxCells}});
 const start=performance.now();const d=reg.register(input);const registered=performance.now();
 const result=selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:d.columns.slice(0,2).map(c=>c.id),missingPolicy:'listwise'});const projected=performance.now();
 if(result.counts.included+result.counts.excluded!==rows)throw Error('Row count invariant failed');
 const end=process.memoryUsage();
 results.push({rows,columns,registrationMs:registered-start,projectionMs:projected-registered,included:result.counts.included,heapDeltaBytes:end.heapUsed-baseline.heapUsed,rssDeltaBytes:end.rss-baseline.rss});
 reg.clear();
}
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,maxCells,results},null,2));
