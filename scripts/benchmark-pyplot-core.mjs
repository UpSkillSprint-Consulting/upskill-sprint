import {performance} from 'node:perf_hooks';
import {cpus,totalmem} from 'node:os';
import {writeFileSync,mkdirSync} from 'node:fs';
import {DatasetRegistry,DEFAULT_LIMITS} from '../pyplot/core/dataset.mjs';
import {createDataAccess} from '../pyplot/core/data-access.mjs';
import {SIZES,makeInput,projectionWidth} from './pyplot-fixtures/benchmark-data.mjs';
import {benchmarkRevision} from './pyplot-benchmark-revision.mjs';
const maxCells=Number(process.env.PYPLOT_BENCH_MAX_CELLS??DEFAULT_LIMITS.cells);
if(!Number.isSafeInteger(maxCells)||maxCells<1||maxCells>DEFAULT_LIMITS.cells)throw Error('Invalid benchmark cell budget');
const results=[];
for(const [rows,columns] of SIZES){
 const cells=rows*columns;
 if(cells>maxCells){results.push({rows,columns,cells,status:'skipped: cell budget'});continue;}
 global.gc?.();const baseline=process.memoryUsage(),t0=performance.now();
 let input=makeInput(rows,columns);const generated=performance.now(),inputMemory=process.memoryUsage();
 const registry=new DatasetRegistry();const d=registry.register(input),registered=performance.now(),registeredMemory=process.memoryUsage();
 const access=createDataAccess(registry),width=projectionWidth(rows,columns),request={datasetId:d.id,version:1,columnIds:d.columns.slice(0,Math.max(1,width)).map(c=>c.id)};
 const rangeStart=performance.now(),range=access.range({...request,limit:Math.min(1000,rows)}),rangeMs=performance.now()-rangeStart;
 if(range.rowIds.length!==Math.min(1000,rows))throw Error('Range invariant failed');
 let projectionMs=null,projectionStatus='skipped: response cell limit';
 if(width){const t=performance.now(),p=access.projectNumeric(request);projectionMs=performance.now()-t;projectionStatus='passed';if(p.counts.included+p.counts.excluded!==rows)throw Error('Projection invariant failed');}
 else{try{access.projectNumeric(request);throw Error('Oversize projection accepted');}catch(e){if(e.code!=='OUTPUT_LIMIT')throw e;}projectionStatus='bounded: OUTPUT_LIMIT verified';}
 registry.clear();input=null;
 // Snapshot deltas are not peak memory or proof of reclamation.
 results.push({rows,columns,cells,status:'passed',generationMs:generated-t0,registrationMs:registered-generated,rangeMs,projectionMs,projectionStatus,memory:{baseline,input:inputMemory,registered:registeredMemory,heapDeltaBytes:registeredMemory.heapUsed-baseline.heapUsed,rssDeltaBytes:registeredMemory.rss-baseline.rss},processMaxRssKiB:process.resourceUsage().maxRSS});
}
const report={version:1,...benchmarkRevision(),node:process.version,platform:process.platform,arch:process.arch,cpu:cpus()[0]?.model,hostMemoryBytes:totalmem(),maxCells,results};
mkdirSync('artifacts/pyplot-benchmarks',{recursive:true});writeFileSync('artifacts/pyplot-benchmarks/core.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
