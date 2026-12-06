// TEST-ONLY workspace bootstrap with imports enabled. Never deployed as the
// production worker (pyplot/core/dataset.worker.mjs keeps imports disabled).
import {attachWorker} from '/pyplot/core/worker-entry.mjs';
attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),ingestionWorkerFactory:()=>new Worker('/pyplot/core/ingestion.worker.mjs',{type:'module'}),importsEnabled:true});
