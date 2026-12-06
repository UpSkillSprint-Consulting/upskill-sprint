// XS probe 15: cancellation latency during spill-route rebuilds (xs-spill-256.xlsx, 4 KB).
import {readFileSync} from 'node:fs';
import {rootUrl} from './probe-root.mjs';const X=await import(rootUrl('pyplot','core','ingest','xlsx-adapter.mjs'));
const c=new AbortController();const t=performance.now();let abortedAt=null;
setTimeout(()=>{abortedAt=performance.now()-t;c.abort();},200);
const lag=[];let last=performance.now();const iv=setInterval(()=>{const n=performance.now();lag.push(n-last);last=n;},50);
try{await X.discover(new Blob([readFileSync(new URL('../fixtures/xs-spill-256.xlsx',import.meta.url))]),{},{signal:c.signal});console.log('completed');}catch(e){console.log(e.code);}
clearInterval(iv);
console.log(JSON.stringify({abortRequestedMs:abortedAt===null?null:Math.round(abortedAt),settledMs:Math.round(performance.now()-t),maxEventLoopStallMs:Math.round(Math.max(...lag))}));
