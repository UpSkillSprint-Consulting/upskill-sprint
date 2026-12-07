// XS probe 14: per-row defined-name routing cost (512 whole-column names) vs no names.
import {readFileSync} from 'node:fs';
import {rootUrl} from './probe-root.mjs';const X=await import(rootUrl('pyplot','core','ingest','xlsx-adapter.mjs'));
for(const f of process.argv.slice(2)){const t=performance.now();try{const d=await X.discover(new Blob([readFileSync(new URL('../fixtures/'+f,import.meta.url))]));console.log(JSON.stringify({f,ok:true,ms:Math.round(performance.now()-t),locations:d.locations.length}));}catch(e){console.log(JSON.stringify({f,code:e.code,msg:e.message,ms:Math.round(performance.now()-t)}));}}
