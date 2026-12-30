// Runs the real page side and the real worker side of an ML job against each other in Node. Only Python is replaced, by stored answers.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test,{after} from 'node:test';
import {DataError} from '../pyplot/core/data-error.mjs';
import {readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '../pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '../pyplot/core/ml/contracts/split-plan.mjs';
import {CORE,BUNDLE,RUNTIME} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {BUDGETS,fitsNeeded,mostColumns,tableBytes,timeLeft} from '../pyplot/core/ml/runtime/budgets.mjs';
import {MLJobLane} from '../pyplot/core/ml/runtime/job-lane.mjs';
import {RuntimeFault,startPython} from '../pyplot/core/ml/runtime/python-runtime.mjs';
import {failureOf,serveRuntime} from '../pyplot/core/ml/runtime/worker-host.mjs';
import {WorkspaceSession} from '../pyplot/core/session.mjs';
import {probeManifest} from './fixtures/pyplot-reference/ml/runtime/ridge-manifest.mjs';
import {makeSetup,SOURCE} from './fixtures/pyplot-reference/ml/runtime/setup.mjs';

const fixture=JSON.parse(await readFile(new URL('./fixtures/pyplot-reference/ml/runtime/ridge-probe.json',import.meta.url),'utf8'));
const manifest=readMLCapabilities(probeManifest(RUNTIME)),setup=options=>makeSetup(fixture,options),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async check=>{for(let tries=0;tries<800;tries++){if(check())return;await wait(5);}assert.fail('Nothing happened in time');};
const score=value=>({value,reason:null});

/** Gives the stored answers of ordinary Python, so every contract check on the page is a real one. `faults` change its behaviour. */
function storedEngine(faults={}){
 return {manifest,sources:[],
  openRun({request,epoch}){
   faults.opened?.(request);const trials=[],n=request.projection.rowCount;let saved=null;
   const base=extra=>({kind:'ml-result',schemaVersion:1,resultId:request.runId,revision:1,runId:request.runId,state:'partial',finishedAt:'2026-12-30T12:00:00.000Z',source:SOURCE,task:'regression',...request.hashes,runtime:RUNTIME,
    rows:{train:fixture.split.train.length,test:n-fixture.split.train.length,leftOut:0},measure:{id:'rmse',better:'lower'},trials:[...trials],trialsPlanned:4,selected:null,features:[],featuresTotal:0,predictions:[],finalTest:null,modelId:null,warnings:[],...extra});
   return {model:{destroy(){faults.destroyed?.(request.runId);}},
    async *steps(){
     yield {stage:'preparing',done:0,total:1,warnings:[]};
     for(const [index,item] of fixture.trials.entries())for(const fold of item.folds.keys()){
      await faults.fit?.({index,fold,request});
      if(fold===3){trials.push({id:'trial-'+(index+1),settings:{model:{alpha:item.alpha}},folds:item.folds.map(score),mean:score(item.mean),seconds:0});saved=base();}
      yield {stage:'folds',done:index*4+fold+1,total:16,warnings:[]};
     }
     yield {stage:'final-fit',done:1,total:1,warnings:[]};
    },
    checkpoint:()=>saved,close(){faults.closed?.(request.runId);},
    finish(){
     const rows=fixture.split.train,result=base({state:'selected',selected:'trial-3',modelId:`model-${epoch}-${request.runId}`,predictions:[{from:'folds',total:rows.length,rows,actual:rows.map(row=>fixture.columns.strength[row]),predicted:fixture.foldPredictions}]});
     faults.finish?.(result);return result;
    }};
  },
  openFinalTest({request}){
   const rows=fixture.split.test;
   return {*steps(){yield {stage:'finishing',done:1,total:1,warnings:[]};},
    finish:()=>({modelId:request.modelId,ledgerEntry:request.ledgerEntry,scores:['rmse','mae','r2'].map(measure=>({measure,score:score(fixture.finalTest[measure])})),predictions:{from:'final-test',total:rows.length,rows,actual:rows.map(row=>fixture.columns.strength[row]),predicted:fixture.finalTest.predicted}})};
  }};
}
/** A browser in miniature: messages are copied, and a lock is free again only when its worker is really gone. */
function browser({engine=storedEngine(),heapBytes=1e8,start,lingerMs=0,budgets={}}={}){
 const locks=new Map(),workers=[],state={workers,live:0,most:0,messages:[]};
 state.create=name=>{
  let gone=false,release=()=>{};
  const worker={name,onmessage:null,onerror:null,ended:false,
   postMessage(data,transfer=[]){state.messages.push(data?.type);const copy=structuredClone(data,{transfer});setTimeout(()=>{if(!gone)scope.onmessage?.({data:copy});},0);},
   terminate(){worker.ended=true;setTimeout(()=>{gone=true;release();},lingerMs);}};
  const scope={name,location:{href:'https://example.test/pyplot/core/ml/runtime/x.worker.mjs'},onmessage:null,
   postMessage(data){const copy=structuredClone(data);if(copy.private)state.messages.push(copy.private);setTimeout(()=>worker.onmessage?.({data:copy}),0);},
   navigator:{locks:{request(key,{signal},hold){return new Promise((resolve,reject)=>{
    const before=locks.get(key)??Promise.resolve();let free;locks.set(key,before.then(()=>new Promise(done=>{free=done;})));
    signal?.addEventListener('abort',()=>reject(Error('aborted')));
    before.then(()=>{if(gone||signal?.aborted){free?.();return;}release=()=>{state.live--;free();};state.live++;state.most=Math.max(state.most,state.live);hold();});
   });}}}};
  worker.scope=scope;workers.push(worker);
  serveRuntime({engine,scope,budgets:{...BUDGETS,...budgets},start:start??(async({onFile})=>{onFile(1,300);onFile(2,300);onFile(150,300);await wait(1);onFile(300,300);return {python:{},heapBytes};})});
  return worker;
 };
 return state;
}
/** Idle workers keep a timer, so everything is closed at the end. */
const open=[];after(()=>{for(const item of open){item.close?.();item.dispose?.();}});
function lane(options={}){
 const page=browser(options),changes=[];
 page.lane=new MLJobLane({manifest,createWorker:page.create,onChange:job=>changes.push(`${job.id} ${job.state} ${job.stage??''}${job.stage==='loading'?' '+job.progress.done:''}`.trim()),budgets:{...BUDGETS,stopGraceMs:60,...options.budgets}});
 open.push(page.lane);page.changes=changes;return page;
}
const code=expected=>error=>error instanceof DataError&&error.code===expected||assert.fail(`${error.code}: ${error.message}`);
const openLedger=(job,input,modelId)=>openFinalTest(emptyLedger(),{at:'2026-12-30T12:01:00.000Z',source:SOURCE,config:job.context.hashes.config,split:splitFingerprint(input.split),testRows:job.context.testRows,modelId,confirmed:'unused'});

test('a job runs from checked data to a final test, and the model can be scored only once',async()=>{
 const page=lane(),input=setup(),job=page.lane.run(input);assert.equal(job.state,'starting');
 const outcome=await job.done;assert.deepEqual([outcome.status,outcome.result.state,outcome.result.selected],['completed','selected','trial-3']);
 assert.deepEqual([job.state,page.lane.busy,page.lane.heapBytes,page.workers.length],['ended',false,1e8,1]);assert.ok(page.lane.holds(outcome.result.modelId));
 assert.ok(page.changes.includes('probe-run running folds'));assert.deepEqual(page.changes.filter(text=>/loading/.test(text)),[0,50,99].map(done=>'probe-run starting loading '+done));
 const ledger=openLedger(job,input,outcome.result.modelId),ask=runId=>page.lane.finalTest({runId,result:outcome.result,context:job.context,ledger,limits:input.limits}).done;
 const tested=await ask('final');assert.equal(tested.status,'tested');assert.equal(tested.event.scores[0].score.value,fixture.finalTest.rmse);
 const again=await ask('final-again');assert.deepEqual([again.status,again.code],['failed','DATA_INVALID']);assert.match(again.message,/already scored/);
 // One note of finished work for each combination, and no empty ones.
 assert.equal(page.messages.filter(type=>type==='checkpoint').length,4);
 // A refused final test does not cost the worker or the model.
 assert.ok(page.lane.holds(outcome.result.modelId));assert.equal(page.workers.length,1);
});
test('jobs wait in order, one worker serves them, and the queue has a limit',async()=>{
 const page=lane(),order=[],jobs=['a','b','c','d'].map(runId=>page.lane.run(setup({runId})));
 assert.throws(()=>page.lane.run(setup({runId:'e'})),code('ML_QUEUE_FULL'));assert.throws(()=>page.lane.run(setup({runId:'b'})),code('ML_QUEUE_FULL'));
 assert.equal(page.lane.waiting,3);assert.equal(jobs[2].cancel(),true);assert.equal(jobs[2].cancel(),false);
 assert.throws(()=>page.lane.run(setup({runId:'b'})),code('ML_RUN_DUPLICATE'));assert.throws(()=>page.lane.run(setup({runId:'a'})),code('ML_RUN_DUPLICATE'));
 const results=await Promise.all(jobs.map(job=>job.done.then(outcome=>{order.push(job.id);return outcome.status;})));
 assert.deepEqual(results,['completed','completed','cancelled','completed']);assert.deepEqual(order,['c','a','b','d']);assert.equal(page.workers.length,1);
});
test('a waiting job keeps the data it was given',async()=>{
 const seen=[],page=lane({engine:storedEngine({opened:request=>seen.push(request.projection.columns[0].values[0])})}),first=page.lane.run(setup({runId:'a'}));
 const input=setup({runId:'b'}),before=input.projection.columns[0].values[0],second=page.lane.run(input);input.projection.columns[0].values[0]=-1;
 assert.equal((await first.done).status,'completed');assert.equal((await second.done).status,'completed');assert.deepEqual(seen,[before,before]);assert.equal(input.projection.columns[0].values.length,480);
});
test('a job that is too large, or not allowed, never reaches a worker',()=>{
 const page=lane({budgets:{tableBytes:480*8*8-1}});
 assert.throws(()=>page.lane.run(setup()),error=>code('ML_TOO_LARGE')(error)&&/Use fewer rows/.test(error.message));
 const input=setup();assert.equal(mostColumns(input.config,input.projection),8);assert.equal(tableBytes(input.config,input.projection),480*8*8);assert.equal(fitsNeeded(input.config),17);
 assert.throws(()=>lane().lane.run({...setup(),limits:{seconds:121,resultBytes:2e6}}),code('ML_CONTRACT_LIMIT'));
 assert.equal(page.workers.length,0);assert.throws(()=>new MLJobLane({manifest}),code('ML_LANE_INVALID'));
});
test('a polite stop keeps the worker and the finished work',async()=>{
 const closed=[],page=lane({engine:storedEngine({fit:({request})=>request.runId==='slow'&&wait(15),closed:id=>closed.push(id)})}),job=page.lane.run(setup({runId:'slow'}));
 await until(()=>job.progress?.stage==='folds'&&job.progress.done===5);const left=job.timeLeft;assert.ok(left.low<left.high);
 assert.equal(job.cancel(),true);assert.equal(job.state,'stopping');assert.equal(job.cancel(),false);assert.equal(job.timeLeft,null);
 const outcome=await job.done;assert.deepEqual([outcome.status,outcome.result.state,outcome.result.trials.length],['cancelled','partial',1]);assert.deepEqual(closed,['slow']);
 assert.ok(outcome.event.fitsFinished>=5&&outcome.event.fitsFinished<=7,`${outcome.event.fitsFinished} fits`);
 assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.equal(page.workers.length,1);assert.equal(job.cancel(),false);
});
test('a worker that does not stop is ended, its finished work is kept, and the next one waits until it is gone',async()=>{
 const page=lane({lingerMs:80,engine:storedEngine({fit:({request,index})=>request.runId==='stuck'&&index===1&&new Promise(()=>{})})}),job=page.lane.run(setup({runId:'stuck'}));
 await until(()=>job.progress?.done===4);await wait(20);job.cancel();const outcome=await job.done;
 assert.deepEqual([outcome.status,outcome.code,outcome.result.trials.length],['cancelled',null,1]);assert.ok(page.workers[0].ended);
 assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.deepEqual([page.workers.length,page.most],[2,1]);
 // Anything the ended worker still sends is ignored.
 assert.equal(page.workers[0].onmessage,null);
});
test('if the last worker never ends, the next job is refused instead of sharing memory with it',async()=>{
 const page=lane({lingerMs:3000,budgets:{replaceMs:50},engine:storedEngine({fit:({request})=>request.runId==='stuck'&&new Promise(()=>{})})}),job=page.lane.run(setup({runId:'stuck'}));
 await until(()=>job.state==='running');job.cancel();await job.done;
 const next=await page.lane.run(setup({runId:'next'})).done;assert.equal(next.code,'RUNTIME_UNAVAILABLE');assert.match(next.message,/reload the page/);assert.equal(page.most,1);
});
test('time limits hold in the worker between fits, and on the page during one',async()=>{
 const polite=lane({engine:storedEngine({fit:()=>wait(90)})}),slow=await polite.lane.run(setup({seconds:1})).done;
 assert.deepEqual([slow.status,slow.code,polite.workers[0].ended],['failed','TIME_LIMIT',false]);assert.ok(slow.result.trials.length>=1);
 const stuck=lane({engine:storedEngine({fit:({index})=>index===1&&new Promise(()=>{})})}),ended=await stuck.lane.run(setup({seconds:1})).done;
 assert.deepEqual([ended.code,ended.result.trials.length,stuck.workers[0].ended],['TIME_LIMIT',1,true]);
 const dead=lane({budgets:{startSeconds:.05},start:()=>new Promise(()=>{})}),never=await dead.lane.run(setup()).done;
 assert.deepEqual([never.code,never.result,dead.workers[0].ended],['RUNTIME_UNAVAILABLE',null,true]);assert.match(never.message,/too long to start/);
});
test('an answer that does not match ends the worker, and nothing from it is kept',async()=>{
 for(const change of [result=>{result.predictions[0].actual[0]+=1;},result=>{result.selected='trial-4';},result=>{result.runId='other';},result=>{result.trials.pop();}]){
  const page=lane({engine:storedEngine({finish:change})}),outcome=await page.lane.run(setup()).done;
  assert.deepEqual([outcome.status,outcome.code,outcome.result,page.workers[0].ended],['failed','INTERNAL',null,true]);assert.match(outcome.message,/does not match the job/);
 }
});
test('messages from another worker, another job or nowhere are ignored',async()=>{
 const page=lane({engine:storedEngine({fit:()=>wait(3)})}),job=page.lane.run(setup());await until(()=>job.state==='running');
 const send=data=>page.workers[0].onmessage({data}),epoch=page.lane.epoch,failed={protocol:1,type:'failed',code:'INTERNAL',message:'x',step:null,result:null};
 for(const data of [null,'text',{...failed,epoch:epoch-1,runId:'probe-run'},{...failed,epoch,runId:'other'},{private:'status',epoch:epoch+1,heapBytes:5},{private:'status',epoch,heapBytes:-1},{private:'status',epoch,heapBytes:1.5},{private:'checkpoint',epoch,runId:'other',result:{}}])send(data);
 assert.equal(page.lane.heapBytes,0);assert.equal((await job.done).status,'completed');
 send({...failed,epoch,runId:'probe-run'});assert.ok(!page.workers[0].ended,'A late message after the job is ignored');
 // Each worker gets a number that no other worker on the page has had.
 const other=lane();await other.lane.run(setup()).done;assert.ok(other.lane.epoch>epoch);
});
test('after a fatal failure the worker is replaced, and after an ordinary one it is kept',async()=>{
 for(const [error,expected,workers] of [[new RangeError('Out of memory'),'OUT_OF_MEMORY',2],[Object.assign(Error('ValueError: x'),{name:'PythonError'}),'FIT_FAILED',1]]){
  const page=lane({engine:storedEngine({fit:({request,index})=>{if(request.runId==='bad'&&index===1)throw error;}})}),outcome=await page.lane.run(setup({runId:'bad'})).done;
  assert.deepEqual([outcome.code,outcome.result.trials.length],[expected,1]);assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.equal(page.workers.length,workers);
 }
});
test('a stop while Python is starting never opens the data',async()=>{
 const opened=[],page=lane({budgets:{stopGraceMs:2000},engine:storedEngine({opened:()=>opened.push(1)}),start:async()=>{await wait(60);return {python:{},heapBytes:1};}}),job=page.lane.run(setup());
 await until(()=>job.stage==='loading');job.cancel();const outcome=await job.done;assert.deepEqual([outcome.status,outcome.event.fitsFinished,outcome.result,page.workers[0].ended],['cancelled',0,null,false]);assert.deepEqual(opened,[]);
});
test('work salvaged from an ended worker is checked first',async()=>{
 for(const [spoil,kept] of [[result=>result,1],[result=>({...result,runId:'other'}),null],[()=>({}),null]]){
  const page=lane({engine:storedEngine({fit:({index})=>index===1&&new Promise(()=>{})})}),job=page.lane.run(setup());
  await until(()=>job.progress?.done===4);await wait(20);
  let note=null;const worker=page.workers[0],original=worker.onmessage;worker.onmessage=original;
  // The last note replaces the one before it.
  const good=page.changes.length&&await captured(page);note=spoil(good);original({data:{private:'checkpoint',epoch:page.lane.epoch,runId:job.id,result:note}});
  worker.onerror({preventDefault(){}});const outcome=await job.done;assert.equal(outcome.code,'INTERNAL');assert.match(outcome.message,/run out of memory/);assert.equal(outcome.result?.trials.length??null,kept);
 }
 async function captured(page){const twin=lane({engine:storedEngine({fit:({index})=>index===1&&new Promise(()=>{})})}),job=twin.lane.run(setup());await until(()=>job.progress?.done===4);await wait(20);job.cancel();const {result}=await job.done;assert.ok(page);return structuredClone(result);}
});
test('memory is freed by a new worker, and models go with it',async()=>{
 const destroyed=[],page=lane({heapBytes:6e8,engine:storedEngine({destroyed:id=>destroyed.push(id)})}),input=setup({runId:'a'}),job=page.lane.run(input),{result}=await job.done;
 assert.ok(page.lane.holds(result.modelId));
 // A final test needs the model, so it never causes a change of worker.
 assert.equal((await page.lane.finalTest({runId:'t',result,context:job.context,ledger:openLedger(job,input,result.modelId),limits:input.limits}).done).status,'tested');assert.equal(page.workers.length,1);
 await page.lane.run(setup({runId:'b'})).done;
 assert.equal(page.workers.length,2,'The reserved memory was over the limit');assert.ok(!page.lane.holds(result.modelId));
 assert.throws(()=>page.lane.finalTest({runId:'f',result,context:job.context,ledger:openLedger(job,input,result.modelId),limits:input.limits}),code('ML_MODEL_LOST'));
 // A model limit, and letting go of one model by name.
 const few=lane({engine:storedEngine({destroyed:id=>destroyed.push(id)}),budgets:{models:2}}),models=[];for(const runId of ['x','y','z'])models.push((await few.lane.run(setup({runId})).done).result.modelId);
 assert.deepEqual(models.map(id=>few.lane.holds(id)),[false,true,true]);assert.deepEqual(destroyed,['x']);few.lane.release(models[1]);few.lane.release(models[1]);await wait(20);
 assert.deepEqual(destroyed,['x','y']);assert.equal(few.messages.filter(type=>type==='release').length,1);
});
test('a final test whose model is lost while it waits fails without reaching a worker',async()=>{
 const page=lane({heapBytes:6e8,engine:storedEngine({fit:()=>wait(2)})}),input=setup({runId:'a'}),job=page.lane.run(input),{result}=await job.done;
 const next=page.lane.run(setup({runId:'b'}));assert.equal(page.workers.length,2);assert.ok(next);
 assert.throws(()=>page.lane.finalTest({runId:'f',result,context:job.context,ledger:openLedger(job,input,result.modelId),limits:input.limits}),code('ML_MODEL_LOST'));
 const later=lane({engine:storedEngine({fit:({request})=>request.runId==='stuck'&&new Promise(()=>{})})}),one=setup({runId:'one'}),done=later.lane.run(one),{result:model}=await done.done;
 const stuck=later.lane.run(setup({runId:'stuck'})),final=later.lane.finalTest({runId:'f',result:model,context:done.context,ledger:openLedger(done,one,model.modelId),limits:one.limits});
 await until(()=>stuck.state==='running');stuck.cancel();await stuck.done;const lost=await final.done;assert.deepEqual([lost.status,lost.code],['failed','ML_MODEL_LOST']);
});
test('an unused worker is ended after a while, unless it holds a model or has work',async()=>{
 const next=lane({budgets:{idleMs:20},engine:storedEngine({fit:({request})=>{if(request.runId==='a')throw Object.assign(Error('ValueError: x'),{name:'PythonError'});return wait(5);}})});
 next.lane.run(setup({runId:'a'}));assert.equal((await next.lane.run(setup({runId:'b'})).done).status,'completed');assert.equal(next.workers.length,1);
 const idle=lane({budgets:{idleMs:20},engine:storedEngine({fit:()=>{throw Object.assign(Error('ValueError: bad fit'),{name:'PythonError'});}})}),outcome=await idle.lane.run(setup()).done;
 assert.deepEqual([outcome.code,outcome.message],['FIT_FAILED','ValueError: bad fit']);assert.equal(idle.workers[0].ended,false);await wait(50);assert.equal(idle.workers[0].ended,true);
 const holding=lane({budgets:{idleMs:20}}),{result}=await holding.lane.run(setup()).done;await wait(50);assert.equal(holding.workers[0].ended,false);
 holding.lane.release(result.modelId);await wait(50);assert.equal(holding.workers[0].ended,true);
});
test('closing drops every job and every result, and a closed lane stays closed',async()=>{
 const page=lane({engine:storedEngine({fit:()=>wait(5)})}),running=page.lane.run(setup({runId:'a'})),waiting=page.lane.run(setup({runId:'b'}));
 await until(()=>running.progress?.done>=5);page.lane.clear();
 for(const job of [running,waiting])assert.deepEqual(await job.done.then(({status,code:reason,result})=>[status,reason,result]),['cancelled','ML_LANE_CLOSED',null]);
 assert.equal(page.workers.length,1);assert.ok(page.workers[0].ended);
 assert.equal((await page.lane.run(setup({runId:'c'})).done).status,'completed');
 // A display that cancels jobs while they are being dropped causes no harm.
 const seen=[],busy=browser({engine:storedEngine({fit:()=>wait(5)})}),nested=new MLJobLane({manifest,createWorker:busy.create,onChange(job){if(job.state==='ended'&&job.id==='a')seen.push(other.cancel());}});open.push(nested);
 nested.run(setup({runId:'a'}));const other=nested.run(setup({runId:'b'}));nested.clear();assert.deepEqual(seen,[false]);assert.equal((await other.done).code,'ML_LANE_CLOSED');
 page.lane.close();page.lane.close();assert.ok(page.lane.closed);assert.throws(()=>page.lane.run(setup()),code('ML_LANE_CLOSED'));
});
test('a display fault or a worker that cannot be made does not break the lane',async()=>{
 const page=browser(),faulty=new MLJobLane({manifest,createWorker:page.create,onChange(){throw Error('display');}});open.push(faulty);assert.equal((await faulty.run(setup()).done).status,'completed');
 const none=new MLJobLane({manifest,createWorker(){throw Error('blocked');}}),outcome=await none.run(setup()).done;assert.equal(outcome.code,'RUNTIME_UNAVAILABLE');assert.equal(none.busy,false);
});

test('the worker serves one page session, one job at a time, and nothing without an engine',async()=>{
 const sent=[],make=options=>{const page=browser(options),worker=page.create('lock');worker.onmessage=({data})=>sent.push(data);return worker;};
 const {makeRunRequest}=await import('../pyplot/core/ml/contracts/messages.mjs'),request=runId=>makeRunRequest({epoch:3,...setup({runId}),manifest});
 const answers=type=>sent.filter(item=>item.type===type);
 make({engine:null}).postMessage(request('a'));await wait(20);assert.deepEqual([sent[0].type,sent[0].code,sent[0].result],['failed','UNSUPPORTED',null]);
 sent.length=0;const worker=make({engine:storedEngine({fit:()=>wait(2)})});worker.postMessage(request('a'));worker.postMessage(request('b'));worker.postMessage({...request('c'),epoch:4});worker.postMessage({epoch:3});worker.postMessage({epoch:3,type:'run'});worker.postMessage(null);
 await until(()=>answers('completed').length);assert.deepEqual(answers('failed').map(item=>[item.runId,item.message]),[['b','Another job is running']]);assert.ok(!sent.some(item=>item.runId==='c'||item.runId===undefined&&!item.private));
 // Data changed on the way is refused by the worker's own checks.
 sent.length=0;const changed=structuredClone(request('d'));changed.projection.columns[0].values[0]+=1;worker.postMessage(changed);await until(()=>sent.length);assert.deepEqual([sent[0].code,/own hashes/.test(sent[0].message)],['DATA_INVALID',true]);
 sent.length=0;const small=makeRunRequest({epoch:3,...setup({runId:'small',resultBytes:2000}),manifest});worker.postMessage(small);await until(()=>answers('failed').length);assert.equal(answers('failed')[0].code,'RESULT_TOO_LARGE');
 // The page's record and the worker's can differ. The worker trusts only what it holds.
 const tested=runId=>({protocol:1,epoch:3,type:'final-test',runId,hashes:request('a').hashes,runtime:RUNTIME,modelId:'model-3-a',ledgerEntry:'0'.repeat(64),limits:{seconds:60,resultBytes:1e6}});
 for(const change of [item=>{item.modelId='model-9';},item=>{item.hashes={...item.hashes,split:'1'.repeat(64)};}]){sent.length=0;const item=tested('t');change(item);worker.postMessage(item);await until(()=>answers('failed').length);assert.deepEqual([answers('failed')[0].code,/no longer in memory/.test(answers('failed')[0].message)],['DATA_INVALID',true]);}
 sent.length=0;worker.postMessage({...tested('t'),modelId:7});await until(()=>sent.length);assert.equal(sent[0].code,'DATA_INVALID');
 sent.length=0;worker.postMessage({...tested('t'),type:'cancel'});worker.postMessage(tested('t2'));await until(()=>answers('tested').length);assert.equal(answers('failed').length,0);
 for(const spoil of [one=>{one.scope.navigator={};},one=>{one.scope.name='';}]){sent.length=0;const alone=make();spoil(alone);alone.postMessage({...request('z'),epoch:'x'});alone.postMessage(request('e'));await until(()=>answers('failed').length);assert.match(answers('failed')[0].message,/cannot run ML jobs safely/);assert.equal(answers('failed')[0].runId,'e');}
});
test('every kind of fault gets a code from the contract',()=>{
 const python=(type,message)=>Object.assign(Error(`Traceback\n${type}: ${message}`),{name:'PythonError',type});
 for(const [error,expected] of [[new RuntimeFault('ASSET_INVALID','x'),'ASSET_INVALID'],[python('MemoryError',''),'OUT_OF_MEMORY'],[python('numpy._core._exceptions._ArrayMemoryError','Unable to allocate'),'OUT_OF_MEMORY'],[new RangeError('Out of memory'),'OUT_OF_MEMORY'],
  [new WebAssembly.RuntimeError('memory access out of bounds'),'OUT_OF_MEMORY'],[python('ValueError','x'),'FIT_FAILED'],[new DataError('ML_CONTRACT_LIMIT','x'),'UNSUPPORTED'],[new DataError('ML_CONTRACT_STATE','x'),'INTERNAL'],[Error(''),'INTERNAL'],['text','INTERNAL'],[null,'INTERNAL']]){
  const found=failureOf(error);assert.equal(found.code,expected,String(error));assert.ok(found.message.length>0&&found.message.length<=500);
 }
 assert.equal(failureOf(new DataError('ML_CONTRACT_MISMATCH','x'),'read').code,'DATA_INVALID');
});
test('runtime files are refused when missing, and fetched once more when damaged',async()=>{
 const run=answer=>{const asked=[];return startPython({scope:{location:{href:'https://example.test/'},fetch:async(url,options)=>{asked.push([url.split('/').at(-1),options.cache]);return answer(url,options);}}}).then(()=>assert.fail('It started'),error=>({error,asked}));};
 const missing=await run(async()=>new Response('',{status:404}));assert.equal(missing.error.code,'RUNTIME_UNAVAILABLE');assert.ok(missing.asked.every(item=>item[1]==='default'));
 assert.equal((await run(async()=>{throw new TypeError('offline');})).error.code,'RUNTIME_UNAVAILABLE');
 const damaged=await run(async()=>new Response('wrong'));assert.equal(damaged.error.code,'ASSET_INVALID');await wait(20);
 for(const {file} of [...CORE,BUNDLE])assert.deepEqual(damaged.asked.filter(item=>item[0]===file).map(item=>item[1]),['default','reload'],file);
});
test('the time left is a range that narrows, and is never one exact number',()=>{
 assert.equal(timeLeft([],4),null);assert.equal(timeLeft([5],-1),null);
 const width=list=>{const {low,high}=timeLeft(list,10);return high/low;};assert.ok(width([1000])>width(Array(4).fill(1000))&&width(Array(4).fill(1000))>width(Array(9).fill(1000)));
 assert.deepEqual(timeLeft([9000,1000,2000],10),{low:20/1.5,high:30,brief:false});assert.equal(timeLeft([10],5).brief,true);
});

function signIn(options={}){
 let role='administrator';const page=browser(options),lanes=[];
 const session=new WorkspaceSession({verify:async()=>{if(role==='offline')throw new TypeError('Failed to fetch');return {data:role};},suspensionMs:options.suspensionMs??120000,workerFactory:({onClose})=>({closed:false,close(){this.closed=true;},request:async()=>1,lose(){this.closed=true;onClose();},set(){} }),
  mlFactory:options.off?null:()=>{const made=new MLJobLane({manifest,createWorker:page.create,budgets:{...BUDGETS,stopGraceMs:60}});lanes.push(made);return made;}});
 open.push(session);return {session,lanes,page,role(value){role=value;return session.update({id:'a'});}};
}
test('the session decides who can run ML jobs, and ends them with the sign-in',async()=>{
 const off=signIn({off:true});await off.role('administrator');assert.equal(off.session.mlAvailable,false);assert.throws(()=>off.session.startML(()=>{}),code('ML_UNAVAILABLE'));
 for(const [end,reason] of [[one=>one.session.update(null),'STALE_SESSION'],[one=>one.role('registered'),'STALE_SESSION'],[one=>one.session.update({id:'b'}),'STALE_SESSION'],[one=>one.session.dispose(),'STALE_SESSION']]){
  const one=signIn({engine:storedEngine({fit:()=>wait(5)})});assert.throws(()=>one.session.startML(()=>{}),code('ACCESS_DENIED'));await one.role('administrator');assert.equal(one.session.mlAvailable,true);
  const {job,done}=one.session.startML(own=>own.run(setup()));await until(()=>job.progress?.done>=5);const refused=assert.rejects(done,code(reason));await end(one);await refused;
  assert.equal((await job.done).result,null);assert.ok(one.lanes[0].closed&&one.page.workers[0].ended);
 }
 const again=signIn();await again.role('administrator');assert.equal((await again.session.startML(own=>own.run(setup())).done).status,'completed');
 await again.session.update({id:'b'});assert.equal((await again.session.startML(own=>own.run(setup())).done).status,'completed');assert.equal(again.lanes.length,2,'Another person gets another lane');
});
test('a locked workspace holds the answer until access is confirmed, and drops it if that fails',async()=>{
 for(const [next,expected] of [['administrator','completed'],['registered','STALE_SESSION'],[null,'STALE_SESSION']]){
  const one=signIn({engine:storedEngine({fit:()=>wait(2)}),suspensionMs:next===null?150:120000});await one.role('administrator');
  const {job,done}=one.session.startML(own=>own.run(setup()));await until(()=>job.state==='running');await one.role('offline');assert.equal(one.session.state,'suspended');
  let handed=null;const settled=done.then(outcome=>{handed=outcome.status;},error=>{handed=error.code;});
  assert.throws(()=>one.session.startML(()=>{}),code('AUTH_SUSPENDED'));await job.done;if(next!==null){await wait(20);assert.equal(handed,null);await one.role(next);}
  await settled;assert.equal(handed,expected);
 }
});
