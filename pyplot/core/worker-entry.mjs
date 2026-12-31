import {createWorkerService,handleMessage} from './worker-service.mjs';
import {DataError} from './dataset.mjs';
import {constrainIngestion} from './ingestion-policy.mjs';
import {createIngestionLifecycle} from './ingestion-lifecycle.mjs';
import {isWorkspaceOperation,isCooperativeExplorerOperation,requiresWorkspaceCommitCheck} from './workspace-operations.mjs';
import {createIngestionService} from './ingestion-service.mjs';
import {normalizeIngestionFailure} from './ingestion-protocol.mjs';
const SOURCE_OPERATIONS=new Set(['discoverSource','validateSource','importSource']);
// Cancel is a control message for the current request, not a registry command.
// Registration commits synchronously; cancellation after commit cannot undo it.
export function attachWorker({listen,send,ingestionWorkerFactory,importsEnabled=false,sourcePolicy,portableImportsEnabled=false,cloudPersistenceEnabled=false}={}){
 let active=null,disposed=false,epoch=0,lastPreparation=null,workspaceOwner=null;
 const dispatch=createWorkerService({persistenceOwner:()=>disposed?null:workspaceOwner,cloudPersistenceEnabled,portableImportsEnabled});
 // This private handle is returned only to the trusted worker bootstrap, never
 // exposed through the public message dispatcher.
 const ingestion=typeof ingestionWorkerFactory==='function'?createIngestionLifecycle({authorize:()=>!disposed,workerFactory:ingestionWorkerFactory}):null;
 const error=(id,code,message)=>({protocol:1,id,ok:false,error:{code,message}});
 async function prepareTask(options){
  if(disposed||!ingestion)throw new DataError('ACCESS_DENIED','Internal ingestion unavailable');
  const generation=epoch;
  // Identity is owned by this workspace instance; do not trust supplied epoch.
  const identity={requestId:crypto.randomUUID(),taskId:crypto.randomUUID(),epoch:generation};
  const result=await ingestion.prepare({...constrainIngestion(options),identity});
  if(disposed||epoch!==generation)throw new DataError('ABORTED','Workspace generation changed');
  return result;
 }
 function settleCommit(task,allowed){
  const decide=task?.decideCommit;
  if(!decide)return;
  task.decideCommit=null;decide(allowed);
 }
 async function authorizeCommit(){
  const task=active;
  if(!task||disposed||task.controller.signal.aborted)throw new DataError('ABORTED','Operation cancelled before commit');
  // The private workspace worker waits for a fresh role check on the main thread.
  const allowed=await new Promise(resolve=>{
   task.decideCommit=resolve;
   send({protocol:1,id:task.id,kind:'workspace-commit-check'},[]);
  });
  if(disposed||active!==task||task.controller.signal.aborted)throw new DataError('ABORTED','Operation cancelled before commit');
  if(allowed!==true)throw new DataError('ACCESS_DENIED','Administrator authorization required to commit the workspace change');
 }
 const sources=createIngestionService({prepare:prepareTask,dispatch,isCurrent:()=>!disposed,
  importsEnabled:importsEnabled===true&&!!ingestion,sourcePolicy,beforeImportCommit:authorizeCommit});
 listen(message=>{
  if(disposed)return;
  if(message?.protocol===1&&message.kind==='workspace-commit-decision'){
   if(active?.id===message.id)settleCommit(active,message.allowed===true);
   return;
  }
  if(message?.protocol===1&&message.kind==='cancel'){
   if(active?.id===message.id){active.controller?.abort();settleCommit(active,false);}
   if(lastPreparation?.id===message.id){
    const {handle,operation='analysisData'}=lastPreparation;
    lastPreparation=null;
    void dispatch(operation,{action:'release',handle}).catch(()=>{});
   }
   return;
  }
  if(message?.protocol===1&&Number.isSafeInteger(message.id)&&message.id>0&&(SOURCE_OPERATIONS.has(message.operation)||isCooperativeExplorerOperation(message.operation))&&message.cancellable!==true){send(error(message.id,'INVALID_MESSAGE','Operation must be cancellable'),[]);return;}
  if(message?.protocol===1&&Number.isSafeInteger(message.id)&&message.id>0&&!isWorkspaceOperation(message.operation)){send(error(message.id,'UNKNOWN_OPERATION','Unsupported workspace operation'),[]);return;}
  if(active||ingestion?.busy){send(error(message?.id,'WORKER_BUSY','Wait for the current operation'),[]);return;}
  if(message?.protocol===1&&message.operation==='workspacePersistence'){
   const owner=message.workspaceOwner;
   if(typeof owner!=='string'||!owner||owner.length>256||workspaceOwner!==null&&owner!==workspaceOwner){
    send(error(message.id,'ACCESS_DENIED','Saved workspace identity is unavailable'),[]);return;
   }
   workspaceOwner=owner;
  }
  lastPreparation=null;
  if(message?.protocol===1&&Number.isSafeInteger(message.id)&&message.id>0&&message.cancellable===true&&(message.operation==='register'||message.operation==='revise'||SOURCE_OPERATIONS.has(message.operation)||isCooperativeExplorerOperation(message.operation))){
   const controller=new AbortController();
   const task={id:message.id,controller};active=task;
   const progress=(completed,total)=>{if(!disposed)send({protocol:1,id:task.id,kind:'progress',completed,total},[]);};
   // Source operations: 3 x size scale (V-11). Activity is forwarded at most
   // 4 times per second and only while the task is current (V-10).
   const sourceTotal=3*(message.args?.blob?.size??0);let lastActivity=0;
   const activity=phase=>{const now=performance.now();if(disposed||active!==task||now-lastActivity<250||!['process','register'].includes(phase))return;lastActivity=now;send({protocol:1,id:task.id,kind:'activity',phase},[]);};
   const run=SOURCE_OPERATIONS.has(message.operation)
    ?()=>sources[message.operation](message.args,controller.signal,n=>progress(Math.min(sourceTotal,Math.max(1,n)),sourceTotal),activity)
    :()=>dispatch(message.operation,message.args,controller.signal,progress,
      requiresWorkspaceCommitCheck(message.operation)?authorizeCommit:undefined);
   Promise.resolve().then(run).then(
    value=>{
     if(disposed)return;
     if(message.operation==='analysisData'&&message.args?.action==='prepare'&&value.handle)
      lastPreparation={id:task.id,handle:value.handle};
     // An ML preparation, or a profile of its training rows, whose answer nobody will receive.
     if(message.operation==='mlData'&&value?.handle)
      lastPreparation={id:task.id,handle:value.handle,operation:message.args.action==='prepare'?'mlData':'analysisData'};
     const {alignment,categories,errors,secondary,frames,groupPanels}=message.operation==='statisticalComputation'?value.result:{};
     const transfer=alignment?[...new Set([
      alignment.sourceIndices.buffer,alignment.x.buffer,alignment.y.buffer,
      ...(categories?[categories.membership.buffer]:[]),
      ...Object.values(errors??{}).flatMap(({plus,minus})=>[plus.buffer,minus.buffer]),
      ...(secondary?[secondary.alignment.sourceIndices.buffer,secondary.alignment.x.buffer,secondary.alignment.y.buffer]:[]),
      ...(secondary?.categories?[secondary.categories.membership.buffer]:[]),
      ...(frames?[frames.primary.membership.buffer]:[]),
      ...(frames?.secondary?[frames.secondary.membership.buffer]:[]),
      ...(groupPanels??[]).flatMap(panel=>[panel,...(panel.secondary?[panel.secondary]:[])]).flatMap(series=>[
       series.alignment.sourceIndices.buffer,series.alignment.x.buffer,series.alignment.y.buffer,
       ...Object.values(series.errors??{}).flatMap(({plus,minus})=>minus?[plus.buffer,minus.buffer]:[plus.buffer]),
      ]),
     ])]:[];
     send({protocol:1,id:task.id,ok:true,value},transfer);
    },
    e=>{if(!disposed){const f=normalizeIngestionFailure(e,{allowedCodes:null,fallbackCode:'WORKER_FAILURE',fallbackMessage:'Worker operation failed'});send(error(task.id,f.code,f.message),[]);}}
   ).finally(()=>{if(active===task)active=null;});
   return;
  }
  const reply=handleMessage(dispatch,message);
  const transfer=reply.ok&&message.operation==='projectNumeric'
   ?[reply.value.sourceIndices.buffer,...reply.value.columns.map(c=>c.values.buffer)]:[];
  send(reply,transfer);
 });
 return Object.freeze({
  async prepareInternal(options){
   // ARC-09: single code path for identity and generation checks.
   if(!disposed&&ingestion&&(active||ingestion.busy))throw new DataError('WORKER_BUSY','Workspace operation already active');
   return prepareTask(options);
  },
  cancelInternal(){ingestion?.cancel();},
  dispose(){if(disposed)return;disposed=true;++epoch;ingestion?.dispose();active?.controller.abort();settleCommit(active,false);dispatch.closePersistence();}
 });
}
