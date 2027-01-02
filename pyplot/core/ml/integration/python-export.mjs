// Makes complete Python files from an ML configuration: a script, a notebook, the package list and a short guide. It only writes text. Nothing is
// trained, scored or sent anywhere, and neither the ML worker nor a trained model is needed. Both formats come from the same sections.
import {inLightColors} from '../../page-colors.mjs';
import {quantileAppearanceStyle} from '../../quantile-dashboard-appearance.mjs';
import {createSha256} from '../../sha256.mjs';
import {normalizeValidationPolicy} from '../../validation-policy.mjs';
import {canonical,contract,dictionary,fingerprint,flag,hash,header,id,integer,list,nullable,number,oneOf,record,refuse,sourceId,text} from '../contracts/base.mjs';
import {configHash,readMLConfig,readSource,stepsOf} from '../contracts/config.mjs';
import {matchRowRules} from '../contracts/projection.mjs';
import {identityColumns,READABLE} from '../data/source-identity.mjs';
import {DEFAULT_CHART_VIEW,readMLChartView} from '../persistence/chart-view.mjs';
import {readSavedExperiment} from '../persistence/saved-experiment.mjs';
import {chartStates,exportedCharts} from './charts.mjs';
import {chartBody,expression,helperCode,libraryName,literal,setting,takenNames} from './python-code.mjs';
import * as PYTHON from './python-source.mjs';
import {zipFiles} from './zip-files.mjs';

/** The versions that the exported files were run with. The first five are the same as in the browser. */
export const ENVIRONMENT=Object.freeze({python:'3.14',packages:Object.freeze({'numpy':'2.4.6','scipy':'1.18.0','scikit-learn':'1.8.0','joblib':'1.5.3','threadpoolctl':'3.6.0',
 'pandas':'3.1.2','python-dateutil':'4.0.0','tzdata':'2026.6','plotly':'7.3.0','narwhals':'2.31.0','packaging':'26.4','openpyxl':'3.1.5','et-xmlfile':'2.0.0'}),
 /** Only for running the notebook. */
 notebook:Object.freeze({'ipykernel':'7.4.0','nbclient':'0.11.0','nbformat':'5.11.1'})});
/** How far a repeated score may be from the recorded one, relative to its size. */
export const TOLERANCE=1e-6;
const FOLDER='pyplot-ml-analysis',LABELS={replay:'Original Analysis (exact replay)',template:'Reusable Analysis Template',planned:'Planned Analysis (untrained template)'};

const plainColumn=record({header:value=>typeof value==='string'&&value.length<=4096?value:refuse('invalid','A column name is not text'),same_header:integer(1),occurrence:integer(0),type:oneOf(READABLE),
 /** The time zone in which PyPlot reads a date-time that names none, such as a date cell of Excel. */
 timezone:nullable(text(64)),
 levels:nullable(list((value,at)=>typeof value==='number'?number()(value,at):typeof value==='string'?value:refuse('invalid',`${at} is not a level`),{max:1000})),policy:value=>normalizeValidationPolicy(value)});
const key=(value,at)=>/^c\d{1,3}$/.test(value)?value:refuse('invalid',`${at} is not a column`),any=value=>value;
const rowText=(value,at)=>typeof value==='string'&&/^[A-Za-z0-9+/]*={0,2}$/.test(value)?value:refuse('invalid',`${at} must be packed rows`),score=nullable(number());
/**
 * Everything that a file needs, as plain data: `ml-python-export`, version 1. It holds no worksheet value and no prediction. `rows` says which rows
 * were used and held back, by their place; it is there only for an exact replay that the person asked for.
 */
export const readPythonExport=contract('ml-python-export',{1:record({...header('ml-python-export',1),mode:oneOf(['replay','template']),label:oneOf(Object.values(LABELS)),config:hash,
 task:oneOf(['regression']),model:id,state:oneOf(['selected','partial']),packages:dictionary(text(20),{max:20}),filtered:flag,
 columns:dictionary(plainColumn,{max:200}),
 roles:record({target:key,predictors:list(record({key,as:oneOf(['numeric','category'])}),{min:1,max:100}),group:nullable(key),time:nullable(key)}),
 identity_order:list(key,{max:200,unique:true}),filter_order:list(record({key,stored:oneOf(['text','values'])}),{max:200}),
 policies:record({missingTarget:any,missingRole:any,invalidPredictor:any,censored:any}),
 repeats:nullable(record({mode:any,keys:list(key,{min:1,max:20}),blanks:any,keep:any})),
 split:record({method:oneOf(['random','grouped','ordered','grouped-ordered']),test_percent:integer(10,50),folds:integer(2,10),seed:integer(0,0xffffffff),gap_days:number(0)}),
 measure:record({id,better:oneOf(['lower','higher'])}),final_measures:list(id,{min:1,max:40,unique:true}),
 candidates:list(dictionary(dictionary(any,{max:30}),{max:70}),{min:1,max:100}),trials_planned:integer(1,100),tolerance:number(0,1),
 rows:nullable(record({count:integer(1),used:rowText,hidden:rowText,excluded:dictionary(integer(1),{max:20}),repeats:nullable(any),digest:hash,lists:hash,train:rowText,test:rowText,folds:list(record({train:rowText,check:rowText}),{min:2,max:10})})),
 recorded:nullable(record({trials:list(record({folds:list(score,{min:2,max:10}),mean:score}),{min:1,max:100}),selected:nullable(integer(0,99)),final_test:nullable(dictionary(score,{max:20}))})),
 charts:list(record({id,needs:list(id,{max:10}),look:any}),{max:60})})});

const readIdentity=contract('ml-source-identity',{1:record({...header('ml-source-identity',1),source:readSource,config:hash,rules:hash,projection:hash,rowIds:hash,filter:nullable(hash),rowCount:integer(1),used:rowText,hidden:rowText,
 excluded:list(record({reason:text(40),count:integer(1)}),{max:20}),repeats:nullable(record({sets:integer(0),rows:integer(0),removed:integer(0)})),columns:list(sourceId,{min:2,max:400,unique:true}),
 filterColumns:list(record({columnId:sourceId,stored:oneOf(['text','values','unclear'])}),{max:400}),digest:hash})});
/** Ties the row lists in a file together, so that one of them cannot be changed by itself. Python works it out in the same way. */
const rowsHash=rows=>{const sha=createSha256();sha.update(new TextEncoder().encode([rows.count,rows.used,rows.hidden,rows.train,rows.test,...rows.folds.flatMap(fold=>[fold.train,fold.check])].join('|')));return sha.hex();};
/** The look of one chart, resolved now, in light colours like every other file that leaves PyPlot. */
function lookOf(title,graph,view,chartId){
 const {traces:[line,points],layout}=inLightColors(()=>quantileAppearanceStyle(graph,view.appearance??undefined,[{mode:'lines',line:{}},{mode:'markers',marker:{}}],view.panels[chartId]??undefined));
 const {customTheme:_,presetId:_id,...panel}=view.panels[chartId]??{};
 return JSON.parse(JSON.stringify({title,layout,line:line.line,marker:points.marker,panel}));
}
/** What stands in the way of a Python file, by name. An empty list means that the whole analysis can be written. Nothing is left out to make it fit. */
export function pythonProblems({features,config,columns,rules=null,runtime,rows,blanks=null}){
 const problems=[...features.recipeMode(config,{rows,blanks,encodedColumns:null},{runtime}).local],add=message=>problems.push({code:'PYTHON_UNSUPPORTED',step:null,message}),known=new Map(columns.map(column=>[column.id,column])),{roles}=config;
 if(config.task!=='regression')add('Python files for classes are not ready yet');
 if(config.pipeline.targetTransform&&!features.python.steps.has(config.pipeline.targetTransform.method))add(`A changed target cannot be written as Python yet: ${config.pipeline.targetTransform.method}`);
 if(roles.weight!==null)add('Row weights cannot be written as Python yet');
 for(const step of stepsOf(config))if(!features.python.steps.has(step.method))problems.push({code:'PYTHON_UNSUPPORTED',step:step.id,message:`This step has no Python version: ${step.method}`});
 if(!features.python.measures.has(config.measure))add(`This measure has no Python version: ${config.measure}`);
 if(config.search.mode!=='fixed'&&!Object.hasOwn(features.python.candidates.get(config.pipeline.model.method)??{},config.search.mode))add(`A ${config.search.mode} search of this model cannot be written as Python`);
 const used=[roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,...(rules?.duplicates?.keys??[])].filter(Boolean);
 for(const columnId of new Set(used)){
  const column=known.get(columnId);
  if(!column)add('A chosen column is no longer in the worksheet');
  else if(!READABLE.includes(column.type))add(`A column of the type "${column.type}" cannot be read by the Python file`);
 }
 return problems;
}
const NO_RULES={kind:'ml-row-rules',schemaVersion:1,duplicates:null};
const need=(condition,message)=>{if(!condition)refuse('state',message);};
/**
 * The saved run, for an exact replay. `identity` is what the worksheet worker says about the worksheet version of the run (mlData, identify). Every
 * part of it must be what the saved run was made with. Without it nobody can say whether a file is the same data, so there is no exact replay.
 */
function replayParts({config,rules,experiment,identity:given,shareRows},columns){
 need(experiment,'Only a finished or stopped run can be repeated exactly. Export a template');
 need(shareRows===true,'An exact replay holds which rows were used, hidden and held back. Agree to that first, or export a template');
 need(given,'An exact replay needs the worksheet of the original analysis, to know what it has to be compared with. Open that worksheet version again, or export a template');
 const identity=readIdentity(given),{result,split,data}=experiment,packages=result.runtime.packages,same=(a,b)=>canonical(a)===canonical(b);
 if(!same(identity.source,config.source)||identity.config!==result.config||identity.rules!==fingerprint(rules)||identity.projection!==result.projection||identity.rowIds!==data.rowIds||identity.filter!==data.filter||
  identity.rowCount!==data.sourceRowCount||identity.used!==data.used||!same(identity.excluded,data.excluded)||!same(identity.repeats,data.repeats))refuse('mismatch','This is not the data of the original analysis. Export a template');
 const odd=identity.columns.map(id=>columns.find(column=>column.id===id)).find(column=>!column||!READABLE.includes(column.type));
 need(!odd,'The filter of the worksheet uses a column that the Python file cannot read, so it cannot tell whether the data is the same. Export a template');
 need(identity.filterColumns.every(item=>item.stored!=='unclear'&&identity.columns.includes(item.columnId)),'The filter of the worksheet uses a column with cells that look the same in a file but are not the same for the filter, such as the number 5 and the text "5". So nobody can tell whether a file is the same data. Export a template');
 for(const name of ['numpy','scipy','scikit-learn'])need(packages[name]===ENVIRONMENT.packages[name],`This run was made with ${name} ${packages[name]}, and the Python files are tested with ${ENVIRONMENT.packages[name]}. Export a template`);
 const rows={count:data.sourceRowCount,used:data.used,hidden:identity.hidden,train:split.train,test:split.test,folds:split.folds.map(({train,check})=>({train,check}))};
 return {identity,rows:{...rows,excluded:Object.fromEntries(data.excluded.map(item=>[item.reason,item.count])),repeats:data.repeats&&{...data.repeats},digest:identity.digest,lists:rowsHash(rows)},
  recorded:{trials:result.trials.map(({folds,mean})=>({folds:folds.map(item=>item.value),mean:mean.value})),selected:result.selected===null?null:result.trials.findIndex(item=>item.id===result.selected),
   final_test:result.finalTest&&Object.fromEntries(result.finalTest.scores.map(item=>[item.measure,item.score.value]))}};
}
/**
 * The checked description of one export. `mode` is "replay" for exactly the saved run, or "template" for new data or an untrained draft.
 * `columns` and `validationPolicy` come from the worksheet's metadata, in worksheet order.
 */
export function describePython({features,runtime,mode='template',config:given,experiment:saved=null,columns,validationPolicy,rules=null,filtered=false,view:shownAs,graph,identity=null,shareRows=false,rows=null}){
 const experiment=saved&&readSavedExperiment(saved),config=readMLConfig(experiment?.config??given),view=readMLChartView(shownAs??DEFAULT_CHART_VIEW),rowRules=matchRowRules(experiment?.rules??rules,config);
 if(experiment&&given&&configHash(readMLConfig(given))!==experiment.result.config)refuse('mismatch','This run was made with another configuration');
 const problems=pythonProblems({features,config,columns,rules:rowRules,runtime,rows:rows??experiment?.data.sourceRowCount??1});
 if(problems.length)refuse('state',`This analysis cannot be written as Python. ${[...new Set(problems.map(item=>item.message))].join('. ')}`);
 const {roles,split,pipeline,search}=config,replay=mode==='replay'?replayParts({config,rules:rowRules??NO_RULES,experiment,identity,shareRows},columns):null,needed=[...new Set([...identityColumns(config,rowRules,null),...(replay?.identity.columns??[])])],keys=new Map(needed.map((columnId,index)=>[columnId,'c'+index]));
 const described=Object.fromEntries(needed.map(columnId=>{
  const column=columns.find(item=>item.id===columnId),same=columns.filter(item=>item.name===column.name);
  return [keys.get(columnId),{header:column.name,same_header:same.length,occurrence:same.indexOf(column),type:column.type,timezone:column.type==='datetime'?column.temporal?.timezone??'UTC':null,levels:column.levels?[...column.levels]:null,policy:{...normalizeValidationPolicy(column.validationPolicy??validationPolicy??{})}}];
 }));
 const partial=replay!==null&&experiment.result.state==='partial';
 const candidates=replay?experiment.result.trials.map(item=>item.settings):search.mode==='fixed'?[{}]:features.python.candidates.get(pipeline.model.method)[search.mode](config);
 if(!replay&&candidates.length!==search.candidates)refuse('invalid','The number of combinations is not the one that was asked for');
 const measure=features.python.better.get(config.measure),states=chartStates(features.charts,{config}),{included,left}=exportedCharts(states,view,features),task=config.task;
 return {left,description:readPythonExport({kind:'ml-python-export',schemaVersion:1,mode,label:LABELS[mode==='replay'?'replay':experiment?'template':'planned'],config:configHash(config),task,model:pipeline.model.method,state:partial?'partial':'selected',
  packages:{...ENVIRONMENT.packages},filtered:replay?false:experiment?experiment.data.filter!==null:filtered===true,columns:described,
  roles:{target:keys.get(roles.target),predictors:roles.predictors.map(item=>({key:keys.get(item.columnId),as:item.as})),group:roles.group===null?null:keys.get(roles.group),time:roles.time===null?null:keys.get(roles.time)},
  identity_order:replay?replay.identity.columns.map(columnId=>keys.get(columnId)):[],filter_order:replay?replay.identity.filterColumns.map(item=>({key:keys.get(item.columnId),stored:item.stored})):[],policies:{...config.policies},
  repeats:rowRules?.duplicates?{...rowRules.duplicates,keys:rowRules.duplicates.keys.map(item=>keys.get(item))}:null,
  split:{method:split.method,test_percent:split.testPercent,folds:split.folds,seed:split.seed,gap_days:split.gapDays},measure:{id:config.measure,better:measure},
  final_measures:replay?.recorded.final_test?Object.keys(replay.recorded.final_test):features.python.measuresFor(task),candidates:JSON.parse(JSON.stringify(candidates)),trials_planned:search.candidates,tolerance:TOLERANCE,
  rows:replay?.rows??null,recorded:replay?.recorded??null,charts:included.map(({entry,title})=>({id:entry.id,needs:[...entry.needs],look:lookOf(title,graph,view,entry.id)}))}),config};
}
/**
 * Scores with a function of a slice. It gets copies, so whatever it does to them, the saved predictions and the other scores stay as they are.
 */
const APART=`def scored_on_copies(score_of):
    """The function gets copies. Whatever it does to them, the predictions and the other scores stay as they are."""
    def score_copies(actual, predicted):
        return score_of(actual.copy(), predicted.copy())
    return score_copies`;
/** Every name in the shared code and in the code around the model. Nothing that a slice brings is written under one of them. */
const TAKEN=takenNames([...Object.values(PYTHON),APART,'build_model feature_names settings numeric category columns model NUMERIC CATEGORY MEASURES CHARTS STEPS np pd go']);
/** The function that builds the untrained model, with every setting that the person chose. */
function modelCode(features,config,description){
 const imports=new Map([['Pipeline','sklearn.pipeline'],['ColumnTransformer','sklearn.compose']]),{pipeline}=config,write=item=>expression(item,imports,TAKEN);
 const tree=(step,more={})=>features.python.steps.get(step.method)({...more,
  /** A tuned setting is read from the combination that is being tried. */
  setting:name=>Object.hasOwn(step.tune,name)?setting(step.id,name):step.settings[name],
  fixed(name){if(Object.hasOwn(step.tune,name))refuse('state',`The setting "${name}" cannot be tuned in a Python file`);return step.settings[name];}}),make=step=>write(tree(step));
 const steps=items=>`[${items.map((step,index)=>`(${literal('step_'+(index+1))}, ${make(step)})`).join(', ')}]`,lanes=['numeric','category'].filter(lane=>config.roles.predictors.some(item=>item.as===lane)),model=tree(pipeline.model),unread=model.readsPredictors===false;
 // A model that looks at no predictor gets none, as in the browser. So nothing is prepared for it, and no column can stop it or be called a feature of it.
 const lines=[...(unread?[]:lanes).map(lane=>`    ${lane} = ${pipeline[lane].length?`Pipeline(${steps(pipeline[lane])})`:'"passthrough"'}`),
  `    columns = ColumnTransformer([${lanes.map(lane=>`("${lane}", ${unread?'"drop"':lane}, ${lane.toUpperCase()})`).join(', ')}], sparse_threshold=1.0)`,
  `    return Pipeline([("columns", columns), ${pipeline.features.map((step,index)=>`(${literal('feature_'+(index+1))}, ${make(step)}), `).join('')}("model", ${pipeline.targetTransform?write(tree(pipeline.targetTransform,{model})):write(model)})])`];
 const names=[...new Set([config.measure,...description.final_measures])],own=name=>features.python.measures.get(name).use==='helper',scoring=names.map(name=>`    ${literal(name)}: ${own(name)?`scored_on_copies(${write(features.python.measures.get(name))})`:write(features.python.measures.get(name))},`),helpers=helperCode(features.python.helpers,[...imports].filter(item=>item[1]==='helper').map(item=>item[0].slice('helper_'.length)),imports,TAKEN),byLibrary=new Map();
 if(names.some(own))helpers.push(APART);
 for(const [name,from] of imports){const written=libraryName(name,TAKEN);if(from!=='helper')byLibrary.set(from,[...(byLibrary.get(from)??[]),written===name?name:`${name} as ${written}`].sort());}
 const head=[...byLibrary].sort((a,b)=>a[0]<b[0]?-1:1).map(([from,items])=>`from ${from} import ${items.join(', ')}`);
 return `${[head.join('\n'),...helpers].filter(Boolean).join('\n\n\n')}\n\n\ndef build_model(settings):\n    """The untrained model. "settings" holds the values that are being tried."""\n${lines.join('\n')}\n\n\ndef feature_names(model):\n    try:\n        return [str(name) for name in model[:-1].get_feature_names_out()]\n    except Exception:\n        return []\n\n\nMEASURES = {\n${scoring.join('\n')}\n}\n`;
}
function settingsCode({mode,filtered,...rest}){
 const first=`COMPLETED = []  # Running this cell starts a new run. Nothing of the run before it is used again.

# The file with your data: a CSV file or an Excel workbook with the whole worksheet, and its column names in one row.
# CSV:   DATA_PATH = "strength.csv"
# Excel: DATA_PATH = "strength.xlsx"  and, if it is not the first sheet, SHEET_NAME = "Tests"
DATA_PATH = "worksheet.csv"
INPUT_FORMAT = "auto"  # "auto", "csv" or "excel"
SHEET_NAME = None
CSV_DELIMITER = ","
CSV_ENCODING = "utf-8-sig"
NUMBER_FORMAT = "plain"  # 1234.5 is "plain". Use "en" for 1,234.5, "eu" for 1.234,5 and "space" for 1 234,5
HEADER_ROW = 1
OUTPUT_DIR = "ml-output"

# The held-back rows stay unused until you change this to True. Do that once, after you have chosen the model by its fold scores.
# PyPlot does not learn about a final test that is run here.
RUN_FINAL_TEST = False
${mode==='replay'?'\n# An exact replay needs the package versions in requirements.txt.\nALLOW_OTHER_VERSIONS = False\n':'\nALLOW_OTHER_VERSIONS = True\n'}${filtered?'\n# The worksheet had a filter. Save only the rows that were shown, and then change this to True.\nHIDDEN_ROWS_REMOVED = False\n':'\nHIDDEN_ROWS_REMOVED = True\n'}`;
 const {kind:_,schemaVersion:_v,config,columns,...plain}=rest,usual=normalizeValidationPolicy({}),short=policy=>Object.fromEntries(Object.entries(policy).filter(([name,value])=>JSON.stringify(value)!==JSON.stringify(usual[name])));
 const data=JSON.parse(JSON.stringify({mode,filtered,recipe:config,...plain,columns:Object.fromEntries(Object.entries(columns).map(([name,column])=>[name,{...column,policy:short(column.policy)}]))}));
 return `${first}\n# The analysis as it was set up in PyPlot. ${mode==='replay'?'Changing it makes this another analysis.':'You can change it for your own data.'}\nANALYSIS = ${literal(data)}\n\n${PYTHON.WATCH}COMPLETED = ["Settings"]\n`;
}
const end=title=>`\nend_step(${literal(title)})\n`;
/** The sections of the analysis, in the order in which they run. Both file formats are made from this one list. Each one
 * may start only after the ones before it have finished in the same run, so a notebook cannot go on with something that is left from another run. */
function sections(features,config,description){
 const replay=description.mode==='replay';
 // Two IDs may differ only in a sign that Python does not allow in a name. The place at the end keeps every name different.
 const named=description.charts.map(({id:chartId},index)=>[chartId,`chart_${chartId.replace(/[.-]/g,'_')}_${index+1}`]),charts=named.map(([chartId,name])=>`def ${name}(run):\n${chartBody(features.python.charts.get(chartId))}\n`),table=named.map(([chartId,name])=>`    ${literal(chartId)}: ${name},`);
 return [
  ['Settings','Change only this part. The rest runs from top to bottom.',settingsCode(description)],
  ['Packages','Checks the installed versions. Nothing is installed or downloaded.',PYTHON.CHECK],
  ['Read the data','Finds the columns by name and judges every cell by the rules of the worksheet.',PYTHON.READ],
  ['Choose the rows',description.mode==='replay'?'Checks that the file is the same data, chooses the rows again, and compares them with the original analysis.':'Leaves out rows by the chosen rules and counts them. No value is filled in here.',PYTHON.ROWS],
  ['Final test and folds','Rows that belong together stay on one side. The held-back rows are set apart here.',PYTHON.SPLIT],
  ['The model','Every step is fitted again inside each fold.',modelCode(features,config,description)],
  ['Compare the combinations',replay?'Repeats the recorded combinations, and stops here unless every score and the chosen one are the same.':'Chooses by the fold scores alone.',replay?PYTHON.TRAIN+'\n\n'+PYTHON.VERIFY:PYTHON.TRAIN],
  ['Final test','Runs only if RUN_FINAL_TEST is True.',PYTHON.FINAL],
  ['Charts','The chosen charts, in the chosen order and look.',PYTHON.CHARTS_START+'\n\n'+(charts.length?charts.join('\n\n')+'\n\n':'')+`CHARTS = {${table.length?'\n'+table.join('\n')+'\n':''}}\n`],
  ['Save the results','Writes the numbers and charts into OUTPUT_DIR. They hold predictions for your rows, so keep them as safe as your data.',PYTHON.FINISH]
 ].map(([title,about,code],index,all)=>({title,about,code:index===0?code:index===1?`STEPS = ${literal(all.map(item=>item[0]))}\n${code}${end(title)}`:`begin_step(${literal(title)})\n\n${code}${end(title)}`}));
}
const lock=packages=>Object.entries(packages).map(([name,version])=>`${name}==${version}`).join('\n')+'\n';
function guide(description,left,changed){
 const replay=description.mode==='replay';
 return `# ${description.label}

Made with PyPlot ML Studio. It runs on your own computer and needs neither PyPlot nor the internet.

## Run it

Use Python ${ENVIRONMENT.python}. In this folder:

    python -m venv .venv
    .venv/bin/python -m pip install -r requirements.txt

On Windows, write \`.venv\\Scripts\\python\` instead of \`.venv/bin/python\`.

1. Open \`analysis.py\` or \`analysis.ipynb\` and set \`DATA_PATH\` at the top to your CSV or Excel file. For Excel, set \`SHEET_NAME\` if it is not the first sheet.
2. Script: \`.venv/bin/python analysis.py\`
3. Notebook: also install \`requirements-notebook.txt\`, open the notebook in VS Code or Jupyter, choose this environment, and run all cells. After a change of the settings or the data file, run all cells again. A cell whose earlier steps have not finished in the same run stops and removes the saved results.

The results are saved in the folder \`ml-output\`: \`results.json\`, and each chart as a web page and as numbers, in files that start with \`chart-\`. Each run first removes the results of the run before it.

## The data

Use one file with the whole worksheet: the column names in one row and every worksheet row below it, in the same order. Dates are written as 2026-12-31, and a date with a time as 2026-12-31T08:30Z. Date cells of Excel work too. A date with a time that names no time zone is read in the time zone that the column has in PyPlot.
${replay?'This file compares every row and every column that the analysis or its filter used, and stops if anything is different. Hidden and left-out rows must be in the file too. In a column of the filter, each cell must be written as it is in the worksheet, also if two words both mean that the value is missing.':description.filtered?'The worksheet had a filter, which the file cannot repeat. Save only the rows that were shown.':'If the worksheet was changed in PyPlot after it was imported, use the changed data.'}

## What to expect

${replay?`- It repeats the recorded combinations with the recorded rows, and compares every fold score, every average and the chosen combination before it goes on. They must agree within ${description.tolerance} of their size. If they do not, it stops and saves no results.
- A recorded final test is compared only if you run it. The last line says what was compared.
- It holds which rows were used, hidden and held back, by their place in the worksheet, and the recorded scores. It holds the names and settings of the columns, and no cell of your data.`:`- It trains new models on the data that you give it, with its own split. The numbers are not those of an analysis in PyPlot, even with the same settings.
- With the same data, settings and seed, it makes the same split as PyPlot.
- It holds the names and settings of the columns, such as their listed levels, and no cell of your data.`}
${changed?'- The model learns a changed target. Predictions and scores are turned back into the unit of the worksheet.\n':''}- The final test does not run until you set \`RUN_FINAL_TEST = True\`. Do that once. PyPlot does not learn about it, and its record of final tests does not change.
- The charts use the chosen theme and are drawn with Plotly for Python. Small differences in spacing and fonts are possible.
${left.length?`\n## Charts that are not in these files\n\n${left.map(item=>`- ${item.id}: ${item.reason}`).join('\n')}\n`:''}`;
}
/**
 * Writes all files. Returns {mode, label, files, zip, left}: each file as {name, type, text}, the same files as one ZIP, and the charts that are not in them.
 */
export function exportPython(input){
 const {description,config,left}=describePython(input),{features}=input,parts=sections(features,config,description),title=description.label;
 const script=`# ${title}\n# Made with PyPlot ML Studio. See README.md for how to run it.\n\n${parts.map(({title:name,about,code})=>`# %% ${name}\n# ${about}\n${code}`).join('\n')}`;
 const lines=value=>value.trimEnd().split(/(?<=\n)/),cell=(kind,index,source)=>({cell_type:kind,id:`${kind}-${index}`,metadata:{},...(kind==='code'?{execution_count:null,outputs:[]}:{}),source:lines(source)});
 const notebook={cells:[cell('markdown',0,`# ${title}\n\nMade with PyPlot ML Studio. Set \`DATA_PATH\` in the first cell, then run all cells.`),...parts.flatMap(({title:name,about,code},index)=>[cell('markdown',index+1,`## ${name}\n\n${about}`),cell('code',index+1,code)])],
  metadata:{kernelspec:{display_name:'Python 3',language:'python',name:'python3'},language_info:{name:'python',version:ENVIRONMENT.python}},nbformat:4,nbformat_minor:5};
 const files=[{name:'analysis.py',type:'text/x-python',text:script},{name:'analysis.ipynb',type:'application/x-ipynb+json',text:JSON.stringify(notebook,null,1)+'\n'},{name:'requirements.txt',type:'text/plain',text:lock(ENVIRONMENT.packages)},
  {name:'requirements-notebook.txt',type:'text/plain',text:'-r requirements.txt\n'+lock(ENVIRONMENT.notebook)},{name:'README.md',type:'text/markdown',text:guide(description,left,config.pipeline.targetTransform!==null)}];
 return Object.freeze({mode:description.mode,label:title,files:Object.freeze(files.map(Object.freeze)),zip:zipFiles(files,FOLDER),left:Object.freeze(left)});
}
/**
 * The download for the rest of ML Studio. Access is checked before the files are made and again before they are handed over, and the account must
 * still be the same one.
 */
export function createPythonDownload({features,runtime,authorize,getOwner}){
 return async input=>{
  const owner=getOwner(),denied=()=>refuse('state','You no longer have access to this project');
  if(!owner)denied();
  const allowed=await authorize();if(!allowed()||getOwner()!==owner)denied();
  const made=exportPython({...input,features,runtime});
  if(!allowed()||getOwner()!==owner)denied();
  return made;
 };
}
