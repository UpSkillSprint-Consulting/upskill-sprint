import {attachWorker} from './worker-entry.mjs';
import {CLOUD_WORKSPACES_ENABLED} from './workspace-cloud-config.mjs';
import {PREVIEW_IMPORT_SOURCE_POLICY,fileImportProject} from './csv-preview-config.mjs';
const cloudPersistenceEnabled=CLOUD_WORKSPACES_ENABLED===true&&new URL(self.location.href).searchParams.get('cloudWorkspaces')==='1';
const importsEnabled=!!fileImportProject(self.location);
const workspace=attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer),cloudPersistenceEnabled,
 portableImportsEnabled:false,importsEnabled,sourcePolicy:importsEnabled?PREVIEW_IMPORT_SOURCE_POLICY:undefined,
 ingestionWorkerFactory:()=>new Worker(new URL(importsEnabled?'./ingestion.worker.mjs':'./ingestion-disabled.worker.mjs',import.meta.url),{type:'module'})});
// Worker termination by the verified session tears down its dedicated children.
// Explicit close, when invoked inside this worker, also disposes its private handle.
