import {DataError} from './dataset.mjs';
import {isCancellableWorkspaceOperation,isSourceOperation,isValidationRead,requiresWorkspaceCommitCheck} from './workspace-operations.mjs';
import {DEFAULT_LIMITS} from './dataset.mjs';
function workspaceWorker(cloudPersistenceEnabled){
 if(cloudPersistenceEnabled===true)return new Worker(new URL('./dataset.worker.mjs?cloudWorkspaces=1',import.meta.url),{type:'module'});
 return new Worker(new URL('./dataset.worker.mjs',import.meta.url),{type:'module'});
}
// One verified session, one outstanding command. Progress is a control event,
// not a result, and never leaves the authorization boundary.
export class DatasetWorkerClient {
 #worker; #pending=new Map(); #next=0; #closed=false; #onClose;
 #idle; #maximum; #cancelGrace;
 constructor({cloudPersistenceEnabled=false,workerFactory=()=>workspaceWorker(cloudPersistenceEnabled),timeoutMs=30000,maxTaskMs=300000,cancelGraceMs=5000,onClose=()=>{}}={}) {
  if(![timeoutMs,maxTaskMs,cancelGraceMs].every(v=>Number.isSafeInteger(v)&&v>=1&&v<=2147483647)||maxTaskMs<timeoutMs)throw new DataError('INVALID_TIMEOUT','Invalid worker timeout budget');
  this.#idle=timeoutMs;this.#maximum=maxTaskMs;this.#cancelGrace=cancelGraceMs;
  this.timeoutMs=timeoutMs;
  this.#onClose=onClose;this.#worker=workerFactory();
  this.#worker.addEventListener('message',event=>{
   const m=event.data;
   if(m?.protocol!==1||!Number.isSafeInteger(m.id))return;
   const task=this.#pending.get(m.id);if(!task)return;
   if(m.kind==='workspace-commit-check'){
    if(!task.commitCheck||task.commitCheckStarted||task.cancelling)return;
    task.commitCheckStarted=true;
    const reply=allowed=>{
     if(this.#pending.get(task.id)!==task||task.cancelling)return;
     try{this.#worker.postMessage({protocol:1,id:task.id,kind:'workspace-commit-decision',allowed:allowed===true});}
     catch{this.close('WORKER_FAILURE');}
    };
    Promise.resolve().then(()=>task.authorizeCommit?.()).then(reply,()=>reply(false));
    return;
   }
   if(m.kind==='progress'){
    if(!task.cooperative||task.cancelling||!Number.isSafeInteger(m.completed)||!Number.isSafeInteger(m.total)||
       m.total<1||m.completed<=task.completed||m.completed>m.total)return;
    if(task.total===undefined&&task.progressLimit&&m.total<=task.progressLimit)task.total=m.total;
    if(m.total!==task.total)return;
    task.completed=m.completed;task.lastProgress=performance.now();this.#arm(task);
    // Accepted progress is also offered to the caller for display (ARC-03).
    try{task.onProgress?.(m.completed,m.total);}catch{}
    return;
   }
   // V-10: validated work after the last source byte renews only the idle
   // budget; the absolute task deadline (maxTaskMs) is unchanged.
   if(m.kind==='activity'){
    if(!task.source||task.cancelling||!['process','register'].includes(m.phase))return;
    task.lastProgress=performance.now();this.#arm(task);
    try{task.onActivity?.(m.phase);}catch{}
    return;
   }
   if(m.kind!==undefined||typeof m.ok!=='boolean')return;
   this.#pending.delete(m.id);clearTimeout(task.timer);task.cleanup?.();
   if(m.ok===true&&task.cancelling&&task.discardOnCancel)task.reject(new DataError('ABORTED','Explorer operation cancelled'));
   else if(m.ok===true)task.resolve(m.value);
   else task.reject(new DataError(m.error?.code??'WORKER_FAILURE',m.error?.message??'Worker operation failed'));
  });
  this.#worker.addEventListener('error',()=>this.close('WORKER_FAILURE'));
  this.#worker.addEventListener('messageerror',()=>this.close('WORKER_FAILURE'));
 }
 #arm(task){
  clearTimeout(task.timer);
  const deadline=task.cancelling?task.cancelDeadline:Math.min(task.lastProgress+this.#idle,task.started+this.#maximum);
  task.timer=setTimeout(()=>{
   if(this.#pending.get(task.id)!==task)return;
   if(performance.now()<deadline){this.#arm(task);return;}
   if(task.cancelling||!task.cooperative){this.close('WORKER_TIMEOUT');return;}
   this.#cancel(task);
  },Math.max(1,Math.ceil(deadline-performance.now())));
 }
 #cancel(task){
  if(task.cancelling)return;
  task.cancelling=true;task.cancelDeadline=performance.now()+this.#cancelGrace;
  try{this.#worker.postMessage({protocol:1,id:task.id,kind:'cancel'});}catch{/* Unknown outcome; wait for terminal reply or hard timeout. */}
  this.#arm(task);
 }
 request(operation,args={}, {signal,onProgress,onActivity,workspaceOwner,authorizeImportCommit,authorizeWorksheetCommit}={}) {
  if(this.#closed)return Promise.reject(new DataError('WORKER_CLOSED','Workspace worker is closed'));
  if(signal?.aborted)return Promise.reject(new DataError('ABORTED','Operation cancelled before dispatch'));
  const sourceOperation=isSourceOperation(operation);
  const cooperative=isCancellableWorkspaceOperation(operation);
  if(signal&&!cooperative)return Promise.reject(new DataError('INVALID_OPERATION','This operation does not support cancellation'));
  if(this.#pending.size)return Promise.reject(new DataError('WORKER_BUSY','Wait for the current operation'));
  return new Promise((resolve,reject)=>{
   const id=++this.#next,now=performance.now();
   // Source tasks report hashing, source bytes, then registration, on a fixed 3x size scale.
   if(onProgress!==undefined&&typeof onProgress!=='function'||onActivity!==undefined&&typeof onActivity!=='function'){reject(new DataError('INVALID_OPERATION','Invalid progress callback'));return;}
   const task={id,resolve,reject,onProgress,onActivity,cooperative,source:sourceOperation,
    commitCheck:requiresWorkspaceCommitCheck(operation),
    authorizeCommit:operation==='importSource'?authorizeImportCommit:authorizeWorksheetCommit,commitCheckStarted:false,
    discardOnCancel:operation==='explorerPage'||operation==='explorerValues'||operation==='explorerStats'||operation==='explorerCleanPreview'||operation==='explorerProfile'||operation==='statisticalProfile'||operation==='statisticalComputation'||isValidationRead(operation)||operation==='validationRevision'&&args.apply===false||
     operation==='manageDatasets'&&['list','details','deletePreview','replacementPreview'].includes(args?.action)||
     operation==='transform'&&args?.action!=='execute'||operation==='variableSelection'||operation==='analysisData'||operation==='mlData'||
     operation==='workspacePersistence'&&['capture','inspectPortable','localList','localHistory','localEstimate','localRead','cloudPendingRead'].includes(args.action),
    progressLimit:operation==='workspacePersistence'?160*1024*1024:operation==='transform'?257*DEFAULT_LIMITS.rows+1:['variableSelection','analysisData','mlData','statisticalComputation'].includes(operation)?DEFAULT_LIMITS.rows:
     isValidationRead(operation)||['revise','explorerOverride','validationRevision','statisticalProfile'].includes(operation)?
      DEFAULT_LIMITS.cells+512*DEFAULT_LIMITS.columns:0,
    total:sourceOperation?3*(args?.blob?.size??0):cooperative?args?.input?.rows?.length:undefined,completed:0,started:now,lastProgress:now,cancelling:false,timer:null};
   const cancel=()=>this.#cancel(task);
   task.cleanup=()=>signal?.removeEventListener('abort',cancel);
   this.#pending.set(id,task);this.#arm(task);
   signal?.addEventListener('abort',cancel,{once:true});
   try{this.#worker.postMessage({protocol:1,id,operation,args,cancellable:cooperative,
    ...(operation==='workspacePersistence'?{workspaceOwner}:{})});}
   catch{task.cleanup();clearTimeout(task.timer);this.#pending.delete(id);reject(new DataError('MESSAGE_FAILED','Unable to send worker request'));}
  });
 }
 close(code='WORKER_CLOSED') {
  if(this.#closed)return;
  this.#closed=true;this.#worker.terminate();
  for(const task of this.#pending.values()){clearTimeout(task.timer);task.cleanup?.();task.reject(new DataError(code,'Workspace worker closed; unsaved data discarded'));}
  this.#pending.clear();this.#onClose(code);
 }
 get closed(){return this.#closed;}
}
