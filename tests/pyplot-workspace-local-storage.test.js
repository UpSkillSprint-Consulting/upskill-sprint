const assert=require('node:assert/strict');
const test=require('node:test');
const moduleUnderTest=import('../pyplot/core/workspace-local-storage.mjs');

test('local workspace keeps the session-only default and denies initialization without consent',async()=>{
 const {createWorkspaceLocalStorage}=await moduleUnderTest;
 let opened=0;
 const adapter=createWorkspaceLocalStorage({ownerId:'synthetic-admin',isAuthorized:()=>true,indexedDB:{
  open(){opened++;throw new DOMException('Storage denied','SecurityError');}
 }});
 assert.equal(opened,0);
 await assert.rejects(adapter.save({name:'Synthetic',requestId:'synthetic_request_id',payload:'fixture'}),
  {code:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
 await assert.rejects(adapter.enable(),{code:'LOCAL_WORKSPACE_CONSENT_REQUIRED'});
 assert.equal(opened,0);
 await assert.rejects(adapter.enable({consent:true}),{code:'WORKSPACE_STORAGE_UNAVAILABLE'});
 assert.equal(opened,1);
 assert.equal((await adapter.estimate()).consent,false);
});

test('inaccessible or closed authorization fails before browser storage access',async()=>{
 const {createWorkspaceLocalStorage}=await moduleUnderTest;
 let opened=0;
 const indexedDB={open(){opened++;throw new Error('Must never happen');}};
 assert.throws(()=>createWorkspaceLocalStorage({isAuthorized:()=>true,indexedDB}),{code:'ACCESS_DENIED'});
 const denied=createWorkspaceLocalStorage({ownerId:'synthetic-admin',isAuthorized:()=>{throw new Error('Role lookup unavailable');},indexedDB});
 await assert.rejects(denied.list(),{code:'ACCESS_DENIED'});
 await assert.rejects(denied.enable({consent:true}),{code:'ACCESS_DENIED'});
 const closed=createWorkspaceLocalStorage({ownerId:'synthetic-admin',isAuthorized:()=>true,indexedDB});
 closed.close();
 await assert.rejects(closed.history({id:'synthetic_workspace_id'}),{code:'ACCESS_DENIED'});
 assert.equal(opened,0);
});

test('local storage budgets, malformed requests and absent storage fail explicitly',async()=>{
 const {createWorkspaceLocalStorage,LOCAL_WORKSPACE_LIMITS}=await moduleUnderTest;
 assert.throws(()=>createWorkspaceLocalStorage({ownerId:'synthetic-admin',isAuthorized:()=>true,
  limits:{revisionBytes:LOCAL_WORKSPACE_LIMITS.revisionBytes+1}}),{code:'INVALID_WORKSPACE_REQUEST'});
 const missing=createWorkspaceLocalStorage({ownerId:'synthetic-admin',isAuthorized:()=>true,indexedDB:null,
  storage:{estimate(){throw new DOMException('Unavailable','SecurityError');}}});
 assert.deepEqual(await missing.estimate(),{available:false,consent:false,browserUsage:null,browserQuota:null,limits:LOCAL_WORKSPACE_LIMITS});
 await assert.rejects(missing.list({sort:'unsupported'}),{code:'INVALID_WORKSPACE_REQUEST'});
 await assert.rejects(missing.get({id:'not a workspace'}),{code:'INVALID_WORKSPACE_REQUEST'});
 await assert.rejects(missing.enable({consent:true}),{code:'WORKSPACE_STORAGE_UNAVAILABLE'});
 const alreadyCancelled=new AbortController();
 alreadyCancelled.abort();
 await assert.rejects(missing.get({id:'synthetic_workspace_id',signal:alreadyCancelled.signal}),{code:'ABORTED'});
});
