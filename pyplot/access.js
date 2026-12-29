/* Open to administrators and to accounts they grant access. Static client assets are public. */
import {WorkspaceSession} from './core/session.mjs';
import {bindWorkspace} from './core/workspace-binding.mjs';
import {createAccessRequests,verifyAccess} from './core/access-check.mjs';
import {createAccessView} from './core/access-view.mjs';
import {createImportDialog} from './core/import-dialog.mjs';
import {createManagedDatasetViews} from './core/managed-dataset-views.mjs';
import {createThemeGallery} from './core/theme-gallery.mjs';
import {createApplicationIcon} from './core/application-icons.mjs';
import {createApplicationShell} from './core/application-shell.mjs';
import {bindApplicationCommands} from './core/application-commands.mjs';
import {createWorkspaceOperationView} from './core/workspace-operation-view.mjs';
import {DatasetWorkerClient} from './core/worker-client.mjs';
import {OBJECT_WORKSPACES} from './core/workspace-release.mjs';
import {CLOUD_WORKSPACES_ENABLED} from './core/workspace-cloud-config.mjs';
import {PREVIEW_IMPORT_SOURCE_POLICY,fileImportProject} from './core/csv-preview-config.mjs';
import {createQuickImport} from './core/quick-import.mjs';
import {createQuantileSavedModelView} from './core/quantile-saved-model-view.mjs';
import {createWorkspaceCloudPublisher,createWorkspaceCloudStorage} from './core/workspace-cloud-storage.mjs';
let binding,session,importDialog;
let cloudEpoch,cloudRateLimits;
const cloud=CLOUD_WORKSPACES_ENABLED?{
 get role(){return session?.role;},
 createStore(isCurrent,hasCloudConsent){
  const auth=window.UpskillAuth,client=auth.getClient(),owner=auth.getUser()?.id;
  const epoch=session?.epoch;
  if(epoch!==cloudEpoch||!cloudRateLimits){cloudEpoch=epoch;cloudRateLimits=new Map();}
  const allowed=()=>Boolean(owner)&&owner===auth.getUser()?.id&&epoch===session?.epoch&&session?.state==='ready'&&isCurrent();
  const publish=createWorkspaceCloudPublisher({async getAccessToken(){
   if(!allowed())return null;
   const {data}=await client.auth.getSession();
   return allowed()&&data?.session?.user?.id===owner?data.session.access_token:null;
  }});
  return createWorkspaceCloudStorage({client,publish,objectParts:OBJECT_WORKSPACES,enabled:true,isCurrent:allowed,hasCloudConsent,rateLimits:cloudRateLimits});
 }
}:undefined;
const shell=createApplicationShell(document);
const accessView=createAccessView({document,request:()=>datasets.api.list(),
 requests:createAccessRequests({getClient:()=>window.UpskillAuth.getClient(),getUser:()=>window.UpskillAuth.getUser()})});
const operationView=createWorkspaceOperationView({document,cancelActive:id=>datasets.operations.cancelActive(id)});
const datasets=createManagedDatasetViews({document,request:(...args)=>binding.request(...args),cloud,onOperationChange:operationView,
 onWorkspaceChange:shell.setDatasets,onWorkspaceName:shell.setName,onSaveState:shell.setSaveState,onReveal:shell.reveal,onAnalysisChange:shell.setAnalysis,onAnalysisDismiss:shell.closeAnalysis,
 resultSurface:shell.resultSurface,getOwner:()=>session?.ownerId,authorize:()=>binding.authorize()});
const gallery=createThemeGallery(document.getElementById('pp-theme-gallery'));
const quantileScoring=createQuantileSavedModelView({document,authorize:()=>binding.authorize()});
for (const button of document.querySelectorAll('.pp-app [data-pp-icon]')) {
 button.prepend(createApplicationIcon(document,button.dataset.ppIcon));
}
const commands=bindApplicationCommands({document,getState:()=>session?.state,authorize:()=>binding.authorize(),reveal:shell.reveal,
 canReveal:shell.canReveal,prepare:datasets.prepareCommand,
 onExecuted(id){shell.recordCommand(id);if(id==='file.import')importDialog?.start();}});
shell.attach(commands,datasets.selectDataset,datasets.cancelAnalysis,datasets.newAnalysis,datasets.editAnalysis,datasets.renameWorksheet,datasets.reviewWorksheetDeletion);
let quickImport;
const show=state=>{accessView.show(state);importDialog?.show(state);datasets.show(state);gallery.show(state,session?.ownerId);quantileScoring.show(state);shell.show(state);quickImport?.show(state,session?.ownerId);if(state!=='ready')commands.clear();else if(binding)commands.routeFragment();};
const started=Date.now();
let stopped=false,initTimer;
function init(){
 if(stopped)return;
 const auth=window.UpskillAuth;
 if(!auth||typeof auth.onChange!=='function'){
  if(Date.now()-started<8000){initTimer=setTimeout(init,50);return;}
  show('unavailable');return;
 }
 if(!auth.isConfigured?.()){show('unavailable');return;}
 const importProject=fileImportProject(location);
 const liveImport=!!importProject&&window.UPSKILLSPRINT_SUPABASE_CONFIG?.url===importProject;
 const importRoot=document.getElementById('pyplot-import-wizard');
 const canImport=()=>!importRoot.inert&&datasets.canQuickImport();
 importDialog=createImportDialog({document,root:importRoot,live:liveImport?{
  api:datasets.api,sources:PREVIEW_IMPORT_SOURCE_POLICY.kinds,maxSourceBytes:PREVIEW_IMPORT_SOURCE_POLICY.maxSourceBytes,canImport
 }:null,
  onClose:()=>shell.windows.close(importRoot.closest('.pp-shell-tool'),{restoreFocus:true}),
  onImported(dataset,message){datasets.revealImportedWorksheet(dataset);quickImport.announce(message);}});
 // The default worksheet opens everywhere. Importing files stays limited to the sites where it is released.
 quickImport=createQuickImport({document,files:liveImport,...shell.quickImportSurface,api:datasets.api,policy:PREVIEW_IMPORT_SOURCE_POLICY,canImport,
  onReview(...args){
   if(!importDialog.open(...args))return false;
   shell.reveal(importRoot);importRoot.focus();return true;
  },
  onImported:datasets.revealImportedWorksheet,onCommand:datasets.worksheetCommand});
 session=new WorkspaceSession({verify:()=>verifyAccess(auth.getClient()),onState:show,
  ...(CLOUD_WORKSPACES_ENABLED?{workerFactory:options=>new DatasetWorkerClient({...options,cloudPersistenceEnabled:true})}:{})});
 binding=bindWorkspace({auth,session,document,window});
}
window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(initTimer);commands.dispose();importDialog?.dispose();quickImport?.dispose();show('closed');},{once:true});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
init();
