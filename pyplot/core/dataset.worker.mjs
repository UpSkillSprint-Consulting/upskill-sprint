import {attachWorker} from './worker-entry.mjs';
// No production adapter exists in this phase. The private handle is retained
// only within this module; no import message or arbitrary worker URL is exposed.
const workspace=attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),ingestionWorkerFactory:()=>new Worker(new URL('./ingestion-disabled.worker.mjs',import.meta.url),{type:'module'})});
// Worker termination by the verified session tears down its dedicated children.
// Explicit close, when invoked inside this worker, also disposes its private handle.
