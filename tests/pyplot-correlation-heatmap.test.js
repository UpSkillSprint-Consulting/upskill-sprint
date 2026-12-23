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

test('Heatmap explains precise thresholds, keeps matrix labels readable, and sorts the pair table',async()=>{
 const {pearsonPValue}=await import('../pyplot/core/correlation-heatmap.mjs');
 const {CORRELATION_DEFAULTS,correlationCellState}=await import('../pyplot/core/correlation-format.mjs');
 const {defaultGraphOptions,defaultPlotFormatting}=await import('../pyplot/core/plot-formatting.mjs');
 const {renderCorrelationHeatmap,renderCorrelationSummary}=await import('../pyplot/core/correlation-render.mjs');
 const {window}=new JSDOM('<main></main><aside></aside>');
 try{
  const document=window.document,host=document.querySelector('main'),summary=document.querySelector('aside');
  const variables=Array.from({length:30},(_,i)=>({label:'Process Temperature Sensor '+String(i+1).padStart(2,'0')}));
  const diagonal={r:1,p:null,q:null,n:10000},unavailable={r:null,p:null,q:null,n:0};
  const matrix=variables.map((_,i)=>variables.map((_,j)=>i===j?diagonal:unavailable));
  const pair=(i,j,r,n)=>{
   const p=pearsonPValue(r,n);
   matrix[i][j]=matrix[j][i]={r,p,q:p,n};
  };
  pair(0,1,.0196,10000);
  pair(0,2,.019601,10000);
  pair(1,2,-.999,3000);
  const graph={...defaultGraphOptions(),formatting:{...defaultPlotFormatting(true),
   correlation:{pMax:.05,showP:true,cellSize:36,labelAngle:0,positiveColor:'#777777'}}};
  const data={request:{options:{missing:'pairwise'}},result:{variables,matrix,testedPairs:3}};
  const chart=renderCorrelationHeatmap(document,host,data,graph);
  const cell=(i,j)=>host.querySelector('[data-row="'+i+'"][data-column="'+j+'"]');
  assert.equal(cell(0,1).dataset.status,'filtered');
  assert.match(cell(0,1).querySelector('title').textContent,/p = 0\.0500024.*Filtered: p .* exceeds 0\.05/);
  assert.equal(cell(0,2).dataset.status,'visible');
  assert.match(cell(0,2).querySelector('title').textContent,/p = 0\.0499907/);
  assert.match(cell(1,2).querySelector('title').textContent,/p <1e-320/);
  const adjusted={...CORRELATION_DEFAULTS,adjust:'bh',pMax:0};
  assert.equal(correlationCellState(matrix[1][2],1,2,adjusted),'filtered');
  assert.equal(correlationCellState({r:-1,p:0,q:0,n:10},1,2,adjusted),'visible');
  assert.equal(cell(0,0).querySelector('text').getAttribute('fill'),'#000000');
  const headers=[...host.querySelectorAll('[data-role="heatmap-column-headers"] text')];
  assert.deepEqual(headers.map(label=>label.firstChild.nodeValue),variables.map(({label})=>label));
  assert.equal(host.querySelector('details'),null);
  const exported=decodeURIComponent((await chart.image('svg')).split(',')[1]);
  assert.match(exported,/>Process Temperature Sensor 30<title>/);

  renderCorrelationSummary(document,data,graph,summary);
  const sort=summary.querySelector('select'),matching=summary.querySelector('input');
  const rows=()=>[...summary.querySelectorAll('tbody tr')];
  const change=control=>control.dispatchEvent(new window.Event('change'));
  assert.equal(rows().length,435);
  assert.match(rows()[0].lastElementChild.textContent,/exceeds 0\.05/);
  for(const option of ['Strongest correlation (|r|)','Smallest p-value','Smallest adjusted q-value']){
   sort.value=[...sort.options].find(choice=>choice.textContent===option).value;
   change(sort);
   assert.equal(rows()[0].cells[3].textContent,'-0.999000');
   assert.equal(rows().at(-1).cells[3].textContent,'—');
  }
  matching.checked=true;change(matching);
  assert.equal(rows().length,2);
  assert.equal(summary.querySelector('[role=status]').textContent,'2 of 435 pairs');
  chart.dispose();
  assert.equal(host.children.length,0);

  for(const triangle of ['full','upper','lower']){
   const view=renderCorrelationHeatmap(document,host,data,{...graph,horizontalLabel:'Process variables',
    formatting:{...graph.formatting,correlation:{...graph.formatting.correlation,triangle,labelAngle:45}}});
   const labels=host.querySelector('[data-role="heatmap-column-headers"]');
   const tick=labels.querySelector('text:has(title)');
   const first=cell(0,0).querySelector('rect');
   const last=cell(29,29).querySelector('rect');
   const firstY=Number(first.getAttribute('y'));
   const lastBottom=Number(last.getAttribute('y'))+Number(last.getAttribute('height'));
   if(triangle==='lower'){
    assert.ok(Number(tick.getAttribute('y'))>lastBottom);
    assert.equal(tick.getAttribute('text-anchor'),'end');
    assert.ok(Number(labels.querySelector('text').getAttribute('y'))>Number(tick.getAttribute('y')));
   }else{
    assert.ok(Number(tick.getAttribute('y'))<firstY);
    assert.equal(tick.getAttribute('text-anchor'),'start');
   }
   view.dispose();
  }
 }finally{window.close();}
});

test('Correlation Heatmap validates 30 variables, renders combined filters, and restores native workspaces',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {CORRELATION_WORKSPACE_VERSION,CORRELATION_BUBBLE_WORKSPACE_VERSION,FUSION_WORKSPACE_VERSION}=await import('../pyplot/core/result-workspace-contract.mjs');
 const {CORRELATION_BUBBLE_MATRIX}=await import('../pyplot/core/correlation-heatmap.mjs');
 const {CORRELATION_BUBBLE_DEFAULTS,normalizeCorrelationFormat}=await import('../pyplot/core/correlation-format.mjs');
 const {correlationBubblePoints}=await import('../pyplot/core/correlation-bubble-render.mjs');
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
 const bubbleRequest={...data.request,method:CORRELATION_BUBBLE_MATRIX};
 const bubble=await worker('statisticalComputation',bubbleRequest);
 assert.deepEqual(bubble.result,data.result);
 const overrides={showR:true,showP:true,adjust:'bh',pMax:.05,minAbsR:.75,triangle:'lower',diagonal:false,
  filteredBubbles:'fade',bubbleSize:75};
 const bubblePoints=correlationBubblePoints(bubble.result,{...CORRELATION_BUBBLE_DEFAULTS,...overrides});
 assert.equal(bubblePoints.length,6);
 assert.equal(bubblePoints.filter(point=>point.state==='visible').length,1);
 assert.match(bubblePoints.find(point=>point.state==='filtered').detail,/Filtered/);
 assert.equal(correlationBubblePoints(bubble.result,{...CORRELATION_BUBBLE_DEFAULTS,...overrides,filteredBubbles:'hide'}).length,4);
 assert.deepEqual(normalizeCorrelationFormat(overrides,true),overrides);
 assert.throws(()=>normalizeCorrelationFormat({bubbleSize:110},true),{code:'INVALID_RESULT_CONFIGURATION'});
 assert.throws(()=>normalizeCorrelationFormat({filteredBubbles:'fade'}),{code:'INVALID_RESULT_CONFIGURATION'});
 const bubbleSaved={...saved,schemaVersion:CORRELATION_BUBBLE_WORKSPACE_VERSION,
  documents:[{...saved.documents[0],kind:CORRELATION_BUBBLE_MATRIX,request:bubbleRequest,
    graph:{...graph,formatting:{...graph.formatting,correlation:overrides,chartSize:{width:720,height:540,locked:true}}}}]};
 await assert.rejects(()=>archives({...bubbleSaved,schemaVersion:CORRELATION_WORKSPACE_VERSION}),{code:'INVALID_RESULT_CONFIGURATION'});
 const bubbleArchive=await archives(bubbleSaved);
 const reopened=createWorkerService({portableImportsEnabled:true});
 const bubblePayload=await reopened('workspacePersistence',{action:'importPortable',confirmed:true,blob:bubbleArchive.blob});
 assert.deepEqual(bubblePayload.configuration.results,bubbleSaved);
 assert.deepEqual(await reopened('statisticalComputation',bubbleRequest),bubble);

 const fusion=await worker('statisticalComputation',{schemaVersion:1,method:'paired-alignment',methodVersion:1,
  source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,xColumnId:ids[0],yColumnId:ids[1]},
  options:{fusion:{mode:'bubble',sizeColumnId:ids[4]}}});
 const mixed={...bubbleSaved,schemaVersion:FUSION_WORKSPACE_VERSION,open:[...bubbleSaved.open,'fusion'],
  documents:[...bubbleSaved.documents,{id:'fusion',kind:'scatterplot',title:'Scatter & Bubble Fusion',policy:'manual',
    request:fusion.request,graph:defaultGraphOptions()}]};
 await assert.rejects(()=>archives({...mixed,schemaVersion:CORRELATION_BUBBLE_WORKSPACE_VERSION}),{code:'INVALID_RESULT_CONFIGURATION'});
 const mixedArchive=await archives(mixed);
 const reopenedMixed=createWorkerService({portableImportsEnabled:true});
 const mixedPayload=await reopenedMixed('workspacePersistence',{action:'importPortable',confirmed:true,blob:mixedArchive.blob});
 assert.deepEqual(mixedPayload.configuration.results,mixed);
});

test('Bubble comparison fits each cohort separately and drills into the exact pinned eligible rows',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {correlationCsv}=await import('../pyplot/core/correlation-render.mjs');
 const {correlationPairKey}=await import('../pyplot/core/correlation-format.mjs');
 const worker=createWorkerService();
 const rows=[[1,1,1,'A','Now'],[2,2,2,'A','Now'],[3,3,null,'B','Now'],[4,4,4,'B','Now'],
  [1,4,1,'A','Then'],[2,3,2,'A','Then'],[3,2,3,'B','Then'],[4,1,4,'B','Then'],[5,null,5,'B','Other']];
 const {id,version,schemaVersion,columns}=worker('register',{input:{name:'Cohort fixture',source:{kind:'sample'},
  columns:['X','Y','Z','Group','Period'].map((name,i)=>({name,type:i<3?'number':'text'})),rows}});
 const [x,y,z,group,period]=columns.map(column=>column.id);
 const request={schemaVersion:1,method:'correlation-bubble-matrix',methodVersion:1,
  source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:x},
  options:{columnIds:[x,y,z],missing:'listwise',categoryColumnId:group,comparison:{columnId:period,current:'Now',prior:'Then'}}};
 const data=await worker('statisticalComputation',request);
 const [a,b,current,prior]=data.result.cohorts;
 assert.deepEqual([a.label,b.label,current.key,prior.key],['A','B','current','prior']);
 assert.equal(data.result.matrix[1][0].n,7);
 assert.equal(current.matrix[1][0].n,3);
 assert.equal(prior.matrix[1][0].n,4);
 assert.ok(current.matrix[1][0].r>0.99999&&prior.matrix[1][0].r<-.99999);
 assert.ok(current.matrix[1][0].q<.001&&prior.matrix[1][0].q<.001);
 const drill=async cohort=>(await worker('statisticalComputation',{...request,options:{...request.options,inspectPair:{i:1,j:0,cohort}}})).result;
 assert.deepEqual((await drill('current')).points,[{x:1,y:1,row:1},{x:2,y:2,row:2},{x:4,y:4,row:4}]);
 assert.deepEqual((await drill(a.key)).points.map(point=>point.row),[1,2,5,6]);
 const graph={formatting:{correlation:{cohort:'comparison'}}};
 const selected=correlationCsv(data,graph,[correlationPairKey(1,0,'prior'),correlationPairKey(0,1,'prior')]);
 assert.equal(selected.length,2);
 assert.match(selected[1],/^prior,"Then","X","Y",4,-1/);
 assert.equal(correlationCsv(data,graph).length,16);
 await assert.rejects(()=>worker('statisticalComputation',{...request,options:{...request.options,
  comparison:{columnId:period,current:'Now',prior:' Now '}}}),{code:'INVALID_STATISTICAL_REQUEST'});
});
