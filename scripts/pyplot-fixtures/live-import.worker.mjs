// Test workspace bootstrap for ingestion and portable workspace round trips.
import {attachWorker} from '/pyplot/core/worker-entry.mjs';
attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),
 ingestionWorkerFactory:()=>new Worker('/pyplot/core/ingestion.worker.mjs',{type:'module'}),importsEnabled:true,portableImportsEnabled:true});
