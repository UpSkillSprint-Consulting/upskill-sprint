import {createSelectedColumns,fillSelectedColumns} from './selected-columns.mjs';
import {suggestSteps,suggestionColumns} from './suggested-steps.mjs';
import {createWorkspaceApi} from './workspace-api.mjs';
import {createExplorerView} from './explorer-view.mjs';
import {createMixtureDesignView} from './doe-mixture-setup.mjs';
import {createTaguchiDesignView} from './doe-taguchi-setup.mjs';
import {createDoeDesignView,createDoeFoldoverView} from './doe-setup.mjs';
import {createCustomFactorialView,createExperimentView} from './doe-experiment-view.mjs';
import {createDatasetManagerView} from './dataset-manager-view.mjs';
import {createWorkspaceOperationManager} from './workspace-operation-manager.mjs';
import {createProfileView} from './profile-view.mjs';
import {DESCRIPTIVE_STATISTICS} from './descriptive-statistics.mjs';
import {createTransformView} from './transform-view.mjs';
import {createVariableSelectorView} from './variable-selector-view.mjs';
import {MAX_SAVED_ANALYSES} from './analysis-configuration.mjs';
import {createAnalysisDataView} from './analysis-data-view.mjs';
import {createWorkspacePersistenceView} from './workspace-persistence-view.mjs';
import {createResultWorkspaceView} from './result-workspace-view.mjs';
import {DataError} from './data-error.mjs';
import {SCATTERPLOT,scatterPlotName} from './scatterplot.mjs';
import {REFERENCE_HISTOGRAM} from './reference-histogram.mjs';
import {worksheetPlotSetups} from './worksheet-plot-setups.mjs';
import {createScatterplotView} from './scatterplot-view.mjs';
import {PROBABILITY_DISTRIBUTIONS,probabilityTitle} from './probability-result-contract.mjs';
import {createProbabilityWorkspace} from './probability-workspace.mjs';

const refreshAfter=new Set(['register','importSource','validationSummary','delete','revise','duplicate']);
const changedOperations=new Set(['register','importSource','delete','revise','duplicate','activate','explorerEdit','explorerEditBatch','explorerEditStructure','explorerExtend','explorerBulk','explorerFilter','explorerClean','explorerClearMarks','explorerReplayEdit','explorerOverride']);
const changedDatasetActions=new Set(['select','rename','duplicate','replace','delete']);

export function createManagedDatasetViews({document,request,cloud,onOperationChange,onWorkspaceChange,onWorkspaceName,onSaveState,onReveal=()=>{},onAnalysisChange=()=>{},onAnalysisDismiss=()=>{},resultSurface,getOwner=()=>null,authorize}){
 const operations=createWorkspaceOperationManager(request,{onChange:onOperationChange});
 let applying=false;
 let analyses=[],editingAnalysis=null,activeDataset=null;
 const updateAnalyses=next=>{analyses=next;onAnalysisChange(analyses);};
 const changed=()=>{if(!applying)persistence.changed();};
 const api=createWorkspaceApi({request:async(operation,args,options)=>{
  if(operation==='manageDatasets'&&args.action==='select'){
   resultView?.dismissPlotSetup();
   for(const view of [profile,transform,selector,scatterplot,probabilityWorkspace,...plotSetups.values()])view.willSelect(args.pin);
  }
  if(operation==='transform'&&args.action==='execute'&&!explorer.canSwitch())
   throw new DataError('UNSAVED_EXPLORER_EDIT','Save or discard the current Data Explorer edit before creating a derived dataset.');
  const deletionId=operation==='delete'?args.id:operation==='manageDatasets'&&args.action==='delete'?args.pin.id:null;
  if(deletionId&&resultView?.references(deletionId))
   throw new DataError('DEPENDENT_RESULTS','Remove this dataset’s saved result documents before deleting it.');
  const result=await operations.request(operation,args,options);
  if(operation==='manageDatasets'&&args.action==='deletePreview'&&resultView?.references(args.pin.id))
   return {...result,canDelete:false,blockedBySavedResults:true};
  const deleted=deletionId;
  if(deleted){
   selector.invalidate(deleted);
   updateAnalyses(analyses.filter(({specification})=>specification.datasetPin.datasetId!==deleted));
   analysis.invalidate(deleted);
   if(explorer.getWorkspaceState()?.datasetPin.datasetId===deleted)explorer.adopt(null);
  }
  if(refreshAfter.has(operation)||operation==='transform'&&args.action==='execute'||operation==='manageDatasets'&&['select','delete'].includes(args.action))manager.refresh();
  if(changedOperations.has(operation)||(['doeExperiment','doeDefineFactorial'].includes(operation)&&result?.id)||operation==='validationRevision'&&args.apply&&result?.dataset||
     operation==='transform'&&args.action==='execute'||operation==='manageDatasets'&&changedDatasetActions.has(args.action))changed();
  return result;
 }});
 let resultView;
 // The setup window floats over Results, so close it when its result opens.
 function showResult(id,setupRoot){
  resultSurface.closeSetup(setupRoot);
  resultView.select(id);
  resultSurface.showStacked();
 }
 const profile=createProfileView({document,api,authorize,
  ...(resultSurface?{onResult(...args){
   const id=resultView.record(...args);
   const edited=id&&resultView.completePlotEdit(id);
   // Other profiles stay open: they show their results in the window and are often run in sequence.
   if(id&&!edited&&(args[0].kind===DESCRIPTIVE_STATISTICS||args[4]===REFERENCE_HISTOGRAM))
    showResult(id,document.getElementById('pp-statistical-profile'));
   return id;
  },onOpenResult:id=>resultView.select(id)}:{})});
 if(resultSurface){
  resultView=createResultWorkspaceView({document,api,...resultSurface,changed,getOwner,authorize,renderProfile:profile.renderResult,
   jumpToWorksheetRow({datasetId,version,columnId},row){
    manager.select({id:datasetId,version},'explorer',false,null,()=>explorer.jumpToRow(row-1,columnId));
   },
   async preparePlotEdit(request,id,kind){
    const setup=plotSetups.get(kind);
    if(!setup&&kind!==REFERENCE_HISTOGRAM&&kind!=='profile')throw new Error('No setup is registered for this analysis.');
    const {datasetId,version}=request.source??request;
    const source=await api.metadata({datasetId,version});
    const root=setup?.root??document.getElementById('pp-statistical-profile');
    const action=kind==='profile'&&request.kind==='overview'?root.querySelector('#sp-overview'):undefined;
    return {root,action,open(){
     resultSurface.closeSetup(root);
     if(setup)setup.open(source,request,id);
     else profile.editResult(source,request,id,kind,{docked:true});
    },cancel:setup?.cancel??profile.cancelPlotEdit};
   },
   async editProfile(request,id,kind){
    try{
     const {datasetId,version}=request;
     const source=await api.metadata({datasetId,version});
     if(!resultView.canEdit(id,request))return;
     onReveal(document.getElementById('pp-statistical-profile'));
     profile.editResult(source,request,id,kind);
    }catch(error){
     if(resultView.canEdit(id,request))document.getElementById('pp-command-status').textContent=error.message??'Analysis setup is unavailable.';
    }
   }});
  resultSurface.connect({visible:resultView.visible,changed});
 }
 const scatterplot=createScatterplotView({document,api,onResult(request,data){
  const label=scatterPlotName(request.options);
  const id=resultView?.record(request,data,label+' · '+data.yColumn.name+' vs '+data.xColumn.name,null,SCATTERPLOT);
  if(id)showResult(id,document.getElementById('pp-scatterplot'));
  return id;
 }});
 function plotSetup(method,create){
  const root=document.getElementById('pp-'+method);
  let view,ready=false;
  return {
   root,
   open(dataset,request,id){
    if(!ready)return;
    if(!view){
     view=create({document,api,method,getOptimizerFits:dataset=>resultView?.optimizerFits(dataset)??[],onResult(config,data,title,key){
      const resultId=resultView?.record(config,data,title,key,method);
      if(resultId&&!resultView.completePlotEdit(resultId))showResult(resultId,root);
      return resultId;
     }});
     view.show('ready');
    }
    view.open(dataset,request,id);
   },
   cancel(){view?.willSelect();},
   adopt(dataset){view?.adopt(dataset);},
   willSelect(pin){view?.willSelect(pin);},
   show(state){
    ready=state==='ready';
    if(view)view.show(state);
    else if(root)root.hidden=!ready;
   },
  };
 }
 const plotSetups=new Map([...worksheetPlotSetups].map(([method,create])=>[method,plotSetup(method,create)]));
 const probabilityWorkspace=createProbabilityWorkspace({document,api,authorize,getOwner,...(resultView?{onRecord(request){
  const title=probabilityTitle(request,activeDataset?.columns.find(({id})=>id===request.settings.measure)?.name);
  const id=resultView.record(request,null,title,null,PROBABILITY_DISTRIBUTIONS,probabilityTitle);
  if(id)showResult(id,probabilityWorkspace.root);
  return id;
 }}:{})});
 const transform=createTransformView({document,api});
 const selector=createVariableSelectorView({document,api,canConfirm:()=>applying||editingAnalysis!==null||analyses.length<MAX_SAVED_ANALYSES,
  onCancel:()=>{editingAnalysis=null;onAnalysisDismiss();},onConfirm:(specification,details)=>{
  analysis.confirm(specification,details);
  if(!applying||!analyses.length){
   const entry={id:editingAnalysis??crypto.randomUUID(),label:(details.schemaLabel+' · '+details.datasetName).slice(0,256),specification};
   updateAnalyses(editingAnalysis?analyses.map(current=>current.id===entry.id?entry:current):[...analyses,entry]);
  }
  editingAnalysis=null;changed();onAnalysisDismiss();
 }});
 const analysis=createAnalysisDataView({document,api,onConfigurationChanged:changed,editSelection:specification=>{
  const target=document.getElementById('pp-variable-selector');
  if(target){onReveal(target);target.focus();}
  editingAnalysis=analyses.find(entry=>JSON.stringify(entry.specification)===JSON.stringify(specification))?.id??null;
  return selector.edit(specification);
 }});
 const explorer=createExplorerView({document,api,managed:true,onChanged:()=>manager.refresh(),onConfigurationChanged:changed,
  onDataset:(dataset,options)=>{
   activeDataset=dataset;profile.adopt(dataset,options);transform.adopt(dataset,options);selector.adopt(dataset,options);scatterplot.adopt(dataset);
   probabilityWorkspace.adopt(dataset);
   for(const view of plotSetups.values())view.adopt(dataset);
   suggest(dataset);
  }});
 // A suggested step opens its setup with its own columns, whatever is selected in the worksheet.
 let suggestion=null,suggesting=null,suggestTimer,suggestedFor=null;
 function suggest(dataset){
  const browser=document.defaultView;
  suggesting?.abort();suggesting=null;browser?.clearTimeout(suggestTimer);
  if(!resultSurface?.showSuggestions)return;
  // An edit keeps the current suggestions in place until the new ones are ready.
  if(!dataset||dataset.id!==suggestedFor)resultSurface.showSuggestions(null);
  suggestedFor=dataset?.id??null;
  if(!dataset)return;
  const task=suggesting=new AbortController();
  // Counting waits until the worksheet itself has loaded.
  suggestTimer=browser.setTimeout(async()=>{
   try{
    const counts=new Map();
    for(const {id} of suggestionColumns(dataset.columns)){
     if(task.signal.aborted)return;
     counts.set(id,await api.explorerValues({datasetId:dataset.id,version:dataset.version,columnId:id},{signal:task.signal}));
    }
    if(task.signal.aborted||suggesting!==task)return;
    const steps=suggestSteps(dataset.columns,counts);
    resultSurface.showSuggestions(dataset.name,steps,step=>{
     suggestion={id:step.id,columns:step.columnIds.flatMap(id=>activeDataset?.columns.find(column=>column.id===id)??[])};
    });
   }catch{/* The start screen works without suggestions. */}
  },400);
 }
 const fillSelected=createSelectedColumns(explorer.getSelectedColumns);
 const manager=createDatasetManagerView({document,api,explorer,onReveal,onWorkspaceChange(workspace){onWorkspaceChange?.(workspace);resultView?.datasets(workspace);}});
 const doeDesign=createDoeDesignView({document,api,canCreate:explorer.canSwitch,onDraftChange:changed,onCreated(dataset){
  resultSurface?.closeSetup(document.getElementById('pp-doe-design'));
  manager.select({id:dataset.id,version:dataset.version},'explorer');
 }});
 const doeWorksheetConfig={document,api,canUpdate:explorer.canSwitch,onUpdated(dataset,method){
  manager.select({id:dataset.id,version:dataset.version},method==='doe-experiment'?null:'explorer');
 }};
 const customFactorial=createCustomFactorialView(doeWorksheetConfig),experiment=createExperimentView(doeWorksheetConfig);
 const doeFoldover=createDoeFoldoverView({document,api,canCreate:explorer.canSwitch,onCreated(dataset){
  resultSurface?.closeSetup(document.getElementById('pp-doe-foldover'));
  manager.select({id:dataset.id,version:dataset.version},'explorer');
 }});
 const doeAxial=createDoeFoldoverView({document,api,canCreate:explorer.canSwitch,onCreated(dataset){
  resultSurface?.closeSetup(document.getElementById('pp-doe-axial'));
  manager.select({id:dataset.id,version:dataset.version},'explorer');
 }},true);
 const mixtureDesign=createMixtureDesignView({document,api,canCreate:explorer.canSwitch,onCreated(dataset){
  resultSurface?.closeSetup(document.getElementById('pp-doe-mixture-design'));
  manager.select({id:dataset.id,version:dataset.version},'explorer');
 }});
 const taguchiDesign=createTaguchiDesignView({document,api,canCreate:explorer.canSwitch,onCreated(dataset){
  resultSurface?.closeSetup(document.getElementById('pp-doe-taguchi-design'));
  manager.select({id:dataset.id,version:dataset.version},'explorer');
 }});
 const datasetViews=[profile,transform,selector,analysis,explorer,manager,scatterplot,probabilityWorkspace,doeDesign,customFactorial,experiment,doeFoldover,doeAxial,mixtureDesign,taguchiDesign,...plotSetups.values()];
 const persistence=createWorkspacePersistenceView({
  document,api,cloud,onNameChange:onWorkspaceName,onSaveState,canReplace:explorer.canSwitch,
  setReplacing(replacing){
   for(const id of ['pp-statistical-profile','pp-transformation','pp-variable-selector','pp-analysis-data',
    'pp-explorer','pp-dataset-manager','pyplot-import-wizard','pp-scatterplot','pp-doe-design','pp-doe-define-factorial','pp-doe-experiment','pp-doe-foldover','pp-doe-axial','pp-doe-mixture-design','pp-doe-taguchi-design',probabilityWorkspace.root.id,...Array.from(plotSetups.values(),view=>view.root.id)]){
    const view=document.getElementById(id);
    if(view)view.inert=replacing;
   }
   for(const area of [resultSurface?.root,resultSurface?.tabHost])if(area)area.inert=replacing;
  },
  captureConfiguration:()=>({explorer:explorer.getWorkspaceState(),selector:selector.getConfirmed()??analyses.at(-1)?.specification??null,provider:analysis.getWorkspaceState(),
   ...(analyses.length?{analyses}:{}),...(doeDesign.getDraft()?{doeDraft:doeDesign.getDraft()}:{}),
   ...(resultView?{results:resultView.capture(resultSurface.captureLayout())}:{})}),
  async applyConfiguration(result,current){
   onAnalysisDismiss(false);
   applying=true;
   try{
    await operations.invalidate();
    if(!current())return;
    for(const view of datasetViews)view.show('closed');
    editingAnalysis=null;
    updateAnalyses(result.configuration?.analyses??[]);
    resultView?.restore(null);
    explorer.restoreWorkspaceState(result.configuration?.explorer??null);
    for(const view of datasetViews)view.show('ready');
    const configuration=result.configuration;
    doeDesign.restoreDraft(configuration?.doeDraft);
    await selector.restoreWorkspaceState(configuration?.selector??configuration?.provider?.selection??analyses.at(-1)?.specification);
    if(current()){
     analysis.restoreWorkspaceState(configuration?.provider);
     resultSurface?.restoreLayout(configuration?.results?.layout);
     resultView?.restore(configuration?.results);
     if(result.datasets)resultView?.datasets({datasets:result.datasets});
    }
   }finally{applying=false;}
  }
 });
 return Object.freeze({api,operations,cancelAnalysis:selector.cancel,
  prepareCommand(command){
   const {id,plotType}=command;
   if(plotType||id==='stat.profile')resultView?.dismissPlotSetup();
   if(id==='stat.doe')doeDesign.open(activeDataset);
   else if(id==='stat.doe-define-factorial')customFactorial.open(activeDataset);
   else if(id==='stat.doe-experiment')experiment.open(activeDataset);
   else if(id==='stat.doe-mixture-design')mixtureDesign.open(activeDataset);
   else if(id==='stat.doe-taguchi-design')taguchiDesign.open(activeDataset);
   else if(id==='stat.doe-axial')doeAxial.open(activeDataset);
   else if(id==='stat.doe-foldover')doeFoldover.open(activeDataset);
   else if(id==='graph.probability-distributions'||id==='calc.probability-distributions')probabilityWorkspace.open(activeDataset);
   else if(plotType==='histogram')profile.openGraph(command);
   else if(plotSetups.has(plotType))plotSetups.get(plotType).open(activeDataset);
   else if(plotType)scatterplot.configure(plotType);
   else if(id==='stat.profile')profile.openStat();
   const step=suggestion;suggestion=null;
   if(step?.id===id)fillSelectedColumns(document.getElementById(command.target),step.columns);
   else if(plotType||id==='stat.profile')fillSelected(document.getElementById(command.target));
  },
  newAnalysis(){editingAnalysis=null;return selector.newSelection();},
  editAnalysis(id){
   const entry=analyses.find(item=>item.id===id);
   if(entry){editingAnalysis=id;return selector.edit(entry.specification);}
  },
  selectDataset(id,version){manager.select({id,version},'explorer');},
  renameWorksheet:manager.rename,
  worksheetCommand:explorer.command,
  reviewWorksheetDeletion:manager.reviewWorksheetDeletion,
  canQuickImport:explorer.canSwitch,
  async revealImportedWorksheet(dataset){
   // The dataset manager already refreshes the active sheet after import.
   const target=document.getElementById('pp-explorer');
   onReveal(document.getElementById('pe-scroll'));
   target.focus();
   // A type chosen while typing adds a version after the import. Open that one.
   if(dataset?.version>1)await Promise.race([new Promise(resolve=>setTimeout(resolve,3000)),
    new Promise(resolve=>manager.select({id:dataset.id,version:dataset.version},null,false,null,resolve))]);
  },
  show(state){
  const drained=state==='ready'?undefined:operations.invalidate();
  if(state!=='ready'){editingAnalysis=null;updateAnalyses([]);}
  persistence.show(state);
  resultView?.show(state==='ready');
  if(state!=='ready')resultSurface?.restoreLayout();
  for(const view of datasetViews)view.show(state);
  return drained;
 }});
}
