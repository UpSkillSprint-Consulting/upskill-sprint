import {createHash} from 'node:crypto';
import {bearerToken,looksLikeJwt,lookupUser} from './_shared/supabase-access.mjs';
import {validateWorkspaceSnapshot} from '../../pyplot/core/workspace-persistence.mjs';
import {CLOUD_WORKSPACE_BYTES,CLOUD_WORKSPACE_CHUNK_BYTES} from '../../pyplot/core/workspace-cloud-storage.mjs';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const uuid=value=>typeof value==='string'&&UUID.test(value);
const DIGEST=/^[0-9a-f]{64}$/;
const PAGE_PARTS=16;
const QUALIFICATION_PROJECT_REF='xueafdbavcbnkwcfwinp';
const QUALIFICATION_PROJECT_ORIGIN='https://'+QUALIFICATION_PROJECT_REF+'.supabase.co';
const QUALIFICATION_DRAFT_HOST=/^[0-9a-f]{24}--upskillsprint-stagging\.netlify\.app$/;
const STATUS=new Set(['ready','staged','validated','disabled','denied','not-found','conflict','incomplete','invalid','corrupt','limit','validation-required']);
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{
 'Cache-Control':'private, no-store','Vary':'Authorization','X-Content-Type-Options':'nosniff',...headers
}});
const status=value=>json({status:value});

class ProviderRateLimit extends Error{
 constructor(retryAfter){
  super('Cloud workspace provider rate limit reached');
  this.retryAfter=retryAfter;
 }
}

function settings(req){
 const env=name=>globalThis.Netlify?.env.get(name)??process.env[name];
 if(env('PYPLOT_CLOUD_PUBLISH_ENABLED')!=='true')return null;
 const url=new URL(env('SUPABASE_URL'));
 const key=env('SUPABASE_PUBLISHABLE_KEY')||env('SUPABASE_ANON_KEY');
 if(url.protocol!=='https:'||url.pathname!=='/'||url.username||url.password||url.search||url.hash||!key)
  throw Error('Cloud publisher configuration is unavailable');
 const draftKey=env('PYPLOT_DRAFT_SUPABASE_SECRET_KEY');
 if(draftKey){
  const origin=new URL(req.url);
  if(url.origin!==QUALIFICATION_PROJECT_ORIGIN||origin.protocol!=='https:'||origin.port||!QUALIFICATION_DRAFT_HOST.test(origin.hostname)||!/^sb_secret_[A-Za-z0-9_-]+$/.test(draftKey))
   throw Error('Cloud publisher configuration is unavailable');
  return {url:url.origin,key,serviceKey:draftKey,draftSecret:true};
 }
 const serviceKey=env('SUPABASE_SERVICE_ROLE_KEY');
 if(!looksLikeJwt(serviceKey))throw Error('Cloud publisher configuration is unavailable');
 return {url:url.origin,key,serviceKey};
}

async function identifiers(req){
 const reader=req.body?.getReader();
 if(!reader)return null;
 const chunks=[];let length=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.byteLength;
   if(length>512){await reader.cancel();return null;}
   chunks.push(Buffer.from(value));
  }
  const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==2||
     !uuid(value.workspaceId)||!uuid(value.revision))return null;
  return {workspaceId:value.workspaceId,revision:value.revision};
 }catch{return null;}
 finally{reader.releaseLock();}
}

const hash=bytes=>createHash('sha256').update(bytes).digest();
function restoreBytes(parts,offset,bytes){
 const count=Math.min(PAGE_PARTS,Math.ceil(bytes/CLOUD_WORKSPACE_CHUNK_BYTES)-offset);
 if(!Array.isArray(parts)||parts.length!==count)return null;
 const chunks=[];
 for(const [i,part] of parts.entries()){
  const ordinal=offset+i,size=Math.min(CLOUD_WORKSPACE_CHUNK_BYTES,bytes-ordinal*CLOUD_WORKSPACE_CHUNK_BYTES);
  if(part?.part!==ordinal||typeof part.body!=='string'||part.body.length>Math.ceil(size/3)*4+Math.ceil(size/56)+4)return null;
  const encoded=part.body.replace(/\n/g,'');
  const chunk=Buffer.from(encoded,'base64');
  if(chunk.byteLength!==size||chunk.toString('base64')!==encoded)return null;
  chunks.push(chunk);
 }
 return chunks;
}

export function createHandler({getSettings=settings,request=fetch}={}){
 return async req=>{
  if(req.method!=='POST')return json({status:'invalid'},405);
  try{
   const config=getSettings(req);
   if(!config)return status('disabled');
   const token=bearerToken(req);
   if(!looksLikeJwt(token))return json({status:'denied'},401);
   const target=await identifiers(req);
   if(!target)return status('invalid');
   const signal=AbortSignal.any([req.signal,AbortSignal.timeout(80_000)]);
   const fetchPrivate=async (url,init)=>{
    const response=await request(url,{...init,cache:'no-store',redirect:'error',signal});
    if(response.status===429)throw new ProviderRateLimit(response.headers.get('retry-after'));
    return response;
   };
   const user=await lookupUser(token,config,fetchPrivate);
   if(user.state==='unauthorized')return json({status:'denied'},401);
   if(user.state!=='ok'||!uuid(user.user.id))return json({status:'unavailable'},503);

   async function rpc(name,body,credential,key){
    const response=await fetchPrivate(config.url+'/rest/v1/rpc/'+name,{
     method:'POST',headers:{apikey:key,...(credential?{Authorization:'Bearer '+credential}:{}),'Content-Type':'application/json'},
     body:JSON.stringify(body)
    });
    if(response.status===401||response.status===403)return {status:'denied'};
    if(!response.ok)throw Error('Cloud workspace RPC failed');
    const result=await response.json();
    if(!STATUS.has(result?.status))throw Error('Cloud workspace RPC response is invalid');
    return result;
   }
   const owned=(operation,input)=>rpc('pyplot_workspace_cloud',{operation,input},token,config.key);
   const stage=await owned('validate-read',target);
   if(stage.status!=='staged')return json(stage.status==='ready'?stage:{status:stage.status});
   if(!uuid(stage.stageId)||!DIGEST.test(stage.digest)||!Number.isInteger(stage.bytes)||
      stage.bytes<47||stage.bytes>CLOUD_WORKSPACE_BYTES)return status('corrupt');

   const service=(name,input)=>rpc(name,input,config.draftSecret?null:config.serviceKey,config.serviceKey);
   const staged={actor:user.user.id,workspace:target.workspaceId,revision:target.revision,stage:stage.stageId};
   async function reconcile(failure){
    const existing=await owned('describe',target);
    return existing.status==='ready'?json(existing):status(failure);
   }
   const chunks=[];let chain=Buffer.alloc(32);
   for(let offset=0;offset<Math.ceil(stage.bytes/CLOUD_WORKSPACE_CHUNK_BYTES);offset+=PAGE_PARTS){
    const page=await service('pyplot_workspace_cloud_stage',{...staged,part_offset:offset});
    if(page.status==='not-found')return await reconcile(page.status);
    if(page.status!=='staged')return status(page.status);
    const batch=restoreBytes(page.parts,offset,stage.bytes);
    if(!batch)return await reconcile('incomplete');
    for(const part of batch)chain=hash(Buffer.concat([chain,hash(part)]));
    chunks.push(...batch);
   }
   if(chain.toString('hex')!==stage.digest)return status('corrupt');
   const archive=new Blob(chunks);
   chunks.length=0;
   try{await validateWorkspaceSnapshot(archive,{signal,requiredMode:'complete'});}
   catch{if(signal.aborted)return json({status:'unavailable'},503);return status('corrupt');}

   const current=await lookupUser(token,config,fetchPrivate);
   if(current.state==='unavailable')return json({status:'unavailable'},503);
   if(current.state!=='ok'||current.user.id!==user.user.id)return json({status:'denied'},401);
   const certified=await service('pyplot_workspace_cloud_attest',{...staged,digest:stage.digest});
   if(certified.status==='conflict')return await reconcile(certified.status);
   if(certified.status!=='validated')return status(certified.status);
   const committed=await owned('commit',target);
   return json(committed.status==='ready'?committed:{status:committed.status});
  }catch(cause){
   if(cause instanceof ProviderRateLimit)
    return json({status:'unavailable'},429,cause.retryAfter?{'Retry-After':cause.retryAfter}:{});
   return json({status:'unavailable'},503);
  }
 };
}

export default createHandler();
