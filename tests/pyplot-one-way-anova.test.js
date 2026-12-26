const {test}=require('node:test');
const assert=require('node:assert/strict');

const near=(actual,expected,tolerance=1e-9)=>assert.ok(Math.abs(actual-expected)<=tolerance,actual+' is not '+expected);
const invalid={code:'INVALID_STATISTICAL_REQUEST'};
const A=[10.1,9.8,10.4,10.9,9.5,10.2],B=[11.2,12.1,10.8,11.9,11.5],C=[10.6,9.9,13.4,8.7,12.2,11.1,10];
// Reference values from SciPy 1.18
const EXPECTED={"f": 2.2083105368741496, "p": 0.14433844724063807, "levene": 0.07705556230271647, "tukey": [[0.12430668537212397, -0.32305033602618494], [0.48772048507097276, -0.844307276214572], [0.5551445052451098, -2.274961714031191]], "welch": [9.064356680700717, 0.006270409599176383, 9.504792994283331], "howell": [[0.005221652719922809, 0.480627341231746], [0.5367505289984442, -1.1254749342725177], [0.5791696624671475, -2.4879670935595923]], "dunnett": [0.09498472459440677, 0.4173839114460691]};
async function sheet(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=worker('register',{input:{name:'Runs',source:{kind:'sample'},columns:columns.map(([name,type,unit])=>({name,type,...(unit?{unit}:{})})),rows}});
 const id=name=>data.columns.find(column=>column.name===name).id;
 const request=options=>({schemaVersion:1,method:'one-way-anova',methodVersion:1,source:{datasetId:data.id,version:data.version,datasetSchemaVersion:data.schemaVersion,columnId:options.columnIds[0]},options});
 return {worker,id,request,run:options=>worker('statisticalComputation',request(options))};
}
const stacked=async()=>{
 const work=await sheet([['Y','number','mm'],['Line','text'],['Once','integer'],['Lone','text']],[['A',A],['B',B],['C',C]].flatMap(([line,values])=>values.map(value=>[value,line])).map((row,index)=>[...row,index,index?'many':'one']));
 return {...work,options:{columnIds:[work.id('Y')],categoryColumnId:work.id('Line')}};
};
const graphOf=async(oneWayAnovaStyle={})=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),oneWayAnovaStyle}};
};

test('Summary values reproduce the published Minitab paint example',async()=>{
 const {oneWayAnova}=await import('../pyplot/core/one-way-anova.mjs'),{compareMeans}=await import('../pyplot/core/anova-comparisons.mjs');
 const blends=[[14.73,3.36],[8.57,5.5],[12.98,3.73],[18.07,2.64]].map(([mean,sd])=>({n:6,mean,sd})),{f,p,factor,error,fit}=oneWayAnova(blends);
 near(f,6.02,.01);near(p,.004,.0005);near(factor.ss,281.7,.3);near(error.ss,312.1,.6);near(fit.s,3.95012,.004);near(fit.r2,.4744,.0005);near(fit.adjusted,.3956,.0005);near(fit.predicted,.2432,.0006);
 const tukey=compareMeans(blends,{comparison:'tukey',errorRate:5},error),fisher=compareMeans(blends,{comparison:'fisher',errorRate:5},error);
 near(tukey.individual,.9889,.00005);near(fisher.simultaneous,.8083,.0001);
 // Blend 4 − Blend 2: Tukey (3.11, 15.89), P 0.002. Fisher (4.74, 14.26).
 near(tukey.pairs[4].interval[0],3.11,.02);near(tukey.pairs[4].interval[1],15.89,.02);near(tukey.pairs[4].p,.002,.0005);near(tukey.pairs[4].t,4.17,.01);
 near(fisher.pairs[4].interval[0],4.74,.02);near(fisher.pairs[4].interval[1],14.26,.02);near(fisher.pairs[0].p,.014,.0006);
 assert.deepEqual(tukey.pairs.map(pair=>pair.significant),[false,false,false,false,true,false]);
});

test('Every method matches SciPy',async()=>{
 const {run,options,id}=await stacked(),{result}=await run(options),{test:model,comparisons:{pairs},levene}=result;
 near(model.f,EXPECTED.f);near(model.p,EXPECTED.p);near(levene.p,EXPECTED.levene);
 pairs.forEach((pair,index)=>{near(pair.p,EXPECTED.tukey[index][0],1e-8);near(pair.interval[0],EXPECTED.tukey[index][1],1e-7);});
 const welch=(await run({...options,equalVariances:false})).result;
 near(welch.test.f,EXPECTED.welch[0]);near(welch.test.p,EXPECTED.welch[1]);near(welch.test.df2,EXPECTED.welch[2]);
 welch.comparisons.pairs.forEach((pair,index)=>{near(pair.p,EXPECTED.howell[index][0],1e-8);near(pair.interval[0],EXPECTED.howell[index][1],1e-7);});
 const dunnett=(await run({...options,comparison:'dunnett',control:'A'})).result.comparisons;
 dunnett.pairs.forEach((pair,index)=>near(pair.p,EXPECTED.dunnett[index],.0003));
 // The same data in one column per level, with an empty column left out and reported.
 const wide=await sheet([['A','number'],['B','number'],['C','number'],['D','number']],Array.from({length:7},(_,row)=>[A[row]??null,B[row]??null,C[row],null])),columns=(await wide.run({layout:'columns',columnIds:['A','B','C','D'].map(wide.id)})).result;
 near(columns.test.p,EXPECTED.p);assert.equal(columns.checks[0].message,'D (no values).');
 assert.ok(id('Y'));
});

test('Studentized range and Dunnett probabilities hold at the edges',async()=>{
 const {studentizedRange,dunnett,fTail}=await import('../pyplot/core/anova-distributions.mjs');
 // Published 5% points of the studentized range
 for(const [count,df,q] of [[3,10,3.877],[4,20,3.958],[10,5,6.995],[20,1,59.56]])near(studentizedRange(count,df).critical(.95),q,df===1?.01:.0006);
 // One comparison is an ordinary t-test, and Dunnett's published 5% point for 3 treatments and 20 df is 2.54
 near(dunnett(5,[5],10).critical(.95),2.228139,1e-6);near(dunnett(6,[6,6,6],20).critical(.95),2.54,.005);
 near(fTail(4.9646,1,10),.05,1e-5);assert.equal(fTail(0,2,9),1);
});

test('Hsu MCB names the levels that could be best',async()=>{
 const {run,options}=await stacked(),{result}=await run({...options,comparison:'mcb'});
 assert.deepEqual(result.comparisons.pairs.map(pair=>[pair.to,pair.from]),[[0,1],[1,2],[2,1]]);
 for(const {interval,significant,p} of result.comparisons.pairs){assert.ok(interval[0]<=0&&interval[1]>=0);assert.equal(significant,p<.05);}
 assert.equal(result.comparisons.letters,undefined);
 const smallest=(await run({...options,comparison:'mcb',best:'smallest'})).result;
 assert.ok(smallest.comparisons.contenders.includes(0));assert.match(smallest.conclusion.text,/Hsu MCB: .*smallest mean\.$/);
});

test('Grouping letters join only means that do not differ',async()=>{
 const {groupLetters}=await import('../pyplot/core/anova-comparisons.mjs');
 const letters=groupLetters([3,0,2,1],(a,b)=>new Set([a,b]).size===2&&Math.min(a,b)===1&&Math.max(a,b)===3);
 assert.deepEqual([3,0,2,1].map(index=>letters.get(index).join('')),['A','AB','AB','B']);
 const chain=groupLetters([0,1,2,3],(a,b)=>Math.abs(a-b)>1);
 assert.deepEqual([0,1,2,3].map(index=>chain.get(index).join('')),['A','AB','BC','C']);
});

test('It refuses settings and data that it cannot compare',async()=>{
 const {run,options,id}=await stacked();
 for(const change of [{confidence:100},{graphs:[]},{errorRate:60},{comparison:'games-howell'},{equalVariances:false,comparison:'tukey'},{interval:'up'},{layout:'columns'},{comparison:'none',graphs:['differences']},{control:3},{categoryColumnId:undefined}])
  await assert.rejects(()=>run({...options,...change}),invalid,JSON.stringify(change));
 await assert.rejects(()=>run({...options,comparison:'dunnett',control:'Z'}),/“Z” is not in the data\. Levels found: A, B, C/);
 await assert.rejects(()=>run({...options,categoryColumnId:id('Lone'),equalVariances:false}),/Welch’s test needs 2 different values.*one/);
 // A level with one value still counts when variances are assumed equal.
 assert.equal((await run({...options,categoryColumnId:id('Lone')})).result.samples.find(sample=>sample.label==='one').sd,null);
 const many=await sheet([['Y','number'],['G','integer']],Array.from({length:42},(_,row)=>[row%5,row%21]));
 await assert.rejects(()=>many.run({columnIds:[many.id('Y')],categoryColumnId:many.id('G')}),/“G” has more than 20 levels/);
 const once=await sheet([['Y','number'],['G','integer']],[[1,1],[2,2],[4,3]]);
 await assert.rejects(()=>once.run({columnIds:[once.id('Y')],categoryColumnId:once.id('G')}),/Each level has only 1/);
 const flat=await sheet([['Y','number'],['G','integer']],[[1,1],[1,1],[2,2],[2,2]]);
 await assert.rejects(()=>flat.run({columnIds:[flat.id('Y')],categoryColumnId:flat.id('G')}),/no spread within the levels/);
});

test('The chart stacks its panels and marks the pairs that differ',async()=>{
 const {run,options}=await stacked(),{ANOVA_GRAPHS}=await import('../pyplot/core/one-way-anova.mjs'),{oneWayAnovaFigure,oneWayAnovaCsv}=await import('../pyplot/core/one-way-anova-render.mjs');
 const data=await run({...options,errorRate:15,graphs:ANOVA_GRAPHS.map(([key])=>key)});
 for(const [width,height] of [[1000],[360],[900,700]]){
  const {traces,layout}=oneWayAnovaFigure(data,await graphOf({color1:'#aa2244'}),width,height),axes=[1,2,3,4,5,6].map(index=>[layout['xaxis'+(index>1?index:'')].domain,layout['yaxis'+(index>1?index:'')].domain]);
  for(const [index,[x,y]] of axes.entries()){
   assert.ok(x[0]>=0&&x[1]<=1&&y[0]>=0&&y[1]<=1&&y[0]<y[1]);
   for(const [other,down] of axes.slice(0,index))assert.ok(y[1]<down[0]||x[0]>other[1]||x[1]<other[0],'panels overlap at '+width);
  }
  assert.equal(traces.find(trace=>trace.fill==='toself').line.color,'#aa2244');
  const drawn=traces.filter(trace=>trace.xaxis==='x2');
  assert.equal(drawn.reduce((sum,trace)=>sum+trace.x.length,0),3);
  assert.equal(drawn.find(trace=>trace.name==='Significant').x.length,data.result.comparisons.pairs.filter(pair=>pair.significant).length);
 }
 // On its own, each chart fills its figure and keeps its own title.
 const {anovaCharts}=await import('../pyplot/core/one-way-anova-style.mjs'),charts=anovaCharts(data);
 assert.deepEqual(charts,['main','differences','probability','residuals','fits','order']);
 for(const [index,key] of charts.entries()){
  const {traces,layout}=oneWayAnovaFigure(data,{...await graphOf(),title:'Runs'},800,null,key),axes=Object.keys(layout).filter(name=>/^yaxis/.test(name));
  assert.deepEqual(axes,['yaxis'+['',2,3,3,3,3][index]]);assert.ok(traces.length&&layout[axes[0]].domain[1]>.8);assert.equal(layout.title.text,index?'':'Runs');
 }
 const lone=oneWayAnovaFigure(await run({...options,comparison:'none',graphs:['fits']}),await graphOf(),700);
 assert.equal(lone.layout.xaxis,undefined);assert.deepEqual(lone.traces[0].customdata.length,18);
 assert.match(oneWayAnovaCsv(data).join(''),/"Error",15,/);
});

test('One-Way ANOVA settings are checked, saved and restored',async()=>{
 const {normalizeOneWayAnovaStyle}=await import('../pyplot/core/one-way-anova-style.mjs');
 assert.deepEqual(normalizeOneWayAnovaStyle({showLetters:true,combined:false,sizes:{main:null},guides:[]}),{});
 for(const style of [{color21:'#aa2244'},{combined:'yes'},{sizes:{other:{width:500,height:400}}},{sizes:{main:{width:5,height:400}}},{boxWidth:2},{showLetters:1}])assert.throws(()=>normalizeOneWayAnovaStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 const {worker,request,options}=await stacked(),output=await worker('statisticalComputation',request({...options,comparison:'dunnett',control:'B'}));
 const {ONE_WAY_ANOVA_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const results={schemaVersion:ONE_WAY_ANOVA_WORKSPACE_VERSION,open:['a'],active:'a',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'a',kind:'one-way-anova',title:'One-Way ANOVA',policy:'manual',graph:await graphOf({color1:'#aa2244',showLetters:false,combined:true,sizes:{fits:{width:500,height:400,locked:false}}}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs'),reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:ONE_WAY_ANOVA_WORKSPACE_VERSION-1}));
});
