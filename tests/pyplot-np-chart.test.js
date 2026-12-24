const assert=require('node:assert/strict');
const {test}=require('node:test');
const bulbs=require('./fixtures/pyplot-np-chart-sample.json');
const {defectiveRecords}=require('./fixtures/pyplot-p-chart-samples.json');

const rules=[{id:1,k:3},{id:2,k:9},{id:3,k:6},{id:4,k:14}];
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-10,actual+' differs from '+expected);

async function sample(counts,sizes){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const columns=['Defectives','Inspected','Subgroup ID','Stage'].map(name=>({name,type:name==='Stage'?'text':'number'}));
 const rows=counts.map((count,i)=>[count,sizes[i],101+i,i<8?'Before':'After']);
 const dataset=await worker('register',{input:{name:'Inspection sample',source:{kind:'sample'},columns,rows}});
 const [columnId,exposureColumnId,stampColumnId,stageColumnId]=dataset.columns.map(column=>column.id);
 const source={datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId};
 const run=(options={},method='np-chart')=>worker('statisticalComputation',{schemaVersion:1,method,methodVersion:1,source,
  options:{exposureColumnId,...options}});
 return {run,stampColumnId,stageColumnId};
}

test('Defective Light Bulbs reproduces the published sample 16 signal and count limits',async()=>{
 const {run,stampColumnId}=await sample(bulbs.defectives,bulbs.defectives.map(()=>bulbs.size));
 const result=await run({individualRules:rules.slice(0,2),stampColumnIds:[stampColumnId]});
 const [stage]=result.result.panels[0].stages;
 assert.equal(result.observations.included,24);
 assert.deepEqual(stage.points.map(point=>point.value),bulbs.defectives);
 const mean=bulbs.defectives.reduce((sum,count)=>sum+count,0)/24;
 const sigma=Math.sqrt(mean*(1-mean/bulbs.size));
 close(stage.points[0].i.center,mean);
 close(stage.points[0].i.lower,Math.max(0,mean-3*sigma));
 close(stage.points[0].i.upper,mean+3*sigma);
 assert.deepEqual(stage.points.filter(point=>point.iSignals.length).map(point=>[point.row,...point.iSignals.map(rule=>rule.id)]),[[16,1]]);
});

test('Defective Records keeps raw counts, varying and straight limits, and the published binomial diagnostic',async()=>{
 const {run,stageColumnId}=await sample(defectiveRecords.defectives,defectiveRecords.sizes);
 const [stage]=(await run()).result.panels[0].stages;
 const total=values=>values.reduce((sum,value)=>sum+value,0);
 const p=total(defectiveRecords.defectives)/total(defectiveRecords.sizes);
 for(const [i,point] of stage.points.entries()){
  const n=defectiveRecords.sizes[i],sigma=Math.sqrt(n*p*(1-p));
  assert.equal(point.value,defectiveRecords.defectives[i]);
  close(point.i.center,n*p);
  close(point.i.lower,Math.max(0,n*p-3*sigma));
  close(point.i.upper,Math.min(n,n*p+3*sigma));
 }
 assert.equal(stage.diagnostic.baseline,92);
 assert.equal(Number(stage.diagnostic.ratio.toFixed(1)),184.3);
 assert.equal(Number(stage.diagnostic.upper.toFixed(1)),129.4);
 assert.equal(stage.diagnostic.decision,'over');

 const historical=.04,size=300;
 const fixed=await run({limitsSize:size,historical:{mean:historical},stageColumnId,individualRules:rules});
 assert.deepEqual(fixed.result.panels[0].stages.flatMap(entry=>entry.points.map(point=>point.value)),defectiveRecords.defectives);
 for(const entry of fixed.result.panels[0].stages){
  close(entry.i.center,historical);
  assert.ok(entry.historicalMean);
  for(const point of entry.points)close(point.i.center,size*historical);
 }
 const {pChartDisplayBoundError}=await import('../pyplot/core/c-chart.mjs');
 assert.match(pChartDisplayBoundError(fixed.result.panels[0].stages[0],{lower:13,upper:null},true),/lower display bound exceeds/);
 const {imrCsv,imrFigure,imrWorksheet}=await import('../pyplot/core/imr-render.mjs');
 const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
 const {traces}=imrFigure(fixed,defaultGraphOptions(),720,480);
 assert.equal(traces.find(trace=>trace.name==='Defective count').y[0],defectiveRecords.defectives[0]);
 assert.equal(traces.find(trace=>trace.name==='CL').y[0],12);
 const {columns,rows}=imrWorksheet(fixed,'points');
 assert.ok(rows.every(row=>row.length===columns.length));
 const value=name=>rows[0][columns.findIndex(column=>column.name===name)];
 assert.equal(value('Stage baseline proportion'),historical);
 assert.equal(value('Point center line'),12);
 assert.equal(value('Defective count plotted'),defectiveRecords.defectives[0]);
 assert.match(imrCsv(fixed)[0],/"Defective count plotted","LCL","UCL","Point sigma","Point center line"/);
});


test('NP tests 3 and 4 use proportions so changes in inspection volume alone do not flag',async()=>{
 const sizes=[100,110,120,130,140,150,100,100,...Array.from({length:14},(_,i)=>i%2?120:150)];
 const counts=sizes.map(size=>size/10);
 const {run,stageColumnId}=await sample(counts,sizes);
 const options={stageColumnId,historical:{mean:.1},individualRules:rules.slice(2)};
 for(const method of ['np-chart','p-chart']){
  const data=await run(options,method);
  assert.ok(data.result.panels[0].stages.every(stage=>stage.points.every(point=>point.iSignals.length===0)));
 }
 const changingCounts=[40,41,42,43,44,45,45,45,...Array.from({length:14},(_,i)=>i%2?45:55)];
 const {run:patterns,stageColumnId:stage}=await sample(changingCounts,changingCounts.map(()=>100));
 const data=await patterns({stageColumnId:stage,historical:{mean:.5},individualRules:rules.slice(2)});
 assert.deepEqual(data.result.panels[0].stages.flatMap(group=>group.points.filter(point=>point.iSignals.length)
  .map(point=>[point.row,...point.iSignals.map(signal=>signal.id)])),[[6,3],[22,4]]);
});

test('independent NP diagnostic selection leaves chart estimates and signals alone',async()=>{
 const {run}=await sample(bulbs.defectives,bulbs.defectives.map(()=>bulbs.size));
 const data=await run({estimateMode:'omit',estimateRows:'2 3'});
 const [stage]=data.result.panels[0].stages;
 const {pChartDiagnostic}=await import('../pyplot/core/u-chart-diagnostic.mjs');
 const {normalizeImrStyle}=await import('../pyplot/core/imr-style.mjs');
 assert.equal(stage.diagnostic.baseline,22);
 const original=structuredClone(stage);
 assert.equal(pChartDiagnostic(stage.points,()=>true).baseline,24);
 const independent=pChartDiagnostic(stage.points,point=>point.row>=2&&point.row<=12);
 assert.deepEqual(independent.points.map(point=>point.row).sort((a,b)=>a-b),Array.from({length:11},(_,i)=>i+2));
 assert.deepEqual(stage,original);
 const formatting=normalizeImrStyle({diagnosticBaseline:{mode:'omit',rows:' 2 3 '}});
 assert.deepEqual(formatting.diagnosticBaseline,{mode:'omit',rows:'2 3'});
 assert.throws(()=>normalizeImrStyle({diagnosticBaseline:{mode:'include',rows:'bad'}}),/Enter worksheet row numbers/);
});

