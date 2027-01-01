// The ML Studio operation of the worksheet worker. It looks at the rows, prepares one run, and lets the Data Profiler see training rows only.
// Actions: check (counts before a split exists), prepare (typed columns and a proven split), identify (hashes for an exact replay), profile, release.
import {executionCheckpoint} from '../../analysis-data-projection.mjs';
import {datasetReader} from '../../dataset.mjs';
import {checkFields} from '../../validation-policy.mjs';
import {fingerprint} from '../contracts/base.mjs';
import {configHash,readMLConfig} from '../contracts/config.mjs';
import {splitFingerprint} from '../contracts/split-plan.mjs';
import {packRows} from '../persistence/row-bits.mjs';
import {rowIdsHash} from '../persistence/saved-experiment.mjs';
import {identityColumns,readFilterColumns,sourceDigest} from '../data/source-identity.mjs';
import {CELL,projectionFingerprint,matchProjection,matchRowRules,readMLRowRules} from '../contracts/projection.mjs';
import {refuseData} from '../data/cells.mjs';
import {chooseRows,projectRows,REASONS} from '../data/worksheet-rows.mjs';
import {planSplit} from '../splits/split-planner.mjs';

/** Prepared runs that are remembered, so that their training rows can be profiled: one for each worksheet. The oldest is forgotten first. */
export const MAX_PREPARED=3;
const ACTIONS={check:['action','config','rules'],prepare:['action','config','rules','confirm'],identify:['action','config','rules'],profile:['action','handle','request'],release:['action','handle']};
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
 /** Counts preparations. The newest published one of a worksheet decides which rows may be described. */
 let clock=0;const published=new Map();
 /** Ends a preparation together with every profile that was made from it, so its training rows can no longer be read. */
 async function retire(handle){
  const plan=prepared.get(handle);
  if(!plan)return false;
  // First the plan: from here on its guard refuses, also for a page that is being read right now.
  prepared.delete(handle);
  for(const child of plan.children)await analysisData.dispatch({action:'release',handle:child});
  return true;
 }
 /** Forgets preparations whose worksheet was deleted or closed. */
 async function sweep(){for(const [handle,{source}] of [...prepared])try{registry.get(source.datasetId,source.version);}catch{await retire(handle);}}
 const open=({datasetId,version})=>{const dataset=registry.get(datasetId,version);return {dataset,reader:datasetReader(dataset)};};
 async function look(args,signal,onProgress){
  const config=readMLConfig(args.config),rules=matchRowRules(readMLRowRules(args.rules??NO_RULES),config),checkpoint=executionCheckpoint(signal),sheet=open(config.source);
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
   const epoch=++clock;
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
   // The training rows of an earlier split may be the held-back rows of this one, so the two are never open together.
   if((published.get(dataset.id)??0)>epoch)refuseData('ML_DATA_REPLACED','A newer split of this worksheet was prepared meanwhile');
   published.set(dataset.id,epoch);
   const older=[...prepared].filter(([,plan])=>plan.source.datasetId===dataset.id).map(([key])=>key);
   prepared.set(handle,Object.freeze({source:config.source,config:configHash(config),split:splitFingerprint(split),epoch,mask,children:new Set()}));
   for(const key of older)await retire(key);
   if(prepared.size>MAX_PREPARED)await retire(prepared.keys().next().value);
   // Stopped or replaced while the older ones were closed: nobody will use this one.
   if(signal?.aborted||!prepared.has(handle)){await retire(handle);refuseData(signal?.aborted?'ABORTED':'ML_DATA_REPLACED',signal?.aborted?'The preparation was stopped':'A newer split of this worksheet was prepared meanwhile');}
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
  /**
   * Who this data is, for an exact replay in Python: hashes, counts and the places of the rows, and no value. It reads the exact worksheet version,
   * chooses the rows again by the same code, and opens no split.
   */
  async identify(args,signal,onProgress){
   const {dataset,reader,config,rules,chosen,checkpoint}=await look(args,signal,onProgress),projection=matchProjection(await projectRows({dataset,reader,config,rules,chosen,checkpoint}),config);
   const columns=identityColumns(config,rules,dataset.rowFilter),filterColumns=await readFilterColumns({dataset,reader,checkpoint}),digest=await sourceDigest({dataset,reader,columnIds:columns,filterColumns,checkpoint}),at=test=>packRows(Array.from(chosen.reasons.keys()).filter(row=>test(chosen.reasons[row])),dataset.rowCount);
   registry.get(dataset.id,dataset.version);
   return {kind:'ml-source-identity',schemaVersion:1,source:{...config.source},config:configHash(config),rules:fingerprint(rules),projection:projectionFingerprint(projection),rowIds:rowIdsHash(projection.source,projection.rowIds),filter:projection.filter,
    rowCount:dataset.rowCount,used:at(reason=>!reason),hidden:at(reason=>reason===1),excluded:projection.excluded,repeats:projection.repeats,columns,filterColumns,digest};
  },
  /** Hands a Data Profiler request to PyPlot's own provider, for the training rows and nothing else. Its answer is read page by page as usual. */
  async profile({handle,request},signal,onProgress){
   const plan=prepared.get(handle);
   if(!plan)refuseData('ML_DATA_EXPIRED','This split is no longer open. Prepare it again');
   try{open(plan.source);}catch(error){await retire(handle);throw error;}
   const pin=request?.selection?.datasetPin;
   if(!request||typeof request!=='object'||Object.hasOwn(request,'rowSelection'))refuseData('ML_DATA_REQUEST','The split decides which rows are described');
   if(pin?.datasetId!==plan.source.datasetId||pin?.version!==plan.source.version)refuseData('ML_DATA_REQUEST','This request is for another worksheet version');
   // The profile belongs to exactly this plan: its worksheet version, configuration, split and turn. A plan is never changed or reused.
   const guard=()=>{if(prepared.get(handle)!==plan)refuseData('STALE_PROVIDER_HANDLE','The split of this profile is no longer open. Prepare it again.');};
   const profile=await analysisData.dispatch({action:'prepare',request:{...request,rowSelection:{mode:'mask',mask:plan.mask}}},signal,onProgress,guard);
   if(!profile.handle)return profile;
   if(signal?.aborted||prepared.get(handle)!==plan){await analysisData.dispatch({action:'release',handle:profile.handle});if(signal?.aborted)refuseData('ABORTED','The profile was stopped');guard();}
   plan.children.add(profile.handle);
   return profile;
  },
  async release({handle}){return {released:await retire(handle)};}
 };
 return async(args,signal,onProgress)=>{
  if(typeof args?.action!=='string'||!Object.hasOwn(ACTIONS,args.action))refuseData('ML_DATA_REQUEST','Choose a supported action');
  checkFields(args,ACTIONS[args.action],'ML_DATA_REQUEST');
  // A profile says itself that its worksheet is gone.
  if(args.action!=='profile')await sweep();
  return actions[args.action](args,signal,onProgress);
 };
}
