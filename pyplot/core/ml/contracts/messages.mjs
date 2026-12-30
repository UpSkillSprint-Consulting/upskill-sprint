// Messages between the page and the ML worker. Both sides read every message through this file.
// ML02 showed two things this must handle: a stopped worker can run on for seconds, and an old answer can look valid.
import {flag,hash,id,integer,list,number,oneOf,record,refuse,text} from './base.mjs';
import {capabilityProblems,readMLCapabilities,readRuntime} from './capabilities.mjs';
import {configHash,readMLConfig} from './config.mjs';
import {LIMITS} from './limits.mjs';
import {arraysOf,matchProjection,projectionFingerprint,readMLProjection} from './projection.mjs';
import {readFinalTest,readMLResult,readWarnings} from './result.mjs';
import {matchSplitPlan,readMLSplitPlan,splitFingerprint} from './split-plan.mjs';

export const PROTOCOL=1;
export const STAGES=Object.freeze(['loading','preparing','folds','search','final-fit','finishing']);
export const FAILURES=Object.freeze(['RUNTIME_UNAVAILABLE','ASSET_INVALID','DATA_INVALID','UNSUPPORTED','FIT_FAILED','OUT_OF_MEMORY','TIME_LIMIT','RESULT_TOO_LARGE','INTERNAL']);
/** `epoch` names one worker and one signed-in project. It changes whenever either does. */
const envelope={protocol:oneOf([PROTOCOL]),epoch:integer(1),runId:id};
const pick=(shapes,value,at)=>{
 const type=value?.type;
 if(typeof type!=='string'||!Object.hasOwn(shapes,type))refuse('invalid',`${at} has an unknown type`);
 return shapes[type](value,at);
};
const readHashes=record({config:hash,projection:hash,split:hash});
const requests={
 run:record({...envelope,type:oneOf(['run']),config:readMLConfig,projection:readMLProjection,split:readMLSplitPlan,
  hashes:readHashes,runtime:readRuntime,
  limits:record({seconds:integer(1,LIMITS.seconds),resultBytes:integer(1024,LIMITS.resultBytes)})}),
 /** Scores the held-back rows once. `ledgerEntry` is the saved record that they were opened. */
 'final-test':record({...envelope,type:oneOf(['final-test']),hashes:readHashes,modelId:id,ledgerEntry:hash}),
 cancel:record({...envelope,type:oneOf(['cancel'])}),
 /** Releases a trained model held by the worker. */
 release:record({...envelope,type:oneOf(['release']),modelId:id})
};
const events={
 accepted:record({...envelope,type:oneOf(['accepted']),hashes:readHashes}),
 progress:record({...envelope,type:oneOf(['progress']),stage:oneOf(STAGES),done:integer(0,100000),total:integer(1,100000),warnings:readWarnings}),
 completed:record({...envelope,type:oneOf(['completed']),result:readMLResult}),
 tested:record({...envelope,type:oneOf(['tested']),...readFinalTest}),
 failed:record({...envelope,type:oneOf(['failed']),code:oneOf(FAILURES),message:text(1000),step:(value,at)=>value===null?null:id(value,at)}),
 cancelled:record({...envelope,type:oneOf(['cancelled']),fitsFinished:integer(0,100000)})
};
/**
 * Reads a request and proves that its parts belong together. The worker calls this again on arrival and recalculates
 * every hash, so data changed or lost on the way is refused. `manifest` is the worker's own capability record.
 */
export function readRequest(value,manifest){
 const request=pick(requests,value,'request');
 if(request.type!=='run')return request;
 const {config,projection,split,hashes,runtime}=request,own=readMLCapabilities(manifest);
 if(runtime.id!==own.runtime.id||runtime.version!==own.runtime.version||runtime.assets!==own.runtime.assets)refuse('mismatch','This request was made for another runtime');
 if(configHash(config)!==hashes.config||projectionFingerprint(projection)!==hashes.projection||splitFingerprint(split)!==hashes.split)refuse('mismatch','The request does not match its own hashes');
 matchSplitPlan(split,config,matchProjection(projection,config),hashes.projection);
 const problems=capabilityProblems(config,own,{rows:projection.rowCount});
 if(problems.length)refuse('invalid',`${problems[0].code}: ${problems[0].message}`);
 return request;
}
/** Builds a request from checked parts. */
export function makeRunRequest({epoch,runId,config,projection,split,manifest,limits}){
 const hashes={config:configHash(config),projection:projectionFingerprint(projection),split:splitFingerprint(split)};
 return readRequest({protocol:PROTOCOL,type:'run',epoch,runId,config,projection,split,hashes,runtime:manifest.runtime,limits},manifest);
}
/** The buffers that may be moved to the worker instead of copied. Moving them empties this copy of the request. */
export const transferList=request=>[...arraysOf(request.projection),request.split.holdout.train,request.split.holdout.test,...request.split.folds.flatMap(fold=>[fold.train,fold.check])].map(array=>array.buffer);
export const readEvent=value=>pick(events,value,'event');

/**
 * Follows one run on the page. It accepts events only for this run, in order, and only until the run ends.
 * `accept` returns the event, or null for anything stale, forged, repeated or out of order.
 * `stop` ends the run at once; the page does not wait for the worker to agree.
 */
export function createRunTracker(request){
 let state='sent',stage=-1,done=0,total=0;
 const ended=()=>['completed','tested','failed','cancelled'].includes(state);
 return Object.freeze({
  get state(){return state;},
  stop(){if(ended())return false;state='cancelled';return true;},
  accept(value){
   if(ended()||value?.epoch!==request.epoch||value?.runId!==request.runId)return null;
   let event;try{event=readEvent(value);}catch{return null;}
   if(state==='sent'){
    if(event.type==='failed'){state='failed';return event;}
    if(event.type!=='accepted'||Object.keys(request.hashes).some(key=>event.hashes[key]!==request.hashes[key]))return null;
    state='running';return event;
   }
   if(event.type==='accepted')return null;
   if(event.type==='progress'){
    const next=STAGES.indexOf(event.stage);
    if(event.done>event.total||next<stage||next===stage&&(event.total!==total||event.done<=done))return null;
    stage=next;done=event.done;total=event.total;return event;
   }
   if(event.type==='tested'&&(request.type!=='final-test'||event.modelId!==request.modelId||event.ledgerEntry!==request.ledgerEntry))return null;
   if(event.type==='completed'){
    if(request.type!=='run')return null;
    const {result}=event;
    // A result for other data, or one that claims to have used the held-back rows, is not this run's result.
    if(result.config!==request.hashes.config||result.projection!==request.hashes.projection||result.split!==request.hashes.split||result.runId!==request.runId||result.state==='evaluated')return null;
   }
   state=event.type;return event;
  }
 });
}
