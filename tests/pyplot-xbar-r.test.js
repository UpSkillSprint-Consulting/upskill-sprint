const assert=require('node:assert/strict');
const camshaft=require('./fixtures/pyplot-camshaft-length.json');
const {test}=require('node:test');

async function fixture(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const dataset=await worker('register',{input:{name:'Xbar–R reference',source:{kind:'sample'},columns,rows}});
 const ids=dataset.columns.map(column=>column.id);
 const run=(options={})=>worker('statisticalComputation',{schemaVersion:1,method:'xbar-r',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:options.measurements?.[0]??ids[0]},options});
 return {worker,run,ids,createWorkerService};
}
const numeric=name=>({name,type:'number'});
const categorical=name=>({name,type:'text'});
const close=(actual,expected,tolerance=1e-8)=>assert.ok(Math.abs(actual-expected)<tolerance,actual+' should equal '+expected);
const first=data=>data.result.panels[0].stages[0];

test('Xbar–R computes Xbar and R from the same subgroups in both worksheet layouts',async()=>{
 const {run,ids}=await fixture([numeric('Reading'),categorical('Batch')],[[9,'A'],[11,'A'],[10,'B'],[12,'B'],[11,'C'],[15,'C']]);
 const long=first(await run({subgroupColumnId:ids[1]}));
 const fixed=first(await run({subgroupSize:2}));
 const wideFixture=await fixture([numeric('One'),numeric('Two')],[[9,11],[10,12],[11,15]]);
 const wide=first(await wideFixture.run({layout:'wide',measurements:wideFixture.ids}));
 const summary=stage=>stage.points.map(point=>[point.value,point.range,point.n]);
 assert.deepEqual(summary(long),[[10,2,2],[11,2,2],[13,4,2]]);
 assert.deepEqual(summary(fixed),summary(long));
 assert.deepEqual(summary(wide),summary(long));
 close(long.sigma,(8/3)/(2/Math.sqrt(Math.PI)));
 close(long.i.center,34/3);
 close(long.i.upper,34/3+3*long.sigma/Math.sqrt(2));
 close(long.mr.center,8/3);
 assert.deepEqual(long.points[2].members.map(member=>member.row),[5,6]);
 assert.deepEqual(wide.points[2].members.map(member=>member.columnId),wideFixture.ids);
});

test('Xbar–R uses actual sizes for limits and supports pooled sigma, baseline omission and historical parameters',async()=>{
 const cases=[[8,'A'],[10,'A'],[16,'B'],[17,'B'],[18,'B'],[31,'C'],[null,'C']];
 const {run,ids}=await fixture([numeric('Reading'),categorical('Batch')],cases);
 const options={subgroupColumnId:ids[1],estimator:'pooled',unbias:false};
 const actual=first(await run(options));
 close(actual.sigma,Math.sqrt(4/3));
 assert.deepEqual(actual.points.map(point=>point.n),[2,3,1]);
 assert.ok(actual.points[0].i.upper>actual.points[1].i.upper);
 assert.equal(actual.points[2].range,null);
 assert.equal(actual.points[2].mr.upper,null);
 assert.ok(first(await run({...options,unbias:true})).sigma>actual.sigma);
 const fixed=first(await run({...options,limitsSize:3,historical:{sigma:2}}));
 close(fixed.points[0].i.upper,fixed.points[1].i.upper);
 close(fixed.points[0].mr.center,2*1.693);
 assert.deepEqual(fixed.subgroupSizeWarning,{min:1,max:3});
 assert.equal(actual.subgroupSizeWarning,null);
 const baseline=first(await run({...options,estimateMode:'omit',estimateRows:'2'}));
 close(baseline.sigma,Math.sqrt(2));
 assert.equal(baseline.points[1].estimate,false);
 assert.equal(baseline.points[1].value,17);
});

test('control-chart display limits decimal precision without changing the measurements',async()=>{
 const {run}=await fixture([numeric('Reading')],[[8.12345],[10.12345],[9.2],[12.4]]);
 const {imrFigure,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const data=await run({subgroupSize:2});
 const graph={...defaultGraphOptions(),formatting:{adaptive:{decimals:6}}};
 const {traces,layout}=imrFigure(data,graph,720,345,null,'i');
 const observations=traces.find(trace=>trace.name==='Subgroup mean');
 assert.equal(observations.y[0],9.12345);
 assert.deepEqual(observations.customdata.map(row=>row[4]),['9.12','10.80']);
 assert.equal(layout.yaxis.tickformat,'.2~f');
 assert.match(layout.annotations.find(annotation=>annotation.text.startsWith('CL ')).text,/^CL \d+\.\d{2}$/);
 const stored=imrWorksheet(data,'points');
 assert.equal(stored.rows[0][stored.columns.findIndex(column=>column.name==='Subgroup mean')],9.12345);
});

test('Xbar–R rejects stages that start inside a long-layout subgroup',async()=>{
 const {run,ids}=await fixture([numeric('Reading'),categorical('Batch'),categorical('Phase')],
  [[8,'A','Before'],[10,'A','Before'],[14,'A','After'],[16,'A','After']]);
 const split=/stage starting at worksheet row 3 splits the subgroup starting at row 1/;
 await assert.rejects(run({stageColumnId:ids[2],subgroupColumnId:ids[1]}),split);
 await assert.rejects(run({stageColumnId:ids[2],subgroupSize:4,stageStart:'first',stageValues:['After']}),split);
 const aligned=await run({stageColumnId:ids[2],subgroupSize:2});
 assert.deepEqual(aligned.result.panels[0].stages.map(stage=>[stage.startRow,stage.points[0].n]),[[1,2],[3,2]]);
});

test('Xbar–R exports combined stage sigma and Test 1 flags at zero estimated variation',async()=>{
 const {imrCsv,imrFigure,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const fixtureA=await fixture([numeric('Reading')],[[8],[10],[14],[16],[23],[25]]);
 const extended=await fixtureA.run({subgroupSize:2,extended:'between-within'});
 const stage=first(extended);
 assert.notEqual(stage.guideSigma,stage.i.scale);
 const stores=(table,name)=>table.rows.map(row=>row[table.columns.findIndex(column=>column.name===name)]);
 assert.deepEqual(stores(imrWorksheet(extended,'stages'),'Combined sigma'),[stage.guideSigma]);
 assert.deepEqual(stores(imrWorksheet(extended,'points'),'Combined sigma'),Array(3).fill(stage.guideSigma));
 const fixtureB=await fixture([numeric('Reading')],[[10],[10],[11],[12]]);
 const zero=await fixtureB.run({subgroupSize:2,estimateMode:'include',estimateRows:'1',
  individualRules:[{id:1,k:3},{id:2,k:2}]});
 assert.equal(first(zero).sigma,0);
 const signals=imrWorksheet(zero,'signals');
 assert.deepEqual(stores(signals,'Xbar test 1'),[1]);
 assert.deepEqual(stores(signals,'R test 1'),[1]);
 assert.deepEqual(stores(signals,'Xbar test 2'),[null]);
 const zeroChart=imrFigure(zero,defaultGraphOptions(),420,345,null,'i');
 assert.deepEqual(zeroChart.layout.annotations.map(annotation=>annotation.text),['CL / LCL / UCL 10']);
 const [header,flagged]=imrCsv(zero,true).join('').trimEnd().split('\r\n').map(line=>line.split(','));
 assert.equal(flagged[header.indexOf('"Xbar test 1"')],'1');
 assert.equal(flagged[header.indexOf('"R test 1"')],'1');
});

test('Xbar–R dates, extended limits, both standalone figures and workspace replay',async()=>{
 const {parseIsoDate}=await import('../pyplot/core/temporal.mjs');
 const before=parseIsoDate('2026-11-01'),after=before+1;
 const {run,ids,worker,createWorkerService}=await fixture([numeric('Reading'),{name:'Phase',type:'date'}],
  [[8,before],[10,before],[9,before],[10,before],[18,after],[20,after],[17,after],[19,after]]);
 const options={subgroupSize:2,stageColumnId:ids[1],stageStart:'first',stageValues:['2026-11-02'],
  stageHistorical:[{stage:'2026-11-02',startRow:5,mean:19}],sigmaGuides:[1,2],
  individualRules:[{id:1,k:3},{id:2,k:2}]};
 const data=await run({...options,extended:'between-within'});
 const stages=data.result.panels[0].stages;
 assert.deepEqual(stages.map(phase=>[phase.label,phase.startRow]),[['2026-11-01',1],['2026-11-02',5]]);
 assert.equal(stages[1].i.center,19);
 const minmax=await run({...options,extended:'min-max',extremeCount:1});
 assert.notEqual(first(minmax).i.upper,first(data).i.upper);
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {XBAR_R_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {imrFigure,imrSourceRows,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),imr:{layout:'separate'}}};
 for(const key of ['i','mr']){
  const figure=imrFigure(data,graph,800,360,null,key);
  assert.equal(figure.layout.yaxis2,undefined);
  assert.deepEqual([...new Set(figure.traces.map(trace=>trace.meta).filter(Boolean))],[key]);
 }
 assert.deepEqual(imrSourceRows(stages[1],0,'mr',2),[5,6]);
 const table=imrWorksheet(data,'points');
 assert.ok(table.columns.some(column=>column.name==='Subgroup size'));
 assert.deepEqual(table.rows.map(row=>row[table.columns.findIndex(column=>column.name==='Subgroup size')]),[2,2,2,2]);
 const results={schemaVersion:XBAR_R_WORKSPACE_VERSION,open:['xbar'],active:'xbar',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'xbar',kind:'xbar-r',title:'Xbar–R Chart',request:data.request,policy:'manual',graph}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const restored=createWorkerService({portableImportsEnabled:true});
 const archive=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 const [saved]=archive.configuration.results.documents;
 assert.equal(saved.graph.formatting.imr.layout,'separate');
 assert.deepEqual(await restored('statisticalComputation',saved.request),data);
});

test('automatic subgroup Box-Cox reports a fitted lambda on the pooled objective',async()=>{
 const {run}=await fixture([numeric('Reading')],[[1],[2],[10],[20],[3],[6],[40],[80],[8],[16]]);
 const phase=first(await run({subgroupSize:2,boxCox:'auto',roundLambda:false}));
 assert.ok(phase.boxCoxFit.estimate!==null);
 assert.ok(Math.abs(phase.lambda)<.001);
 assert.ok(phase.boxCoxFit.lower<phase.lambda&&phase.boxCoxFit.upper>phase.lambda);
});

test('automatic subgroup Box-Cox matches desktop Minitab 22.21 intervals and lambda at displayed precision',async()=>{
 const pairs=[[1,2],[3,6],[10,20],[40,80],[8,16]];
 const references=[
  [pairs,[0,-.30,.33,0]],
  [[...pairs,[1000000]],[.39,.04,.81,.5]],
  [[...pairs,[3,6,24]],[-.03,-.44,.33,0]],
  [[[1,2],[1.2,2.2],[1.5,2.5],[2,3],[3,4]],[.89,-.38,2.15,1]],
  [[[11.5,16.04],[13.03,11.87],[15.08,12.11],[14.72,11.32],[10.94,13.79]],[-1.58,null,4.65,-2]],
 ];
 const {imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 for(const [groups,[estimate,lower,upper,lambda]] of references){
  const {run,ids}=await fixture([numeric('Reading'),numeric('Batch')],
   groups.flatMap((group,index)=>group.map(value=>[value,index+1])));
  const data=await run({subgroupColumnId:ids[1],boxCox:'auto'});
  const fit=first(data).boxCoxFit;
  assert.equal(fit.lambda,lambda);
  for(const [key,expected] of Object.entries({estimate,lower,upper})){
   if(expected===null)assert.equal(fit[key],null);
   else close(fit[key],expected,.005);
  }
  const worksheet=imrWorksheet(data,'stages');
  for(const [bound,value] of [['lower',fit.lower],['upper',fit.upper]]){
   const column=worksheet.columns.findIndex(column=>column.name==='Box-Cox 95% '+bound);
   assert.equal(worksheet.rows[0][column],value);
  }
 }
 const flat=await fixture([numeric('Reading')],[[98],[100],[99],[101],[100],[102],[101],[103],[102],[104]]);
 const flatFit=first(await flat.run({subgroupSize:2,boxCox:'auto'})).boxCoxFit;
 close(flatFit.estimate,.92,.005);
 assert.deepEqual(flatFit,{lambda:flatFit.estimate,estimate:flatFit.estimate,lower:null,upper:null});
 const camshaftFixture=await fixture(camshaft.columns.map(numeric),camshaft.rows);
 const camshaftPhase=first(await camshaftFixture.run({subgroupColumnId:camshaftFixture.ids[3],boxCox:'auto'}));
 assert.deepEqual(camshaftPhase.boxCoxFit,{lambda:5,estimate:5,lower:null,upper:null});
});

test('Minitab Camshaft Length reference reproduces all published signals',async()=>{
 const {run,ids}=await fixture(camshaft.columns.map(numeric),camshaft.rows);
 const subgroupValues=camshaft.rows.map(row=>row[3]);
 const machineValues=[0,1,2].map(machine=>camshaft.rows.map(row=>row[machine]));
 const result=await run({measurements:ids.slice(0,3),subgroupColumnId:ids[3],
  individualRules:[{id:1,k:3},{id:2,k:9},{id:7,k:15}],rangeRules:[{id:1,k:3},{id:2,k:9}]});
 assert.deepEqual(result.result.panels.map(panel=>panel.stages.flatMap(stage=>stage.points
  .filter(point=>point.iSignals.length).map(point=>point.position))),[[8],[],[2,14]]);
 assert.ok(result.result.panels.every(panel=>panel.stages.every(stage=>stage.points.every(point=>!point.mrSignals.length))));
 const summarize=data=>data.stages.flatMap(stage=>stage.points.map(point=>[
  point.n,point.value,point.range,point.i.lower,point.i.upper,point.mr.lower,point.mr.upper,
  point.iSignals.map(signal=>signal.id),point.mrSignals.map(signal=>signal.id),
 ]));
 const groups=[];
 for(const [index,id] of subgroupValues.entries()){
  if(!index||subgroupValues[index-1]!==id)groups.push([]);
  groups.at(-1).push(index);
 }
 assert.ok(groups.every(group=>group.length===5));
 for(const [machine,series] of machineValues.entries()){
  const wide=await fixture(Array.from({length:5},(_,index)=>numeric('Reading '+(index+1))),
   groups.map(indices=>indices.map(index=>series[index])));
  const replay=await wide.run({layout:'wide',measurements:wide.ids,
   individualRules:[{id:1,k:3},{id:2,k:9},{id:7,k:15}],rangeRules:[{id:1,k:3},{id:2,k:9}]});
  assert.deepEqual(summarize(replay.result.panels[0]),summarize(result.result.panels[machine]));
  assert.deepEqual(replay.result.panels[0].stages[0].points[0].members.map(member=>member.columnId),wide.ids);
 }
});
