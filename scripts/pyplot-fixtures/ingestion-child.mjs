import {createBatchSender} from '/pyplot/core/ingestion-sender.mjs';
self.addEventListener('message',async({data:m})=>{
 if(m?.kind!=='prepare')return;
 const identity={requestId:m.requestId,epoch:m.epoch,taskId:m.taskId},message=(kind,fields)=>({protocol:1,kind,...identity,...fields});
 try{
 const width=Number(new URL(self.location.href).searchParams.get('width')??1);
 const profile=new URL(self.location.href).searchParams.get('profile'),mixed=profile==='mixed',text=profile==='text';
 const sender=createBatchSender({identity,port:self,width,maxBatchBytes:1048576});
 const source=new Uint8Array(await m.source.arrayBuffer());
 // Test fixture: one numeric cell per source byte; NOT a production adapter.
 const n=source.length,widthRows=n/width;if(!Number.isSafeInteger(widthRows))throw Error('Invalid fixture dimensions');
 const step=Math.max(1,Math.min(4096,Math.floor(1048576/((text?32:mixed?14:9)*width))));
 for(let i=0;i<widthRows;i+=step){const end=Math.min(i+step,widthRows),columns=Array.from({length:width},(_,j)=>text?{kind:'text',codes:Uint32Array.from({length:end-i},(_,k)=>k+1),dictionary:Array.from({length:end-i},(_,k)=>((i+k)*width+j).toString(36).padStart(6,'0'))}:mixed?{kind:'mixed',tags:Uint8Array.from({length:end-i},(_,k)=>k%2?2:1),numbers:Float64Array.from({length:end-i},(_,k)=>k%2?0:7),codes:Uint32Array.from({length:end-i},(_,k)=>k%2?1:0),dictionary:end-i>1?['abc']:[]}:{kind:'number',values:Float64Array.from({length:end-i},(_,k)=>source[(i+k)*width+j]),valid:new Uint8Array(end-i).fill(1)});await sender.send(columns,end-i);if(columns.some(c=>text?c.codes.byteLength!==0:mixed?c.numbers.byteLength!==0||c.tags.byteLength!==0||c.codes.byteLength!==0:c.values.byteLength!==0||c.valid.byteLength!==0))throw Error('Transfer failed');self.postMessage(message('progress',{completed:end*width,total:n}));}
 const terminal=sender.finish();self.postMessage(message('result',{...terminal,rows:widthRows,sha256:m.sha256}));
 }catch{self.postMessage(message('invalid',{}));}
});
