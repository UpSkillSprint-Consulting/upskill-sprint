import {createWorkerService,handleMessage} from './worker-service.mjs';
import {DataError} from './dataset.mjs';
import {isWorkspaceOperation} from './workspace-operations.mjs';
// Cancel is a control message for the current request, not a registry command.
// Registration commits synchronously; cancellation after commit cannot undo it.
export function attachWorker({listen,send}){
 const dispatch=createWorkerService();
 let active=null;
 const error=(id,code,message)=>({protocol:1,id,ok:false,error:{code,message}});
 listen(message=>{
  if(message?.protocol===1&&message.kind==='cancel'){
   if(active?.id===message.id)active.controller?.abort();
   return;
  }
  if(message?.protocol===1&&Number.isSafeInteger(message.id)&&message.id>0&&!isWorkspaceOperation(message.operation)){send(error(message.id,'UNKNOWN_OPERATION','Unsupported workspace operation'),[]);return;}
  if(active){send(error(message?.id,'WORKER_BUSY','Wait for the current operation'),[]);return;}
  if(message?.protocol===1&&Number.isSafeInteger(message.id)&&message.id>0&&message.cancellable===true&&message.operation==='register'){
   const controller=new AbortController();
   const task={id:message.id,controller};active=task;
   Promise.resolve().then(()=>dispatch('register',message.args,controller.signal,(completed,total)=>send({protocol:1,id:task.id,kind:'progress',completed,total},[]))).then(
    value=>send({protocol:1,id:task.id,ok:true,value},[]),
    e=>send(error(task.id,e instanceof DataError?e.code:'WORKER_FAILURE',e instanceof DataError?e.message:'Worker operation failed'),[])
   ).finally(()=>{if(active===task)active=null;});
   return;
  }
  const reply=handleMessage(dispatch,message);
  const transfer=reply.ok&&message.operation==='projectNumeric'
   ?[reply.value.sourceIndices.buffer,...reply.value.columns.map(c=>c.values.buffer)]:[];
  send(reply,transfer);
 });
}
