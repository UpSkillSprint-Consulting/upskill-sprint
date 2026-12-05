import {DataError} from './dataset.mjs';
import {DatasetWorkerClient} from './worker-client.mjs';
// Authorization is supplied by the existing server-backed role RPC.
// This controller protects volatile UI state, not server endpoints.
export class WorkspaceSession {
 #worker=null; #identity=null; #revision=0; #closed=false; #cancelCheck=null;
 #verify; #factory; #notify; #timeout; #state='idle';
 constructor({verify,workerFactory=()=>new DatasetWorkerClient(),onState=()=>{},timeoutMs=8000}={}) {
  if(typeof verify!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1)throw new DataError('INVALID_SESSION','Invalid session configuration');
  this.#verify=verify;this.#factory=workerFactory;this.#notify=onState;this.#timeout=timeoutMs;
 }
 get state(){return this.#state;}
 #publish(state){this.#state=state;this.#notify(state);}
 #cancelVerification(){const cancel=this.#cancelCheck;this.#cancelCheck=null;cancel?.();}
 #revoke(){const worker=this.#worker;this.#worker=null;this.#identity=null;worker?.close();}
 async update(user){
  if(this.#closed)return;
  const revision=++this.#revision;this.#cancelVerification();
  if(!user||typeof user.id!=='string'||!user.id){this.#revoke();this.#publish('signed-out');return;}
  if(this.#identity!==user.id)this.#revoke();
  this.#publish('checking');
  let result,timer;
  let cancel;
  const cancelled=new Promise((_,reject)=>{cancel=()=>reject(new Error('superseded'));});
  this.#cancelCheck=cancel;
  try {
   result=await Promise.race([Promise.resolve().then(()=>this.#verify(user)),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),this.#timeout);}),cancelled]);
  }catch{
   if(revision!==this.#revision||this.#closed)return;
   this.#revoke();this.#publish('unavailable');return;
  }finally{clearTimeout(timer);if(this.#cancelCheck===cancel)this.#cancelCheck=null;}
  if(revision!==this.#revision||this.#closed)return;
  if(!result||result.error||typeof result.data!=='string'){this.#revoke();this.#publish('unavailable');return;}
  if(result.data!=='administrator'){this.#revoke();this.#publish('denied');return;}
  try{
   if(!this.#worker||this.#worker.closed){this.#worker=this.#factory();this.#identity=user.id;}
   this.#publish('ready');
  }catch{this.#revoke();this.#publish('unavailable');}
 }
 async request(operation,args={}){
  if(this.#state!=='ready'||!this.#worker||this.#worker.closed)throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
  const worker=this.#worker,revision=this.#revision;
  const result=await worker.request(operation,args);
  if(this.#closed||this.#worker!==worker||this.#revision!==revision||this.#state!=='ready')throw new DataError('STALE_SESSION','Workspace authorization changed');
  return result;
 }
 dispose(){if(this.#closed)return;this.#closed=true;++this.#revision;this.#cancelVerification();this.#revoke();this.#publish('closed');}
}
