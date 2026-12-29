const {test}=require('node:test');
const assert=require('node:assert/strict');

const factors=['Temperature','Chocolate','Sugar','Time'].map(name=>({name,type:'continuous',low:-1,high:1}));
const design={version:6,family:'split-plot',name:'Baking batches',response:'Strength',factors,
 hardFactors:[0],subplotReplicates:1,replicates:2,blocks:'one',centersPerBlock:0,generators:[],seed:42,randomize:true};
const near=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);

async function runFixture(input){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService();
 const dataset=api('register',{input});
 const ids=Object.fromEntries(dataset.columns.map(column=>[column.name,column.id]));
 const factors=['Temperature','Chocolate'].map(name=>({id:ids[name],levels:[-1,1]}));
 const blockColumnId=ids.Block??null,runColumnId=ids['Run ID']??null;
 const splitPlot={hardFactors:[0],wholePlotColumnId:ids['Whole plot'],subplotColumnId:ids.Subplot};
 const options={family:'split-plot',order:2,factors,blockColumnId,runColumnId,splitPlot,
  columnIds:[ids.Strength,...factors.map(factor=>factor.id),...([blockColumnId,runColumnId].filter(Boolean)),ids['Whole plot'],ids.Subplot],
  diagnostics:['whole-plots','fits'],prediction:[1,1],confidence:91};
 const request={schemaVersion:1,methodVersion:1,method:'doe-factorial',options,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids.Strength}};
 return {api,dataset,request,fit:()=>api('statisticalComputation',request)};
}

test('Split-plot restricted randomization reproduces the published 32-run design by point set',async()=>{
 const {factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const {runs}=factorialSchedule(design);
 assert.equal(runs.length,32);
 const groups=[...Map.groupBy(runs,row=>row.wholePlot).values()];
 assert.equal(groups.length,4);
 assert.deepEqual(groups.map(group=>group[0].codes[0]).sort(),[-1,-1,1,1]);
 for(const group of groups){
  assert.equal(group.length,8);
  assert.equal(new Set(group.map(row=>row.codes[0])).size,1);
  assert.equal(new Set(group.map(row=>row.codes.slice(1).join(','))).size,8);
  assert.equal(group.at(-1).order-group[0].order,7);
 }
 assert.deepEqual(factorialSchedule(design).runs,runs);
 assert.notDeepEqual(factorialSchedule({...design,seed:43}).runs.map(row=>row.id),runs.map(row=>row.id));
 const blocked=factorialSchedule({...design,blocks:'replicate',subplotReplicates:2}).runs;
 assert.deepEqual(blocked.map(row=>row.block),[...Array(32).fill(1),...Array(32).fill(2)]);
 assert.ok([...Map.groupBy(blocked,row=>row.wholePlot).values()].every(plot=>plot.length===16));
 const fraction=factorialSchedule({...design,generators:[{mask:7,sign:-1}]}).runs;
 assert.equal(fraction.length,16);
 assert.ok(fraction.every(({codes:[a,b,c,d]})=>d===-a*b*c));
 assert.throws(()=>factorialSchedule({...design,hardFactors:[0,1,2,3]}),/one base factor easy/);
});

test('Balanced DOE uses both exact strata and pins generated design, options and CSV through save and reopen',async()=>{
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {SPLIT_PLOT_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {factorialCsv}=await import('../pyplot/core/doe-render.mjs');
 const sheet=factorialWorksheet({...design,factors:factors.slice(0,2)});
 for(const row of sheet.rows){
  const [wp,,a,b]=row.slice(6),whole=[-3,-2,3,2][wp-1],within=[1,-1,-1,1][wp-1];
  row[10]=10+2*a+3*b+a*b+whole+within*b;
 }
 const service=await runFixture(sheet);
 const fit=await service.fit(),result=fit.result;
 assert.equal(result.method,'balanced');
 assert.equal(result.wholeDF,2);
 assert.equal(result.subplotDF,2);
 near(result.wholeMS,26);near(result.subplotMS,4);near(result.wholeVariance,11);
 const [constant,a,b,ab]=result.coefficients;
 near(constant.estimate,10);near(a.estimate,2);near(b.estimate,3);near(ab.estimate,1);
 assert.equal(a.stratum,'Whole plot');assert.equal(b.stratum,'Subplot');assert.equal(ab.stratum,'Subplot');
 near(a.adjustedSS,32);near(b.adjustedSS,72);
 near(a.se,Math.sqrt(26/8));near(b.se,Math.sqrt(4/8));assert.notEqual(a.se,Math.sqrt(15/8));
 near(result.scenario.estimate,16);
 assert.ok(a.p>0&&a.p<1);
 const saved={id:'plot',kind:'doe-factorial',title:'Baking',graph:defaultGraphOptions(),request:fit.request,policy:'manual'};
 const archive=await service.api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:SPLIT_PLOT_WORKSPACE_VERSION,documents:[saved],open:['plot'],active:'plot',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const reopen=createWorkerService({portableImportsEnabled:true});
 const restored=await reopen('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await reopen('statisticalComputation',restored.configuration.results.documents[0].request),fit);
 const csv=factorialCsv(fit).join('');
 assert.match(csv,/"Split-plot error strata"/);assert.match(csv,/"Whole plot","Subplot"/);
});

function unequalBatches(){
 const types=['integer','integer','number','number','number'];
 const columns=['Whole plot','Subplot','Temperature','Chocolate','Strength'].map((name,i)=>({name,type:types[i]}));
 const rows=Array.from({length:4},(_,i)=>Array.from({length:i%2?4:2},(_,j)=>{
  const a=i<2?-1:1,b=j%2?1:-1;
  return [i+1,j+1,a,b,100+2*a+3*b+a*b+(i%2?4:-4)+(i%2?-.5:1)*b];
 })).flat();
 return {name:'Unequal baking batches',source:{kind:'manual'},columns,rows};
}

test('Unequal custom split plots match independent REML contrasts and validate whole-plot assignments',async()=>{
 const sheet=unequalBatches();
 const fit=await (await runFixture(sheet)).fit();
 const result=fit.result;
 assert.equal(result.method,'reml');
 assert.equal(result.wholeDF,2);assert.equal(result.subplotDF,6);
 // Within-plot RSS is 6 on 6 df. Each difference between the two independent
 // batch means at a hard setting is 8, with variance 2*tau + (1/2 + 1/4)*sigma.
 near(result.subplotMS,1,1e-5);
 near(result.wholeVariance,(64-.75)/2,1e-4);
 near(result.coefficients[1].estimate,2);
 near(result.coefficients[2].estimate,3);
 near(result.coefficients[0].estimate,100+4*((1/(31.625+.25))-(1/(31.625+.5)))/((1/(31.625+.25))+(1/(31.625+.5))),1e-5);
 assert.equal(result.coefficients[2].df,2);
 sheet.rows[0][4]=null;
 const missing=await (await runFixture(sheet)).fit();
 assert.equal(missing.result.excluded.missing,1);
 assert.equal(missing.result.method,'reml');
 sheet.rows[0][2]=1;
 await assert.rejects((await runFixture(sheet)).fit(),/changes a hard-to-change setting/);
 sheet.rows[0][2]=-1;sheet.rows[0][1]=2;
 await assert.rejects((await runFixture(sheet)).fit(),/repeats a subplot ID/);
 const unreplicated=unequalBatches();
 unreplicated.rows=unreplicated.rows.filter(([batch])=>batch===1||batch===3);
 await assert.rejects((await runFixture(unreplicated)).fit(),/independent whole-plot replication/);
});

test('Unequal split-plot expected mean squares match desktop results and reopen with the chosen method',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {SPLIT_PLOT_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const sheet=unequalBatches();
 const fit=async (input,inference='ems')=>{
  const {api,request}=await runFixture(input);
  request.options.splitPlot.inference=inference;
  return {api,data:await api('statisticalComputation',request)};
 };
 const {api,data}=await fit(sheet);
 assert.equal(data.result.method,'ems');
 near(data.result.subplotMS,1);
 near(data.result.coefficients[3].df,6);
 near(data.result.coefficients[3].p,.01339996471233105);
 near(data.result.coefficients[1].se,Math.sqrt(8));
 const archive=await api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:SPLIT_PLOT_WORKSPACE_VERSION,
  documents:[{id:'unequal',kind:'doe-factorial',title:'Unequal batches',graph:defaultGraphOptions(),request:data.request,policy:'manual'}],
  open:['unequal'],active:'unequal',layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const opened=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 const pinned=opened.configuration.results.documents[0].request;
 assert.equal(pinned.options.splitPlot.inference,'ems');
 assert.deepEqual(await restored('statisticalComputation',pinned),data);
 sheet.rows[0][4]=null;
 const {data:missing}=await fit(sheet);
 near(missing.result.wholeMS,56.75);
 near(missing.result.coefficients[1].se,2.66516885018567);
 near(missing.result.coefficients[1].adjustedSS,18.77777777777778);
 assert.equal(missing.result.coefficients[1].p.toFixed(3),'0.604');
 near(missing.result.subplotMS,.6);
 near(missing.result.coefficients[2].estimate,2.75);
 near(missing.result.coefficients[3].estimate,1.25);
 near(missing.result.coefficients[3].se,.25);
 near(missing.result.coefficients[3].p,.004104715980053);
 const {data:legacy}=await fit(sheet,'strata');
 near(legacy.result.coefficients[1].se,2.576941016011038);
 const otherMissing=unequalBatches();
 otherMissing.rows[0][4]=93;
 otherMissing.rows[3][4]=null;
 const {data:alternate}=await fit(otherMissing);
 assert.equal(alternate.result.coefficients[1].se.toFixed(2),'2.68');
 assert.equal(alternate.result.coefficients[1].p.toFixed(3),'0.584');
 sheet.rows[8][4]=null;
 const {data:twoMissing}=await fit(sheet);
 assert.equal(twoMissing.result.coefficients[1].se.toFixed(2),'2.60');
 assert.equal(twoMissing.result.coefficients[1].p.toFixed(3),'0.607');
 const boundary=unequalBatches();
 [null,100.25,96.5,99.5,96.5,99.5,97,107,98.5,105.5,98.5,105.5].forEach((value,i)=>{boundary.rows[i][4]=value;});
 const {data:negative}=await fit(boundary);
 assert.ok(negative.result.wholeVariance<0);
 assert.equal(negative.result.coefficients[1].se.toFixed(3),'0.181');
 assert.equal(negative.result.coefficients[1].p.toFixed(3),'0.001');
});
