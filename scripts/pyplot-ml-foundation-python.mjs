// Runs the exported Python files for real, in a clean Python with the exact packages and without a network, and compares every number.
//   node scripts/pyplot-ml-foundation-python.mjs --python PYTHON [--notebook PYTHON] [--online] [--out FILE]
// Both Pythons must have the packages of requirements.txt; the notebook one also those of requirements-notebook.txt.
// `--requirements FOLDER` only writes those two files.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {addWorkerOperation,createWorkerService} from '../pyplot/core/worker-service.mjs';
import {DatasetRegistry,datasetReader} from '../pyplot/core/dataset.mjs';
import {columnReader} from '../pyplot/core/ml/data/cells.mjs';
import {createMLDataService} from '../pyplot/core/ml/integration/data-service.mjs';
import {createFeatures} from '../pyplot/core/ml/integration/features.mjs';
import {chartStates,drawChart} from '../pyplot/core/ml/integration/charts.mjs';
import {chartFigure} from '../pyplot/core/ml/integration/chart-plot.mjs';
import {ENVIRONMENT,exportPython} from '../pyplot/core/ml/integration/python-export.mjs';
import {READ} from '../pyplot/core/ml/integration/python-source.mjs';
import {RUNTIME} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {normalizeValidationPolicy} from '../pyplot/core/validation-policy.mjs';
import {interpretNumber} from '../pyplot/core/validation-values.mjs';
import {csvOf,PROBE_LOCAL,referenceRun} from '../tests/fixtures/pyplot-reference/ml/foundation/python-probe.mjs';
import {GRAPH} from '../tests/fixtures/pyplot-reference/ml/foundation/results.mjs';
import {buildWorksheet,configFor,enterWorksheet,rulesFor} from '../tests/fixtures/pyplot-reference/ml/foundation/worksheet.mjs';

const ROOT=new URL('../',import.meta.url),json=async path=>JSON.parse(await readFile(new URL('tests/fixtures/pyplot-reference/ml/'+path,ROOT),'utf8')),option=name=>{const at=process.argv.indexOf('--'+name);return at>0?process.argv[at+1]:null;};
const features=createFeatures([PROBE_LOCAL]),fixture=await json('runtime/ridge-probe.json'),planned=await json('foundation/planned-split.json'),TOLERANCE=1e-9;
addWorkerOperation('mlData',createMLDataService);
const service=()=>{const dispatch=createWorkerService();return async(...args)=>dispatch(...args);};
/** The whole test worksheet with its rows, columns and settings. */
async function world(change){
 const ask=service(),{input}=buildWorksheet(fixture,change?{change}:{}),sheet=await enterWorksheet(ask,input),config=configFor(fixture,sheet),rules=rulesFor(sheet.id),{confirm}=await ask('mlData',{action:'check',config,rules}),made=await ask('mlData',{action:'prepare',config,rules,confirm}),{columns,validationPolicy}=await ask('metadata',sheet.source);
 return {ask,input,sheet,prepared:{config,...made},base:{features,runtime:RUNTIME,columns,validationPolicy,graph:GRAPH},rules};
}
const first=await world(),all={kind:'ml-chart-view',schemaVersion:1,choice:'custom',charts:['probe-alpha','probe-final-agreement','probe-agreement','probe-residuals','probe-fold-scores'],appearance:{presetId:'projector-dark'},panels:{'probe-alpha':{title:'Penalty <chosen>',xScale:'log',lineColor:'#112233',xMin:.05},'probe-residuals':{yScale:'reversed',yLabel:'Difference'}}};
const evaluated=await referenceRun(first.prepared,planned),selected=await referenceRun(first.prepared,planned,'selected'),partial=await referenceRun(first.prepared,planned,'partial'),replayOf=(experiment,rest={})=>exportPython({...first.base,mode:'replay',experiment,projection:first.prepared.projection,shareRows:true,view:all,...rest});
if(option('requirements')){
 const folder=resolve(option('requirements'));await mkdir(folder,{recursive:true});for(const {name,text} of replayOf(evaluated).files)if(name.startsWith('requirements'))await writeFile(join(folder,name),text);process.exit(0);
}
const python=option('python'),notebookPython=option('notebook');assert.ok(python,'Name the Python to use with --python');
const work=await mkdtemp(join(tmpdir(),'pyplot-ml-python-')),report={environment:ENVIRONMENT,offline:!process.argv.includes('--online'),checks:{}};
/** Without a network: a new network space with only the computer itself in it. */
function run(folder,program,args){
 const line=report.offline?['unshare','-rn',program,...args]:[program,...args];
 const done=spawnSync(line[0],line.slice(1),{cwd:folder,encoding:'utf8',timeout:240000,maxBuffer:64e6,env:{PATH:process.env.PATH,HOME:folder,LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1',PYTHONNOUSERSITE:'1'}});
 return {code:done.status,out:(done.stdout??'')+(done.stderr??'')+(done.error?.message??'')};
}
let count=0;
/** Unpacks an export beside a data file, changes only the settings that a person would change, and runs the script or the notebook. */
async function execute(made,lines,{format='csv',notebook=false,settings={},delimiter=','}={}){
 const folder=join(work,'case-'+ ++count);await mkdir(folder);const data=format==='csv'?'data.csv':'data.xlsx';
 if(format==='csv')await writeFile(join(folder,data),csvOf(lines,delimiter));
 else{await writeFile(join(folder,'cells.json'),JSON.stringify(lines));const {code,out}=run(folder,python,['-c',`import json,openpyxl\nbook=openpyxl.Workbook()\nbook.active.title="Notes"\nsheet=book.create_sheet("Tests")\nfor line in json.load(open("cells.json",encoding="utf-8")): sheet.append(line)\nbook.save("data.xlsx")`]);assert.equal(code,0,out);settings={SHEET_NAME:'Tests',...settings};}
 const edit=text=>Object.entries({DATA_PATH:data,...settings}).reduce((value,[name,setting])=>{const pattern=new RegExp('^'+name+' = .*$','m');assert.match(value,pattern,name);return value.replace(pattern,()=>`${name} = ${typeof setting==='boolean'?setting?'True':'False':JSON.stringify(setting)}`);},text);
 for(const {name,text} of made.files){
  if(name!=='analysis.ipynb'){await writeFile(join(folder,name),name==='analysis.py'?edit(text):text);continue;}
  const book=JSON.parse(text);assert.ok(book.cells.every(cell=>cell.cell_type!=='code'||cell.outputs.length===0&&cell.execution_count===null));const cell=book.cells.find(item=>item.cell_type==='code');cell.source=edit(cell.source.join('')).split(/(?<=\n)/);await writeFile(join(folder,name),JSON.stringify(book));
 }
 const answer=notebook?run(folder,notebookPython,['-c','import nbformat,nbclient\nbook=nbformat.read("analysis.ipynb",4)\nnbformat.validate(book)\nfrom jupyter_client import AsyncKernelManager\nkernel=AsyncKernelManager(kernel_name="python3",transport="ipc",connection_file="k.json",ip="k")\nnbclient.NotebookClient(book,timeout=200,km=kernel,startup_timeout=60).execute()\nprint("".join(o.get("text","") for c in book.cells if c.cell_type=="code" for o in c.outputs))']):run(folder,python,['analysis.py']);
 const results=await readFile(join(folder,'ml-output','results.json'),'utf8').then(JSON.parse,()=>null),charts={};
 for(const id of results?.charts??[])charts[id]=JSON.parse(await readFile(join(folder,'ml-output',id+'.json'),'utf8'));
 return {...answer,results,charts,folder};
}
const far=(expected,actual)=>{assert.equal(expected.length,actual.length);return Math.max(0,...expected.map((value,index)=>Math.abs(value-actual[index])/Math.max(1,Math.abs(value))));},within=(expected,actual,what)=>{const most=far(expected,actual);assert.ok(most<=TOLERANCE,`${what}: ${most}`);return most;};
const refused=(answer,pattern)=>{assert.notEqual(answer.code,0,answer.out);assert.match(answer.out,pattern);};
const whole=({input})=>[input.columns.map(column=>column.name),...input.rows],visible=({input})=>[input.columns.map(column=>column.name),...input.rows.filter(row=>row.at(-1)==='yes')],used=lines=>lines;
/** Compares a run with the answers of planned-split.json, which were made without any of this code. */
function matchesReference({code,out,results},{final=true}={}){
 assert.equal(code,0,out);const {result,split}=results,{trials,selected:chosen}=result;
 assert.deepEqual(split.train,planned.split.train);assert.deepEqual(split.test,planned.split.test);assert.deepEqual(split.folds,planned.split.folds);
 const most=Math.max(within(planned.trials.flatMap(item=>[item.alpha,...item.folds,item.mean]),trials.flatMap(item=>[item.settings.model.alpha,...item.folds.map(fold=>fold.value),item.mean.value]),'fold scores'),within(planned.foldPredictions,result.fold_predictions.predicted,'fold predictions'));
 assert.equal(trials.find(item=>item.id===chosen).settings.model.alpha,planned.best);
 if(!final){assert.equal(result.final_test,null);return most;}
 return Math.max(most,within(['rmse','mae','r2'].map(key=>planned.finalTest[key]),result.final_test.scores.map(item=>item.score.value),'final scores'),within(planned.finalTest.predicted,result.final_test.predictions.predicted,'final predictions'));
}
const round=value=>typeof value==='number'?Number(value.toPrecision(9)):Array.isArray(value)?value.map(round):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,round(item)])):value;
/** The charts from Python hold the numbers and the look of the charts in PyPlot. */
async function chartsMatch({charts,folder},experiment){
 const states=chartStates(features.charts,{config:experiment.config,result:experiment.result}),wanted=all.charts;assert.deepEqual(Object.keys(charts),wanted);
 for(const id of wanted){
  const {chart,reason}=drawChart(states.find(item=>item.id===id),experiment);assert.ok(chart,reason);
  assert.deepEqual(round({x:charts[id].x,y:charts[id].y,series:charts[id].series}),round({x:chart.x,y:chart.y,series:chart.series.map(({name,type,role,x,y})=>({name,type,role,x,y}))}),id);
  const page=await readFile(join(folder,'ml-output',id+'.html'),'utf8'),{layout,traces}=chartFigure(chart,{title:states.find(item=>item.id===id).title,graph:GRAPH,appearance:all.appearance,panel:all.panels[id]??null});
  assert.ok(!/<script[^>]+src=/.test(page),'The drawing library is in the file');
  const call=page.slice(page.lastIndexOf('Plotly.newPlot(')),values=[];let depth=0,start=-1,quoted=false;
  for(let at=call.indexOf('[');values.length<2;at++){const char=call[at];if(quoted){if(char==='\\')at++;else if(char==='"')quoted=false;continue;}if(char==='"')quoted=true;else if('[{'.includes(char)){if(!depth++)start=at;}else if(']}'.includes(char)&&!--depth)values.push(JSON.parse(call.slice(start,at+1)));}
  const [drawn,look]=values;
  for(const key of ['paper_bgcolor','plot_bgcolor','showlegend','height','margin','legend','title'])assert.deepEqual(round(look[key]),round(JSON.parse(JSON.stringify(layout[key]))),`${id}: ${key}`);
  assert.deepEqual([look.font.color,look.font.size,...['xaxis','yaxis'].flatMap(axis=>[look[axis].title.text,look[axis].type??null,look[axis].autorange??null])],[layout.font.color,layout.font.size,...['xaxis','yaxis'].flatMap(axis=>[layout[axis].title.text,layout[axis].type??null,layout[axis].autorange??null])],id);
  assert.deepEqual(round(look.xaxis.range??null),round(layout.xaxis.range??null),id+' range');
  assert.deepEqual(drawn.map(item=>[item.name,item.mode??null,item.line?.color??null,item.line?.dash??null,item.marker?.color??null]),traces.map(item=>[item.name,item.mode??null,item.line?.color??null,item.line?.dash??null,item.marker?.color??null]),id+' marks');
 }
}
const checks={
 async 'exact replay, script and CSV'(){const made=replayOf(evaluated),done=await execute(made,whole(first),{settings:{RUN_FINAL_TEST:true}}),most=matchesReference(done);assert.match(done.out,/exactly that of the original analysis[^]*Every recorded score was repeated/);await chartsMatch(done,evaluated);return most;},
 async 'exact replay, notebook and Excel'(){const done=await execute(replayOf(evaluated),whole(first),{format:'excel',notebook:true,settings:{RUN_FINAL_TEST:true}}),most=matchesReference(done);await chartsMatch(done,evaluated);return most;},
 async 'exact replay, script and Excel'(){return matchesReference(await execute(replayOf(evaluated),whole(first),{format:'excel',settings:{RUN_FINAL_TEST:true}}));},
 async 'exact replay, notebook and CSV'(){return matchesReference(await execute(replayOf(evaluated),whole(first),{notebook:true,settings:{RUN_FINAL_TEST:true}}));},
 /** Never trained in PyPlot: no run, no model and no worker. The split must still be the one that PyPlot makes. */
 async 'untrained draft, script and notebook'(){
  const made=exportPython({...first.base,config:first.prepared.config,rules:first.rules,filtered:true,view:all});assert.equal(made.label,'Planned Analysis (untrained template)');
  const lines=visible(first),settings={HIDDEN_ROWS_REMOVED:true},script=await execute(made,lines,{settings}),book=await execute(made,lines,{format:'excel',notebook:true,settings:{...settings,RUN_FINAL_TEST:true}});
  refused(await execute(made,lines),/The worksheet had a filter/);assert.deepEqual(script.results.left_out,{'missing-target':8,duplicate:4});assert.deepEqual(Object.keys(script.results.missing_charts),['probe-final-agreement']);
  return Math.max(matchesReference(script,{final:false}),matchesReference(book));
 },
 async 'stopped run'(){const done=await execute(replayOf(partial),whole(first));assert.equal(done.code,0,done.out);const {result}=done.results;assert.deepEqual([result.state,result.selected,result.trials.length,result.trials_planned,result.fold_predictions],['partial',null,2,4,null]);return within(planned.trials.slice(0,2).flatMap(item=>item.folds),result.trials.flatMap(item=>item.folds.map(fold=>fold.value)),'folds');},
 async 'a final test that PyPlot has not opened'(){refused(await execute(replayOf(selected),whole(first),{settings:{RUN_FINAL_TEST:true}}),/The original analysis had no final test/);const done=await execute(replayOf(selected),whole(first));return matchesReference(done,{final:false});},
 async 'other data is refused'(){
  const made=replayOf(evaluated),change=edit=>{const lines=structuredClone(whole(first));edit(lines);return lines;},at=whole(first).findIndex((line,index)=>index>5&&line[7]==='yes'&&line[5]!==null&&line[1]!==null);
  for(const [edit,pattern] of [[lines=>{lines[at][1]+=1e-9;},/at least one value/],[lines=>{lines[at][5]=null;},/at least one value/],[lines=>{lines[at][4]='Line 77';},/at least one value/],[lines=>{lines[at][0]='H-other';},/at least one value/],[lines=>{const [one]=lines.splice(at,1);lines.push(one);},/at least one value/],[lines=>{lines.pop();},/had 500 rows, and this file has 499/],[lines=>{lines[0][1]='Carbon';},/do not match the header/]])refused(await execute(made,change(edit)),pattern);
 },
 async 'missing file, sheet and packages'(){
  const made=replayOf(evaluated);refused(await execute(made,whole(first),{settings:{DATA_PATH:'nowhere.csv'}}),/no file at DATA_PATH/);refused(await execute(made,whole(first),{format:'excel',settings:{SHEET_NAME:'Other'}}),/not in this workbook. It has: Notes, Tests/);
  const swap=(from,to)=>({...made,files:made.files.map(file=>({...file,text:file.text.replace(from,to)}))});
  refused(await execute(swap('"plotly": "7.3.0"','"not-a-package": "1.0"'),whole(first)),/not installed: not-a-package. Run: python -m pip install -r requirements.txt/);refused(await execute(swap('"numpy": "2.4.6"','"numpy": "2.0.0"'),whole(first)),/An exact replay needs the versions/);
 },
 /** The same numbers, written with decimal commas and semicolons. */
 async 'a file with decimal commas'(){const lines=whole(first).map((line,index)=>index?line.map(value=>typeof value==='number'?String(value).replace('.',','):value):line);return matchesReference(await execute(replayOf(evaluated),lines,{delimiter:';',settings:{CSV_DELIMITER:';',NUMBER_FORMAT:'eu',RUN_FINAL_TEST:true}}));},
 /** Other answers in the held-back rows change nothing that is shown before the final test. */
 async 'held-back answers stay unseen'(){
  const made=exportPython({...first.base,config:first.prepared.config,rules:first.rules,filtered:true}),settings={HIDDEN_ROWS_REMOVED:true},lines=visible(first),one=await execute(made,lines,{settings}),other=structuredClone(lines);for(const place of one.results.split.test)other[one.results.used[place]+1][5]+=1000;
  const two=await execute(made,other,{settings});assert.equal(two.code,0,two.out);assert.deepEqual(two.results,one.results);assert.deepEqual(two.charts,one.charts);
 },
 /** Awkward names stay names, and two columns with one name are told apart. */
 async 'awkward names'(){
  const ask=service(),names=['"); raise SystemExit("x','a\\nb\n# %% c','x','x','{evil}\u2028é😀','<b>y</b>'],rows=Array.from({length:60},(_,row)=>[row%7+.5,(row*3)%11,row%5,(row*row)%13,'L'+row%3,row%7*2+(row*3)%11-(row*row)%13]),sheet=await ask('register',{input:{name:'n',source:{kind:'manual'},columns:names.map((name,index)=>({name,type:index===4?'text':'number'})),rows}}),ids=sheet.columns.map(column=>column.id);
  const config=configFor(fixture,{source:{datasetId:sheet.id,version:1},id:{strength:ids[5]}},plain=>({...plain,roles:{...plain.roles,target:ids[5],group:null,predictors:[0,1,3].map(index=>({columnId:ids[index],as:'numeric'})).concat({columnId:ids[4],as:'category'})},split:{...plain.split,method:'random',rowsAreIndependent:true}}));
  const made=exportPython({features,runtime:RUNTIME,columns:sheet.columns,graph:GRAPH,config}),answers=[];for(const [format,notebook] of [['csv',false],['excel',true]]){const done=await execute(made,[names,...rows],{format,notebook});assert.equal(done.code,0,done.out);answers.push(done.results);}
  // The same columns under names that are all different must give the same scores, so the right "x" was used.
  const clear=names.map((_,index)=>'column '+index),same=await execute(exportPython({features,runtime:RUNTIME,columns:sheet.columns.map((column,index)=>({...column,name:clear[index]})),graph:GRAPH,config}),[clear,...rows]);assert.equal(same.code,0,same.out);assert.deepEqual(same.results.result.trials,answers[0].result.trials);
  assert.deepEqual(answers[0].split,answers[1].split);const {split}=await ask('mlData',{action:'prepare',config});assert.deepEqual(answers[0].split.test,[...split.holdout.test]);
 },
 /** The same rows, repeats and split as PyPlot for every way of splitting. */
 async 'rows and splits like PyPlot'(){
  const day=index=>new Date(Date.UTC(2026,0,1+index)).toISOString().slice(0,10),rows=Array.from({length:240},(_,row)=>{const heat=(row*7)%40;return ['H'+heat,day(Math.floor(row/3)),row%17===3?null:Math.sin(row)*5,row%29===5?null:'C'+row%4,row%31===9?null:row%23===4?'<0.5':Math.cos(row)+heat/10,'S'+(row%90),`2026-02-${String(row%27+1).padStart(2,'0')}T0${row%10}:30${row%2?'Z':'-06:00'}`];});
  const ask=service(),sheet=await ask('register',{input:{name:'d',source:{kind:'manual'},columns:['heat','day','x','kind','y','sample','moment'].map((name,index)=>({name,type:['text','date','number','text','number','text','datetime'][index]})),rows}}),[heat,date,x,kind,y,sample,moment]=sheet.columns.map(column=>column.id),{columns,validationPolicy}=await ask('metadata',{datasetId:sheet.id,version:1});
  const cases=[['random',{},null],['random',{},{mode:'keep-together',keep:null}],['random',{},{mode:'remove',keep:'last'}],['grouped',{group:heat},null],['grouped',{group:heat},{mode:'keep-together',keep:null}],['ordered',{time:date},null,3],['ordered',{time:moment},{mode:'remove',keep:'latest'}],['ordered',{time:date},{mode:'remove',keep:'earliest'},1.5],['grouped-ordered',{group:sample,time:date},{mode:'report',keep:null}]];
  let compared=0,refusals=0;for(const [method,more,rule,gapDays=0] of cases)for(const seed of [1,4242]){
   const config=configFor(fixture,{source:{datasetId:sheet.id,version:1},id:{strength:y}},plain=>({...plain,roles:{...plain.roles,target:y,predictors:[{columnId:x,as:'numeric'},{columnId:kind,as:'category'}],group:null,time:null,identifiers:more.group===sample?[]:[sample],...more},policies:{...plain.policies,censored:'exclude-row'},split:{...plain.split,method,seed,gapDays,folds:3,testPercent:25,rowsAreIndependent:method==='random'}}));
   const rules=rule&&{kind:'ml-row-rules',schemaVersion:1,duplicates:{keys:[sample],blanks:'differ',...rule}},label=JSON.stringify([method,rule,gapDays,seed]);let mine,why=null;
   try{const {confirm}=await ask('mlData',{action:'check',config,...(rules?{rules}:{})});mine=await ask('mlData',{action:'prepare',config,...(rules?{rules}:{}),...(confirm?{confirm}:{})});}catch(error){why=error.message;}
   const done=await execute(exportPython({features,runtime:RUNTIME,columns,validationPolicy,graph:GRAPH,config,rules}),[columns.map(column=>column.name),...rows]);
   if(why){assert.notEqual(done.code,0,label+why);assert.doesNotMatch(done.out,/Traceback/);refusals++;continue;}
   assert.equal(done.code,0,label+done.out);const {split,left_out,used:kept}=done.results,plain=item=>[...item];assert.deepEqual(split,{train:plain(mine.split.holdout.train),test:plain(mine.split.holdout.test),folds:mine.split.folds.map(fold=>({train:plain(fold.train),check:plain(fold.check)}))},label);
   assert.deepEqual(left_out,Object.fromEntries(mine.report.excluded.map(item=>[item.reason,item.count])),label);assert.equal(kept.length,mine.projection.rowCount);compared++;
  }
  assert.ok(compared>=14,`${compared} splits compared`);return `${compared} the same, ${refusals} refused by both`;
 },
 /** Every cell is judged as in PyPlot, for each kind of column and many worksheet settings. */
 async 'cells like PyPlot'(){
  const words=['0','-0','3','3.0','+4','.5','5.','1e3','1E-3','1e400','1e-400','9007199254740993','1e16','123456789012345678','0.12345678901234567','0.1','007','-01.5','1,234','1.234','1 234','1.234,5','1,234.5','12,34','abc','NaN','Infinity',' 5','5 ',' ','  ','<0.5','<=2',' <1','< 3','>9','\u22647','\u2265 8','<','<x','ND','nd',' ND ','NA','na','true','TRUE','yes','No','1','2026-12-31','2026-02-30','31/12/2026','12/31/2026','05/06/2026','2026-12-31T08:30Z','2026-12-31T08:30:15.25-06:00','2026-12-31T08:30','2026-12-31T25:00Z','é','😀','a"b\\c','0x10','1_000','\u0661','1e5','12e-1'];
  const settings=[{},{whitespaceIsMissing:true,missingTokens:['NA'],nonDetectTokens:['ND'],detectionLimit:.25},{missingTokens:['na'],nonDetectTokens:['nd'],ignoreCase:true,trimTokens:true,numericLocale:'en',dateFormat:'dmy',booleanWords:true},{numericLocale:'eu',dateFormat:'mdy',booleanBinary:true,recognizeCensoring:false},{numericLocale:'space',missingTokens:['0','3']}];
  const uses={number:['number','category','group','key'],integer:['number','category','group','key'],text:['category','group','key'],boolean:['category','group','key'],date:['time','key'],datetime:['time','key']},cases=[],expected=[];
  for(const policy of settings)for(const [type,kinds] of Object.entries(uses))for(const levels of type==='text'?[undefined,['abc','ND','<0.5']]:[undefined]){
   // The worksheet holds numbers as numbers. A text that can be read as one is a number in the file too.
   const numeric=['number','integer'].includes(type),stored=words.map(word=>numeric&&/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(word)?Number(word):word);
   for(const as of kinds)for(const [index,raw] of stored.entries()){
    if(numeric&&typeof raw==='number'&&(!Number.isFinite(raw)||type==='integer'&&!Number.isSafeInteger(raw)))continue;
    const registry=new DatasetRegistry();let sheet;try{sheet=registry.register({name:'s',source:{kind:'manual'},columns:[{name:'v',type,...(levels?{levels}:{})}],rows:[[raw]],validationPolicy:policy});}catch{continue;}
    const dataset=registry.get(sheet.id,1),{state,value}=columnReader({dataset,reader:datasetReader(dataset),columnId:dataset.columns[0].id,as}).read(0);
    // As Excel gives it, and as it is written in a CSV file.
    const word=words[index],zero=Object.is(raw,-0),forms=typeof raw!=='number'?[raw]:[...(zero?[]:[raw]),...(!zero&&interpretNumber(word).state==='valid'&&!/^[+-]?0\d/.test(word)?[word]:[])];
    for(const form of forms){cases.push([form,{type,levels:levels??null,policy:{...normalizeValidationPolicy(policy)}},as]);expected.push([state,value===null?null:typeof value==='number'?value+0:value]);}
   }
  }
  const folder=join(work,'cells');await mkdir(folder);await writeFile(join(folder,'cases.json'),JSON.stringify(cases));await writeFile(join(folder,'read.py'),`import json,math,re\nfrom datetime import date,datetime,time\nfrom decimal import Decimal\nfrom pathlib import Path\nNUMBER_FORMAT = "plain"\n${READ.slice(0,READ.indexOf('def read_column'))}\nprint(json.dumps([list(judge_cell(value,column,use)) for value,column,use in json.load(open("cases.json",encoding="utf-8"))]))\n`);
  const {code,out}=run(folder,python,['read.py']);assert.equal(code,0,out);const actual=JSON.parse(out),wrong=cases.flatMap((item,index)=>JSON.stringify(actual[index])===JSON.stringify(expected[index])||actual[index][0]===expected[index][0]&&typeof expected[index][1]==='number'&&actual[index][1]===expected[index][1]?[]:[[item[0],item[1].type,item[2],JSON.stringify(item[1].policy).slice(0,60),expected[index],actual[index]]]);
  assert.deepEqual(wrong.slice(0,12),[],`${wrong.length} of ${cases.length} differ`);assert.ok(cases.length>1000);return cases.length;
 }
};
const failed=[],only=option('only');
for(const [name,check] of Object.entries(checks)){
 if(only&&!name.includes(only)||!notebookPython&&/notebook|draft|awkward/.test(name))continue;
 const begin=Date.now();try{report.checks[name]=await check()??true;console.log(`${name}: passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${report.checks[name]===true?'':report.checks[name]}`);}catch(error){failed.push(name);report.checks[name]=error.message;console.error(`${name}: FAILED ${error.message.slice(0,3000)}`);}
}
if(option('out'))await writeFile(option('out'),JSON.stringify({schemaVersion:1,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),...report,failed},null,1)+'\n');
if(!process.argv.includes('--keep'))await rm(work,{recursive:true,force:true});else console.log(work);
if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every Python check passed.');
