const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const core=path.join(__dirname,'../pyplot/core');
const read=name=>fs.readFileSync(path.join(core,name),'utf8');

test('a setup names the worksheet and its rows instead of a source version',async()=>{
 const {worksheetSummary}=await import('../pyplot/core/worksheet-words.mjs');
 assert.equal(worksheetSummary({name:'pipe.csv',version:3,rowCount:1200}),'pipe.csv · 1,200 rows');
 assert.equal(worksheetSummary({name:'pipe.csv',version:1,rowCount:1}),'pipe.csv · 1 row');
 assert.equal(worksheetSummary({name:'pipe.csv',version:1}),'pipe.csv');
});

test('setups, results and profiles avoid internal wording',()=>{
 const views=fs.readdirSync(core).filter(name=>/(-setup|-setup-view|-form|result-workspace-view|profile-view|scatterplot-view|simple-regression-report)\.mjs$/.test(name));
 assert.ok(views.length>10);
 for(const name of views)for(const phrase of [/Source version/,/Method version/,/Statistical schema/,/Source row interval/,/pinned result/,/Exact (profile|histogram)/,/'[^'\n]*\beligible [^'\n]*'/])
  assert.doesNotMatch(read(name),phrase,name+' shows '+phrase);
});

test('downloaded matrix files keep their column names',async()=>{
 const {gpmCsv}=await import('../pyplot/core/generalized-scatter-matrix-render.mjs');
 assert.match(gpmCsv({result:{variables:[],pairs:[]}})[0],/Eligible pairs/);
});
