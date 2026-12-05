import {DataError} from './dataset.mjs';
import {normalizeTaskIdentity,validateBatch,makeTaskMessage} from './ingestion-protocol.mjs';
// Dedicated worker-side sender. One outstanding transferred batch; no parsing.
export function createBatchSender({identity,port,width,maxBatchBytes,signal}={}){
 const task=normalizeTaskIdentity(identity);
 let sequence=0,pending=null,closed=false;
 const fail=m=>new DataError('INVALID_INGESTION_PROTOCOL',m);
 function close(reason=fail('Sender closed')){if(closed)return;closed=true;port.removeEventListener('message',receive);signal?.removeEventListener('abort',abort);const p=pending;pending=null;p?.reject(reason);}
 function abort(){close(new DataError('ABORTED','Sender aborted'));}
 function receive({data:m}){if(closed)return;try{
  if(!pending)throw fail('Unexpected acknowledgment');
  const expected=makeTaskMessage(task,'ack',{sequence:pending.sequence});
  if(!m||Object.keys(m).length!==Object.keys(expected).length||Object.keys(expected).some(k=>!Object.hasOwn(m,k)||m[k]!==expected[k]))throw fail('Invalid acknowledgment');
  const p=pending;pending=null;p.resolve();
 }catch(e){close(e);}}
 port.addEventListener('message',receive);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
 return Object.freeze({
  send(columns,rowCount){if(closed||pending)return Promise.reject(fail('Sender unavailable or batch outstanding'));
   const message={protocol:1,kind:'batch',...task,sequence:sequence+1,rowCount,columns};
   let b;try{b=validateBatch(message,task,{width,maxBatchBytes});}catch(e){close(e);return Promise.reject(e);}
   sequence=b.sequence;return new Promise((resolve,reject)=>{pending={sequence,resolve,reject};try{port.postMessage(message,b.transfer);}catch(e){close(e);}});
  },
  finish(){if(closed||pending)throw fail('Sender not ready');close();return sequence;},close
 });
}
