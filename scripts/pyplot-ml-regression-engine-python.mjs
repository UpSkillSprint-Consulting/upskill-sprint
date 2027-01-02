// Runs the Python files of the base regression engine (ML08) for real: in a clean Python with the exact packages, and without a network.
//   node scripts/pyplot-ml-regression-engine-python.mjs --python PYTHON --notebook PYTHON [--only NAME] [--online] [--out FILE]
// Both Pythons need the packages of requirements.txt, and the notebook one also those of requirements-notebook.txt. To get these two lists:
//   node scripts/pyplot-ml-foundation-python.mjs --requirements FOLDER
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readdir,readFile,rm,writeFile} from 'node:fs/promises';
import {availableParallelism,tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {addWorkerOperation,createWorkerService} from '../pyplot/core/worker-service.mjs';
import {readMLCapabilities} from '../pyplot/core/ml/contracts/capabilities.mjs';
import {readMLResult} from '../pyplot/core/ml/contracts/result.mjs';
import {makeRunContext} from '../pyplot/core/ml/contracts/run-context.mjs';
import {createMLDataService} from '../pyplot/core/ml/integration/data-service.mjs';
import {createFeatures} from '../pyplot/core/ml/integration/features.mjs';
import {describePython,ENVIRONMENT,exportPython} from '../pyplot/core/ml/integration/python-export.mjs';
import {createExperimentStore} from '../pyplot/core/ml/persistence/experiment-store.mjs';
import {makeSavedExperiment} from '../pyplot/core/ml/persistence/saved-experiment.mjs';
import {RUNTIME} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {REGRESSION_BASE} from '../pyplot/core/ml/slices/regression-base/engine/feature.mjs';
import {regressionManifest} from '../pyplot/core/ml/slices/regression-base/engine/methods.mjs';
import {csvOf} from '../tests/fixtures/pyplot-reference/ml/foundation/python-probe.mjs';
import {GRAPH} from '../tests/fixtures/pyplot-reference/ml/foundation/results.mjs';
import {enter,prepare,scaled,step} from '../tests/fixtures/pyplot-reference/ml/regression-base/sheets.mjs';

const ROOT=new URL('../',import.meta.url),FIXTURE='tests/fixtures/pyplot-reference/ml/regression-base/',INTEGRATION='pyplot/core/ml/integration/',ENGINE='pyplot/core/ml/slices/regression-base/engine/',json=async name=>JSON.parse(await readFile(new URL(FIXTURE+name,ROOT),'utf8'));
const MEASURES=['rmse','mae','r2'];
/** One hash over everything that decides what the files say and what they are compared with. */
export async function pythonHash(){
 const folder=async(path,keep)=>(await readdir(new URL(path,ROOT))).filter(name=>keep.test(name)).map(name=>path+name),hash=createHash('sha256');
 const names=[...await folder(INTEGRATION,/^(?:python-.*|features|data-service)\.mjs$/),...['python','methods','feature'].map(name=>ENGINE+name+'.mjs'),...['cases.json','reference.json','evaluation.json','evaluation-reference.json','sheets.mjs'].map(name=>FIXTURE+name),'scripts/pyplot-ml-regression-engine-python.mjs'].sort();
 for(const name of names)hash.update(name+'\n').update(await readFile(new URL(name,ROOT)));return hash.digest('hex');
}
/** What the checks found has to be what is asked for here. The test of the stored results uses the same functions. */
export const CHECKS={
 questions(value){assert.deepEqual([value.questions,value.runs],[47,94]);assert.ok(value.worst<=1e-9,String(value.worst));assert.deepEqual(value.ways,['script, CSV','notebook, Excel']);},
 replays(value){assert.deepEqual([value.questions,value.runs],[47,94]);assert.ok(value.worst<=1e-9);assert.deepEqual(value.refused,['a changed fold score','a changed final score','a changed cell']);},
 refusals(value){assert.deepEqual(value,{sameWords:8,saved:0,accepted:4});},
 boundaries(value){assert.deepEqual(value,{refused:10,numbers:20});},
 numbers(value){assert.deepEqual(Object.keys(value),['zeros','smallest','huge','far','close']);for(const item of Object.values(value))assert.ok(item<=1e-12);},
 identity(value){assert.deepEqual(value,{runs:20,bothInOneModel:8,baselineFeatures:0});},
 finite(value){assert.deepEqual(value,{over:16,untrained:4,saved:0});},
 closeness(value){assert.deepEqual(value,{tiny:21,small:21,ordinary:21,large:21,huge:21,zeroModel:3,largeTraining:3,perfectFit:5});},
 blanks(value){assert.ok(value.worst<=1e-9&&value.scripts===2);},
 sealed(value){assert.deepEqual(value,{foldsSame:true,finalRun:false,finalDiffers:true});}
};
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;},python=option('python'),notebookPython=option('notebook'),offline=!process.argv.includes('--online');
 assert.ok(python&&notebookPython,'Name both Pythons: --python and --notebook');addWorkerOperation('mlData',createMLDataService);
 const features=createFeatures([REGRESSION_BASE]),manifest=readMLCapabilities(regressionManifest(RUNTIME)),given=await json('cases.json'),{answers,scaled:scaledAnswers}=await json('reference.json'),later=await json('evaluation.json'),{answers:evaluated}=await json('evaluation-reference.json'),{results:[browser]}=await json('evidence.json');
 const caseOf=name=>given.cases.find(item=>item.name===name),work=await mkdtemp(join(tmpdir(),'pyplot-ml08-python-'));let count=0;
 /** Every question of Parts 1 and 2 with its worksheet, its split and its known answer. */
 const questions=[...given.cases.map(item=>({item,sheet:given.sheets[item.sheet],plan:given.splits[item.sheet],known:answers[item.name]})),...given.scaled.map(item=>({item,sheet:scaled(given.sheets.steel,item.scale),plan:given.splits.steel,known:scaledAnswers[item.name],unit:item.scale})),...later.cases.map(item=>({item,sheet:later.sheet,plan:later.plans[item.plan],known:evaluated[item.name]}))];
 const rulesOf=(item,ids)=>item.rules?{kind:'ml-row-rules',schemaVersion:1,duplicates:{...item.rules,keys:item.rules.keys.map(name=>ids[name])}}:null;
 /** The worksheet in PyPlot, and what an export needs from it. */
 async function world(item,sheet){
  const dispatch=createWorkerService(),ask=async(...args)=>dispatch(...args),entered=await enter(ask,sheet),{columns,validationPolicy}=await ask('metadata',entered.source),{configOf}=await import('../'+FIXTURE+'sheets.mjs'),config=configOf(item,entered),rules=rulesOf(item,entered.ids);
  return {ask,entered,config,rules,base:{features,runtime:RUNTIME,columns,validationPolicy,graph:GRAPH}};
 }
 /** A finished run with the known numbers, saved as the project saves it. */
 async function finished({ask,config,rules},known){
  const {confirm}=await ask('mlData',{action:'check',config,rules}),{projection,split,report}=await ask('mlData',{action:'prepare',config,rules,...(confirm?{confirm}:{})}),context=makeRunContext({config,projection,split,manifest}),target=projection.columns.find(column=>column.columnId===config.roles.target).values,good=value=>({value,reason:null}),rows=split.folds.flatMap(fold=>[...fold.check]).sort((a,b)=>a-b);
  const result=readMLResult({kind:'ml-result',schemaVersion:1,resultId:'known',revision:1,runId:'known',state:'selected',finishedAt:'2027-01-01T10:00:00.000Z',source:config.source,task:config.task,...context.hashes,runtime:context.runtime,rows:context.rows,measure:context.measure,
   trials:[{id:'trial-1',settings:{},folds:known.folds.map(good),mean:good(known.folds.reduce((sum,value)=>sum+value/known.folds.length,0)),seconds:.1}],trialsPlanned:1,selected:'trial-1',features:[],featuresTotal:0,predictions:[{from:'folds',total:rows.length,rows,actual:rows.map(row=>target[row]),predicted:known.foldPredictions}],finalTest:null,modelId:'model-1',warnings:[]});
  const store=createExperimentStore({save:async()=>{},session:{holdsML:()=>true,finalTestML:({ledger})=>({done:Promise.resolve({status:'tested',event:{type:'tested',modelId:'model-1',ledgerEntry:ledger.entries.at(-1).hash,scores:MEASURES.map(measure=>({measure,score:good(known.finalTest[measure])})),
   predictions:{from:'final-test',total:split.holdout.test.length,rows:[...split.holdout.test],actual:Array.from(split.holdout.test,row=>target[row]),predicted:known.finalTest.predicted}}})})}});
  store.add({id:'ml-1',title:'Known',graph:GRAPH,experiment:makeSavedExperiment({config,projection,split,rowReasons:report.rowReasons,result})});
  const outcome=await store.finalTest('ml-1',{context,confirmed:'unused',runId:'final',limits:{seconds:60,resultBytes:2e6}});assert.equal(outcome.status,'evaluated',outcome.message);return store.documents[0].experiment;
 }
 /** A new network space holds only the computer itself, so nothing can be downloaded or sent. */
 const run=(folder,program,args)=>new Promise(resolve=>{
  const line=offline?['unshare','-rn',program,...args]:[program,...args],child=spawn(line[0],line.slice(1),{cwd:folder,env:{PATH:process.env.PATH,HOME:folder,LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1',PYTHONNOUSERSITE:'1',OPENBLAS_NUM_THREADS:'1'}});let out='';
  for(const from of [child.stdout,child.stderr])from.setEncoding('utf8').on('data',text=>{out+=text;});child.on('error',error=>resolve({code:-1,out:error.message}));child.on('close',code=>resolve({code,out}));
 });
 /** Saves the worksheet as a file, changes only the settings that a person would change, and runs the script or the notebook. */
 async function execute(made,sheet,{notebook=false,excel=false,final=true,more=''}={}){
  const folder=join(work,'run-'+ ++count),lines=[sheet.columns.map(([name])=>name),...sheet.rows],settings={DATA_PATH:excel?'data.xlsx':'data.csv',...(excel?{SHEET_NAME:'Tests'}:{}),RUN_FINAL_TEST:final};await mkdir(folder);
  if(excel){
   await writeFile(join(folder,'cells.json'),JSON.stringify(lines));
   const saved=await run(folder,python,['-c','import json,openpyxl\nbook=openpyxl.Workbook()\nbook.active.title="Notes"\nsheet=book.create_sheet("Tests")\nfor line in json.load(open("cells.json",encoding="utf-8")): sheet.append(line)\nbook.save("data.xlsx")']);assert.equal(saved.code,0,saved.out);
  }else await writeFile(join(folder,'data.csv'),csvOf(lines));
  const edit=text=>Object.entries(settings).reduce((value,[name,setting])=>{const pattern=new RegExp('^'+name+' = .*$','m');assert.match(value,pattern,name);return value.replace(pattern,()=>`${name} = ${typeof setting==='boolean'?setting?'True':'False':JSON.stringify(setting)}`);},text),file=name=>made.files.find(item=>item.name===name).text;
  let answer;
  if(notebook){
   const book=JSON.parse(file('analysis.ipynb')),cell=book.cells.find(item=>item.cell_type==='code');cell.source=[edit(cell.source.join(''))];book.cells.at(-1).source.push(more);await writeFile(join(folder,'analysis.ipynb'),JSON.stringify(book));
   answer=await run(folder,notebookPython,['-c',`import nbformat,nbclient,sys
from jupyter_client import AsyncKernelManager
book=nbformat.read("analysis.ipynb",4)
nbformat.validate(book)
try: nbclient.NotebookClient(book,timeout=200,km=AsyncKernelManager(kernel_name="python3",transport="ipc",connection_file="k.json",ip="k"),startup_timeout=120).execute()
except nbclient.exceptions.CellExecutionError: pass
found=[out for cell in book.cells if cell.cell_type=="code" for out in cell.outputs]
print("".join(out.get("text","") for out in found))
errors=[out for out in found if out.output_type=="error"]
for out in errors: print(out.evalue if out.ename=="DataProblem" else "Traceback "+out.ename+": "+out.evalue)
sys.exit(1 if errors else 0)`]);
  }else{await writeFile(join(folder,'analysis.py'),edit(file('analysis.py'))+more);answer=await run(folder,python,['analysis.py']);}
  const saved=(await readdir(join(folder,'ml-output')).catch(()=>[])).sort(),results=saved.includes('results.json')?JSON.parse(await readFile(join(folder,'ml-output','results.json'),'utf8')):null;
  const columns=await readFile(join(folder,'columns.json'),'utf8').then(JSON.parse,()=>null);await rm(folder,{recursive:true,force:true});return {...answer,saved,results,columns,headers:made.headers};
 }
 /** Added to the end of a file by these checks only: how often each column of the fitted table is not 0 in the training rows, next to its name. */
 const COLUMNS='\nPath("columns.json").write_text(json.dumps([[str(name) for name in FINAL_MODEL[:-1].get_feature_names_out()], (FINAL_MODEL[:-1].transform(TABLE.iloc[SPLIT["train"]]) != 0).sum(axis=0).tolist()]))\n';
 /**
  * The features that an analysis must have, worked out here from the worksheet alone: {column, kind, value, rows} for each, in the order of the
  * library. That is the numbers, then for each category column its values by their text, blank cells, and the rare ones together.
  */
 function featuresOf({item,sheet,plan}){
  if(item.model.method==='baseline')return [];
  const at=name=>sheet.columns.findIndex(([label])=>label===name),of=as=>item.predictors.filter(([,lane])=>lane===as).map(([name])=>name),least=item.category.find(step=>step.method==='one-hot')?.settings.minRows??1;
  return [...of('numeric').map(column=>({column,kind:'number',value:null,rows:null})),...of('category').flatMap(column=>{
   const counts=new Map();for(const row of plan.train){const cell=sheet.rows[row][at(column)]??null;counts.set(cell,(counts.get(cell)??0)+1);}
   const all=[...counts].sort(([a],[b])=>a===null?1:b===null?-1:a<b?-1:1),rare=all.filter(([,rows])=>rows<least);
   return [...all.filter(([,rows])=>rows>=least).map(([value,rows])=>({column,kind:value===null?'blank':'value',value,rows})),...(rare.length?[{column,kind:'rare',value:null,rows:rare.reduce((sum,[,rows])=>sum+rows,0)}]:[])];
  })];
 }
 /** Reads the names in a file back. A name holds the place of its column in the settings, which hold the header. */
 const readName=(name,headers)=>{const [,lane,key,fixed,value]=/^(numeric|category)__(c\d+)(?:: (blank|rare values)| = "([^]*)")?$/.exec(name)??assert.fail(name);return {column:headers[key],kind:lane==='numeric'?'number':fixed==='blank'?'blank':fixed?'rare':'value',value:value??null};};
 /** As the browser and the plain numpy answers write it. */
 const spoken=({column,kind,value})=>kind==='number'?column:kind==='value'?`${column} = "${value}"`:`${column}: ${kind==='rare'?'rare values':'blank'}`;
 /** Identity, number, order and uniqueness of the features, and that each name stands for the column of the fitted table with those rows. */
 function sameFeatures(answer,one){
  const wanted=featuresOf(one),names=answer.results.result.features,[fitted,rows]=answer.columns,found=names.map(name=>readName(name,answer.headers));
  assert.deepEqual(found,wanted.map(({rows:_,...item})=>item),one.item.name);assert.equal(new Set(names).size,names.length,one.item.name);assert.deepEqual(fitted,names);assert.equal(rows.length,names.length);
  wanted.forEach((item,place)=>{if(item.rows!==null)assert.equal(rows[place],item.rows,`${one.item.name}: ${names[place]}`);});
  // The browser lists the values of a column as they come in the worksheet. Apart from that, its list is the same one.
  const known=one.known?.features;if(known){assert.deepEqual(found.map(spoken).sort(),[...known].sort());assert.deepEqual([...new Set(known.map(name=>name.split(/ = "|: /)[0]))],[...new Set(found.map(item=>item.column))]);}
  return names.length;
 }
 /** Runs several at a time, because each one waits for its own Python. */
 async function each(list,work){const out=[],queue=[...list.entries()];await Promise.all(Array.from({length:Math.min(4,availableParallelism())},async()=>{for(let next;next=queue.shift();)out[next[0]]=await work(next[1],next[0]);}));return out;}
 const off=(expected,actual,unit=1)=>{assert.equal(expected.length,actual.length);return Math.max(0,...expected.map((value,index)=>Math.abs(value/unit-actual[index]/unit)/Math.max(1,Math.abs(value/unit))));};
 /** The largest difference between a run and the known answer: split, fold scores, fold predictions, final scores and final predictions. */
 function compare({code,out,results},{item,plan,known,unit=1}){
  assert.equal(code,0,`${item.name}: ${out.slice(-1500)}`);const {split,result}=results,scores=Object.fromEntries(result.final_test.scores.map(one=>[one.measure,one.score.value])),of=measure=>measure==='r2'?1:unit;
  // Python gives the places among the used rows, as PyPlot does. No row is left out in these worksheets before the split.
  assert.deepEqual([split.train,split.test,split.folds],[plan.train,plan.test,plan.folds],item.name);
  return Math.max(off(known.folds,result.trials[0].folds.map(fold=>fold.value),of(item.measure)),off(known.foldPredictions,result.fold_predictions.predicted,unit),...MEASURES.map(key=>off([known.finalTest[key]],[scores[key]],of(key))),off(known.finalTest.predicted,result.final_test.predictions.predicted,unit));
 }
 const WAYS=[{},{notebook:true,excel:true}],most=list=>list.reduce((high,value)=>Math.max(high,value),0);
 const refused=({code,out,saved},message)=>{assert.notEqual(code,0,out);assert.ok(out.includes(message),`${message}\n${out.slice(-800)}`);assert.doesNotMatch(out,/Traceback/);assert.deepEqual(saved,[]);};
 const edit=(sheet,change)=>({...sheet,rows:sheet.rows.map((row,index)=>change([...row],index))}),write=input=>({...exportPython(input),headers:Object.fromEntries(Object.entries(describePython(input).description.columns).map(([key,column])=>[key,column.header]))}),draft=async(item,sheet)=>{const own=await world(item,sheet);return write({...own.base,config:own.config,rules:own.rules});},
  replay=async(one,change=value=>value)=>{const own=await world(one.item,one.sheet),experiment=await finished(own,change(structuredClone(one.known)));return write({...own.base,mode:'replay',experiment,identity:await own.ask('mlData',{action:'identify',config:own.config,rules:own.rules}),shareRows:true});};
 const checks={
  /** Untrained: no run, no model, no worker. Each question as a script with a CSV file, and as a notebook with an Excel file. */
  async questions(){
   let features=0;
   const list=await each(questions.flatMap(one=>WAYS.map(way=>({one,way}))),async({one,way})=>{const answer=await execute(await draft(one.item,one.sheet),one.sheet,{...way,more:COLUMNS});features+=sameFeatures(answer,one);return compare(answer,one);});
   return {questions:questions.length,runs:list.length,worst:most(list),features,ways:['script, CSV','notebook, Excel']};
  },
  /** With a finished run: the file repeats it, compares every score itself, and stops if one is different. */
  async replays(){
   // The program that writes these workbooks keeps 16 digits. The scaled targets have 17, and a repeated run rightly refuses other data. So they come as CSV.
   const list=await each(questions.flatMap(one=>WAYS.map(way=>({one,way:{...way,excel:way.excel===true&&!one.unit}}))),async({one,way})=>{const answer=await execute(await replay(one),one.sheet,{...way,more:COLUMNS}),off=compare(answer,one);sameFeatures(answer,one);assert.match(answer.out,/All recorded scores were repeated, also those of the final test/);return off;});
   const one=questions.find(({item})=>item.name==='ridge-target-log'),fold=await replay(one,known=>({...known,folds:known.folds.map((value,index)=>index?value:value*1.001)})),final=await replay(one,known=>({...known,finalTest:{...known.finalTest,mae:known.finalTest.mae*1.001}}));
   refused(await execute(fold,one.sheet),'The fold scores do NOT match the original analysis');refused(await execute(final,one.sheet),'The final test scores do NOT match the original analysis');refused(await execute(await replay(one),edit(one.sheet,(row,index)=>{if(index===7)row[2]+=.001;return row;})),'not the data of the original analysis');
   return {questions:questions.length,runs:list.length,worst:most(list),refused:['a changed fold score','a changed final score','a changed cell']};
  },
  /** What the browser refuses, a file refuses in the same words, which come from the stored browser results. Nothing is saved. */
  async refusals(){
   const sheet=given.sheets.steel,item=caseOf('ridge-all'),check=new Set(given.splits.steel.folds[2].check),[first]=given.splits.steel.train,said=browser.checks.refusals,tiny=factor=>edit(sheet,row=>{row[1]*=factor;return row;}),target=(value,method)=>[edit(sheet,(row,index)=>{if(index===first)row[9]=value;return row;}),{...item,target:step('learn',method)}];
   const list={hugeTarget:[edit(sheet,(row,index)=>{row[9]=(index%2?1:-1)*1.2345e200;return row;}),item],hugePredictor:[edit(sheet,(row,index)=>{row[1]=(index%2?1:-1)*1.2345e307;return row;}),{...item,numeric:[item.numeric[0]]}],tinyRidge:[tiny(1e-170),item],tinyLinear:[tiny(1e-170),caseOf('linear-all')],tinyInOneFold:[edit(sheet,(row,index)=>{if(!check.has(index))row[1]*=1e-170;return row;}),item],
    logOfZero:target(0,'target-log'),log1pOfMinusOne:target(-1,'target-log1p')};
   const answers=await each(Object.entries(list),async([name,[rows,one]])=>{assert.equal(said[name].status,'failed');refused(await execute(await draft(one,rows),rows),said[name].message);return 1;});
   // The same value in every checked row of a fold: no R², so no model.
   const flat=edit(sheet,(row,index)=>{if(check.has(index))row[9]=500;return row;});refused(await execute(await draft({...item,measure:'r2'},flat),flat),'No combination has a score');
   // The baseline looks at no predictor, so it takes what the other models refuse, as in the browser.
   for(const [name,[rows,one]] of Object.entries({tinyBaseline:[tiny(1e-170),caseOf('baseline-mean')],tinyUnscaled:[tiny(1e-170),{...item,numeric:[item.numeric[0]]}],tinyConstant:[edit(sheet,row=>{row[6]=7e-170;return row;}),item],log1pOfZero:target(0,'target-log1p')})){assert.equal(said[name].status,'completed');const answer=await execute(await draft(one,rows),rows,{final:false});assert.equal(answer.code,0,name+answer.out);}
   return {sameWords:answers.length+1,saved:0,accepted:4};
  },
  /** Far predictions after a target transform, in a fold and in the final test, against what the browser gave. */
  async boundaries(){
   const {out:said}=browser.checks.boundaries,{small:base}=given.sheets,{test,folds}=given.splits.small,at={fold:folds[1].check[0],final:test[0]},make={'target-log':Math.exp,'target-log1p':Math.expm1,none:value=>value};
   const list=await each(Object.entries(said),async([name,expected])=>{
    const [,method,place,far]=/^(\S+) (\S+) (\S+)$/.exec(name),row=at[place],changed=method!=='none',sheet={...base,rows:base.rows.map((cells,index)=>{const width=index===row?Number(far):cells[1]/5;return [cells[0],width,cells[2],cells[3],cells[4],index===row&&changed?1:make[method](width)];})};
    const answer=await execute(await draft({...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],numeric:[step('fill','fill-number',{strategy:'median'})],category:[],model:step('model','linear'),measure:'mae',...(changed?{target:step('learn',method)}:{})},sheet),sheet);
    if(typeof expected==='string'){refused(answer,expected);return 'refused';}
    assert.equal(answer.code,0,name+answer.out);const {result}=answer.results,{rows,predicted}=place==='fold'?result.fold_predictions:result.final_test.predictions;assert.ok(off([expected],[predicted[rows.indexOf(row)]],Math.max(1e-30,Math.abs(expected)))<=1e-9,name);return 'number';
   });
   return {refused:list.filter(value=>value==='refused').length,numbers:list.filter(value=>value==='number').length};
  },
  /** Scores of very small, very large and nearly equal numbers: the value or the reason is the one from the browser. */
  async numbers(){
   const said=browser.checks.scales,held=given.splits.small.test,list={zeros:[index=>index%2?2e-200:1e-200,0],smallest:[index=>index?0:5e-324,0],huge:[index=>index%2?1.5e308:-1.5e308,0],far:[index=>index%2?2e-200:1e-200,1],close:[index=>index%2?1+2**-52:1,1]};
   return Object.fromEntries(await each(Object.entries(list),async([name,[value,learned]])=>{
    const sheet={...given.sheets.small,rows:given.sheets.small.rows.map((row,index)=>[...row.slice(0,-1),held.includes(index)?value(held.indexOf(index)):learned])},answer=await execute(await draft({...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],category:[]},sheet),sheet);assert.equal(answer.code,0,answer.out);
    return [name,most(said[name].map(([measure,number,reason])=>{const {score}=answer.results.result.final_test.scores.find(item=>item.measure===measure);assert.equal(score.reason,reason,name);return number===null?(assert.equal(score.value,null),0):Math.abs(score.value-number)/Math.max(Math.abs(number),measure==='r2'?1:0);}))];
   }));
  },
  /**
   * 657-01: real values that look like the name of a pooled or a blank column, next to real rare values and real blanks. And a baseline over columns
   * that no other model can take.
   */
  async identity(){
   const sheet=given.sheets.steel,plan=given.splits.steel,words=['infrequent_sklearn','rare values','blank','a "b"','x = "y'],trap=blanks=>edit(sheet,(row,index)=>{row[7]=index%53===0?'Seldom '+index%3:index%blanks===1?null:words[index%5];row[8]=index%2?'infrequent_sklearn':'nan';return row;}),encode=minRows=>[step('blank','fill-category'),step('encode','one-hot',{minRows})];
   const cases=[];for(const [name,blanks] of [['common-blanks',7],['rare-blanks',97]])for(const model of [step('model','linear'),step('model','ridge',{alpha:1})])for(const minRows of [1,10])cases.push({item:{...caseOf('ridge-all'),name:`${name}-${model.method}-${minRows}`,model,category:encode(minRows)},sheet:trap(blanks),plan});
   const far=edit(sheet,(row,index)=>{row[1]=(index%2?1:-1)*1e305;row[2]*=1e-170;return row;}),baselines=['baseline-mean','baseline-median'].map(name=>({item:caseOf(name),sheet:far,plan,known:answers[name]}));
   const list=await each([...cases,...baselines].flatMap(one=>WAYS.map(way=>({one,way}))),async({one,way})=>{const answer=await execute(await draft(one.item,one.sheet),one.sheet,{...way,more:COLUMNS});assert.equal(answer.code,0,answer.out);if(one.known)assert.ok(compare(answer,one)<=1e-9);return [sameFeatures(answer,one),featuresOf(one).filter(item=>item.value==='infrequent_sklearn').length,featuresOf(one).filter(item=>item.kind==='rare').length];});
   return {runs:list.length,bothInOneModel:list.filter(([,real,pooled])=>real===2&&pooled===1).length,baselineFeatures:most(list.slice(-4).map(item=>item[0]))};
  },
  /** 657-02: ordinary training rows and one row far away from them. The words are those of the browser engine. */
  async finite(){
   const {small:base}=given.sheets,{test,folds}=given.splits.small,over='The model predicted something that is not a number',untrained='The model could not be trained on this data',one={...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],category:[],measure:'mae'},fill=step('fill','fill-number',{strategy:'median'}),models=[step('model','linear'),step('model','ridge',{alpha:.0001})];
   const sheetOf=(rows,wide=1,tall=1)=>({...base,rows:base.rows.map((cells,index)=>[cells[0],rows[index]??cells[1]*wide,cells[2],cells[3],cells[4],(cells[1]*3+1)*tall])}),cases=[];
   for(const model of models){
    for(const rows of [{[test[0]]:1e308,[test[1]]:-1e308},{[test[0]]:1e308},{[test[0]]:-1e308}])cases.push([{...one,numeric:[fill],model},sheetOf(rows),over]);
    // On a narrow column the scale itself is not a number any more.
    cases.push([{...one,numeric:[fill,step('scale','standardize')],model},sheetOf({[test[0]]:1e308},1e-3),untrained]);
   }
   // Every number here may be used for training, and the model of one fold still goes too far. Ridge with the smallest penalty there is cannot do that.
   for(const sign of [1,-1])cases.push([{...one,numeric:[fill],model:models[0]},sheetOf({[folds[1].check[0]]:sign*1e99},1e-120,1e98),over]);
   const list=await each(cases.flatMap(item=>WAYS.map(way=>({item,way}))),async({item:[item,sheet,message],way})=>{const made=await draft(item,sheet);refused(await execute(made,sheet,way),message);return message===over?'over':'untrained';});
   // Without the final test the held-back rows are not looked at, so the same file still gives its fold scores.
   const [item,sheet]=cases[0],quiet=await execute(await draft(item,sheet),sheet,{final:false});assert.equal(quiet.code,0,quiet.out);assert.equal(quiet.results.result.state,'selected');
   return {over:list.filter(value=>value==='over').length,untrained:list.filter(value=>value==='untrained').length,saved:0};
  },
  /** 657-03: what a repeated run takes for the same score, from targets near 1e-200 to targets near 1e150. */
  async closeness(){
   const sheet=given.sheets.small,item={...caseOf('ridge-all'),sheet:'small',predictors:[['width','numeric'],['depth','numeric']],category:[]},flat=edit(sheet,row=>{row[row.length-1]=row[1]*40+500;return row;}),sizes={tiny:[1e-200,scaled(sheet,1e-200)],small:[1e-9,scaled(sheet,1e-9)],ordinary:[1,sheet],large:[1e9,scaled(sheet,1e9)],huge:[1e90,scaled(sheet,1e90)]},out={};
   const runOf=async(one,rows)=>{const answer=await execute(await draft(one,rows),rows);assert.equal(answer.code,0,answer.out);const {result}=answer.results;return {item:one,sheet:rows,known:{folds:result.trials[0].folds.map(fold=>fold.value),foldPredictions:result.fold_predictions.predicted,finalTest:{...Object.fromEntries(result.final_test.scores.map(one=>[one.measure,one.score.value])),predicted:result.final_test.predictions.predicted}}};};
   const final=(key,change)=>known=>{known.finalTest[key]=change(known.finalTest[key]);return known;},fold=change=>known=>{known.folds[1]=change(known.folds[1]);return known;},same='All recorded scores were repeated, also those of the final test',words={fold:'The fold scores do NOT match the original analysis',final:'The final test scores do NOT match the original analysis'};
   const test=async(one,change,wanted,way={})=>{const answer=await execute(await replay(one,change),one.sheet,way);if(wanted==='same'||wanted==='aloud'){assert.equal(answer.code,0,answer.out);assert.ok(answer.out.includes(same));assert.equal(answer.out.includes('Only rounding is left of this error'),wanted==='aloud',answer.out);}else refused(answer,words[wanted]);return 1;};
   for(const [name,[,rows]] of Object.entries(sizes)){
    const one=await runOf({...item,measure:'mae'},rows),tries=[[value=>value,'same'],...[value=>value*(1+1e-9),value=>value*(1-1e-9)].flatMap(change=>[[fold(change),'same'],[final('rmse',change),'same'],[final('mae',change),'same']]),...[()=>0,value=>value*1.001,value=>value*.5,value=>value*2].flatMap(change=>[[fold(change),'fold'],[final('rmse',change),'final'],[final('mae',change),'final']]),[final('r2',value=>value+1e-9),'same'],[final('r2',value=>value+1e-4),'final']];
    const done=await each(tries,([change,wanted])=>test(one,change,wanted));out[name]=done.length;
   }
   // GPT's case: held-back targets near 1e-200, next to a model that has learned exactly 0.
   const held=given.splits.small.test,zero={...sheet,rows:sheet.rows.map((row,index)=>[...row.slice(0,-1),held.includes(index)?(1+held.indexOf(index)%3)*1e-200:0])},one=await runOf({...caseOf('baseline-mean'),sheet:'small',predictors:[['width','numeric']],category:[]},zero);
   await Promise.all([test(one,value=>value,'same'),test(one,final('mae',()=>0),'final'),test(one,final('rmse',()=>0),'final',WAYS[1])]);
   // The same held-back targets next to training values near 1000, and a median of 0. Large numbers of other rows do not hide an error.
   const mixed={...sheet,rows:sheet.rows.map((row,index)=>[...row.slice(0,-1),held.includes(index)?(1+held.indexOf(index)%3)*1e-200:index%5?0:1000])},two=await runOf({...caseOf('baseline-median'),sheet:'small',predictors:[['width','numeric']],category:[]},mixed);assert.ok(two.known.finalTest.mae<1e-199);
   await Promise.all([test(two,value=>value,'same'),test(two,final('mae',()=>0),'final'),test(two,final('rmse',()=>0),'final',WAYS[1])]);
   // A perfect line: what is left is rounding, which may differ between two computers. An error that is clearly more than rounding may not.
   const line=await runOf({...item,predictors:[['width','numeric']],model:step('model','linear'),measure:'rmse'},flat),left=Math.max(line.known.finalTest.rmse,...line.known.folds);assert.ok(left<1e-10,String(left));
   await Promise.all([test(line,value=>value,'same'),test(line,final('rmse',value=>value*3+1e-13),'aloud'),test(line,fold(()=>0),'aloud'),test(line,final('rmse',()=>1e-7),'final'),test(line,fold(()=>1e-7),'fold')]);
   return {...out,zeroModel:3,largeTraining:3,perfectFit:5};
  },
  /** Words that other programs use for a blank cell are ordinary values, next to real blank cells. Other words in their place give the same numbers. */
  async blanks(){
   const words=['Missing','nan','None','blank','rare values'],plain=['A1','A2','A3','A4','A5'],item={...caseOf('ridge-rare-mean-unscaled'),predictors:[['line','category'],['grade','category']],numeric:[]},make=list=>edit(given.sheets.steel,(row,index)=>{row[7]=index%7===6?null:list[index%5];row[8]=index%50===0?list[0]:index%3?list[1]:null;return row;});
   const [one,two]=await each([words,plain],async list=>{const sheet=make(list),answer=await execute(await draft(item,sheet),sheet);assert.equal(answer.code,0,answer.out);const {result}=answer.results;assert.equal(result.features.length,result.features.filter((name,index,all)=>all.indexOf(name)===index).length);return [...result.trials[0].folds.map(fold=>fold.value),...result.fold_predictions.predicted,...result.final_test.predictions.predicted];});
   return {scripts:2,worst:off(one,two)};
  },
  /** The final test is off in every file. Other held-back targets and predictors change nothing before it. */
  async sealed(){
   const one=questions.find(({item})=>item.name==='linear-target-log')??questions.find(({item})=>item.name==='ridge-target-log'),held=new Set(one.plan.test),other=edit(one.sheet,(row,index)=>held.has(index)?[row[0],row[1],-9e5,7e5,'Only here',-3]:row),made=await draft(one.item,one.sheet);
   const [usual,changed,tested]=await Promise.all([execute(made,one.sheet,{final:false}),execute(made,other,{final:false}),execute(made,other)]);for(const answer of [usual,changed])assert.equal(answer.code,0,answer.out);const before=({results:{result}})=>JSON.stringify([result.trials,result.fold_predictions,result.features]);
   return {foldsSame:before(usual)===before(changed),finalRun:usual.results.result.final_test!==null||changed.results.result.final_test!==null,finalDiffers:tested.code!==0||tested.results.result.final_test.scores[0].score.value!==one.known.finalTest.rmse};
  }
 };
 const found={},failures=[];
 try{for(const [name,check] of Object.entries(checks)){
  if(option('only')&&option('only')!==name)continue;const begin=Date.now();
  try{found[name]=await check();CHECKS[name](found[name]);console.log(`${name}: passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${JSON.stringify(found[name])}`);}catch(error){failures.push(name);console.error(`${name}: FAILED ${error.message}\n${JSON.stringify(found[name])}`);}
 }}finally{await rm(work,{recursive:true,force:true});}
 if(option('out'))await writeFile(option('out'),JSON.stringify({schemaVersion:1,python:ENVIRONMENT.python,packages:ENVIRONMENT.packages,offline,code:await pythonHash(),commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),runs:count,failures,checks:found},null,1)+'\n');
 if(failures.length){console.error('Failed: '+failures.join(', '));process.exitCode=1;}else console.log(`Every Python check of the regression engine passed: ${count} runs${offline?' without a network':''}.`);
}
