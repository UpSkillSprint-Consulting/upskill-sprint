import {createWorkspaceApi} from './workspace-api.mjs';
import {createExplorerView} from './explorer-view.mjs';
import {createDatasetManagerView} from './dataset-manager-view.mjs';
import {createWorkspaceNavigation} from './workspace-navigation.mjs';
import {createProfileView} from './profile-view.mjs';
import {createTransformView} from './transform-view.mjs';
import {createVariableSelectorView} from './variable-selector-view.mjs';
import {createAnalysisDataView} from './analysis-data-view.mjs';
import {DataError} from './data-error.mjs';

const refreshAfter=new Set(['register','importSource','validationSummary','delete','revise','duplicate']);

export function createManagedDatasetViews({document,request}){
 const navigation=createWorkspaceNavigation(request);
 const api=createWorkspaceApi({request:async(operation,args,options)=>{
  if(operation==='manageDatasets'&&args.action==='select'){profile.willSelect(args.pin);transform.willSelect(args.pin);selector.willSelect(args.pin);}
  if(operation==='transform'&&args.action==='execute'&&!explorer.canSwitch())
   throw new DataError('UNSAVED_EXPLORER_EDIT','Save or discard the current Data Explorer edit before creating a derived dataset.');
  const result=await navigation.request(operation,args,options);
  const deleted=operation==='delete'?args.id:operation==='manageDatasets'&&args.action==='delete'?args.pin.id:null;
  if(deleted)analysis.invalidate(deleted);
  if(refreshAfter.has(operation)||operation==='transform'&&args.action==='execute'||operation==='manageDatasets'&&args.action==='select')manager.refresh();
  return result;
 }});
 const profile=createProfileView({document,api});
 const transform=createTransformView({document,api});
 const selector=createVariableSelectorView({document,api,onConfirm:(specification,details)=>analysis.confirm(specification,details)});
 const analysis=createAnalysisDataView({document,api,editSelection:specification=>{
  document.getElementById('pp-variable-selector')?.focus();
  return selector.edit(specification);
 }});
 const explorer=createExplorerView({document,api,managed:true,onChanged:()=>manager.refresh(),
  onDataset:(dataset,options)=>{profile.adopt(dataset,options);transform.adopt(dataset,options);selector.adopt(dataset,options);}});
 const manager=createDatasetManagerView({document,api,explorer});
 return Object.freeze({api,show(state){
  const drained=state==='ready'?undefined:navigation.invalidate();
  profile.show(state);transform.show(state);selector.show(state);analysis.show(state);
  explorer.show(state);manager.show(state);
  return drained;
 }});
}
