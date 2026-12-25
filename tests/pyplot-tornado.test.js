const {test}=require('node:test');
const assert=require('node:assert/strict');

async function sheet(columns,rows){
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const worker=createWorkerService();
 const data=worker('register',{input:{name:'Tornado',source:{kind:'sample'},columns:columns.map(([name,type,unit])=>({name,type,...(unit?{unit}:{})})),rows}});
 const id=name=>data.columns.find(column=>column.name===name).id;
 const request=options=>({schemaVersion:1,method:'tornado',methodVersion:1,source:{datasetId:data.id,version:data.version,
  datasetSchemaVersion:data.schemaVersion,columnId:options.columnIds?.[0]??options.category},options});
 return {worker,id,request,run:options=>worker('statisticalComputation',request(options))};
}
const labels=data=>data.result.categories.map(row=>row.label);
const values=data=>data.result.categories.map(row=>data.result.series.map(side=>row.entries.find(entry=>entry.key===side.key)?.value??null));
const graphOf=async tornadoStyle=>{
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 return {...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),tornadoStyle}};
};
const invalid={code:'INVALID_STATISTICAL_REQUEST'};

test('Two value columns mirror, rank by impact, or measure from a baseline',async()=>{
 const {id,run}=await sheet([['Factor','text'],['Low','number'],['High','number']],
  [['Rates',90,110],['Material',70,150],['Labor',85,120],['Same side',110,130]]);
 const base={layout:'columns',category:id('Factor'),columnIds:[id('Low'),id('High')]};
 const mirrored=await run(base);
 assert.equal(mirrored.result.mirror,true);
 assert.deepEqual(labels(mirrored),['Same side','Material','Labor','Rates']);
 const signed=await run({...base,baseline:100});
 assert.equal(signed.result.mirror,false);
 assert.deepEqual(labels(signed),['Material','Labor','Same side','Rates']);
 assert.deepEqual(signed.result.categories.map(row=>row.impact),[80,35,30,20]);
 assert.deepEqual(values(signed)[0],[70,150]);
 const {tornadoFigure,tornadoCsv}=await import('../pyplot/core/tornado-render.mjs');
 const {traces,layout}=tornadoFigure(signed,await graphOf({headings:true,baselineLabel:'Base 100',labelContent:'percent'}),1000);
 assert.deepEqual([traces[0].base[0],traces[0].x[0],traces[1].x[0]],[100,-30,50]);
 assert.match(traces[1].text[0],/50\.0%/);
 // Both bars of "Same side" go right, so the shorter one is drawn last.
 assert.equal(traces.length,3);
 assert.deepEqual([traces[2].x,traces[2].showlegend],[[10],false]);
 assert.ok(layout.annotations.some(item=>item.text==='Base 100'));
 assert.ok(layout.xaxis.range[0]<70&&layout.xaxis.range[1]>150);
 assert.match(tornadoCsv(signed).join(''),/^"Factor","Low","Low valid observations","High","High valid observations","Total spread","Impact rank"\r\n"Material",70,1,150,1,80,1\r\n/);
 await assert.rejects(()=>run({...base,columnIds:[id('Low'),id('Low')]}),invalid);
 await assert.rejects(()=>run({...base,baseline:100,scale:'total'}),invalid);
});

test('A population pyramid shares one scale, sorts ages as numbers and shows percentages',async()=>{
 const rows=[];
 for(const [age,female,male] of [['5-9',3,1],['100+',0,1],['0-4',2,2],['10-14',1,0]]){
  for(let i=0;i<female;i++)rows.push([age,'Female']);
  for(let i=0;i<male;i++)rows.push([age,'Male']);
 }
 const {id,run}=await sheet([['Age','text'],['Sex','text']],rows);
 const base={layout:'category',category:id('Age'),side:id('Sex'),aggregation:'rows',sort:'label-reverse'};
 const counted=await run(base);
 assert.deepEqual(labels(counted),['100+','10-14','5-9','0-4']);
 const share=await run({...base,scale:'total',leftValue:'male',rightValue:'female'});
 assert.deepEqual(share.result.series.map(side=>side.label),['Male','Female']);
 assert.deepEqual(values(share),[[10,null],[null,10],[10,30],[20,20]]);
 const sides=await run({...base,scale:'side'});
 assert.equal(sides.result.categories.flatMap(row=>row.entries).reduce((sum,entry)=>sum+entry.value,0),200);
 const {tornadoFigure}=await import('../pyplot/core/tornado-render.mjs');
 const {layout,traces}=tornadoFigure(share,await graphOf({categoryPosition:'center',labelColor:'match',leftColor:'#2196f3'}),900);
 assert.deepEqual(layout.xaxis.range.slice().reverse(),layout.xaxis2.range);
 assert.ok(layout.xaxis.domain[1]<layout.xaxis2.domain[0]);
 assert.equal(layout.yaxis.showticklabels,false);
 assert.equal(traces[0].textfont.color,'#2196f3');
 assert.match(traces[0].text[0],/10\.0%/);
 const missing=await run({...base,rightValue:'Unknown'});
 assert.match(missing.result.notices.join(),/No rows have “Unknown”/);
});

test('One signed value splits at zero, limits bars and combines the rest',async()=>{
 const {id,run}=await sheet([['Input','text'],['Effect','number','mm']],[['A',5],['B',-9],['C',2],['D',-1],['E',0]]);
 const base={layout:'single',category:id('Input'),columnIds:[id('Effect')]};
 const all=await run(base);
 assert.deepEqual(labels(all),['B','A','C','D','E']);
 assert.equal(all.provenance.unit,'mm');
 const top=await run({...base,top:2,other:true});
 assert.deepEqual(labels(top),['B','A','Other (3)']);
 assert.deepEqual(values(top),[[-9],[5],[1]]);
 assert.match((await run({...base,top:2})).result.notices.join(),/2 largest of 5/);
 assert.deepEqual(labels(await run({...base,sort:'source-reverse'})),['E','D','C','B','A']);
 const {tornadoFigure}=await import('../pyplot/core/tornado-render.mjs');
 const plain=tornadoFigure(all,await graphOf({}),800),sided=tornadoFigure(all,await graphOf({colorBy:'sides',highlight:1,labels:'none'}),800);
 assert.equal(new Set(plain.traces.map(trace=>trace.marker.color)).size,1);
 assert.equal(plain.layout.showlegend,false);
 assert.deepEqual(sided.traces.map(trace=>trace.name),['Negative','Positive']);
 assert.deepEqual(sided.traces[0].marker.opacity,[1,.3]);
 assert.equal(sided.traces[0].textposition,'none');
 assert.ok(plain.traces.every(trace=>trace.width===.78));
});

test('Correlations match reference values, share ranks for ties, and skip constant columns',async()=>{
 const {averageRanks,pearson}=await import('../pyplot/core/tornado.mjs');
 assert.deepEqual([...averageRanks([10,20,20,5])],[2,3.5,3.5,1]);
 // Anscombe's first set
 const x=[10,8,13,9,11,14,6,4,12,7,5],y=[8.04,6.95,7.58,8.81,8.33,9.96,7.24,4.26,10.84,4.82,5.68];
 assert.ok(Math.abs(pearson(x,y)-.81642051634484)<1e-12);
 assert.ok(Math.abs(pearson(averageRanks(x),averageRanks(y))-.818181818181818)<1e-12);
 assert.ok(Math.abs(pearson(x.map(value=>value*1e300),y)-pearson(x,y))<1e-12);
 assert.equal(pearson([1,2],[1,2]),null);
 const {id,run}=await sheet([['Yield','number'],['Speed','number'],['Fixed','number'],['Gaps','number']],
  x.map((value,index)=>[y[index],value,3,index<4?null:-y[index]]));
 const columnIds=['Yield','Speed','Fixed','Gaps'].map(id);
 const data=await run({layout:'correlation',columnIds,method:'pearson'});
 assert.deepEqual(labels(data),['Gaps','Speed']);
 assert.deepEqual(data.result.categories.map(row=>row.entries[0].n),[7,11]);
 assert.match(data.result.notices.join(),/No correlation for Fixed/);
 assert.equal(data.result.measure,'Pearson correlation with Yield');
 await assert.rejects(()=>run({layout:'correlation',columnIds:[id('Yield')]}),invalid);
});

test('Tornado style keeps only changes, rejects unsafe values, and saves with the workspace',async()=>{
 const {normalizeTornadoStyle}=await import('../pyplot/core/tornado-style.mjs');
 const {tornadoLabel}=await import('../pyplot/core/tornado-render.mjs');
 assert.deepEqual(normalizeTornadoStyle({colorBy:'auto',labels:'auto',showBaseline:true,headings:false,leftTitle:''}),{});
 for(const style of [{leftColor:'red'},{opacity:2},{highlight:1.5},{leftTitle:'<b>'},{labels:'top'},{unknown:1}])
  assert.throws(()=>normalizeTornadoStyle(style),{code:'INVALID_RESULT_CONFIGURATION'});
 assert.equal(tornadoLabel(-30000,{prefix:'$',compact:true}),'-$30k');
 assert.equal(tornadoLabel(-.001,{decimals:1}),'0.0');
 const {worker,id,request}=await sheet([['Factor','text'],['Low','number'],['High','number']],[['A',-1,2],['B',-3,1]]);
 const {TORNADO_WORKSPACE_VERSION,normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
 const output=await worker('statisticalComputation',request({layout:'columns',category:id('Factor'),columnIds:[id('Low'),id('High')]}));
 const results={schemaVersion:TORNADO_WORKSPACE_VERSION,open:['t'],active:'t',layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'t',kind:'tornado',title:'Tornado Chart',policy:'manual',graph:await graphOf({leftColor:'#aa2244',guides:[{kind:'line',axis:'y',value:1,label:'Limit',color:null,width:2,dash:'dash'}]}),request:output.request}]};
 const {blob}=await worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results}});
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const reopened=createWorkerService({portableImportsEnabled:true});
 const payload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,results);
 assert.deepEqual(await reopened('statisticalComputation',output.request),output);
 assert.throws(()=>normalizeResultWorkspace({...results,schemaVersion:TORNADO_WORKSPACE_VERSION-1}));
});
