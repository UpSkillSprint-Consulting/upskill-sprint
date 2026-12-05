import {DataError} from './dataset.mjs';
import {DatasetWorkerClient} from './worker-client.mjs';

// Verification generations cancel superseded RPC waits. Workspace epochs change
// only when the actual workspace is revoked, lost or replaced.
export class WorkspaceSession {
 #worker=null; #identity=null; #verification=0; #epoch=0; #closed=false;
 #cancelCheck=null; #checking=null; #verify; #factory; #notify; #timeout; #state='idle';
 constructor({verify,workerFactory=options=>new DatasetWorkerClient(options),onState=()=>{},timeoutMs=8000}={}) {
  if(typeof verify!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1)throw new DataError('INVALID_SESSION','Invalid session configuration');
  this.#verify=verify;this.#factory=workerFactory;this.#notify=onState;this.#timeout=timeoutMs;
 }
 get state(){return this.#state;}
 get epoch(){return this.#epoch;}
 #publish(state){if(this.#state===state)return;this.#state=state;this.#notify(state);}
 #cancelVerification(){const cancel=this.#cancelCheck;this.#cancelCheck=null;cancel?.();}
 #revoke(){
  const worker=this.#worker;
  this.#worker=null;this.#identity=null;++this.#epoch;
  worker?.close();
 }
 #lost(worker){
  if(this.#worker!==worker||this.#closed)return;
  this.#worker=null;++this.#epoch;
  // Keep the identity and the explicit loss state; never silently recreate
  // an empty workspace on a routine authorization refresh.
  this.#publish('worker-lost');
 }
 update(user){
  if(this.#closed)return Promise.resolve();
  const revision=++this.#verification;
  this.#cancelVerification();
  if(!user||typeof user.id!=='string'||!user.id){
   this.#checking=null;this.#revoke();this.#publish('signed-out');return Promise.resolve();
  }
  if(this.#identity!==user.id){
   this.#revoke();this.#publish('checking');
  }else if(this.#worker?.closed){
   this.#lost(this.#worker);
  }else if(!this.#worker&&this.#state!=='worker-lost'){
   this.#publish('checking');
  }
  // Same-user checks keep the existing UI and worker intact. New work is
  // blocked while checking; pending results wait for the verification outcome.
  const task=this.#check(user,revision);
  const tracked=task.finally(()=>{if(this.#checking===tracked)this.#checking=null;});
  this.#checking=tracked;return tracked;
 }
 async #check(user,revision){
  let result,timer,cancel;
  const cancelled=new Promise((_,reject)=>{cancel=()=>reject(new Error('superseded'));});
  this.#cancelCheck=cancel;
  try{
   result=await Promise.race([
    Promise.resolve().then(()=>this.#verify(user)),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),this.#timeout);}),
    cancelled
   ]);
  }catch{
   if(revision!==this.#verification||this.#closed)return;
   this.#revoke();this.#publish('unavailable');return;
  }finally{clearTimeout(timer);if(this.#cancelCheck===cancel)this.#cancelCheck=null;}
  if(revision!==this.#verification||this.#closed)return;
  if(!result||result.error||typeof result.data!=='string'){
   this.#revoke();this.#publish('unavailable');return;
  }
  if(result.data!=='administrator'){this.#revoke();this.#publish('denied');return;}
  if(this.#state==='worker-lost'&&this.#identity===user.id)return;
  try{
   if(!this.#worker){
    let worker;
    worker=this.#factory({onClose:()=>this.#lost(worker)});
    this.#worker=worker;this.#identity=user.id;
    if(worker.closed){this.#lost(worker);return;}
   }
   this.#publish('ready');
  }catch{this.#revoke();this.#publish('unavailable');}
 }
 async request(operation,args={}){
  if(this.#worker?.closed)this.#lost(this.#worker);
  if(this.#state==='worker-lost')throw new DataError('WORKER_LOST','Workspace worker failed. Unsaved data was discarded; reload to start again.');
  if(this.#checking)throw new DataError('REVALIDATING','Administrator authorization is being checked');
  if(this.#state!=='ready'||!this.#worker)throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
  const worker=this.#worker,epoch=this.#epoch;
  let result;
  try{result=await worker.request(operation,args);}
  catch(e){
   if(this.#worker===worker&&worker.closed)this.#lost(worker);
   if(this.#state==='worker-lost')throw new DataError('WORKER_LOST','Workspace worker failed. Unsaved data was discarded; reload to start again.');
   if(this.#epoch!==epoch||this.#worker!==worker)throw new DataError('STALE_SESSION','Workspace authorization changed');
   throw e;
  }
  while(this.#checking&&this.#epoch===epoch&&!this.#closed)await this.#checking;
  if(this.#closed||this.#worker!==worker||this.#epoch!==epoch||this.#state!=='ready')
   throw new DataError('STALE_SESSION','Workspace authorization changed');
  return result;
 }
 dispose(){
  if(this.#closed)return;
  this.#closed=true;++this.#verification;this.#cancelVerification();this.#checking=null;
  this.#revoke();this.#publish('closed');
 }
}
