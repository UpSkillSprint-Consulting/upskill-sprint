import {DataError} from './dataset.mjs';
// A client belongs to one verified administrator session. Never share across identities.
export class DatasetWorkerClient {
 #worker; #pending=new Map(); #next=0; #closed=false; #onClose;
 constructor({workerFactory=()=>new Worker(new URL('./dataset.worker.mjs',import.meta.url),{type:'module'}),timeoutMs=30000,onClose=()=>{}}={}) {
  if(!Number.isSafeInteger(timeoutMs)||timeoutMs<1) throw new DataError('INVALID_TIMEOUT','Invalid worker timeout');
  this.timeoutMs=timeoutMs;
  this.#onClose=onClose;
  this.#worker=workerFactory();
  this.#worker.addEventListener('message',event=>{
   const m=event.data;
   if(m?.protocol!==1||!Number.isSafeInteger(m.id))return;
   const task=this.#pending.get(m.id);
   if(!task)return;
   this.#pending.delete(m.id);clearTimeout(task.timer);
   if(m.ok===true)task.resolve(m.value);
   else task.reject(new DataError(m.error?.code??'WORKER_FAILURE',m.error?.message??'Worker operation failed'));
  });
  this.#worker.addEventListener('error',()=>this.close('WORKER_FAILURE'));
  this.#worker.addEventListener('messageerror',()=>this.close('WORKER_FAILURE'));
 }
 request(operation,args={}) {
  if(this.#closed)return Promise.reject(new DataError('WORKER_CLOSED','Workspace worker is closed'));
  // Serialize commands to avoid accumulating large queued clones.
  if(this.#pending.size)return Promise.reject(new DataError('WORKER_BUSY','Wait for the current operation'));
  return new Promise((resolve,reject)=>{
   const id=++this.#next;
   const timer=setTimeout(()=>this.close('WORKER_TIMEOUT'),this.timeoutMs);
   this.#pending.set(id,{resolve,reject,timer});
   try {this.#worker.postMessage({protocol:1,id,operation,args});}
   catch {clearTimeout(timer);this.#pending.delete(id);reject(new DataError('MESSAGE_FAILED','Unable to send worker request'));}
  });
 }
 // A synchronous worker operation cannot be interrupted by a message.
 // Hard cancellation intentionally discards the entire volatile workspace.
 close(code='WORKER_CLOSED') {
  if(this.#closed)return;
  this.#closed=true;this.#worker.terminate();
  for(const task of this.#pending.values()){clearTimeout(task.timer);task.reject(new DataError(code,'Workspace worker closed; unsaved data discarded'));}
  this.#pending.clear();
  this.#onClose(code);
 }
 get closed(){return this.#closed;}
}
