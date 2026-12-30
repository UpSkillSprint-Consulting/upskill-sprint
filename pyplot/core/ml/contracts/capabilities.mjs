// What a qualified runtime can do. The screen and the worker both read this record, so there is one catalog and no second list.
// This module defines the record and the check. It names no methods: each later package adds its own with evidence.
import {canonical,contract,dictionary,flag,hash,header,id,integer,list,nullable,number,oneOf,record,refuse,text,version} from './base.mjs';
import {LANES,SPLIT_METHODS,stepsOf,TASKS} from './config.mjs';
import {LIMITS} from './limits.mjs';

export const readRuntime=record({id,version,packages:dictionary(version,{max:40}),assets:hash});
/** The same runtime means the same name, version, files and every package version. */
export const sameRuntime=(a,b)=>canonical(a)===canonical(b);
const readSetting=(value,at)=>{
 const shapes={
  number:record({type:oneOf(['number']),min:number(),max:number(),whole:flag,initial:number(),tunable:flag}),
  choice:record({type:oneOf(['choice']),options:list(text(60),{min:1,max:30,unique:true}),initial:text(60)}),
  flag:record({type:oneOf(['flag']),initial:flag})
 };
 if(!Object.hasOwn(shapes,value?.type))refuse('invalid',`${at} has an unknown type`);
 const setting=shapes[value.type](value,at);
 if(settingProblem(setting,setting.initial))refuse('invalid',`${at} starts outside its own limits`);
 return setting;
};
export function settingProblem(setting,value){
 if(setting.type==='flag')return typeof value!=='boolean';
 if(setting.type==='choice')return !setting.options.includes(value);
 return typeof value!=='number'||!Number.isFinite(value)||value<setting.min||value>setting.max||setting.whole&&!Number.isInteger(value);
}
const readMethod=record({
 id,version:integer(1,1000),lane:oneOf([...LANES,'model','target']),tasks:list(oneOf(TASKS),{min:1,max:2,unique:true}),
 settings:dictionary(readSetting,{max:LIMITS.settings}),
 /** Blanks reaching this step: "refuses" cannot take them, "fills" leaves none, "keeps" passes them on. A model that "keeps" handles them itself. */
 blanks:oneOf(['refuses','fills','keeps']),
 /** Whether category columns become numbers here. Exactly one step must do it. */
 encodes:flag,
 /**
  * Sparse tables. `gives` is what comes out: "same" as it went in, or always "dense" or "sparse".
  * `denseSetting` names a yes/no setting that turns sparse output off.
  */
 sparse:record({accepts:flag,gives:oneOf(['same','dense','sparse']),denseSetting:nullable(text(64))}),weights:flag,
 /** Chances for each class, needed by some measures. */
 probabilities:flag,
 /** Some methods set rows aside by themselves. That is safe only if it respects the chosen split. */
 internalSplit:oneOf(['none','random']),
 explain:oneOf(['none','linear','tree']),
 limits:record({rows:integer(1,LIMITS.rows),encodedCells:integer(1,LIMITS.encodedCells)}),
 /** Where the browser proof is. A method without proof cannot be listed. */
 evidence:text(300)
});
const readMeasure=record({id,task:oneOf(TASKS),better:oneOf(['lower','higher']),probabilities:flag,weights:flag});
export const readMLCapabilities=contract('ml-capabilities',{1:(value,at)=>{
 const manifest=record({...header('ml-capabilities',1),runtime:readRuntime,splits:list(oneOf(Object.keys(SPLIT_METHODS)),{max:5,unique:true}),
  methods:list((item,where)=>{
   const method=readMethod(item,where),{denseSetting,gives}=method.sparse;
   if(denseSetting!==null&&(gives!=='sparse'||!Object.hasOwn(method.settings,denseSetting)||method.settings[denseSetting].type!=='flag'))refuse('invalid',`${where} names a dense setting it does not have`);
   return method;
  },{min:1,max:100}),measures:list(readMeasure,{min:1,max:40})})(value,at);
 for(const items of [manifest.methods,manifest.measures])if(new Set(items.map(item=>item.id)).size!==items.length)refuse('invalid','A capability is listed twice');
 return manifest;
}});
/** What can be known only after the data is prepared inside a fold. The worker must check each one and stop if it fails. */
export const DEFERRED=Object.freeze({
 'blanks-unknown':'The data has not been checked for blanks yet',
 'encoded-size':'The number of columns after encoding is known only after fitting, and must be checked in every fold'
});
/**
 * Checks a configuration against a runtime. Returns {problems, deferred}.
 * `problems` lists everything the runtime cannot do, as {code, step, message}. It can run only if this is empty.
 * `deferred` lists what is still unknown, by its name in DEFERRED. Unknown never means supported.
 * `data` holds the rows, whether each lane has blanks, and the columns after encoding. Pass null for anything not known yet.
 */
export function checkCapabilities(config,manifest,{rows,blanks=null,encodedColumns=null}){
 const problems=[],deferred=[],add=(code,message,step=null)=>problems.push(Object.freeze({code,step,message}));
 const methods=new Map(manifest.methods.map(item=>[item.id,item])),{pipeline,roles,task}=config,rule=SPLIT_METHODS[config.split.method];
 const place=new Map([...LANES.flatMap(lane=>pipeline[lane].map(step=>[step,lane])),[pipeline.model,'model'],...(pipeline.targetTransform?[[pipeline.targetTransform,'target']]:[])]);
 if(!manifest.splits.includes(config.split.method))add('SPLIT_UNSUPPORTED','This way of splitting rows is not available yet');
 const measure=manifest.measures.find(item=>item.id===config.measure);
 if(!measure||measure.task!==task)add('MEASURE_UNSUPPORTED','This measure is not available for this kind of target');
 if(roles.weight!==null&&measure&&!measure.weights)add('WEIGHT_UNSUPPORTED','This measure cannot use row weights');
 const usable=new Map();
 for(const step of stepsOf(config)){
  const method=methods.get(step.method),lane=place.get(step);
  if(!method||method.lane!==lane){add('METHOD_UNKNOWN','This step is not available',step.id);continue;}
  usable.set(step,method);
  if(method.version!==step.methodVersion){add('METHOD_VERSION','This step was made for another version of the method',step.id);continue;}
  if(!method.tasks.includes(task))add('TASK_UNSUPPORTED','This step does not work with this kind of target',step.id);
  const allowed=Object.keys(method.settings);
  // A missing setting is refused too, so that a later change of default cannot change an old recipe.
  if(allowed.length!==Object.keys(step.settings).length||allowed.some(key=>!Object.hasOwn(step.settings,key)||settingProblem(method.settings[key],step.settings[key])))add('SETTING_INVALID','A setting is missing, unknown or out of range',step.id);
  for(const [key,range] of Object.entries(step.tune)){
   const setting=Object.hasOwn(method.settings,key)?method.settings[key]:null;
   if(setting?.type!=='number'||!setting.tunable||range.some(value=>settingProblem(setting,value)))add('TUNING_INVALID','A setting cannot be tuned over this range',step.id);
  }
  // Related rows would be broken up, whatever the person confirmed about independence.
  if(method.internalSplit==='random'&&!rule.independent)add('INTERNAL_SPLIT','This step sets rows aside at random, which would break up related rows',step.id);
  if(rows>method.limits.rows)add('TOO_MANY_ROWS',`This step is limited to ${method.limits.rows} rows`,step.id);
  if(encodedColumns!==null&&rows*encodedColumns>method.limits.encodedCells)add('TOO_MANY_CELLS','The encoded table is too large for this step',step.id);
 }
 const model=usable.get(pipeline.model);
 if(roles.weight!==null&&model&&!model.weights)add('WEIGHT_UNSUPPORTED','This model cannot use row weights',pipeline.model.id);
 if(measure?.probabilities&&model&&!model.probabilities)add('PROBABILITY_UNSUPPORTED','This model gives no class chances, which the measure needs',pipeline.model.id);

 // Follow the table through the steps: which lanes still have blanks, and whether it is sparse.
 const used=lane=>lane==='features'||roles.predictors.some(item=>item.as===lane),pass=(steps,state)=>{
  for(const step of steps){
   const method=usable.get(step);if(!method)continue;
   if(state.blank&&method.blanks==='refuses')add('BLANKS_UNSUPPORTED','This step cannot take blanks. Fill them first',step.id);
   if(state.sparse&&!method.sparse.accepts)add('SPARSE_UNSUPPORTED','This step cannot take the sparse table from the step before it',step.id);
   const {gives,denseSetting}=method.sparse;
   state={blank:state.blank&&method.blanks!=='fills',
    sparse:gives==='same'?state.sparse:gives==='sparse'&&!(denseSetting!==null&&step.settings[denseSetting]===true)};
  }
  return state;
 };
 if(blanks===null)deferred.push('blanks-unknown');
 if(encodedColumns===null)deferred.push('encoded-size');
 const lanes=['numeric','category'].filter(used).map(lane=>pass(pipeline[lane],{blank:blanks===null?false:blanks[lane],sparse:false}));
 const encoders=pipeline.category.filter(step=>usable.get(step)?.encodes).length;
 if(encoders!==(used('category')?1:0)||pipeline.numeric.some(step=>usable.get(step)?.encodes))add('ENCODING_NEEDED','Category columns need exactly one step that turns them into numbers');
 pass([...pipeline.features,pipeline.model],{blank:lanes.some(item=>item.blank),sparse:lanes.some(item=>item.sparse)});
 return Object.freeze({problems:Object.freeze(problems),deferred:Object.freeze(deferred)});
}
