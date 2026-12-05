const {test}=require('node:test');
const assert=require('node:assert/strict');
const service=import('../pyplot/core/worker-service.mjs');
const input=()=>({name:'Retry fixture',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[1],[null],[0]]});
const key='registration_0001';
test('identical registration retry returns original version without duplicating data',async()=>{
 const {createWorkerService}=await service;const dispatch=createWorkerService();
 const first=dispatch('register',{input:input(),registrationKey:key});
 dispatch('revise',{id:first.id,version:1,patch:{name:'Renamed'}});
 assert.deepEqual(dispatch('register',{input:input(),registrationKey:key}),first);
 assert.equal(dispatch('list').datasets.length,1);
});
test('registration key conflict rejects different input without modifying registry',async()=>{
 const {createWorkerService}=await service;const dispatch=createWorkerService();
 dispatch('register',{input:input(),registrationKey:key});
 assert.throws(()=>dispatch('register',{input:{...input(),rows:[[2],[null],[0]]},registrationKey:key}),e=>e.code==='REGISTRATION_CONFLICT');
 assert.equal(dispatch('list').datasets.length,1);
});
test('failed registration does not consume key; deleted registration cannot be replayed',async()=>{
 const {createWorkerService}=await service;const dispatch=createWorkerService();
 assert.throws(()=>dispatch('register',{input:{...input(),rows:[[{}]]},registrationKey:key}),e=>e.code==='INVALID_CELL');
 const d=dispatch('register',{input:input(),registrationKey:key});
 dispatch('delete',{id:d.id,version:1});
 assert.throws(()=>dispatch('register',{input:input(),registrationKey:key}),e=>e.code==='REGISTRATION_DELETED');
 assert.equal(dispatch('list').datasets.length,0);
});
test('retry ledger is bounded, validates keys and is isolated per worker',async()=>{
 const {createWorkerService}=await service;const dispatch=createWorkerService();
 assert.throws(()=>dispatch('register',{input:input(),registrationKey:'bad'}),e=>e.code==='INVALID_REGISTRATION_KEY');
 for(let i=0;i<1024;i++){
  const d=dispatch('register',{input:input(),registrationKey:'registration_'+String(i).padStart(4,'0')});
  dispatch('delete',{id:d.id,version:1});
 }
 assert.throws(()=>dispatch('register',{input:input(),registrationKey:'registration_1024'}),e=>e.code==='REGISTRATION_LIMIT');
 assert.equal(createWorkerService()('register',{input:input(),registrationKey:key}).version,1);
});
