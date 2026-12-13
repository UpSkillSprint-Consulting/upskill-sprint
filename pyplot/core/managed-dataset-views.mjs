import {createWorkspaceApi} from './workspace-api.mjs';
import {createExplorerView} from './explorer-view.mjs';
import {createDatasetManagerView} from './dataset-manager-view.mjs';
import {createWorkspaceOperationManager} from './workspace-operation-manager.mjs';
import {createProfileView} from './profile-view.mjs';
import {createTransformView} from './transform-view.mjs';
import {createVariableSelectorView} from './variable-selector-view.mjs';
import {createAnalysisDataView} from './analysis-data-view.mjs';
import {createWorkspacePersistenceView} from './workspace-persistence-view.mjs';
import {createResultWorkspaceView} from './result-workspace-view.mjs';
import {DataError} from './data-error.mjs';

const refreshAfter=new Set(['register','importSource','validationSummary','delete','revise','duplicate']);
const changedOperations=new Set(['register','importSource','delete','revise','duplicate','activate','explorerEdit','explorerEditBatch','explorerEditStructure','explorerReplayEdit','explorerOverride']);
const changedDatasetActions=new Set(['select','rename','duplicate','replace','delete']);

export function createManagedDatasetViews({document,request,cloud,onOperationChange,onWorkspaceChange,onWorkspaceName,onSaveState,onReveal=()=>{},onAnalysisChange=()=>{},onAnalysisDismiss=()=>{},resultSurface,getOwner=()=>null}){
 const operations=createWorkspaceOperationManager(request,{onChange:onOperationChange});
 let applying=false;
 const changed=()=>{if(!applying)persistence.changed();};
 const api=createWorkspaceApi({request:async(operation,args,options)=>{
  if(operation==='manageDatasets'&&args.action==='select'){profile.willSelect(args.pin);transform.willSelect(args.pin);selector.willSelect(args.pin);}
  if(operation==='transform'&&args.action==='execute'&&!explorer.canSwitch())
   throw new DataError('UNSAVED_EXPLORER_EDIT','Save or discard the current Data Explorer edit before creating a derived dataset.');
  const deletionId=operation==='delete'?args.id:operation==='manageDatasets'&&args.action==='delete'?args.pin.id:null;
  if(deletionId&&resultView?.references(deletionId))
   throw new DataError('DEPENDENT_RESULTS','Remove this dataset’s saved result documents before deleting it.');
  const result=await operations.request(operation,args,options);
  const deleted=deletionId;
  if(deleted){
   selector.invalidate(deleted);
   onAnalysisChange(selector.getConfirmed());
   analysis.invalidate(deleted);
   if(explorer.getWorkspaceState()?.datasetPin.datasetId===deleted)explorer.adopt(null);
  }
  if(refreshAfter.has(operation)||operation==='transform'&&args.action==='execute'||operation==='manageDatasets'&&['select','delete'].includes(args.action))manager.refresh();
  if(changedOperations.has(operation)||operation==='validationRevision'&&args.apply&&result?.dataset||
     operation==='transform'&&args.action==='execute'||operation==='manageDatasets'&&changedDatasetActions.has(args.action))changed();
  return result;
 }});
 let resultView;
 const profile=createProfileView({document,api,
  ...(resultSurface?{onResult:(...args)=>resultView.record(...args),onOpenResult:id=>resultView.select(id)}:{})});
 if(resultSurface){
  resultView=createResultWorkspaceView({document,api,...resultSurface,changed,getOwner,renderProfile:profile.renderResult,
   async editProfile(request,id){
    try{
     const source=await api.metadata({datasetId:request.datasetId,version:request.version});
     onReveal(document.getElementById('pp-statistical-profile'));
     profile.editResult(source,request,id);
    }catch(error){document.getElementById('pp-command-status').textContent=error.message??'Profile setup is unavailable.';}
   }});
  resultSurface.connect({visible:resultView.visible,changed});
 }
 const transform=createTransformView({document,api});
 const selector=createVariableSelectorView({document,api,onCancel:()=>onAnalysisDismiss(),onConfirm:(specification,details)=>{
  analysis.confirm(specification,details);onAnalysisChange(specification);changed();onAnalysisDismiss();
 }});
 const analysis=createAnalysisDataView({document,api,onConfigurationChanged:changed,editSelection:specification=>{
  const target=document.getElementById('pp-variable-selector');
  if(target){onReveal(target);target.focus();}
  return selector.edit(specification);
 }});
 const explorer=createExplorerView({document,api,managed:true,onChanged:()=>manager.refresh(),onConfigurationChanged:changed,
  onDataset:(dataset,options)=>{profile.adopt(dataset,options);transform.adopt(dataset,options);selector.adopt(dataset,options);}});
 const manager=createDatasetManagerView({document,api,explorer,onReveal,onWorkspaceChange(workspace){onWorkspaceChange?.(workspace);resultView?.datasets(workspace);}});
 const datasetViews=[profile,transform,selector,analysis,explorer,manager];
 const persistence=createWorkspacePersistenceView({
  document,api,cloud,onNameChange:onWorkspaceName,onSaveState,canReplace:explorer.canSwitch,
  setReplacing(replacing){
   for(const id of ['pp-statistical-profile','pp-transformation','pp-variable-selector','pp-analysis-data',
    'pp-explorer','pp-dataset-manager','pyplot-import-wizard']){
    const view=document.getElementById(id);
    if(view)view.inert=replacing;
   }
   if(resultSurface)resultSurface.root.inert=replacing;
  },
  captureConfiguration:()=>({explorer:explorer.getWorkspaceState(),selector:selector.getConfirmed(),provider:analysis.getWorkspaceState(),
   ...(resultView?{results:resultView.capture(resultSurface.captureLayout())}:{})}),
  async applyConfiguration(result,current){
   onAnalysisDismiss(false);
   applying=true;
   try{
    await operations.invalidate();
    if(!current())return;
    for(const view of datasetViews)view.show('closed');
    onAnalysisChange(null);
    resultView?.restore(null);
    explorer.restoreWorkspaceState(result.configuration?.explorer??null);
    for(const view of datasetViews)view.show('ready');
    const configuration=result.configuration;
    await selector.restoreWorkspaceState(configuration?.selector??configuration?.provider?.selection);
    if(current()){
     analysis.restoreWorkspaceState(configuration?.provider);
     resultSurface?.restoreLayout(configuration?.results?.layout);
     resultView?.restore(configuration?.results);
     if(result.datasets)resultView?.datasets({datasets:result.datasets});
    }
   }finally{applying=false;}
  }
 });
 return Object.freeze({api,operations,cancelAnalysis:selector.cancel,selectDataset(id,version){manager.select({id,version},'explorer');},show(state){
  const drained=state==='ready'?undefined:operations.invalidate();
  persistence.show(state);
  resultView?.show(state==='ready');
  if(state!=='ready')resultSurface?.restoreLayout();
  for(const view of datasetViews)view.show(state);
  return drained;
 }});
}
