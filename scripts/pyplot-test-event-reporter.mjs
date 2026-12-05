// Preserve terminal outcomes, skip/todo markers and nested error causes.
function errorRecord(e,depth=0){
 if(!e||depth>=8)return undefined;
 return {failureType:e.failureType,name:e.name,code:e.code,message:e.message,stack:e.stack,cause:errorRecord(e.cause,depth+1)};
}
export default async function* report(source){
 for await(const event of source){
  if(!['test:fail','test:pass','test:summary'].includes(event.type))continue;
  const d=event.data;
  yield JSON.stringify({type:event.type,data:{name:d.name,file:d.file,nesting:d.nesting,skip:d.skip,todo:d.todo,details:{skip:d.details?.skip,todo:d.details?.todo,error:errorRecord(d.details?.error)},counts:d.counts,success:d.success}})+'\n';
 }
}
