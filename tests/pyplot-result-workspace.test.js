const assert = require('node:assert/strict');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const graph={title:'Measurements',horizontalLabel:'Interval',verticalLabel:'Count',grid:true,legend:false,
 presetId:'ocean-analytics',overrides:{plotColor:'#f0f1f2',fontSize:18}};
const layout={navigator:23,results:58,navigatorCollapsed:true,worksheetCollapsed:false};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('an archive round trip preserves pinned result tabs, themes, and layout without cached output',async()=>{
 const {createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const source=createWorkerService();
 const dataset=source('register',{input:{name:'Measurement',source:{kind:'sample'},columns:[{name:'Diameter',type:'number'}],rows:[[1],[2],[3]]}});
 const request={datasetId:dataset.id,version:1,kind:'column',columnIds:[dataset.columns[0].id],bins:2};
 const expected=await source('statisticalProfile',request);
 const results={schemaVersion:1,documents:[{id:'result-1',title:'Diameter',kind:'profile',request,policy:'manual',graph}],
  open:['result-1'],active:'result-1',layout};
 const ws=(worker,action,args)=>worker('workspacePersistence',{action,confirmed:true,...args});
 const captured=await ws(source,'capture',{configuration:{results}});
 const decoded=await deserializeWorkspace(captured.blob);
 assert.deepEqual(decoded.dependencies,[{datasetId:dataset.id,version:1}]);
 assert.deepEqual(decoded.configuration.results,results);
 const restored=createWorkerService({portableImportsEnabled:true});
 const result=await ws(restored,'importPortable',{blob:captured.blob});
 const replayed=await restored('statisticalProfile',result.configuration.results.documents[0].request);
 assert.deepEqual(replayed.columns,expected.columns);
 assert.deepEqual(result.configuration.results,results);
 await assert.rejects(ws(source,'capture',{configuration:{results:{...results,open:['missing']}}}),{code:'INVALID_RESULT_CONFIGURATION'});
 const invalid=[{...results.documents[0],request:{...request,columnIds:['foreign']}}];
 await assert.rejects(ws(source,'capture',{configuration:{results:{...results,documents:invalid}}}),{code:'INVALID_PROFILE_REQUEST'});
});

test('manual refresh preserves the previous output on failure and live refresh coalesces newer versions',async t=>{
 const {createResultWorkspaceView}=await import('../pyplot/core/result-workspace-view.mjs');
 const {window}=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/'});
 t.after(()=>window.close());
 const {document}=window,root=document.querySelector('main'),navigator=document.querySelector('aside');
 const calls=[];
 let rejectRefresh=true;
 const data=version=>({datasetId:'input',version,columns:[]});
 let view;
 view=createResultWorkspaceView({document,root,navigator,reveal(){view.visible(true);},changed(){},editProfile(){},
  getOwner:()=>null,renderProfile(result,panel){panel.textContent='Profile version '+result.version;},
  api:{async statisticalProfile(request){calls.push(request.version);if(rejectRefresh)throw Error('Synthetic failure');return data(request.version);}}});
 view.show(true);
 view.datasets({datasets:[{id:'input',version:1}]});
 const key=view.record({datasetId:'input',version:1,kind:'overview',columnIds:[]},data(1),'Overview');
 view.select(key,false);
 view.datasets({datasets:[{id:'input',version:2}]});
 assert.match(root.textContent,/newer dataset version/);
 assert.deepEqual(calls,[]);
 [...root.querySelectorAll('button')].find(button=>button.textContent==='Refresh from current data').click();
 await tick();
 assert.match(root.textContent,/Synthetic failure/);
 assert.match(root.textContent,/Profile version 1/);
 rejectRefresh=false;
 const policy=root.querySelector('.pp-result-actions select');
 policy.value='live';policy.dispatchEvent(new window.Event('change'));
 view.datasets({datasets:[{id:'input',version:3}]});
 view.datasets({datasets:[{id:'input',version:4}]});
 await new Promise(resolve=>window.setTimeout(resolve,190));
 assert.deepEqual(calls,[2,4]);
 assert.match(root.textContent,/Profile version 4/);
 view.show(false);
 assert.equal(navigator.textContent,'');
 assert.doesNotMatch(root.textContent,/Profile version 4/);
});

test('closing a graph during Plotly rendering releases its detached renderer',async t=>{
 const {createResultChartView}=await import('../pyplot/core/result-chart-view.mjs');
 const {window}=new JSDOM('<div id="host"></div>');t.after(()=>window.close());
 const host=window.document.getElementById('host');
 let finish,target;
 const purged=[];
 const renderer={react(plot){target=plot;return new Promise(resolve=>{finish=resolve;});},purge(plot){purged.push(plot);}};
 const view=createResultChartView({document:window.document,host,loadRenderer:async()=>renderer});
 view.show([{name:'Length',points:[{label:'1 to 2',count:4}]}],graph,()=>assert.fail('Unexpected renderer failure'));
 await tick();
 assert.equal(target.parentElement,host);
 view.clear();
 assert.equal(host.childElementCount,0);
 finish();
 await tick();
 assert.deepEqual(purged,[target]);
});
