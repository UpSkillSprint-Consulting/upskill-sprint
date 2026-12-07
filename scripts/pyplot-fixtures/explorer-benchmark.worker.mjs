// Qualification fixture only. Seed valid values inside the worker so the
// measured query path does not include construction or cloning of test rows.
import {attachWorker} from '../../pyplot/core/worker-entry.mjs';

const shapes=[[10000,4],[50000,8],[100000,12],[500000,10],[2500,2000]];
attachWorker({
 listen:handle=>self.addEventListener('message',({data})=>{
  if(data.operation!=='seed'){handle(data);return;}
  const shape=shapes[data.args?.shape];
  if(!shape){self.postMessage({protocol:1,id:data.id,ok:false,error:{code:'INVALID_SHAPE'}});return;}
  const [height,width]=shape;
  const rows=Array.from({length:height},(_,i)=>Array.from({length:width},(_,j)=>j===0?height-i:i+j));
  const columns=Array.from({length:width},(_,i)=>({name:'Measurement '+(i+1),type:'number'}));
  handle({...data,operation:'register',cancellable:false,args:{input:{name:'Explorer benchmark',source:{kind:'sample'},rows,columns}}});
 }),
 send:(message,transfer)=>self.postMessage(message,transfer)
});
