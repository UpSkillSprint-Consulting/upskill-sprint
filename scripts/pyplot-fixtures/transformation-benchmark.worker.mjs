import {attachWorker} from '../../pyplot/core/worker-entry.mjs';

const shapes=[[10000,10],[50000,20],[100000,20],[500000,10],[2500,2000]];
const label=(row,column)=>column===1?'Region '+row%5:column===2?row%11:column===0&&row%13===0?null:row+column/4;
attachWorker({
 listen:handle=>self.addEventListener('message',({data})=>{
  if(data.operation!=='seed'){handle(data);return;}
  const pair=shapes[data.args?.shape];
  if(!pair){self.postMessage({protocol:1,id:data.id,ok:false,error:{code:'INVALID_SHAPE'}});return;}
  const [height,width]=pair;
  const columns=Array.from({length:width},(_,index)=>({name:'Column '+(index+1),type:index===1?'text':'number'}));
  const rows=Array.from({length:height},(_,row)=>Array.from({length:width},(_,column)=>label(row,column)));
  handle({...data,operation:'register',cancellable:false,args:{input:{name:'Transformation benchmark',source:{kind:'sample'},columns,rows}}});
 }),
 send:(message,transfer)=>self.postMessage(message,transfer)
});
