// XS probe 02: text accumulation across runs/child elements before the 32,767-char cell check.
import {readFileSync} from 'node:fs';
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const X=await import(ROOT+'/pyplot/core/ingest/xlsx-adapter.mjs');
const FIX=new URL('../fixtures/',import.meta.url);
const file=process.argv[2];
const blob=new Blob([readFileSync(new URL(file,FIX))]);
let peak=0;const base=process.memoryUsage();const iv=setInterval(()=>{const m=process.memoryUsage();peak=Math.max(peak,m.heapUsed+m.external);},5);
const t=performance.now();let out;
try{const d=await X.discover(blob);out='OK '+JSON.stringify(d.previews[d.locations[0]?.id]?.rows?.[0]?.[0]?.length??null);}catch(e){out=(e.code??e.name)+': '+e.message;}
clearInterval(iv);
console.log(JSON.stringify({file,blobBytes:blob.size,outcome:out,ms:Math.round(performance.now()-t),peakHeapPlusExternalMB:Math.round(peak/1048576),baselineMB:Math.round((base.heapUsed+base.external)/1048576)}));
