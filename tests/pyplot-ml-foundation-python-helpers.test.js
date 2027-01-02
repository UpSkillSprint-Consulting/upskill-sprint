// The Python export takes short functions of a slice, and a target transform around the model. The real functions come with ML08 and are run there. Here
// the ML04 test model stands in: what is written, in which order, and what is refused.
const {test}=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),{readFile}=require('node:fs/promises'),{join}=require('node:path');
const root=join(__dirname,'..'),load=path=>import('../'+path),CORE='pyplot/core/',FOLDER='tests/fixtures/pyplot-reference/ml/foundation/',clone=value=>structuredClone(value);
let parts;
const all=()=>parts??=(async()=>{
 const lib=Object.assign({},...await Promise.all(['worker-service','ml/integration/data-service','ml/integration/features','ml/integration/python-export','ml/integration/python-code','ml/contracts/config','ml/runtime/asset-list'].map(name=>load(CORE+name+'.mjs'))),...await Promise.all(['worksheet','results','python-probe'].map(name=>load(FOLDER+name+'.mjs'))));
 const fixture=JSON.parse(await readFile(join(root,'tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json'),'utf8'));lib.addWorkerOperation('mlData',lib.createMLDataService);
 const dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args),sheet=await lib.enterWorksheet(ask,lib.buildWorksheet(fixture).input),{columns,validationPolicy}=await ask('metadata',sheet.source);
 lib.config=lib.configFor(fixture,sheet);lib.base={runtime:lib.RUNTIME,columns,validationPolicy,graph:lib.GRAPH,rules:lib.rulesFor(sheet.id)};return lib;
})();
const TARGET={id:'changed',version:1,lane:'target',tasks:['regression'],settings:{},blanks:'keeps',encodes:false,sparse:{accepts:false,gives:'same',denseSetting:null},weights:false,probabilities:false,internalSplit:'none',explain:'none',limits:{rows:10000,encodedCells:840000}};
/** The test model with a target transform, a checked model and its own score. `change` may edit {manifest, charts, python}. */
function feature({PROBE_LOCAL,PYTHON,LOCAL_MODES,call,use},change=()=>{}){
 const helpers={
  refuse_high:{needs:[],code:'def refuse_high(values):\n    """Stops with a plain message."""\n    if max(values) > 5:\n        raise DataProblem("Too high")\n'},
  there:{needs:[use('helper','refuse_high')],code:'def there(target):\n    refuse_high(target)\n    return np.log(target)\n'},
  back:{needs:[],code:'def back(learned):\n    return np.exp(learned)\n'},
  OwnRidge:{needs:[use('sklearn.linear_model','Ridge'),use('helper','refuse_high')],code:'class OwnRidge(Ridge):\n    def fit(self, X, y):\n        refuse_high(y)\n        return super().fit(X, y)\n'},
  own_score:{needs:[],code:'def own_score(actual, predicted):\n    return abs(actual - predicted).mean()\n'},
  never_used:{needs:[],code:'def never_used(values):\n    return values\n'}};
 const made={...PROBE_LOCAL,manifest:clone(PROBE_LOCAL.manifest),python:{...PYTHON,helpers,steps:{...PYTHON.steps,ridge:({setting})=>call('helper','OwnRidge',{alpha:setting('alpha')}),changed:({model})=>call('sklearn.compose','TransformedTargetRegressor',{regressor:model,func:use('helper','there'),inverse_func:use('helper','back'),check_inverse:false})},measures:{...PYTHON.measures,mae:use('helper','own_score')}}};
 made.manifest.methods.push({method:clone(TARGET),local:null,modes:clone(LOCAL_MODES)});change(made);return made;
}
const step={id:'changed',method:'changed',methodVersion:1,settings:{},tune:{}};
async function write(change,target=step){
 const lib=await all(),config=clone(lib.config);config.pipeline.targetTransform=target;
 const made=lib.exportPython({...lib.base,features:lib.createFeatures([feature(lib,change)]),config:lib.readMLConfig(config)}),text=name=>made.files.find(file=>file.name===name).text;
 return {script:text('analysis.py'),book:JSON.parse(text('analysis.ipynb')),guide:text('README.md')};
}
const count=(text,part)=>text.split(part).length-1;

test('a target transform goes around the model, and only the functions that are used are written, each once and in order',async()=>{
 const {script,book,guide}=await write();
 assert.match(script,/\("model", TransformedTargetRegressor\(regressor=OwnRidge\(alpha=settings\["model"\]\["alpha"\]\), func=there, inverse_func=back, check_inverse=False\)\)\]\)/);
 for(const name of ['def refuse_high(','def there(','def back(','class OwnRidge(','def own_score('])assert.equal(count(script,'\n'+name),1,name);assert.ok(!script.includes('never_used'));
 const at=part=>{const place=script.indexOf(part);assert.ok(place>0,part);return place;};
 assert.ok(at('from sklearn.linear_model import Ridge')<at('def refuse_high(')&&at('def refuse_high(')<at('def there(')&&at('def refuse_high(')<at('class OwnRidge(')&&at('class OwnRidge(')<at('def build_model('));
 assert.ok(!/import .*(?:OwnRidge|there|back|own_score)|from helper/.test(script));assert.match(script,/"mae": own_score,/);assert.match(guide,/learns a changed target.*unit of the worksheet/);
 const code=book.cells.filter(cell=>cell.cell_type==='code').map(cell=>cell.source.join('').trimEnd());assert.equal(code.length,10);for(const cell of code)assert.ok(script.includes(cell));
 // Python can read every part. Running it needs the packages: scripts/pyplot-ml-foundation-python.mjs does that for the shared code, and ML08 for its own.
 const read=spawnSync('python3',['-c','import ast,sys\nfor part in sys.stdin.read().split("\\x00"): ast.parse(part)'],{input:[script,...code].join('\0'),encoding:'utf8'});if(!read.error)assert.equal(read.status,0,read.stderr);
});
test('without a target transform or functions of a slice, the files are what they were before',async()=>{
 const lib=await all(),plain=lib.exportPython({...lib.base,features:lib.createFeatures([lib.PROBE_LOCAL]),config:lib.config}),script=plain.files[0].text,model=script.slice(script.indexOf('# %% The model'),script.indexOf('# %% Compare'));
 assert.match(model,/from sklearn\.preprocessing import OneHotEncoder, StandardScaler\n\n\ndef build_model\(settings\):/);assert.match(model,/\("model", Ridge\(alpha=settings\["model"\]\["alpha"\], tol=1e-12\)\)\]\)/);assert.doesNotMatch(model,/class |TransformedTarget/);assert.doesNotMatch(plain.files.at(-1).text,/changed target/);
});
test('a target transform without proof or without Python still stops the whole export, by name',async()=>{
 await assert.rejects(write(made=>{delete made.python.steps.changed;}),/A changed target cannot be written as Python yet: changed/);
 await assert.rejects(write(made=>{made.manifest.methods.at(-1).modes.notebook={evidence:null,reason:'Never run as a notebook'};}),/changed\. Never run as a notebook/);
});
test('a function of a slice is one plain definition that stays inside what it is given',async()=>{
 const use=(await all()).use,bad=(name,change,message)=>assert.rejects(write(made=>{made.python.helpers[name]={...made.python.helpers[name],...change};}),message,JSON.stringify(change)),body=line=>({code:`def back(learned):\n    ${line}\n`});
 for(const line of ['import os','return open("x")','return eval("1")','return learned.__class__','TARGET[0] = 1','return TABLE','RUN_SETTINGS = 1','global x','print(SPLIT)','return "\u00b2"','sys.exit()'])await bad('back',body(line),/may only work with what it is given/);
 for(const code of ['back = 5\n','def other(x):\n    return x\n','def back(x):\n    return x\nprint(1)\n','def back(x):\n    return x\ndef more(x):\n    return x\n','def back(x): return x\n','x = 1\ndef back(x):\n    return x\n','def back(x):\n    return 1\n'+'    # long\n'.repeat(500),5])await bad('back',{code},/must be one definition/);
 await bad('back',{needs:[use('helper','missing')]},/no slice brings: missing/);await bad('back',{needs:[use('helper','back')]},/needs itself/);await bad('refuse_high',{needs:[use('helper','there')]},/needs itself/);await bad('back',{needs:[use('os','system')]},/not allowed in a Python file/);await bad('back',{needs:['np']},/can only name what it uses/);
});
test('a function cannot take the name of shared code, of a library part that is used, or of another slice',async()=>{
 const lib=await all(),named=name=>made=>{made.python.helpers[name]={needs:[],code:`def ${name}(learned):\n    return learned\n`};const {changed}=made.python.steps;made.python.steps.changed=tools=>{const tree=changed(tools);return {...tree,args:{...tree.args,inverse_func:lib.use('helper',name)}};};};
 for(const name of ['score','compare','choose_rows','build_model','feature_names','random_numbers','DataProblem','np','pd','begin_step','axis','chart','limits'])await assert.rejects(write(named(name)),/already has a "|not allowed/,name);
 await assert.rejects(write(named('Pipeline')),/Two steps need a different "Pipeline"/);await assert.rejects(write(named('class')),/not allowed in a Python file/);await write(named('something_else'));
 const one=feature(lib),two={manifest:{...clone(lib.PROBE_LOCAL.manifest),id:'other',methods:[],measures:[],splits:[],searches:[],charts:[],presets:[]},charts:{},python:{helpers:{back:one.python.helpers.back}}};assert.throws(()=>lib.createFeatures([one,two]),/Two features bring a Python function called "back"/);
});
