// Test harness (adapted from the Phase 1.3 verification audit probe harness).
// Runs the real ingestion child (pyplot/core/ingestion.worker.mjs), workspace entry, transport, stage and
// DatasetWorkerClient in one Node process with message-passing shims.
export const CORE=new URL("../../pyplot/core/",import.meta.url).href;
let seq=0;
export async function makeChild(){
 const childSelf=new EventTarget(),parent=new EventTarget();let terminated=false;
 childSelf.postMessage=(m,t)=>{if(terminated)return;const data=structuredClone(m,{transfer:t??[]});setTimeout(()=>{if(!terminated)parent.dispatchEvent(new MessageEvent('message',{data}));},0);};
 childSelf.close=()=>{terminated=true;};
 parent.postMessage=m=>{if(terminated)return;setTimeout(()=>{if(!terminated)childSelf.dispatchEvent(new MessageEvent('message',{data:m}));},0);};
 parent.terminate=()=>{terminated=true;};
 const prev=globalThis.self;globalThis.self=childSelf;
 await import(CORE+'ingestion.worker.mjs?i='+(seq++));
 globalThis.self=prev;
 return {childSelf,parent};
}
export async function makeStack({children=6,timeoutMs=30000,maxTaskMs=300000,onUiProgress,authorizeImportCommit=()=>true,authorizeWorksheetCommit}={}){
 const pool=[];for(let i=0;i<children;i++)pool.push(await makeChild());
 const {attachWorker}=await import(CORE+'worker-entry.mjs');
 const {DatasetWorkerClient}=await import(CORE+'worker-client.mjs');
 const {createWorkspaceApi}=await import(CORE+'workspace-api.mjs');
 const fake=new EventTarget();let listener;
 attachWorker({listen:f=>{listener=f;},send:(reply,transfer)=>{const data=structuredClone(reply,{transfer});setTimeout(()=>fake.dispatchEvent(new MessageEvent('message',{data})),0);},
  ingestionWorkerFactory:()=>{const c=pool.shift();if(!c)throw Error('child pool empty');globalThis.self=c.childSelf;return c.parent;},importsEnabled:true});
 fake.postMessage=m=>setTimeout(()=>listener(m),0);fake.terminate=()=>{};
 const client=new DatasetWorkerClient({workerFactory:()=>fake,timeoutMs,maxTaskMs});
 const api=createWorkspaceApi({request:(op,args,opts)=>client.request(op,args,{...opts,authorizeImportCommit,authorizeWorksheetCommit})});
 return {api,client,pool};
}
