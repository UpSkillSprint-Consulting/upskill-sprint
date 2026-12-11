import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {CLOUD_WORKSPACE_BYTES,CLOUD_WORKSPACE_MIN_BYTES} from './workspace-cloud-limits.mjs';

export const LOCAL_WORKSPACE_LIMITS=Object.freeze({
 chunkBytes:1024*1024,revisionBytes:192*1024*1024,accountBytes:512*1024*1024,
 workspaceCount:20,revisionCount:5,retryCount:256,retryMs:24*60*60*1000
});
const DB_NAME='upskillsprint-pyplot-workspaces',DB_VERSION=2;
const PENDING='pendingCloudUpload',PENDING_CHUNKS='@pending-cloud-upload';
const TABLES=['workspaces','revisions','chunks','receipts'];
const MAX_CHUNKS=Math.ceil(LOCAL_WORKSPACE_LIMITS.revisionBytes/LOCAL_WORKSPACE_LIMITS.chunkBytes);
const fail=(code,message)=>{throw new DataError(code,message);};
const checkAbort=signal=>{if(signal?.aborted)fail('ABORTED','Local workspace operation cancelled');};
const codePattern=/^[A-Za-z0-9_-]{16,128}$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function token(value){
 if(typeof value!=='string'||!codePattern.test(value))fail('INVALID_WORKSPACE_REQUEST','Choose a valid workspace or revision identifier');
 return value;
}
function cloudId(value){
 if(typeof value!=='string'||!uuidPattern.test(value))fail('INVALID_WORKSPACE_REQUEST','Choose a valid cloud workspace or revision identifier');
 return value;
}
function title(value){
 if(typeof value!=='string'||!value.trim()||value.length>120||/[\p{Cc}\p{Cf}]/u.test(value))
  fail('INVALID_WORKSPACE_NAME','Enter a workspace name of at most 120 visible characters');
 return value.trim();
}
function slots(database){
 const workspaces=database.createObjectStore('workspaces',{keyPath:['owner','id']});
 const revisions=database.createObjectStore('revisions',{keyPath:['owner','workspaceId','id']});
 const chunks=database.createObjectStore('chunks',{keyPath:['owner','workspaceId','revisionId','index']});
 const receipts=database.createObjectStore('receipts',{keyPath:['owner','requestId']});
 workspaces.createIndex('owner','owner');
 revisions.createIndex('workspace',['owner','workspaceId']);
 chunks.createIndex('revision',['owner','workspaceId','revisionId']);
 receipts.createIndex('owner','owner');
 receipts.createIndex('workspace',['owner','workspaceId']);
}
function request(value){
 return new Promise((resolve,reject)=>{
  value.onsuccess=()=>resolve(value.result);
  value.onerror=()=>reject(value.error);
 });
}
function storageFailure(error,{opening=false}={}){
 if(error instanceof DataError)return error;
 const name=error?.name;
 if(name==='QuotaExceededError')return new DataError('WORKSPACE_STORAGE_QUOTA','Browser storage is full. Export a copy or delete workspace revisions before saving.');
 if(name==='VersionError')return new DataError('WORKSPACE_STORAGE_VERSION','Close other PyPlot tabs or open the current PyPlot version before using local storage.');
 if(name==='AbortError'&&!opening)return new DataError('WORKSPACE_STORAGE_INTERRUPTED','The browser interrupted the transaction. The previous revision remains available.');
 return new DataError('WORKSPACE_STORAGE_UNAVAILABLE','Local browser storage is unavailable. Continue with a session workspace or export a copy.');
}
const digest=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),
 value=>value.toString(16).padStart(2,'0')).join('');
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,index)=>value===b[index]);
const date=time=>new Date(time).toISOString();
const publicWorkspace=({id,name,createdAt,updatedAt,revision,datasetCount,byteLength,revisionCount,retainedBytes})=>({
 id,name,createdAt,updatedAt,revision,datasetCount,byteLength,revisionCount,retainedBytes,storageMode:'local'
});
const publicRevision=({id,parentRevision,createdAt,datasetCount,byteLength})=>({id,parentRevision,createdAt,datasetCount,byteLength});
const progress=(callback,phase,completed,total)=>{
 try{callback?.({phase,completed,total});}catch{/* Progress observers do not control storage. */}
};
function bytes(value){
 if(value instanceof Blob)return value;
 if(value instanceof ArrayBuffer||value instanceof Uint8Array||typeof value==='string')return new Blob([value]);
 fail('INVALID_WORKSPACE_REQUEST','Supply a supported workspace payload');
}

export function createWorkspaceLocalStorage({ownerId,isAuthorized,indexedDB=globalThis.indexedDB,
 storage=globalThis.navigator?.storage,databaseName=DB_NAME,clock=Date.now,limits={}}={}){
 const cap={...LOCAL_WORKSPACE_LIMITS,...limits};
 for(const key of Object.keys(cap))if(!Object.hasOwn(LOCAL_WORKSPACE_LIMITS,key)||!Number.isSafeInteger(cap[key])||
  cap[key]<1||cap[key]>LOCAL_WORKSPACE_LIMITS[key])fail('INVALID_WORKSPACE_REQUEST','Invalid local workspace storage budget');
 if(typeof ownerId!=='string'||!ownerId.trim()||ownerId.length>128||typeof isAuthorized!=='function')
  fail('ACCESS_DENIED','Local workspace storage requires the verified administrator account');
 let db=null,opening=null,closed=false,enabled=false;
 const active=new Map();
 function authorize(write=false){
  let verified=false;
  try{verified=!closed&&isAuthorized()===true;}catch{/* Authorization failures are denied. */}
  if(!verified)fail('ACCESS_DENIED','The authorized workspace account is no longer available');
  if(write&&!enabled)fail('LOCAL_WORKSPACE_CONSENT_REQUIRED','Enable local workspace storage before saving');
 }
 function open(){
  authorize();
  if(db)return Promise.resolve(db);
  if(opening)return opening;
  if(!indexedDB?.open)throw storageFailure();
  opening=new Promise((resolve,reject)=>{
   let operation,settled=false;
   const rejected=error=>{
    if(settled)return;
    settled=true;
    reject(storageFailure(error,{opening:true}));
   };
   try{operation=indexedDB.open(databaseName,DB_VERSION);}catch(error){rejected(error);return;}
   operation.onblocked=()=>rejected(new DataError('WORKSPACE_STORAGE_BLOCKED','Close other PyPlot tabs and retry local storage'));
   operation.onupgradeneeded=event=>{
    if(settled||closed){
     operation.transaction.abort();
     return;
    }
    if(event.oldVersion===0)slots(operation.result);
    if(event.oldVersion<2)operation.result.createObjectStore(PENDING,{keyPath:'owner'});
   };
   operation.onerror=()=>rejected(operation.error);
   operation.onsuccess=()=>{
    const opened=operation.result;
    if(settled){opened.close();return;}
    try{authorize();}catch(error){opened.close();rejected(error);return;}
    settled=true;
    db=opened;
    opened.onversionchange=()=>{
     opened.close();
     if(db===opened){db=null;enabled=false;}
    };
    opened.onclose=()=>{if(db===opened){db=null;enabled=false;}};
    resolve(opened);
   };
  }).finally(()=>{opening=null;});
  return opening;
 }
 function abortTransaction(transaction){
  try{transaction.abort();}catch{/* A committed or completed transaction cannot be rolled back. */}
 }
 async function transaction(mode,stores,work,{signal,consent=false}={}){
  checkAbort(signal);authorize(consent);
  const database=await open();
  checkAbort(signal);authorize(consent);
  let tx;
  try{
   if(mode==='readwrite'){
    try{tx=database.transaction(stores,mode,{durability:'strict'});}
    catch(error){if(!(error instanceof TypeError))throw error;tx=database.transaction(stores,mode);}
   }else tx=database.transaction(stores,mode);
  }catch(error){throw storageFailure(error);}
  active.set(tx,consent);
  let result,failure;
  const abort=()=>abortTransaction(tx);
  const check=()=>{checkAbort(signal);authorize(consent);};
  signal?.addEventListener('abort',abort,{once:true});
  try{
   return await new Promise((resolve,reject)=>{
    tx.oncomplete=()=>{
     try{authorize();if(failure)throw failure;resolve(result);}
     catch(error){reject(storageFailure(error));}
    };
    tx.onabort=()=>{
     if(signal?.aborted)reject(new DataError('ABORTED','Local workspace operation cancelled'));
     else{
      try{
       authorize(consent);
       const error=failure?.name==='TransactionInactiveError'||failure?.name==='InvalidStateError'?tx.error:failure??tx.error;
       reject(storageFailure(error??new DOMException('IndexedDB transaction aborted','AbortError')));
      }
      catch(error){reject(storageFailure(error));}
     }
    };
    const store=name=>tx.objectStore(name);
    work(store,check).then(value=>{result=value;},error=>{failure=error;abort();});
   });
  }finally{active.delete(tx);signal?.removeEventListener('abort',abort);}
 }
 async function collect(payload,signal,onProgress){
  authorize(true);checkAbort(signal);
  const blob=bytes(payload);
  if(blob.size<1||blob.size>cap.revisionBytes||Math.ceil(blob.size/cap.chunkBytes)>MAX_CHUNKS)
   fail('WORKSPACE_STORAGE_LIMIT','Workspace payload exceeds the local revision budget');
  const parts=[],hashes=[];
  for(let offset=0;offset<blob.size;offset+=cap.chunkBytes){
   checkAbort(signal);authorize(true);
   const part=await blob.slice(offset,offset+cap.chunkBytes).arrayBuffer();
   hashes.push(await digest(part));
   parts.push(part);
   progress(onProgress,'validating',Math.min(offset+part.byteLength,blob.size),blob.size);
  }
  checkAbort(signal);authorize(true);
  return {parts,hashes,byteLength:blob.size,payloadType:blob.type};
 }
 async function eraseChunks(store,workspaceId,revision){
  const owner=ownerId;
  const keys=await request(store('chunks').index('revision').getAllKeys([owner,workspaceId,revision]));
  await Promise.all(keys.map(key=>request(store('chunks').delete(key))));
 }
 async function eraseRevision(store,workspaceId,revision){
  await eraseChunks(store,workspaceId,revision);
  const owner=ownerId;
  await request(store('revisions').delete([owner,workspaceId,revision]));
 }
 async function save({id,name,expectedRevision=null,requestId,payload,datasetCount=0,signal,onProgress}={}){
  authorize(true);checkAbort(signal);
  const workspaceId=id===undefined?null:token(id),revision=expectedRevision===null?null:token(expectedRevision);
  token(requestId);name=title(name);
  if(!Number.isSafeInteger(datasetCount)||datasetCount<0||datasetCount>32)
   fail('INVALID_WORKSPACE_REQUEST','Choose a valid dataset count');
  const data=await collect(payload,signal,onProgress);
  return transaction('readwrite',[...TABLES,PENDING],async(store,check)=>{
   const account=store('workspaces'),requests=store('receipts'),owner=ownerId,time=clock(),stamp=date(time);
   const before=await request(requests.get([owner,requestId]));
   if(before&&before.expires>time){
    if(before.deleted)fail('STALE_WORKSPACE_REVISION','This workspace was deleted after the original save');
    if(before.requestedWorkspace!==workspaceId||before.expectedRevision!==revision||before.workspace.name!==name||
       before.revision.datasetCount!==datasetCount||before.revision.byteLength!==data.byteLength||
       before.payloadType!==data.payloadType||!same(before.hashes,data.hashes))
     fail('WORKSPACE_REQUEST_CONFLICT','This save identifier was already used for different workspace content');
    return {workspace:before.workspace,revision:before.revision,replayed:true};
   }
   const all=await request(account.index('owner').getAll(owner,LOCAL_WORKSPACE_LIMITS.workspaceCount+1));
   if(all.length>LOCAL_WORKSPACE_LIMITS.workspaceCount)
    fail('CORRUPT_WORKSPACE','The local workspace index exceeds its supported size');
   const current=workspaceId===null?undefined:all.find(workspace=>workspace.id===workspaceId);
   if((workspaceId!==null||revision!==null)&&!current)fail('UNKNOWN_WORKSPACE','This saved workspace is no longer available');
   if((current?.revision??null)!==revision)fail('WORKSPACE_REVISION_CONFLICT','A different revision is saved. Open that revision or save a separate copy.');
   if(!current&&all.length>=cap.workspaceCount)fail('WORKSPACE_STORAGE_LIMIT','The local workspace count is full');
   const target=workspaceId??crypto.randomUUID(),id=crypto.randomUUID(),history=store('revisions');
   const previous=(await request(history.index('workspace').getAll([owner,target],LOCAL_WORKSPACE_LIMITS.revisionCount+1))).sort((a,b)=>b.ordinal-a.ordinal);
   if(previous.length>LOCAL_WORKSPACE_LIMITS.revisionCount)
    fail('CORRUPT_WORKSPACE','The local revision history exceeds its supported size');
   const retained=previous.slice(0,cap.revisionCount-1),expired=previous.slice(cap.revisionCount-1);
   const retainedBytes=retained.reduce((sum,entry)=>sum+entry.byteLength,0)+data.byteLength;
   const pending=await request(store(PENDING).get(owner));
   const total=all.reduce((sum,entry)=>sum+(entry.id===target?0:entry.retainedBytes),0)+retainedBytes+(pending?.byteLength??0);
   if(total>cap.accountBytes)fail('WORKSPACE_STORAGE_QUOTA','The account local storage budget is full. Export or delete an existing workspace.');
   check();
   const item={owner,workspaceId:target,id,parentRevision:current?.revision??null,createdAt:stamp,
    ordinal:(previous[0]?.ordinal??0)+1,datasetCount,byteLength:data.byteLength,payloadType:data.payloadType,
    chunkBytes:cap.chunkBytes,hashes:data.hashes};
   const entry={owner,id:target,name,createdAt:current?.createdAt??stamp,updatedAt:stamp,revision:id,
    datasetCount,byteLength:data.byteLength,revisionCount:retained.length+1,retainedBytes};
   for(const old of expired)await eraseRevision(store,target,old.id);
   const chunks=store('chunks');
   for(let index=0;index<data.parts.length;index++){
    check();
    await request(chunks.add({owner,workspaceId:target,revisionId:id,index,data:data.parts[index]}));
    progress(onProgress,'writing',Math.min((index+1)*cap.chunkBytes,data.byteLength),data.byteLength);
   }
   check();
   await request(history.add(item));
   await request(account.put(entry));
   const result={workspace:publicWorkspace(entry),revision:publicRevision(item),replayed:false};
   const ledger=await request(requests.index('owner').getAll(owner,LOCAL_WORKSPACE_LIMITS.retryCount+1));
   if(ledger.length>LOCAL_WORKSPACE_LIMITS.retryCount)
    fail('CORRUPT_WORKSPACE','The local save receipt index exceeds its supported size');
   const stale=ledger.filter(row=>row.expires<=time).map(row=>row.requestId);
   const oldest=ledger.filter(row=>row.expires>time).sort((a,b)=>a.expires-b.expires).slice(0,
    Math.max(0,ledger.length-stale.length-cap.retryCount+1)).map(row=>row.requestId);
   await Promise.all([...stale,...oldest].map(key=>request(requests.delete([owner,key]))));
   check();
   await request(requests.put({owner,workspaceId:target,requestId,requestedWorkspace:workspaceId,expectedRevision:revision,
    expires:time+cap.retryMs,payloadType:data.payloadType,hashes:data.hashes,workspace:result.workspace,revision:result.revision}));
   check();
   progress(onProgress,'committing',data.byteLength,data.byteLength);
   return result;
  },{signal,consent:true});
 }
 async function loadChunks(store,workspaceId,revision,selected){
  if(!Number.isSafeInteger(selected.byteLength)||selected.byteLength<1||selected.byteLength>cap.revisionBytes||
     !Number.isSafeInteger(selected.chunkBytes)||selected.chunkBytes<1||selected.chunkBytes>LOCAL_WORKSPACE_LIMITS.chunkBytes||
     !Array.isArray(selected.hashes)||selected.hashes.length>MAX_CHUNKS||
     selected.hashes.length!==Math.ceil(selected.byteLength/selected.chunkBytes))
   fail('CORRUPT_WORKSPACE','The stored workspace payload is incomplete');
  return request(store('chunks').index('revision').getAll([ownerId,workspaceId,revision],selected.hashes.length+1));
 }
 async function verifiedBlob(selected,pieces,{signal,consent=false,onProgress}={}){
  if(pieces.length!==selected.hashes.length)
   fail('CORRUPT_WORKSPACE','The stored workspace payload is incomplete');
  const parts=[];
  for(const [index,piece] of pieces.entries()){
   checkAbort(signal);authorize(consent);
   if(piece.index!==index||!(piece.data instanceof ArrayBuffer)||
      piece.data.byteLength!==Math.min(selected.chunkBytes,selected.byteLength-index*selected.chunkBytes)||
      await digest(piece.data)!==selected.hashes[index])
    fail('CORRUPT_WORKSPACE','The stored workspace payload failed integrity verification');
   parts.push(piece.data);
   progress(onProgress,'validating',Math.min((index+1)*selected.chunkBytes,selected.byteLength),selected.byteLength);
  }
  checkAbort(signal);authorize(consent);
  return new Blob(parts,{type:selected.payloadType});
 }
 async function get({id,revision,signal}={}){
  token(id);if(revision!==undefined)token(revision);
  const {workspace,selected,pieces}=await transaction('readonly',['workspaces','revisions','chunks'],async(store)=>{
   const workspace=await request(store('workspaces').get([ownerId,id]));
   if(!workspace)fail('UNKNOWN_WORKSPACE','This local copy is no longer available. Refresh saved workspaces or open a portable copy.');
   const selected=await request(store('revisions').get([ownerId,id,revision??workspace.revision]));
   if(!selected)fail('UNKNOWN_WORKSPACE_REVISION','Choose a retained local revision');
   return {workspace,selected,pieces:await loadChunks(store,id,selected.id,selected)};
  },{signal});
  return {workspace:publicWorkspace(workspace),revision:publicRevision(selected),payload:await verifiedBlob(selected,pieces,{signal})};
 }
 async function history({id,signal}={}){
  token(id);
  return transaction('readonly',['workspaces','revisions'],async(store)=>{
   if(!await request(store('workspaces').get([ownerId,id])))fail('UNKNOWN_WORKSPACE','Choose a workspace saved by this account');
   return (await request(store('revisions').index('workspace').getAll([ownerId,id],LOCAL_WORKSPACE_LIMITS.revisionCount+1)))
    .sort((a,b)=>b.ordinal-a.ordinal).map(publicRevision);
  },{signal});
 }
 function pendingEntry(entry){
  checkFields(entry,['blob','name','workspaceId','expectedRevision','transactionId'],'INVALID_WORKSPACE_REQUEST');
  const {blob,name,workspaceId,expectedRevision,transactionId}=entry;
  if(!(blob instanceof Blob)||blob.size<CLOUD_WORKSPACE_MIN_BYTES||blob.size>Math.min(cap.revisionBytes,CLOUD_WORKSPACE_BYTES))
   fail('WORKSPACE_STORAGE_LIMIT','The pending cloud upload exceeds the supported workspace size');
  return {blob,name:title(name),workspaceId:cloudId(workspaceId),
   expectedRevision:expectedRevision===null?null:cloudId(expectedRevision),transactionId:cloudId(transactionId)};
 }
 return Object.freeze({
  async enable({consent}={}){
   authorize();
   if(consent!==true)fail('LOCAL_WORKSPACE_CONSENT_REQUIRED','Explicit consent is required for local workspace storage');
   await open();authorize();enabled=true;
   return {status:'enabled'};
  },
  withdrawConsent(){
   enabled=false;
   for(const [tx,needsConsent] of active)if(needsConsent)abortTransaction(tx);
  },
  close(){
   closed=true;enabled=false;
   for(const tx of active.keys())abortTransaction(tx);
   db?.close();db=null;
  },
  async estimate(){
   authorize();
   let estimate=null;
   try{estimate=await storage?.estimate?.();}catch{/* Browser estimates are optional. */}
   authorize();
   return {available:!!indexedDB,consent:enabled,browserUsage:estimate?.usage??null,browserQuota:estimate?.quota??null,limits:{...cap}};
  },
  async list({search='',sort='updated',signal}={}){
   if(typeof search!=='string'||search.length>120||!['updated','name','size'].includes(sort))
    fail('INVALID_WORKSPACE_REQUEST','Choose a supported workspace search and sort');
   return transaction('readonly',['workspaces'],async(store)=>{
    const needle=search.trim().toLowerCase();
    return (await request(store('workspaces').index('owner').getAll(ownerId,LOCAL_WORKSPACE_LIMITS.workspaceCount+1)))
     .filter(workspace=>workspace.name.toLowerCase().includes(needle))
     .sort((a,b)=>(sort==='name'?a.name.localeCompare(b.name):sort==='size'?b.byteLength-a.byteLength:
      b.updatedAt.localeCompare(a.updatedAt))||a.id.localeCompare(b.id)).map(publicWorkspace);
   },{signal});
  },
  get,history,save,
  async readPendingUpload({signal,onProgress}={}){
   const loaded=await transaction('readonly',[PENDING,'chunks'],async(store,check)=>{
    const current=await request(store(PENDING).get(ownerId));
    check();
    if(!current)return null;
    const pieces=await loadChunks(store,PENDING_CHUNKS,current.entry.transactionId,current);
    check();
    return {current,pieces};
   },{signal,consent:true});
   if(!loaded)return null;
   const {current,pieces}=loaded;
   const blob=await verifiedBlob(current,pieces,{signal,consent:true,onProgress});
   return pendingEntry({...current.entry,blob});
  },
  async writePendingUpload({entry,replaceTransactionId,signal,onProgress}={}){
   authorize(true);checkAbort(signal);
   const {blob,...incoming}=pendingEntry(entry);
   if(replaceTransactionId!==undefined)cloudId(replaceTransactionId);
   const {parts,hashes,byteLength,payloadType}=await collect(blob,signal,onProgress);
   return transaction('readwrite',['workspaces',PENDING,'chunks'],async(store,check)=>{
    const pending=store(PENDING),current=await request(pending.get(ownerId));
    if(current?.entry.transactionId===incoming.transactionId){
     check();
     const saved=current.entry;
     if(saved.workspaceId!==incoming.workspaceId||saved.expectedRevision!==incoming.expectedRevision||
        saved.name!==incoming.name||current.byteLength!==byteLength||current.payloadType!==payloadType||!same(current.hashes,hashes))
      fail('WORKSPACE_PENDING_CONFLICT','This pending upload has different workspace details');
     return {status:'retained'};
    }
    if(current&&current.entry.transactionId!==replaceTransactionId)
     fail('WORKSPACE_PENDING_CONFLICT','Recover or discard the existing pending cloud upload first');
    const workspaces=await request(store('workspaces').index('owner').getAll(ownerId,LOCAL_WORKSPACE_LIMITS.workspaceCount+1));
    if(workspaces.length>LOCAL_WORKSPACE_LIMITS.workspaceCount)
     fail('CORRUPT_WORKSPACE','The local workspace index exceeds its supported size');
    const total=workspaces.reduce((sum,workspace)=>sum+workspace.retainedBytes,byteLength);
    if(total>cap.accountBytes)fail('WORKSPACE_STORAGE_QUOTA','The account local storage budget is full');
    check();
    if(current)await eraseChunks(store,PENDING_CHUNKS,current.entry.transactionId);
    const chunks=store('chunks');
    for(const [index,data] of parts.entries()){
     check();
     await request(chunks.add({owner:ownerId,workspaceId:PENDING_CHUNKS,revisionId:incoming.transactionId,index,data}));
     progress(onProgress,'writing',Math.min((index+1)*cap.chunkBytes,byteLength),byteLength);
    }
    check();
    await request(pending.put({owner:ownerId,entry:incoming,byteLength,chunkBytes:cap.chunkBytes,hashes,payloadType}));
    check();
    return {status:'saved'};
   },{signal,consent:true});
  },
  async clearPendingUpload({transactionId,signal}={}){
   authorize(true);checkAbort(signal);cloudId(transactionId);
   return transaction('readwrite',[PENDING,'chunks'],async(store,check)=>{
    const pending=store(PENDING),current=await request(pending.get(ownerId));
    check();
    if(current?.entry.transactionId!==transactionId)return {status:'unchanged'};
    await eraseChunks(store,PENDING_CHUNKS,transactionId);
    check();
    await request(pending.delete(ownerId));
    check();
    return {status:'cleared'};
   },{signal,consent:true});
  },
  async rename({id,name,expectedRevision,requestId,signal,onProgress}={}){
   authorize(true);
   const {payload,revision}=await get({id,revision:token(expectedRevision),signal});
   return save({id,name,expectedRevision,requestId,payload,datasetCount:revision.datasetCount,signal,onProgress});
  },
  async duplicate({id,name,expectedRevision,requestId,signal,onProgress}={}){
   authorize(true);
   const {payload,revision}=await get({id,revision:token(expectedRevision),signal});
   return save({name,requestId,payload,datasetCount:revision.datasetCount,signal,onProgress});
  },
  async remove({id,expectedRevision,confirmed,signal}={}){
   token(id);token(expectedRevision);
   if(confirmed!==true)fail('WORKSPACE_DELETE_CONFIRMATION_REQUIRED','Confirm deletion of the saved workspace and its retained revisions');
   return transaction('readwrite',TABLES,async(store,check)=>{
    const owner=ownerId,workspaces=store('workspaces');
    const current=await request(workspaces.get([owner,id]));
    if(!current)fail('UNKNOWN_WORKSPACE','Choose a workspace saved by this account');
    if(current.revision!==expectedRevision)fail('WORKSPACE_REVISION_CONFLICT','Review the current saved revision before deleting');
    const revisions=await request(store('revisions').index('workspace').getAll([owner,id]));
    for(const revision of revisions){check();await eraseRevision(store,id,revision.id);}
    const receipts=store('receipts'),written=await request(receipts.index('workspace').getAll([owner,id]));
    for(const saved of written){
     check();
     await request(receipts.put({owner,workspaceId:id,requestId:saved.requestId,expires:saved.expires,deleted:true}));
    }
    check();
    await request(workspaces.delete([owner,id]));
    check();
    return {status:'deleted'};
   },{signal});
  }
 });
}
