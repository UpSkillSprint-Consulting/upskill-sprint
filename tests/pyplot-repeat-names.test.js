// Results that share a title are named by what differs.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const module_=import('../pyplot/core/repeat-names.mjs');
const names={a:'Diameter',b:'Hardness',s:'Shift',l:'Line'};
async function labels(...options){
 const {repeatNames}=await module_;
 const results=options.map((item,index)=>({id:index,title:'Same',request:{source:{datasetId:'d',version:index+1,columnId:item.columnIds?.[0]??'a'},options:item}}));
 const found=repeatNames(results,id=>names[id]);
 return results.map(({id})=>found.get(id)?.label);
}

test('columns come first, then settings, in plain words',async()=>{
 assert.deepEqual(await labels({columnIds:['a'],bins:null},{columnIds:['b'],bins:12}),['Diameter','Hardness']);
 assert.deepEqual(await labels({columnIds:['a']},{columnIds:['a'],categoryColumnId:'s'}),['no groups','by Shift']);
 assert.deepEqual(await labels({equalVariances:false},{equalVariances:true}),['unequal variances','equal variances']);
 assert.deepEqual(await labels({confidence:95},{confidence:99}),['95% confidence','99% confidence']);
 assert.deepEqual(await labels({regression:{level:.95}},{regression:{level:.9}}),['95% confidence','90% confidence']);
 assert.deepEqual(await labels({specifications:{lsl:180,usl:225}},{specifications:{lsl:null,usl:225}}),['LSL 180','no LSL']);
 assert.deepEqual(await labels({comparison:'tukey'},{comparison:'none'}),['Tukey','no comparisons']);
});

test('the label is as short as it can be, and looks count only when nothing else differs',async()=>{
 assert.deepEqual(await labels({confidence:95,graphs:['box']},{confidence:90,graphs:['points']}),['95% confidence','90% confidence']);
 assert.deepEqual(await labels({orientation:'vertical'},{orientation:'horizontal'}),['orientation vertical','orientation horizontal']);
 assert.deepEqual(await labels({confidence:95,alternative:'less'},{confidence:95,alternative:'greater'},{confidence:90,alternative:'greater'}),
['one-sided (less)','95% confidence, one-sided (greater)','90% confidence']);
});

test('grouping columns of any kind are named',async()=>{
 assert.deepEqual(await labels({columnIds:['a']},{columnIds:['b']},{columnIds:['b'],groupingColumnIds:['s','l']}),['Diameter','Hardness, no groups','by Shift, Line']);
});

test('identical runs are numbered, and single results are left alone',async()=>{
 assert.deepEqual(await labels({confidence:95},{confidence:95}),['run 1','run 2']);
 assert.deepEqual(await labels({confidence:95},{confidence:90},{confidence:95}),['95% confidence, run 1','90% confidence','95% confidence, run 2']);
 assert.deepEqual(await labels({confidence:95}),[undefined]);
});

test('an unknown column never shows its ID',async()=>{
 const gone='0b0f6f0e-1111-2222-3333-444455556666';
 assert.deepEqual(await labels({columnIds:[gone]},{columnIds:['a']}),['run 1','run 2']);
 assert.deepEqual(await labels({splitter:gone,bins:5},{splitter:null,bins:9}),['5 bins','9 bins']);
});
