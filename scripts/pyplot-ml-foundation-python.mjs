// Runs the exported Python files for real, in a clean Python with the exact packages and without a network, and compares every number.
//   node scripts/pyplot-ml-foundation-python.mjs --python PYTHON [--notebook PYTHON] [--online] [--out FILE]
// Both Pythons must have the packages of requirements.txt; the notebook one also those of requirements-notebook.txt.
// `--requirements FOLDER` only writes those two files.
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdir,mkdtemp,readdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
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
import {read as readWorkbook,discover} from '../pyplot/core/ingest/xlsx-adapter.mjs';
import {createTyping} from '../pyplot/core/ingest/typing.mjs';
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
async function world(edit=input=>input,key=null,filter=undefined){
 const ask=service(),input=await edit(buildWorksheet(fixture).input),sheet=await enterWorksheet(ask,input,filter),config=configFor(fixture,sheet,plain=>{if(key)plain.roles.identifiers.push(sheet.id[key]);}),rules=rulesFor(sheet.id,'remove',key?{keys:[sheet.id.heat,sheet.id.sample,sheet.id[key]]}:{}),{confirm}=await ask('mlData',{action:'check',config,rules}),made=await ask('mlData',{action:'prepare',config,rules,confirm}),{columns,validationPolicy}=await ask('metadata',sheet.source);
 return {ask,input,sheet,identity:await ask('mlData',{action:'identify',config,rules}),prepared:{config,...made},base:{features,runtime:RUNTIME,columns,validationPolicy,graph:GRAPH},rules};
}
const first=await world(),all={kind:'ml-chart-view',schemaVersion:1,choice:'custom',charts:['probe-alpha','probe-final-agreement','probe-agreement','probe-residuals','probe-fold-scores'],appearance:{presetId:'projector-dark'},panels:{'probe-alpha':{title:'Penalty <chosen>',xScale:'log',lineColor:'#112233',xMin:.05},'probe-residuals':{yScale:'reversed',yLabel:'Difference'}}};
const evaluated=await referenceRun(first.prepared,planned),selected=await referenceRun(first.prepared,planned,'selected'),partial=await referenceRun(first.prepared,planned,'partial'),replayOf=(experiment,rest={})=>exportPython({...first.base,mode:'replay',experiment,identity:first.identity,shareRows:true,view:all,...rest});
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
/** Saves lines as a real workbook, by a program that is not PyPlot. {datetime}, {time} and {duration} become native cells of Excel. */
async function makeWorkbook(folder,lines,epoch='1900'){
 await writeFile(join(folder,'cells.json'),JSON.stringify(lines));
 await writeFile(join(folder,'book.py'),`import json,sys,openpyxl
from datetime import datetime,time,timedelta
from openpyxl.utils.datetime import CALENDAR_MAC_1904
def cell(value):
    if not isinstance(value,dict): return value
    (kind,text),=value.items()
    return {"datetime":datetime.fromisoformat,"time":time.fromisoformat,"duration":lambda hours:timedelta(hours=hours)}[kind](text)
book=openpyxl.Workbook()
if ${epoch==='1904'?'True':'False'}: book.epoch=CALENDAR_MAC_1904
book.active.title="Notes"
sheet=book.create_sheet("Tests")
for line in json.load(open("cells.json",encoding="utf-8")): sheet.append([cell(value) for value in line])
book.save("data.xlsx")
`);
 const {code,out}=run(folder,python,['book.py']);assert.equal(code,0,out);
}
/** Reads that workbook with the importer of PyPlot itself. */
async function importWorkbook(path,columns){
 const blob=new Blob([await readFile(path)]),found=await discover(blob),location=found.locations.find(item=>item.kind==='worksheet'&&item.sheet.name==='Tests');let typing;const rows=[];
 await readWorkbook(blob,{location,hasHeaders:true},{onStart:({dateSystem})=>{typing=createTyping({columns},{dateSystem});},onRow:cells=>{rows.push(typing.row(cells,rows.length+1));}});
 return {rows,invalid:typing.invalidCount,reasons:typing.report().examples.map(item=>item.reason)};
}
let count=0;
/** Unpacks an export beside a data file, changes only the settings that a person would change, and runs the script or the notebook. */
async function execute(made,lines,{format='csv',notebook=false,settings={},delimiter=',',stale=false,keepGoing=false,epoch='1900'}={}){
 const folder=join(work,'case-'+ ++count);await mkdir(folder);if(stale){await mkdir(join(folder,'ml-output'));for(const name of ['results.json','chart-probe-alpha.json','chart-probe-alpha.html','mine.txt'])await writeFile(join(folder,'ml-output',name),'{"charts":[],"stale":true}');}
 const data=format==='csv'?'data.csv':'data.xlsx';
 if(format==='csv')await writeFile(join(folder,data),csvOf(lines,delimiter));
 else{await makeWorkbook(folder,lines,epoch);settings={SHEET_NAME:'Tests',...settings};}
 const edit=text=>Object.entries({DATA_PATH:data,...settings}).reduce((value,[name,setting])=>{const pattern=new RegExp('^'+name+' = .*$','m');assert.match(value,pattern,name);return value.replace(pattern,()=>`${name} = ${typeof setting==='boolean'?setting?'True':'False':JSON.stringify(setting)}`);},text);
 for(const {name,text} of made.files){
  if(name!=='analysis.ipynb'){await writeFile(join(folder,name),name==='analysis.py'?edit(text):text);continue;}
  const book=JSON.parse(text);assert.ok(book.cells.every(cell=>cell.cell_type!=='code'||cell.outputs.length===0&&cell.execution_count===null));const cell=book.cells.find(item=>item.cell_type==='code');cell.source=edit(cell.source.join('')).split(/(?<=\n)/);await writeFile(join(folder,name),JSON.stringify(book));
 }
 const answer=notebook?run(folder,notebookPython,['-c',`import nbformat,nbclient,sys
from jupyter_client import AsyncKernelManager
book=nbformat.read("analysis.ipynb",4)
nbformat.validate(book)
kernel=AsyncKernelManager(kernel_name="python3",transport="ipc",connection_file="k.json",ip="k")
try: nbclient.NotebookClient(book,timeout=200,km=kernel,startup_timeout=60,allow_errors=${keepGoing?'True':'False'}).execute()
except nbclient.exceptions.CellExecutionError: pass
found=[out for cell in book.cells if cell.cell_type=="code" for out in cell.outputs]
print("".join(out.get("text","") for out in found))
# Only what the reader sees: an unplanned error shows its type, as the script would show a traceback.
errors=[out for out in found if out.output_type=="error"]
for out in errors: print(out.evalue if out.ename=="DataProblem" else "Traceback "+out.ename+": "+out.evalue)
sys.exit(1 if errors else 0)`]):run(folder,python,['analysis.py']);
 const results=await readFile(join(folder,'ml-output','results.json'),'utf8').then(JSON.parse,()=>null),charts={};
 for(const id of results?.charts??[])charts[id]=JSON.parse(await readFile(join(folder,'ml-output',`chart-${id}.json`),'utf8'));
 return {...answer,results,charts,folder,saved:(await readdir(join(folder,'ml-output')).catch(()=>[])).sort()};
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
  const page=await readFile(join(folder,'ml-output',`chart-${id}.html`),'utf8'),{layout,traces}=chartFigure(chart,{title:states.find(item=>item.id===id).title,graph:GRAPH,appearance:all.appearance,panel:all.panels[id]??null});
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
const swapText=(made,from,to)=>({...made,files:made.files.map(file=>{if(!/^analysis/.test(file.name))return file;const book=file.name.endsWith('.ipynb'),quoted=value=>book?JSON.stringify(value).slice(1,-1):value;assert.ok(file.text.includes(quoted(from)),from);return {...file,text:file.text.replace(quoted(from),()=>quoted(to))};})});
const BOTH=[{format:'csv',notebook:false},{format:'excel',notebook:true}],nothingSaved=(answer,pattern)=>{refused(answer,pattern);assert.deepEqual(answer.saved.filter(name=>name!=='mine.txt'),[]);assert.doesNotMatch(answer.out,/Traceback/);};
/** The test charts with others in their place. */
const withCharts=bodies=>{const manifest=structuredClone(PROBE_LOCAL.manifest),model=manifest.charts.find(item=>item.entry.id==='probe-alpha');for(const id of Object.keys(bodies))manifest.charts.push({...structuredClone(model),entry:{...structuredClone(model.entry),id}});return createFeatures([{...PROBE_LOCAL,manifest,charts:{...PROBE_LOCAL.charts,...Object.fromEntries(Object.keys(bodies).map(id=>[id,PROBE_LOCAL.charts['probe-alpha']]))},python:{...PROBE_LOCAL.python,charts:{...PROBE_LOCAL.python.charts,...bodies}}}]);};
/**
 * Runs the cells of one notebook in one kernel, as a person would. Each move is {files} (name: text, or null to remove it), {code} (a line of the person's
 * own), {change} (edits of the first cell), {edit} (edits of another one, [place, old, new]) or {run} (places of cells). Returns what each {run} did: its errors by cell, the saved files and what is left in memory.
 */
let moved=0;
async function kernel(made,data,moves){
 moved+=moves.filter(move=>move.run).length;
 const folder=join(work,'kernel-'+ ++count);await mkdir(folder);const book=JSON.parse(made.files.find(file=>file.name==='analysis.ipynb').text),cell=book.cells.find(item=>item.cell_type==='code');
 cell.source=[cell.source.join('').replace(/^DATA_PATH = .*$/m,`DATA_PATH = "${data}"`)];await writeFile(join(folder,'analysis.ipynb'),JSON.stringify(book));await writeFile(join(folder,'moves.json'),JSON.stringify(moves));
 await writeFile(join(folder,'drive.py'),`import json,os,shutil,nbformat
from nbclient import NotebookClient
from jupyter_client import AsyncKernelManager
book=nbformat.read("analysis.ipynb",4)
cells=[(place,cell) for place,cell in enumerate(book.cells) if cell.cell_type=="code"]
first=cells[0][1].source
book.cells.append(nbformat.v4.new_code_cell(""))
client=NotebookClient(book,timeout=200,startup_timeout=60,allow_errors=True,km=AsyncKernelManager(kernel_name="python3",transport="ipc",connection_file="k.json",ip="k"))
def own(code):
    book.cells[-1].source=code
    client.execute_cell(book.cells[-1],len(book.cells)-1)
    return book.cells[-1].outputs
done=[]
with client.setup_kernel():
    for move in json.load(open("moves.json",encoding="utf-8")):
        for name,source in move.get("files",{}).items():
            if source is None: os.remove(name)
            else: shutil.copy(source,name)
        if "code" in move: own(move["code"])
        if "change" in move:
            text=first
            for old,new in move["change"]:
                assert old in text,old
                text=text.replace(old,new)
            cells[0][1].source=text
        for number,old,new in move.get("edit",[]):
            assert old in cells[number][1].source,old
            cells[number][1].source=cells[number][1].source.replace(old,new)
        if "run" in move:
            errors,said={},""
            for number in move["run"]:
                place,cell=cells[number]
                client.execute_cell(cell,place)
                for out in cell.outputs:
                    said+=out.get("text","") if out.output_type=="stream" and out.name=="stdout" else ""
                    if out.output_type=="error": errors[number]=("" if out.ename=="DataProblem" else "Traceback "+out.ename+": ")+out.evalue
            left=json.loads(own('import json\\nprint(json.dumps(sorted(name for names in MADE.values() for name in names if name in globals())) if "MADE" in globals() else "[]")')[0]["text"])
            saved=sorted(os.listdir("ml-output")) if os.path.isdir("ml-output") else []
            done.append({"errors":errors,"said":said,"saved":saved,"left":left,"results":json.load(open("ml-output/results.json",encoding="utf-8")) if "results.json" in saved else None})
json.dump(done,open("done.json","w"))
`);
 for(const [name,lines] of Object.entries(made.data))if(name.endsWith('.csv'))await writeFile(join(folder,name),csvOf(lines));else{await makeWorkbook(folder,lines);await rename(join(folder,'data.xlsx'),join(folder,name));}
 const {code,out}=run(folder,notebookPython,['drive.py']);assert.equal(code,0,out);return JSON.parse(await readFile(join(folder,'done.json'),'utf8'));
}
const checks={
 /** A filter compares what is stored. Cells that mean the same but are written in another way can show other rows, so they are other data. */
 async 'ML06-P4-07 cells of the filter'(){
  const keep=(...items)=>({values:{mode:'keep',items}}),policy={missingTokens:['NA','N/A','-999'],whitespaceIsMissing:true,booleanWords:true},four=[{format:'csv',notebook:false},{format:'csv',notebook:true},{format:'excel',notebook:false},{format:'excel',notebook:true}],excel=four.slice(2);
  const make=(type,shown,hidden,filter,rows=()=>{})=>world(input=>{input.columns[7].type=type;input.validationPolicy=policy;for(const row of input.rows)row[7]=row[7]==='yes'?shown:hidden;rows(input.rows);return input;},null,filter);
  const cases=[['text','NA','no',keep('NA'),['N/A',null],four],['text',' ','no',keep(' '),['  '],[four[0],four[3]]],['datetime','2026-01-01T00:00:00Z','2026-02-02T00:00:00Z',keep('2026-01-01T00:00:00Z'),['2026-01-01T00:00:00+00:00'],[four[0],four[3]]],['boolean','yes','no',keep('yes'),['true'],[four[0],four[3]]],['number',-999,1,keep(-999),[null,'NA'],[four[0],four[3]]],['text','NA','no',{condition:{operator:'equals',value:'NA'}},['N/A'],[four[0],four[3]]],
   // The kind of a cell counts where the file knows it.
   ['text','5','1',keep('5'),[5],excel],['number',5,1,keep(5),['5'],excel],['boolean',true,false,keep(true),['true'],excel]];
  let refusals=0;
  for(const [type,shown,hidden,filter,others,ways] of cases){
   const own=await make(type,shown,hidden,filter),made=exportPython({...own.base,view:all,mode:'replay',experiment:await referenceRun(own.prepared,planned),identity:own.identity,shareRows:true}),lines=whole(own),away=lines.findIndex((line,index)=>index&&line[7]===hidden),label=JSON.stringify([type,shown]);
   for(const how of ways){
    matchesReference(await execute(made,lines,{...how,settings:{RUN_FINAL_TEST:true}}));
    for(const other of others)for(const at of [1,away]){const changed=structuredClone(lines);changed[at][7]=other;const answer=await execute(made,changed,{...how,stale:true,settings:{RUN_FINAL_TEST:true}});nothingSaved(answer,/in a column of the filter also how a cell is written/);assert.doesNotMatch(answer.out,/Combination 1|final test:/i,label);refusals++;}
   }
  }
  // Blank and empty text are one choice in the filter. What a file cannot show has no exact replay.
  const blank=await make('text',null,'no',keep(null)),made=exportPython({...blank.base,mode:'replay',experiment:await referenceRun(blank.prepared,planned),identity:blank.identity,shareRows:true});
  for(const how of four)matchesReference(await execute(made,whole(blank).map(line=>line.map((value,index)=>index===7&&value===null&&how.format==='excel'?'':value)),how),{final:false});
  const unclear=await make('number',5,1,keep(5,'5'),rows=>{rows[0][7]='5';});assert.throws(()=>exportPython({...unclear.base,mode:'replay',experiment:evaluated,identity:unclear.identity,shareRows:true}));
  return refusals+' changes refused';
 },
 /** One kernel, as in Jupyter: what an earlier run left in memory or on disk is never used again. */
 async 'ML06-P4-08 cells run again in one notebook'(){
  const all10=[0,1,2,3,4,5,6,7,8,9],again=/Run all cells again from the top/,lines=whole(first),bad=structuredClone(lines);bad[1][5]+=1;const score=evaluated.result.trials[0].folds[0].value;
  const clean=step=>{assert.deepEqual(step.errors,{});matchesReference({code:0,out:'',results:step.results});assert.match(step.said,/All recorded scores were repeated, also those of the final test/);};
  // From `from` on, every cell refuses, nothing is saved and nothing is left in memory.
  const stopped=(step,from,why,cells=all10)=>{const wrong=cells.filter(cell=>cell>=from);assert.deepEqual(Object.keys(step.errors).map(Number),wrong);assert.match(step.errors[wrong[0]],why);for(const cell of wrong.slice(1))assert.match(step.errors[cell],again);assert.ok(!/Traceback/.test(Object.values(step.errors).join()));assert.deepEqual([step.saved,step.results],[[],null]);assert.ok(!step.left.some(name=>['USED','TARGET','TABLE','SPLIT','TRIALS','GUESSES','RESULT','FINAL_MODEL','guess','CHARTS','SNAPSHOT','FIGURES'].includes(name)),step.left.join());assert.doesNotMatch(step.said,/Running the final test|Combination|All recorded|Saved in/);};
  for(const type of ['csv','xlsx']){
   const data='data.'+type,good={[data]:'good.'+type},wrong={[data]:'bad.'+type},made={...replayOf(evaluated),data:{['good.'+type]:lines,['bad.'+type]:bad}},on=[['RUN_FINAL_TEST = False','RUN_FINAL_TEST = True'],...(type==='xlsx'?[['SHEET_NAME = None','SHEET_NAME = "Tests"']]:[])];
   const moves=[{files:good,change:on,run:all10},{files:wrong,run:all10},...[9,8,7,6,5,4].map(cell=>({run:[cell]})),{run:[7,8,9]},{files:good,run:all10},{files:{[data]:null},run:all10},{files:good,run:all10},{change:[...on,[String(score),String(score+.01)]],run:all10},{run:[7,8,9]},{change:on,run:all10}];
   const [one,changed,...rest]=await kernel(made,data,moves);clean(one);stopped(changed,3,/not the data of the original analysis/);const singles=rest.splice(0,6);for(const [index,step] of singles.entries())stopped(step,0,again,[9-index]);
   const [several,good2,missing,good3,score1,score2,last]=rest;stopped(several,0,again,[7,8,9]);clean(good2);stopped(missing,2,/no file at DATA_PATH/);clean(good3);
   assert.match(score1.errors[6],/fold scores do NOT match/);assert.deepEqual(Object.keys(score1.errors),['6','7','8','9']);for(const step of [score1,score2]){for(const cell of [7,8,9])assert.match(step.errors[cell],again);assert.deepEqual([step.saved,step.results],[[],null]);assert.doesNotMatch(step.said,/Running the final test|All recorded/);}clean(last);assert.deepEqual(last.results,one.results);
  }
  // Settings or a file that changed after they were read, cells out of order, and a first cell that fails.
  const made={...replayOf(evaluated),data:{'good.csv':lines,'bad.csv':bad}},good={'data.csv':'good.csv'},on=[['RUN_FINAL_TEST = False','RUN_FINAL_TEST = True']],fresh={files:good,change:on,run:all10};
  const steps=await kernel(made,'data.csv',[{files:good,run:[0,1,2,9]},fresh,{change:[],run:[0]},{run:[7]},fresh,{code:'RUN_FINAL_TEST = False',run:[7,8,9]},fresh,{code:'DATA_PATH = "bad.csv"',run:[9]},fresh,{files:{'data.csv':'bad.csv'},run:[9]},fresh,{files:{'data.csv':'bad.csv'},run:[7,8,9]},fresh,{run:[4,9]},fresh,{change:[['HEADER_ROW = 1','HEADER_ROW = nothing']],run:[0,1,7,9]},fresh,{run:[7,8,9]},{run:[9]}]);
  const at=(index,pattern,cell)=>{assert.match(steps[index].errors[cell]??'',pattern,`move ${index}: ${JSON.stringify(steps[index].errors)}`);assert.deepEqual([steps[index].saved,steps[index].results],[[],null],'move '+index);assert.doesNotMatch(steps[index].said,/Running the final test|All recorded|Saved in/);};
  at(0,/'Choose the rows' has not finished/,9);for(const index of [1,4,6,8,10,12,14,16,17,18])clean(steps[index]);
  at(3,/'Packages' has not finished/,7);at(5,/settings have changed/,7);at(7,/settings have changed/,9);at(9,/data file has changed/,9);at(11,/data file has changed/,7);at(13,/'The model' has not finished/,9);at(15,/'Settings' has not finished/,1);assert.match(steps[15].errors[9],again);
  // Saving that breaks off in the middle leaves nothing behind, and can be repeated.
  const [,broken,mended]=await kernel(made,'data.csv',[fresh,{code:'import pathlib\nwrite = pathlib.Path.write_text\ndef full(self, *parts, **more):\n    if self.name == "results.json":\n        raise OSError("The disk is full")\n    return write(self, *parts, **more)\npathlib.Path.write_text = full',run:[9]},{code:'pathlib.Path.write_text = write',run:[9]}]);
  assert.match(broken.errors[9],/The disk is full/);assert.deepEqual(broken.saved,[]);clean(mended);
  // A template has the same order of steps.
  const draft={...exportPython({...first.base,config:first.prepared.config,rules:first.rules,filtered:true}),data:{'good.csv':visible(first),'bad.csv':visible(first).slice(0,-9)}},shown=[['HIDDEN_ROWS_REMOVED = False','HIDDEN_ROWS_REMOVED = True']];
  const [a,b,c,d]=await kernel(draft,'data.csv',[{files:good,change:shown,run:all10},{files:{'data.csv':'bad.csv'},run:[7,8,9]},{run:all10},{files:{'data.csv':null},run:all10}]);
  assert.deepEqual([a.errors,c.errors],[{},{}]);assert.notDeepEqual(a.results.used,c.results.used);assert.match(b.errors[7],/data file has changed/);assert.deepEqual([b.saved,d.saved],[[],[]]);assert.match(d.errors[2],/no file/);return moved+' runs';
 },
 /** A cell that Python cannot read never starts, so nothing in it can end the run before it. */
 async 'ML06-P4-09 a cell that Python cannot read'(){
  const all10=[0,1,2,3,4,5,6,7,8,9],lines=whole(first),on=['RUN_FINAL_TEST = False','RUN_FINAL_TEST = True'],before=moved,names=['USED','TARGET','TABLE','SPLIT','TRIALS','RESULT','FINAL_MODEL','guess','CHARTS','SNAPSHOT'];
  // The broken cell says so, every later cell refuses, and nothing is trained, scored, kept or saved.
  const stopped=(step,cell,label)=>{assert.match(step.errors[cell],/Traceback (?:Syntax|Indentation)Error/,label);for(const later of all10.slice(cell+1))assert.match(step.errors[later]??'',/has not finished in this run[^]*Run all cells again from the top/,`${label}: cell ${later}`);assert.deepEqual([step.saved,step.results],[[],null],label);assert.ok(!step.left.some(name=>names.includes(name)),label+step.left.join());assert.doesNotMatch(step.said,cell>5?/All recorded scores|Saved in/:/Running the final test|Combination \d|All recorded|Saved in/,label);};
  for(const type of ['csv','xlsx']){
   const data='data.'+type,path=`DATA_PATH = "${data}"`,sheet=type==='xlsx'?[['SHEET_NAME = None','SHEET_NAME = "Tests"']]:[],good=[on,...sheet],fresh={files:{[data]:'good.'+type},change:good,run:all10},breaks={'an open quote':[path,`DATA_PATH = "${data}`],'an open bracket':['HEADER_ROW = 1','HEADER_ROW = (1'],'a wrong indent':['HEADER_ROW = 1','  HEADER_ROW = 1'],'no value':['HEADER_ROW = 1','HEADER_ROW =']};
   const clean=(step,label)=>{assert.deepEqual(step.errors,{},label);matchesReference({code:0,out:'',results:step.results});assert.match(step.said,/All recorded scores were repeated, also those of the final test/);};
   const list=Object.entries(breaks),made={...replayOf(evaluated),data:{['good.'+type]:lines}},steps=await kernel(made,data,[fresh,...list.flatMap(([,edit])=>[{change:[...good,edit],run:all10},fresh])]);
   clean(steps[0]);for(const [index,[label]] of list.entries()){stopped(steps[1+index*2],0,label);clean(steps[2+index*2],label);}
  }
  const made={...replayOf(evaluated),data:{'good.csv':lines}},files={'data.csv':'good.csv'},broken=[on,['DATA_PATH = "data.csv"','DATA_PATH = "data.csv']],fresh={files,change:[on],run:all10};
  // Only later cells, or only the first cell, after the mistake. And a mistake before the second cell ever ran.
  const some=await kernel(made,'data.csv',[{files,change:[on],run:[0]},{change:broken,run:[0,1,2,3,6,7,9]},fresh,{change:broken,run:[0]},{run:[7,8,9]},{run:[9]},fresh]);
  assert.match(some[1].errors[0],/SyntaxError/);for(const cell of [1,2,3,6,7,9])assert.match(some[1].errors[cell]??'',/has not finished/,'cell '+cell);assert.deepEqual(some[3].saved,[]);assert.ok(!some[3].left.some(name=>names.includes(name)));for(const step of [some[1],some[4],some[5]]){assert.deepEqual(step.saved,[]);assert.doesNotMatch(step.said,/Running the final test|All recorded/);}assert.deepEqual(Object.keys(some[4].errors),['7','8','9']);for(const step of [some[2],some[6]]){assert.deepEqual(step.errors,{});matchesReference({code:0,out:'',results:step.results});}
  // The same for a mistake in any other cell.
  const title=cell=>['','def check_environment():','def read_table():','def choose_rows(','SPLIT = {','def build_model(','TRIALS, GUESSES = [], []','if not RUN_FINAL_TEST:','CHARTS = {','FIGURES, MISSING_CHARTS = {}, {}'][cell],moves=[fresh];for(let cell=1;cell<10;cell++)moves.push({edit:[[cell,title(cell),'(((('+title(cell)]],run:all10},{edit:[[cell,'(((('+title(cell),title(cell)]],run:all10});
  const others=await kernel(made,'data.csv',moves);for(let cell=1;cell<10;cell++){stopped(others[cell*2-1],cell,'cell '+cell);assert.deepEqual(others[cell*2].errors,{});matchesReference({code:0,out:'',results:others[cell*2].results});}
  return moved-before+' runs';
 },
 /** Any change that matters is refused, also in rows that the analysis left out, and nothing is saved. */
 async 'ML06-P4-01 changed data in left-out rows'(){
  const made=replayOf(evaluated),lines=whole(first),find=test=>{const at=lines.findIndex((line,index)=>index&&test(line,index));assert.ok(at>0);return at;},hidden=find(line=>line[7]==='no'),last=lines.findLastIndex(line=>line[7]==='no'),noTarget=find(line=>line[7]==='yes'&&line[5]===null),again=lines.length-1,same=/at least one value, or the order of the rows, is different/;
  const edits={'target of a hidden row':list=>{list[hidden][5]=1;},'predictor of a hidden row':list=>{list[hidden][1]=.51;},'repeat key of a hidden row':list=>{list[hidden][6]+='x';},'target of a row without one':list=>{list[noTarget][5]=500;},'unreadable target of a row without one':list=>{list[noTarget][5]='broken';},'predictor of a row without target':list=>{list[noTarget][1]=.09;},
   'target of a removed repeat':list=>{list[again][5]+=1;},'group of a removed repeat':list=>{list[again][0]+='x';},'filter word of a shown row':list=>{list[1][7]='no';},'filter word of a hidden row':list=>{list[hidden][7]='never';},'order of two hidden rows':list=>{[list[hidden],list[last]]=[list[last],list[hidden]];}};
  for(const [name,edit] of Object.entries(edits)){const other=structuredClone(lines);edit(other);const both=/^target of a hidden|order/.test(name)?BOTH:[BOTH[0]];for(const how of both)nothingSaved(await execute(made,other,{...how,stale:true}),same);}
  // The row lists and the split in the file are tied together, so they cannot be swapped for others.
  const {test,folds}=evaluated.split;nothingSaved(await execute(swapText(made,`"test": "${test}"`,`"test": "${folds[0].check}"`),lines),/rows or the split in this file were changed/);nothingSaved(await execute(swapText(made,`"hidden": "${first.identity.hidden}"`,`"hidden": "${first.identity.used}"`),lines),/rows or the split in this file were changed/);
  nothingSaved(await execute(swapText(made,'"keep": "first"','"keep": "last"'),lines),/rules for rows do not give the rows of the original analysis/);
  // Awkward cells in left-out rows give the same hash in PyPlot and in Python, and one unreadable text is not another.
  const odd=await world(input=>{const rows=input.rows,away=rows.filter(row=>row[7]==='no'),without=rows.filter(row=>row[7]==='yes'&&row[5]===null);away[0][0]='\u00e9\u{1f600}\u2028"\\,\n';away[0][1]=-0;away[0][2]=1e21;away[0][3]=1e-7;away[1][5]='<0.5';away[1][1]=.123456789;away[2][4]=null;without[0][5]='broken';return input;}),own=exportPython({...odd.base,mode:'replay',experiment:await referenceRun(odd.prepared,planned),identity:odd.identity,shareRows:true}),cells=whole(odd);
  for(const how of BOTH){matchesReference(await execute(own,cells,how),{final:false});for(const [from,to] of [['broken','cracked'],['<0.5','<0.6']]){const other=cells.map(line=>line.map(value=>value===from?to:value));nothingSaved(await execute(own,other,how),same);}}
  // A column that had no part in the analysis may change.
  const free=structuredClone(lines);for(const line of free)line.push('note');matchesReference(await execute(made,free),{final:false});return Object.keys(edits).length+' changes refused';
 },
 /** A run that is not the same stops before the held-back rows, saves nothing, and removes what an earlier run saved. */
 async 'ML06-P4-02 scores before the final test'(){
  const made=replayOf(evaluated),lines=whole(first),{result}=evaluated,score=result.trials[0].folds[0].value,mean=result.trials[0].mean.value,final=result.finalTest.scores[0].score.value,wrong=result.trials.findIndex(item=>item.id!==result.selected),settings={RUN_FINAL_TEST:true},at=result.trials.findIndex(item=>item.id===result.selected);
  const cases=[[swapText(made,String(score),String(score+.01)),/fold scores do NOT match[^]*Combination 1, fold 1/],[swapText(made,`"mean": ${mean}`,`"mean": ${mean+.01}`),/Combination 1, average/],[swapText(made,`"selected": ${at}`,`"selected": ${wrong}`),/Another combination was chosen/],[swapText(made,'"trials_planned": 4','"trials_planned": 5'),/number of combinations is different/]];
  for(const [changed,pattern] of cases)for(const how of BOTH)for(const keepGoing of how.notebook?[false,true]:[false]){
   const answer=await execute(changed,lines,{...how,settings,stale:true,keepGoing});if(keepGoing)assert.deepEqual(answer.saved,['mine.txt']);else{nothingSaved(answer,pattern);assert.ok(answer.saved.includes('mine.txt'));}assert.doesNotMatch(answer.out,/Running the final test|Final test:|Every recorded|All recorded/);
  }
  for(const how of BOTH){nothingSaved(await execute(swapText(made,`"rmse": ${final}`,`"rmse": ${final+.01}`),lines,{...how,settings,stale:true}),/final test scores do NOT match[^]*Final test, rmse/);
   const skipped=await execute(made,lines,{...how,stale:true});matchesReference(skipped,{final:false});assert.match(skipped.results.compared,/final test was NOT run here, so its scores were not compared/);if(!how.notebook)assert.match(skipped.out,/was NOT run here/);assert.doesNotMatch(skipped.out,/All recorded scores|Every recorded score was/);}
 },
 /** A chart that changes all that it gets changes nothing else. */
 async 'ML06-P4-03 a chart that changes its numbers'(){
  const evil=`for trial in run["trials"]:
    trial["mean"]["value"] = -1
    trial["settings"]["model"]["alpha"] = 7
    trial["folds"].clear()
run["fold_predictions"]["actual"][0] = 1e9
run["fold_predictions"]["predicted"].reverse()
run["selected"] = "nothing"
run["measure"]["id"] = "wrong"
run["final_test"]["scores"].clear()
run["final_test"]["predictions"]["predicted"][0] = 1e9
`,features=withCharts({'evil-first':evil+'return chart(axis("x"), axis("y"), [series("s", "points", "data", [1], [1])])','evil-crash':evil+'run.clear()\nreturn chart(run["gone"], axis("y"), [])'}),settings={RUN_FINAL_TEST:true},lines=whole(first);
  for(const how of BOTH){
   const clean=await execute(replayOf(evaluated),lines,{...how,settings}),view={...all,charts:['evil-first','evil-crash',...all.charts]},dirty=await execute(replayOf(evaluated,{features,view}),lines,{...how,settings});matchesReference(dirty);
   assert.deepEqual(dirty.results.result,clean.results.result);for(const id of all.charts)assert.deepEqual(dirty.charts[id],clean.charts[id],id);assert.ok(dirty.charts['evil-first']);assert.deepEqual(Object.keys(dirty.results.missing_charts),['evil-crash']);
  }
 },
 async 'ML06-P4-04 chart names that look alike'(){
  const ids=['test-a-b','test-a_b','results'],features=withCharts(Object.fromEntries(ids.map(id=>[id,`return chart(axis("made by ${id}"), axis("y"), [series("s", "points", "data", [1], [1])])`])));
  for(const how of BOTH){const done=await execute(replayOf(evaluated,{features,view:{...all,panels:{},charts:ids}}),whole(first),how);matchesReference(done,{final:false});assert.deepEqual(ids.map(id=>done.charts[id].x.title),ids.map(id=>'made by '+id));}
 },
 /** A real workbook with date cells of Excel, read by the importer of PyPlot and by the Python files. */
 async 'ML06-P4-05 date cells of Excel'(){
  const pad=value=>String(value).padStart(2,'0'),wall=index=>`2026-${pad(index%12+1)}-${pad(index%28+1)}T${pad(4+index%19)}:${pad(index%60)}:${pad(index*7%60)}.${String(index*37%1000).padStart(3,'0')}`;
  for(const [zone,epoch] of [['America/Toronto','1900'],['UTC','1904']]){
   const folder=join(work,`dates-${epoch}`),columns=buildWorksheet(fixture).input.columns;await mkdir(folder);let lines,count=0;
   // The same test has the same time, so the repeats stay repeats. Some times are written as text, with and without a time zone.
   const own=await world(async input=>{
    const numbers=new Map(),number=sample=>{if(!numbers.has(sample))numbers.set(sample,numbers.size);return numbers.get(sample);},time=sample=>{const index=number(sample);return index%9===4?wall(index):index%9===5?wall(index)+'Z':index%50===7?null:{datetime:wall(index)};};
    lines=[[...columns.map(column=>column.name),'tested'],...input.rows.map(row=>[...row,time(row[6])])];count=lines.filter(line=>line.at(-1)?.datetime).length;await makeWorkbook(folder,lines,epoch);
    const typed=[...columns,{name:'tested',type:'datetime',temporal:{timezone:zone}}],{rows,invalid,reasons}=await importWorkbook(join(folder,'data.xlsx'),typed);assert.deepEqual([invalid,reasons],[0,[]]);return {...input,columns:typed,rows};
   },'tested');
   assert.ok(count>350,`${count} date cells`);const experiment=await referenceRun(own.prepared,planned),made=exportPython({...own.base,mode:'replay',experiment,identity:own.identity,shareRows:true});
   for(const notebook of [false,true])matchesReference(await execute(made,lines,{format:'excel',notebook,epoch,settings:{RUN_FINAL_TEST:true}}));
   // One millisecond more in a hidden row is other data.
   const other=structuredClone(lines),at=other.findIndex((line,index)=>index&&line[7]==='no'&&line.at(-1)?.datetime&&!line.at(-1).datetime.endsWith('9'));other[at][8].datetime=other[at][8].datetime.replace(/.$/,digit=>Number(digit)+1);nothingSaved(await execute(made,other,{format:'excel',epoch}),/at least one value/);
  }
  // A date or a date-time column that divides the rows in time order, and the cells that PyPlot refuses: never left out quietly.
  const names=['x','y','note','day','moment'],types=['number','number','text','date','datetime'],columns=names.map((name,index)=>({name,type:types[index],...(name==='moment'?{temporal:{timezone:'America/Toronto'}}:{})})),rows=Array.from({length:90},(_,row)=>[row%7+.5,Math.sin(row),'n'+row%3,{datetime:`2026-0${row%9+1}-1${row%7}T00:00:00`},{datetime:wall(row*5%90)}]),lines=[names,...rows];
  const folder=join(work,'dates-order');await mkdir(folder);await makeWorkbook(folder,lines);const typed=await importWorkbook(join(folder,'data.xlsx'),columns);assert.equal(typed.invalid,0);const ask=service(),sheet=await ask('register',{input:{name:'o',source:{kind:'manual'},columns,rows:typed.rows}}),[x,y,,day,moment]=sheet.columns.map(column=>column.id);let made;
  for(const time of [day,moment]){
   const config=configFor(fixture,{source:{datasetId:sheet.id,version:1},id:{strength:y}},plain=>({...plain,roles:{...plain.roles,target:y,predictors:[{columnId:x,as:'numeric'}],group:null,time,identifiers:[]},pipeline:{...plain.pipeline,category:[]},split:{...plain.split,method:'ordered',folds:3,gapDays:1}})),{confirm}=await ask('mlData',{action:'check',config}),mine=await ask('mlData',{action:'prepare',config,...(confirm?{confirm}:{})});
   made=exportPython({features,runtime:RUNTIME,columns:sheet.columns,graph:GRAPH,config});
   for(const notebook of [false,true]){const done=await execute(made,lines,{format:'excel',notebook});assert.equal(done.code,0,done.out);assert.deepEqual([done.results.used.length,done.results.left_out],[90,{}]);assert.deepEqual(done.results.split.test,[...mine.split.holdout.test]);assert.deepEqual(done.results.split.folds.map(fold=>fold.check),mine.split.folds.map(fold=>[...fold.check]));}
  }
  const all5=exportPython({features,runtime:RUNTIME,columns:sheet.columns,graph:GRAPH,config:configFor(fixture,{source:{datasetId:sheet.id,version:1},id:{strength:y}},plain=>({...plain,roles:{...plain.roles,target:y,predictors:[{columnId:x,as:'numeric'},{columnId:sheet.columns[2].id,as:'category'}],group:null,time:moment,identifiers:[day]},split:{...plain.split,method:'ordered',folds:3}})),rules:{kind:'ml-row-rules',schemaVersion:1,duplicates:{mode:'report',keys:[day,moment],blanks:'differ',keep:null}}});
  const bad=[[4,{datetime:'2026-11-01T01:30:00'},/skip or repeat this time/],[4,{datetime:'2026-03-08T02:30:00'},/skip or repeat this time/],[4,'2026-03-08T02:30:00',/skip or repeat this time/],[4,{time:'08:30:00'},/a time of day or a duration/],[4,{duration:30},/a time of day or a duration/],[4,46000.5,/a plain number in a date column/],[3,{datetime:'2026-05-05T10:00:00'},/a date with a time in a column that holds only dates/],[3,46000,/a plain number in a date column/],[0,{datetime:'2026-05-05T00:00:00'},/a date cell of Excel in a column of the type number/],[2,{datetime:'2026-05-05T00:00:00'},/a date cell of Excel in a column of the type text/]];
  for(const [index,[place,cell,pattern]] of bad.entries()){
   const other=structuredClone(lines);other[12][place]=cell;const own=join(work,'dates-bad-'+index);await mkdir(own);await makeWorkbook(own,other);assert.ok((await importWorkbook(join(own,'data.xlsx'),columns)).invalid===1,`PyPlot takes ${JSON.stringify(cell)}`);
   const answer=await execute(all5,other,{format:'excel',notebook:index%4===0});nothingSaved(answer,pattern);assert.match(answer.out,/Line 13/);
  }
  const early=structuredClone(lines);early[12][3]={datetime:'1900-02-10T00:00:00'};nothingSaved(await execute(all5,early,{format:'excel'}),/before 1 March 1900 differently/);
  const fine=await execute(all5,lines,{format:'excel'});assert.equal(fine.code,0,fine.out);return bad.length+1+' kinds of cells refused';
 },
 async 'exact replay, script and CSV'(){const made=replayOf(evaluated),done=await execute(made,whole(first),{settings:{RUN_FINAL_TEST:true}}),most=matchesReference(done);assert.match(done.out,/The data is the same as in the original analysis[^]*Every recorded fold score and average, and the chosen combination, were repeated[^]*All recorded scores were repeated, also those of the final test/);await chartsMatch(done,evaluated);return most;},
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
 if(only&&!name.includes(only)||!notebookPython&&/notebook|draft|awkward|ML06-P4/.test(name))continue;
 const begin=Date.now();try{report.checks[name]=await check()??true;console.log(`${name}: passed (${((Date.now()-begin)/1000).toFixed(1)} s) ${report.checks[name]===true?'':report.checks[name]}`);}catch(error){failed.push(name);report.checks[name]=error.message;console.error(`${name}: FAILED ${error.message.slice(0,3000)}`);}
}
if(option('out'))await writeFile(option('out'),JSON.stringify({schemaVersion:1,commit:process.env.PYPLOT_PR_HEAD_SHA||null,finishedAt:new Date().toISOString(),...report,failed},null,1)+'\n');
if(!process.argv.includes('--keep'))await rm(work,{recursive:true,force:true});else console.log(work);
if(failed.length){console.error('Failed: '+failed.join(', '));process.exitCode=1;}else console.log('Every Python check passed.');
