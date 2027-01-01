const {test}=require('node:test'),assert=require('node:assert/strict'),{readFile}=require('node:fs/promises'),{join}=require('node:path');
const root=join(__dirname,'..'),load=path=>import('../'+path),CORE='pyplot/core/',FOLDER='tests/fixtures/pyplot-reference/ml/foundation/',json=async path=>JSON.parse(await readFile(join(root,path),'utf8'));
let parts;
const all=()=>parts??=(async()=>{
 const names=['worker-service','zip-container','page-colors','theme-catalog','ml/integration/data-service','ml/integration/features','ml/integration/feature-list','ml/integration/charts','ml/integration/python-export','ml/integration/python-code','ml/integration/zip-files','ml/contracts/config','ml/runtime/asset-list','ml/persistence/saved-experiment'];
 const lib=Object.assign({},...await Promise.all(names.map(name=>load(CORE+name+'.mjs'))),{PYTHON_SOURCE:await load(CORE+'ml/integration/python-source.mjs')},await load(FOLDER+'worksheet.mjs'),await load(FOLDER+'results.mjs'),await load(FOLDER+'probe-feature.mjs'),await load(FOLDER+'python-probe.mjs'));
 const fixture=lib.fixture=await json('tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json');lib.planned=await json(FOLDER+'planned-split.json');lib.addWorkerOperation('mlData',lib.createMLDataService);
 const dispatch=lib.createWorkerService(),ask=lib.ask=async(...args)=>dispatch(...args),sheet=lib.sheet=await lib.enterWorksheet(ask,lib.buildWorksheet(fixture).input),config=lib.configFor(fixture,sheet),rules=lib.rules=lib.rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules});
 lib.prepared={config,...await ask('mlData',{action:'prepare',config,rules,confirm})};const {columns,validationPolicy}=await ask('metadata',sheet.source);
 lib.base={features:lib.createFeatures([lib.PROBE_LOCAL]),runtime:lib.RUNTIME,columns,validationPolicy,graph:lib.GRAPH};lib.evaluated=await lib.referenceRun(lib.prepared,lib.planned);
 lib.draft={...lib.base,config,rules,filtered:true};lib.replay={...lib.base,mode:'replay',experiment:lib.evaluated,identity:lib.identity=await ask('mlData',{action:'identify',config,rules}),shareRows:true};
 lib.fileOf=(made,name)=>made.files.find(file=>file.name===name).text;return lib;
})();
const clone=value=>structuredClone(value);

test('ML06-P3-04: a chart state of one model or task cannot draw a result of another',async()=>{
 const {createFeatures,PROBE,chartStates,drawChart,evaluated}=await all(),built=[],manifest=clone(PROBE.manifest),names=['probe-alpha','probe-classes'];
 manifest.charts=manifest.charts.filter(item=>names.includes(item.entry.id));const make=id=>()=>{built.push(id);return {kind:'ml-chart',schemaVersion:1,x:{title:'x',type:'number'},y:{title:'y',type:'number'},series:[{name:'s',type:'points',role:'data',x:[1],y:[1]}],notes:[]};};
 const features=createFeatures([{manifest,charts:Object.fromEntries(names.map(id=>[id,make(id)]))}]),{config,result}=evaluated,model=method=>({...config,pipeline:{...config.pipeline,model:{...config.pipeline.model,method}}}),classes={...config,task:'classification'};
 const [ridge]=chartStates(features.charts,{config,result}),[,wrong]=[0,chartStates(features.charts,{config:classes,result}).find(item=>item.id==='probe-classes')];assert.deepEqual([ridge.id,ridge.status,wrong.status],['probe-alpha','available','available']);
 // Made for a ridge model, used for a forest. Made for classes, used for an amount, and the other way round.
 assert.deepEqual(drawChart(ridge,{config:model('forest'),result}),{chart:null,reason:'This chart is not for this kind of model'});
 assert.deepEqual(drawChart(wrong,{config,result}),{chart:null,reason:'This chart is not for this kind of target'});assert.deepEqual(drawChart(ridge,{config:classes,result}),{chart:null,reason:'This chart is not for this kind of target'});
 assert.deepEqual(built,[]);assert.ok(drawChart(ridge,{config,result}).chart);assert.ok(drawChart(wrong,{config:classes,result}).chart);assert.deepEqual(built,names);
});
test('a draft without any run, model or worker gives both files, made from the same sections',async()=>{
 const {exportPython,draft,fileOf,ENVIRONMENT}=await all(),made=exportPython(draft);
 assert.deepEqual([made.mode,made.label,made.files.map(file=>file.name)],['template','Planned Analysis (untrained template)',['analysis.py','analysis.ipynb','requirements.txt','requirements-notebook.txt','README.md']]);
 const script=fileOf(made,'analysis.py'),book=JSON.parse(fileOf(made,'analysis.ipynb')),code=book.cells.filter(cell=>cell.cell_type==='code');
 assert.deepEqual([book.nbformat,book.nbformat_minor,new Set(book.cells.map(cell=>cell.id)).size],[4,5,book.cells.length]);for(const cell of code){assert.deepEqual([cell.outputs,cell.execution_count],[[],null]);assert.ok(script.includes(cell.source.join('').trimEnd()),'The notebook has the code of the script');}
 assert.equal(code.length,10);assert.match(script,/^RUN_FINAL_TEST = False$/m);assert.match(script,/"rows": None/);assert.match(script,/"recorded": None/);assert.doesNotMatch(script,/TODO|import pyplot|upskillsprint|https?:/i);
 assert.deepEqual(exportPython(draft).files,made.files);assert.equal(fileOf(made,'requirements.txt'),Object.entries(ENVIRONMENT.packages).map(item=>item.join('==')+'\n').join(''));
});
test('the files use the package versions of the browser',async()=>{const {ENVIRONMENT,RUNTIME}=await all();for(const name of ['numpy','scipy','scikit-learn','joblib','threadpoolctl'])assert.equal(ENVIRONMENT.packages[name],RUNTIME.packages[name],name);assert.ok(RUNTIME.packages.python.startsWith(ENVIRONMENT.python+'.'));});
test('no file holds a value, a label or a prediction, and only an agreed replay says which rows were held back',async()=>{
 const {exportPython,draft,replay,base,evaluated,prepared,fixture,planned,PROBE_LOCAL}=await all(),secrets=[...fixture.columns.strength.filter(Boolean).filter(value=>!Number.isInteger(value)).slice(0,60).map(String),...fixture.columns.heat.slice(0,40),...planned.foldPredictions.slice(0,40).map(value=>String(value).slice(0,9)),...planned.finalTest.predicted.slice(0,40).map(value=>String(value).slice(0,9)),...prepared.projection.rowIds.slice(0,40),'Line 1','Line 4','S17'];
 const template=exportPython({...base,experiment:evaluated}),again=exportPython(replay);assert.ok(PROBE_LOCAL&&secrets.length>200);
 for(const made of [exportPython(draft),template,again])for(const {name,text} of made.files)for(const secret of secrets)assert.ok(!new RegExp(`(?<![\\w.])${secret.replace(/[.\-]/g,'\\$&')}(?![\\w])`).test(text),`${name}: ${secret}`);
 const {holdout}=prepared.split;for(const {text} of template.files){assert.ok(!text.includes(evaluated.split.test));assert.ok(!text.includes(evaluated.data.used));}assert.ok(again.files[0].text.includes(evaluated.split.test)&&holdout.test.length);
 // A template carries no score of the old run, and says what it is.
 assert.equal(template.label,'Reusable Analysis Template');assert.ok(!template.files[0].text.includes(String(planned.finalTest.rmse)));
 for(const shareRows of [false,undefined,'yes'])assert.throws(()=>exportPython({...replay,shareRows}),/Agree to that first/);
});
test('an exact replay is refused when the run, the data or the versions are not those of the original',async()=>{
 const {exportPython,replay,prepared,ask,evaluated,base}=await all();
 assert.throws(()=>exportPython({...replay,experiment:undefined,config:prepared.config}),/Only a finished or stopped run/);assert.throws(()=>exportPython({...replay,identity:null}),/needs the worksheet of the original analysis/);
 const other=await ask('mlData',{action:'identify',config:prepared.config});assert.throws(()=>exportPython({...replay,identity:other}),/not the data of the original analysis/);
 const swapped=clone(evaluated);swapped.data.repeats.sets++;assert.throws(()=>exportPython({...base,mode:'template',experiment:swapped}));
 const config=clone(prepared.config);config.split.seed++;assert.throws(()=>exportPython({...replay,config}),/another configuration/);
});
test('a part without proof or without Python stops the whole export, by name, and nothing is left out',async()=>{
 const {exportPython,draft,createFeatures,PROBE,PROBE_LOCAL,PYTHON,withModes,LOCAL_MODES,pythonProblems,FEATURES,readMLConfig}=await all(),use=part=>({...draft,features:createFeatures([part])});
 assert.throws(()=>exportPython(use(PROBE)),/ridge\. ML06 Part 4 makes and proves the Python files/);assert.throws(()=>exportPython({...draft,features:FEATURES}),/cannot be written as Python/);
 const less={...PYTHON,steps:{...PYTHON.steps}};delete less.steps.standardize;assert.throws(()=>exportPython(use({...PROBE_LOCAL,python:less})),/This step has no Python version: standardize/);
 assert.throws(()=>exportPython(use(withModes(LOCAL_MODES,copy=>{copy.methods[1].modes.notebook={evidence:null,reason:'Not run as a notebook'};}))),/standardize\. Not run as a notebook/);
 const change=edit=>{const config=clone(draft.config);edit(config);return pythonProblems({...draft,rows:500,config}).map(item=>item.message).join();},time=draft.columns.find(column=>column.name==='carbon').id;
 assert.match(change(config=>{config.roles.weight=time;}),/Row weights/);assert.match(change(config=>{config.pipeline.targetTransform={id:'t',method:'log',methodVersion:1,settings:{},tune:{}};}),/changed target/);assert.match(change(config=>{config.task='classification';}),/classes are not ready/);
 const columns=draft.columns.map(column=>column.name==='heat'?{...column,type:'duration'}:column);assert.throws(()=>exportPython({...draft,columns}),/type "duration" cannot be read/);assert.throws(()=>exportPython({...draft,columns:columns.slice(1)}),/no longer in the worksheet/);
 const tuned=clone(draft.config);tuned.pipeline.category[1].tune={minRows:[1,5]};assert.throws(()=>exportPython({...draft,config:readMLConfig(tuned)}));
});
test('chosen charts go in with their order and look, and the others are named with a reason',async()=>{
 const {describePython,draft,exportPython,fileOf,createFeatures,PROBE_LOCAL,MODES,listThemes}=await all(),view={kind:'ml-chart-view',schemaVersion:1,choice:'custom',charts:['probe-residuals','probe-learning','probe-gone','probe-alpha','probe-agreement'],appearance:{presetId:'projector-dark'},panels:{'probe-alpha':{title:'Mine',xScale:'log'}}};
 const manifest=clone(PROBE_LOCAL.manifest);manifest.charts.find(item=>item.entry.id==='probe-agreement').modes=clone(MODES);const features=createFeatures([{...PROBE_LOCAL,manifest}]),{description,left}=describePython({...draft,features,view});
 assert.deepEqual(description.charts.map(item=>item.id),['probe-residuals','probe-alpha']);assert.deepEqual(left.map(item=>item.id),['probe-learning','probe-gone','probe-agreement']);assert.match(left[2].reason,/Not proved as a Python file: ML06 Part 4/);
 const dark=listThemes().find(theme=>theme.id==='projector-dark');assert.equal(description.charts[0].look.layout.paper_bgcolor,dark.colors.paper);assert.deepEqual(description.charts[1].look.panel,{title:'Mine',xScale:'log'});
 const made=exportPython({...draft,features,view});assert.match(fileOf(made,'README.md'),/probe-learning: It has no Python version yet/);assert.ok(fileOf(made,'analysis.py').indexOf('def chart_probe_residuals')<fileOf(made,'analysis.py').indexOf('def chart_probe_alpha'));
 // A chart that is only proved as Python belongs in the file too.
 const local=clone(PROBE_LOCAL.manifest);local.charts.find(item=>item.entry.id==='probe-alpha').modes.browser={evidence:null,reason:'x'};assert.ok(describePython({...draft,view,features:createFeatures([{...PROBE_LOCAL,manifest:local}])}).description.charts.some(item=>item.id==='probe-alpha'));
});
test('a dark page does not change the files',async()=>{
 const {exportPython,draft,GRAPH,watchPageColors,DEFAULT_THEME_ID}=await all(),{JSDOM}=require('jsdom'),graph={...GRAPH,presetId:DEFAULT_THEME_ID,overrides:{}},light=exportPython({...draft,graph}).files[0].text,{window}=new JSDOM('<html data-theme="dark"></html>'),stop=watchPageColors(window.document,()=>{});
 assert.equal(exportPython({...draft,graph}).files[0].text,light);stop();window.document.documentElement.dataset.theme='light';watchPageColors(window.document,()=>{})();window.close();
});
test('names from a worksheet stay names: in one Python string, and never in a comment, a guide or a file name',async()=>{
 const {exportPython,draft,literal,fileOf}=await all(),evil='"""\n\\"); import os  # \u2028{x}\u0085\u0000\'é😀',columns=draft.columns.map(column=>column.name==='carbon'?{...column,name:evil}:column),made=exportPython({...draft,columns}),script=fileOf(made,'analysis.py');
 assert.equal(script.split(literal(evil)).length,2);assert.ok(!script.includes('\nimport os')&&!script.includes('\n\\");')&&!script.includes('\u2028')&&!script.includes('\u0085'));assert.ok(!fileOf(made,'README.md').includes('import os'));assert.equal(script.split('\n').length,exportPython(draft).files[0].text.split('\n').length);
 // The header text is what Python will compare with, character by character.
 assert.equal(JSON.parse(literal(evil)),evil);const twice=draft.columns.map(column=>['carbon','finish'].includes(column.name)?{...column,name:'same'}:column);assert.match(fileOf(exportPython({...draft,columns:twice}),'analysis.py'),/"same_header": 2,\s+"occurrence": 1/);
});
test('steps may use only approved libraries, and a chart only its own numbers',async()=>{
 const {call,use,setting,expression,chartBody,literal,createFeatures,PROBE_LOCAL,PYTHON}=await all(),imports=new Map();
 assert.equal(expression(call('sklearn.linear_model','Ridge',{alpha:setting('model','alpha'),parts:[1,null,true,'a"b']}),imports),'Ridge(alpha=settings["model"]["alpha"], parts=[1, None, True, "a\\"b"])');assert.deepEqual([...imports],[['Ridge','sklearn.linear_model']]);
 for(const bad of [call('os','system'),call('sklearn.x;import os','A'),call('builtins','eval'),call('sklearn','A(1)'),call('sklearn','lambda'),call('sklearn','A',{'x=1,y':2}),use('subprocess','run'),call('sklearn.__init__','A')])assert.throws(()=>expression(bad,new Map()),/not allowed/);assert.throws(()=>expression(call('scipy','Ridge'),imports),/different "Ridge"/);
 assert.match(chartBody('x = 1\nreturn chart(x)'),/^ {4}x = 1\n {4}return chart\(x\)$/);for(const bad of ['import os\nreturn chart()','return 1','return chart(open("x"))','return chart(TARGET)','return chart(().__class__)',' return chart()','return chart("é")',7])assert.throws(()=>chartBody(bad));
 for(const bad of [NaN,Infinity,undefined,()=>1,new Map()])assert.throws(()=>literal(bad));assert.equal(literal(-0),'-0.0');assert.equal(literal({a:[1,{b:null}]}),'{"a": [1, {"b": None}]}');
 assert.throws(()=>createFeatures([{...PROBE_LOCAL,python:{...PYTHON,steps:{forest:()=>{}}}}]),/does not list: forest/);assert.throws(()=>createFeatures([{...PROBE_LOCAL,python:{other:{x:1}}}]),/does not list/);
});
test('the ZIP holds the same files, in one folder, with names that are safe to unpack',async()=>{
 const {exportPython,draft,zipFiles,inspectZip,readZipEntry}=await all(),made=exportPython(draft),archive=await inspectZip(new Blob([made.zip]),{maxSourceBytes:5e6,maxExpandedBytes:5e6,maxEntries:20,maxEntryRatio:100}),entries=[...(archive.entries.values?.()??archive.entries)];
 assert.deepEqual(entries.map(entry=>entry.name),made.files.map(file=>'pyplot-ml-analysis/'+file.name));assert.ok(readZipEntry);assert.deepEqual(exportPython(draft).zip,made.zip);
 const {writeFile,mkdtemp,rm}=require('node:fs/promises'),folder=await mkdtemp(join(require('node:os').tmpdir(),'zip-')),path=join(folder,'a.zip');await writeFile(path,made.zip);
 const listed=require('node:child_process').spawnSync('python3',['-c','import sys,zipfile,json\nz=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps({n:z.read(n).decode() for n in z.namelist()}))',path],{encoding:'utf8',maxBuffer:1e7});await rm(folder,{recursive:true});
 if(!listed.error)assert.deepEqual(Object.values(JSON.parse(listed.stdout)),made.files.map(file=>file.text));
 for(const name of ['../x','a/b','/x','..','.x','x\\y','','a..b'])assert.throws(()=>zipFiles([{name,text:''}],'folder'),/not allowed/);assert.throws(()=>zipFiles([{name:'a',text:''},{name:'a',text:''}],'f'),/share a name/);
});
test('a download checks access before and after, and for the same account',async()=>{
 const {createPythonDownload,draft,features:_,base,RUNTIME}=await all();let owner='a',permitted=true,asked=0;const make=authorize=>createPythonDownload({features:base.features,runtime:RUNTIME,getOwner:()=>owner,authorize}),ok=make(async()=>{asked++;return ()=>permitted;});
 assert.equal((await ok(draft)).mode,'template');assert.equal(asked,1);permitted=false;await assert.rejects(ok(draft),/no longer have access/);permitted=true;
 await assert.rejects(make(async()=>{owner='b';return ()=>true;})(draft),/no longer have access/);owner=null;await assert.rejects(ok(draft),/no longer have access/);assert.equal(asked,2);owner='a';let calls=0;await assert.rejects(make(async()=>()=>++calls<2)(draft),/no longer have access/);
});
test('an export leaves the saved run as it was and asks nothing of a model or a worker',async()=>{
 const {exportPython,replay,evaluated,base}=await all(),before=JSON.stringify(evaluated);exportPython(replay);exportPython({...base,experiment:evaluated});assert.equal(JSON.stringify(evaluated),before);
 for(const name of ['python-export','python-code','python-source','zip-files']){const text=await readFile(join(root,CORE,'ml/integration',name+'.mjs'),'utf8');assert.doesNotMatch(text,/runML|finalTestML|new Worker|postMessage|fetch\(|XMLHttpRequest|createObjectURL/,name);}
});
test('the shared Python is fixed text that neither reaches the network nor runs other programs',async()=>{
 const {PYTHON_SOURCE}=await all();for(const [name,text] of Object.entries(PYTHON_SOURCE)){assert.doesNotMatch(text,/\b(?:eval|exec|__import__|subprocess|socket|urllib|requests|pickle|joblib|os\.)\b|\$\{|[^\n\x20-\x7e]/,name);}
 assert.ok(Object.values(PYTHON_SOURCE).join('').includes('if not RUN_FINAL_TEST:'));
});
// Regression tests for the independent audit of cf6f4955. scripts/pyplot-ml-foundation-python.mjs runs the same findings in a real Python.
test('ML06-P4-01: an exact replay needs the identity of the whole worksheet, and that identity holds no value',async()=>{
 const {exportPython,replay,ask,prepared,rules,identity,sheet,buildWorksheet,fixture,enterWorksheet,configFor,rulesFor,evaluated,fileOf}=await all();
 const reasons=Object.fromEntries(identity.excluded.map(item=>[item.reason,item.count]));assert.ok(reasons.filtered>0);assert.equal(identity.rowCount,500);
 // Target, four roles, repeat keys and the filter column: every one of them is in the hash, each once.
 const ids=new Set([prepared.config.roles.target,...prepared.config.roles.predictors.map(item=>item.columnId),...rules.duplicates.keys]);for(const id of ids)assert.ok(identity.columns.includes(id));assert.ok(identity.columns.length>ids.size);assert.equal(new Set(identity.columns).size,identity.columns.length);
 const text=JSON.stringify(identity);for(const secret of [...fixture.columns.heat.slice(0,40),...prepared.projection.rowIds.slice(0,40),'Line 1'])assert.ok(!text.includes(`"${secret}"`),secret);
 // Any cell of any of those columns changes the hash, also in a row that the filter hides or that has no target.
 const {input}=buildWorksheet(fixture),names=input.columns.map(column=>column.name),hidden=input.rows.findIndex(row=>row.at(-1)!=='yes');assert.ok(hidden>=0);
 const digest=async edit=>{const other=buildWorksheet(fixture).input;edit(other.rows);const own=await enterWorksheet(ask,other),config=configFor(fixture,own);return (await ask('mlData',{action:'identify',config,rules:rulesFor(own.id)})).digest;};
 assert.equal(await digest(()=>{}),identity.digest);const place=id=>names.indexOf(replay.columns.find(column=>column.id===id).name),seen=new Set([identity.digest]);
 for(const id of identity.columns){const at=place(id),value=await digest(rows=>{const was=rows[hidden][at];rows[hidden][at]=typeof was==='number'?was+1:was===null?(at===place(prepared.config.roles.target)?1:'z'):at===names.length-1?'not':was+'z';});assert.ok(!seen.has(value),names[at]);seen.add(value);}
 assert.ok(!seen.has(await digest(rows=>{rows.push(rows.splice(hidden,1)[0]);})),'The order of the rows counts');
 // Without the identity, or with one of another worksheet, settings or rules, there is no exact replay but there is still a template.
 for(const edit of [item=>{item.source.version++;},item=>{item.config='0'.repeat(64);},item=>{item.rules='0'.repeat(64);},item=>{item.projection='0'.repeat(64);},item=>{item.rowIds='0'.repeat(64);},item=>{item.filter=null;},item=>{item.excluded[0].count++;},item=>{item.repeats.sets++;},item=>{item.rowCount++;},item=>{item.used=item.hidden;}]){const other=clone(identity);edit(other);assert.throws(()=>exportPython({...replay,identity:other}),/not the data of the original analysis\. Export a template/,String(edit));}
 for(const identity of [undefined,null])assert.throws(()=>exportPython({...replay,identity}),/export a template/);assert.throws(()=>exportPython({...replay,identity:{...identity,extra:1}}));assert.equal(exportPython({...replay,mode:'template',identity:null}).mode,'template');
 const filter=identity.columns.at(-1),columns=replay.columns.map(column=>column.id===filter?{...column,type:'duration'}:column);assert.throws(()=>exportPython({...replay,columns}),/filter of the worksheet uses a column that the Python file cannot read/);
 assert.ok(fileOf(exportPython(replay),'analysis.py').includes(identity.digest)&&sheet.id&&evaluated);
});
test('ML06-P4-02: the recorded scores are compared before the final test, and nothing is saved before that',async()=>{
 const {exportPython,replay,draft,fileOf}=await all(),script=fileOf(exportPython(replay),'analysis.py'),at=text=>{const place=script.indexOf(text);assert.ok(place>0,text);return place;};
 const order=[at('.unlink(missing_ok=True)'),at('TRIALS.append({'),at('stop_if_different("The fold scores")'),at('FINAL_MODEL.predict('),at('stop_if_different("The final test scores")'),at('SNAPSHOT = json.dumps('),at('.write_text(')];assert.deepEqual(order,[...order].sort((a,b)=>a-b));
 assert.doesNotMatch(script,/Every recorded score was repeated/);assert.match(script,/The recorded final test was NOT run here, so its scores were not compared/);assert.ok(script.indexOf('stop_if_different("The fold scores")')<script.indexOf('end_step("Compare the combinations")'));assert.ok(script.indexOf('stop_if_different("The final test scores")')<script.indexOf('end_step("Final test")'));
 const book=JSON.parse(fileOf(exportPython(replay),'analysis.ipynb')).cells.filter(cell=>cell.cell_type==='code');assert.equal(book.length,10);assert.ok(!fileOf(exportPython(draft),'analysis.py').includes('stop_if_different("The fold scores")'));
});
test('ML06-P4-03: a chart gets a copy of its own and cannot name the results',async()=>{
 const {exportPython,replay,chartBody,fileOf}=await all(),script=fileOf(exportPython(replay),'analysis.py');
 assert.match(script,/CHARTS\[entry\["id"\]\]\(json\.loads\(SNAPSHOT\)\)/);assert.doesNotMatch(script,/CHARTS\[[^\n]*\(RESULT\)/);assert.match(script,/"result": json\.loads\(SNAPSHOT\)/);
 for(const name of ['RESULT','TRIALS','GUESSES','ANALYSIS','CHARTS','NEEDS','RECORDED','FIGURES','TABLE','USED','MEASURES','SNAPSHOT'])assert.throws(()=>chartBody(`${name}.clear()\nreturn chart()`),/may only work out numbers/,name);assert.throws(()=>chartBody('global x\nreturn chart()'));
});
test('ML06-P4-04: two chart IDs never share a Python function or a file',async()=>{
 const {exportPython,draft,createFeatures,PROBE_LOCAL,PYTHON,fileOf}=await all(),manifest=clone(PROBE_LOCAL.manifest),first=manifest.charts.find(item=>item.entry.id==='probe-alpha'),ids=['test-a-b','test-a_b','test-a-b-2','results'];
 const body=id=>`return chart(axis("${id}"), axis("y"), [series("s", "points", "data", [1], [1])])`;manifest.charts=ids.map(id=>({...clone(first),entry:{...clone(first.entry),id}}));
 const charts=Object.fromEntries(ids.map(id=>[id,PROBE_LOCAL.charts['probe-alpha']])),features=createFeatures([{...PROBE_LOCAL,manifest,charts,python:{...PYTHON,charts:Object.fromEntries(ids.map(id=>[id,body(id)]))}}]),view={kind:'ml-chart-view',schemaVersion:1,choice:'custom',charts:ids,appearance:null,panels:{}};
 const script=fileOf(exportPython({...draft,features,view}),'analysis.py'),functions=[...script.matchAll(/^def (chart_\w+)\(run\):\n {4}return chart\(axis\("([^"]+)"\)/gm)].map(item=>[item[2],item[1]]);
 assert.deepEqual(functions.map(item=>item[0]),ids);assert.equal(new Set(functions.map(item=>item[1])).size,ids.length);for(const [id,name] of functions)assert.ok(script.includes(`    "${id}": ${name},`),id);assert.ok(script.includes('chart-{entry'));
});
test('ML06-P4-05: a date-time column carries its time zone into the file',async()=>{
 const {describePython,draft}=await all(),id=draft.config.roles.predictors[0].columnId,columns=temporal=>draft.columns.map(column=>column.id===id?{...column,type:'datetime',...temporal}:column),zone=temporal=>Object.values(describePython({...draft,rules:null,columns:columns(temporal),config:{...clone(draft.config),roles:{...clone(draft.config.roles),predictors:draft.config.roles.predictors.slice(1),time:id,group:null},split:{...draft.config.split,method:'ordered'}}}).description.columns).find(column=>column.type==='datetime').timezone;
 assert.equal(zone({}),'UTC');assert.equal(zone({temporal:{timezone:'America/Toronto'}}),'America/Toronto');
});
test('ML06-P4-06: a random search is not offered as Python, because nothing proves one',async()=>{
 const {exportPython,draft,PROBE,PROBE_LOCAL,PYTHON,createFeatures}=await all(),random=clone(draft.config);random.search.mode='random';
 for(const {manifest} of [PROBE,PROBE_LOCAL]){const {modes}=manifest.searches.find(item=>item.search==='random');for(const mode of ['browser','script','notebook']){assert.equal(modes[mode].evidence,null);assert.match(modes[mode].reason,/ML15/);}}
 assert.throws(()=>exportPython({...draft,config:random}),/random[^]*ML15/);assert.deepEqual(Object.keys(PYTHON.candidates.ridge),['grid']);
 // Even a slice that claims the proof cannot export a search that it has no Python for.
 const manifest=clone(PROBE_LOCAL.manifest);manifest.searches.find(item=>item.search==='random').modes=clone(manifest.searches.find(item=>item.search==='grid').modes);assert.throws(()=>exportPython({...draft,config:random,features:createFeatures([{...PROBE_LOCAL,manifest}])}),/A random search of this model cannot be written as Python/);
});
test('ML06-P4-07: a filter compares what is stored, so the identity does too',async()=>{
 const {createWorkerService,exportPython,replay,identity,fixture,buildWorksheet,enterWorksheet,configFor,rulesFor,fileOf}=await all();
 const look=async(type,cells,filter,policy)=>{const work=createWorkerService(),ask=async(...args)=>work(...args),{input}=buildWorksheet(fixture);input.columns[7].type=type;if(policy)input.validationPolicy=policy;input.rows.forEach((row,index)=>{row[7]=cells(row[7]==='yes',index);});const own=await enterWorksheet(ask,input,filter),made=await ask('mlData',{action:'identify',config:configFor(fixture,own),rules:rulesFor(own.id)});return {...made,stored:made.filterColumns.map(item=>item.stored).join()};};
 const keep=(...items)=>({values:{mode:'keep',items}}),tokens={missingTokens:['NA','N/A','-999'],whitespaceIsMissing:true,booleanWords:true};
 // Each pair means the same to every analysis, but not to the filter.
 for(const [type,one,other,rest,filter] of [['text','NA','N/A','no',keep('NA')],['text','NA',null,'no',keep('NA')],['text',' ','  ','no',keep(' ')],['datetime','2026-01-01T00:00:00Z','2026-01-01T00:00:00+00:00','2026-02-02T00:00:00Z',keep('2026-01-01T00:00:00Z')],['boolean','yes','true','no',keep('yes')],['boolean',true,'yes',false,keep(true)],['number',-999,null,1,keep(-999)],['text','NA','N/A','no',{condition:{operator:'equals',value:'NA'}}]]){
  const label=JSON.stringify([type,one,other]),first=await look(type,shown=>shown?one:rest,filter,tokens),again=await look(type,shown=>shown?one:rest,filter,tokens);assert.equal(first.digest,again.digest,label);
  for(const at of [0,20]){const changed=await look(type,(shown,index)=>index===at?(shown?other:one):shown?one:rest,filter,tokens);assert.notEqual(changed.digest,first.digest,label+at);assert.notEqual(changed.hidden,first.hidden,label+at);}
  const hidden=await look(type,(shown,index)=>shown?one:index===20?other:rest,filter,tokens);assert.notEqual(hidden.digest,first.digest,label+' hidden');
 }
 // An empty cell and empty text are one choice in the filter, "(Blanks)", and no file can tell them apart.
 const blank=await look('text',shown=>shown?null:'no',keep(null)),empty=await look('text',shown=>shown?'':'no',keep(null));assert.deepEqual([blank.digest,blank.hidden],[empty.digest,empty.hidden]);
 // What a file cannot show is never called the same.
 const states=await Promise.all([['number',(shown,index)=>shown?index%2?5:'5':1,keep(5,'5')],['boolean',(shown,index)=>shown?index%2?true:'true':false,keep(true,'true')],['number',(shown,index)=>shown?index%2?5:'many':1,keep(5,'many')],['number',shown=>shown?5:1,keep(5)],['text',shown=>shown?'5':'1',keep('5')]].map(item=>look(...item)));
 assert.deepEqual(states.map(item=>item.stored),['unclear','unclear','values','values','text']);
 const unclear=clone(identity);unclear.filterColumns[0].stored='unclear';assert.throws(()=>exportPython({...replay,identity:unclear}),/look the same in a file but are not the same for the filter[^]*Export a template/);
 // The file says which column has a filter, and not what the filter looks for.
 const script=fileOf(exportPython(replay),'analysis.py');assert.match(script,/"filter_order": \[\s*\{\s*"key": "c\d+",\s*"stored": "text"/);assert.doesNotMatch(script.slice(0,script.indexOf('# %% Packages')),/\byes\b/);
});
test('ML06-P4-08: every step asks for the ones before it, and forgets what it made in another run',async()=>{
 const {exportPython,replay,draft,fileOf,chartBody}=await all();
 for(const made of [exportPython(replay),exportPython(draft)]){
  const cells=JSON.parse(fileOf(made,'analysis.ipynb')).cells.filter(cell=>cell.cell_type==='code').map(cell=>cell.source.join('')),steps=[...JSON.parse(cells[1].match(/^STEPS = (\[[^\]]*\])/m)[1].replace(/,\s*\]/,']'))];
  assert.equal(steps.length,cells.length);assert.match(cells[0],/^COMPLETED = \[\]/);assert.match(cells[0],/\nCOMPLETED = \["Settings"\]$/);
  for(const [index,cell] of cells.entries())if(index){const begin=`begin_step("${steps[index]}")`;if(index>1)assert.ok(cell.startsWith(begin+'\n'),begin);else assert.ok(cell.includes('\n'+begin+'\n'));assert.ok(cell.endsWith(`\nend_step("${steps[index]}")`));}
  // Whatever a cell makes from the data is in the list of what is forgotten.
  const kept=new Set(['DAY','SAFE','DECIMAL','RULES','GROUPS','TOLERANCE','NEEDS','MEASURES','REPLAY','DATES_FROM_1904','FROM_CSV','FOLDER','RUN_SETTINGS','MADE','VALUE','MISSING','INVALID','BELOW','ABOVE']),listed=cells[1].slice(cells[1].indexOf('MADE = {'),cells[1].indexOf('def settings_now'));
  for(const cell of cells.slice(2))for(const [,names] of cell.matchAll(/^ {0,4}([A-Z][A-Z_0-9]*(?:, [A-Z][A-Z_0-9]*)*) = /gm))for(const name of names.split(', '))assert.ok(kept.has(name)||listed.includes(`"${name}"`),name);
 }
 for(const name of ['begin_step("Charts")','end_step("Charts")','end_run(run)','forget_from(0)','remove_saved()','COMPLETED.append("x")','STEPS.clear()'])assert.throws(()=>chartBody(name+'\nreturn chart()'),/may only work out numbers/);
});
test('ML06-P4-09: the first cell asks Jupyter to end the run when a cell cannot be read',async()=>{
 const {exportPython,replay,draft,fileOf}=await all();
 for(const made of [exportPython(replay),exportPython(draft)]){
  const script=fileOf(made,'analysis.py'),[first,...others]=JSON.parse(fileOf(made,'analysis.ipynb')).cells.filter(cell=>cell.cell_type==='code').map(cell=>cell.source.join(''));
  assert.match(first,/events\.register\("post_run_cell", end_run\)\n+COMPLETED = \["Settings"\]$/);assert.match(first,/if "get_ipython" in globals\(\) and "end_run" not in globals\(\):/);assert.ok(script.includes(first));assert.ok(others.every(cell=>!cell.includes('events.register')));
 }
});
