import {createBatchSender} from '/pyplot/core/ingestion-sender.mjs';
self.addEventListener('message',async({data:m})=>{
 if(m?.kind!=='prepare')return;
 const identity={requestId:m.requestId,epoch:m.epoch,taskId:m.taskId},message=(kind,fields)=>({protocol:1,kind,...identity,...fields});
 try{
 const sender=createBatchSender({identity,port:self,width:1,maxBatchBytes:1048576});
 const source=new Uint8Array(await m.source.arrayBuffer());
 // Test fixture: one numeric cell per source byte; NOT a production adapter.
 const n=source.length;
 for(let i=0;i<n;i+=4096){const end=Math.min(i+4096,n),values=Float64Array.from(source.subarray(i,end)),valid=new Uint8Array(end-i).fill(1);await sender.send([{kind:'number',values,valid}],end-i);if(values.byteLength!==0)throw Error('Transfer failed');self.postMessage(message('progress',{completed:end,total:n}));}
 const batches=sender.finish();self.postMessage(message('result',{batches,rows:n,sha256:m.sha256}));
 }catch{self.postMessage(message('invalid',{}));}
});
