const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../scripts/pyplot-regression-compare.mjs');
const event=(name,status,message='failure',file='/base/tests/a.test.js',extra={})=>({type:status==='failed'?'test:fail':'test:pass',data:{name,file,nesting:0,...(status==='skipped'?{skip:true}:{}),details:status==='failed'?{error:{failureType:'testCodeFailure',message,stack:'Error: '+message+'\n    at run ('+file+':20:5)'}}:{},...extra}});
const stream=(...events)=>[...events,{type:'test:summary',data:{success:true}}];
async function compare(b,c){c=c.map(e=>JSON.parse(JSON.stringify(e).replaceAll('/base/','/candidate/')));return (await modulePromise).compareEvents(stream(...b),stream(...c),{baselineRoot:'/base',candidateRoot:'/candidate'});}
test('regression comparator detects changed failure cause on same test',async()=>{const r=await compare([event('A','failed','old')],[event('A','failed','new')]);assert.equal(r.changed.length,1);assert.equal(r.accepted,false);});
test('unchanged failure survives checkout and line number differences',async()=>{const b=event('A','failed','old'),c=event('A','failed','old','/candidate/tests/a.test.js');c.data.details.error.stack=c.data.details.error.stack.replace(':20:5',':99:2');const r=await compare([b],[c]);assert.equal(r.existing.length,1);assert.equal(r.accepted,true);});
test('removed passing and failing tests are missing, not resolved',async()=>{const r=await compare([event('A','failed'),event('B','passed'),event('C','passed')],[event('C','passed')]);assert.equal(r.missing.length,2);assert.equal(r.resolved.length,0);assert.equal(r.accepted,false);});
test('formerly executed tests skipped or todo block acceptance',async()=>{const r=await compare([event('A','passed'),event('B','failed')],[event('A','skipped'),event('B','passed','',undefined,{todo:'later'})]);assert.equal(r.skipped.length,2);assert.equal(r.accepted,false);});
test('actual repair and additional passing test are accepted',async()=>{const r=await compare([event('A','failed')],[event('A','passed'),event('B','passed')]);assert.equal(r.resolved.length,1);assert.equal(r.accepted,true);});
test('duplicate identities preserve failure multiplicity',async()=>{const r=await compare([event('A','passed'),event('A','failed')],[event('A','failed'),event('A','failed')]);assert.equal(r.added.length,1);assert.equal(r.accepted,false);});
test('nested failure causes affect fingerprint',async()=>{const b=event('A','failed'),c=event('A','failed');b.data.details.error.cause={message:'old'};c.data.details.error.cause={message:'new'};assert.equal((await compare([b],[c])).changed.length,1);});
test('incomplete streams fail closed',async()=>{const {compareEvents}=await modulePromise;assert.throws(()=>compareEvents([event('A','passed')],stream(event('A','passed')),{baselineRoot:'/base',candidateRoot:'/candidate'}),/Incomplete/);});

test('C13-01 root-level ENOENT matches across exact checkout roots, including nested cause and file URL',async()=>{
 const {compareEvents}=await modulePromise;
 const baselineRoot='/home/runner/work/_temp/pyplot-base',candidateRoot='/home/runner/work/upskill-sprint/upskill-sprint';
 const make=root=>{const e=event('root failure','failed',"ENOENT: no such file or directory, open '"+root+"/test-bank-phase2-quality-assurance.js'",root+'/tests/qa.test.js');e.data.details.error.code='ENOENT';e.data.details.error.stack='Error: missing\n    at run (file://'+root+'/test-bank-phase2-quality-assurance.js:20:5)';e.data.details.error.cause={code:'ENOENT',message:'Missing '+root+'/test-bank-phase2-quality-assurance.js'};return e;};
 const r=compareEvents(stream(make(baselineRoot)),stream(make(candidateRoot)),{baselineRoot,candidateRoot});
 assert.equal(r.existing.length,1);assert.equal(r.changed.length,0);assert.equal(r.accepted,true);
});
test('different root-level filenames and unrelated absolute paths still change the cause',async()=>{
 for(const [a,b] of [["open '/base/one.js'","open '/candidate/two.js'"],["open '/external-a/tests/x.js'","open '/external-b/tests/x.js'"],["open '/base-other/x.js'","open '/candidate-other/x.js'"]]){
  const r=await compare([event('A','failed',a)],[event('A','failed',b)]);assert.equal(r.changed.length,1);assert.equal(r.accepted,false);
 }
});
test('checkout roots containing spaces and regex characters and Windows file URLs are handled',async()=>{
 const {compareEvents}=await modulePromise;
 for(const [baselineRoot,candidateRoot] of [['/tmp/base [1]','/tmp/candidate (2)'],['C:/work/base','D:/work/candidate']]){
  const make=root=>{const e=event('A','failed',"open '"+root+"/root.js'",root+'/tests/a.test.js');e.data.details.error.stack='Error: missing\n    at run ('+(root.startsWith('/')?'file://':'file:///')+root+'/root.js:20:5)';return e;};
  assert.equal(compareEvents(stream(make(baselineRoot)),stream(make(candidateRoot)),{baselineRoot,candidateRoot}).accepted,true);
 }
});
test('absent or filesystem-root checkout configuration fails closed',async()=>{
 const {compareEvents}=await modulePromise;const a=stream(event('A','passed'));
 assert.throws(()=>compareEvents(a,a),/checkout root/i);assert.throws(()=>compareEvents(a,a,{baselineRoot:'/',candidateRoot:'/candidate'}),/checkout root/i);
});

test('B11.6 tests introduced as skipped or todo block acceptance instead of passing silently',async()=>{
 const r=await compare([event('A','passed')],[event('A','passed'),event('B','skipped'),event('C','passed','',undefined,{todo:'later'})]);
 assert.equal(r.skipped.length,2);assert.equal(r.skipped[0].baseline,null);assert.equal(r.accepted,false);
 const ok=await compare([event('A','passed')],[event('A','passed'),event('B','passed')]);assert.equal(ok.skipped.length,0);assert.equal(ok.accepted,true);
});
