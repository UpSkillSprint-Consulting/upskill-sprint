// Node test runner reporter. Preserve complete test failure events and summaries
// as NDJSON. Full error stacks remain in CI artifacts for diagnosis.
export default async function* report(source){
 for await(const event of source){
  if(!['test:fail','test:pass','test:summary'].includes(event.type))continue;
  const d=event.data;
  yield JSON.stringify({type:event.type,data:{name:d.name,file:d.file,details:{error:d.details?.error?{failureType:d.details.error.failureType,message:d.details.error.message,stack:d.details.error.stack}:undefined},},counts:d.counts,success:d.success}})+'\n';
 }
}
