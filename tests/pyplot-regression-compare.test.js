const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../scripts/pyplot-regression-compare.mjs');
const event=(name,status,message='failure',file='/base/tests/a.test.js',extra={})=>({type:status==='failed'?'test:fail':'test:pass',data:{name,file,nesting:0,...(status==='skipped'?{skip:true}:{}),details:status==='failed'?{error:{failureType:'testCodeFailure',message,stack:'Error: '+message+'\n    at run ('+file+':20:5)'}}:{},...extra}});
const stream=(...events)=>[...events,{type:'test:summary',data:{success:true}}];
async function compare(b,c){return (await modulePromise).compareEvents(stream(...b),stream(...c));}
test('regression comparator detects changed failure cause on same test',async()=>{const r=await compare([event('A','failed','old')],[event('A','failed','new')]);assert.equal(r.changed.length,1);assert.equal(r.accepted,false);});
test('unchanged failure survives checkout and line number differences',async()=>{const b=event('A','failed','old'),c=event('A','failed','old','/candidate/tests/a.test.js');c.data.details.error.stack=c.data.details.error.stack.replace(':20:5',':99:2');const r=await compare([b],[c]);assert.equal(r.existing.length,1);assert.equal(r.accepted,true);});
test('removed passing and failing tests are missing, not resolved',async()=>{const r=await compare([event('A','failed'),event('B','passed'),event('C','passed')],[event('C','passed')]);assert.equal(r.missing.length,2);assert.equal(r.resolved.length,0);assert.equal(r.accepted,false);});
test('formerly executed tests skipped or todo block acceptance',async()=>{const r=await compare([event('A','passed'),event('B','failed')],[event('A','skipped'),event('B','passed','',undefined,{todo:'later'})]);assert.equal(r.skipped.length,2);assert.equal(r.accepted,false);});
test('actual repair and additional passing test are accepted',async()=>{const r=await compare([event('A','failed')],[event('A','passed'),event('B','passed')]);assert.equal(r.resolved.length,1);assert.equal(r.accepted,true);});
test('duplicate identities preserve failure multiplicity',async()=>{const r=await compare([event('A','passed'),event('A','failed')],[event('A','failed'),event('A','failed')]);assert.equal(r.added.length,1);assert.equal(r.accepted,false);});
test('nested failure causes affect fingerprint',async()=>{const b=event('A','failed'),c=event('A','failed');b.data.details.error.cause={message:'old'};c.data.details.error.cause={message:'new'};assert.equal((await compare([b],[c])).changed.length,1);});
test('incomplete streams fail closed',async()=>{const {compareEvents}=await modulePromise;assert.throws(()=>compareEvents([event('A','passed')],stream(event('A','passed'))),/Incomplete/);});
