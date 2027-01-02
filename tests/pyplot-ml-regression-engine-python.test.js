// Part 3 of the base regression engine (ML08): its Python files, without running them. scripts/pyplot-ml-regression-engine-python.mjs runs them for real,
// offline, and its results are in python-evidence.json. The last test here checks them again.
const assert=require('node:assert/strict'),{readFile}=require('node:fs/promises'),{test}=require('node:test'),{join}=require('node:path');
const ROOT=join(__dirname,'..'),ENGINE='pyplot/core/ml/slices/regression-base/engine/',FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/',load=path=>import('../'+path),read=path=>readFile(join(ROOT,path),'utf8'),json=async path=>JSON.parse(await read(path));
async function all(){
 const parts=await Promise.all([ENGINE+'feature.mjs',ENGINE+'methods.mjs',ENGINE+'python.mjs',FIXTURE+'sheets.mjs','pyplot/core/worker-service.mjs','pyplot/core/ml/integration/features.mjs','pyplot/core/ml/integration/feature-list.mjs','pyplot/core/ml/integration/python-export.mjs','pyplot/core/ml/runtime/asset-list.mjs','tests/fixtures/pyplot-reference/ml/foundation/results.mjs'].map(load)),lib=Object.assign({},...parts),given=await json(FIXTURE+'cases.json'),later=await json(FIXTURE+'evaluation.json');
 const features=lib.createFeatures([lib.REGRESSION_BASE]),questions=[...given.cases.map(item=>[item,given.sheets[item.sheet]]),...later.cases.map(item=>[item,later.sheet])];
 async function write(item,sheet){
  const dispatch=lib.createWorkerService(),ask=async(...args)=>dispatch(...args),entered=await lib.enter(ask,sheet),{columns,validationPolicy}=await ask('metadata',entered.source),config=lib.configOf(item,entered),rules=item.rules?{kind:'ml-row-rules',schemaVersion:1,duplicates:{...item.rules,keys:item.rules.keys.map(name=>entered.ids[name])}}:null;
  const made=lib.exportPython({features,runtime:lib.RUNTIME,columns,validationPolicy,graph:lib.GRAPH,config,rules}),script=made.files.find(file=>file.name==='analysis.py').text;return {made,script,model:script.slice(script.indexOf('# %% The model'),script.indexOf('# %% Compare'))};
 }
 return {...lib,features,questions,write,given,later};
}
test('every method, measure and split of the browser can be written as Python, and the searches of ML15 cannot',async()=>{
 const {features,PYTHON,METHODS,MEASURES,RUNTIME,questions,FEATURES}=await all();assert.deepEqual(Object.keys(PYTHON.steps).sort(),METHODS.map(item=>item.id).sort());assert.deepEqual(Object.keys(PYTHON.measures),MEASURES.map(item=>item.id));
 const browser=features.manifestFor('browser',RUNTIME),local=features.manifestFor('local',RUNTIME);assert.deepEqual(local.splits,browser.splits);assert.deepEqual(local.measures,browser.measures);
 // Each of them is in a question that was really run.
 const text=JSON.stringify(questions.map(([item])=>item));for(const {id} of [...METHODS,...MEASURES])assert.ok(text.includes(`"${id}"`),id);for(const split of local.splits)assert.ok(split==='grouped'||text.includes(`"method":"${split}"`),split);assert.equal(FEATURES.manifestFor('local',RUNTIME),null);
});
test('each question becomes a script and a notebook with only the functions that it needs, and with the chosen settings',async()=>{
 const {questions,write}=await all();
 for(const [item,sheet] of questions){
  const {made,script,model}=await write(item,sheet),has=(text,wanted)=>assert.equal(model.includes(text),wanted,`${item.name}: ${text}`),steps=[...item.numeric,...item.category].map(step=>step.method),used=as=>item.model.method!=='baseline'&&item.predictors.some(([,lane])=>lane===as);
  assert.deepEqual(made.files.map(file=>file.name),['analysis.py','analysis.ipynb','requirements.txt','requirements-notebook.txt','README.md']);assert.match(script,/^RUN_FINAL_TEST = False$/m);assert.ok(JSON.parse(made.files[1].text).cells.some(cell=>cell.source.join('').includes('def build_model')));
  const {method,settings}=item.model;has('CheckedBaseline(strategy=',method==='baseline');const changed=item.target!==undefined;has('helper_FiniteLinear()',method==='linear'&&!changed);has('=helper_CheckedLinear()',method==='linear'&&changed);has(`helper_FiniteRidge(alpha=${settings.alpha}, solver="svd")`,method==='ridge'&&!changed);has(`=helper_CheckedRidge(alpha=${settings.alpha}, solver="svd")`,method==='ridge'&&changed);
  // The baseline looks at no predictor, so nothing is prepared for it.
  has('"drop"',method==='baseline');has('Pipeline([("step_1"',method!=='baseline');has('class helper_CheckedEncoder(',used('category'));
  has('class helper_CheckedScaler(StandardScaler):',steps.includes('standardize')&&used('numeric'));has('def helper_column_name(',used('category'));has('SimpleImputer(strategy="mean")',used('numeric')&&item.numeric.some(step=>step.settings.strategy==='mean'));has('handle_unknown="infrequent_if_exist", min_frequency=10',used('category')&&item.category.some(step=>step.settings.minRows===10));
  const target=item.target?.method??null;has('func=helper_to_log, inverse_func=helper_from_log,',target==='target-log');has('func=helper_to_log1p, inverse_func=helper_from_log1p,',target==='target-log1p');has('TransformedTargetRegressor',target!==null);
  for(const name of ['safe_rmse','safe_mae','safe_r2'])assert.equal(model.split(`def helper_${name}(`).length,2,name);assert.doesNotMatch(model,/root_mean_squared_error|r2_score|mean_absolute_error/);
  for(const cell of sheet.rows[0].filter(value=>typeof value==='string'&&!/^(?:Plate|Coil|Strip)$/.test(value)))assert.ok(!script.includes(JSON.stringify(cell)),cell);
 }
});
test('a file refuses in the words of the engine',async()=>{
 const engine=await read(ENGINE+'regression_base.py')+await read(ENGINE+'engine.mjs'),{HELPERS}=await all(),own=Object.values(HELPERS).map(item=>item.code).join('\n'),said=[...own.matchAll(/raise (?:DataProblem|ValueError)\("([^"]+)"\)/g)].map(item=>item[1]);assert.equal(said.length,17);
 // The engine writes the two limits of the transforms and the sign for a square in another way.
 const plain=engine.replaceAll('R²','R2'),known=text=>plain.includes(text)||plain.includes(text.replace(/(?:above|close to) (?:0|-1)\b/g,part=>part.replace(/0|-1/,'{self.above}')));for(const text of said)assert.ok(known(text),text);
});
test('the Python results are complete, were made with these files and packages, offline, and still pass when checked again',async()=>{
 const {CHECKS,pythonHash}=await load('scripts/pyplot-ml-regression-engine-python.mjs'),{ENVIRONMENT,PYTHON_EVIDENCE}=await all(),stored=await json(PYTHON_EVIDENCE);
 assert.deepEqual([stored.offline,stored.failures,stored.python,stored.packages],[true,[],ENVIRONMENT.python,ENVIRONMENT.packages]);assert.ok(stored.runs>200);
 assert.equal(stored.code,await pythonHash(),'The code has changed since. Run scripts/pyplot-ml-regression-engine-python.mjs with --out '+PYTHON_EVIDENCE);
 assert.deepEqual(Object.keys(stored.checks),Object.keys(CHECKS));for(const [name,verify] of Object.entries(CHECKS))verify(stored.checks[name]);
});
