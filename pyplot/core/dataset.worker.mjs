import {attachWorker} from './worker-entry.mjs';
import {CLOUD_WORKSPACES_ENABLED} from './workspace-cloud-config.mjs';
// No production adapter exists in this phase. The private handle is retained
// only within this module; no import message or arbitrary worker URL is exposed.
const cloudPersistenceEnabled=CLOUD_WORKSPACES_ENABLED===true&&new URL(import.meta.url).searchParams.get('cloudWorkspaces')==='1';
const workspace=attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),cloudPersistenceEnabled,
 ingestionWorkerFactory:()=>new Worker(new URL('./ingestion-disabled.worker.mjs',import.meta.url),{type:'module'})});
// Worker termination by the verified session tears down its dedicated children.
// Explicit close, when invoked inside this worker, also disposes its private handle.
