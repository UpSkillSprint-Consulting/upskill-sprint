const {test}=require('node:test'),assert=require('node:assert/strict'),{readFile}=require('node:fs/promises'),{JSDOM}=require('jsdom');
const {join}=require('node:path'),root=join(__dirname,'..'),load=path=>import('../'+path),text=path=>readFile(join(root,path),'utf8');
const CORE='pyplot/core/',FOLDER='tests/fixtures/pyplot-reference/ml/foundation/';
let parts;
const all=()=>parts??=(async()=>{
 const names=['worker-service','result-workspace-contract','result-workspace-view','plotly-theme-adapter','theme-catalog','ml/integration/data-service','ml/integration/features','ml/integration/feature-list','ml/integration/charts','ml/integration/chart-plot','ml/integration/result-view','ml/persistence/result-addition','ml/persistence/chart-view','ml/persistence/experiment-store','ml/contracts/config','ml/contracts/capabilities','ml/contracts/base','ml/runtime/asset-list'];
 const lib=Object.assign({},...await Promise.all(names.map(name=>load(CORE+name+'.mjs'))),await load(FOLDER+'worksheet.mjs'),await load(FOLDER+'results.mjs'),await load(FOLDER+'probe-feature.mjs'),await load('tests/fixtures/pyplot-reference/ml/runtime/ridge-manifest.mjs'),{fixture:JSON.parse(await text('tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json'))});
 lib.addWorkerOperation('mlData',lib.createMLDataService);lib.addResultKind(lib.ML_RESULTS);
 // One view is added for the whole process, as on the page. Each test gets its own controls.
 lib.made=[];lib.addResultView(lib.createMLResultView({features:lib.createFeatures([lib.PROBE]),onReady:controls=>lib.made.push(controls)}));return lib;
})();
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
/** A real worksheet, split and worker, with PyPlot's own results area and a drawing library that only writes down what it gets. */
async function page(t,{candidates=4,storage,dispatch,sheet,change}={}){
 const lib=await all();storage??=lib.memoryStorage();
 dispatch??=lib.createWorkerService({persistenceOwner:()=>'admin-a',localStorageFactory:storage.factory});
 const ask=async(...args)=>dispatch(...args),ws=(action,args={})=>ask('workspacePersistence',{action,...args});sheet??=await lib.enterWorksheet(ask,lib.buildWorksheet(lib.fixture,change?{change}:{}).input);
 const config=lib.configFor(lib.fixture,sheet,plain=>({...plain,search:{mode:'grid',candidates}})),rules=lib.rulesFor(sheet.id);
 const prepared={config,...await ask('mlData',{action:'prepare',config,rules,confirm:(await ask('mlData',{action:'check',config,rules})).confirm})};
 const dom=new JSDOM('<main></main><aside></aside>',{url:'https://pyplot.invalid/',pretendToBeVisual:true}),{window}=dom,{document}=window;t.after(()=>window.close());
 const drawn=new Map(),calls={changed:0,compute:0,react:0,purge:0};
 window.Plotly={version:'3.3.1',react(plot,traces,layout){calls.react++;drawn.set(plot,{traces,layout});return Promise.resolve();},purge(plot){calls.purge++;drawn.delete(plot);}};
 const append=document.head.append.bind(document.head);document.head.append=node=>{if(node.tagName==='SCRIPT')queueMicrotask(()=>node.onload());else append(node);};
 const main=document.querySelector('main'),navigator=document.querySelector('aside');let view;const compute=()=>{calls.compute++;throw Error('Nothing may be calculated');};
 view=lib.createResultWorkspaceView({document,root:main,navigator,reveal(){view.visible(true);},changed(){calls.changed++;},editProfile(){},renderProfile(data,panel){panel.textContent='Profile '+data.version;},
  getOwner:()=>'admin-a',authorize:async()=>()=>true,api:{statisticalProfile:compute,statisticalComputation:compute,metadata:compute}});
 const controls=lib.made.at(-1),session=lib.fakeSession(),score=session.finalTestML,state={saved:null};session.finalTestML=input=>score({...input,testRows:lib.testPredictions(prepared)});
 const save=async()=>{const {workspace,revision}=await ws('localSave',{id:state.saved?.id,name:'Project',expectedRevision:state.saved?.revision??null,requestId:'request-0000000001',configuration:{results:view.capture({...lib.LAYOUT})}});state.saved={id:workspace.id,revision:revision.id};};
 view.show(true);view.visible(true);const datasets=[{id:sheet.source.datasetId,version:sheet.source.version,name:'Strength tests'}];view.datasets({datasets});
 const record=(id='ml-1',n=1,options)=>{const run=lib.madeRun(prepared,n,options);controls.record({id,title:'Experiment '+n,graph:lib.GRAPH,experiment:run.experiment});return run;};
 const find=(selector,label)=>[...main.querySelectorAll(selector)].find(node=>(node.getAttribute('aria-label')??node.textContent).trim()===label),click=label=>{const node=find('button',label);assert.ok(node,label);node.click();};
 const choose=(label,value)=>{const input=find('input,select',label);assert.ok(input,label);input.value=value;input.dispatchEvent(new window.Event('change',{bubbles:true}));return input;};
 const tickBox=label=>{const input=[...main.querySelectorAll('label')].find(node=>node.textContent.trim()===label)?.querySelector('input');assert.ok(input,label);input.click();return input;};
 const cards=()=>[...main.querySelectorAll('[data-chart]')].map(node=>node.dataset.chart),figure=id=>drawn.get(main.querySelector(`[data-chart="${id}"] [role=img]`));
 return {...lib,storage,dispatch,ask,ws,sheet,prepared,window,document,main,navigator,view,controls,session,state,save,datasets,record,find,click,choose,tickBox,cards,figure,calls,drawn,store:controls.store};
}
const limits={seconds:60,resultBytes:1e6};

test('the feature list gives the browser exactly the capabilities that ML04 proved, and is empty in the product',async()=>{
 const {createFeatures,PROBE,probeManifest,RUNTIME,FEATURES,readMLCapabilities}=await all(),features=createFeatures([PROBE]);
 assert.deepEqual(structuredClone(features.manifestFor('browser',RUNTIME)),structuredClone(readMLCapabilities(probeManifest(RUNTIME))));
 assert.equal(features.manifestFor('local',RUNTIME),null);
 assert.deepEqual([FEATURES.charts,FEATURES.presets,FEATURES.manifestFor('browser',RUNTIME),FEATURES.manifestFor('local',RUNTIME)],[[],[],null,null]);
});
test('each item is Browser + Local, Local only or Not qualified, and never on without both Python files',async()=>{
 const {modeOf,MODES:PLAIN,BOTH,createFeatures,PROBE}=await all(),no={evidence:null,reason:'not proved'},yes={evidence:'proof',reason:null};
 assert.deepEqual([modeOf(BOTH),modeOf({...BOTH,browser:no}),modeOf({...BOTH,script:no}),modeOf({...BOTH,notebook:no}),modeOf({browser:yes,script:no,notebook:no})],['browser-and-local','local-only','not-qualified','not-qualified','not-qualified']);
 const probe=createFeatures([PROBE]).modes('methods','ridge');assert.equal(probe.mode,'not-qualified');assert.deepEqual(Object.keys(probe.reasons),['script','notebook']);assert.ok(PLAIN);
 assert.throws(()=>createFeatures([PROBE]).modes('methods','forest'),/Nothing in this list/);
});
test('the weakest part decides for a whole recipe, by name, and a stopped worker does not change the mode',async t=>{
 const {createFeatures,withModes,BOTH,RUNTIME,prepared:{config}}=await page(t),data={rows:480,blanks:{numeric:true,category:true},encodedColumns:null},no={evidence:null,reason:'Too large for the browser'};
 const mode=(part,more={},recipe=config,size=data)=>createFeatures([part]).recipeMode(recipe,size,{runtime:RUNTIME,...more}),change=(method,edit)=>withModes(BOTH,copy=>edit(copy.methods.find(item=>item.method.id===method)));
 const full=mode(withModes(BOTH));assert.deepEqual([full.mode,full.run,full.browser,full.local,full.deferred],['browser-and-local',{allowed:true,reason:null},[],[],['encoded-size']]);
 const stopped=mode(withModes(BOTH),{running:false});assert.deepEqual([stopped.mode,stopped.run.allowed],['browser-and-local',false]);assert.match(stopped.run.reason,/not available right now/);
 const local=mode(change('ridge',item=>{item.modes.browser=no;}));assert.deepEqual([local.mode,local.run.allowed,local.local,local.browser.length,local.browser[0].step],['local-only',false,[],1,'model']);assert.match(local.run.reason,/ridge\. Too large for the browser/);
 for(const way of ['script','notebook']){const none=mode(change('standardize',item=>{item.modes[way]=no;}));assert.deepEqual([none.mode,none.run.allowed,none.local.map(item=>item.code)],['not-qualified',false,['METHOD_UNKNOWN']]);assert.match(none.local[0].message,/standardize\. Too large/);}
 // Larger limits as a Python file: the same recipe is then local only.
 const {method}=withModes(BOTH).manifest.methods.find(item=>item.method.id==='ridge'),wide=change('ridge',item=>{item.method.limits={rows:100,encodedCells:840000};item.local={settings:method.settings,limits:method.limits};});
 assert.deepEqual([mode(wide).mode,mode(wide).browser.map(item=>item.code)],['local-only',['TOO_MANY_ROWS']]);
 const part=(key,find,edit=item=>{item.modes.browser=no;})=>mode(withModes(BOTH,copy=>edit(copy[key].find(find))));
 assert.deepEqual([part('searches',item=>item.search==='grid'),part('splits',item=>item.split==='grouped'),part('measures',item=>item.measure.id==='rmse')].map(item=>[item.mode,item.browser[0].code]),[['local-only','SEARCH_UNSUPPORTED'],['local-only','SPLIT_UNSUPPORTED'],['local-only','MEASURE_UNSUPPORTED']]);
 const empty=createFeatures([]).recipeMode(config,data,{runtime:RUNTIME});assert.equal(empty.mode,'not-qualified');assert.ok(empty.browser.length>=5&&empty.browser.every(item=>/not part of this release/.test(item.message)));
});
test('a feature that is unclear, doubled or carries more than data is refused',async()=>{
 const {createFeatures,PROBE,withModes,BOTH}=await all(),bad=(edit,pattern,charts=PROBE.charts)=>assert.throws(()=>createFeatures([{manifest:withModes(BOTH,edit).manifest,charts}]),pattern);
 bad(copy=>{copy.methods[0].modes.browser={evidence:null,reason:null};},/either its evidence or the reason/);bad(copy=>{copy.methods[0].modes.browser={evidence:'a',reason:'b'};},/either its evidence or the reason/);
 bad(copy=>{copy.methods[0].method.evidence='elsewhere';},/takes its evidence from its modes/);bad(copy=>{copy.methods.push(copy.methods[0]);},/A method is listed twice/);
 bad(copy=>{copy.methods[4].local={settings:{},limits:copy.methods[4].method.limits};},/other settings/);bad(copy=>{copy.charts[0].entry.script='alert(1)';},/unknown field/);bad(copy=>{copy.charts[0].entry.group='other';},/must be one of/);
 bad(()=>{},/do not match its list/,{});bad(copy=>{copy.presets[0].variants[0].recipe.pipeline.model.code='x';},/unknown field/);bad(copy=>{copy.presets[0].variants[0].recipe.search={mode:'grid',candidates:5};},/tuned setting/);
 assert.throws(()=>createFeatures([PROBE,PROBE]),/listed twice/);
});
test('a preset gives ordinary steps with the same identity as the same steps chosen by hand, and changes no draft',async t=>{
 const {createFeatures,PROBE,configHash,readMLConfig,prepared:{config}}=await page(t),features=createFeatures([PROBE]),before=JSON.stringify(config);
 const {config:made,from,leftOut}=features.presetConfig('probe-ridge',config,'tuned'),plain=structuredClone(config),{recipe}=PROBE.manifest.presets[0].variants[1];
 const byHand=readMLConfig({...plain,pipeline:structuredClone(recipe.pipeline),search:{...recipe.search}});
 assert.equal(configHash(made),configHash(byHand));assert.deepEqual([from,leftOut],[{preset:'probe-ridge',version:1,variant:'tuned'},[]]);assert.equal(JSON.stringify(config),before);assert.doesNotMatch(JSON.stringify(made),/probe-ridge/);
 assert.equal(features.presetConfig('probe-ridge',config).from.variant,'fixed');assert.throws(()=>features.presetConfig('probe-ridge',config,'lasso'),/no such variant/);assert.throws(()=>features.presetConfig('other',config),/not part of this release/);
 const numbers=readMLConfig({...plain,roles:{...plain.roles,predictors:plain.roles.predictors.filter(item=>item.as==='numeric')}});assert.deepEqual([features.presetConfig('probe-ridge',numbers).leftOut,features.presetConfig('probe-ridge',numbers).config.pipeline.category],[['category'],[]]);
 assert.throws(()=>features.presetConfig('probe-ridge',{...plain,task:'classification'}),/another kind of target/);
});
test('charts are offered by task, model and what was saved, each missing one with its reason',async t=>{
 const {chartStates,createFeatures,PROBE,record,store,prepared:{config}}=await page(t),{charts}=createFeatures([PROBE]);record();
 const [{experiment}]=store.documents,states=chartStates(charts,{config,result:experiment.result}),status=Object.fromEntries(states.map(item=>[item.id,item.status]));
 assert.deepEqual(status,{'probe-agreement':'available','probe-final-agreement':'unavailable','probe-residuals':'available','probe-fold-scores':'available','probe-alpha':'available','probe-learning':'needs-extra'});
 assert.match(states.find(item=>item.id==='probe-final-agreement').reason,/not shown before it/);assert.match(states.find(item=>item.id==='probe-learning').reason,/ten more trainings/);
 assert.ok(chartStates(charts,{config}).every(item=>item.status==='planned'));
});
test('a chart sees no held-back row before the final test: not in its input, its drawing or on the page',async t=>{
 const {chartInput,record,store,prepared,main,controls,session,save,find,drawn}=await page(t),{split}=prepared,run=record();controls.connect({session,save});await tick();
 const [{experiment}]=store.documents,input=chartInput(experiment),held=new Set(split.holdout.test);
 assert.equal(input.finalTest,null);assert.ok(input.foldPredictions.rows.every(row=>!held.has(row)));assert.deepEqual(Object.keys(input).sort(),['features','featuresTotal','finalTest','foldPredictions','measure','model','selected','state','task','trials','trialsPlanned']);
 assert.ok([...drawn.values()].every(({traces})=>traces.every(item=>item.x.length<=split.holdout.train.length)));assert.match(main.textContent,/The final test has not been run/);
 // A result that claims to be unfinished cannot carry the rows either.
 assert.equal(chartInput({...experiment,result:{...experiment.result,predictions:[...experiment.result.predictions,{from:'final-test',rows:[1],actual:[1],predicted:[1],total:1}]}}).finalTest,null);
 assert.equal((await controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits})).status,'evaluated');await tick();
 assert.ok(find('h4','Actual and predicted (final test)'));assert.match(main.textContent,/Final test done once/);
});
test('other target values in the held-back rows change nothing that is drawn before the final test',async t=>{
 const first=await page(t),held=new Set(first.prepared.split.holdout.test);first.record();first.tickBox('All available');await tick();
 const second=await page(t,{change:(row,index)=>held.has(index)?[...row.slice(0,5),row[5]+1000,...row.slice(6)]:row});assert.deepEqual([...second.prepared.split.holdout.test],[...held]);second.record();second.tickBox('All available');await tick();
 const figures=p=>JSON.stringify(p.cards().map(id=>[id,p.figure(id)]));assert.equal(first.cards().length,4);assert.equal(figures(second),figures(first));
});
test('a chart choice or a title that is changed while the final test runs is kept',async t=>{
 const p=await page(t),run=p.record();p.controls.connect({session:p.session,save:p.save});const test=p.controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits});
 p.tickBox('All available');p.store.present('ml-1',{title:'Renamed'});assert.equal((await test).status,'evaluated');const [document]=p.store.documents;assert.deepEqual([document.title,document.chartView.choice,document.experiment.result.state],['Renamed','all','evaluated']);assert.equal(p.cards().length,5);
});
test('a project holds twelve results of all kinds together',async t=>{
 const p=await page(t),{datasetId,version}=p.sheet.source;for(let index=0;index<11;index++)assert.ok(p.view.record({datasetId,version,kind:'overview',columnIds:[]},{datasetId,version,columns:[]},'Overview '+index));
 p.record();assert.throws(()=>p.record('ml-2',2),/already has 12 saved results/);assert.equal(p.view.record({datasetId,version,kind:'overview',columnIds:[]},{datasetId,version,columns:[]},'One more'),null);assert.equal(p.view.capture({...p.LAYOUT}).documents.length,12);
});
test('the fixture dispatcher finds the checks of the slices, and refuses a file without one',async t=>{
 const {mkdtemp,rm,writeFile}=require('node:fs/promises'),{pathToFileURL}=require('node:url'),{sliceChecks}=await load('scripts/pyplot-fixtures/ml-manifest.mjs'),folder=await mkdtemp(join(require('node:os').tmpdir(),'ml-slices-'));t.after(()=>rm(folder,{recursive:true,force:true}));const at=pathToFileURL(folder+'/');
 assert.deepEqual(await sliceChecks(new URL('missing/',at)),[]);
 for(const name of ['b.mjs','a.mjs'])await writeFile(join(folder,name),'export const check=()=>"'+name+'";');await writeFile(join(folder,'notes.md'),'x');const found=await sliceChecks(at);assert.deepEqual(found.map(item=>[item.file,item.check()]),[['a.mjs','a.mjs'],['b.mjs','b.mjs']]);
 await writeFile(join(folder,'c.mjs'),'export const other=1;');await assert.rejects(sliceChecks(at),/c\.mjs does not export a check/);
 // The shared check runs in the PyPlot browser suite, not only on its own.
 assert.match(await text('scripts/pyplot-shell-browser.mjs'),/flag:'PYPLOT_ML_ONLY',message:[^\n]+run:checkMLStudio/);
});
test('the evaluation and its warnings stay when every chart is hidden, and no display change touches the experiment',async t=>{
 const p=await page(t),run=p.record();p.controls.connect({session:p.session,save:p.save});await p.controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits});await tick();
 const identity=()=>JSON.stringify([p.store.documents[0].experiment,p.store.ledger]),before=identity(),asked=p.session.asked.length,slots=p.store.documents.length;
 assert.deepEqual(p.cards(),['probe-agreement','probe-final-agreement','probe-residuals']);
 for(const name of ['Clear all in Model performance'])p.click(name);p.tickBox('Residuals and predictions');
 assert.deepEqual(p.cards(),[]);assert.equal(p.drawn.size,0);
 const evaluation=p.main.querySelector('[data-evaluation]').textContent;assert.match(evaluation,/Final test done once/);assert.match(evaluation,/Final test/);assert.match(evaluation,/Rows held back for the final test/);assert.match(evaluation,/grouped/);
 p.tickBox('All available');p.choose('Theme','projector-dark');p.click('Apply graph options');p.click('Reset to recommended');p.click('Reset to inherited');
 assert.equal(identity(),before);assert.deepEqual([p.session.asked.length,p.calls.compute,p.store.documents.length],[asked,0,slots]);
 assert.equal(p.store.documents[0].chartView,undefined);assert.ok(p.calls.changed>=6);
});
test('recommended, all and an own choice in an own order, by keyboard, with the focus kept',async t=>{
 const p=await page(t);p.record();await tick();
 assert.deepEqual(p.cards(),['probe-agreement','probe-residuals']);p.tickBox('All available');assert.deepEqual(p.cards(),['probe-agreement','probe-residuals','probe-fold-scores','probe-alpha']);
 const blocked=p.find('label','Learning curve')?.querySelector('input')??[...p.main.querySelectorAll('label')].find(node=>node.textContent.includes('Learning curve')).querySelector('input');assert.equal(blocked.disabled,true);assert.match(p.document.getElementById(blocked.getAttribute('aria-describedby')).textContent,/ten more trainings/);
 p.tickBox('Residuals and predictions');assert.deepEqual(p.cards(),['probe-agreement','probe-fold-scores','probe-alpha']);assert.equal(p.find('input','My own choice')??p.main.querySelector('input[value=custom]').checked,true);
 p.click('Move up Penalty and score');assert.deepEqual(p.cards(),['probe-agreement','probe-alpha','probe-fold-scores']);assert.equal(p.document.activeElement.getAttribute('aria-label'),'Move up Penalty and score');
 p.click('Move up Penalty and score');assert.deepEqual(p.cards()[0],'probe-alpha');assert.equal(p.document.activeElement.getAttribute('aria-label'),'Move down Penalty and score');
 assert.deepEqual(p.store.documents[0].chartView.charts,['probe-alpha','probe-agreement','probe-fold-scores']);
 const search=p.find('input','Find a chart');search.value='penalty';search.dispatchEvent(new p.window.Event('input'));assert.deepEqual([...p.main.querySelector('[data-evaluation]').parentElement.querySelectorAll('fieldset')].filter(node=>!node.hidden&&node.querySelector('input[type=checkbox]')).map(node=>node.querySelector('legend').textContent),['Tuning and comparison']);
 p.click('Reset to recommended');assert.deepEqual(p.cards(),['probe-agreement','probe-residuals']);
});
test('every theme of the catalog reaches all charts or one, keeps the numbers and keeps the guide lines apart',async t=>{
 const p=await page(t);p.record();await tick();
 const numbers=id=>JSON.stringify(p.figure(id).traces.map(({x,y,name})=>({x,y,name}))),before=numbers('probe-agreement'),options=[...p.find('select','Theme').options].map(item=>item.value);
 assert.deepEqual(options,['',...p.listThemes().map(item=>item.id)]);
 for(const {id} of p.listThemes()){
  p.choose('Theme',id);p.click('Apply graph options');await tick();const {layout}=p.createPlotlyThemeTemplate(id,{});
  for(const chart of p.cards()){const drawn=p.figure(chart);assert.deepEqual([drawn.layout.paper_bgcolor,drawn.layout.plot_bgcolor,drawn.layout.font.color],[layout.paper_bgcolor,layout.plot_bgcolor,layout.font.color],id);const guide=drawn.traces.at(-1);assert.deepEqual([guide.line.dash,guide.line.color],['dash',layout.font.color]);}
  assert.equal(numbers('probe-agreement'),before);
 }
 p.choose('Graph to edit','probe-residuals');p.choose('Theme','ocean-analytics');p.choose('Chart title','Errors <b>1</b>');p.choose('Line color','#112233');p.click('Apply graph options');await tick();
 const {plot_bgcolor,title}=p.figure('probe-residuals').layout;assert.notEqual(plot_bgcolor,p.figure('probe-agreement').layout.plot_bgcolor);assert.equal(title.text,'Errors &lt;b>1&lt;/b>');assert.notEqual(p.figure('probe-residuals').traces.at(-1).line.color,'#112233');
 p.click('Reset to inherited');await tick();assert.equal(p.figure('probe-residuals').layout.plot_bgcolor,p.figure('probe-agreement').layout.plot_bgcolor);
});
test('a preview is not saved, and a wrong setting is refused in words',async t=>{
 const p=await page(t);p.record();await tick();const {changed}=p.calls,own=p.figure('probe-agreement').layout.plot_bgcolor;
 p.choose('Theme','projector-dark');p.click('Preview');await tick();assert.notEqual(p.figure('probe-agreement').layout.plot_bgcolor,own);assert.deepEqual([p.calls.changed,p.store.documents[0].chartView],[changed,undefined]);
 p.click('Discard changes');await tick();assert.equal(p.figure('probe-agreement').layout.plot_bgcolor,own);assert.equal(p.find('select','Theme').value,'');
 p.choose('Graph to edit','probe-agreement');p.choose('Line color','red');p.click('Apply graph options');assert.match(p.main.textContent,/#RRGGBB/);assert.equal(p.store.documents[0].chartView,undefined);
});
test('the result comes back exactly from a project, without a model, a calculation or a saved theme',async t=>{
 const p=await page(t),custom={name:'Plant <report>',presetId:'evergreen-night',overrides:{fontSize:17}},run=p.record();p.controls.connect({session:p.session,save:p.save});
 p.store.present('ml-1',{title:'Heats "A" <1>',chartView:{kind:'ml-chart-view',schemaVersion:1,choice:'custom',charts:['probe-alpha','probe-gone','probe-final-agreement'],appearance:{customTheme:custom},panels:{'probe-alpha':{title:'Penalty',xScale:'log'}}}});
 await p.controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits});await p.save();const before=JSON.stringify(p.store.documents);
 const next=await page(t,{storage:p.storage,dispatch:p.dispatch,sheet:p.sheet}),{configuration,datasets}=await next.ws('localRestore',{id:p.state.saved.id,confirmed:true});
 const {compute}=next.calls;next.view.restore(null);next.view.restore(configuration.results);next.view.datasets({datasets});await tick();
 assert.equal(JSON.stringify(next.store.documents),before);assert.equal(JSON.stringify(next.view.capture({...next.LAYOUT})),JSON.stringify(p.view.capture({...p.LAYOUT})));
 assert.deepEqual(next.cards(),['probe-alpha','probe-final-agreement']);assert.match(next.main.textContent,/probe-gone: This release of PyPlot does not have this chart/);
 const {layout}=next.figure('probe-alpha');assert.deepEqual([layout.font.size,layout.xaxis.type,layout.title.text],[17,'log','Penalty']);assert.equal(next.calls.compute,compute);assert.equal(next.session.asked.length,0);
 assert.ok([...next.find('select','Saved custom theme').options].some(item=>item.textContent==='Plant <report> (saved with this result)'));assert.match(next.navigator.textContent,/Heats "A" <1>/);
});
test('a wrong chart choice in a project file is refused, and hidden settings cannot ride along',async t=>{
 const p=await page(t);p.record();const view={kind:'ml-chart-view',schemaVersion:1,choice:'recommended',charts:[],appearance:null,panels:{}},save=chartView=>{const results=p.view.capture({...p.LAYOUT});results.documents[0].chartView=chartView;return p.ws('localSave',{name:'x',expectedRevision:null,requestId:'request-0000000001',configuration:{results}});};
 for(const wrong of [{...view,run:'code'},{...view,choice:'some'},{...view,charts:['probe-alpha']},{...view,choice:'custom',charts:['a','a']},{...view,appearance:{}},{...view,appearance:{presetId:'no-theme'}},{...view,panels:{a:{lineColor:'url(x)'}}},{...view,schemaVersion:2}])await assert.rejects(save(wrong));
 await save({...view,appearance:{presetId:'projector-dark'}});
});
test('a broken chart says so, stops no other, and an unknown value is a gap and never zero',async()=>{
 const {drawChart,chartStates,createFeatures,PROBE,readChart,chartFigure,GRAPH}=await all(),chart={kind:'ml-chart',schemaVersion:1,x:{title:'a',type:'number'},y:{title:'b',type:'number'},series:[{name:'s',type:'line',role:'data',x:[1,2,3],y:[1,null,3]}],notes:[]},experiment={config:{task:'regression',pipeline:{model:{method:'ridge'}}},result:{predictions:[],trials:[],state:'partial',finalTest:null}};
 // Through the feature list, because a chart can no longer be made without its proof (ML06-P3-02).
 const reasonOf=make=>{const manifest=structuredClone(PROBE.manifest);manifest.charts=[{...manifest.charts[0],entry:{...manifest.charts[0].entry,needs:[]}}];const [state]=chartStates(createFeatures([{manifest,charts:{'probe-agreement':make}}]).charts,experiment);return drawChart(state,experiment).reason;};
 assert.match(reasonOf(()=>{throw Error('no data');}),/could not be made: no data/);assert.match(reasonOf(()=>({...chart,layout:{}})),/unknown field/);
 const figure=chartFigure(readChart(chart),{title:'T',graph:GRAPH});assert.deepEqual(figure.traces[0].y,[1,null,3]);assert.equal(figure.traces[0].connectgaps,false);assert.match(figure.notes.join(),/1 value could not be worked out/);
 const text=chart.series[0];for(const series of [[],[{...text,x:['1','2','3']}],[{...text,y:[1,2]}],[text,text],[{...text,y:[1,NaN,3]}],[{...text,type:'pie'}]])assert.throws(()=>readChart({...chart,series}));
});
test('removing, undoing, renaming and closing work as for every other result, and the final test stays used',async t=>{
 const p=await page(t),run=p.record();p.controls.connect({session:p.session,save:p.save});await p.controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits});p.record('ml-2',2);await tick();
 const profile=p.view.record({datasetId:p.sheet.source.datasetId,version:p.sheet.source.version,kind:'overview',columnIds:[]},{datasetId:p.sheet.source.datasetId,version:p.sheet.source.version,columns:[]},'Overview');
 const order=()=>p.view.capture({...p.LAYOUT}).documents.map(item=>item.id),before=order(),ledger=JSON.stringify(p.store.ledger);assert.deepEqual(before,['ml-1','ml-2',profile]);
 p.view.select('ml-1');p.click('Remove saved result');assert.deepEqual(order(),['ml-2',profile]);assert.equal(p.store.documents.length,1);
 const captured=p.view.capture({...p.LAYOUT});assert.equal(JSON.stringify(captured.ledger),ledger);assert.equal(captured.schemaVersion,80);
 p.store.putBack('ml-1');assert.equal(JSON.stringify(p.store.ledger),ledger);assert.throws(()=>p.store.putBack('ml-1'),/no longer be put back/);
 p.window.prompt=()=>'New name';p.view.select('ml-2');p.click('Rename result');assert.equal(p.store.documents.find(item=>item.id==='ml-2').title,'New name');assert.equal(p.find('button','Duplicate result').hidden,true);assert.equal(p.find('button','Edit analysis').hidden,true);
 p.view.select(profile);assert.equal(p.main.querySelector('[data-evaluation]'),null);assert.match(p.main.textContent,/Profile/);assert.equal(p.find('button','Edit analysis').hidden,false);assert.equal(p.drawn.size,0);
});
test('undo puts a removed result back in its place, through the results area itself',async t=>{
 const lib=await all(),p=await page(t);p.record();p.record('ml-2',2);const {document}=p,hosts=Object.fromEntries(['group','heading','list','notice'].map(key=>[key,document.createElement('div')]));
 const area=document.createElement('main');let view;view=lib.createResultWorkspaceView({document,root:area,navigator:document.createElement('aside'),removedHosts:hosts,reveal(){},changed(){},editProfile(){},renderProfile(){},getOwner:()=>null,api:{}});
 const {store}=lib.made.at(-1);view.show(true);view.visible(true);view.restore(p.view.capture({...lib.LAYOUT}));view.datasets({datasets:p.datasets});
 view.select('ml-1');const ids=()=>view.capture({...lib.LAYOUT}).documents.map(item=>item.id),press=(host,text)=>[...host.querySelectorAll('button')].find(node=>node.textContent===text).click(),held=JSON.stringify(store.documents[0]);
 press(area,'Remove saved result');assert.deepEqual(ids(),['ml-2']);assert.match(area.querySelector('h3').textContent,/Experiment 2/);
 press(hosts.notice,'Undo');assert.deepEqual(ids(),['ml-1','ml-2']);assert.equal(JSON.stringify(store.documents.find(item=>item.id==='ml-1')),held);assert.match(area.querySelector('h3').textContent,/Experiment 1/);
});
test('a stopped run shows no chosen model, and twenty combinations are one result',async t=>{
 const p=await page(t,{candidates:20});p.record('ml-1',1,{partial:true});await tick();assert.match(p.main.textContent,/Stopped early after 19 of 20 combinations\. No model was chosen/);assert.ok(!p.cards().includes('probe-fold-scores'));
 p.record('ml-2',2);await tick();assert.equal(p.store.documents.length,2);assert.match(p.main.textContent,/20 of 20/);assert.equal(p.view.capture({...p.LAYOUT}).documents.length,2);
});
test('warnings name a test that is not independent and a lost record',async t=>{
 const {evaluationOf,record,store}=await page(t);record();const [{experiment}]=store.documents,done=reuse=>({...experiment,result:{...experiment.result,state:'evaluated',finalTest:{reuse,scores:[{measure:'r2',score:{value:null,reason:'All values are equal'}}]}}});
 assert.deepEqual(evaluationOf(done('unused')).warnings,[]);assert.match(JSON.stringify(evaluationOf(done('unused')).scores),/Not available: All values are equal/);
 for(const reuse of ['same-rows','maybe-seen']){const {headline,warnings}=evaluationOf(done(reuse));assert.match(headline,/Not an independent test/);assert.match(warnings[0],/Do not report/);}
 assert.match(evaluationOf(experiment,{incomplete:true}).warnings[0],/record of final tests in this project is lost/);
});
test('signing out or opening another project leaves nothing of the first one behind',async t=>{
 const p=await page(t);p.record();await tick();assert.equal(p.store.documents.length,1);p.view.show(false);assert.deepEqual([p.store.documents.length,p.store.ledger.entries.length,p.drawn.size],[0,0,0]);assert.doesNotMatch(p.main.textContent,/Experiment 1/);
 p.view.show(true);p.view.datasets({datasets:p.datasets});p.record('ml-2',2);p.store.remove('ml-2');p.view.restore({...p.view.capture({...p.LAYOUT})});assert.throws(()=>p.store.putBack('ml-2'),/no longer be put back/);
});
test('without the added view PyPlot is unchanged, and nothing on the live page adds it',async()=>{
 const {readdir}=require('node:fs/promises'),files=(await readdir(join(root,'pyplot'),{recursive:true})).filter(name=>/\.(?:mjs|js|html)$/.test(name)),users=[];
 for(const name of files)if(/addResultView|add-result-view/.test(await text('pyplot/'+name)))users.push(name);
 assert.deepEqual(users.sort(),['core/ml/integration/add-result-view.mjs','core/ml/integration/result-view.mjs','core/result-workspace-view.mjs']);
 for(const name of ['charts','chart-picker','chart-look','chart-plot','result-view','features'])assert.doesNotMatch(await text(CORE+`ml/integration/${name}.mjs`),/innerHTML|insertAdjacentHTML|eval\(|new Function|Worker\(|postMessage|runML/);
});
// ML06-P3-02 and ML06-P3-03, from the audit of PR #646, at commit 7d0c5194.
const NO={evidence:null,reason:'Not measured here'},YES={evidence:'test only',reason:null},LOCAL_ONLY={browser:NO,script:YES,notebook:YES},NOWHERE={browser:NO,script:NO,notebook:NO};
/** The test feature with other proofs for some charts, and a note of every chart that was really made. */
const changedCharts=({createFeatures,PROBE},modes,charts={})=>{const manifest=structuredClone(PROBE.manifest),built=[];for(const item of manifest.charts)if(modes[item.entry.id])item.modes=modes[item.entry.id];
 return {built,features:createFeatures([{manifest,charts:Object.fromEntries(Object.entries({...PROBE.charts,...charts}).map(([id,make])=>[id,input=>{built.push(id);return make(input);}]))}])};};
test('ML06-P3-02: a chart without browser proof is not available, not drawn, and says why',async t=>{
 const p=await page(t);p.record();const [{experiment}]=p.store.documents,{config,result}=experiment,{built,features}=changedCharts(p,{'probe-residuals':LOCAL_ONLY,'probe-alpha':NOWHERE,'probe-learning':LOCAL_ONLY});
 const states=p.chartStates(features.charts,{config,result}),of=id=>states.find(item=>item.id===id);
 assert.deepEqual([of('probe-agreement').status,of('probe-residuals').status,of('probe-alpha').status,of('probe-learning').status],['available','local-only','unavailable','local-only']);
 // Drawing saved numbers and running a calculation are named apart.
 assert.match(of('probe-residuals').reason,/Drawing these saved numbers is not proved in the browser: Not measured here/);assert.match(of('probe-learning').reason,/Its own calculation is not proved in the browser/);assert.deepEqual([of('probe-residuals').uses,of('probe-learning').uses],['saved-numbers','calculation']);
 for(const id of ['probe-residuals','probe-alpha','probe-learning']){const {chart,reason}=p.drawChart(of(id),experiment);assert.equal(chart,null);assert.equal(reason,of(id).reason);}assert.deepEqual(built,[]);
 for(const choice of ['recommended','all'])assert.ok(p.chosenCharts(states,{choice,charts:[]}).shown.every(item=>item.status==='available'));
 const chosen=p.chosenCharts(states,{choice:'custom',charts:['probe-residuals','probe-agreement']});assert.deepEqual([chosen.shown.map(item=>item.id),chosen.missing.map(item=>item.id)],[['probe-agreement'],['probe-residuals']]);
});
test('ML06-P3-02: a chart cannot be made around the check',async t=>{
 const p=await page(t);p.record();const [{experiment}]=p.store.documents,{config,result}=experiment,{built,features}=changedCharts(p,{'probe-residuals':LOCAL_ONLY}),states=p.chartStates(features.charts,{config,result}),of=id=>states.find(item=>item.id===id);
 for(const item of [...features.charts,...states])assert.ok(!Object.values(item).some(value=>typeof value==='function'),'No way to the function that makes it');
 const local=of('probe-residuals');for(const forged of [{...local,status:'available'},{...of('probe-agreement')},{id:'x',status:'available',build(){built.push('forged');}},features.charts[0],null])assert.equal(p.drawChart(forged,experiment).chart,null);
 assert.throws(()=>p.chartStates([{entry:features.charts[0].entry,build(){}}],{config,result}),/feature list/);
 // A state from one result cannot be used for another: the final test chart is refused again for a result without one.
 const done={...experiment,result:{...result,state:'evaluated',finalTest:{scores:[],reuse:'unused'},predictions:[...result.predictions,{from:'final-test',total:1,rows:[1],actual:[1],predicted:[1]}]}},final=p.chartStates(features.charts,{config,result:done.result}).find(item=>item.id==='probe-final-agreement');
 assert.equal(final.status,'available');assert.match(p.drawChart(final,experiment).reason,/not shown before it/);assert.deepEqual(built,[]);assert.ok(p.drawChart(final,done).chart);assert.deepEqual(built,['probe-final-agreement']);
});
test('ML06-P3-02: a Local only chart stays in the plan and the saved choice, with the reason',async t=>{
 const p=await page(t),{addChartPicker}=await load(CORE+'ml/integration/chart-picker.mjs'),{features}=changedCharts(p,{'probe-residuals':LOCAL_ONLY,'probe-alpha':NOWHERE}),{config}=p.prepared,plan=p.chartStates(features.charts,{config}),of=id=>plan.find(item=>item.id===id);
 assert.deepEqual([of('probe-agreement').status,of('probe-residuals').status,of('probe-alpha').status],['planned','planned','unavailable']);assert.match(of('probe-residuals').reason,/Local only.*Not measured here/);assert.equal(of('probe-residuals').mode,'local-only');
 p.record();const [{experiment}]=p.store.documents;for(const states of [plan,p.chartStates(features.charts,{config,result:experiment.result})]){
  const host=p.document.body.appendChild(p.document.createElement('div')),given=[],picker=addChartPicker(p.document,host,states,choice=>given.push(choice));picker.show({choice:'recommended',charts:[]});const box=name=>[...host.querySelectorAll('label')].find(node=>node.textContent.trim()===name).querySelector('input');
  assert.equal(box('Residuals and predictions').disabled,false);assert.match(box('Residuals and predictions').closest('div').textContent,/not proved in the browser: Not measured here/);assert.equal(box('Penalty and score').disabled,true);assert.match(host.textContent,/Not measured here/);
  if(!box('Residuals and predictions').checked)box('Residuals and predictions').click();else{box('Actual and predicted (folds)').click();}assert.ok(given.at(-1).charts.includes('probe-residuals'));
 }
});
test('ML06-P3-03: a chart that changes what it gets cannot change another chart or the evaluation',async t=>{
 const p=await page(t),run=p.record();p.controls.connect({session:p.session,save:p.save});await p.controls.finalTest('ml-1',{context:run.context,confirmed:'unused',runId:'final-1',limits});await tick();const [{experiment}]=p.store.documents,before=JSON.stringify(experiment),{config,result}=experiment,tried=[];
 const attack=input=>{
  'use strict';
  for(const [name,change] of Object.entries({predicted:()=>{input.foldPredictions.predicted[0]=-999;},actual:()=>{input.foldPredictions.actual.length=0;},rows:()=>input.foldPredictions.rows.reverse(),trial:()=>{input.trials[0].folds[0].value=0;},setting:()=>{input.trials[0].settings.model.alpha=9;},measure:()=>{input.measure.better='higher';},features:()=>input.features.push('x'),score:()=>{input.finalTest.scores[0].score.value=0;},held:()=>{input.finalTest.predictions.predicted[0]=0;},whole:()=>{input.finalTest=null;}}))try{change();tried.push(name+' changed');}catch(error){tried.push(name+' '+error.name);}
  return p.PROBE.charts['probe-agreement'](input);};
 const draw=charts=>{const {features}=changedCharts(p,{},charts),states=p.chartStates(features.charts,{config,result});return Object.fromEntries(states.filter(item=>item.status==='available').map(item=>[item.id,p.drawChart(item,experiment)]));};
 const honest=draw({});assert.deepEqual(draw({'probe-agreement':attack}),honest);assert.equal(tried.length,10);assert.ok(tried.every(item=>item.endsWith('TypeError')),tried.join());assert.equal(JSON.stringify(experiment),before);
 assert.deepEqual(p.evaluationOf(experiment),p.evaluationOf(JSON.parse(before)));
 // What a chart keeps and changes later reaches nothing either.
 let kept;draw({'probe-agreement':input=>(kept=p.PROBE.charts['probe-agreement'](input))});kept.series[0].y=[];assert.deepEqual(draw({}),honest);
});
test('ML06-P3-03: the protected copy is made once for each result, however many charts there are',async t=>{
 const p=await page(t);p.record();const [{experiment}]=p.store.documents;assert.equal(p.chartInput(experiment),p.chartInput(experiment));assert.notEqual(p.chartInput(experiment),p.chartInput(structuredClone(experiment)));
 const walk=value=>value===null||typeof value!=='object'||Object.isFrozen(value)&&Object.values(value).every(walk);assert.ok(walk(p.chartInput(experiment)));assert.equal(Object.isFrozen(experiment.result.trials),false);
});
