import {runIngestionTransport} from '/pyplot/core/ingestion-transport.mjs';
self.addEventListener('message',async({data:m})=>{
 const controller=new AbortController();let timer;try{
 const n=m.rows,blob=new Blob([new Uint8Array(n).fill(7)]),sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 let allowed=true;const begin=performance.now();
 const result=await runIngestionTransport({workerFactory:()=>{const w=new Worker('/test-fixtures/ingestion-child.mjs',{type:'module'});if(m.mode==='revoke')timer=setTimeout(()=>{allowed=false;controller.abort();},0);return w;},blob,expected:{size:n,sha256},maxSourceBytes:n,identity:{requestId:'fixture',epoch:1,taskId:'task'},width:1,limits:{rows:n,cells:n,stringUnits:1,metadataUnits:1000,bytes:n*9,batchBytes:1048576},authorize:()=>allowed,signal:controller.signal,idleMs:10000,maxMs:20000});
 self.postMessage({ok:true,rows:result.rows,bytes:result.bytes,chunks:result.chunks.length,first:result.chunks[0].columns[0].values[0],elapsedMs:performance.now()-begin});
 }catch(e){self.postMessage({ok:false,code:e.code??'ERROR'});}finally{clearTimeout(timer);}
});
