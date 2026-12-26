const {test}=require('node:test');
const assert=require('node:assert/strict');

async function sheet(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=worker('register',{input:{name:'Runs',source:{kind:'sample'},columns:columns.map(([name,type,unit])=>({name,type,...(unit?{unit}:{})})),rows}});
 const id=name=>data.columns.find(column=>column.name===name).id;
 const request=options=>({schemaVersion:1,method:'paired-t',methodVersion:1,source:{datasetId:data.id,version:data.version,
  datasetSchemaVersion:data.schemaVersion,columnId:options.columnIds[0]},options});
 return {worker,id,request,run:options=>worker('statisticalComputation',request(options))};
}
const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const graphOf=async(pairedTStyle={})=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),pairedTStyle}};
};
const invalid={code:'INVALID_STATISTICAL_REQUEST'};
// Reference values from SciPy 1.17
const EXPECTED={t:1.771873269655855,p:0.11018045474682835,ci:[-0.4150555529608302,3.41505555296083],less:0.05509022737341417};
const BEFORE=[68,76,74,71,71,72,75,83,75,74],AFTER=[67,77,74,74,69,70,71,77,71,74],CREW=['Day','Night'];
const wide=()=>sheet([['Before','number','bpm'],['After','number','bpm'],['Crew','text']],[...BEFORE.map((value,index)=>[value,AFTER[index],CREW[index%2]]),[80,null,'Day']]);

test('Summarized differences reproduce the published Minitab heart-rate example',async()=>{
 const {id,run}=await sheet([['Any','number']],[[1],[2]]);
 const data=await run({layout:'summary',columnIds:[id('Any')],sample:{n:20,mean:2.2,sd:3.254}}),{test:result}=data.result;
 // Minitab: 95% CI (0.677, 3.723), T 3.02, DF 19, P 0.007
 near(result.interval[0],.677,.0006);near(result.interval[1],3.723,.0006);near(result.t,3.02,.005);assert.equal(result.df,19);
 assert.equal(result.p.toFixed(3),'0.007');near(result.se,.728,.0005);
 assert.equal(data.result.conclusion.text,'There is evidence that the mean difference is not 0 (p = 0.007).');
 const {pairedTFigure}=await import('../pyplot/core/paired-t-render.mjs');
 assert.equal(pairedTFigure(data,await graphOf(),900).layout.xaxis,undefined);
});

test('Two columns and one column with pair IDs give the SciPy result, whatever the row order',async()=>{
 const columns=await wide(),base={layout:'columns',columnIds:[columns.id('Before'),columns.id('After')]};
 const data=await columns.run(base),{test:result}=data.result;
 // scipy.stats.ttest_rel(BEFORE, AFTER)
 near(result.t,EXPECTED.t);near(result.p,EXPECTED.p);near(result.interval[0],EXPECTED.ci[0]);near(result.interval[1],EXPECTED.ci[1]);
 assert.equal(data.result.differences.n,10);assert.equal(data.observations.excluded.incompletePair,1);
 assert.match(data.result.checks.find(check=>check.name==='Incomplete pairs').message,/^1 item has only one/);
 const less=await columns.run({...base,alternative:'less',difference:3});
 near(less.result.test.p,EXPECTED.less);assert.equal(less.result.test.interval[0],null);
 const rows=[...BEFORE.map((value,index)=>['Before','P'+index,value]),...AFTER.map((value,index)=>['After','P'+index,value]).reverse(),['After','P99',70],['After',null,71]];
 const long=await sheet([['When','text'],['Person','text'],['Rate','number']],rows);
 const options={layout:'category',columnIds:[long.id('Rate')],categoryColumnId:long.id('When'),subjectColumnId:long.id('Person'),firstGroup:'Before',secondGroup:'After'};
 const stacked=await long.run(options);
 near(stacked.result.test.p,EXPECTED.p);near(stacked.result.test.estimate,result.estimate);
 assert.equal(stacked.observations.excluded.missingPairId,1);assert.equal(stacked.result.measurementLabel,'Rate');
 const duplicate=await sheet([['When','text'],['Person','text'],['Rate','number']],[...rows,['Before','P1',70]]);
 await assert.rejects(()=>duplicate.run({...options,columnIds:[duplicate.id('Rate')],categoryColumnId:duplicate.id('When'),subjectColumnId:duplicate.id('Person')}),/Pair ID “P1” appears more than once in Before/);
});

test('It refuses settings and data that it cannot test',async()=>{
 const {id,run}=await sheet([['A','number'],['B','number'],['C','text'],['D','number']],[[1,2,'x',null],[2,3,'y',null],[3,4,'z',5]]);
 const base={layout:'columns',columnIds:[id('A'),id('B')]};
 await assert.rejects(()=>run(base),/Every pair has the same difference/);
 await assert.rejects(()=>run({...base,columnIds:[id('A'),id('D')]}),/at least 2 complete pairs/);
 for(const options of [{columnIds:[id('A'),id('A')]},{graphs:[]},{graphs:['pie']},{confidence:10},{groupColumnId:id('A')},{layout:'category',columnIds:[id('A')],categoryColumnId:id('C')},{equalVariances:true}])
  await assert.rejects(()=>run({...base,...options}),invalid);
});

test('The raincloud joins each pair, colors groups, and sits beside the differences',async()=>{
 const {id,run}=await wide(),base={layout:'columns',columnIds:[id('Before'),id('After')]};
 const data=await run({...base,groupColumnId:id('Crew'),graphs:['raincloud','points','box','histogram','difference']}),{cloud,pairGroups,histogram}=data.result;
 assert.deepEqual(pairGroups.map(group=>[group.label,group.n]),[['Day',5],['Night',5]]);
 assert.equal(cloud.paths.length,10);assert.ok(cloud.paths.every(path=>path.points[0].value===BEFORE[path.points[0].row-1]&&path.points[1].value===AFTER[path.points[1].row-1]));
 assert.equal(histogram.counts[0].reduce((sum,count)=>sum+count,0),10);
 const {pairedTFigure,pairedTCsv}=await import('../pyplot/core/paired-t-render.mjs');
 const {traces,layout}=pairedTFigure(data,await graphOf({color1:'#aa2244'}),1000);
 const lines=traces.filter(trace=>trace.connectgaps===false&&trace.name==='Subject');
 assert.equal(lines.length,2);assert.equal(lines.flatMap(trace=>trace.y).filter(value=>value===null).length,10);
 assert.ok(lines.some(trace=>trace.line.color==='#aa2244'));
 assert.equal(layout.yaxis.title.text,'Before / After (bpm)');assert.equal(layout.showlegend,true);assert.equal(layout.legend.orientation,'h');
 assert.ok(layout.xaxis.domain[1]<layout.xaxis2.domain[0]);assert.ok(layout.xaxis2.domain[1]<=layout.xaxis3.domain[0]);
 assert.deepEqual(traces.find(trace=>Array.isArray(trace.customdata?.[0])).customdata[0],[1,0]);
 const phone=pairedTFigure(data,await graphOf(),360).layout;
 assert.ok(phone.yaxis2.domain[1]<phone.yaxis.domain[0]);
 const plain=await run({...base,graphs:['raincloud']}),drawn=pairedTFigure(plain,await graphOf({showLines:false,showClouds:false}),1000);
 assert.equal(drawn.layout.xaxis2,undefined);assert.equal(drawn.layout.showlegend,false);
 assert.ok(!drawn.traces.some(trace=>trace.name==='Subject'));
 assert.match(pairedTCsv(data).join(''),/"Difference, Crew Day",5,/);
 const many=await sheet([['X','number'],['Y','number']],Array.from({length:900},(_,index)=>[index%37,index%37+index%5]));
 const large=await many.run({layout:'columns',columnIds:[many.id('X'),many.id('Y')]});
 assert.equal(large.result.differences.n,900);assert.equal(large.result.cloud.paths.length,300);assert.equal(large.result.cloud.boxes[0].n,900);
});

test('Paired t settings are checked, saved and restored',async()=>{
 const {normalizePairedTStyle}=await import('../pyplot/core/paired-t-style.mjs');
 assert.deepEqual(normalizePairedTStyle({showLines:true,guides:[]}),{});
 for(const style of [{color1:'red'},{lineWidth:0},{showBoxes:1},{unknown:1}])assert.throws(()=>normalizePairedTStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 const {worker,id,request}=await wide();
 const output=await worker('statisticalComputation',request({layout:'columns',columnIds:[id('Before'),id('After')],groupColumnId:id('Crew')}));
 const {PAIRED_T_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const results={schemaVersion:PAIRED_T_WORKSPACE_VERSION,open:['t'],active:'t',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'t',kind:'paired-t',title:'Paired t',policy:'manual',graph:await graphOf({color1:'#aa2244'}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:PAIRED_T_WORKSPACE_VERSION-1}));
});
