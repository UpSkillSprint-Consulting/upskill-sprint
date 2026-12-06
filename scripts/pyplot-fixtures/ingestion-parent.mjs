import {createIngestionLifecycle} from '/pyplot/core/ingestion-lifecycle.mjs';
self.addEventListener('message',async({data:m})=>{
 const controller=new AbortController();let timer,lifecycle;try{
 const width=m.columns??1,n=m.rows*width,blob=new Blob([new Uint8Array(n).fill(7)]),sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
 let allowed=true;const begin=performance.now();
 const mixed=m.profile==='mixed',text=m.profile==='text';
 lifecycle=createIngestionLifecycle({authorize:()=>allowed,workerFactory:()=>{const w=new Worker('/test-fixtures/ingestion-child.mjs?width='+width+'&profile='+(text?'text':mixed?'mixed':'numeric'),{type:'module'});if(m.mode==='revoke')timer=setTimeout(()=>{allowed=false;lifecycle.dispose();},0);if(m.mode==='cancel-after-batch')w.addEventListener('message',e=>{if(e.data.kind==='progress'&&!controller.signal.aborted){self.postMessage({kind:'cancelling'});allowed=false;lifecycle.dispose();} });return w;}});
 const result=await lifecycle.prepare({blob,expected:{size:n,sha256},maxSourceBytes:n,identity:{requestId:'fixture',epoch:1,taskId:'task'},width,limits:{rows:m.rows,cells:n,stringUnits:mixed||text?16000000:1,metadataUnits:1000000,bytes:text?n*20:mixed?n*14+10000000:n*9,batchBytes:1048576},authorize:()=>allowed,signal:controller.signal,idleMs:10000,maxMs:20000});
 self.postMessage({ok:true,rows:result.rows,cells:result.cells,bytes:result.bytes,chunks:result.chunks.length,first:text?result.chunks[0].columns[0].dictionary[0]:mixed?result.chunks[0].columns[0].numbers[0]:result.chunks[0].columns[0].values[0],stringUnits:result.stringUnits,metadataUnits:result.metadataUnits,elapsedMs:performance.now()-begin});
 }catch(e){self.postMessage({ok:false,code:e.code??'ERROR'});}finally{clearTimeout(timer);lifecycle?.dispose();}
});
