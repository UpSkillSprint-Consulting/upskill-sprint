const {test}=require('node:test');
const assert=require('node:assert/strict');
const factors=['Temperature','Time','Pressure'].map(name=>({name,type:'continuous',low:-1,high:1}));
const plan={version:7,family:'central-composite',name:'Seal strength design',response:'Strength',
 factors,replicates:1,centersPerBlock:2,axialCenters:2,alphaMode:'rotatable',inscribed:false,axialBlock:false,
 blocks:'one',seed:28,randomize:false};
const near=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<tolerance,`${actual} differs from ${expected}`);

test('DOE surface schedules match the central-composite and Box–Behnken construction',async()=>{
 const {factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const ccd=factorialSchedule(plan);
 near(ccd.recipe.alpha,8**.25);
 assert.equal(ccd.runs.length,18);
 assert.equal(ccd.runs.filter(row=>row.point==='Axial').length,6);
 assert.equal(ccd.runs.filter(row=>row.point==='Center').length,4);
 const cube=factorialSchedule({...plan,alphaMode:'face',axialBlock:true});
 assert.ok(cube.runs.every(row=>row.settings.every(value=>[-1,0,1].includes(value))));
 assert.deepEqual([...new Set(cube.runs.filter(row=>row.stage==='Axial').map(row=>row.block))],[2]);
 const orthogonal=factorialSchedule({...plan,alphaMode:'orthogonal',axialBlock:true});
 const [cubeRows,axialRows]=[1,2].map(block=>orthogonal.runs.filter(row=>row.block===block));
 const moment=rows=>rows.reduce((sum,row)=>sum+row.codes[0]**2/rows.length,0);
 near(moment(cubeRows),moment(axialRows));
 const inside=factorialSchedule({...plan,inscribed:true});
 assert.ok(inside.runs.every(run=>run.settings.every(value=>Math.abs(value)<=1)));
 near(inside.runs[0].settings[0],-1/ccd.recipe.alpha);
 const mixed=factorialSchedule({...plan,factors:[...factors,{name:'Film',type:'categorical',low:'A',high:'B'}]});
 assert.equal(mixed.runs.length,36);
 assert.equal(mixed.runs.filter(row=>row.settings.at(-1)==='A').length,18);
 const box=factorialSchedule({...plan,family:'box-behnken',axialCenters:0});
 assert.equal(box.runs.length,14);
 assert.equal(new Set(box.runs.slice(0,12).map(row=>row.codes.join(','))).size,12);
 assert.ok(box.runs.slice(0,12).every(row=>row.codes.filter(Boolean).length===2));
 assert.throws(()=>factorialSchedule({...plan,alphaMode:'manual',alpha:12}),/custom alpha/);
});

async function register(sheet,binary=false,scenario=[0,0,0]){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService(),dataset=api('register',{input:sheet});
 const ids=Object.fromEntries(dataset.columns.map(column=>[column.name,column.id]));
 const factors=['Temperature','Time','Pressure'].map(name=>({id:ids[name],levels:[-1,1]}));
 const request={schemaVersion:1,methodVersion:1,method:'doe-factorial',
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:ids.Strength},
  options:{family:'response-surface',order:2,confidence:90,factors,runColumnId:ids['Run ID'],blockColumnId:ids.Block,
   columnIds:[ids.Strength,...factors.map(factor=>factor.id),ids.Block,ids['Run ID'],...(binary?[ids.Trials]:[])],
   prediction:scenario,surfaceView:{axes:[0,1],held:[null,null,0],plot:'3d'},
   ...(binary?{responseMode:'events',responseOptions:{trials:ids.Trials}}:{})}};
 return {api,dataset,request,fit:()=>api('statisticalComputation',request)};
}
const bowl=([x,y,z])=>26+2*x+3*y-z+x*y+4*x*x+2*y*y+z*z;

test('DOE models the quadratic surface, masks unsupported cells and reopens the pinned slice',async()=>{
 const {factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {RESPONSE_SURFACE_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {factorialCsv}=await import('../pyplot/core/doe-render.mjs');
 const {surfaceFigure}=await import('../pyplot/core/doe-surface-render.mjs');
 const sheet=factorialWorksheet(plan);
 const scheduled=factorialSchedule(plan).runs;
 let center=0;
 sheet.rows.forEach((row,i)=>{
  row[9]=bowl(scheduled[i].codes)+(scheduled[i].point==='Center'?[.1,-.1,.2,-.2][center++]:0);
 });
 const service=await register(sheet,false,[1.6,1.6,0]),fit=await service.fit(),result=fit.result;
 const values=Object.fromEntries(result.coefficients.map(term=>[term.name,term.estimate]));
 near(values.Constant,26);near(values['Temperature²'],4);near(values['Temperature × Time'],1);
 assert.ok(result.curvature.f>1);
 assert.equal(result.scenario.outside,true);
 const grid=result.surfaceGrid;
 near(grid.z[15][15],26);assert.equal(grid.z[0][0],null);
 const graph=defaultGraphOptions();
 assert.equal(surfaceFigure(fit,graph,800,500,true).traces[0].type,'surface');
 assert.ok(surfaceFigure(fit,graph,800,500,false).traces.some(trace=>trace.mode==='lines'));
 assert.match(factorialCsv(fit).join(''),/Response-surface grid/);
 const saved={id:'surface',kind:'doe-factorial',title:'Seals',graph,request:fit.request,policy:'manual'};
 const archive=await service.api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:{
  schemaVersion:RESPONSE_SURFACE_WORKSPACE_VERSION,documents:[saved],open:['surface'],active:'surface',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}
 }}});
 const reopen=createWorkerService({portableImportsEnabled:true});
 const restored=await reopen('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await reopen('statisticalComputation',restored.configuration.results.documents[0].request),fit);
});

test('Binary surface fits numeric curvature and bounds probability predictions',async()=>{
 const {factorialWorksheet,factorialSchedule}=await import('../pyplot/core/doe-design.mjs');
 const settings={...plan,family:'box-behnken',axialCenters:0};
 const sheet=factorialWorksheet(settings),runs=factorialSchedule(settings).runs,n=100000;
 sheet.columns.push({name:'Trials',type:'integer'});
 for(const [i,run] of runs.entries()){
  const eta=(bowl(run.codes)-26)/10;
  sheet.rows[i][9]=Math.round(n/(1+Math.exp(-eta)));
  sheet.rows[i].push(n);
 }
 const service=await register(sheet,true),fit=await service.fit(),{result}=fit;
 near(result.scenario.estimate,.5,1e-5);
 near(result.coefficients.find(row=>row.name==='Temperature²').estimate,.4,1e-4);
 assert.ok(result.curvature.deviance>0);
 assert.ok(result.scenario.confidence.every(value=>value>0&&value<1));
 assert.ok(result.surfaceGrid.z.flat().every(value=>value===null||value>=0&&value<=1));
 const {normalizeResultWorkspace,RESPONSE_SURFACE_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const document={id:'binary',kind:'doe-factorial',title:'Binary fit',graph:defaultGraphOptions(),request:fit.request,policy:'manual'};
 const results={schemaVersion:RESPONSE_SURFACE_WORKSPACE_VERSION,documents:[document],open:['binary'],active:'binary',
  layout:{navigator:23,results:58,navigatorCollapsed:false,worksheetCollapsed:false}};
 assert.equal(normalizeResultWorkspace(results).documents[0].request.options.responseMode,'events');
 const archive=await service.api('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const reopened=createWorkerService({portableImportsEnabled:true});
 const restored=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:archive.blob});
 assert.deepEqual(await reopened('statisticalComputation',restored.configuration.results.documents[0].request),fit);
});

test('Axial augmentation adds a separate stage with source lineage and preserves measured rows',async()=>{
 const {factorialWorksheet}=await import('../pyplot/core/doe-design.mjs');
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const api=createWorkerService();
 const sheet=factorialWorksheet({...plan,version:1,generators:[]});
 sheet.rows[0][9]=42;
 const base=api('register',{input:sheet});
 const request={datasetId:base.id,version:base.version,name:'Seal strength axial stage',seed:55,randomize:true,
  alphaMode:'manual',alpha:2,axialCenters:2};
 const preview=api('doeAxial',{...request,action:'preview'});
 assert.equal(preview.original,sheet.rows.length);
 assert.equal(preview.added,8);
 assert.deepEqual(preview.limits.map(row=>row.slice(1)),[[-2,2],[-2,2],[-2,2]]);
 const augmented=api('doeAxial',{...request,action:'apply',registrationKey:'axial-fixture-2026'});
 assert.equal(augmented.source.parentDatasetId,base.id);
 assert.equal(augmented.source.parentVersion,base.version);
 const columns=api('range',{datasetId:augmented.id,version:augmented.version,offset:0,limit:augmented.rowCount}).columns;
 const rows=Array.from({length:augmented.rowCount},(_,i)=>columns.map(column=>column.values[i]));
 assert.deepEqual(rows[0],[...sheet.rows[0],'Factorial']);
 assert.ok(rows.slice(sheet.rows.length).every(row=>row[9]===null&&row.at(-1)==='Axial'));
 assert.equal(api('doeAxial',{...request,action:'apply',registrationKey:'axial-fixture-2026'}).id,augmented.id);
});
