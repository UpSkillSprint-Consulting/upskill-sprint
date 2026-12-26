const {test}=require('node:test');
const assert=require('node:assert/strict');

async function sheet(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=worker('register',{input:{name:'Lines',source:{kind:'sample'},columns:columns.map(([name,type,unit])=>({name,type,...(unit?{unit}:{})})),rows}});
 const id=name=>data.columns.find(column=>column.name===name).id;
 const request=options=>({schemaVersion:1,method:'two-sample-t',methodVersion:1,source:{datasetId:data.id,version:data.version,
  datasetSchemaVersion:data.schemaVersion,columnId:options.columnIds[0]},options});
 return {worker,id,request,run:options=>worker('statisticalComputation',request(options))};
}
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const graphOf=async(twoSampleTStyle={})=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),twoSampleTStyle}};
};
const invalid={code:'INVALID_STATISTICAL_REQUEST'};
// Reference values from SciPy 1.17
const EXPECTED={welch:[-3.6054614975074175,11.128253882701957,0.004055999583665544,-2.3093308444553466,-0.560113599989097],pooled:[-1.0464264128521557,15,0.15596723625739803,null,-0.8777876477404305],ad:0.14506567080736588};
const A=[10.1,9.8,10.4,10.9,9.5,10.2,10.7,9.9],B=[11.2,10.8,12.9,11.5,10.1,13.4,11.9,12.2,10.6];

test('Summarized data reproduces the published Minitab hospital example',async()=>{
 const {id,run}=await sheet([['Any','number']],[[1],[2]]);
 const data=await run({layout:'summary',columnIds:[id('Any')],samples:[{name:'A',n:20,mean:80.3,sd:8.18},{name:'B',n:20,mean:59.3,sd:12.4}]});
 const {test:result}=data.result;
 // Minitab: difference 21.00, 95% CI (14.23, 27.77), T 6.31, DF 32.86 or 32.9 from unrounded data, P 0.000
 near(result.estimate,21);near(result.interval[0],14.23,.02);near(result.interval[1],27.77,.02);
 near(result.t,6.31,.02);near(result.df,32.9,.1);assert.ok(result.p<.0005);
 assert.deepEqual(data.request.options.graphs,['difference']);
 assert.match(data.result.conclusion.text,/^There is evidence that the means of A and B differ \(p < 0\.001\)\. A averages 21\.0 higher than B\.$/);
});

test('Both worksheet layouts match SciPy for each direction and variance choice',async()=>{
 const stacked=await sheet([['Line','text'],['Diameter','number','mm']],[...A.map(value=>['Line 1',value]),...B.map(value=>['Line 2',value]),['Line 1',null],[null,5]]);
 const base={layout:'category',columnIds:[stacked.id('Diameter')],categoryColumnId:stacked.id('Line')};
 const welch=await stacked.run(base);
 // scipy.stats.ttest_ind(A, B, equal_var=...)
 const expected=EXPECTED;
 near(welch.result.test.t,expected.welch[0]);near(welch.result.test.df,expected.welch[1]);near(welch.result.test.p,expected.welch[2]);
 near(welch.result.test.interval[0],expected.welch[3]);near(welch.result.test.interval[1],expected.welch[4]);
 assert.deepEqual(welch.result.samples.map(group=>group.n),[8,9]);
 assert.equal(welch.result.unit,'mm');
 assert.equal(welch.observations.excluded.missingGroup,1);assert.equal(welch.observations.excluded.missing,1);
 const pooled=await stacked.run({...base,equalVariances:true,alternative:'less',difference:-1,confidence:90});
 near(pooled.result.test.t,expected.pooled[0]);assert.equal(pooled.result.test.df,15);near(pooled.result.test.p,expected.pooled[2]);
 assert.equal(pooled.result.test.interval[0],null);near(pooled.result.test.interval[1],expected.pooled[4]);
 const greater=await stacked.run({...base,alternative:'greater'});
 near(greater.result.test.p,1-expected.welch[2]/2);assert.equal(greater.result.test.interval[1],null);
 // The first sample decides the direction.
 const reversed=await stacked.run({...base,firstGroup:'Line 2'});
 near(reversed.result.test.estimate,-welch.result.test.estimate);
 const wide=await sheet([['P','number'],['Q','number']],B.map((value,index)=>[A[index]??null,value]));
 const columns=await wide.run({layout:'columns',columnIds:[wide.id('P'),wide.id('Q')]});
 near(columns.result.test.p,expected.welch[2]);
 assert.equal(columns.result.measurementLabel,'P / Q');
});

test('It asks which samples to compare, and refuses data it cannot test',async()=>{
 const {id,run}=await sheet([['Shift','text'],['Value','number'],['Flat','number'],['Other','text']],
  [['Day',1,5,'x'],['Night',2,5,'x'],['Swing',3,5,'x'],['Day',2,5,'x'],['Night',4,5,'x'],['Swing',5,5,'x']]);
 const base={layout:'category',columnIds:[id('Value')],categoryColumnId:id('Shift')};
 await assert.rejects(()=>run(base),/3 samples \(Day, Night, Swing\)\. Choose which two/);
 await assert.rejects(()=>run({...base,firstGroup:'Day',secondGroup:'Dusk'}),/“Dusk” is not in the worksheet/);
 await assert.rejects(()=>run({...base,categoryColumnId:id('Other')}),/needs two samples/);
 assert.deepEqual((await run({...base,firstGroup:'Swing',secondGroup:'Day'})).result.samples.map(group=>group.label),['Swing','Day']);
 await assert.rejects(()=>run({...base,columnIds:[id('Flat')],firstGroup:'Swing',secondGroup:'Day'}),/no spread/);
 for(const options of [{confidence:100},{confidence:50},{difference:NaN},{alternative:'up'},{graphs:[]},{firstGroup:'Day',secondGroup:'Day'},{unknown:1}])
  await assert.rejects(()=>run({...base,...options}),invalid);
 await assert.rejects(()=>run({layout:'columns',columnIds:[id('Value'),id('Value')]}),invalid);
 await assert.rejects(()=>run({layout:'summary',columnIds:[id('Value')],samples:[{n:1,mean:1,sd:1},{n:5,mean:1,sd:1}]}),/size of 2 or more/);
});

test('Checks flag skew in small samples, outliers, unequal spread and rows that look paired',async()=>{
 const {normalityTest,conclude}=await import('../pyplot/core/two-sample-t.mjs');
 near(normalityTest(B).statistic,EXPECTED.ad,1e-9);
 assert.equal(normalityTest([1,2,3]),null);
 const before=Array.from({length:20},(_,index)=>10+Math.sin(index*2.4)*3),after=before.map((value,index)=>value+1+Math.cos(index*5)*.2);
 const {id,run}=await sheet([['Before','number'],['After','number'],['Skewed','number']],before.map((value,index)=>[value,after[index],index<12?Math.exp(index/2):null]));
 const find=(data,name)=>data.result.checks.find(check=>check.name===name);
 const paired=await run({layout:'columns',columnIds:[id('Before'),id('After')]});
 assert.match(find(paired,'Pairing').message,/correlation 0\.99|correlation 1\.00/);
 assert.equal(find(paired,'Normality').ok,true);assert.equal(find(paired,'Unusual values').ok,true);
 const skewed=await run({layout:'columns',columnIds:[id('Before'),id('Skewed')],equalVariances:true});
 assert.equal(find(skewed,'Normality').ok,false);assert.equal(find(skewed,'Equal variances').ok,false);
 assert.equal(find(skewed,'Unusual values').ok,false);assert.equal(find(skewed,'Pairing'),undefined);
 const result={estimate:.1,se:.07,p:.18,effect:.1},options={difference:0,alternative:'two-sided',confidence:95};
 assert.match(conclude(['A','B'],result,options).text,/^Not enough evidence that the means of A and B differ \(p = 0\.180\)\. This does not show that the means are equal\.$/);
 assert.match(conclude(['A','B'],{...result,p:.01},options).text,/very small next to the spread/);
 assert.match(conclude(['A','B'],result,{...options,difference:5,alternative:'greater'},'mm').text,/\(A − B\) is greater than 5 mm/);
});

test('The chart shows samples and difference, and the report exports and reopens',async()=>{
 const {worker,id,request,run}=await sheet([['Line','text'],['Diameter','number','mm']],[...A.map(value=>['Line 1',value]),...B.map(value=>['Line 2',value])]);
 const base={layout:'category',columnIds:[id('Diameter')],categoryColumnId:id('Line')},data=await run(base);
 const {twoSampleTFigure,twoSampleTCsv}=await import('../pyplot/core/two-sample-t-render.mjs'),{resultLine}=await import('../pyplot/core/t-test-report.mjs');
 const wide=twoSampleTFigure(data,await graphOf({firstColor:'#aa2244'}),1000);
 assert.equal(wide.layout.yaxis.title.text,'Diameter (mm)');assert.equal(wide.layout.xaxis.title.text,'Line');
 assert.deepEqual(wide.layout.xaxis.ticktext,['Line 1<br>n = 8','Line 2<br>n = 9']);
 assert.deepEqual(wide.traces.filter(trace=>trace.fill==='toself').map(trace=>trace.line.color)[0],'#aa2244');
 assert.deepEqual(wide.traces.find(trace=>trace.fill==='toself').y.slice(1,3),[data.result.samples[0].box.q1,data.result.samples[0].box.q3]);
 assert.ok(wide.traces.every(trace=>trace.type==='scatter'));
 assert.equal(wide.traces.find(trace=>trace.customdata).y.length,8);
 const panel=wide.traces.find(trace=>trace.yaxis==='y2');
 near(panel.y[0],data.result.test.estimate);near(panel.error_y.array[0],data.result.test.interval[1]-data.result.test.estimate);
 const phone=twoSampleTFigure(data,await graphOf(),360);
 near(phone.traces.find(trace=>trace.yaxis==='y2').x[0],data.result.test.estimate);
 const plain=twoSampleTFigure(await run({...base,graphs:['points']}),await graphOf({showResult:false}),900);
 assert.equal(plain.layout.xaxis2,undefined);assert.ok(!plain.traces.some(trace=>trace.fill));
 assert.match(resultLine(data),/^Difference -1\.\d+ mm · 95% CI \(-.+\) · p = 0\.00\d$/);
 const csv=twoSampleTCsv(data).join('');
 assert.match(csv,/^"Sample","N","Mean"/);assert.match(csv,/"P-Value",0\.00/);
 const {normalizeTwoSampleTStyle}=await import('../pyplot/core/two-sample-t-style.mjs');
 assert.deepEqual(normalizeTwoSampleTStyle({showMeans:true,guides:[]}),{});
 for(const style of [{firstColor:'red'},{pointSize:0},{decimals:1.5},{showMeans:1},{unknown:1}])assert.throws(()=>normalizeTwoSampleTStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 const {TWO_SAMPLE_T_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const output=await worker('statisticalComputation',request(base));
 const results={schemaVersion:TWO_SAMPLE_T_WORKSPACE_VERSION,open:['t'],active:'t',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'t',kind:'two-sample-t',title:'2-Sample t',policy:'manual',graph:await graphOf({firstColor:'#aa2244'}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:TWO_SAMPLE_T_WORKSPACE_VERSION-1}));
});
