const test=require('node:test');
const assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const core=import('../pyplot/core/probability-distributions.mjs');

function near(actual,expected,tolerance=1e-10){
 assert.ok(Math.abs(actual-expected)<=tolerance,actual+' differs from '+expected);
}

test('all 30 probability models evaluate density or mass, cumulative probabilities, and quantiles',async()=>{
 const {DISTRIBUTION_CATALOG,createProbabilityModel,probabilityQuantile}=await core;
 assert.equal(DISTRIBUTION_CATALOG.length,30);
 assert.equal(new Set(DISTRIBUTION_CATALOG.map(d=>d.id)).size,30);
 for(const {id,parameters} of DISTRIBUTION_CATALOG){
  const model=createProbabilityModel(id,parameters.map(parameter=>parameter.value),[[.5,.25],[3,.75]]);
  for(const p of [.01,.5,.99]){
   const x=probabilityQuantile(model,p);
   assert.ok(Number.isFinite(x),id);
   const cdf=model.cdf(x);
   if(model.discrete){
    assert.ok(cdf>=p-1e-12,id);
    assert.ok(cdf-model.pdf(x)<p+1e-12,id);
   }else near(cdf,p,1e-9);
   assert.ok(model.pdf(x)>=0,id);
   near(cdf+model.sf(x),1);
  }
 }
});

test('reference values, small survival tails, and inclusive cutoff events',async()=>{
 const {createProbabilityModel,probabilityQuantile,probabilityRegion}=await core;
 const normal=createProbabilityModel('normal',[0,1]);
 near(normal.pdf(0),0.3989422804014327);
 near(probabilityQuantile(normal,.975),1.959963984540054);
 near(normal.sf(9),1.1285884059538405e-19,1e-30);
 const binomial=createProbabilityModel('binomial',[4,.5]);
 near(binomial.pdf(2),.375);
 near(probabilityRegion(binomial,'between',1,3),.625);
 near(probabilityRegion(binomial,'outside',1,3),.375);
 const poisson=createProbabilityModel('poisson',[4]);
 near(poisson.cdf(0),Math.exp(-4));
 assert.equal(probabilityQuantile(createProbabilityModel('poisson',[0]),.95),0);
 const hyper=createProbabilityModel('hypergeometric',[10,4,3]);
 near(hyper.pdf(2),.3);
 near(createProbabilityModel('f',[4,4]).cdf(1),.5);
 near(createProbabilityModel('chi-square',[2]).cdf(2),1-Math.exp(-1));
 assert.throws(()=>createProbabilityModel('normal',[0,0]),RangeError);
 assert.throws(()=>createProbabilityModel('hypergeometric',[10,11,2]),RangeError);
 assert.throws(()=>createProbabilityModel('custom-discrete',[],[[1,.2],[2,.3]]),RangeError);
 assert.equal(probabilityQuantile(normal,0),-Infinity);
 assert.equal(probabilityQuantile(normal,1),Infinity);
});

test('empirical probabilities use eligible denominators, count ties, and retain empty groups',async()=>{
 const {empiricalDistributions,probabilityQuantile,probabilityRegion}=await core;
 const [all,day,night,missing]=empiricalDistributions([1,2,2,5,null,'bad',null],['Day','Night','Day','Night','Day','Night',null]);
 assert.deepEqual([all,day,night,missing].map(g=>[g.label,g.n,g.missing]),[
  ['All rows',4,3],['Day',2,1],['Night',2,1],['(Missing group)',0,1],
 ]);
 near(all.pdf(2),.5);
 near(all.cdf(2),.75);
 near(night.sf(2),.5);
 assert.equal(probabilityQuantile(all,.75),2);
 assert.equal(probabilityQuantile(all,.76),5);
 assert.ok(Number.isNaN(missing.cdf(2)));
 near(probabilityRegion(all,'between',1,2),.5);
});

test('large Poisson tails and exact empirical and discrete jump boundaries',async()=>{
 const {createProbabilityModel,probabilityQuantile,empiricalDistributions}=await core;
 const poisson=createProbabilityModel('poisson',[1e7]);
 near(poisson.cdf(1e7),.5000841,2e-7);
 near(poisson.cdf(1e7)+poisson.sf(1e7),1);
 assert.equal(probabilityQuantile(poisson,.5),1e7);
 const [observed]=empiricalDistributions([...Array(9).fill(0),1]);
 const custom=createProbabilityModel('custom-discrete',[],[[0,.9],[1,.1]]);
 for(const model of [observed,custom]){
  assert.equal(probabilityQuantile(model,.9),0);
  assert.equal(probabilityQuantile(model,.9000001),1);
 }
});

test('specification limits count endpoints as in spec and Wilson intervals handle small groups',async()=>{
 const {createProbabilityModel,specificationTails,empiricalConfidenceInterval,empiricalDistributions}=await core;
 const distribution=createProbabilityModel('binomial',[4,.5]);
 const result=specificationTails(distribution,1,3);
 near(result.below,.0625);near(result.above,.0625);near(result.outside,.125);
 const [observed]=empiricalDistributions([-5,-1,0,1,5]);
 near(specificationTails(observed,-1,1).outside,.4);
 near(specificationTails(observed,null,1).outside,.2);
 const interval=empiricalConfidenceInterval(9,10);
 near(interval[0],.5958499732);near(interval[1],.9821237869);
 assert.equal(empiricalConfidenceInterval(0,5)[0],0);
 assert.equal(empiricalConfidenceInterval(5,5)[1],1);
 assert.equal(empiricalConfidenceInterval(0,0),null);
});

test('production commands open the same admin-gated probability tool without graph-setup routing',async()=>{
 const {APPLICATION_COMMANDS,PLOT_FAMILIES}=await import('../pyplot/core/application-commands.mjs');
 const probability=APPLICATION_COMMANDS.filter(command=>command.target==='pp-probability-distributions');
 assert.deepEqual(probability.map(item=>item.category),['Graph','Calc']);
 assert.ok(probability.every(item=>!item.plotType&&item.icon==='probability-distributions'));
 assert.ok(PLOT_FAMILIES.find(item=>item.label==='Distribution Analysis').charts.includes(probability[0].id));
});

test('the setup window records a result, draws nothing itself and says what is wrong beside its button',async()=>{
 const {createProbabilityWorkspace}=await import('../pyplot/core/probability-workspace.mjs');
 const {document}=new JSDOM('<!doctype html><section id="pp-probability-distributions"></section>',{url:'https://example.test/pyplot/'}).window,window=document.defaultView;
 const recorded=[];let full=false;
 const view=createProbabilityWorkspace({document,api:{},authorize:async()=>()=>true,onRecord:request=>full?null:recorded.push(request)});
 const run=async done=>{
  view.root.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  for(let i=0;i<100&&!done();i++)await new Promise(resolve=>setTimeout(resolve,5));assert.ok(done());
 };
 view.show('ready');view.open(null);
 const input=view.root.querySelector('[aria-label="Input values"]'),status=view.root.querySelector('[role=status]'),empty=()=>assert.equal(view.root.querySelector('.pp-probability-result, [aria-label="Probability distribution chart"], table'),null);
 empty();assert.ok(status.nextElementSibling.classList.contains('pp-plot-setup-footer'));
 input.value='nope';await run(()=>/finite numbers/.test(status.textContent));assert.equal(recorded.length,0);
 input.value='1.5';await run(()=>recorded.length===1);assert.equal(recorded[0].settings.argumentsInput,'1.5');assert.equal(status.textContent,'');empty();
 assert.equal(document.querySelector('script'),null,'the chart library is not loaded for the window');
 full=true;await run(()=>/maximum number of saved results/.test(status.textContent));
});
test('the observed comparison reads the pinned worksheet and renders grouped distributions',async()=>{
 const {createProbabilityWorkspace}=await import('../pyplot/core/probability-workspace.mjs');
 const dom=new JSDOM('<!doctype html><section id="pp-probability-distributions"></section>',{url:'https://example.test/pyplot/'});
 const {window}=dom,{document}=window;
 const original=document.head.append.bind(document.head),charts=[],requests=[];
 window.Plotly={version:'3.3.1',react:async(_plot,traces,layout)=>charts.push({traces,layout}),purge(){}};
 document.head.append=(...items)=>{original(...items);for(const item of items)if(item.tagName==='SCRIPT')queueMicrotask(()=>item.onload());};
 const cols=[{id:'measure',name:'Strength',type:'number'},{id:'group',name:'Shift',type:'text'}];
 const savedRequests=[];
 const view=createProbabilityWorkspace({document,authorize:async()=>()=>true,onChange:request=>savedRequests.push(request),api:{
  async range(request){
   requests.push(request);
   return {datasetId:'sheet',version:2,offset:0,columns:[{column:cols[0],values:[-1,0,1,null]},{column:cols[1],values:['Day','Day','Night','Night']}]};
  },
 }});
 const change=(label,value)=>{
  const input=[...view.root.querySelectorAll('label')].find(node=>node.firstChild.textContent.trim()===label).querySelector('select,input');
  if(input.type==='checkbox')input.checked=value;
  else input.value=value;
  input.dispatchEvent(new window.Event('change',{bubbles:true}));
 };
 try{
  view.show('ready');view.adopt({id:'sheet',version:2,rowCount:4,columns:cols});
  const settings=view.root.querySelector('form > details');
  settings.open=false;view.open({id:'sheet',version:2,rowCount:4,columns:cols});assert.equal(settings.open,true);
  change('Analysis mode','observed');change('Measurement or calculation column','measure');change('Group by','group');
  change('Lower specification limit','-0.5');change('Upper specification limit','0.5');change('Empirical confidence level','95');
  view.root.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  for(let i=0;i<30&&!view.root.querySelector('.pp-probability-summary:not(.pp-curve-parameters) table');i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0],{datasetId:'sheet',version:2,offset:0,limit:1000,columnIds:['measure','group']});
  const table=view.root.querySelector('.pp-probability-summary:not(.pp-curve-parameters) table');
  assert.ok(table,view.root.querySelector('[role=status]').textContent);
  assert.equal(table.tBodies[0].rows.length,4);
  const night=[...table.tBodies[0].rows].find(row=>row.cells[1].textContent==='Night');
  assert.equal(night.cells[2].textContent,'0');
  assert.equal(night.cells[3].textContent,'1');
  assert.equal(night.cells[4].textContent,'1');
  assert.equal(night.cells[5].textContent,'-0.5');
  assert.ok(charts[0].traces.some(trace=>trace.name==='Night (observed)'&&trace.line.shape==='hv'));
  const specs=[...view.root.querySelectorAll('.pp-probability-summary:not(.pp-curve-parameters) table')].find(item=>item.caption.textContent.startsWith('Specification limits'));
  assert.equal(specs.tBodies[0].rows[0].cells[4].textContent,'2');
  assert.equal(specs.tBodies[0].rows[0].cells[8].textContent,'20.77');
  assert.equal(night.cells[7].textContent,'0.79');
  assert.equal(charts[0].layout.xaxis.tickformat,'.2~f');
  assert.equal(charts[0].layout.yaxis.tickformat,'.2~%');
  assert.match(charts[0].traces[0].hovertemplate,/%\{y:\.2~%\}/);
  assert.ok(view.root.querySelector('.pp-probability-summary:not(.pp-curve-parameters) table').parentElement.hidden);
  change('Observed group layout','grid');
  for(let i=0;i<30&&charts.length<2;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(charts.at(-1).layout.annotations.length,2);
  assert.ok(charts.at(-1).layout.shapes.some(shape=>shape.type==='rect'));
  const chartCount=charts.length;
  change('Observed group layout','single');
  for(let i=0;i<30&&charts.length===chartCount;i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.deepEqual(charts.at(-1).traces.map(trace=>trace.name),['Normal A','Day (observed)']);
  change('Selected observed group','2');
  change('Selected observed group color','#123456');
  change('Chart X minimum','-3');change('Chart X maximum','7');change('Chart Y minimum','0');change('Chart Y maximum','1');
  const size=view.root.querySelector('.pp-chart-size-options');
  size.querySelector('summary').click();
  change('Width (px)','600');change('Height (px)','400');change('Lock aspect ratio',true);
  size.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  change('Tick decimal places','2');change('Chart title','Shift comparison');
  change('Theoretical line width','4');change('Observed line width','3');change('Legend position','top');
  change('Probe cumulative probability at X','0.5');change('Export width (px)','1200');
  change('PNG resolution','2');change('Export summary','include');
  view.format();
  [...view.root.querySelectorAll('button')].find(node=>node.textContent==='Show data summary').click();
  for(let i=0;i<30&&view.capture()?.settings.label!=='Shift comparison';i++)await new Promise(resolve=>setTimeout(resolve,10));
  const saved=view.capture();assert.ok(saved);
  assert.equal(saved.settings.activeGroup,'2');
  assert.deepEqual(saved.groupColors,[['Night','#123456']]);
  assert.equal(saved.settings.exportWidth,'1200');
  assert.deepEqual(saved.chartSize,{width:600,height:400,locked:true});
  assert.equal(saved.showSummary,true);
  assert.deepEqual(saved.source,{datasetId:'sheet',version:2});
  const {normalizeResultWorkspace}=await import('../pyplot/core/result-workspace-contract.mjs');
  const {defaultGraphOptions}=await import('../pyplot/core/plot-formatting.mjs');
  const {PROBABILITY_WORKSPACE_VERSION,PROBABILITY_DISTRIBUTIONS,validateProbabilityResultSource}=await import('../pyplot/core/probability-result-contract.mjs');
  const snapshot={schemaVersion:PROBABILITY_WORKSPACE_VERSION,documents:[{id:'probability-1',title:'Shift comparison',
   kind:PROBABILITY_DISTRIBUTIONS,request:saved,policy:'manual',graph:defaultGraphOptions()}],open:['probability-1'],active:'probability-1',
   layout:{navigator:20,results:60,navigatorCollapsed:false,worksheetCollapsed:false}};
  const dataset={id:'sheet',version:2,rowCount:4,columns:cols};
  const restored=normalizeResultWorkspace(JSON.parse(JSON.stringify(snapshot)),undefined,undefined,undefined,undefined,
   request=>validateProbabilityResultSource(request,dataset));
  assert.deepEqual(restored.documents[0].request,saved);
  const legacy={...saved,settings:{...saved.settings,decimals:'8'}};
  delete legacy.settings.showAreas;delete legacy.settings.showAreaLabels;
  const legacySettings=normalizeResultWorkspace({...snapshot,documents:[{...snapshot.documents[0],request:legacy}]}).documents[0].request.settings;
  assert.equal(legacySettings.decimals,'2');
  assert.equal(legacySettings.showAreas,true);
  assert.equal(legacySettings.showAreaLabels,false);
  assert.throws(()=>normalizeResultWorkspace({...snapshot,documents:[{...snapshot.documents[0],request:{...saved,
   settings:{...saved.settings,groupLayout:'invalid'}}}]}));
  view.show('closed');
  assert.equal(await view.restore(restored.documents[0].request,dataset),true,view.root.querySelector('[role=status]').textContent);
  assert.deepEqual(view.capture(),saved);
  assert.deepEqual(requests.at(-1),{datasetId:'sheet',version:2,offset:0,limit:1000,columnIds:['measure','group']});
  assert.equal(view.root.querySelector('.pp-probability-summary:not(.pp-curve-parameters) table').parentElement.hidden,false);
  const chart=charts.at(-1);
  assert.deepEqual(chart.traces.map(trace=>trace.name),['Normal A','Night (observed)']);
  assert.equal(chart.traces[1].line.color,'#123456');
  assert.deepEqual(chart.layout.xaxis.range,[-3,7]);
  assert.equal(chart.layout.title.text,'Shift comparison');
  view.show('closed');assert.equal(view.root.hidden,true);
  assert.equal(view.root.querySelector('.pp-probability-summary:not(.pp-curve-parameters) table'),null);

  // Reopen an independent theoretical chart in the same view without a worksheet.
  const theoretical={...saved,source:null,settings:{...saved.settings,mode:'compare',measure:'',group:'',activeGroup:'',
   groupLayout:'overlay',operation:'quantile',argumentsInput:'0.5',curve:'pdf',fit:false},
   models:[{...saved.models[0],family:'normal',parameters:['5','2'],color:'#135792'},
    {...saved.models[1],family:'weibull',parameters:['2','3'],color:'#924613'}],groupColors:[]};
  theoretical.customTheme={name:'Travel theme',presetId:theoretical.settings.theme,
   overrides:{plotColor:'#efe3cc',textColor:'#334455',fontSize:17,lineWidth:5}};
  theoretical.settings.modelWidth='';
  const independent={...snapshot,documents:[{...snapshot.documents[0],request:theoretical}]};
  const normalized=normalizeResultWorkspace(JSON.parse(JSON.stringify(independent)));
  const priorReads=requests.length;
  assert.equal(await view.restore(normalized.documents[0].request,null),true,view.root.querySelector('[role=status]').textContent);
  assert.equal(requests.length,priorReads);
  const custom=charts.at(-1);
  assert.equal(custom.layout.template.layout.plot_bgcolor,'#efe3cc');
  assert.equal(custom.layout.template.layout.font.color,'#334455');
  assert.equal(custom.layout.template.layout.font.size,17);
  assert.equal(custom.traces[0].line.width,5);
  assert.equal([...view.root.querySelectorAll('option')].find(node=>node.value==='chart'&&node.selected)?.textContent,
   'Travel theme (saved with chart)');
  assert.deepEqual(view.capture(),theoretical);
  assert.deepEqual(charts.at(-1).traces.filter(trace=>trace.showlegend!==false).map(trace=>trace.name),['Normal A','Weibull B']);
  assert.ok(charts.at(-1).traces.some(trace=>trace.fill==='tozeroy'));
  change('Show shaded probability areas',false);
  change('Show probability labels on chart',true);
  const annotated=view.capture();
  assert.equal(annotated.settings.showAreas,false);
  assert.equal(annotated.settings.showAreaLabels,true);
  assert.equal(await view.restore(annotated,null),true);
  assert.ok(charts.at(-1).traces.every(trace=>trace.fill!=='tozeroy'));
  assert.ok(charts.at(-1).layout.annotations.some(annotation=>/Normal A: 50%/.test(annotation.text)));
  assert.equal(charts.at(-1).layout.height,400);
  const outside={...theoretical,settings:{...theoretical.settings,mode:'single',operation:'outside',argumentsInput:'-4',
   upper:'4',xMin:'',xMax:'',showAreaLabels:true},models:[{...theoretical.models[0],parameters:['0','1']},theoretical.models[1]]};
  assert.equal(await view.restore(outside,null),true);
  const tails=charts.at(-1).traces.filter(trace=>trace.fill==='tozeroy');
  assert.equal(tails.length,2);
  assert.ok(tails[0].x[0]<-4&&tails[1].x.at(-1)>4);
  assert.deepEqual([tails[0].x.at(-1),tails[1].x[0]],[-4,4]);
  assert.ok(tails[0].y.at(-1)>0&&tails[1].y[0]>0);
  const colored={...outside,settings:{...outside.settings,argumentsInput:'-1',upper:'1',showAllAreas:true,
   lowerAreaColor:'#682da1',middleAreaColor:'#006061',upperAreaColor:'#9a4217'}};
  assert.equal(await view.restore(colored,null),true);
  const fills=charts.at(-1).traces.filter(trace=>trace.fill==='tozeroy');
  assert.deepEqual(fills.map(trace=>trace.fillcolor),['rgba(104,45,161,0.32)','rgba(0,96,97,0.32)','rgba(154,66,23,0.32)']);
  assert.deepEqual(charts.at(-1).layout.annotations.slice(1).map(({text,font})=>[text,font.color]),[
   ['Normal A · Lower tail: 15.87%','#682da1'],['Normal A · Middle: 68.27%','#006061'],['Normal A · Upper tail: 15.87%','#9a4217'],
  ]);
  assert.deepEqual(view.capture(),colored);
  const clipped={...outside,settings:{...outside.settings,xMin:'-5',xMax:'3'}};
  assert.equal(await view.restore(clipped,null),true);
  assert.equal(charts.at(-1).traces.filter(trace=>trace.fill==='tozeroy').length,1);
  assert.deepEqual(charts.at(-1).layout.xaxis.range,[-5,3]);
  const discrete={...outside,settings:{...outside.settings,argumentsInput:'1',upper:'3'},
   models:[{...outside.models[0],family:'binomial',parameters:['4','0.5']},outside.models[1]]};
  assert.equal(await view.restore(discrete,null),true);
  assert.deepEqual(charts.at(-1).traces.filter(trace=>trace.showlegend===false).map(trace=>trace.x),[[0,1],[4]]);
  assert.ok(charts.at(-1).layout.annotations.some(annotation=>annotation.text==='Binomial A: 37.5% outside'));
  view.show('closed');
 }finally{window.close();}
});
