const {test}=require('node:test');
const assert=require('node:assert/strict');

const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const invalid={code:'INVALID_STATISTICAL_REQUEST'};
// Glass type, temperature and light output: Montgomery's data, which Minitab uses for its General Linear Model example.
const GLASS={G1:{T100:[580,568,570],T125:[1090,1087,1085],T150:[1392,1380,1386]},G2:{T100:[550,530,579],T125:[1070,1035,1000],T150:[1328,1312,1299]},G3:{T100:[546,575,599],T125:[1045,1053,1066],T150:[867,904,889]}};
const glassRows=Object.entries(GLASS).flatMap(([glass,temperatures])=>Object.entries(temperatures).flatMap(([temperature,values])=>values.map(value=>[value,glass,temperature])));
// Unequal counts
const uneven=[[5.1,'a','x'],[6.3,'a','x'],[5.5,'a','x'],[7.2,'a','y'],[7.9,'a','y'],[6.1,'a','z'],[8.4,'b','x'],[9.1,'b','x'],[9.8,'b','y'],[11.2,'b','y'],[10.1,'b','y'],[10.9,'b','y'],[7.3,'b','z'],[8.8,'b','z'],[9.4,'b','z']];
// One value per combination
const blocks=[[73,'c1','b1'],[68,'c1','b2'],[74,'c1','b3'],[71,'c1','b4'],[67,'c1','b5'],[73,'c2','b1'],[67,'c2','b2'],[75,'c2','b3'],[72,'c2','b4'],[70,'c2','b5'],[75,'c3','b1'],[68,'c3','b2'],[78,'c3','b3'],[73,'c3','b4'],[68,'c3','b5'],[73,'c4','b1'],[71,'c4','b2'],[75,'c4','b3'],[75,'c4','b4'],[69,'c4','b5']];
// Reference values from statsmodels 0.15 (Type III) and SciPy 1.18
const EXPECTED={"full": {"terms": [[24.577523809523804, 45.35838297041304, 8.509682361628574e-05], [10.18960236886631, 9.40257224741594, 0.00624493739640732], [0.2464551607445126, 0.22741932126117023, 0.8010280894369394]], "means": [[7.191666666666666, 0.3359848247601902], [9.025, 0.31874319164842124], [7.300000000000005, 0.4249909221978949]], "pair": 0.0033111339448322103}, "main": {"terms": [[27.333211505921955, 58.68791270128252, 9.837928101040815e-06], [12.334100394811067, 13.24144817491892, 0.0011791728942174328]], "means": [[7.168527918781726, 0.30751611668266704], [9.035786802030456, 0.28559291787769253], [7.178680203045685, 0.35397763301648544]], "pair": 0.0010797030006961228}, "blocks": [[2.3761467889908805, 0.12114447013104854], [21.605504587156105, 2.0591808119029366e-05]], "additivity": [0.10604228251491489, 0.7508061782668408], "tukey": [0.00012062458831474387, 3.8113956435381624e-13, 8.4711349046529e-11]};
async function sheet(rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService(),columns=[['Y','number','mm'],['A','text'],['B','text']].map(([name,type,unit])=>({name,type,...(unit?{unit}:{})}));
 const data=worker('register',{input:{name:'Runs',source:{kind:'sample'},columns,rows}}),[y,a,b]=data.columns.map(column=>column.id);
 const options={columnIds:[y],categoryColumnId:a,subgroupColumnId:b};
 const request=change=>({schemaVersion:1,method:'two-way-anova',methodVersion:1,source:{datasetId:data.id,version:data.version,datasetSchemaVersion:data.schemaVersion,columnId:y},options:{...options,...change}});
 return {worker,request,run:change=>worker('statisticalComputation',request(change))};
}
const graphOf=async(twoWayAnovaStyle={},more={})=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),...more,formatting:{...defaultPlotFormatting(true),twoWayAnovaStyle}};
};

test('The published Minitab light-output example is reproduced',async()=>{
 const {run}=await sheet(glassRows),{result}=await run({}),{fit,table,error,total,comparisons}=result;
 // Minitab: S 19.1185, R-sq 99.73%, adjusted 99.61%, predicted 99.39%, 18 and 26 degrees of freedom
 near(fit.s,19.1185,.00005);near(fit.r2,.9973,.00005);near(fit.adjusted,.9961,.00005);near(fit.predicted,.9939,.00005);
 assert.deepEqual([error.df,total.df,...table.map(row=>row.df)],[18,26,2,2,4]);
 assert.match(result.conclusion.text,/^The effect of A on Y depends on B \(interaction p < 0\.001\)\. Read the interaction plot first/);
 assert.match(result.conclusion.text,/Highest fitted mean: G1 · T150 \(1386 mm\)/);
 assert.equal(comparisons.length,2);assert.equal(result.checks.find(check=>check.name==='Comparisons').ok,false);
 assert.equal(result.checks.find(check=>check.name==='Unusual values').message.startsWith('2 values sit more than 2 standard errors'),true);
});

test('Unequal counts match statsmodels, with and without the interaction',async()=>{
 const {run}=await sheet(uneven);
 for(const [interaction,expected] of [[true,EXPECTED.full],[false,EXPECTED.main]]){
  const {table,factors,lackOfFit,comparisons}=(await run({interaction,comparison:'bonferroni'})).result;
  table.forEach((row,index)=>{near(row.ss,expected.terms[index][0],1e-8);near(row.f,expected.terms[index][1],1e-8);near(row.p,expected.terms[index][2]);});
  factors[1].levels.forEach((level,index)=>{near(level.mean,expected.means[index][0],1e-8);near(level.se,expected.means[index][1],1e-8);});
  if(interaction)assert.equal(lackOfFit,null);else near(lackOfFit.p,EXPECTED.full.terms[2][2]);
  // Bonferroni: three pairs of B, each an ordinary t-test times 3
  const [,second]=comparisons;
  near(second.pairs[0].p,Math.min(1,3*expected.pair),1e-8);assert.equal(second.pairs.length,3);
 }
});

test('Without replication it tests for nonadditivity',async()=>{
 const {run}=await sheet(blocks),{result}=await run({replication:false});
 result.table.forEach((row,index)=>{near(row.f,EXPECTED.blocks[index][0],1e-8);near(row.p,EXPECTED.blocks[index][1]);});
 near(result.additivity.f,EXPECTED.additivity[0],1e-7);near(result.additivity.p,EXPECTED.additivity[1],1e-8);assert.equal(result.error.df,12);
 assert.match(result.checks.find(check=>check.name==='Interaction').message,/Tukey’s test for nonadditivity/);
 assert.equal(result.levene,null);
 // A missing combination still works, but the interaction can then not be checked.
 const gap=await sheet(blocks.slice(1)),partial=(await gap.run({replication:false})).result;
 assert.equal(partial.additivity,null);assert.equal(partial.checks[0].name,'Empty combinations');assert.equal(partial.cells.length,19);
});

test('It explains which design fits the data',async()=>{
 const single=await sheet(blocks),repeated=await sheet(uneven);
 await assert.rejects(()=>single.run({}),/Every combination has only 1 value\. Choose “Without replication”/);
 await assert.rejects(()=>repeated.run({replication:false}),/5 combinations have more, such as a · x \(3 values\)\. Choose “With replication”/);
 const gap=await sheet(uneven.filter(row=>row[1]+row[2]!=='az'));
 await assert.rejects(()=>gap.run({}),/every combination needs values\. None for a · z/);
 assert.equal((await gap.run({interaction:false})).result.cells.length,5);
 await assert.rejects(async()=>(await sheet(uneven.filter(row=>row[1]==='a'))).run({}),/“A” needs at least 2 levels/);
 const flat=await sheet([[1,'a','x'],[1,'a','x'],[2,'a','y'],[2,'a','y'],[3,'b','x'],[3,'b','x'],[5,'b','y'],[5,'b','y']]);
 await assert.rejects(()=>flat.run({}),/no spread within the combinations/);
 for(const change of [{replication:false,interaction:true},{replication:false,graphs:['box']},{subgroupColumnId:undefined},{graphs:[]},{compare:[]},{compare:['third']},{interaction:false,compare:['interaction']},{comparison:'dunnett'},{errorRate:60},{confidence:100},{lines:'both'},{comparison:'none',graphs:['differences']}])
  await assert.rejects(()=>repeated.run(change),invalid,JSON.stringify(change));
});

test('Comparisons cover the combinations and every method',async()=>{
 const {run}=await sheet(glassRows),{result}=await run({compare:['first','second','interaction']}),joint=result.comparisons[2];
 assert.equal(joint.pairs.length,36);assert.equal(joint.label,'A*B');assert.deepEqual(joint.letters[joint.order[0]],['A']);
 const methods={};
 for(const comparison of ['tukey','fisher','bonferroni','sidak'])methods[comparison]=(await run({comparison})).result.comparisons[0].pairs.map(pair=>pair.p);
 methods.tukey.forEach((p,index)=>{near(p,EXPECTED.tukey[index],1e-8);assert.ok(methods.fisher[index]<p&&p<=methods.sidak[index]+1e-12&&methods.sidak[index]<=methods.bonferroni[index]);});
});

test('Each chart stands alone, and all fit in one figure',async()=>{
 const {run}=await sheet(uneven),{TWO_WAY_GRAPHS}=await import('../pyplot/core/two-way-anova.mjs'),{twoWayAnovaCsv,twoWayAnovaFigure}=await import('../pyplot/core/two-way-anova-render.mjs'),{twoWayCharts}=await import('../pyplot/core/two-way-anova-style.mjs');
 const data=await run({compare:['first','second','interaction'],graphs:TWO_WAY_GRAPHS.map(([key])=>key)}),charts=twoWayCharts(data);
 assert.deepEqual(charts,['interaction','effects','differences-first','differences-second','differences-interaction','values','probability','residuals','fits','order']);
 for(const [width,height] of [[1000],[360],[900,1500]])for(const only of [null,...charts]){
  const {traces,layout}=twoWayAnovaFigure(data,await graphOf({color1:'#aa2244'}),width,height??null,only),axes=Object.entries(layout).filter(([name])=>/^xaxis/.test(name)).map(([,axis])=>[axis.domain,layout['yaxis'+axis.anchor.slice(1)].domain]);
  assert.equal(axes.length,only?only==='effects'?2:1:11);assert.ok(traces.length);
  for(const [index,[x,y]] of axes.entries()){
   assert.ok(x[0]>=0&&x[1]<=1.000001&&y[0]>=0&&y[1]<=1&&y[0]<y[1]);
   for(const [left,low] of axes.slice(0,index))assert.ok(y[1]<low[0]||low[1]<y[0]||x[0]>left[1]||x[1]<left[0],'charts overlap at '+width);
  }
 }
 const lines=change=>run(change).then(async output=>twoWayAnovaFigure(output,await graphOf(),800,null,'interaction').traces.map(trace=>trace.name));
 assert.deepEqual(await lines({}),['x','y','z']);assert.deepEqual(await lines({lines:'first'}),['a','b']);
 // Lines from a model without interaction are parallel by design, so the plot shows the data means.
 const plain=twoWayAnovaFigure(await run({interaction:false}),await graphOf(),800,null,'interaction').traces;
 near(plain[0].y[0],(5.1+6.3+5.5)/3);assert.equal(plain[0].error_y,undefined);
 assert.match(twoWayAnovaCsv(data).join(''),/"A\*B",2,/);
});

test('Two-Way ANOVA settings are checked, saved and restored',async()=>{
 const {normalizeTwoWayAnovaStyle}=await import('../pyplot/core/two-way-anova-style.mjs');
 assert.deepEqual(normalizeTwoWayAnovaStyle({showIntervals:true,combined:false,sizes:{interaction:null}}),{});
 for(const style of [{color11:'#aa2244'},{lineWidth:40},{sizes:{main:{width:500,height:400}}}])assert.throws(()=>normalizeTwoWayAnovaStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 const {worker,request}=await sheet(blocks),output=await worker('statisticalComputation',request({replication:false}));
 const {TWO_WAY_ANOVA_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const results={schemaVersion:TWO_WAY_ANOVA_WORKSPACE_VERSION,open:['a'],active:'a',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'a',kind:'two-way-anova',title:'Two-Way ANOVA',policy:'manual',graph:await graphOf({color1:'#aa2244',showCentre:false,combined:true,sizes:{effects:{width:500,height:400,locked:false}}}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs'),reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:TWO_WAY_ANOVA_WORKSPACE_VERSION-1}));
});
