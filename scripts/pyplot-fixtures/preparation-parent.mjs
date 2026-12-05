// CI-only parent worker using the real registry and preparation supervisor.
import {createWorkerService} from '/pyplot/core/worker-service.mjs';
import {runIsolatedPreparation} from '/pyplot/core/ingestion-supervisor.mjs';
const dispatch=createWorkerService();
const input={name:'Existing',source:{kind:'manual'},columns:[{name:'X',type:'number'}],rows:[[42]]};
const existing=dispatch('register',{input,registrationKey:'existing_fixture_0001'});
const before=dispatch('list');
let active;
self.onmessage=async({data:m})=>{
 if(m.protocol===1&&m.operation==='list'){self.postMessage({protocol:1,id:m.id,ok:true,value:dispatch('list')});return;}
 if(m.protocol===1&&m.operation==='register')m={...m,kind:'prepare',mode:m.args.mode,sessionProtocol:true};
 if(m.mode==='parent-crash'){setTimeout(()=>{throw Error('Synthetic parent crash');},0);return;}
 if(m.kind==='cancel'){active?.abort();return;}
 if(m.kind==='inspect'){self.postMessage({id:m.id,ok:true,value:{list:dispatch('list'),ledger:dispatch('registrationStatus',{registrationKey:'existing_fixture_0001'})}});return;}
 if(m.kind!=='prepare')return;
 if(active){self.postMessage({id:m.id,ok:false,code:'WORKER_BUSY'});return;}
 const controller=new AbortController();active=controller;
 let terminated=false,detached=false,code=null,staged=null;
 try{
  const buffer=new Uint8Array([7]).buffer;
  const task=runIsolatedPreparation({
   workerFactory:()=>{const child=new Worker('/test-fixtures/preparation-child.mjs',{type:'module'});const terminate=child.terminate.bind(child);child.terminate=()=>{terminated=true;terminate();};return child;},
   payload:{mode:m.mode,buffer},transfer:[buffer],signal:controller.signal,
   idleMs:m.mode==='stall'?1500:8000,maxMs:12000,cancelGraceMs:150,
   onProgress:()=>{self.postMessage({protocol:1,id:m.id,kind:'progress',completed:1,total:1});if(m.mode==='cancel')controller.abort();}
  });
  detached=buffer.byteLength===0;
  staged=await task;
  // Test validation boundary only, never commit child data.
  if(!Array.isArray(staged?.rows)||staged.rows.some(r=>!Array.isArray(r)||r.length!==1||typeof r[0]!=='number'||!Number.isFinite(r[0])))throw Object.assign(Error('Invalid staged result'),{code:'INVALID_STAGED'});
 }catch(e){code=e.code??'UNEXPECTED';}
 finally{active=null;}
 const result={id:m.id,ok:!code,code,staged:code?null:staged,terminated,detached,preserved:JSON.stringify(before)===JSON.stringify(dispatch('list')),ledgerPreserved:dispatch('registrationStatus',{registrationKey:'existing_fixture_0001'}).dataset.id===existing.id};
 self.postMessage(m.sessionProtocol?{protocol:1,id:m.id,ok:!code,...(code?{error:{code,message:code}}:{value:result})}:result);
};
