import {GRANTED} from './access-check.mjs';
import {MEMBER_WORKSPACES} from './workspace-release.mjs';
import {DataError} from './dataset.mjs';
import {DatasetWorkerClient} from './worker-client.mjs';
import {requiresWorkspaceCommitCheck} from './workspace-operations.mjs';

// Verification generations cancel superseded RPC waits. Workspace epochs change
// only when the actual workspace is revoked, lost or replaced.
// Retention is not authorization. Only known transport failures may suspend a
// previously verified same-user worker; malformed/authentication failures revoke.
const VERIFY_TIMEOUT=Symbol('verification timeout');
function transientVerificationFailure(result){
 const status=result?.status;
 return [0,408,429,500,502,503,504].includes(status);
}
function transientException(error){
 return error===VERIFY_TIMEOUT||error instanceof TypeError||
  (error instanceof Error&&/^(network(?: error)?|failed to fetch|load failed)$/i.test(error.message));
}
export class WorkspaceSession {
 #role=null;
 get role(){return this.#state==='ready'?this.#role:null;}
 #worker=null; #identity=null; #observedUser=null; #verification=0; #epoch=0; #closed=false;
 #mlLane=null; #mlFactory; #waiters=[];
 #cancelCheck=null; #checking=null; #verify; #factory; #notify; #timeout; #state='idle'; #grace; #deadline=null; #expiryTimer=null;
 constructor({verify,workerFactory=options=>new DatasetWorkerClient(options),onState=()=>{},mlFactory=null,timeoutMs=8000,suspensionMs=120000}={}) {
  if(typeof verify!=='function'||!Number.isSafeInteger(timeoutMs)||timeoutMs<1||!Number.isSafeInteger(suspensionMs)||suspensionMs<1||suspensionMs>120000)throw new DataError('INVALID_SESSION','Invalid session configuration');
  this.#verify=verify;this.#factory=workerFactory;this.#mlFactory=mlFactory;this.#notify=onState;this.#timeout=timeoutMs;this.#grace=suspensionMs;
 }
 get state(){return this.#state;}
 get ownerId(){return this.#state==='ready'?this.#identity:null;}
 get epoch(){return this.#epoch;}
 #publish(state){
  if(this.#state===state)return;
  this.#state=state;for(const wake of this.#waiters.splice(0))wake();
  this.#notify(state);
 }
 #closeML(){const lane=this.#mlLane;this.#mlLane=null;lane?.close();}
 #cancelVerification(){const cancel=this.#cancelCheck;this.#cancelCheck=null;cancel?.();}
 #clearSuspension(){
  clearTimeout(this.#expiryTimer);this.#expiryTimer=null;this.#deadline=null;
 }
 #expire(){
  if(this.#deadline===null||Date.now()<this.#deadline)return;
  const worker=this.#worker;
  this.#clearSuspension();
  this.#worker=null;++this.#epoch;this.#closeML();
  worker?.close();
  // The same identity cannot silently get a new empty workspace.
  this.#publish('worker-lost');
 }
 #verificationFailed(user,transient){
  this.#expire();
  if(this.#state==='worker-lost'&&this.#identity===user.id)return;
  if(transient&&this.#identity===user.id&&this.#worker&&!this.#worker.closed){
   if(this.#deadline===null){
    this.#deadline=Date.now()+this.#grace;
    const expire=()=>{
     if(this.#deadline===null)return;
     this.#expire();
     if(this.#deadline!==null)this.#expiryTimer=setTimeout(expire,Math.max(1,this.#deadline-Date.now()));
    };
    this.#expiryTimer=setTimeout(expire,this.#grace);
   }
   this.#publish('suspended');return;
  }
  this.#revoke();this.#publish('unavailable');
 }
 #revoke(){
  this.#clearSuspension();
  const worker=this.#worker;
  this.#worker=null;this.#identity=null;++this.#epoch;this.#closeML();
  worker?.close();
 }
 #lost(worker){
  if(this.#worker!==worker||this.#closed)return;
  this.#clearSuspension();this.#worker=null;++this.#epoch;this.#closeML();
  // Keep the identity and the explicit loss state; never silently recreate
  // an empty workspace on a routine authorization refresh.
  this.#publish('worker-lost');
 }
 update(user){
  if(this.#closed)return Promise.resolve();
  this.#expire();
  const revision=++this.#verification;
  this.#cancelVerification();
  if(!user||typeof user.id!=='string'||!user.id){
   this.#observedUser=null;this.#checking=null;this.#revoke();this.#publish('signed-out');return Promise.resolve();
  }
  const sameObserved=this.#observedUser?.id===user.id;
  this.#observedUser=user;
  if(this.#identity!==user.id){
   if(!sameObserved||this.#state!=='denied'){
    this.#revoke();this.#publish('checking');
   }
  }else if(this.#worker?.closed){
   this.#lost(this.#worker);
  }else if(!this.#worker&&this.#state!=='worker-lost'&&this.#state!=='denied'){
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
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(VERIFY_TIMEOUT),this.#timeout);}),
    cancelled
   ]);
  }catch(error){
   if(revision!==this.#verification||this.#closed)return;
   this.#verificationFailed(user,transientException(error));return;
  }finally{clearTimeout(timer);if(this.#cancelCheck===cancel)this.#cancelCheck=null;}
  if(revision!==this.#verification||this.#closed)return;
  this.#expire();
  if(!result||result.error||typeof result.data!=='string'){
   this.#verificationFailed(user,transientVerificationFailure(result));return;
  }
  if(!['administrator',GRANTED].includes(result.data)&&!(MEMBER_WORKSPACES&&['registered','special','premium'].includes(result.data))){
   this.#revoke();this.#publish('denied');return;
  }
  this.#role=result.data;
  if(this.#state==='worker-lost'&&this.#identity===user.id)return;
  this.#clearSuspension();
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
 async request(operation,args={},options={}){
  this.#expire();
  if(this.#worker?.closed)this.#lost(this.#worker);
  if(this.#state==='worker-lost')throw new DataError('WORKER_LOST','Workspace worker failed. Unsaved data was discarded; reload to start again.');
  if(this.#state==='suspended')throw new DataError('AUTH_SUSPENDED','Workspace temporarily locked; verify access before retrying');
  if(this.#checking)throw new DataError('REVALIDATING','PyPlot access is being checked');
  if(this.#state!=='ready'||!this.#worker)throw new DataError('ACCESS_DENIED','PyPlot workspace is not available');
  const worker=this.#worker,epoch=this.#epoch;
  const owner=this.#identity;
  const sameSession=()=>!this.#closed&&this.#worker===worker&&this.#epoch===epoch&&
   this.#observedUser?.id===owner&&!worker.closed&&!options.signal?.aborted;
  const authorizeCommit=async()=>{
   if(!sameSession())return false;
   // A check begun before the worker asked to commit is insufficient.
   await this.update(this.#observedUser);
   while(this.#checking&&sameSession())await this.#checking;
   return sameSession()&&this.#state==='ready';
  };
  const workerOptions=operation==='workspacePersistence'?{...options,workspaceOwner:owner}:
   operation==='importSource'?{...options,authorizeImportCommit:authorizeCommit}:
   requiresWorkspaceCommitCheck(operation)?{...options,authorizeWorksheetCommit:authorizeCommit}:options;
  let result,failure,failed=false;
  try{result=await worker.request(operation,args,workerOptions);}
  catch(e){
   failed=true;failure=e;
   if(this.#worker===worker&&worker.closed)this.#lost(worker);
   if(this.#state==='worker-lost')throw new DataError('WORKER_LOST','Workspace worker failed. Unsaved data was discarded; reload to start again.');
   if(this.#epoch!==epoch||this.#worker!==worker)throw new DataError('STALE_SESSION','Workspace authorization changed');
  }
  while(this.#checking&&this.#epoch===epoch&&!this.#closed)await this.#checking;
  this.#expire();
  if(this.#state==='suspended'&&this.#worker===worker&&this.#epoch===epoch)
   throw new DataError('AUTH_SUSPENDED','Workspace locked; operation outcome may be unknown. Reconcile before retrying.');
  if(this.#closed||this.#worker!==worker||this.#epoch!==epoch||this.#state!=='ready')
   throw new DataError('STALE_SESSION','Workspace authorization changed');
  if(failed)throw failure;
  return result;
 }
 /** Whether this session can run ML jobs. No factory means that ML Studio is switched off. */
 get mlAvailable(){return typeof this.#mlFactory==='function'&&this.#state==='ready';}
 /**
  * What the ML lane may do, for this sign-in and workspace only. The lane asks before it takes a job, starts one or gives out an answer.
  * It lives as long as the workspace epoch, so a lane kept from an earlier sign-in stays closed.
  */
 #mlGate(){
  const epoch=this.#epoch,over=()=>this.#closed||this.#epoch!==epoch;
  return Object.freeze({
   state:()=>{
    this.#expire();
    if(over())return 'closed';
    if(this.#checking||this.#state==='suspended')return 'wait';
    return this.#state==='ready'?'open':'closed';
   },
   check:()=>{
    this.#expire();
    if(over())throw new DataError('STALE_SESSION','Workspace authorization changed');
    if(this.#state==='suspended')throw new DataError('AUTH_SUSPENDED','Workspace temporarily locked; verify access before retrying');
    if(this.#checking)throw new DataError('REVALIDATING','PyPlot access is being checked');
    if(this.#state!=='ready')throw new DataError('ACCESS_DENIED','PyPlot workspace is not available');
   },
   changed:()=>this.#checking?.catch(()=>{})??new Promise(wake=>this.#waiters.push(wake))
  });
 }
 #ml(){
  if(typeof this.#mlFactory!=='function')throw new DataError('ML_UNAVAILABLE','ML Studio is not available');
  this.#mlGate().check();
  return this.#mlLane??=this.#mlFactory({gate:this.#mlGate()});
 }
 /** Trains and compares models. Returns a job. Signing out, losing access or losing the workspace drops it. */
 runML(input){return this.#ml().run(input);}
 finalTestML(input){return this.#ml().finalTest(input);}
 holdsML(modelId){return this.#mlLane?.holds(modelId)??false;}
 releaseML(modelId){this.#mlLane?.release(modelId);}
 /** Drops every ML job, answer and model. Call it when another project opens. */
 clearML(){this.#mlLane?.clear();}
 dispose(){
  if(this.#closed)return;
  this.#closed=true;++this.#verification;this.#cancelVerification();this.#checking=null;
  this.#revoke();this.#publish('closed');
 }
}
