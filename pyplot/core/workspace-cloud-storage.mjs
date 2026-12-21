import {DataError} from './data-error.mjs';
import {CLOUD_WORKSPACE_BYTES,CLOUD_WORKSPACE_MIN_BYTES} from './workspace-cloud-limits.mjs';

export const CLOUD_WORKSPACE_CHUNK_BYTES=256*1024;
export {CLOUD_WORKSPACE_BYTES};
const RPC='pyplot_workspace_cloud',HISTORY_RPC='pyplot_workspace_cloud_history';
const FORMAT=1,REQUEST_TIMEOUT=15000,PUBLISH_TIMEOUT=85_000,DEFAULT_RATE_DELAY=1000;
const MAGIC='5059504c4f545753310a';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH=/^[0-9a-f]{64}$/;
const byteHex=Array.from({length:256},(_,index)=>index.toString(16).padStart(2,'0'));
const error=(code,message)=>new DataError(code,message);
const fail=(code,message)=>{throw error(code,message);};
const hex=bytes=>Array.from(bytes,value=>byteHex[value]).join('');
const fromHex=text=>{
 const output=new Uint8Array(text.length/2);
 for(let i=0;i<output.length;i++)output[i]=Number.parseInt(text.slice(i*2,i*2+2),16);
 return output;
};
const sha=async bytes=>new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
async function chain(previous,digest){
 const pair=new Uint8Array(64);pair.set(previous);pair.set(digest,32);
 return sha(pair);
}
const goodId=value=>typeof value==='string'&&UUID.test(value);
const validHash=value=>typeof value==='string'&&HASH.test(value);
const boundedName=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=120&&!/[\u0000-\u001f\u007f-\u009f]/.test(value);
const goodSize=value=>Number.isInteger(value)&&value>=CLOUD_WORKSPACE_MIN_BYTES&&value<=CLOUD_WORKSPACE_BYTES;
const statuses={
 disabled:['CLOUD_PERSISTENCE_DISABLED','Cloud workspaces are disabled'],
 denied:['ACCESS_DENIED','Cloud workspace access is unavailable'],
 'consent-required':['CLOUD_CONSENT_REQUIRED','Explicit cloud consent is required'],
 conflict:['WORKSPACE_CONFLICT','The cloud workspace changed. Reopen the latest revision or save a copy'],
 'not-found':['WORKSPACE_NOT_FOUND','The requested cloud workspace revision is unavailable'],
 invalid:['INVALID_WORKSPACE_REQUEST','The cloud workspace request was rejected'],
 corrupt:['WORKSPACE_CORRUPT','Cloud workspace integrity verification failed'],
 incomplete:['WORKSPACE_SAVE_INCOMPLETE','The cloud workspace upload is incomplete'],
 'validation-required':['CLOUD_VALIDATOR_UNAVAILABLE','Cloud workspace restore validation has not completed'],
 limit:['WORKSPACE_STORAGE_LIMIT','Cloud workspace storage limit reached']
};
function expect(result,accepted){
 if(!accepted.includes(result?.status)){
  const [code,message]=Object.hasOwn(statuses,result?.status)?statuses[result.status]:
   ['CLOUD_RESPONSE_INVALID','The cloud service returned an invalid response'];
  fail(code,message);
 }
 return result;
}
function workspaceMetadata(record){
 if(!goodId(record?.workspaceId)||!goodId(record.revision)||
   (record.parentRevision!==null&&!goodId(record.parentRevision))||!boundedName(record.name)||
   record.formatVersion!==FORMAT||!goodSize(record.bytes)||!validHash(record.digest)||
   typeof record.updatedAt!=='string'||!Number.isFinite(Date.parse(record.updatedAt)))
  fail('CLOUD_RESPONSE_INVALID','Cloud workspace metadata did not validate');
 const {workspaceId,revision,parentRevision,name,formatVersion,bytes,digest,updatedAt}=record;
 return {workspaceId,revision,parentRevision,name,formatVersion,bytes,digest,updatedAt};
}
function target(workspaceId,revision){
 if(!goodId(workspaceId)||(revision!==undefined&&!goodId(revision)))
  fail('INVALID_WORKSPACE_REQUEST','Choose a valid cloud workspace or revision');
 return {workspaceId,...(revision!==undefined?{revision}:{})};
}
function verifyTarget(info,requested){
 if(info.workspaceId!==requested.workspaceId||(requested.revision&&info.revision!==requested.revision))
  fail('CLOUD_RESPONSE_INVALID','The cloud service supplied a different workspace revision');
 return info;
}

function retryDeadline(value,now){
 if(typeof value==='string'&&value.trim()){
  const milliseconds=/^\d+$/.test(value.trim())?Number(value)*1000:Date.parse(value)-now;
  if(Number.isSafeInteger(milliseconds)&&Number.isSafeInteger(now+milliseconds))return now+Math.max(0,milliseconds);
 }
 return now+DEFAULT_RATE_DELAY;
}

function rateLimited(deadline,now){
 const cause=error('CLOUD_RATE_LIMITED','Cloud workspace service rate limit reached. Wait before retrying.');
 cause.retryAfterMs=Math.max(0,deadline-now);
 throw cause;
}

export function createWorkspaceCloudPublisher({getAccessToken,request=fetch}={}){
 return async (input,{signal}={})=>{
  const token=await getAccessToken?.();
  if(typeof token!=='string'||!token)return {status:401,error:{code:'42501'}};
  const response=await request('/.netlify/functions/pyplot-workspace-publish',{
   method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(input),signal,cache:'no-store',redirect:'error'
  });
  return response.ok?{data:await response.json()}:{status:response.status,error:{},retryAfter:response.headers.get('retry-after')};
 };
}

/**
 * Provider-independent adapter for the caller's verified Supabase client.
 * Opt-in applies to each upload. Production uses the default disabled path.
 * isCurrent must only return true for the active verified account generation.
 */
export function createWorkspaceCloudStorage({
 client,publish,objectParts=false,enabled=false,isCurrent=()=>false,hasCloudConsent=()=>false,rateLimits=new Map()
}={}){
 function check(signal,upload=false){
  if(enabled!==true)fail('CLOUD_PERSISTENCE_DISABLED','Cloud workspaces are disabled');
  if(signal?.aborted)fail('ABORTED','The cloud workspace operation was cancelled');
  if(isCurrent()!==true)fail('ACCESS_DENIED','Cloud workspace access is unavailable');
  if(upload&&hasCloudConsent()!==true)fail('CLOUD_CONSENT_REQUIRED','Explicit cloud consent is required');
 }
 async function readUploadChunk(blob,start,signal){
  check(signal,true);
  let bytes;
  try{
   bytes=await blob.slice(start,start+CLOUD_WORKSPACE_CHUNK_BYTES).arrayBuffer();
  }catch(cause){
   check(signal,true);
   if(cause?.name!=='NotReadableError')throw cause;
   fail('CLOUD_TRANSPORT_UNAVAILABLE','The browser could not read a workspace part. Retry the save.');
  }
  check(signal,true);
  return new Uint8Array(bytes);
 }
 async function request(operation,input,signal,upload=false){
  check(signal,upload);
  const publishing=operation==='commit'||(objectParts&&operation==='delete');
  const transport=publishing?'publisher':'gateway';
  const now=Date.now(),hold=rateLimits.get(transport)??0;
  if(hold>now)rateLimited(hold,now);
  const controller=new AbortController(),cancel=()=>controller.abort();
  const timeout=setTimeout(cancel,publishing?PUBLISH_TIMEOUT:REQUEST_TIMEOUT);
  signal?.addEventListener('abort',cancel,{once:true});
  let response,interrupt;
  try{
   response=await new Promise((resolve,reject)=>{
    interrupt=()=>reject(controller.signal.reason);
    controller.signal.addEventListener('abort',interrupt,{once:true});
    const pending=objectParts&&operation==='delete'?publish({operation,workspaceId:input.workspaceId,revision:input.expectedRevision},{signal:controller.signal}):
     objectParts&&['append','read'].includes(operation)?publish({operation,...input},{signal:controller.signal}):
     publishing?publish(input,{signal:controller.signal}):operation==='history'?
     client.rpc(HISTORY_RPC,{workspace:input.workspaceId}):client.rpc(RPC,{operation,input});
    Promise.resolve(typeof pending?.abortSignal==='function'?pending.abortSignal(controller.signal):pending).then(resolve,reject);
   });
  }catch{
   check(signal,upload);
   fail('CLOUD_TRANSPORT_UNAVAILABLE','Cloud workspace request did not finish. Refresh to check the result or retry.');
  }finally{
   clearTimeout(timeout);
   signal?.removeEventListener('abort',cancel);
   controller.signal.removeEventListener('abort',interrupt);
  }
  check(signal,upload);
  if(response?.error){
   const {code}=response.error;
   if(['42501','PGRST301','PGRST302','PGRST303'].includes(code)||[401,403].includes(response.status))
    fail('ACCESS_DENIED','Cloud workspace access is unavailable');
   if(response.status===429){
    const received=Date.now(),deadline=retryDeadline(response.retryAfter,received);
    rateLimits.set(transport,deadline);
    rateLimited(deadline,received);
   }
   fail('CLOUD_TRANSPORT_UNAVAILABLE','Cloud workspace request did not finish. Refresh to check the result or retry.');
  }
  if(!response?.data||typeof response.data!=='object'||Array.isArray(response.data))
   fail('CLOUD_RESPONSE_INVALID','The cloud service returned an invalid response');
  return response.data;
 }
 async function describe(workspaceId,{revision,signal}={}){
  const where=target(workspaceId,revision);
  return verifyTarget(workspaceMetadata(expect(await request('describe',where,signal),['ready'])),where);
 }
 async function read(workspaceId,{revision,signal,onProgress}={}){
  const info=await describe(workspaceId,{revision,signal}),where=target(workspaceId,info.revision);
  const chunks=[];let digest=new Uint8Array(32);
  for(let start=0,part=0;start<info.bytes;start+=CLOUD_WORKSPACE_CHUNK_BYTES,part++){
   const answer=expect(await request('read',{...where,part},signal),['ready']);
   const bytes=Math.min(CLOUD_WORKSPACE_CHUNK_BYTES,info.bytes-start);
   if(answer.part!==part||typeof answer.body!=='string'||answer.body.length!==bytes*2||!/^[0-9a-f]+$/.test(answer.body)||!validHash(answer.digest))
    fail('WORKSPACE_CORRUPT','A cloud workspace part did not validate');
   const chunk=fromHex(answer.body),leaf=await sha(chunk);
   if(hex(leaf)!==answer.digest||(part===0&&!answer.body.startsWith(MAGIC)))
    fail('WORKSPACE_CORRUPT','A cloud workspace part did not pass integrity verification');
   digest=await chain(digest,leaf);
   check(signal);
   chunks.push(chunk);
   onProgress?.(start+bytes,info.bytes);
  }
  if(hex(digest)!==info.digest)fail('WORKSPACE_CORRUPT','Cloud workspace integrity verification failed');
  check(signal);
  return {...info,blob:new Blob(chunks,{type:'application/octet-stream'})};
 }
 async function save({workspaceId,name,blob,expectedRevision,transactionId=crypto.randomUUID()}={},{signal,onProgress}={}){
  check(signal,true);
  if(typeof publish!=='function')fail('CLOUD_VALIDATOR_UNAVAILABLE','Cloud workspace restore validation is unavailable');
  const where=target(workspaceId,transactionId);
  if(!(blob instanceof Blob)||!goodSize(blob.size)||!boundedName(name)||
    (expectedRevision!==null&&!goodId(expectedRevision)))
   fail('INVALID_WORKSPACE_REQUEST','Supply a bounded workspace, name and expected revision');
  let beginAttempted=false;
  try{
   let digest=new Uint8Array(32);
   const leaves=[];
   for(let start=0;start<blob.size;start+=CLOUD_WORKSPACE_CHUNK_BYTES){
    const chunk=await readUploadChunk(blob,start,signal);
    if(!start&&hex(chunk.subarray(0,10))!==MAGIC)fail('INVALID_WORKSPACE_REQUEST','Workspace signature is unsupported');
    const leaf=await sha(chunk);
    leaves.push(hex(leaf));digest=await chain(digest,leaf);
   }
   check(signal,true);
   beginAttempted=true;
   const started=expect(await request('begin',{...where,name:name.trim(),bytes:blob.size,formatVersion:FORMAT,
    expectedRevision,digest:hex(digest),consent:true},signal,true),['staged','ready']);
   if(started.status==='ready')return verifyTarget(workspaceMetadata(started),where);
   if(started.revision!==transactionId)fail('CLOUD_RESPONSE_INVALID','The staged cloud revision does not match');
   for(let start=0,part=0;start<blob.size;start+=CLOUD_WORKSPACE_CHUNK_BYTES,part++){
    const chunk=await readUploadChunk(blob,start,signal);
    expect(await request('append',{...where,part,body:hex(chunk),digest:leaves[part]},signal,true),['staged']);
    onProgress?.(start+chunk.length,blob.size);
   }
   const committed=expect(await request('commit',where,signal,true),['ready']);
   return verifyTarget(workspaceMetadata(committed),where);
  }catch(cause){
   // Cancel or withdraw consent without making a second request with the
   // aborted signal. SQL aborts only unpublished stages. Network failures keep
   // an unpublished stage available for an explicit retry of the same ID.
   if(cause instanceof DataError){
    if(beginAttempted&&['ABORTED','CLOUD_CONSENT_REQUIRED'].includes(cause.code))
     try{await request('abort',where);}catch{}
    if(!Object.hasOwn(cause,'transactionId')&&Object.isExtensible(cause))
     Object.defineProperty(cause,'transactionId',{value:transactionId,enumerable:true,writable:true,configurable:true});
   }
   throw cause;
  }
 }
 return Object.freeze({
  async list({signal}={}){
   const data=expect(await request('list',{},signal),['ready']);
   if(!Array.isArray(data.workspaces)||data.workspaces.length>32)fail('CLOUD_RESPONSE_INVALID','Invalid cloud workspace list');
   return data.workspaces.map(workspaceMetadata);
  },
  async history(workspaceId,{signal}={}){
   const where=target(workspaceId);
   const data=expect(await request('history',where,signal),['ready']);
   if(!Array.isArray(data.revisions)||data.revisions.length<1||data.revisions.length>3)
    fail('CLOUD_RESPONSE_INVALID','Invalid cloud workspace revision history');
   const revisions=data.revisions.map(record=>verifyTarget(workspaceMetadata(record),where));
   if(new Set(revisions.map(record=>record.revision)).size!==revisions.length)
    fail('CLOUD_RESPONSE_INVALID','Cloud workspace revision history contains duplicates');
   return revisions;
  },
  describe,read,save,
  async delete(workspaceId,expectedRevision,{signal}={}){
   if(!goodId(expectedRevision))fail('INVALID_WORKSPACE_REQUEST','Choose a specific expected revision to delete');
   const result=expect(await request('delete',{...target(workspaceId),expectedRevision},signal),['deleted','not-found']);
   return result.cleanupPending?'cleanup-pending':result.status;
  },
  async discardStage(workspaceId,transactionId,{signal}={}){
   return expect(await request('abort',target(workspaceId,transactionId),signal),['aborted']).status;
  },
  async cleanup({signal}={}){
   return expect(await request('cleanup',{},signal),['cleaned']).status;
  }
 });
}
