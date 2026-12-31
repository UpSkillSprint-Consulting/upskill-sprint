// Made-up runs for the saved-result tests. The numbers are not from a model; they only have to pass every check of the contracts.
import {makeRunContext} from '../../../../../pyplot/core/ml/contracts/run-context.mjs';
import {readMLCapabilities} from '../../../../../pyplot/core/ml/contracts/capabilities.mjs';
import {readMLResult} from '../../../../../pyplot/core/ml/contracts/result.mjs';
import {RUNTIME} from '../../../../../pyplot/core/ml/runtime/asset-list.mjs';
import {makeSavedExperiment} from '../../../../../pyplot/core/ml/persistence/saved-experiment.mjs';
import {probeManifest} from '../runtime/ridge-manifest.mjs';

const manifest=readMLCapabilities(probeManifest(RUNTIME)),good=value=>({value,reason:null});
export const GRAPH=Object.freeze({title:'Strength',horizontalLabel:'Actual',verticalLabel:'Predicted',grid:true,legend:false,presetId:'ocean-analytics',overrides:{plotColor:'#f0f1f2',fontSize:18}});
export const LAYOUT=Object.freeze({navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false});
/** A finished run for prepared data: {context, result, experiment}. `n` makes its names unique. */
export function madeRun({config,projection,split,report},n=1,{partial=false}={}){
 const context=makeRunContext({config,projection,split,manifest}),count=config.search.candidates,target=projection.columns.find(column=>column.columnId===config.roles.target).values;
 const trials=Array.from({length:partial?count-1:count},(_,index)=>({id:'trial-'+index,settings:{model:{alpha:.1+index*(99/count)}},folds:split.folds.map((_,fold)=>good(5+index+fold/8)),mean:good(5+index+split.folds.reduce((sum,_,fold)=>sum+fold/8,0)/split.folds.length),seconds:.1}));
 const rows=[...new Set(split.folds.flatMap(fold=>[...fold.check]))].sort((a,b)=>a-b);
 const result=readMLResult({kind:'ml-result',schemaVersion:1,resultId:'result-'+n,revision:1,runId:'run-'+n,state:partial?'partial':'selected',finishedAt:'2026-12-31T10:00:00.000Z',source:config.source,task:config.task,...context.hashes,runtime:context.runtime,rows:context.rows,
  measure:context.measure,trials,trialsPlanned:count,selected:partial?null:'trial-0',features:[],featuresTotal:0,predictions:[{from:'folds',total:rows.length,rows,actual:rows.map(row=>target[row]),predicted:rows.map(row=>target[row]+1)}],finalTest:null,modelId:partial?null:'model-'+n,warnings:[]});
 return {context,result,experiment:makeSavedExperiment({config,projection,split,rowReasons:report.rowReasons,result})};
}
/** Stands in for the session: scores without a model. `asked` lists every final test. `answer` may change or replace the outcome. */
export function fakeSession(answer=outcome=>outcome){
 const asked=[];
 return {asked,holdsML:()=>true,finalTestML(input){
  asked.push(input);const {result,context,ledger}=input,rows=input.testRows;
  return {done:Promise.resolve().then(()=>answer({status:'tested',code:null,message:null,event:{type:'tested',modelId:result.modelId,ledgerEntry:ledger.entries.at(-1).hash,scores:context.measures.map((measure,index)=>({measure,score:good(index+.5)})),predictions:rows}}))};
 }};
}
export const testPredictions=({config,projection,split})=>{const target=projection.columns.find(column=>column.columnId===config.roles.target).values,rows=[...split.holdout.test];return {from:'final-test',total:rows.length,rows,actual:rows.map(row=>target[row]),predicted:rows.map(row=>target[row]-1)};};
/** Local storage in memory, with the same revision rules as the real one: five revisions, and a save must name the newest. */
export function memoryStorage(){
 const projects=new Map();let next=1,broken=null;
 return {projects,break(error){broken=error;},damage(id,place=-1){projects.get(id).at(place).payload=new Blob(['damaged']);},factory:()=>({
  estimate:async()=>({consent:true}),close(){},
  async save({id,name,expectedRevision,payload}){
   if(broken){const error=broken;broken=null;throw error;}
   const key=id??'project-'+next++,list=projects.get(key)??[];
   if((list.at(-1)?.id??null)!==(expectedRevision??null))throw Object.assign(Error('conflict'),{code:'WORKSPACE_REVISION_CONFLICT'});
   list.push({id:'revision-'+next++,name,payload});projects.set(key,list.slice(-5));
   return {workspace:{id:key,name,revision:list.at(-1).id},revision:{id:list.at(-1).id}};
  },
  async history({id}){return projects.get(id).map(item=>({id:item.id})).reverse();},
  async get({id,revision}){
   const list=projects.get(id),found=revision?list?.find(item=>item.id===revision):list?.at(-1);if(!found)throw Object.assign(Error('unknown'),{code:'UNKNOWN_WORKSPACE_REVISION'});
   return {workspace:{id,name:found.name,revision:list.at(-1).id},revision:{id:found.id},payload:found.payload};
  }})};
}
