import {createWorkerService,handleMessage} from './worker-service.mjs';
// Only newly allocated projection buffers are transferred, never registry storage.
export function attachWorker({listen,send}){
 const dispatch=createWorkerService();
 listen(message=>{
  const reply=handleMessage(dispatch,message);
  const transfer=reply.ok&&message.operation==='projectNumeric'
   ?[reply.value.sourceIndices.buffer,...reply.value.columns.map(c=>c.values.buffer)]:[];
  send(reply,transfer);
 });
}
