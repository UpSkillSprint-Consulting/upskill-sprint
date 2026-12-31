// Runs the real page side and the real worker side of an ML job against each other in Node. Only Python is replaced, by stored answers.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test,{after} from 'node:test';
import {pathToFileURL} from 'node:url';
import {DataError} from '../pyplot/core/data-error.mjs';
import {readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {emptyLedger,openFinalTest} from '../pyplot/core/ml/contracts/ledger.mjs';
import {splitFingerprint} from '../pyplot/core/ml/contracts/split-plan.mjs';
import {CORE,BUNDLE,RUNTIME} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {BUDGETS,checkCost,fitsNeeded,mostColumns,RUNTIME_LOCK,tableBytes,timeLeft} from '../pyplot/core/ml/runtime/budgets.mjs';
import {storedBytes} from '../pyplot/core/ml/contracts/base.mjs';
import {endsByForce,MLJobLane} from '../pyplot/core/ml/runtime/job-lane.mjs';
import {limitMemory,RuntimeFault,startPython} from '../pyplot/core/ml/runtime/python-runtime.mjs';
import {failureOf,serveRuntime} from '../pyplot/core/ml/runtime/worker-host.mjs';
import {WorkspaceSession} from '../pyplot/core/session.mjs';
import {probeManifest,ridgeCost} from './fixtures/pyplot-reference/ml/runtime/ridge-manifest.mjs';
import {makeSetup,SOURCE} from './fixtures/pyplot-reference/ml/runtime/setup.mjs';

const fixture=JSON.parse(await readFile(new URL('./fixtures/pyplot-reference/ml/runtime/ridge-probe.json',import.meta.url),'utf8'));
const manifest=readMLCapabilities(probeManifest(RUNTIME)),setup=options=>makeSetup(fixture,options),FREE=Object.freeze({check(){},state:()=>'open',changed:()=>new Promise(()=>{})}),wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async check=>{for(let tries=0;tries<800;tries++){if(check())return;await wait(5);}assert.fail('Nothing happened in time');};
const score=value=>({value,reason:null});

/** Gives the stored answers of ordinary Python, so every contract check on the page is a real one. `faults` change its behaviour. */
function storedEngine(faults={}){
 return {manifest,sources:[],cost:faults.cost??ridgeCost,
  openRun({request,modelId}){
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
    checkpoint:()=>faults.saved?.(saved)??saved,close(){faults.closed?.(request.runId);},
    finish(){
     const rows=fixture.split.train,result=base({state:'selected',selected:'trial-3',modelId,predictions:[{from:'folds',total:rows.length,rows,actual:rows.map(row=>fixture.columns.strength[row]),predicted:fixture.foldPredictions}]});
     faults.finish?.(result);faults.packing?.();return result;
    }};
  },
  openFinalTest({request}){
   const rows=fixture.split.test;
   return {async *steps(){await faults.test?.();yield {stage:'finishing',done:1,total:1,warnings:[]};},
    finish:()=>({modelId:request.modelId,ledgerEntry:request.ledgerEntry,scores:['rmse','mae','r2'].map(measure=>({measure,score:score(fixture.finalTest[measure])})),predictions:{from:'final-test',total:rows.length,rows,actual:rows.map(row=>fixture.columns.strength[row]),predicted:fixture.finalTest.predicted}})};
  }};
}
/** A browser in miniature: messages are copied, and a lock is free again only when its worker is really gone. */
function browser({engine=storedEngine(),heapBytes=1e8,start,lingerMs=0,budgets={}}={}){
 const locks=new Map(),workers=[],state={workers,live:0,most:0,messages:[]};
 /** The page's own turn at the lock: it comes when the workers before it are gone. */
 state.gone=()=>locks.get(RUNTIME_LOCK)??Promise.resolve();
 state.create=()=>{state.made=[...(state.made??[]),state.live];
  let gone=false,release=()=>{};
  const worker={onmessage:null,onerror:null,ended:false,
   postMessage(data,transfer=[]){state.messages.push(data?.type);const copy=structuredClone(data,{transfer});setTimeout(()=>{if(!gone)scope.onmessage?.({data:copy});},0);},
   terminate(){worker.ended=true;setTimeout(()=>{gone=true;release();},lingerMs);}};
  const scope={location:{href:'https://example.test/pyplot/core/ml/runtime/x.worker.mjs'},onmessage:null,
   postMessage(data){const copy=structuredClone(data);if(copy.private)state.messages.push(copy.private);setTimeout(()=>worker.onmessage?.({data:copy}),0);},
   navigator:{locks:{request(key,{signal},hold){assert.equal(key,RUNTIME_LOCK);return new Promise((resolve,reject)=>{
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
 page.lane=new MLJobLane({manifest,gate:options.gate??FREE,cost:options.pageCost??ridgeCost,createWorker:page.create,onChange:job=>changes.push(`${job.id} ${job.state} ${job.stage??''}${job.stage==='loading'?' '+job.progress.done:''}`.trim()),budgets:{...BUDGETS,stopGraceMs:60,settleMs:5,...options.budgets},...(options.now?{now:options.now}:{}),...(options.force===undefined?{}:{force:options.force,gone:page.gone,allowWebKit:options.allowWebKit??true})});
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
 assert.throws(()=>page.lane.run(setup({runId:'e'})),code('ML_QUEUE_FULL'));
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
 assert.equal(page.workers.length,0);for(const gone of ['gate','cost','createWorker'])assert.throws(()=>new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker(){},[gone]:undefined}),code('ML_LANE_INVALID'),gone);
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
 await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(20);job.cancel();const outcome=await job.done;
 assert.deepEqual([outcome.status,outcome.code,outcome.result.trials.length],['cancelled',null,1]);assert.ok(page.workers[0].ended);
 assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.deepEqual([page.workers.length,page.most],[2,1]);
 // Anything the ended worker still sends is ignored.
 assert.equal(page.workers[0].onmessage,null);
});
test('if the last worker never ends, the next job is refused instead of sharing memory with it',async()=>{
 const page=lane({lingerMs:3000,budgets:{replaceMs:50},engine:storedEngine({fit:({request})=>request.runId==='stuck'&&new Promise(()=>{})})}),job=page.lane.run(setup({runId:'stuck'}));
 await until(()=>job.state==='running');job.cancel();await job.done;
 const next=await page.lane.run(setup({runId:'next'})).done;assert.equal(next.code,'RUNTIME_UNAVAILABLE');assert.match(next.message,/quit the browser completely/);assert.equal(page.most,1);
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
 await until(()=>running.progress?.stage==='folds'&&running.progress.done>=5);page.lane.clear();
 for(const job of [running,waiting])assert.deepEqual(await job.done.then(({status,code:reason,event,result})=>[status,reason,event,result]),['refused','ML_LANE_CLOSED',null,null]);
 assert.equal(page.workers.length,1);assert.ok(page.workers[0].ended);
 assert.equal((await page.lane.run(setup({runId:'c'})).done).status,'completed');
 // A display that cancels jobs while they are being dropped causes no harm.
 const seen=[],busy=browser({engine:storedEngine({fit:()=>wait(5)})}),nested=new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker:busy.create,onChange(job){if(job.state==='ended'&&job.id==='a')seen.push(other.cancel());}});open.push(nested);
 nested.run(setup({runId:'a'}));const other=nested.run(setup({runId:'b'}));nested.clear();assert.deepEqual(seen,[false]);assert.equal((await other.done).code,'ML_LANE_CLOSED');
 page.lane.close();page.lane.close();assert.ok(page.lane.closed);assert.throws(()=>page.lane.run(setup()),code('ML_LANE_CLOSED'));
});
test('a display fault or a worker that cannot be made does not break the lane',async()=>{
 const page=browser(),faulty=new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker:page.create,onChange(){throw Error('display');}});open.push(faulty);assert.equal((await faulty.run(setup()).done).status,'completed');
 const none=new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker(){throw Error('blocked');}}),outcome=await none.run(setup()).done;assert.equal(outcome.code,'RUNTIME_UNAVAILABLE');assert.equal(none.busy,false);
});

test('the worker serves one page session, one job at a time, and nothing without an engine',async()=>{
 const sent=[],make=options=>{const page=browser(options),worker=page.create('lock');worker.onmessage=({data})=>sent.push(data);return worker;};
 const {makeRunRequest}=await import('../pyplot/core/ml/contracts/messages.mjs'),request=runId=>makeRunRequest({epoch:3,...setup({runId}),manifest});
 const answers=type=>sent.filter(item=>item.type===type);
 make({engine:null}).postMessage(request('a'));await wait(20);assert.deepEqual([sent[0].type,sent[0].code,sent[0].result],['failed','UNSUPPORTED',null]);
 sent.length=0;const worker=make({engine:storedEngine({fit:()=>wait(2)})});worker.postMessage(request('a'));worker.postMessage(request('b'));worker.postMessage({...request('c'),epoch:4});worker.postMessage({epoch:3});worker.postMessage({epoch:3,type:'run'});worker.postMessage(null);
 await until(()=>answers('completed').length);assert.deepEqual(answers('failed').map(item=>[item.runId,item.message]),[['b','Another job is running']]);const {modelId}=answers('completed')[0].result;assert.ok(!sent.some(item=>item.runId==='c'||item.runId===undefined&&!item.private));
 // Data changed on the way is refused by the worker's own checks.
 sent.length=0;const changed=structuredClone(request('d'));changed.projection.columns[0].values[0]+=1;worker.postMessage(changed);await until(()=>sent.length);assert.deepEqual([sent[0].code,/own hashes/.test(sent[0].message)],['DATA_INVALID',true]);
 sent.length=0;const small=makeRunRequest({epoch:3,...setup({runId:'small',resultBytes:2000}),manifest});worker.postMessage(small);await until(()=>answers('failed').length);assert.equal(answers('failed')[0].code,'RESULT_TOO_LARGE');
 // The page's record and the worker's can differ. The worker trusts only what it holds.
 const tested=runId=>({protocol:1,epoch:3,type:'final-test',runId,hashes:request('a').hashes,runtime:RUNTIME,modelId,ledgerEntry:'0'.repeat(64),limits:{seconds:60,resultBytes:1e6}});
 for(const change of [item=>{item.modelId='model-9';},item=>{item.hashes={...item.hashes,split:'1'.repeat(64)};}]){sent.length=0;const item=tested('t');change(item);worker.postMessage(item);await until(()=>answers('failed').length);assert.deepEqual([answers('failed')[0].code,/no longer in memory/.test(answers('failed')[0].message)],['DATA_INVALID',true]);}
 sent.length=0;worker.postMessage({...tested('t'),modelId:7});await until(()=>sent.length);assert.equal(sent[0].code,'DATA_INVALID');
 sent.length=0;worker.postMessage({...tested('t'),type:'cancel'});worker.postMessage(tested('t2'));await until(()=>answers('tested').length);assert.equal(answers('failed').length,0);
 {sent.length=0;const alone=make();alone.scope.navigator={};alone.postMessage({...request('z'),epoch:'x'});alone.postMessage(request('e'));await until(()=>answers('failed').length);assert.match(answers('failed')[0].message,/cannot run ML jobs safely/);assert.equal(answers('failed')[0].runId,'e');}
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
 const session=new WorkspaceSession({verify:async()=>{await options.slowCheck?.();if(role==='offline')throw new TypeError('Failed to fetch');return {data:role};},suspensionMs:options.suspensionMs??120000,workerFactory:({onClose})=>({closed:false,close(){this.closed=true;},request:async()=>1,lose(){this.closed=true;onClose();}}),
  mlFactory:options.off?null:({gate})=>{const made=new MLJobLane({manifest,gate,cost:ridgeCost,createWorker:page.create,budgets:{...BUDGETS,stopGraceMs:60,settleMs:5,...options.budgets}});lanes.push(made);return made;}});
 open.push(session);return {session,lanes,page,role(value){role=value;return session.update({id:'a'});},become(value){role=value;}};
}
const dropped=outcome=>assert.deepEqual([outcome.status,outcome.code,outcome.event,outcome.result],['refused','ML_LANE_CLOSED',null,null]);
test('the session decides who can run ML jobs, and drops them with the sign-in',async()=>{
 const off=signIn({off:true});await off.role('administrator');assert.equal(off.session.mlAvailable,false);assert.throws(()=>off.session.runML(setup()),code('ML_UNAVAILABLE'));assert.equal(off.session.holdsML('x'),false);off.session.clearML();off.session.releaseML('x');
 for(const end of [one=>one.session.update(null),one=>one.role('registered'),one=>one.session.update({id:'b'}),one=>one.session.dispose()]){
  const one=signIn({engine:storedEngine({fit:()=>wait(5)})});assert.throws(()=>one.session.runML(setup()),code('ACCESS_DENIED'));await one.role('administrator');assert.equal(one.session.mlAvailable,true);
  const job=one.session.runML(setup()),next=one.session.runML(setup({runId:'b'}));await until(()=>job.progress?.stage==='folds'&&job.progress.done>=5);await end(one);dropped(await job.done);dropped(await next.done);
  assert.ok(one.lanes[0].closed&&one.page.workers[0].ended);
 }
 const again=signIn();await again.role('administrator');const first=await again.session.runML(setup()).done;assert.equal(first.status,'completed');assert.equal(again.session.holdsML(first.result.modelId),true);
 await again.session.update({id:'b'});assert.equal(again.session.holdsML(first.result.modelId),false);assert.equal((await again.session.runML(setup()).done).status,'completed');assert.equal(again.lanes.length,2,'Another person gets another lane');
 assert.throws(()=>again.lanes[0].run(setup({runId:'old'})),code('ML_LANE_CLOSED'));
});
test('ML04-01: while the workspace is locked, no promise gives out the answer, and a kept lane takes no work',async()=>{
 for(const [next,expected] of [['administrator','completed'],['registered','refused'],[null,'refused']]){
  const one=signIn({engine:storedEngine({fit:()=>wait(2)}),suspensionMs:next===null?200:120000});await one.role('administrator');
  const job=one.session.runML(setup()),kept=one.lanes[0];await until(()=>job.state==='running');await one.role('offline');assert.equal(one.session.state,'suspended');
  let handed=null;job.done.then(outcome=>{handed=outcome;});await until(()=>job.state==='ended');await wait(20);
  assert.equal(handed,null);assert.ok(!Object.values(job).some(value=>value?.result||value?.event),'The job itself shows no answer');
  assert.throws(()=>one.session.runML(setup({runId:'x'})),code('AUTH_SUSPENDED'));assert.throws(()=>kept.run(setup({runId:'x'})),code('AUTH_SUSPENDED'));
  if(next!==null)await one.role(next);const outcome=await job.done;assert.equal(outcome.status,expected);if(expected==='refused')dropped(outcome);
  if(next==='administrator')assert.equal((await kept.run(setup({runId:'x'})).done).status,'completed','Work goes on once access is confirmed');
 }
});
test('ML04-01: a waiting job starts only with access, and never after it is lost',async()=>{
 for(const [next,expected,opened] of [['administrator','completed',2],['registered','refused',1]]){
  const seen=[],one=signIn({engine:storedEngine({fit:()=>wait(2),opened:request=>seen.push(request.runId)})});await one.role('administrator');
  const first=one.session.runML(setup({runId:'a'})),second=one.session.runML(setup({runId:'b'}));await until(()=>first.state==='running');await one.role('offline');
  await until(()=>first.state==='ended');await wait(30);assert.equal(second.state,'waiting');assert.deepEqual(seen,['a']);
  await one.role(next);assert.equal((await second.done).status,expected);assert.equal(seen.length,opened);assert.equal((await first.done).status,expected);
 }
});
test('ML04-01: access is asked again just before an answer is given out',async()=>{
 // An access check is running at the moment the job finishes, and it fails.
 let release;const one=signIn({engine:storedEngine({fit:()=>wait(1)}),slowCheck:()=>release===undefined?null:new Promise(done=>{release=done;})});await one.role('administrator');
 const job=one.session.runML(setup());await until(()=>job.state==='running');release=null;one.become('registered');const check=one.session.update({id:'a'});
 let handed=null;job.done.then(outcome=>{handed=outcome;});await until(()=>job.state==='ended');await wait(10);assert.equal(handed,null);assert.equal(one.session.state,'ready');
 assert.throws(()=>one.session.runML(setup({runId:'x'})),code('REVALIDATING'));release();await check;dropped(await job.done);
 // A gate that closes for good without telling anyone.
 let state='open';const page=lane({gate:{check(){},state:()=>state,changed:()=>wait(5)},engine:storedEngine({fit:()=>wait(1)})}),lost=page.lane.run(setup()),queued=page.lane.run(setup({runId:'b'}));await until(()=>lost.state==='running');state='closed';dropped(await lost.done);dropped(await queued.done);
});
test('ML04-01: a project that closes takes its waiting answers with it, and a stop still works while locked',async()=>{
 const one=signIn({engine:storedEngine({fit:()=>wait(2)})});await one.role('administrator');const job=one.session.runML(setup());await until(()=>job.state==='running');await one.role('offline');await until(()=>job.state==='ended');
 one.session.clearML();dropped(await job.done);await one.role('administrator');assert.equal((await one.session.runML(setup({runId:'new'})).done).status,'completed');
 const two=signIn({engine:storedEngine({fit:()=>wait(10)})});await two.role('administrator');const stop=two.session.runML(setup());await until(()=>stop.progress?.stage==='folds'&&stop.progress.done>=5);await two.role('offline');assert.equal(stop.cancel(),true);await until(()=>stop.state==='ended');
 await two.role('administrator');const outcome=await stop.done;assert.deepEqual([outcome.status,outcome.result.trials.length],['cancelled',1]);
});
test('ML04-02: signing out and in, changing account, or a new session never runs two workers at once',async()=>{
 const stuck=()=>storedEngine({fit:({request})=>request.runId==='stuck'&&new Promise(()=>{})});
 for(const change of [async one=>{await one.session.update(null);await one.session.update({id:'b'});},one=>one.session.update({id:'b'}),async one=>one.session.clearML()]){
  const one=signIn({lingerMs:150,engine:stuck()});await one.role('administrator');const job=one.session.runML(setup({runId:'stuck'}));await until(()=>job.state==='running');
  await change(one);const next=one.session.runML(setup({runId:'next'}));await wait(60);assert.equal(next.state,'starting');assert.equal(one.page.live,1);
  assert.equal((await next.done).status,'completed');assert.deepEqual([one.page.workers.length,one.page.most],[2,1]);
 }
 // Two lanes that know nothing of each other, as in two sessions or two tabs, and a worker that never ends.
 const page=browser({lingerMs:5000,budgets:{replaceMs:60},engine:stuck()}),make=()=>{const made=new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker:page.create,budgets:{...BUDGETS,stopGraceMs:20}});open.push(made);return made;};
 const old=make(),job=old.run(setup({runId:'stuck'}));await until(()=>job.state==='running');old.close();
 for(const runId of ['one','two']){const outcome=await make().run(setup({runId})).done;assert.equal(outcome.code,'RUNTIME_UNAVAILABLE');assert.match(outcome.message,/still running in this browser.*quit the browser completely/);}
 assert.equal(page.most,1);
});
test('ML04-03: a name is used once, and messages from an earlier job change nothing',async()=>{
 const page=lane({engine:storedEngine({fit:()=>wait(1)})}),log=[],first=page.lane.run(setup({runId:'a'})),worker=page.workers[0],hear=worker.onmessage;worker.onmessage=event=>{log.push(event.data);hear(event);};
 const one=await first.done;assert.throws(()=>page.lane.run(setup({runId:'a'})),code('ML_RUN_DUPLICATE'));
 // The same data and settings again, with everything the first job said repeated at every step.
 const second=page.lane.run(setup({runId:'b'})),replay=()=>{for(const data of log.filter(item=>item.runId==='a'))hear({data});};replay();await until(()=>second.state==='running');replay();
 const two=await second.done;replay();assert.equal(two.result.runId,'b');assert.notEqual(two.result.modelId,one.result.modelId);assert.equal(two.result.config,one.result.config);
 assert.ok(page.lane.holds(one.result.modelId)&&page.lane.holds(two.result.modelId));assert.equal(page.workers.length,1,'The warm worker is reused');
 // The old job's messages with the new job's name are caught by their contents.
 const third=page.lane.run(setup({runId:'c'}));await until(()=>third.state==='running');hear({data:{...log.find(item=>item.type==='completed'),runId:'c'}});assert.deepEqual([(await third.done).code,(await third.done).result],['INTERNAL',null]);
 // A refused job does not use up its name.
 const free=lane({budgets:{tableBytes:1}});for(let turn=0;turn<2;turn++)assert.throws(()=>free.lane.run(setup({runId:'d'})),code('ML_TOO_LARGE'));
});
test('ML04-03: a model cannot take the name of an earlier one',async()=>{
 const page=lane({engine:storedEngine({fit:()=>wait(1)})}),{result}=await page.lane.run(setup({runId:'a'})).done,next=page.lane.run(setup({runId:'b'})),worker=page.workers[0],hear=worker.onmessage;
 worker.onmessage=({data})=>hear({data:data.type==='completed'?{...data,result:{...data.result,modelId:result.modelId}}:data});const outcome=await next.done;assert.equal(outcome.code,'INTERNAL');assert.match(outcome.message,/name of an earlier one/);
 const engine=lane({engine:storedEngine({finish:item=>{item.modelId='model-mine';}})});assert.match((await engine.lane.run(setup()).done).message,/another name for its model/);
});
test('ML04-03: finished work reported early is checked, must grow, and belongs to one job',async()=>{
 const stop=()=>storedEngine({fit:({index})=>index===2&&new Promise(()=>{})}),begin=async()=>{const page=lane({engine:stop()}),notes=[],job=page.lane.run(setup()),worker=page.workers[0],hear=worker.onmessage;worker.onmessage=event=>{if(event.data.private==='checkpoint')notes.push(event.data);hear(event);};await until(()=>job.progress?.stage==='folds'&&job.progress.done===8);await wait(15);return {page,job,notes,hear};};
 const good=await begin();good.job.cancel();assert.equal((await good.job.done).result.trials.length,2);
 for(const [change,why] of [[note=>({...note,result:{...note.result,runId:'other'}}),/the run/],[note=>({...note,result:{}}),/not a ml-result/],[note=>note,/finished work was changed/],[note=>({...note,result:{...note.result,warnings:[{code:'x',message:'y'.repeat(2e6)}]}}),/partial result is larger/],
  [(note,first)=>{const result=structuredClone(note.result);result.trials.push({...structuredClone(result.trials[1]),id:'trial-3',settings:{model:{alpha:5}}});result.trials[0]=structuredClone(first.result.trials[0]);result.trials[0].seconds=9;return {...note,result};},/finished work was changed/]]){
  const {job,notes,hear}=await begin();hear({data:change(notes[1],notes[0])});const outcome=await job.done;assert.deepEqual([outcome.code,outcome.result],['INTERNAL',null]);assert.match(outcome.message,why);
 }
 const early=lane({start:()=>new Promise(()=>{})}),job=early.lane.run(setup());await wait(10);early.workers[0].onmessage({data:{...good.notes[0],epoch:early.lane.epoch}});assert.match((await job.done).message,/no work to report/);
});
test('ML04-04: once a stop is accepted, no model is ever chosen, whatever the worker had finished',async()=>{
 const check=async(page,job,trials=4)=>{assert.equal(job.cancel(),true);const outcome=await job.done;assert.deepEqual([outcome.status,outcome.result?.state,outcome.result?.trials.length,outcome.result?.selected],['cancelled','partial',trials,null]);assert.equal(outcome.event?.result?.modelId??null,null);return outcome;};
 // Before, during and after the final fit.
 for(const when of [job=>job.progress?.stage==='folds'&&job.progress.done===16,job=>job.progress?.stage==='final-fit']){
  const destroyed=[],page=lane({engine:storedEngine({closed:id=>destroyed.push(id)})}),job=page.lane.run(setup());let asked=null;
  const worker=page.workers[0],hear=worker.onmessage;worker.onmessage=event=>{hear(event);if(asked===null&&when(job))asked=check(page,job);};await until(()=>asked);await asked;assert.equal(page.workers.length,1);assert.equal(page.workers[0].ended,false);assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');
 }
 // While the answer is packed, and with the finished answer already on its way.
 const gone=[],page=lane({engine:storedEngine({destroyed:id=>gone.push(id)})}),job=page.lane.run(setup({runId:'late'})),worker=page.workers[0],hear=worker.onmessage;let outcome,modelId;
 worker.onmessage=event=>{if(event.data.type==='completed'&&event.data.runId==='late'){modelId=event.data.result.modelId;outcome=check(page,job);}hear(event);};
 await until(()=>outcome);await outcome;assert.equal(page.lane.holds(modelId),false);await until(()=>gone.length);assert.deepEqual(gone,['late'],'The worker drops the model too');
 assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.equal(job.cancel(),false);
 const packing=lane({engine:storedEngine({packing(){packed?.cancel();}})}),packed=packing.lane.run(setup());const last=await packed.done;assert.deepEqual([last.status,last.result.selected],['cancelled',null]);
});
test('ML04-04: a stopped final test gives no scores, and its rows count as used',async()=>{
 for(const queued of [false,true]){
  const page=lane({engine:storedEngine({test:()=>queued||wait(30)})}),input=setup({runId:'a'}),job=page.lane.run(input),{result}=await job.done,ledger=openLedger(job,input,result.modelId),ask=runId=>page.lane.finalTest({runId,result,context:job.context,ledger,limits:input.limits});
  const final=ask('f'),worker=page.workers[0],hear=worker.onmessage;if(queued)worker.onmessage=event=>{if(event.data.type==='tested')final.cancel();hear(event);};else setTimeout(()=>final.cancel(),10);
  const outcome=await final.done;assert.deepEqual([outcome.status,outcome.result,outcome.event?.scores??null],['cancelled',null,null]);assert.ok(page.lane.holds(result.modelId));
  assert.match((await ask('g').done).message,/already scored/);
 }
});
test('ML04-05: the time limit covers a job from start to finish, and a slow start has its own',async()=>{
 const hang=()=>new Promise(()=>{}),took=async job=>{const from=performance.now(),outcome=await job.done;return [outcome,performance.now()-from];};
 // Python is running, and the next job never says anything.
 const silent=lane({budgets:{startSeconds:30}});await silent.lane.run(setup({runId:'a'})).done;silent.workers[0].scope.onmessage=()=>{};
 const [quiet,quietMs]=await took(silent.lane.run(setup({runId:'b',seconds:1})));assert.equal(quiet.code,'TIME_LIMIT');assert.ok(quietMs<1500,`${quietMs} ms`);
 // Stuck before the first progress message, in preparation, in the final fit, and while the answer is packed.
 for(const fault of [{opened:null},{fit:({index})=>index===0&&hang()},{fit:({index})=>index===3&&hang()}]){
  const page=lane({budgets:{startSeconds:30},engine:storedEngine({...fault,...(fault.opened===null?{opened(){page.workers[0].scope.postMessage=()=>{};throw Error('silent');}}:{})})});
  const [outcome,ms]=await took(page.lane.run(setup({seconds:1})));assert.equal(outcome.code,'TIME_LIMIT');assert.ok(ms<1700,`${ms} ms`);
 }
 // A slow start does not use up the job's time, and a start that never ends has its own limit.
 const slow=lane({start:async()=>{await wait(1200);return {python:{},heapBytes:1e8};}});assert.equal((await slow.lane.run(setup({seconds:1})).done).status,'completed');
 // Packing that takes too long is refused by the worker, although the work was finished.
 const packing=lane({engine:storedEngine({packing(){const end=performance.now()+1030;while(performance.now()<end);}})}),late=await packing.lane.run(setup({seconds:1})).done;assert.deepEqual([late.code,late.result?.selected??null],['TIME_LIMIT',null]);
});
test('ML04-05: progress never moves the limit, and a late answer is refused even if the timer slept',async()=>{
 const busy=lane({engine:storedEngine({fit:()=>wait(70)})}),from=performance.now(),outcome=await busy.lane.run(setup({seconds:1})).done;assert.equal(outcome.code,'TIME_LIMIT');assert.ok(performance.now()-from<1400);
 let clock=0;const page=lane({now:()=>clock,engine:storedEngine({fit:()=>wait(1)})}),job=page.lane.run(setup({seconds:5})),worker=page.workers[0],hear=worker.onmessage;
 worker.onmessage=event=>{if(event.data.type==='completed')clock=5061;hear(event);};const late=await job.done;assert.deepEqual([late.status,late.code,late.result.trials.length],['failed','TIME_LIMIT',4]);assert.equal(late.result.selected,null);
 const final=lane({engine:storedEngine({test:()=>new Promise(()=>{})})}),input=setup({runId:'a',seconds:1}),run=final.lane.run(input),{result}=await run.done;
 const tested=await final.lane.finalTest({runId:'f',result,context:run.context,ledger:openLedger(run,input,result.modelId),limits:input.limits}).done;assert.deepEqual([tested.code,tested.result,tested.event],['TIME_LIMIT',null,null]);
});
test('ML04-07: a job needs a believable estimate, and must fit',async()=>{
 const input=setup(),table=tableBytes(input.config,input.projection),good=ridgeCost(input);assert.ok(checkCost(good,input).cost);
 for(const [value,expected] of [[undefined,'ML_COST_UNKNOWN'],[{},'ML_COST_UNKNOWN'],[{...good,peakBytes:NaN},'ML_COST_UNKNOWN'],[{...good,peakBytes:table-1},'ML_COST_UNKNOWN'],[{...good,modelBytes:0},'ML_COST_UNKNOWN'],[{...good,stepSeconds:Infinity},'ML_COST_UNKNOWN'],[{...good,peakBytes:BUDGETS.jobBytes+1},'ML_TOO_LARGE'],[{...good,modelBytes:BUDGETS.modelBytes+1},'ML_TOO_LARGE'],[{...good,stepSeconds:BUDGETS.stepSeconds+1},'ML_TOO_SLOW']]){
  assert.equal(checkCost(value,input).code,expected);assert.throws(()=>lane({pageCost:()=>value}).lane.run(setup()),code(expected));
  // The worker asks its own engine, so a page that says yes changes nothing.
  const outcome=await lane({engine:storedEngine({cost:()=>value})}).lane.run(setup()).done;assert.equal(outcome.code,'UNSUPPORTED',expected);
 }
 const none=lane({engine:{...storedEngine(),cost:undefined}});assert.match((await none.lane.run(setup()).done).message,/no reliable estimate/);
 assert.ok(BUDGETS.recycleBytes+BUDGETS.jobBytes<=BUDGETS.heapBytes);
});
test('ML04-07: data, models and memory are limited in total',async()=>{
 const page=lane({engine:storedEngine({fit:()=>wait(2)}),budgets:{heldBytes:1e5}}),first=page.lane.run(setup({runId:'a'})),held=page.lane.heldBytes;assert.ok(held>3e4&&held<1e5,`${held}`);
 const jobs=[first];assert.throws(()=>{for(const runId of ['b','c','d'])jobs.push(page.lane.run(setup({runId})));},error=>code('ML_QUEUE_FULL')(error)&&/as much data/.test(error.message));for(const job of jobs)await job.done;assert.equal(page.lane.heldBytes,0);
 // Two models fit in the space for models, not three. The worker drops the oldest, and the page follows the worker's list.
 const size=ridgeCost(setup()).modelBytes,few=lane({budgets:{modelBytes:size*2.5}}),names=[];for(const runId of ['x','y','z'])names.push((await few.lane.run(setup({runId})).done).result.modelId);assert.deepEqual(names.map(id=>few.lane.holds(id)),[false,true,true]);
 // Reserved memory is looked at after every piece of work, and before a job begins.
 let heap=1e8;const grow=lane({engine:storedEngine({fit:({index})=>{if(index===1)heap=2e9;}}),start:async()=>({python:{},get heapBytes(){return heap;}})}),big=await grow.lane.run(setup()).done;assert.deepEqual([big.code,big.result.trials.length],['OUT_OF_MEMORY',1]);
 const full=lane({heapBytes:BUDGETS.heapBytes-1e6}),none=await full.lane.run(setup()).done;assert.deepEqual([none.code,none.result],['OUT_OF_MEMORY',null]);
 const change=lane({heapBytes:4e8,budgets:{heapBytes:4.2e8}});await change.lane.run(setup({runId:'a'})).done;const fits=ridgeCost(setup()).peakBytes;assert.ok(4e8+fits<=4.2e8);
});
test('ML04-07: Python cannot reserve more than its limit',()=>{
 class Memory{constructor(){this.buffer={byteLength:65536};}grow(pages){this.buffer={byteLength:this.buffer.byteLength+pages*65536};return 1;}}
 limitMemory(65536*4,Memory);const memory=new Memory();assert.equal(memory.grow(3),1);assert.throws(()=>memory.grow(1),RangeError);assert.equal(memory.buffer.byteLength,65536*4);
 assert.throws(()=>{'use strict';Memory.prototype.grow=()=>1;},TypeError);assert.throws(()=>memory.grow(1),RangeError);
});
test('ML04-08: the code that was loaded is compared with the code that was checked',async()=>{
 const work=await mkdtemp(join(tmpdir(),'pyplot-ml-load-'));
 try{
  const main='async function _createPyodideModule(){throw Error("reached Python");}export default _createPyodideModule;\n',hash=text=>createHash('sha256').update(text).digest('hex');
  const {loadMain}=await import('../pyplot/core/ml/runtime/python-runtime.mjs'),item={file:'pyodide.asm.mjs',sha256:hash(main)};
  const attempt=async(executed,again=main)=>{const file=join(work,`${hash(executed).slice(0,8)}-${Math.random()}.mjs`);await writeFile(file,executed);return loadMain('https://example.test/',item,{fetchFile:async()=>again===null?new Response('',{status:404}):new Response(again),load:()=>import(pathToFileURL(file).href)});};
  assert.equal(typeof await attempt(main),'function');
  for(const [executed,again] of [[main.replace('reached','changed')],[main+'export const extra=1;\n'],['export default 7;\n'],[main,'other'],[main,null],['globalThis.x=1;'+main,'globalThis.x=1;'+main]])await assert.rejects(attempt(executed,again),error=>error.code==='ASSET_INVALID'&&/changed while it was loading/.test(error.message),executed.slice(0,40));
 }finally{await rm(work,{recursive:true,force:true});}
});
/** A page with a worker that says whatever the test tells it to, so the page's own checks are tested without the worker's. */
function puppet({gate=FREE,force=true,gone=async()=>{}}={}){
 const state={made:0,ended:false,worker:null,asked:[]};
 state.lane=new MLJobLane({manifest,gate,force,gone,allowWebKit:true,cost:ridgeCost,budgets:{...BUDGETS,stopGraceMs:60,settleMs:5},createWorker(){state.made++;return state.worker={onmessage:null,onerror:null,postMessage:data=>state.asked.push(data),terminate(){state.ended=true;}};}});
 state.say=data=>state.worker.onmessage?.({data:{protocol:1,epoch:state.lane.epoch,runId:'probe-run',...data}});
 // In WebKit mode the worker is made a little later, when the one before it is gone.
 state.begin=async()=>{state.job=state.lane.run(setup({seconds:1}));await until(()=>state.worker);state.say({type:'accepted',hashes:state.job.context.hashes});state.say({private:'ready'});state.fold(1);return state.job;};
 state.fold=done=>state.say({type:'progress',stage:'folds',done,total:16,warnings:[]});open.push(state.lane);return state;
}
test('ML04-05: the page ends a job on time by itself, even if the worker ignores the limit and keeps reporting progress',async()=>{
 const page=puppet(),from=performance.now(),job=await page.begin();let done=1;const timer=setInterval(()=>{if(done<15)page.fold(++done);page.say({private:'ready'});},100);
 const outcome=await job.done;clearInterval(timer);assert.deepEqual([outcome.status,outcome.code,page.ended],['failed','TIME_LIMIT',true]);assert.ok(performance.now()-from<1500,`${performance.now()-from} ms`);
});
test('ML04-04: after a stop, a fault in the worker does not turn the job into a failed one',async()=>{
 const page=puppet(),job=await page.begin();assert.equal(job.cancel(),true);page.say({type:'failed',code:'FIT_FAILED',message:'x',step:null,result:null});assert.equal((await job.done).status,'cancelled');
});
test('a worker that crashes ends its job at once',async()=>{
 const page=puppet(),job=await page.begin();assert.equal(job.state,'running');page.worker.onerror({preventDefault(){}});const outcome=await job.done;assert.deepEqual([outcome.status,outcome.code,page.ended],['failed','INTERNAL',true]);
});
test('ML04-01: a job that waits for access is dropped, and never sent to a worker, if access is then lost',async()=>{
 let access='wait',change;const page=puppet({gate:{check(){},state:()=>access,changed:()=>new Promise(resolve=>{change=resolve;})}}),job=page.lane.run(setup());assert.equal(job.state,'waiting');
 access='closed';change();const outcome=await job.done;assert.deepEqual([outcome.status,outcome.code,page.made],['refused','ML_LANE_CLOSED',0]);
});
test('a result that is too large is refused by the worker, with that reason',async()=>{
 const first=await lane().lane.run(setup()).done,size=storedBytes(first.result);
 for(const [resultBytes,kept] of [[1024,false],[size-50,true]]){const page=lane(),outcome=await page.lane.run(setup({resultBytes})).done;assert.deepEqual([outcome.status,outcome.code],['failed','RESULT_TOO_LARGE'],`${resultBytes}`);assert.equal(page.messages.includes('checkpoint'),kept);}
});
/** A real request, as the page sends it. */
const puppetRequest=async()=>{const page=puppet();page.lane.run(setup());await until(()=>page.worker);return page.asked[0];};
test('in WebKit a worker is ended only when it says that it is idle, and the next one waits for that',async()=>{
 let fitting=false;const page=lane({force:false,engine:storedEngine({fit:async({request,index})=>{if(request.runId==='long'&&index===1){fitting=true;await wait(150);fitting=false;}}})}),job=page.lane.run(setup({runId:'long'}));
 await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(20);job.cancel();assert.equal((await job.done).status,'cancelled');
 const [first]=page.workers;assert.deepEqual([first.ended,fitting],[false,true],'It is still inside the fit, and nobody forced it');await until(()=>first.ended);assert.equal(fitting,false);
 assert.equal((await page.lane.run(setup({runId:'next'})).done).status,'completed');assert.deepEqual([page.workers.length,page.most],[2,1]);
 assert.deepEqual(page.made,[0,0],'The next worker is made only when none is left');
 page.lane.close();await until(()=>page.workers[1].ended);
 // One that is still waiting for its turn, or still loading, stops too, and never opens the data.
 const opened=[],early=lane({force:false,lingerMs:0,engine:storedEngine({opened:request=>opened.push(request.runId)}),start:async()=>{await wait(60);return {python:{},heapBytes:1e8};}});early.lane.run(setup());await wait(20);early.lane.close();assert.equal(early.workers[0].ended,false);await until(()=>early.workers[0].ended);assert.deepEqual(opened,[]);
 // A worker that fails before its first word cannot read that request.
 const broken=puppet({force:false}),lost=broken.lane.run(setup());await until(()=>broken.worker);broken.worker.onerror({});assert.equal((await lost.done).code,'INTERNAL');assert.equal(broken.ended,true);
 // Only its own word that it is idle ends it.
 const waits=puppet({force:false});await waits.begin();waits.lane.close();for(const data of [null,{private:'status',epoch:waits.lane.epoch,models:[]},{private:'idle',epoch:-1}])waits.worker.onmessage({data});await wait(30);assert.equal(waits.ended,false);waits.say({private:'idle'});await wait(30);assert.equal(waits.ended,true);
 // After that request, a worker takes no more work.
 const said=[],host={location:{href:'https://example.test/'},postMessage:data=>said.push(data),navigator:{}};serveRuntime({engine:storedEngine({opened:()=>assert.fail('It opened the data')}),scope:host,budgets:BUDGETS,start:async()=>({python:{},heapBytes:1})});
 await host.onmessage({data:{protocol:1,epoch:9,private:'close'}});await host.onmessage({data:{...await puppetRequest(),epoch:9}});assert.deepEqual(said,[{private:'idle',epoch:9}]);
 const spoke=puppet({force:false});await spoke.begin();spoke.worker.onerror({});assert.equal((await spoke.job.done).code,'INTERNAL');assert.equal(spoke.ended,false);assert.equal(spoke.asked.at(-1).private,'close');
});
test('ML04-01: access is asked again after waiting for the last worker to be gone',async()=>{
 for(const [access,expected,made] of [['open','completed',2],['closed','refused',1]]){
  let now='open';const page=lane({force:false,gate:{check(){},state:()=>now,changed:()=>new Promise(()=>{})},engine:storedEngine({fit:({request,index})=>request.runId==='long'&&index===1&&wait(120)})}),job=page.lane.run(setup({runId:'long'}));
  await until(()=>job.progress?.stage==='folds'&&job.progress.done===4);await wait(20);job.cancel();await job.done;const next=page.lane.run(setup({runId:'next'}));assert.equal(next.state,'waiting');now=access;
  assert.equal((await next.done).status,expected);assert.equal(page.workers.length,made);
 }
});
test('ML jobs are refused in WebKit unless that is switched on, and no worker is made',()=>{
 for(const allowWebKit of [false,undefined,'yes',1]){const page=browser(),lane=new MLJobLane({manifest,gate:FREE,cost:ridgeCost,createWorker:page.create,force:false,...(allowWebKit===undefined?{}:{allowWebKit})});open.push(lane);assert.throws(()=>lane.run(setup()),error=>code('ML_BROWSER_UNSUPPORTED')(error)&&/Chrome or Edge/.test(error.message));assert.equal(page.workers.length,0);}
});
test('WebKit is recognised under each of its names, and nothing else is',()=>{
 const base='Mozilla/5.0 (X) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
 for(const [agent,force] of [[base+'Version/26.0 Safari/605.1.15',false],[base+'CriOS/159.0 Mobile/15E148 Safari/604.1',false],[base+'FxiOS/150.0 Safari/605.1.15',false],[base+'Chrome/159.0.0.0 Safari/537.36',true],[base+'Chrome/159.0.0.0 Safari/537.36 Edg/159.0',true],['Mozilla/5.0 (X) Gecko/20100101 Firefox/150.0',true]])assert.equal(endsByForce(agent),force,agent);
});
test('ML04-04: a worker that breaks after an accepted stop leaves the job cancelled, and before one it fails',async()=>{
 for(const force of [true,false])for(const how of ['onerror','onmessageerror'])for(const stop of [true,false]){
  const page=puppet({force}),job=await page.begin(),name=`${how}, stop ${stop}, force ${force}`;if(stop)assert.equal(job.cancel(),true);
  page.worker[how]({preventDefault(){}});const outcome=await job.done;
  assert.deepEqual([outcome.status,outcome.code,outcome.event,outcome.result],[stop?'cancelled':'failed',stop?null:'INTERNAL',null,null],name);
  // The worker is given up either way, and a model or a score that it still sends goes nowhere.
  assert.equal(page.lane.busy,false,name);if(force)assert.equal(page.ended,true,name);else assert.equal(page.asked.at(-1).private,'close',name);
 }
 // The same during a final test: no scores.
 const final=lane({engine:storedEngine({test:()=>new Promise(()=>{})})}),input=setup({runId:'a'}),run=final.lane.run(input),{result}=await run.done;
 const test=final.lane.finalTest({runId:'f',result,context:run.context,ledger:openLedger(run,input,result.modelId),limits:input.limits});await until(()=>test.state!=='waiting');assert.equal(test.cancel(),true);final.workers[0].onerror({});
 const tested=await test.done;assert.deepEqual([tested.status,tested.code,tested.event,tested.result],['cancelled',null,null,null]);assert.equal(final.lane.holds(result.modelId),false);
});
test('ML04-04: a late fault from a worker that was given up does not touch the next job',async()=>{
 const page=puppet();await page.begin();const {onerror,onmessageerror}=page.worker,first=page.worker;onerror({});assert.equal((await page.job.done).status,'failed');
 const next=page.lane.run(setup({runId:'next'}));await until(()=>page.worker!==first);assert.equal(page.made,2);const live=page.worker;page.ended=false;
 onerror({});onmessageerror({});await wait(10);assert.deepEqual([next.state,page.lane.busy,page.ended,page.worker===live],['starting',true,false,true]);
});
