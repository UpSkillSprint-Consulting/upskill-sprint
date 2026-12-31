// The ML Studio operation of the worksheet worker. It looks at the rows, prepares one run, and lets the Data Profiler see training rows only.
// Actions: check (counts before a split exists), prepare (typed columns and a proven split), profile, and release.
import {executionCheckpoint} from '../../analysis-data-projection.mjs';
import {datasetReader} from '../../dataset.mjs';
import {checkFields} from '../../validation-policy.mjs';
import {fingerprint} from '../contracts/base.mjs';
import {readMLConfig} from '../contracts/config.mjs';
import {CELL,matchProjection,readMLRowRules} from '../contracts/projection.mjs';
import {refuseData} from '../data/cells.mjs';
import {chooseRows,projectRows,REASONS} from '../data/worksheet-rows.mjs';
import {planSplit} from '../splits/split-planner.mjs';

/** Prepared runs that are remembered, so that their training rows can be profiled. The oldest is forgotten first. */
export const MAX_PREPARED=3;
const ACTIONS={check:['action','config','rules'],prepare:['action','config','rules','confirm'],profile:['action','handle','request'],release:['action','handle']};
const NO_RULES={kind:'ml-row-rules',schemaVersion:1,duplicates:null},EXAMPLES=5;
/** Names the exact rows that would be removed, so that a "yes" given for one set of rows cannot be used for another. */
const confirmation=(config,rules,{removed})=>fingerprint({contract:'ml-remove-repeats',source:config.source,rules},[removed]);

/** What happened to repeated rows once the split exists. Targets are compared in training rows only. */
function describeRepeats({sets,counts},rows,{holdout},target){
 const place=new Map(Array.from(rows,(row,index)=>[row,index])),held=new Set(holdout.test),learned=new Set(holdout.train),values=target.codes??target.values;
 let crossing=0,differentTargets=0;
 for(const set of sets){
  const used=set.map(row=>place.get(row)).filter(index=>index!==undefined),train=used.filter(index=>learned.has(index));
  if(train.length&&used.some(index=>held.has(index)))crossing++;
  if(new Set(train.map(index=>values[index])).size>1)differentTargets++;
 }
 return {...counts,crossing,differentTargets};
}
export function createMLDataService({registry,analysisData}){
 const prepared=new Map();
 const open=({datasetId,version})=>{const dataset=registry.get(datasetId,version);return {dataset,reader:datasetReader(dataset)};};
 async function look(args,signal,onProgress){
  const config=readMLConfig(args.config),rules=readMLRowRules(args.rules??NO_RULES),checkpoint=executionCheckpoint(signal),sheet=open(config.source);
  await checkpoint(true);
  const chosen=await chooseRows({...sheet,config,rules,checkpoint,onProgress});
  return {...sheet,config,rules,checkpoint,chosen,confirm:chosen.repeats?.removed.length?confirmation(config,rules,chosen.repeats):null};
 }
 const actions={
  async check(args,signal,onProgress){
   const {dataset,chosen:{rows,repeats,excluded},confirm}=await look(args,signal,onProgress);
   return {rowCount:dataset.rowCount,usable:rows.length,excluded,confirm,
    repeats:repeats&&{...repeats.counts,examples:repeats.sets.slice(0,EXAMPLES).map(set=>set.slice(0,EXAMPLES).map(row=>row+1))}};
  },
  async prepare(args,signal,onProgress){
   const {dataset,reader,config,rules,chosen,checkpoint,confirm}=await look(args,signal,onProgress);
   if(confirm!==null&&args.confirm!==confirm)refuseData('ML_DATA_CONFIRM',`${chosen.repeats.removed.length} repeated rows would be removed. Check them and confirm first`);
   const projection=matchProjection(await projectRows({dataset,reader,config,rules,chosen,checkpoint}),config);
   await checkpoint(true);
   const split=planSplit(config,projection);
   await checkpoint(true);
   // The worksheet may have been closed while other work ran.
   registry.get(dataset.id,dataset.version);
   const {train,test}=split.holdout,mask=new Uint8Array(dataset.rowCount),column=id=>projection.columns.find(item=>item.columnId===id);
   for(const index of train)mask[chosen.rows[index]]=1;
   const handle='mld-'+crypto.randomUUID();
   prepared.set(handle,{source:config.source,mask});
   if(prepared.size>MAX_PREPARED)prepared.delete(prepared.keys().next().value);
   return {handle,projection,split,report:{
    rows:{worksheet:dataset.rowCount,used:projection.rowCount,train:train.length,test:test.length,leftOut:projection.rowCount-train.length-test.length},
    folds:split.folds.map(fold=>({train:fold.train.length,check:fold.check.length})),excluded:projection.excluded,
    reasons:REASONS,rowReasons:chosen.reasons,
    repeats:chosen.repeats&&describeRepeats(chosen.repeats,chosen.rows,split,column(config.roles.target)),
    /** Counts for the training rows. The held-back rows are not described before the final test. */
    training:config.roles.predictors.map(({columnId})=>{
     const {flags}=column(columnId),counts={missing:0,invalid:0,limits:0};
     for(const index of train)if(flags[index]===CELL.missing)counts.missing++;else if(flags[index]===CELL.invalid)counts.invalid++;else if(flags[index]!==CELL.value)counts.limits++;
     return {columnId,...counts};
    })}};
  },
  /** Hands a Data Profiler request to PyPlot's own provider, for the training rows and nothing else. Its answer is read page by page as usual. */
  async profile({handle,request},signal,onProgress){
   const plan=prepared.get(handle);
   if(!plan)refuseData('ML_DATA_EXPIRED','This split is no longer open. Prepare it again');
   open(plan.source);
   const pin=request?.selection?.datasetPin;
   if(!request||typeof request!=='object'||Object.hasOwn(request,'rowSelection'))refuseData('ML_DATA_REQUEST','The split decides which rows are described');
   if(pin?.datasetId!==plan.source.datasetId||pin?.version!==plan.source.version)refuseData('ML_DATA_REQUEST','This request is for another worksheet version');
   return analysisData.dispatch({action:'prepare',request:{...request,rowSelection:{mode:'mask',mask:plan.mask}}},signal,onProgress);
  },
  async release({handle}){return {released:prepared.delete(handle)};}
 };
 return async(args,signal,onProgress)=>{
  if(typeof args?.action!=='string'||!Object.hasOwn(ACTIONS,args.action))refuseData('ML_DATA_REQUEST','Choose a supported action');
  checkFields(args,ACTIONS[args.action],'ML_DATA_REQUEST');
  return actions[args.action](args,signal,onProgress);
 };
}
