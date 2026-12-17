// Test workspace bootstrap for ingestion and portable workspace round trips.
import {attachWorker} from '/pyplot/core/worker-entry.mjs';
import {PREVIEW_IMPORT_SOURCE_POLICY} from '/pyplot/core/csv-preview-config.mjs';
const preview=new URL(self.location.href).searchParams.has('preview');
attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),
 ingestionWorkerFactory:()=>new Worker('/pyplot/core/ingestion.worker.mjs',{type:'module'}),importsEnabled:true,
 sourcePolicy:preview?PREVIEW_IMPORT_SOURCE_POLICY:undefined,portableImportsEnabled:!preview});
