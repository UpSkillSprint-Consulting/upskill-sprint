import {DataError} from './data-error.mjs';

export function registerWorkspaceSample(api,signal){
 const registrationKey='explorer_sample_'+crypto.randomUUID().replace(/-/g,'');
 return api.register({name:'Sample process measurements',source:{kind:'sample'},columns:[
  {name:'Shift',type:'text'},{name:'Diameter (mm)',type:'number'},{name:'Passed',type:'boolean'}
 ],rows:[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]},{registrationKey,signal});
}

// Coordinate the existing single-flight binding across adjacent workspace views.
// Every queued request still traverses binding.request and its role preflight.
export function createWorkspaceNavigation(request){
 let tail=Promise.resolve(),generation=0;
 return {
  request(operation,args,options){
   const ticket=generation;
   const pending=tail.then(async()=>{
    if(ticket!==generation||options?.signal?.aborted)throw new DataError('ABORTED','The workspace view changed');
    const result=await request(operation,args,options);
    if(ticket!==generation)throw new DataError('ABORTED','The workspace view changed');
    return result;
   });
   tail=pending.catch(()=>{});
   return pending;
  },
  invalidate(){
   generation++;
   return tail;
  }
 };
}
