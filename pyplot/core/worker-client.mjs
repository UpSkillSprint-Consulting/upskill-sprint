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
   this.#pending.delete(m.id);clearTimeout(task.timer);task.cleanup?.();
   if(m.ok===true)task.resolve(m.value);
   else task.reject(new DataError(m.error?.code??'WORKER_FAILURE',m.error?.message??'Worker operation failed'));
  });
  this.#worker.addEventListener('error',()=>this.close('WORKER_FAILURE'));
  this.#worker.addEventListener('messageerror',()=>this.close('WORKER_FAILURE'));
 }
 request(operation,args={}, {signal}={}) {
  if(this.#closed)return Promise.reject(new DataError('WORKER_CLOSED','Workspace worker is closed'));
  if(signal?.aborted)return Promise.reject(new DataError('ABORTED','Operation cancelled before dispatch'));
  if(signal&&operation!=='register')return Promise.reject(new DataError('INVALID_OPERATION','Cancellation is currently supported only for registration'));
  // Serialize commands to avoid accumulating large queued clones.
  if(this.#pending.size)return Promise.reject(new DataError('WORKER_BUSY','Wait for the current operation'));
  return new Promise((resolve,reject)=>{
   const id=++this.#next;
   const timer=setTimeout(()=>this.close('WORKER_TIMEOUT'),this.timeoutMs);
   const cancel=()=>{try{this.#worker.postMessage({protocol:1,id,kind:'cancel'});}catch{/* Outcome remains pending until reply or timeout. */}};
   const cleanup=()=>signal?.removeEventListener('abort',cancel);
   this.#pending.set(id,{resolve,reject,timer,cleanup});
   signal?.addEventListener('abort',cancel,{once:true});
   try {this.#worker.postMessage({protocol:1,id,operation,args,cancellable:!!signal});}
   catch {cleanup();clearTimeout(timer);this.#pending.delete(id);reject(new DataError('MESSAGE_FAILED','Unable to send worker request'));}
  });
 }
 // Closing is reserved for revocation, loss and timeout, not user cancellation.
 close(code='WORKER_CLOSED') {
  if(this.#closed)return;
  this.#closed=true;this.#worker.terminate();
  for(const task of this.#pending.values()){clearTimeout(task.timer);task.cleanup?.();task.reject(new DataError(code,'Workspace worker closed; unsaved data discarded'));}
  this.#pending.clear();
  this.#onClose(code);
 }
 get closed(){return this.#closed;}
}
