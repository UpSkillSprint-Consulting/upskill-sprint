// Messages between the page and the ML worker. Both sides read every message through this file.
// ML02 showed two things this must handle: a stopped worker can run on for seconds, and an old answer can look valid.
import {checkBytes,hash,id,integer,nullable,oneOf,record,refuse,storedBytes,text} from './base.mjs';
import {checkCapabilities,readMLCapabilities,readRuntime,sameRuntime} from './capabilities.mjs';
import {configHash,readMLConfig} from './config.mjs';
import {openEntry} from './ledger.mjs';
import {LIMITS} from './limits.mjs';
import {arraysOf,blanksIn,matchProjection,projectionFingerprint,readMLProjection} from './projection.mjs';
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
const readLimits=record({seconds:integer(1,LIMITS.seconds),resultBytes:integer(1024,LIMITS.resultBytes)});
const requests={
 run:record({...envelope,type:oneOf(['run']),config:readMLConfig,projection:readMLProjection,split:readMLSplitPlan,hashes:readHashes,runtime:readRuntime,limits:readLimits}),
 /** Scores the held-back rows once. `ledgerEntry` is the saved record that they were opened. */
 'final-test':record({...envelope,type:oneOf(['final-test']),hashes:readHashes,runtime:readRuntime,modelId:id,ledgerEntry:hash,limits:readLimits}),
 cancel:record({...envelope,type:oneOf(['cancel'])}),
 /** Releases a trained model held by the worker. */
 release:record({...envelope,type:oneOf(['release']),modelId:id})
};
/** A run that ends early may hand back what it finished, as a "partial" result with no chosen model. */
const partial=nullable(readMLResult);
const events={
 accepted:record({...envelope,type:oneOf(['accepted']),hashes:readHashes}),
 progress:record({...envelope,type:oneOf(['progress']),stage:oneOf(STAGES),done:integer(0,100000),total:integer(1,100000),warnings:readWarnings}),
 completed:record({...envelope,type:oneOf(['completed']),result:readMLResult}),
 tested:record({...envelope,type:oneOf(['tested']),...readFinalTest}),
 failed:record({...envelope,type:oneOf(['failed']),code:oneOf(FAILURES),message:text(1000),step:nullable(id),result:partial}),
 cancelled:record({...envelope,type:oneOf(['cancelled']),fitsFinished:integer(0,100000),result:partial})
};
/**
 * Reads a request and proves that its parts belong together. The worker calls this again on arrival and recalculates
 * every hash, so data changed or lost on the way is refused. `manifest` is the worker's own capability record.
 */
export function readRequest(value,manifest){
 checkBytes(value,value?.type==='run'?LIMITS.requestBytes:LIMITS.configBytes,'The request');
 const request=pick(requests,value,'request');
 if(!['run','final-test'].includes(request.type))return request;
 const own=readMLCapabilities(manifest);
 if(!sameRuntime(request.runtime,own.runtime))refuse('mismatch','This request was made for another runtime or package version');
 if(request.type==='final-test')return request;
 const {config,projection,split,hashes,limits}=request;
 if(configHash(config)!==hashes.config||projectionFingerprint(projection)!==hashes.projection||splitFingerprint(split)!==hashes.split)refuse('mismatch','The request does not match its own hashes');
 if(limits.seconds>config.budget.seconds)refuse('limit',`This run asks for more than the ${config.budget.seconds} seconds that were agreed`);
 matchSplitPlan(split,config,matchProjection(projection,config),hashes.projection);
 const {problems}=checkCapabilities(config,own,{rows:projection.rowCount,blanks:blanksIn(projection,config)});
 if(problems.length)refuse('invalid',`${problems[0].code}: ${problems[0].message}`);
 return request;
}
/** Builds a run request from checked parts. */
export function makeRunRequest({epoch,runId,config,projection,split,manifest,limits}){
 const hashes={config:configHash(config),projection:projectionFingerprint(projection),split:splitFingerprint(split)};
 return readRequest({protocol:PROTOCOL,type:'run',epoch,runId,config,projection,split,hashes,runtime:manifest.runtime,limits},manifest);
}
/** Builds the request for a final test. It works only while that test is open in the saved ledger, for this chosen model and these rows. */
export function makeFinalTestRequest({epoch,runId,result,context,ledger,manifest,limits}){
 const chosen=readMLResult(result),opened=openEntry(ledger);
 if(chosen.state!=='selected')refuse('state','Only a chosen model can take the final test');
 if(!opened||opened.modelId!==chosen.modelId||opened.testRows!==context.testRows||opened.config!==chosen.config||opened.split!==chosen.split||opened.source.version!==chosen.source.version)refuse('state','No final test is open for this model');
 if(['config','projection','split'].some(key=>chosen[key]!==context.hashes[key]))refuse('mismatch','This result belongs to another run');
 context.checkResult(chosen,{runId:chosen.runId,resultBytes:LIMITS.resultBytes,complete:true});
 return readRequest({protocol:PROTOCOL,type:'final-test',epoch,runId,hashes:context.hashes,runtime:context.runtime,modelId:chosen.modelId,ledgerEntry:opened.hash,limits},manifest);
}
/** The buffers that may be moved to the worker instead of copied. Moving them empties this copy of the request. */
export const transferList=request=>[...arraysOf(request.projection),request.split.holdout.train,request.split.holdout.test,...request.split.folds.flatMap(fold=>[fold.train,fold.check])].map(array=>array.buffer);
export function readEvent(value){
 checkBytes(value,LIMITS.resultBytes+LIMITS.configBytes,'The message');
 return pick(events,value,'event');
}

/**
 * Follows one run on the page. It accepts events only for this run, in order, and only until the run ends.
 * `accept` returns the event, or null for anything stale, forged, repeated, out of order or not what was asked for.
 * After a null, `refusal` says why. The run stays open, so the page needs its own time limit; ML04 owns that.
 * `stop` ends the run at once; the page does not wait for the worker to agree.
 */
export function createRunTracker(request,context){
 if(!['run','final-test'].includes(request.type)||Object.keys(request.hashes).some(key=>request.hashes[key]!==context?.hashes?.[key]))refuse('mismatch','This context belongs to another run');
 // Copied now, because the caller may go on to change or move the request.
 const {type,epoch,runId}=request,modelId=request.modelId,ledgerEntry=request.ledgerEntry,resultBytes=request.limits.resultBytes;
 let state='sent',stage=-1,done=0,total=0,refusal=null;
 const ended=()=>['completed','tested','failed','cancelled'].includes(state),no=why=>{refusal=why;return null;};
 return Object.freeze({
  get state(){return state;},
  get refusal(){return refusal;},
  stop(){if(ended())return false;state='cancelled';return true;},
  accept(value){
   if(ended())return no('The run has already ended');
   if(value?.epoch!==epoch||value?.runId!==runId)return no('The message belongs to another run');
   let event;
   try{
    event=readEvent(value);
    if(event.type==='completed'){if(type!=='run')return no('This run cannot choose a model');context.checkResult(event.result,{runId,resultBytes,complete:true});}
    if(event.type==='tested'){
     // A run that chooses a model has neither name, so it can never match.
     if(event.modelId!==modelId||event.ledgerEntry!==ledgerEntry)return no('The scores are not from this final test');
     context.checkFinalTest(event);
     if(storedBytes(event)>resultBytes)return no('The answer is larger than requested');
    }
    if((event.type==='failed'||event.type==='cancelled')&&event.result!==null){if(type!=='run')return no('A final test has no partial result');context.checkResult(event.result,{runId,resultBytes,complete:false});}
   }catch(error){return no(error.message);}
   if(state==='sent'){
    if(event.type==='failed'&&event.result===null){state='failed';return event;}
    if(event.type!=='accepted'||Object.keys(context.hashes).some(key=>event.hashes[key]!==context.hashes[key]))return no('The worker has not accepted this run');
    state='running';return event;
   }
   if(event.type==='accepted')return no('The run was already accepted');
   if(event.type==='progress'){
    const next=STAGES.indexOf(event.stage);
    if(event.done>event.total||next<stage||next===stage&&(event.total!==total||event.done<=done))return no('The progress is out of order');
    stage=next;done=event.done;total=event.total;return event;
   }
   state=event.type;return event;
  }
 });
}
