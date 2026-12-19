const assert=require('node:assert/strict');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

test('Pearson p-values agree with independent Student t reference cases',async()=>{
 const {pearsonPValue}=await import('../pyplot/core/correlation-heatmap.mjs');
 const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<2e-10,actual+' differs from '+expected);
 for(const r of [.01,.3,.7,.95,.999999]){
  near(pearsonPValue(r,3),2*Math.acos(r)/Math.PI);
  near(pearsonPValue(-r,4),1-r);
 }
 near(pearsonPValue(.5,10),.14111328125);
 const df=9998,r=.0196,t=r*Math.sqrt(df/(1-r*r));
 const integral=(start,end)=>{
  const steps=8192,h=(end-start)/steps;
  let total=0;
  for(let i=0;i<=steps;i++){
   const x=start+i*h,density=Math.exp(-(df+1)/2*Math.log1p(x*x/df));
   total+=(i===0||i===steps?1:i%2?4:2)*density;
  }
  return total*h/3;
 };
 near(pearsonPValue(r,df+2),integral(t,12)/integral(0,12));
 assert.equal(pearsonPValue(0,8),1);
 assert.equal(pearsonPValue(-1,8),0);
 assert.equal(pearsonPValue(1,2),null);
 assert.equal(pearsonPValue(null,8),null);
});

test('Correlation Heatmap validates 30 variables, renders combined filters, and restores native workspaces',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {CORRELATION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {correlationCsv,renderCorrelationHeatmap}=await import('../pyplot/core/correlation-render.mjs');
 const worker=createWorkerService();
 const headers=['Before','After','Unrelated','Constant',...Array.from({length:27},(_,i)=>'Measurement '+(i+1))];
 const rows=Array.from({length:8},(_,i)=>[i,i===0?null:i*3,i%2?1:-1,5,...Array.from({length:27},(_,j)=>((i+1)*(j+1))%11)]);
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Correlation reference',source:{kind:'sample'},
  columns:headers.map(name=>({name,type:'number'})),rows}});
 const ids=columns.map(column=>column.id);
 const request=(columnIds,missing='pairwise')=>({schemaVersion:1,method:'correlation-heatmap',methodVersion:1,
  source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:columnIds[0]},options:{columnIds,missing}});
 const compute=(columnIds,missing)=>worker('statisticalComputation',request(columnIds,missing));
 await assert.rejects(()=>compute(ids),{code:'INVALID_STATISTICAL_REQUEST'});
 await assert.rejects(()=>compute([ids[0],ids[0]]),{code:'INVALID_STATISTICAL_REQUEST'});
 const full=await compute(ids.slice(0,30));
 assert.equal(full.result.matrix.length,30);
 assert.ok(full.result.matrix.every(row=>row.length===30));
 const order=[ids[1],ids[0],ids[3],ids[2]];
 const data=await compute(order);
 const {matrix,variables,testedPairs}=data.result;
 assert.deepEqual(variables.map(column=>column.label),['After','Before','Constant','Unrelated']);
 assert.deepEqual(matrix[0][1],matrix[1][0]);
 assert.equal(matrix[0][1].n,7);
 assert.ok(Math.abs(matrix[0][1].r-1)<1e-15&&matrix[0][1].p<1e-15);
 assert.equal(matrix[1][3].n,8);
 assert.equal(matrix[2][0].p,null);
 assert.equal(matrix[2][0].reason,'CONSTANT_VARIABLE');
 assert.equal(matrix[0][0].p,null);
 assert.equal(testedPairs,3);
 const finite=matrix.flatMap((row,i)=>row.slice(0,i)).filter(cell=>cell.p!==null);
 assert.ok(finite.every(cell=>cell.q>=cell.p&&cell.q<=1));
 assert.equal((await compute(order,'listwise')).result.matrix[1][3].n,7);

 const graph={...defaultGraphOptions(),title:'Filtered correlations',legend:true,presetId:'arctic-report',
  formatting:{...defaultPlotFormatting(true),correlation:{
   pMax:.05,minAbsR:.75,showR:false,showP:true,adjust:'bh',triangle:'lower',diagonal:false,positiveColor:'#003399',
  }}};
 const {window}=new JSDOM('<main></main>');
 const host=window.document.querySelector('main');
 const chart=renderCorrelationHeatmap(window.document,host,data,graph);
 assert.equal(host.querySelectorAll('[data-status="visible"]').length,1);
 assert.equal(host.querySelectorAll('[data-status="unavailable"]').length,3);
 assert.equal(host.querySelectorAll('[data-status="filtered"]').length,2);
 assert.match(host.querySelector('[data-status="visible"] > text').textContent,/^q /);
 assert.equal(host.querySelector('[data-status="visible"] > rect').getAttribute('fill'),'#003399');
 assert.match(correlationCsv(data,graph).join(''),/^variable_1,variable_2,n,pearson_r,p_two_sided,q_bh,display\r\n/);
 const image=decodeURIComponent((await chart.image('svg')).split(',').slice(1).join(','));
 assert.equal(new window.DOMParser().parseFromString(image,'image/svg+xml').documentElement.localName,'svg');
 chart.dispose();assert.equal(host.children.length,0);window.close();

 const saved={schemaVersion:CORRELATION_WORKSPACE_VERSION,open:['correlation-1'],active:'correlation-1',
  layout:{navigator:22,results:55,navigatorCollapsed:false,worksheetCollapsed:false},
  documents:[{id:'correlation-1',kind:'correlation-heatmap',title:'Correlation Heatmap',request:data.request,policy:'manual',graph}]};
 const archives=configuration=>worker('workspacePersistence',{action:'capture',confirmed:true,configuration:{results:configuration}});
 await assert.rejects(()=>archives({...saved,schemaVersion:25}),{code:'INVALID_RESULT_CONFIGURATION'});
 const {blob}=await archives(saved);
 const restored=createWorkerService({portableImportsEnabled:true});
 const payload=await restored('workspacePersistence',{action:'importPortable',confirmed:true,blob});
 assert.deepEqual(payload.configuration.results,saved);
 assert.deepEqual(await restored('statisticalComputation',data.request),data);
});
