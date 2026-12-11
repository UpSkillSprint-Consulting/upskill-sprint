import {createWorkerService,handleMessage} from './worker-service.mjs';
import {DataError} from './dataset.mjs';
import {constrainIngestion} from './ingestion-policy.mjs';
import {createIngestionLifecycle} from './ingestion-lifecycle.mjs';
import {isWorkspaceOperation,isCooperativeExplorerOperation} from './workspace-operations.mjs';
import {createIngestionService} from './ingestion-service.mjs';
import {normalizeIngestionFailure} from './ingestion-protocol.mjs';
const SOURCE_OPERATIONS=new Set(['discoverSource','validateSource','importSource']);
// Cancel is a control message for the current request, not a registry command.
// Registration commits synchronously; cancellation after commit cannot undo it.
export function attachWorker({listen,send,ingestionWorkerFactory,importsEnabled=false,cloudPersistenceEnabled=false}={}){
 let active=null,disposed=false,epoch=0,lastPreparation=null,workspaceOwner=null;
 const dispatch=createWorkerService({persistenceOwner:()=>disposed?null:workspaceOwner,cloudPersistenceEnabled,
  portableImportsEnabled:importsEnabled===true&&typeof ingestionWorkerFactory==='function'});
 // This private handle is returned only to the trusted worker bootstrap, never
 // exposed through the public message dispatcher. No production parser yet.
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
 // Production bootstrap passes importsEnabled=false; the operations then fail
 // closed with IMPORTS_DISABLED before reading the source.
 const sources=createIngestionService({prepare:prepareTask,dispatch,isCurrent:()=>!disposed,importsEnabled:importsEnabled===true&&!!ingestion});
 listen(message=>{
  if(disposed)return;
  if(message?.protocol===1&&message.kind==='cancel'){
   if(active?.id===message.id)active.controller?.abort();
   if(lastPreparation?.id===message.id){
    const {handle}=lastPreparation;
    lastPreparation=null;
    void dispatch('analysisData',{action:'release',handle}).catch(()=>{});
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
    :()=>dispatch(message.operation,message.args,controller.signal,progress);
   Promise.resolve().then(run).then(
    value=>{
     if(disposed)return;
     if(message.operation==='analysisData'&&message.args?.action==='prepare'&&value.handle)
      lastPreparation={id:task.id,handle:value.handle};
     send({protocol:1,id:task.id,ok:true,value},[]);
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
  dispose(){if(disposed)return;disposed=true;++epoch;ingestion?.dispose();active?.controller.abort();dispatch.closePersistence();}
 });
}
