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

test('production commands open the same admin-gated probability tool without graph-setup routing',async()=>{
 const {APPLICATION_COMMANDS,PLOT_FAMILIES}=await import('../pyplot/core/application-commands.mjs');
 const probability=APPLICATION_COMMANDS.filter(command=>command.target==='pp-probability-distributions');
 assert.deepEqual(probability.map(item=>item.category),['Graph','Calc']);
 assert.ok(probability.every(item=>!item.plotType));
 assert.ok(PLOT_FAMILIES.find(item=>item.label==='Distribution Analysis').charts.includes(probability[0].id));
});

test('the observed comparison reads the pinned worksheet and renders grouped distributions',async()=>{
 const {createProbabilityWorkspace}=await import('../pyplot/core/probability-workspace.mjs');
 const dom=new JSDOM('<!doctype html><section id="pp-probability-distributions"></section>',{url:'https://example.test/pyplot/'});
 const {window}=dom,{document}=window;
 const original=document.head.append.bind(document.head),charts=[],requests=[];
 window.Plotly={version:'3.3.1',react:async(_plot,traces,layout)=>charts.push({traces,layout}),purge(){}};
 document.head.append=(...items)=>{original(...items);for(const item of items)if(item.tagName==='SCRIPT')queueMicrotask(()=>item.onload());};
 const cols=[{id:'measure',name:'Strength',type:'number'},{id:'group',name:'Shift',type:'text'}];
 const view=createProbabilityWorkspace({document,authorize:async()=>()=>true,api:{
  async range(request){
   requests.push(request);
   return {datasetId:'sheet',version:2,offset:0,columns:[{column:cols[0],values:[-1,0,1,null]},{column:cols[1],values:['Day','Day','Night','Night']}]};
  },
 }});
 const change=(label,value)=>{
  const input=[...view.root.querySelectorAll('label')].find(node=>node.firstChild.textContent.trim()===label).querySelector('select,input');
  input.value=value;input.dispatchEvent(new window.Event('change',{bubbles:true}));
 };
 try{
  view.show('ready');view.adopt({id:'sheet',version:2,rowCount:4,columns:cols});
  change('Analysis mode','observed');change('Measurement or calculation column','measure');change('Group by','group');
  view.root.querySelector('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  for(let i=0;i<30&&!view.root.querySelector('table');i++)await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(requests.length,1);
  assert.deepEqual(requests[0],{datasetId:'sheet',version:2,offset:0,limit:1000,columnIds:['measure','group']});
  const table=view.root.querySelector('table');
  assert.ok(table,view.root.querySelector('[role=status]').textContent);
  assert.equal(table.tBodies[0].rows.length,4);
  const night=[...table.tBodies[0].rows].find(row=>row.cells[1].textContent==='Night');
  assert.equal(night.cells[2].textContent,'0');
  assert.equal(night.cells[3].textContent,'1');
  assert.equal(night.cells[4].textContent,'1');
  assert.equal(night.cells[5].textContent,'-0.5');
  assert.ok(charts[0].traces.some(trace=>trace.name==='Night (observed)'&&trace.line.shape==='hv'));
  view.show('closed');assert.equal(view.root.hidden,true);
  assert.equal(view.root.querySelector('table'),null);
 }finally{window.close();}
});
