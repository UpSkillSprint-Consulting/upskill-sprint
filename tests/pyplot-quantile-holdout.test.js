const assert=require('node:assert/strict');
const {test}=require('node:test');

const rows=Array.from({length:12},(_,i)=>({rowId:'r'+(i+1),group:i%3,time:i>>1}));

test('QR07 explicit and seeded holdouts preserve stable row identities without overlap',async()=>{
 const {planQuantileHoldout}=await import('../pyplot/core/quantile-holdout.mjs');
 const explicit=planQuantileHoldout(rows,{kind:'explicit',testRows:['r8','r3']});
 assert.deepEqual(explicit.test,['r3','r8']);
 assert.equal(explicit.train.length,10);
 const options={kind:'random',testFraction:.25,seed:313};
 const first=planQuantileHoldout(rows,options);
 assert.deepEqual(planQuantileHoldout(rows,options),first);
 assert.equal(first.test.length,3);
 assert.equal(new Set([...first.train,...first.test]).size,rows.length);
 assert.ok(first.test.every(id=>!first.train.includes(id)));
 assert.throws(()=>planQuantileHoldout(rows,{kind:'explicit',testRows:['removed']}),{code:'INVALID_QUANTILE_HOLDOUT'});
 assert.throws(()=>planQuantileHoldout(rows,{kind:'explicit',testRows:rows.map(row=>row.rowId)}),
  {code:'INVALID_QUANTILE_HOLDOUT'});
});

test('QR07 groups and time ties stay together, with a deliberate time gap',async()=>{
 const {planQuantileHoldout}=await import('../pyplot/core/quantile-holdout.mjs');
 const grouped=planQuantileHoldout(rows,{kind:'group',testGroups:[1]});
 assert.deepEqual(grouped.test,['r2','r5','r8','r11']);
 const typed=planQuantileHoldout([{rowId:'x',group:1},{rowId:'y',group:'1'}],{kind:'group',testGroups:['1']});
 assert.deepEqual(typed,{train:['x'],test:['y'],gap:[]});
 const ordered=planQuantileHoldout([...rows].reverse(),{kind:'time',cutoff:4,gap:1});
 assert.deepEqual(ordered.train,['r6','r5','r4','r3','r2','r1']);
 assert.deepEqual(ordered.gap,['r8','r7']);
 assert.deepEqual(ordered.test,['r12','r11','r10','r9']);
 assert.throws(()=>planQuantileHoldout([{rowId:'duplicate'},{rowId:'duplicate'}],{kind:'random',seed:1,testFraction:.5}),
  {code:'INVALID_QUANTILE_HOLDOUT'});
});

test('QR07 scores test predictions against a training-only empirical quantile and exposes ties',async()=>{
 const {scoreQuantileHoldout}=await import('../pyplot/core/quantile-holdout.mjs');
 const vector=values=>Float64Array.from(values);
 const result=scoreQuantileHoldout(.5,vector([1,3,5,7]),vector([3,6,9,12]),vector([3,7,8,12]));
 assert.deepEqual(result,{q:.5,observations:4,baseline:3,meanLoss:.25,baselineLoss:2.25,
  improvement:1-.25/2.25,strictCoverage:.25,inclusiveCoverage:.75,ties:2});
 const zero=scoreQuantileHoldout(.5,vector([4,4]),vector([4,4]),vector([4,4]));
 assert.equal(zero.improvement,null);
 assert.equal(zero.baselineLoss,0);
 assert.throws(()=>scoreQuantileHoldout(.5,vector([4]),vector([4,4]),vector([4])),{code:'INVALID_QUANTILE_HOLDOUT'});
});
