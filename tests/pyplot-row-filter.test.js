const test=require('node:test'),assert=require('node:assert/strict');
const load=name=>import('../pyplot/core/'+name+'.mjs');
async function fixture(rows){
 const {createWorkerService}=await load('worker-service'),service=createWorkerService(),call=async(operation,args)=>service(operation,args,undefined,undefined,async()=>{});
 let dataset=await call('register',{input:{name:'Mill',source:{kind:'manual'},rows:rows??[['A',10],['B',20],['A',12],[null,14],['B',22],['A',11]],
  columns:[{name:'Line',type:'text'},{name:'Load',type:'number'}]}});
 const pin=()=>({datasetId:dataset.id,version:dataset.version}),ids=()=>dataset.columns.map(column=>column.id);
 const act=async(operation,args)=>{const next=await call(operation,{...pin(),...args});if(!next.unchanged)dataset=next;return next;};
 const page=args=>call('explorerPage',{...pin(),...args}),rowsOf=async args=>(await page(args)).rows.map(row=>[row.index,...row.values.map(({value})=>value)]);
 return {call,act,page,rowsOf,pin,ids,get dataset(){return dataset;}};
}
const summary=(x,column=1)=>x.call('statisticalComputation',{schemaVersion:1,method:'summary',methodVersion:1,source:{...x.pin(),datasetSchemaVersion:1,columnId:x.ids()[column]}});

test('a filter hides rows from the sheet and from an analysis, and removing it brings them back',async()=>{
 const x=await fixture(),[line,load]=x.ids(),first=x.pin();
 assert.equal((await summary(x)).result.metrics.sum.value,89);
 await x.act('explorerFilter',{columnId:line,values:{mode:'keep',items:['A']}});
 assert.deepEqual(await x.rowsOf(),[[0,'A',10],[2,'A',12],[5,'A',11]],'source rows keep their numbers');
 assert.equal(x.dataset.shownRows,3);
 const filtered=await summary(x);assert.equal(filtered.result.metrics.sum.value,33);assert.equal(filtered.observations.total,3,'hidden rows are not counted as missing');
 await x.act('explorerFilter',{columnId:load,condition:{operator:'at-least',value:'11'}});
 assert.deepEqual((await x.rowsOf()).map(([index])=>index),[2,5]);
 assert.equal((await x.page({find:5})).found,1);assert.equal((await x.page({find:0})).found,-1);assert.equal((await x.page({allRows:true})).total,6);
 await x.act('explorerFilter',{});assert.equal((await summary(x)).result.metrics.sum.value,89);assert.equal(x.dataset.rowFilter,undefined);
 assert.equal((await x.call('statisticalComputation',{schemaVersion:1,method:'summary',methodVersion:1,source:{...first,datasetSchemaVersion:1,columnId:load}})).result.metrics.sum.value,89,'older versions are untouched');
 await x.act('explorerReplayEdit',{direction:'undo'});assert.equal(x.dataset.shownRows,2,'undo brings the filter back');
});
test('the value list has counts and blanks, and follows only the filters of other columns',async()=>{
 const x=await fixture(),[line,load]=x.ids();
 const values=async(columnId,search)=>{const {items,blanks}=await x.call('explorerValues',{...x.pin(),columnId,...(search?{search}:{})});return [items.map(({label,count})=>label+' '+count),blanks];};
 assert.deepEqual(await values(line),[['A 3','B 2'],1]);assert.deepEqual(await values(load,'2'),[['12 1','20 1','22 1'],0]);
 await x.act('explorerFilter',{columnId:line,values:{mode:'hide',items:['B',null]}});
 assert.deepEqual(await values(line),[['A 3','B 2'],1]);assert.deepEqual(await values(load),[['10 1','11 1','12 1'],0]);
});
test('text, number and blank conditions work like Excel',async()=>{
 const x=await fixture(),[line,load]=x.ids();
 const rows=async(columnId,operator,value,second)=>{await x.act('explorerFilter',{});await x.act('explorerFilter',{columnId,condition:{operator,value,...(second?{second}:{})}});return (await x.rowsOf()).map(([index])=>index);};
 assert.deepEqual(await rows(line,'equals','a'),[0,2,5]);assert.deepEqual(await rows(line,'not-equals','a'),[1,3,4]);assert.deepEqual(await rows(load,'between','11','20'),[1,2,3,5]);
 assert.deepEqual(await rows(load,'less','12'),[0,5]);assert.deepEqual(await rows(load,'begins','1'),[0,2,3,5]);
 await assert.rejects(x.act('explorerFilter',{columnId:load,condition:{operator:'between',value:'1'}}),{code:'INVALID_FILTER'});
});
test('new rows follow the filter, and edits, deleted columns and copies keep it correct',async()=>{
 const x=await fixture(),[line]=x.ids();
 await x.act('explorerFilter',{columnId:line,values:{mode:'keep',items:['A']}});
 await x.act('explorerExtend',{rows:2,columns:[],cells:[{row:6,column:0,value:'A'},{row:6,column:1,value:7},{row:7,column:0,value:'B'},{row:7,column:1,value:9}]});
 assert.equal(x.dataset.shownRows,4);assert.equal((await summary(x)).result.metrics.sum.value,40);
 const page=await x.page({allRows:true,limit:1});
 await x.act('explorerEdit',{rowIndex:0,rowId:page.rows[0].id,columnId:line,value:'B'});assert.equal((await summary(x)).result.metrics.sum.value,30);
 await x.act('explorerBulk',{axis:'column',action:'delete',positions:[0],identities:[line]});
 assert.equal(x.dataset.rowFilter,undefined,'the filter leaves with its column');assert.equal((await summary(x,0)).result.metrics.sum.value,105);
 await x.act('explorerReplayEdit',{direction:'undo'});assert.equal(x.dataset.shownRows,3);
});
test('rows and columns can be deleted, duplicated, cleared and replaced in one step each',async()=>{
 const x=await fixture(),[line,load]=x.ids(),id=async row=>(await x.page({allRows:true})).rows[row].id;
 await x.act('explorerBulk',{axis:'row',action:'delete',positions:[1,3,4],identities:[await id(1),await id(3),await id(4)]});
 assert.deepEqual(await x.rowsOf(),[[0,'A',10],[1,'A',12],[2,'A',11]]);
 await x.act('explorerBulk',{axis:'row',action:'duplicate',positions:[0,1],identities:[await id(0),await id(1)]});
 assert.deepEqual((await x.rowsOf()).map(row=>row[2]),[10,12,10,12,11]);assert.equal(new Set((await x.page({})).rows.map(row=>row.id)).size,5);
 await x.act('explorerBulk',{axis:'column',action:'duplicate',positions:[1],identities:[load]});
 assert.deepEqual(x.dataset.columns.map(({name,type})=>name+' '+type),['Line text','Load number','Load (copy) number']);
 await x.act('explorerFilter',{columnId:load,condition:{operator:'equals',value:'12'}});
 assert.equal((await x.act('explorerBulk',{axis:'column',action:'replace',positions:[1],identities:[load],find:'12',replace:'13',whole:true})).changed,2);
 await x.act('explorerFilter',{});assert.deepEqual((await x.rowsOf()).map(row=>row[2]),[10,13,10,13,11]);
 await x.act('explorerFilter',{columnId:load,condition:{operator:'greater',value:'12'}});
 await x.act('explorerBulk',{axis:'column',action:'clear',positions:[0],identities:[line]});await x.act('explorerFilter',{});
 assert.deepEqual((await x.rowsOf()).map(row=>row[1]),['A',null,'A',null,'A'],'hidden rows are left alone');
 const version=x.dataset.version;assert.equal((await x.act('explorerBulk',{axis:'column',action:'replace',positions:[0],identities:[line],find:'zz',replace:'y'})).unchanged,true);assert.equal(x.dataset.version,version);
 await x.act('explorerBulk',{axis:'column',action:'replace',positions:[0],identities:[line],find:'a',replace:'$& line'});assert.equal((await x.rowsOf())[0][1],'$& line');
 for(let i=0;i<9;i++)await x.act('explorerReplayEdit',{direction:'undo'});
 await assert.rejects(x.act('explorerBulk',{axis:'column',action:'delete',positions:[0,1],identities:x.ids().slice(0,2)}).then(()=>{if(x.dataset.columnCount===0)throw Error();return x.act('explorerBulk',{axis:'column',action:'delete',positions:x.ids().map((_,i)=>i),identities:x.ids()});}));
});
test('a moving range and fixed subgroups close the gaps that a filter leaves',async()=>{
 const x=await fixture([['A',10],['B',90],['A',12],['B',95],['A',11],['A',13]]),[line]=x.ids();
 await x.act('explorerFilter',{columnId:line,values:{mode:'keep',items:['A']}});
 const run=pin=>x.call('statisticalComputation',{schemaVersion:1,method:'i-mr',methodVersion:1,source:{...pin,datasetSchemaVersion:1,columnId:x.ids()[1]},options:{}});
 const filtered=(await run(x.pin())).result.panels[0].stages[0].points;
 assert.deepEqual(filtered.map(point=>point.row),[1,3,5,6]);assert.deepEqual(filtered.map(point=>point.raw),[10,12,11,13]);
});
test('filters and bulk edits survive saving the workspace, and a changed file is refused',async()=>{
 const {DatasetRegistry,datasetReader}=await load('dataset');
 const registry=new DatasetRegistry(),d=registry.register({name:'M',source:{kind:'manual'},rows:[['A',1],['B',2],['A',3]],columns:[{name:'Line',type:'text'},{name:'Load',type:'number'}]});
 registry.revise(d.id,1,{rowFilter:[{columnId:d.columns[0].id,values:{mode:'keep',items:['A']}}]});
 await registry.reviseStructure(d.id,2,{change:{copy:{axis:'column',index:1,count:1}}});
 await registry.reviseStructure(d.id,3,{change:{copy:{axis:'row',index:0,count:2}}});
 await registry.reviseStructure(d.id,4,{change:{rewrite:{columns:[1]}},read:(row,column,value)=>value*2});
 await registry.reviseStructure(d.id,5,{change:{remove:{axis:'row',ranges:[[1,1]]}}});
 await registry.reviseStructure(d.id,6,{restore:1});await registry.reviseStructure(d.id,7,{restore:6});
 const graph=structuredClone(await registry.captureWorkspaceGraph()),next=new DatasetRegistry();
 await next.restoreWorkspaceGraph(structuredClone(graph));
 for(let version=1;version<=8;version++){
  const a=datasetReader(registry.get(d.id,version)),b=datasetReader(next.get(d.id,version)),cells=r=>Array.from({length:r.rowCount},(_,i)=>[r.rowId(i),r.hidden(i),r.value(i,0),r.value(i,1)]);
  assert.deepEqual(cells(b),cells(a));assert.deepEqual(next.get(d.id,version).columns,registry.get(d.id,version).columns);
 }
 assert.equal(next.get(d.id).rowFilter.length,1);assert.equal(next.get(d.id,7).rowFilter,undefined);
 for(const change of [versions=>{delete versions[3].meta.rowFilter;},versions=>{versions[5].structure.remove.ranges=[[0,0]];},versions=>{versions[4].structure.rewrite.columns=[0];},versions=>{versions[1].meta.rowFilter[0].columnId='other';}]){
  const bad=structuredClone(graph);change(bad.datasets[0].versions);await assert.rejects(new DatasetRegistry().restoreWorkspaceGraph(bad));
 }
});
test('every analysis of a filtered sheet equals the same analysis of a sheet with only those rows',async()=>{
 const wave=i=>50+Math.sin(i*1.7)*6+Math.cos(i*.9)*3,rows=Array.from({length:60},(_,i)=>[i%3?'A':'B',wave(i),wave(i)*1.5+i%7,i%5,100,'g'+i%2]);
 const columns=[['Line','text'],['X','number'],['Y','number'],['Defects','integer'],['Size','integer'],['Group','text']].map(([name,type])=>({name,type}));
 const {createWorkerService}=await load('worker-service'),{STATISTICAL_METHODS}=await load('statistical-computation'),service=createWorkerService(),call=async(operation,args)=>service(operation,args);
 const make=(name,data)=>call('register',{input:{name,source:{kind:'manual'},rows:data,columns}});
 const plain=await make('Subset',rows.filter(([line])=>line==='A'));let full=await make('Full',rows);
 full=await call('explorerFilter',{datasetId:full.id,version:1,columnId:full.columns[0].id,values:{mode:'keep',items:['A']}});
 const X=1,Y=2,D=3,S=4,G=5,options={
  summary:[X],histogram:[X],quantiles:[X],'empirical-distribution':[X],'i-mr':[X],'xbar-r':[X,()=>({subgroupSize:5})],'xbar-s':[X,()=>({subgroupSize:5})],'c-chart':[D],
  'u-chart':[D,c=>({exposureColumnId:c[S]})],'p-chart':[D,c=>({exposureColumnId:c[S]})],'np-chart':[D,c=>({exposureColumnId:c[S]})],capability:[X,()=>({specifications:{lsl:30,usl:70},subgroupSize:5})],
  boxplot:[X,c=>({layout:'category',categoryColumnId:c[G]})],violin:[X],density:[X],ecdf:[X],probability:[X],'distribution-fit-comparison':[X],'ecdf-probability':[X],boxviolin:[X],'box-histogram':[X],raincloud:[X,c=>({layout:'category',categoryColumnId:c[G]})],pareto:[D,c=>({columnIds:[c[D]],category:c[G]})],tornado:[X,c=>({layout:'category',columnIds:[c[X]],category:c[D],side:c[G]})],'two-way-anova':[X,c=>({categoryColumnId:c[G],subgroupColumnId:c[D],interaction:false,graphs:['interaction','effects','differences','points','box','probability','residuals','fits']})],'one-way-anova':[X,c=>({layout:'category',categoryColumnId:c[G],graphs:['points','box','interval','differences','probability','residuals','fits']})],'one-sample-t':[X,c=>({columnIds:[c[X],c[Y]],hypothesized:50,graphs:['histogram','points','box','interval']})],'paired-t':[X,c=>({layout:'columns',columnIds:[c[X],c[Y]]})],'two-sample-t':[X,c=>({layout:'columns',columnIds:[c[X],c[Y]]})],'bar-chart':[X,c=>({columnIds:[c[X]],category:c[G]})],'scatter-3d':[X,c=>({x:c[X],y:c[Y],z:c[D]})],'correlation-bubble-matrix':[X,c=>({columnIds:[c[X],c[Y]]})],'scatter-matrix':[X,c=>({columnIds:[c[X],c[Y]]})],'correlation-heatmap':[X,c=>({columnIds:[c[X],c[Y]]})],'paired-alignment':[X],
 };
 const done=[],skipped=[];
 for(const [method,[at,extra=()=>({})]] of Object.entries(options)){
  const {version}=STATISTICAL_METHODS[method];
  const run=async dataset=>{
   const ids=dataset.columns.map(({id})=>id),source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:1,...(method==='paired-alignment'?{xColumnId:ids[X],yColumnId:ids[Y]}:{columnId:ids[at]})};
   const result=await call('statisticalComputation',{schemaVersion:1,method,methodVersion:version,source,options:extra(ids)});
   // Row numbers and identities differ by design. Everything else has to match.
   let text=JSON.stringify([result.result,result.observations],(key,value)=>['row','rows','startRow','sourceRow','sourceIndices','key','keys','id','columnId'].includes(key)?undefined:key==='samples'?value.map(group=>group.map?.(([x,y])=>[x,y])??group):ArrayBuffer.isView(value)?[...value]:value);
   text=text.replace(/[0-9a-f]{64}/g,'key').replace(/\(rows? [\d, …]+\)/g,'(rows)');
   ids.forEach((id,i)=>{text=text.replaceAll(id,'column'+i);});
   return text;
  };
  let expected;
  try{expected=await run(plain);}catch(error){skipped.push(method+': '+error.message);continue;}
  assert.equal(await run(full)===expected,true,method+' uses only the shown rows');done.push(method);
 }
 assert.deepEqual(skipped,[]);assert.equal(done.length,Object.keys(options).length);
});
