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

test('QR07 repeated, grouped and rolling folds keep test membership and order isolated',async()=>{
 const {planQuantileValidation}=await import('../pyplot/core/quantile-holdout.mjs');
 const kfold={kind:'kfold',folds:3,repeats:2,seed:67};
 const repeated=planQuantileValidation(rows,kfold);
 assert.deepEqual(repeated,planQuantileValidation(rows,kfold));
 assert.equal(repeated.length,6);
 for(const repeat of [1,2]){
  const folds=repeated.filter(split=>split.repeat===repeat);
  assert.deepEqual(folds.flatMap(split=>split.test).sort(),rows.map(row=>row.rowId).sort());
  assert.ok(folds.every(split=>split.test.every(id=>!split.train.includes(id))));
 }
 const groups=planQuantileValidation(rows,{kind:'group-kfold',columnId:'g',folds:3});
 const byId=new Map(rows.map(row=>[row.rowId,row]));
 for(const {train,test} of groups){
  const held=new Set(test.map(id=>byId.get(id).group));
  assert.ok(train.every(id=>!held.has(byId.get(id).group)));
 }
 const rolling=planQuantileValidation(rows,{kind:'rolling',columnId:'time',folds:2,gap:1});
 assert.deepEqual(rolling.map(split=>split.test),[['r5','r6','r7','r8'],['r9','r10','r11','r12']]);
 for(const {train,test,gap} of rolling){
  const boundary=Math.min(...test.map(id=>byId.get(id).time));
  assert.ok(train.every(id=>byId.get(id).time<boundary-1));
  assert.ok(gap.every(id=>byId.get(id).time===boundary-1));
 }
});

test('QR07 learns scaling, categorical levels and baseline from training rows before scoring held-out data',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs');
 const {createStatisticalComputation}=await import('../pyplot/core/statistical-computation.mjs');
 const {fitMultivariableQuantiles}=await import('../pyplot/core/quantile-multivariable-adapter.mjs');
 async function evaluate(extreme){
  const registry=new DatasetRegistry();
  const sheet=registry.register({name:'Study',source:{kind:'sample'},
   columns:[{name:'Response',type:'number'},{name:'Predictor',type:'number'},{name:'Batch',type:'text'}],
   rows:[[1,1,'A'],[7,2,'B'],[5,3,'A'],[11,4,'B'],[9,5,'A'],[15,6,'B'],[19,10,'A'],[30,extreme,'New']]});
  const [y,x,g]=sheet.columns.map(column=>column.id);
  const fits=[];
  const compute=createStatisticalComputation(registry,{runQuantileModel:input=>{
   fits.push(input.design.map(column=>[...column]));
   return fitMultivariableQuantiles(input);
  }});
  const {result}=await compute({schemaVersion:1,method:'regression.quantile.multivariable',methodVersion:1,
   source:{datasetId:sheet.id,version:sheet.version,datasetSchemaVersion:sheet.schemaVersion,columnId:y},
   options:{numeric:[x],factors:[g],quantiles:[.5],terms:{continuous:{[x]:{standardize:true}}},
    validation:{kind:'explicit',testRows:[7,8]}}});
  return {fits,result,g};
 }
 const original=await evaluate(100),changed=await evaluate(10000);
 assert.deepEqual(original.fits[0],changed.fits[0]);
 assert.notDeepEqual(original.fits[1],changed.fits[1]);
 const [fold]=original.result.validation.folds;
 assert.deepEqual(fold.membership,{train:[1,2,3,4,5,6],test:[7,8],gap:[]});
 assert.deepEqual(fold.excluded,[{row:8,reason:'Unseen categorical level',columnId:original.g}]);
 assert.equal(fold.metrics[0].baseline,7);
 assert.equal(fold.metrics[0].baselineLoss,6);
 assert.ok(fold.metrics[0].meanLoss<1e-8);
 assert.equal(original.result.validation.pooled[0].observations,1);
});
