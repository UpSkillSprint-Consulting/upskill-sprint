// The Python export takes short functions of a slice, and a target transform around the model. The real functions come with ML08 and are run there. Here
// the ML04 test model stands in: what is written, in which order, and what is refused.
const {test}=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),{readFile}=require('node:fs/promises'),{join}=require('node:path');
const root=join(__dirname,'..'),load=path=>import('../'+path),CORE='pyplot/core/',FOLDER='tests/fixtures/pyplot-reference/ml/foundation/',clone=value=>structuredClone(value);
let parts;
const all=()=>parts??=(async()=>{
 const lib=Object.assign({},...await Promise.all(['worker-service','ml/integration/data-service','ml/integration/features','ml/integration/python-export','ml/integration/python-code','ml/contracts/config','ml/runtime/asset-list'].map(name=>load(CORE+name+'.mjs'))),...await Promise.all(['worksheet','results','python-probe'].map(name=>load(FOLDER+name+'.mjs'))));
 const fixture=JSON.parse(await readFile(join(root,'tests/fixtures/pyplot-reference/ml/runtime/ridge-probe.json'),'utf8'));lib.addWorkerOperation('mlData',lib.createMLDataService);
 const dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args),input=lib.input=lib.buildWorksheet(fixture).input,sheet=await lib.enterWorksheet(ask,input),{columns,validationPolicy}=await ask('metadata',sheet.source);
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
 assert.match(script,/\("model", TransformedTargetRegressor\(regressor=helper_OwnRidge\(alpha=settings\["model"\]\["alpha"\]\), func=helper_there, inverse_func=helper_back, check_inverse=False\)\)\]\)/);
 for(const name of ['def helper_refuse_high(','def helper_there(','def helper_back(','class helper_OwnRidge(','def helper_own_score('])assert.equal(count(script,'\n'+name),1,name);assert.ok(!script.includes('never_used'));
 const at=part=>{const place=script.indexOf(part);assert.ok(place>0,part);return place;};
 assert.ok(at('from sklearn.linear_model import Ridge')<at('def helper_refuse_high(')&&at('def helper_refuse_high(')<at('def helper_there(')&&at('def helper_refuse_high(')<at('class helper_OwnRidge(')&&at('class helper_OwnRidge(')<at('def build_model('));
 assert.ok(!/import .*(?:OwnRidge|there|back|own_score)|from helper/.test(script));assert.match(script,/"mae": scored_on_copies\(helper_own_score\),/);assert.match(guide,/learns a changed target.*unit of the worksheet/);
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
 for(const line of ['import os','return open("x")','return eval("1")','return learned.__class__','global x','return "\u00b2"','return (i for i in learned).gi_frame','learned.tofile("x")'])await bad('back',body(line),/may only work with what it is given/);
 for(const line of ['TARGET[0] = 1','return TABLE','RUN_SETTINGS = RUN_SETTINGS2','print(SPLIT)','sys.exit()','return json.loads("1")'])await bad('back',body(line),/which it was not given/);
 for(const code of ['back = 5\n','def other(x):\n    return x\n','def back(x):\n    return x\nprint(1)\n','def back(x):\n    return x\ndef more(x):\n    return x\n','def back(x): return x\n','x = 1\ndef back(x):\n    return x\n','def back(x):\n    return 1\n'+'    # long\n'.repeat(500),5])await bad('back',{code},/must be one definition/);
 await bad('back',{needs:[use('helper','missing')]},/no slice brings: missing/);await bad('back',{needs:[use('helper','back')]},/needs itself/);await bad('refuse_high',{needs:[use('helper','there')]},/needs itself/);await bad('back',{needs:[use('os','system')]},/not allowed in a Python file/);await bad('back',{needs:['np']},/can only name what it uses/);
});
/** Exports the test model with one function of a slice as its score. */
const scored=(code,needs=[],name='own')=>write(made=>{made.python.helpers={...made.python.helpers,[name]:{needs,code}};made.python.measures.mae={use:'helper',name};});
const body=(...lines)=>`def own(actual, predicted):\n${lines.map(line=>'    '+line).join('\n')}\n`;
test('656-01: no name of a function or of what it uses can replace another name, or be replaced',async()=>{
 const {use,PYTHON}=await all(),names=['math','len','sum','settings','columns','model','mean','guesses','score','np','pd','Pipeline','build_model','feature_names','scored_on_copies','DataProblem','MEASURES','print','Ridge'];
 for(const name of names){
  const {script}=await scored(`def ${name}(actual, predicted):\n    return float(np.abs(actual - predicted).mean())\n`,[],name);assert.equal(count(script,`\ndef helper_${name}(actual`),1,name);assert.ok(script.includes(`"mae": scored_on_copies(helper_${name}),`));assert.equal(count(script,`\ndef ${name}(actual, predicted)`),0,name);
 }
 // The shared code has a `mean` of its own and uses `sum`. A part of a library with such a name comes in under another one, and the function says so too.
 const {script}=await scored(body('mean_of = mean','return float(mean(abs(actual - predicted)) + sum([0]) * mean_of([0]) + np.mean([0]))'),[use('numpy','mean'),use('numpy','sum')]);
 assert.match(script,/^from numpy import mean as library_mean, sum as library_sum$/m);assert.match(script,/mean_of = library_mean\n    return float\(library_mean\(abs\(actual - predicted\)\) \+ library_sum\(\[0\]\) \* mean_of\(\[0\]\) \+ np\.mean\(\[0\]\)\)/);assert.doesNotMatch(script,/^from numpy import .*\bmean(?:,|$)/m);
 const direct=await write(made=>{made.python.measures.mae=use('numpy','max');});assert.match(direct.script,/import max as library_max$/m);assert.match(direct.script,/"mae": library_max,/);
 // Nothing that already exists starts like these names.
 const shared=await readFile(join(root,CORE,'ml/integration/python-source.mjs'),'utf8');assert.doesNotMatch(shared,/\b(?:helper_|library_)\w|scored_on_copies|score_copies/);assert.ok(PYTHON);
});
test('656-02: a function cannot read or change anything of the run, however it is written',async()=>{
 const lines=['guesses[:] = 0','guesses *= 0\n    guesses[:] = 0\n    x = guesses2','x = HEADER','x = f"{HEADER}"','x = f"{HEADER=}"','x = f"{actual[0]:.2f} {len(HEADER)!r}"','x = [guesses for guesses in actual]; guesses[:] = 0','x = [guesses for guesses in actual]\n    guesses[:] = 0','x = [item for item in guesses]','x = [guesses for guesses in guesses]','x = [a for b in actual for a in HEADER]','x = (lambda guesses: 0)(1)\n    guesses[:] = 0','x = lambda: guesses','x = [1 for a in guesses for guesses in actual]','x = [1 for a in [guesses] if a for guesses in actual]','x = lambda a=guesses: a','x = dict(a=guesses)','x = {"a": guesses}','x = {guesses: 1}','x = actual[HEADER]','def inner(x=guesses):\n        return x','def inner():\n        return guesses','def inner():\n        guesses = 1\n        return guesses\n    guesses[:] = 0','del guesses[0]','for guesses[0] in actual:\n        pass','with guesses as x:\n        pass','(x, guesses[0]) = 1, 2','x = (guesses.fill(0), 1)','if guesses is None:\n        pass','x = not guesses','x = score','x = choose_rows(1)','x = TRIALS','x = trial','x = settings','x = model','x = math.pi','x = pd','x = own.cache'];
 for(const line of lines.filter(line=>line!=='x = own.cache'))await assert.rejects(scored(body(line,'return 1.0')),/was not given|line of its own|sign that is not allowed|not its own/,line);
 for(const line of ['np.mean = max','np.abs.x = 1','Ridge.fit = None','actual.flags = 1'])await assert.rejects(scored(body(line,'return 1.0'),[(await all()).use('sklearn.linear_model','Ridge')]),/not its own/,line);
 for(const line of ['x = lambda: (guesses := 1)\n    guesses[:] = 0','x = lambda a=1: max(a)((guesses := 1))\n    guesses[:] = 0'])await assert.rejects(scored(body(line,'return 1.0')),/lambda that is not plain/,line);
 for(const line of ['x = np','x = np.load("a")','np.random.seed(1)','np.seterr(all="ignore")','np.save("a", actual)','x = [np]'])await assert.rejects(scored(body(line,'return 1.0')),/uses numpy for something else than numbers/,line);
 for(const line of ['x: int = 5','if actual is None: x = 1','x = 1; y = 2','match actual:\n        case guesses:\n            pass','class Inner:\n        pass','x = f"{f\'{guesses}\'}"','x = f"{1:{guesses}}"','x = \'a','x = (1','x = $'])await assert.rejects(scored(body(line,'return 1.0')),/The Python function "own"/,line);
 // The same in a class: a method does not see names of its class, so those are not allowed at all.
 for(const inside of ['    guesses = 1\n','    def fit(self, X, y):\n        guesses[:] = 0\n        return self\n','    @property\n    def a(self):\n        return 1\n'])await assert.rejects(write(made=>{made.python.helpers.OwnRidge.code='class OwnRidge(Ridge):\n'+inside;}),/The Python function "OwnRidge"/,inside);
 await assert.rejects(write(made=>{made.python.helpers.OwnRidge.code='class OwnRidge(HEADER):\n    pass\n';}),/uses "HEADER"/);
});
const PLAIN=`def own(actual, predicted, guesses=1, *rest, scale: float = 1.0, **more):
    """It may speak of "guesses", HEADER and mean in its description."""
    # guesses and HEADER in a remark are words too
    settings, (columns, *model) = 1, [2, 3, 4]
    mean = sum(value * 1.0 for value in np.abs(actual - predicted)) / len(actual)
    table = {"HEADER": mean, "other": [row for row in range(3) if row]}
    table["HEADER"] += 0
    def inner(HEADER, *, guesses=2):
        return HEADER + guesses - guesses
    order = sorted(table["other"], key=lambda trial, scores=1: -trial * scores)
    for place, trial in enumerate(order):
        mean += 0 * (place + trial)
    try:
        number = float(dict(guesses=mean)["guesses"])
    except (ValueError, TypeError) as error:
        raise DataProblem(f"It was {error!r} for {len(actual)} rows, not {{guesses}}")
    while (left := len(order)) and order.pop():
        pass
    if not np.isfinite(number) or settings == columns == model:
        raise DataProblem("No number")
    elif guesses is None:
        return 0.0
    with np.errstate(all="ignore"):
        number = inner(number) * scale
    predicted[:] = 0
    actual *= 0
    return number if left == 0 or True else [0][-1]
`;
test('656-02: ordinary code keeps working: arguments, own variables, inner functions, comprehensions, and words in texts and remarks',async()=>{
 const {script}=await scored(PLAIN);assert.ok(script.includes(PLAIN.trimEnd().replace('def own(','def helper_own(')),'Only its own name is written in another way');
 const recursive=await scored('def own(actual, predicted, depth=0):\n    own_error = abs(actual - predicted).mean()\n    return own_error if depth else own(actual, predicted, depth=1)\n');assert.match(recursive.script,/own_error if depth else helper_own\(actual, predicted, depth=1\)/);
});
test('656-02: what the exporter accepts reaches nothing outside, also by the symbol table of Python itself, for thousands of made-up functions',async t=>{
 const {helperCode,use,takenNames}=await all();let seed=6562;
 const random=()=>{seed=(seed+0x6d2b79f5)>>>0;let bits=Math.imul(seed^(seed>>>15),seed|1);bits^=bits+Math.imul(bits^(bits>>>7),bits|61);return ((bits^(bits>>>14))>>>0)/2**32;},pick=list=>list[Math.floor(random()*list.length)],any=()=>pick(['a','b','c','guesses','HEADER','mean','len','own']),name=()=>pick(['a','b','c','guesses','HEADER','mean']);
 /** An expression with names of every kind: own ones, allowed ones, and shared ones that only sometimes are own ones here. */
 const value=depth=>{const x=()=>value(depth-1);return depth<=0?pick([any,any,()=>'1',()=>'"HEADER"',()=>'np.abs'])():pick([()=>`(${x()} + ${x()})`,()=>`max(${x()}, ${name()}=${x()})`,()=>`[${x()} for ${name()} in ${x()} if ${x()}]`,()=>`{${x()}: ${x()} for ${name()}, ${name()} in ${x()} for ${name()} in ${x()} if ${x()}}`,()=>`sum(${x()} for ${name()} in ${x()} for ${name()} in ${x()})`,
  ()=>`(lambda ${name()}=${x()}, *args: ${x()})(${x()})`,()=>`(lambda: ${x()})`,()=>`${name()}[${x()}:${x()}]`,()=>`(${x()} if ${x()} else ${x()})`,()=>`(${pick(['a','b','w'])} := ${x()})`,()=>`f"{${name()}}{${name()}[0]!r:>3}"`,()=>`sorted(${x()}, key=lambda ${name()}: ${x()})`])();};
 const part=(indent,depth)=>{const pad=' '.repeat(indent),x=()=>value(1+Math.floor(random()*2)),inner=()=>part(indent+4,depth-1);return pick([()=>`${pad}${name()}, (${name()}, *${name()}) = ${x()}\n`,()=>`${pad}${name()} += ${x()}\n`,()=>`${pad}${name()}[${x()}] = ${x()}\n`,()=>`${pad}return ${x()}\n`,()=>`${pad}${name()} = lambda ${name()}=1: ${x()}\n`,
  ...(depth>0?[()=>`${pad}for ${name()} in ${x()}:\n${inner()}`,()=>`${pad}if ${x()}:\n${inner()}${pad}else:\n${inner()}`,()=>`${pad}with ${x()} as ${name()}:\n${inner()}`,()=>`${pad}try:\n${inner()}${pad}except ValueError as ${name()}:\n${inner()}`,()=>`${pad}def ${pick(['inner','guesses','a'])}(${name()}, x=${x()}):\n${inner()}${inner()}`]:[])])();};
 const taken=takenNames(['mean guesses HEADER']),accepted=[];
 for(let round=0;round<20000;round++){const code=`def own(${pick(['a','a, b','a, guesses','a, b=mean','a, *b, HEADER=1'])}):\n${part(4,2)}${part(4,2)}`;try{accepted.push(helperCode(new Map([['own',{needs:[use('numpy','mean')],code}]]),['own'],new Map(),taken)[0]);}catch(error){assert.match(error.message,/The Python function "own"/);}}
 assert.ok(accepted.length>4000,String(accepted.length));
 const done=spawnSync('python3',['-c',`import builtins, json, sys, symtable
def outside(table):
    found = {item.get_name() for item in table.get_symbols() if table.get_type() != "module" and item.is_global()}
    return found.union(*(outside(one) for one in table.get_children()))
read, wrong = 0, []
for code in json.load(sys.stdin):
    try: table = symtable.symtable(code, "own", "exec")
    except SyntaxError: continue
    read += 1
    if outside(table) - {"library_mean", "helper_own", "np", "DataProblem"} - set(dir(builtins)): wrong.append(code)
print(json.dumps([read, wrong[:3]]))`],{input:JSON.stringify(accepted),encoding:'utf8',maxBuffer:1e8});
 if(done.error)return t.diagnostic('There is no python3 here, so nothing was compared');assert.equal(done.status,0,done.stderr);const [readable,wrong]=JSON.parse(done.stdout);assert.deepEqual(wrong,[]);assert.ok(readable>3000,String(readable));
});
/** Runs Python text in the standard library alone, with a small stand-in for an array. Every computer with Python can do this. */
function run(text){const done=spawnSync('python3',['-c',text],{encoding:'utf8'});return done.error?null:{code:done.status,out:done.stdout.trim(),problem:done.stderr};}
test('656-01 and 02: the functions really run, shared names stay what they are, and a function that changes its arguments changes only copies',async t=>{
 const STAND_IN='import math\nfrom copy import copy\nclass DataProblem(SystemExit):\n    pass\nclass row(list):\n    def copy(self):\n        return row(self)\nmean = {"kept": 1}\nsettings = columns = model = guesses = "kept"\n',cut=(script,name)=>{const from=script.indexOf('\ndef '+name+'(');return script.slice(from,script.indexOf('\n\n\n',from));};let ran=0;
 for(const name of ['math','len','sum','settings','columns','model','guesses','mean']){
  // For `len` and `sum` the function would call itself, so it counts by hand.
  const {script}=await scored(`def ${name}(actual, predicted):\n    found, rows = 0, 0\n    for one, two in zip(actual, predicted):\n        found += abs(one - two)\n        rows += 1\n    predicted[:] = [0, 0]\n    actual[:] = []\n    return found / rows\n`,[],name);
  const own=run(STAND_IN+cut(script,'helper_'+name)+'\n'+cut(script,'scored_on_copies')+`\nactual, predicted = row([1, 2]), row([2, 4])\nprint(scored_on_copies(helper_${name})(actual, predicted), actual, predicted, mean, settings, columns, model, guesses, math.floor(1.5), len([1]), sum([1, 2]))\n`);
  if(own){assert.equal(own.code,0,own.problem);assert.equal(own.out,"1.5 [1, 2] [2, 4] {'kept': 1} kept kept kept kept 1 1 3");ran++;}
 }
 if(!ran)t.diagnostic('There is no python3 here, so nothing was run');
});
/** The four cases of 656-01A, each {own, needs, more}: the function of the score, what it lists, and the other functions. */
const CASES=use=>({
 'a variable called like a library part':{own:body('library_mean = mean(np.abs(actual - predicted))','return library_mean'),needs:[use('numpy','mean')],other:text=>text.replaceAll('library_mean','found')},
 'a variable called like a function':{own:body('helper_abs_diff = abs_diff(actual, predicted)','return helper_abs_diff.mean()'),needs:[use('helper','abs_diff')],more:{abs_diff:{needs:[],code:'def abs_diff(one, two):\n    return np.abs(one - two)\n'}},other:text=>text.replaceAll('helper_abs_diff','found')},
 'an argument called like a library part':{own:'def own(actual, predicted, library_mean=max):\n    return mean(np.abs(actual - predicted))\n',needs:[use('numpy','mean')],other:text=>text.replaceAll('library_mean','unused')}
});
const MADE=/uses the name "(?:library_|helper_)\w+"\. Names that start with "helper_" or "library_" belong to the exporter/;
const scoredWith=({own,needs,more={}},name='own')=>write(made=>{made.python.helpers={...made.python.helpers,...more,[name]:{needs,code:own}};made.python.measures.mae={use:'helper',name};});
test('656-01A: a name that the exporter makes cannot be hidden by an argument or a variable, wherever it is bound',async()=>{
 const {use,call,expression}=await all();
 for(const [name,item] of Object.entries(CASES(use))){await assert.rejects(scoredWith(item),MADE,name);await scoredWith({...item,own:item.other(item.own)});}
 const needs=[use('numpy','mean')];
 for(const line of ['library_mean: int = 1','library_mean += 1','for library_mean in actual:\n        pass','with actual as library_mean:\n        pass','x = [library_mean for library_mean in actual]','x = lambda library_mean: 1','x = lambda a, *library_mean: 1','x = (library_mean := 1)','def library_mean():\n        return 1','def inner(library_mean):\n        return mean(actual)','try:\n        pass\n    except ValueError as library_mean:\n        pass','a, (b, *helper_own) = 1, (2, 3)','x = f"{library_mean}"','helper_anything = 1','del library_mean'])await assert.rejects(scoredWith({own:body(line,'return mean(actual)'),needs}),MADE,line);
 await assert.rejects(scoredWith({own:'def helper_own(actual, predicted):\n    return 1.0\n',needs:[]},'helper_own'),MADE);assert.throws(()=>expression(call('numpy','library_mean'),new Map()),/not allowed in a Python file/);
 // Words in texts, in remarks and after a dot are not names of their own.
 await scoredWith({own:body('"""About library_mean."""','x = actual.library_mean  # helper_own','return mean(actual)'),needs});
});
test('656-01A: a name with two meanings is refused, and `np` is always numpy',async()=>{
 const {use}=await all(),twice=/could be itself or a part of Python/;
 for(const name of ['len','max','sum','abs','float','print','DataProblem'])await assert.rejects(scoredWith({own:`def ${name}(actual, predicted):\n    return ${name}(actual)\n`,needs:[]},name),twice,name);
 await assert.rejects(scoredWith({own:'def mean(actual, predicted):\n    return mean(actual - predicted)\n',needs:[use('numpy','mean')]},'mean'),/needs a part of a library that has its own name/);
 for(const item of [use('numpy','np'),use('scipy','DataProblem')])await assert.rejects(scoredWith({own:body('return 1.0'),needs:[item]}),/which every function has already/);
 await assert.rejects(scoredWith({own:body('return np(actual)'),needs:[use('helper','np')],more:{np:{needs:[],code:'def np(a):\n    return a\n'}}}),/which every function has already/);
 await assert.rejects(scoredWith({own:'def np(actual, predicted):\n    return np(actual, predicted)\n',needs:[]},'np'),/uses numpy for something else than numbers/);
 // A name of Python as an argument or a variable has one meaning only, and so has one that is listed.
 await scoredWith({own:'def len(actual, predicted):\n    len = 2\n    return len\n',needs:[]},'len');await scoredWith({own:body('return sum(actual)'),needs:[use('numpy','sum')]});
});
test('656-01A: the written functions give the right number when Python runs them',async t=>{
 const {use}=await all(),cases=CASES(use),NUMPY=`class DataProblem(SystemExit):
    pass
class row(list):
    def __sub__(self, other):
        return row(a - b for a, b in zip(self, other))
    def mean(self):
        return sum(self) / len(self)
    def copy(self):
        return row(self)
class np:
    abs = staticmethod(lambda values: row(abs(value) for value in values))
library_mean = lambda values: sum(values) / len(values)
`;
 const list=[...Object.values(cases).map(item=>['own',{...item,own:item.other(item.own)}]),['np',{own:'def np(actual, predicted):\n    return np.abs(actual - predicted).mean()\n',needs:[]}]];
 for(const [name,item] of list){
  const {script,book}=await scoredWith(item,name),cell=book.cells.find(one=>one.cell_type==='code'&&one.source.join('').includes('def build_model(')).source.join('');
  for(const text of [script,cell]){
   const cut=one=>{const from=text.indexOf('\ndef '+one+'(');return from<0?'':text.slice(from,text.indexOf('\n\n\n',from));},done=run(NUMPY+cut('helper_abs_diff')+'\n'+cut('helper_'+name)+'\n'+cut('scored_on_copies')+`\nprint(scored_on_copies(helper_${name})(row([1, 2, 3]), row([2, 4, 9])))\n`);
   if(!done)return t.diagnostic('There is no python3 here, so nothing was run');assert.equal(done.code,0,done.problem);assert.equal(done.out,'3.0',item.own);
  }
 }
});
/**
 * Whole files, in a Python that has the packages of requirements.txt. Name it in PYPLOT_ML_PYTHON. Without that this test does not exist: this project
 * counts a skipped test as a failure, and GitHub runs these tests without the packages.
 */
if(process.env.PYPLOT_ML_PYTHON)test('656-01 and 02: whole files with such functions give the predictions and scores of the plain ones',async()=>{
 const lib=await all(),{mkdtemp,writeFile,rm}=require('node:fs/promises'),{tmpdir}=require('node:os');
 async function result(change,book=false){
  const folder=await mkdtemp(join(tmpdir(),'pyplot-helpers-')),part={...lib.PROBE_LOCAL,python:{...lib.PYTHON,helpers:{},steps:{...lib.PYTHON.steps},measures:{...lib.PYTHON.measures}}};change(part.python);
  try{
   const {files}=lib.exportPython({...lib.base,features:lib.createFeatures([part]),config:lib.config}),text=(book?JSON.parse(files.find(file=>file.name==='analysis.ipynb').text).cells.filter(cell=>cell.cell_type==='code').map(cell=>cell.source.join('')).join('\n\n'):files[0].text).replace('DATA_PATH = "worksheet.csv"','DATA_PATH = "data.csv"').replace('RUN_FINAL_TEST = False','RUN_FINAL_TEST = True');
   await writeFile(join(folder,'data.csv'),lib.csvOf([lib.input.columns.map(column=>column.name),...lib.input.rows]));await writeFile(join(folder,'analysis.py'),text);
   const done=spawnSync(process.env.PYPLOT_ML_PYTHON,['analysis.py'],{cwd:folder,encoding:'utf8',env:{PATH:process.env.PATH,HOME:folder,PYTHONDONTWRITEBYTECODE:'1'}});assert.equal(done.status,0,done.stderr);return JSON.parse(await readFile(join(folder,'ml-output','results.json'),'utf8')).result;
  }finally{await rm(folder,{recursive:true,force:true});}
 }
 const plain=await result(()=>{}),check=(own,name)=>{
  // The saved predictions are the plain ones, and the saved scores follow from them.
  for(const key of ['trials','selected','fold_predictions','features'])assert.deepEqual(own[key],plain[key],name+key);assert.deepEqual(own.final_test.predictions,plain.final_test.predictions,name);
  const {actual,predicted}=own.final_test.predictions,mae=actual.reduce((sum,value,index)=>sum+Math.abs(value-predicted[index]),0)/actual.length;
  for(const {measure,score} of own.final_test.scores){assert.equal(score.reason,null,`${name} ${measure}`);const known=plain.final_test.scores.find(item=>item.measure===measure).score.value;assert.ok(Math.abs(score.value-known)<=1e-9*Math.abs(known),`${name} ${measure} ${score.value} ${known}`);if(measure==='mae')assert.ok(Math.abs(score.value-mae)<1e-9*mae);}
 };
 for(const name of ['math','len','sum','settings','columns','model'])check(await result(python=>{python.helpers[name]={needs:[],code:`def ${name}(actual, predicted):\n    return float(np.abs(actual - predicted).mean())\n`};python.measures.mae=lib.use('helper',name);}),name);
 check(await result(python=>{python.helpers.own={needs:[lib.use('numpy','mean')],code:body('return float(mean(abs(actual - predicted)))')};python.measures.mae=lib.use('helper','own');}),'mean of numpy');
 check(await result(python=>{python.helpers.own={needs:[],code:PLAIN};python.measures.mae=lib.use('helper','own');}),'a function that overwrites its arguments');
 // The cases of 656-01A, as a script and as the code of the notebook.
 for(const [name,item] of [...Object.entries(CASES(lib.use)).map(([name,item])=>[name,{...item,own:item.other(item.own)}]),['np',{own:'def np(actual, predicted):\n    return np.abs(actual - predicted).mean()\n',needs:[]}]])for(const book of [false,true])check(await result(python=>{const own=name==='np'?'np':'own';Object.assign(python.helpers,item.more,{[own]:{needs:item.needs,code:item.own}});python.measures.mae=lib.use('helper',own);},book),name);
 // 657-01: a model that reads no predictor. Its predictions are those of the same model with the columns prepared for it, and it has no feature.
 const idle=rest=>python=>{python.steps.ridge=()=>({...lib.call('sklearn.dummy','DummyRegressor',{strategy:'mean'}),...rest});},prepared=await result(idle({}));assert.ok(prepared.features.length>0);
 for(const book of [false,true]){const own=await result(idle({readsPredictors:false}),book);assert.deepEqual(own.features,[]);for(const key of ['trials','selected','fold_predictions','final_test'])assert.deepEqual(own[key],prepared[key],key);}
 // Inside the model too: a class and a function with names of the code around them.
 check(await result(python=>{python.helpers.columns={needs:[lib.use('sklearn.linear_model','Ridge'),lib.use('helper','settings')],code:'class columns(Ridge):\n    def fit(self, X, y):\n        return super().fit(X, settings(y))\n'};python.helpers.settings={needs:[],code:'def settings(target):\n    return target.copy()\n'};python.steps.ridge=({setting})=>lib.call('helper','columns',{alpha:setting('alpha'),tol:1e-12});}),'a model');
});
test('two slices cannot bring a function with the same name, and a wrong name is refused',async()=>{
 const lib=await all(),one=feature(lib),two={manifest:{...clone(lib.PROBE_LOCAL.manifest),id:'other',methods:[],measures:[],splits:[],searches:[],charts:[],presets:[]},charts:{},python:{helpers:{back:one.python.helpers.back}}};assert.throws(()=>lib.createFeatures([one,two]),/Two features bring a Python function called "back"/);
 for(const name of ['a-b','1a','','a b'])await assert.rejects(write(made=>{made.python.measures.mae=lib.use('helper',name);}),/not allowed in a Python file/,name);
});
/** The test model, in place of its Ridge a model that looks at no predictor. */
const unread=(made,{call},rest={readsPredictors:false})=>{made.python.steps.ridge=()=>({...call('sklearn.dummy','DummyRegressor',{strategy:'mean'}),...rest});};
test('657-01: a model that reads no predictor gets none, and every other model gets its columns as before',async()=>{
 const lib=await all(),modelOf=script=>script.slice(script.indexOf('# %% The model'),script.indexOf('# %% Compare')),steps=/Pipeline\(\[\("step_1"/;
 for(const target of [null,step]){
  const {script,book}=await write(made=>unread(made,lib),target),model=modelOf(script),before=modelOf((await write(made=>unread(made,lib,{}),target)).script);
  assert.match(model,/^    columns = ColumnTransformer\(\[\("numeric", "drop", NUMERIC\), \("category", "drop", CATEGORY\)\], sparse_threshold=1\.0\)$/m);assert.doesNotMatch(model,steps);assert.doesNotMatch(model,/^    (?:numeric|category) = /m);assert.doesNotMatch(model,/SimpleImputer|StandardScaler|OneHotEncoder/);
  assert.ok(book.cells.some(cell=>cell.source.join('').includes('("numeric", "drop", NUMERIC)')));
  // Only a clear "no" counts. Without it nothing is left out.
  assert.match(before,steps);assert.match(before,/\("numeric", numeric, NUMERIC\), \("category", category, CATEGORY\)/);assert.doesNotMatch(before,/"drop"/);
  const last=text=>text.slice(text.indexOf('    return Pipeline('));assert.equal(last(model),last(before));
  for(const value of [undefined,null,0,'',true])assert.match(modelOf((await write(made=>unread(made,lib,{readsPredictors:value}),target)).script),steps,String(value));
 }
});
/** The comparison as it is in the files, with a stand-in for the parts of numpy that it uses. Each case is [measure, recorded, repeated, actual, predicted]. Returns
 * "same", "rounding" (said aloud) or "different" for each. */
async function accepted(cases){
 const {VERIFY}=await load(CORE+'ml/integration/python-source.mjs'),cut=name=>{const from=VERIFY.indexOf(`def ${name}(`);assert.ok(from>=0,name);return VERIFY.slice(from,VERIFY.indexOf('\n\n\n',from));};
 const done=spawnSync('python3',['-c',`import contextlib, io, json, sys
class row(list):
    def __getitem__(self, rows):
        return row(list.__getitem__(self, place) for place in rows)
    def max(self):
        return max(self)
class np:
    abs = staticmethod(lambda values: row(abs(value) for value in values))
ANALYSIS = {"tolerance": 1e-6}
${cut('rounding')}


${cut('compare')}


found = []
for measure, recorded, repeated, actual, predicted in json.load(sys.stdin):
    # The last number belongs to a training row. It may not count, however large it is.
    TARGET, DIFFERENCES, said = row(actual + [1e300]), [], io.StringIO()
    with contextlib.redirect_stdout(said):
        compare("score", measure, recorded, repeated, list(range(len(actual))), row(predicted))
    said = said.getvalue()
    assert not said or not DIFFERENCES and str(recorded) in said and str(repeated) in said
    found.append("different" if DIFFERENCES else "rounding" if said else "same")
print(json.dumps(found))`],{input:JSON.stringify(cases),encoding:'utf8',maxBuffer:1e8});
 if(done.error)return null;assert.equal(done.status,0,done.stderr);return JSON.parse(done.stdout);
}
test('657-03: a repeated score is compared on the scale of the target, and never more loosely than before',async t=>{
 const list=[],words={true:'same',false:'different',aloud:'rounding'},add=(wanted,measure,recorded,repeated,actual,predicted=actual.map(()=>0))=>list.push({wanted:words[wanted],item:[measure,recorded,repeated,actual,predicted]});
 // The numbers of the audit: errors near 2e-200, with 0 on record.
 for(const [measure,value] of [['mae',2.137994e-200],['rmse',2.154149e-200]]){add(false,measure,0,value,[1e-200,-3e-200]);add(false,measure,value,0,[1e-200,-3e-200]);add(true,measure,value,value,[1e-200,-3e-200]);}
 for(const size of [1e-300,1e-200,1e-20,1e-6,1,500,1e6,1e100,1e300])for(const measure of ['rmse','mae','another']){
  const targets=[size,-size*.4,0],value=size/20;
  for(const near of [1,1+1e-9,1-1e-9])add(true,measure,value,value*near,targets);for(const far of [0,.5,1.001,1+1e-5,2])add(false,measure,value,value*far,targets);
  // A nearly perfect fit. What is left is rounding, or clearly more than that.
  const rounding=size*1e-15;if(size<1e6&&size>1e-280){add('aloud',measure,rounding,rounding*4,targets);add('aloud',measure,0,rounding,targets);add('aloud',measure,rounding,0,targets);}for(const part of [1e-10,1e-8,1e-4]){add(false,measure,0,size*part,targets);add(false,measure,size*part,0,targets);}add(false,measure,rounding,size*1e-3,targets);
 }
 // R2 has no unit, whatever the target is.
 for(const size of [1e-200,1,1e200])for(const [one,two,wanted] of [[.9,.9+5e-7,true],[0,5e-7,true],[.9,.9+5e-6,false],[0,1e-3,false],[-4000,-4000.001,true],[-4000,-4001,false]])add(wanted,'r2',one,two,[size]);
 // A score on one side only, and none on both.
 add(false,'mae',null,0,[1e-200]);add(false,'mae',0,null,[1e-200]);add(true,'mae',null,null,[1]);add(true,'mae',0,0,[0,0]);add(false,'mae',0,5e-324,[0]);add(false,'mae',5e-324,0,[5e-324]);
 // What was predicted counts too: a prediction of 500 for a target of 0 has the rounding of 500.
 add('aloud','mae',0,1e-13,[0],[500]);add(false,'mae',0,1e-13,[0],[0]);
 // Nothing passes now that did not pass before, for made-up scores of every size.
 let seed=7;const random=()=>(seed=(seed*16807)%2147483647)/2147483647,wide=()=>10**(random()*40-20),made=Array.from({length:20000},()=>{const value=wide(),measure=['rmse','mae','r2'][Math.floor(random()*3)];return [measure,value,value*(1+(random()-.5)*10**(-random()*12))+(random()<.5?10**(-random()*12):0),[wide()],[wide()]];});
 const found=await accepted([...list.map(one=>one.item),...made]);if(!found)return t.diagnostic('There is no python3 here, so nothing was compared');
 list.forEach((one,place)=>assert.equal(found[place],one.wanted,JSON.stringify(one.item)));
 const old=([,one,two])=>Math.abs(one-two)<=1e-6*Math.max(1,Math.abs(one)),rest=found.slice(list.length);let stricter=0;made.forEach((item,place)=>{if(rest[place]!=='different')assert.ok(old(item),JSON.stringify(item));else if(old(item)){stricter++;assert.notEqual(item[0],'r2');}});assert.ok(stricter>500,String(stricter));
});
test('657-03: every comparison in the files names its measure and its rows, and the held-back rows are used for the final test only',async()=>{
 const {VERIFY,FINAL}=await load(CORE+'ml/integration/python-source.mjs'),calls=text=>[...text.matchAll(/^ +compare\((.+)\)$/gm)].map(item=>item[1]);assert.deepEqual(calls(VERIFY),['f"Combination {place}, fold {fold}", ANALYSIS["measure"]["id"], before, after["value"], SPLIT["folds"][fold - 1]["check"], guesses[SPLIT["folds"][fold - 1]["check"]]','f"Combination {place}, average", ANALYSIS["measure"]["id"], original["mean"], repeated["mean"]["value"], checked_rows, guesses[checked_rows]']);
 assert.deepEqual(calls(FINAL),['f"Final test, {name}", name, original, repeated.get(name), SPLIT["test"], guess']);assert.doesNotMatch(VERIFY,/SPLIT\["test"\]/);
});
