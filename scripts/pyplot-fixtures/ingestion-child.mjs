import {createBatchSender} from '/pyplot/core/ingestion-sender.mjs';
self.addEventListener('message',async({data:m})=>{
 if(m?.kind!=='prepare')return;
 const identity={requestId:m.requestId,epoch:m.epoch,taskId:m.taskId},message=(kind,fields)=>({protocol:1,kind,...identity,...fields});
 try{
 const width=Number(new URL(self.location.href).searchParams.get('width')??1);
 const sender=createBatchSender({identity,port:self,width,maxBatchBytes:1048576});
 const source=new Uint8Array(await m.source.arrayBuffer());
 // Test fixture: one numeric cell per source byte; NOT a production adapter.
 const n=source.length,widthRows=n/width;if(!Number.isSafeInteger(widthRows))throw Error('Invalid fixture dimensions');
 const step=Math.max(1,Math.min(4096,Math.floor(1048576/(9*width))));
 for(let i=0;i<widthRows;i+=step){const end=Math.min(i+step,widthRows),columns=Array.from({length:width},(_,j)=>({kind:'number',values:Float64Array.from({length:end-i},(_,k)=>source[(i+k)*width+j]),valid:new Uint8Array(end-i).fill(1)}));await sender.send(columns,end-i);if(columns.some(c=>c.values.byteLength!==0||c.valid.byteLength!==0))throw Error('Transfer failed');self.postMessage(message('progress',{completed:end*width,total:n}));}
 const batches=sender.finish();self.postMessage(message('result',{batches,rows:widthRows,sha256:m.sha256}));
 }catch{self.postMessage(message('invalid',{}));}
});
