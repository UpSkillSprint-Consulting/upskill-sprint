import {readFileSync} from 'node:fs';
import {rootUrl} from './probe-root.mjs';const X=await import(rootUrl('pyplot','core','ingest','xlsx-adapter.mjs'));
const blob=new Blob([readFileSync(new URL('../fixtures/xs-wb-nodes.xlsx',import.meta.url))]);
let peak=0;const iv=setInterval(()=>{const m=process.memoryUsage();peak=Math.max(peak,m.heapUsed);},2);
const b=process.memoryUsage().heapUsed,t=performance.now();
try{await X.discover(blob);console.log('OK');}catch(e){console.log(e.code,e.message);}
clearInterval(iv);console.log(JSON.stringify({blobKB:Math.round(blob.size/1024),baselineMB:Math.round(b/1048576),peakHeapMB:Math.round(peak/1048576),ms:Math.round(performance.now()-t)}));
