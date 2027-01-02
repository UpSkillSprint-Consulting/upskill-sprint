// The one list of what ML Studio can do. Each slice contributes a feature: methods, measures, splits, searches, charts and presets, each with its
// proof for every way of running it. The builder, the ML worker and the Python export all get their part of this list, so there is no second one.
import {contract,header,id,integer,list,nullable,oneOf,record,refuse,text} from '../contracts/base.mjs';
import {checkCapabilities,readMLCapabilities,settingProblem} from '../contracts/capabilities.mjs';
import {LANES,readMLConfig,SPLIT_METHODS,stepsOf,TASKS} from '../contracts/config.mjs';
import {MAX_CHARTS} from '../persistence/chart-view.mjs';
import {listChart,readChartEntry} from './charts.mjs';

/** In the browser, as a .py file, and as an .ipynb file. Each is proved by itself. */
export const WAYS=Object.freeze(['browser','script','notebook']);
export const MODES=Object.freeze({'browser-and-local':'Browser + Local','local-only':'Local only','not-qualified':'Not qualified'});
const readProof=(value,at)=>{
 const proof=record({evidence:nullable(text(300)),reason:nullable(text(300))})(value,at);
 return (proof.evidence===null)!==(proof.reason===null)?proof:refuse('invalid',`${at} needs either its evidence or the reason why there is none`);
};
const readModes=record(Object.fromEntries(WAYS.map(way=>[way,readProof])));
/** What the proofs add up to. Without both kinds of Python file nothing may be switched on, also when it runs in the browser. */
export function modeOf(modes){
 if(modes.script.evidence===null||modes.notebook.evidence===null)return 'not-qualified';
 return modes.browser.evidence===null?'local-only':'browser-and-local';
}
/** Reads capability entries with the reader of the contract. The names below only complete the record around them. */
const RUNTIME={id:'check',version:'1.0',packages:{},assets:'0'.repeat(64)};
const METHOD={id:'check',version:1,lane:'model',tasks:['regression'],settings:{},blanks:'refuses',encodes:false,sparse:{accepts:false,gives:'same',denseSetting:null},weights:false,probabilities:false,internalSplit:'none',explain:'none',limits:{rows:1,encodedCells:1},evidence:'check'};
const MEASURE={id:'check',task:'regression',better:'lower',probabilities:false,weights:false};
const capabilities=(runtime,{methods=[METHOD],measures=[MEASURE],splits=[]})=>readMLCapabilities({kind:'ml-capabilities',schemaVersion:1,runtime,splits,methods,measures});
const readMethod=(value,at)=>{
 if(value===null||typeof value!=='object'||Object.hasOwn(value,'evidence'))refuse('invalid',`${at} takes its evidence from its modes`);
 const {evidence:_,...method}=capabilities(RUNTIME,{methods:[{...value,evidence:'check'}]}).methods[0];return Object.freeze(method);
};
const readMethodEntry=(value,at)=>{
 const entry=record({method:readMethod,
  /** Other ranges and size limits when it runs as a Python file, or null for the same ones. */
  local:nullable(local=>local),modes:readModes})(value,at);
 if(entry.local===null)return entry;
 const local=record({settings:item=>item,limits:item=>item})(entry.local,`${at}.local`),names=item=>Object.keys(item).sort().join(),other=readMethod({...entry.method,...local},at);
 if(names(other.settings)!==names(entry.method.settings)||Object.entries(other.settings).some(([key,setting])=>setting.type!==entry.method.settings[key].type||settingProblem(setting,entry.method.settings[key].initial)))refuse('invalid',`${at} has other settings as a Python file`);
 return Object.freeze({...entry,local:Object.freeze({settings:other.settings,limits:other.limits})});
};
const readMeasure=value=>capabilities(RUNTIME,{measures:[value]}).measures[0];
/** A complete, ordinary recipe for one variant. The reader of the configuration checks it, with made-up columns around it. */
const readRecipe=task=>(value,at)=>{
 const {pipeline,search}=record({pipeline:item=>item,search:item=>item})(value,at);
 const config=readMLConfig({kind:'ml-config',schemaVersion:1,analysisId:'preset',revision:1,source:{datasetId:'preset',version:1},task,
  roles:{target:'target',predictors:[{columnId:'x',as:'numeric'}],group:null,time:null,weight:null,identifiers:[],excluded:[]},
  policies:{missingTarget:'reject',missingRole:'reject',invalidPredictor:'reject',censored:'reject'},split:{method:'random',testPercent:20,folds:2,seed:0,gapDays:0,rowsAreIndependent:true},pipeline,measure:'preset',search,budget:{seconds:60}});
 return Object.freeze({pipeline:config.pipeline,search:config.search});
};
const readPreset=(value,at)=>{
 const task=oneOf(TASKS)(value?.task,`${at}.task`);
 return record({id,version:integer(1,1000),name:text(120),description:text(500),task:oneOf(TASKS),
  /** The first one is the default. The others are offered as a choice, never put in its place. */
  variants:list(record({id,name:text(120),recipe:readRecipe(task)}),{min:1,max:10})})(value,at);
};
export const readMLFeature=contract('ml-feature',{1:record({
 ...header('ml-feature',1),id,version:integer(1,1000),package:text(20),
 methods:list(readMethodEntry,{max:100}),measures:list(record({measure:readMeasure,modes:readModes}),{max:40}),
 splits:list(record({split:oneOf(Object.keys(SPLIT_METHODS)),modes:readModes}),{max:5}),searches:list(record({search:oneOf(['fixed','random','grid']),modes:readModes}),{max:3}),
 charts:list(record({entry:readChartEntry,modes:readModes}),{max:MAX_CHARTS}),presets:list(readPreset,{max:40})
})});
const KINDS={methods:['A method',item=>item.method.id],measures:['A measure',item=>item.measure.id],splits:['A split',item=>item.split],searches:['A search',item=>item.search],charts:['A chart',item=>item.entry.id],presets:['A preset',item=>item.id]};

const PYTHON_PARTS={steps:'methods',measures:'measures',candidates:'methods',charts:'charts'};
/**
 * Joins the features of all slices. `parts` is a list of {manifest, charts, python}, where `charts` has one function for each chart in the manifest.
 * `python` is how the same things are written in a Python file, each by its name in the manifest:
 * - steps: ({setting, fixed}) => a tree of library calls. A target transform also gets `model`, the tree of the model, and gives the tree around it. - measures: the library function that scores (actual, predicted).
 * - candidates: for a model, {grid: config => the combinations to try}, with one entry for each way of searching that is proved. - helpers: short functions of the slice itself, see `helperCode`. - charts: the lines of Python that work out the numbers of a chart.
 */
export function createFeatures(parts){
 const all=Object.fromEntries(Object.keys(KINDS).map(key=>[key,new Map()])),builders=new Map(),names=new Set(),python={...Object.fromEntries(Object.keys(PYTHON_PARTS).map(part=>[part,new Map()])),helpers:new Map()};
 for(const {manifest:value,charts={},python:{helpers={},...written}={}} of parts){
  const manifest=readMLFeature(value);
  if(names.has(manifest.id))refuse('invalid',`The feature "${manifest.id}" is listed twice`);names.add(manifest.id);
  for(const [key,[label,name]] of Object.entries(KINDS))for(const item of manifest[key]){
   if(all[key].has(name(item)))refuse('invalid',`${label} is listed twice: ${name(item)}`);
   all[key].set(name(item),item);
  }
  const listed=manifest.charts.map(item=>item.entry.id);
  if(Object.keys(charts).length!==listed.length||listed.some(key=>!Object.hasOwn(charts,key)||typeof charts[key]!=='function'))refuse('invalid',`The charts of "${manifest.id}" do not match its list`);
  for(const key of listed)builders.set(key,charts[key]);
  for(const [name,helper] of Object.entries(helpers)){if(python.helpers.has(name))refuse('invalid',`Two features bring a Python function called "${name}"`);python.helpers.set(name,helper);}
  for(const [part,items] of Object.entries(written))for(const [name,item] of Object.entries(items)){
   if(!Object.hasOwn(PYTHON_PARTS,part)||!manifest[PYTHON_PARTS[part]].some(entry=>KINDS[PYTHON_PARTS[part]][1](entry)===name))refuse('invalid',`"${manifest.id}" has Python for something that it does not list: ${name}`);
   python[part].set(name,item);
  }
 }
 if(all.charts.size>MAX_CHARTS)refuse('limit',`There are more than ${MAX_CHARTS} charts`);
 const works={browser:modes=>modes.browser.evidence!==null,local:modes=>modes.script.evidence!==null&&modes.notebook.evidence!==null};
 /** The capability record for one place, "browser" or "local", with only what is proved there. Null when nothing is. */
 function manifestFor(place,runtime){
  const use=works[place],part=key=>[...all[key].values()].filter(item=>use(item.modes)),methods=part('methods'),measures=part('measures');
  if(!methods.length||!measures.length)return null;
  return capabilities(runtime,{splits:part('splits').map(item=>item.split),measures:measures.map(item=>item.measure),
   methods:methods.map(({method,local,modes})=>({...method,...(place==='local'?local:null),evidence:place==='local'?modes.script.evidence:modes.browser.evidence}))});
 }
 const why=(place,item)=>item?(place==='browser'?[item.modes.browser.reason]:[...new Set([item.modes.script.reason,item.modes.notebook.reason])]).filter(Boolean).join('. '):'It is not part of this release';
 function problemsFor(place,config,data,runtime){
  const manifest=manifestFor(place,runtime),steps=stepsOf(config),found=manifest?checkCapabilities(config,manifest,data):{deferred:[],problems:steps.map(step=>({code:'METHOD_UNKNOWN',step:step.id,message:'This step is not available'}))};
  const explain=(problem,name,item)=>({...problem,message:`${problem.message}: ${name}. ${why(place,item)}`});
  const problems=found.problems.map(problem=>{
   const step=steps.find(item=>item.id===problem.step),method=step&&all.methods.get(step.method);
   if(problem.code==='METHOD_UNKNOWN'&&step&&!(method&&works[place](method.modes)))return explain(problem,step.method,method);
   if(problem.code==='SPLIT_UNSUPPORTED')return explain(problem,config.split.method,all.splits.get(config.split.method));
   if(problem.code==='MEASURE_UNSUPPORTED'){const item=all.measures.get(config.measure);if(!item||!works[place](item.modes))return explain(problem,config.measure,item);}
   return problem;
  });
  const search=all.searches.get(config.search.mode);
  if(!search||!works[place](search.modes))problems.push(explain({code:'SEARCH_UNSUPPORTED',step:null,message:'This way of searching is not available'},config.search.mode,search));
  return {problems:Object.freeze(problems.map(Object.freeze)),deferred:found.deferred};
 }
 return Object.freeze({
  manifestFor,
  /** The mode of one item by itself, such as a step in the palette, with the reasons for what is missing. */
  modes(kind,name){
   const item=all[kind]?.get(name);if(!item?.modes)refuse('invalid',`Nothing in this list is called ${name}`);
   return Object.freeze({mode:modeOf(item.modes),reasons:Object.freeze(Object.fromEntries(WAYS.filter(way=>item.modes[way].reason!==null).map(way=>[way,item.modes[way].reason])))});
  },
  /**
   * The mode of a complete recipe. The weakest part decides, and every blocking part is named. Nothing is replaced or left out to make it work.
   * `running` is false while the ML worker cannot be used: that stops a run in the browser, but does not change the mode.
   */
  recipeMode(config,data,{runtime,running=true}){
   const browser=problemsFor('browser',config,data,runtime),local=problemsFor('local',config,data,runtime),mode=local.problems.length?'not-qualified':browser.problems.length?'local-only':'browser-and-local';
   return Object.freeze({mode,browser:browser.problems,local:local.problems,deferred:Object.freeze([...new Set([...browser.deferred,...local.deferred])]),
    run:Object.freeze(mode!=='browser-and-local'?{allowed:false,reason:(browser.problems[0]??local.problems[0]).message}:running?{allowed:true,reason:null}:{allowed:false,reason:'The ML worker is not available right now'})});
  },
  charts:Object.freeze([...all.charts.values()].map(({entry,modes})=>listChart(entry,modes,builders.get(entry.id)))),
  /** What the Python export needs from this list. */
  python:Object.freeze({...python,better:new Map([...all.measures.values()].map(({measure})=>[measure.id,measure.better])),
   /** Every measure of a task that is proved as Python. A final test gives all of them. */
   measuresFor:task=>[...all.measures.values()].filter(({measure,modes})=>measure.task===task&&works.local(modes)&&python.measures.has(measure.id)).map(({measure})=>measure.id)}),
  presets:Object.freeze([...all.presets.values()]),
  /**
   * The ordinary configuration that a preset stands for, to look at first. The given configuration is not changed, and nothing is trained.
   * Its hash is the same as for the same steps chosen by hand: where it came from is returned beside it and is not part of it.
   */
  presetConfig(presetId,config,variantId){
   const preset=all.presets.get(presetId)??refuse('invalid','This preset is not part of this release'),variant=variantId===undefined?preset.variants[0]:preset.variants.find(item=>item.id===variantId);
   if(!variant)refuse('invalid','This preset has no such variant');
   if(preset.task!==config.task)refuse('invalid',`${preset.name} is for another kind of target`);
   const {pipeline,search}=variant.recipe,used=lane=>lane==='features'||config.roles.predictors.some(item=>item.as===lane),leftOut=LANES.filter(lane=>!used(lane)&&pipeline[lane].length);
   return Object.freeze({config:readMLConfig({...config,pipeline:{...pipeline,...Object.fromEntries(leftOut.map(lane=>[lane,[]]))},search}),leftOut:Object.freeze(leftOut),from:Object.freeze({preset:preset.id,version:preset.version,variant:variant.id})});
  }
 });
}
