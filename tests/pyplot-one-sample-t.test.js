const {test}=require('node:test');
const assert=require('node:assert/strict');

async function sheet(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=worker('register',{input:{name:'Runs',source:{kind:'sample'},columns:columns.map(([name,type,unit])=>({name,type,...(unit?{unit}:{})})),rows}});
 const id=name=>data.columns.find(column=>column.name===name).id;
 const request=options=>({schemaVersion:1,method:'one-sample-t',methodVersion:1,source:{datasetId:data.id,version:data.version,
  datasetSchemaVersion:data.schemaVersion,columnId:options.columnIds[0]},options});
 return {worker,id,request,run:options=>worker('statisticalComputation',request(options))};
}
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const graphOf=async(oneSampleTStyle={})=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),oneSampleTStyle}};
};
const invalid={code:'INVALID_STATISTICAL_REQUEST'};
// Reference values from SciPy 1.17
const EXPECTED={t:1.5224119849049158,p:0.16223579344859537,ci:[9.70359891869671,11.51640108130329]};
const X=[10.1,9.8,10.4,10.9,9.5,10.2,10.7,9.9,10.6,14];

test('Summarized data reproduces the published Minitab energy-cost example',async()=>{
 const {id,run}=await sheet([['Any','number']],[[1],[2]]);
 const data=await run({layout:'summary',columnIds:[id('Any')],sample:{name:'Energy cost',n:25,mean:330.6,sd:154.2},hypothesized:200}),[sample]=data.result.samples;
 // Minitab: SE 30.8, 95% CI (266.9, 394.2), T 4.23, P 0.000
 near(sample.se,30.8,.05);near(sample.interval[0],266.9,.06);near(sample.interval[1],394.2,.06);near(sample.t,4.23,.006);assert.ok(sample.p<.0005);
 assert.match(data.result.conclusion.text,/^There is evidence that the mean of Energy cost is not 200 \(p < 0\.001\)\. It averages 330\.6, which is 130\.6 above\.$/);
});

test('Columns and groups match SciPy, with a test or an interval alone',async()=>{
 const {id,run}=await sheet([['X','number','mm'],['Y','number','mm'],['Line','text'],['Flat','number','mm'],['One','number','mm']],X.map((value,index)=>[value,value+1,index%2?'B':'A',5,index?null:3]));
 const single=await run({columnIds:[id('X')],hypothesized:10}),[sample]=single.result.samples;
 // scipy.stats.ttest_1samp(X, 10)
 near(sample.t,EXPECTED.t);near(sample.p,EXPECTED.p);near(sample.interval[0],EXPECTED.ci[0]);near(sample.interval[1],EXPECTED.ci[1]);
 near(sample.effect,(sample.mean-10)/sample.sd);assert.equal(single.result.unit,'mm');
 const greater=await run({columnIds:[id('X')],hypothesized:10,alternative:'greater'});
 near(greater.result.samples[0].p,EXPECTED.p/2);assert.equal(greater.result.samples[0].interval[1],null);
 const estimate=await run({columnIds:[id('X')],test:false});
 assert.equal(estimate.result.samples[0].p,undefined);near(estimate.result.samples[0].interval[0],EXPECTED.ci[0]);
 assert.match(estimate.result.conclusion.text,/^The mean of X is estimated at 10\.\d+ mm, and with 95% confidence it is between 9\.\d+ and 11\.\d+ mm\.$/);
 const split=await run({layout:'category',columnIds:[id('X')],categoryColumnId:id('Line'),hypothesized:10});
 assert.deepEqual(split.result.samples.map(item=>[item.label,item.n]),[['A',5],['B',5]]);
 const many=await run({columnIds:['X','Y','Flat','One'].map(id),hypothesized:10});
 assert.deepEqual(many.result.samples.map(item=>item.label),['X','Y']);
 assert.equal(many.result.checks[0].message,'Flat (no spread) and One (only 1 value).');
 assert.match(many.result.checks.find(check=>check.name==='Several tests').message,/2 tests.*reach 10%/);
 assert.match(many.result.conclusion.text,/^There is evidence that the mean of Y \(p = 0\.00\d\) is not 10 mm\. Not enough evidence for X\.$/);
});

test('It refuses settings and data that it cannot test',async()=>{
 const {id,run}=await sheet([['A','number'],['Flat','number'],['T','text']],[[1,2,'x'],[2,2,'y'],[4,2,'x']]);
 await assert.rejects(()=>run({columnIds:[id('Flat')]}),/Flat: no spread/);
 for(const options of [{hypothesized:NaN},{confidence:100},{graphs:[]},{test:'yes'},{alternative:'up'},{columnIds:[id('A'),id('A')]},{layout:'category'},{layout:'summary'},{layout:'summary',sample:{n:5,mean:1,sd:0}},{difference:1}])
  await assert.rejects(()=>run({columnIds:[id('A')],...options}),invalid);
});

test('The chart marks the hypothesized mean, and the histogram keeps every value',async()=>{
 const {id,run}=await sheet([['X','number','mm'],['Y','number','mm']],X.map(value=>[value,value+1]));
 const data=await run({columnIds:[id('X'),id('Y')],hypothesized:10,graphs:['histogram','points','box','interval']}),{histogram,samples}=data.result;
 assert.deepEqual(histogram.counts.map(counts=>counts.reduce((sum,count)=>sum+count,0)),[10,10]);
 assert.equal(samples[0].outliers,1);assert.match(data.result.checks.find(check=>check.name==='Unusual values').message,/X: 1 \(row 10\) and Y: 1 \(row 10\)/);
 const {oneSampleTFigure,oneSampleTCsv}=await import('../pyplot/core/one-sample-t-render.mjs');
 const {traces,layout}=oneSampleTFigure(data,await graphOf({color1:'#aa2244'}),1000);
 assert.equal(layout.yaxis.title.text,'X / Y (mm)');assert.deepEqual(layout.xaxis.ticktext,['X<br>n = 10','Y<br>n = 10']);
 assert.equal(layout.shapes.filter(shape=>shape.y0===10&&shape.y1===10).length,2);
 assert.ok(layout.xaxis.domain[1]<layout.xaxis2.domain[0]);
 assert.equal(traces.find(trace=>trace.fill==='toself').line.color,'#aa2244');
 assert.deepEqual(traces.filter(trace=>trace.customdata&&trace.type==='scatter').map(trace=>trace.customdata[0]),[[1,0],[1,1]]);
 const [first,second]=traces.filter(trace=>trace.type==='bar');
 assert.ok(first.y[0]<second.y[0]&&second.y[0]<histogram.edges[0]+histogram.step);
 const only=oneSampleTFigure(await run({columnIds:[id('X')],test:false,graphs:['histogram']}),await graphOf(),500).layout;
 assert.equal(only.xaxis,undefined);assert.equal(only.yaxis.anchor,'x2');assert.equal(only.shapes.length,0);
 assert.match(oneSampleTCsv(data).join(''),/^"Sample","N","Mean","StDev"/);
 const {histogramSteps}=await import('../pyplot/core/t-test-histogram.mjs');
 assert.deepEqual(histogramSteps([[.1,.2,.3,.3,.4]]).counts[0].reduce((sum,count)=>sum+count,0),5);
 assert.equal(histogramSteps([[2,2]]),null);
});

test('1-Sample t settings are checked, saved and restored',async()=>{
 const {normalizeOneSampleTStyle}=await import('../pyplot/core/one-sample-t-style.mjs');
 assert.deepEqual(normalizeOneSampleTStyle({showMeans:true,guides:[]}),{});
 for(const style of [{color1:'red'},{boxWidth:2},{showResult:1},{unknown:1}])assert.throws(()=>normalizeOneSampleTStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 const {worker,id,request}=await sheet([['X','number'],['Y','number']],X.map(value=>[value,value+1]));
 const output=await worker('statisticalComputation',request({columnIds:[id('X'),id('Y')],hypothesized:10}));
 const {ONE_SAMPLE_T_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const results={schemaVersion:ONE_SAMPLE_T_WORKSPACE_VERSION,open:['t'],active:'t',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'t',kind:'one-sample-t',title:'1-Sample t',policy:'manual',graph:await graphOf({color1:'#aa2244'}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:ONE_SAMPLE_T_WORKSPACE_VERSION-1}));
});
