import {createWorkspaceApi} from './workspace-api.mjs';
import {createExplorerView} from './explorer-view.mjs';
import {createDatasetManagerView} from './dataset-manager-view.mjs';
import {createWorkspaceNavigation} from './workspace-navigation.mjs';
import {createProfileView} from './profile-view.mjs';

const refreshAfter=new Set(['register','importSource','validationSummary','delete','revise','duplicate']);

export function createManagedDatasetViews({document,request}){
 const navigation=createWorkspaceNavigation(request);
 const api=createWorkspaceApi({request:async(operation,args,options)=>{
  if(operation==='manageDatasets'&&args.action==='select')profile.willSelect(args.pin);
  const result=await navigation.request(operation,args,options);
  if(refreshAfter.has(operation))manager.refresh();
  return result;
 }});
 const profile=createProfileView({document,api});
 const explorer=createExplorerView({document,api,managed:true,onChanged:()=>manager.refresh(),
  onDataset:(dataset,options)=>profile.adopt(dataset,options)});
 const manager=createDatasetManagerView({document,api,explorer});
 return Object.freeze({api,show(state){
  if(state!=='ready')navigation.invalidate();
  profile.show(state);
  explorer.show(state);manager.show(state);
 }});
}
