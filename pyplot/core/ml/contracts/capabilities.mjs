// What a qualified runtime can do. The screen and the worker both read this record, so there is one catalog and no second list.
// This module defines the record and the check. It names no methods: each later package adds its own with evidence.
import {contract,dictionary,flag,hash,header,id,integer,list,nullable,number,oneOf,record,refuse,text,version} from './base.mjs';
import {LANES,SPLIT_METHODS,stepsOf,TASKS} from './config.mjs';
import {LIMITS} from './limits.mjs';

export const readRuntime=record({id,version,packages:dictionary(version,{max:40}),assets:hash});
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
function settingProblem(setting,value){
 if(setting.type==='flag')return typeof value!=='boolean';
 if(setting.type==='choice')return !setting.options.includes(value);
 return typeof value!=='number'||!Number.isFinite(value)||value<setting.min||value>setting.max||setting.whole&&!Number.isInteger(value);
}
const readMethod=record({
 id,version:integer(1,1000),lane:oneOf([...LANES,'model','target']),tasks:list(oneOf(TASKS),{min:1,max:2,unique:true}),
 settings:dictionary(readSetting,{max:LIMITS.settings}),
 /** Blanks: "refuses" stops the run, "fills" removes them, "keeps" passes them on or handles them itself. */
 blanks:oneOf(['refuses','fills','keeps']),
 /** Whether category columns become numbers here. Exactly one step must do it. */
 encodes:flag,
 sparse:record({accepts:flag,returns:flag}),weights:flag,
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
  methods:list(readMethod,{min:1,max:100}),measures:list(readMeasure,{min:1,max:40})})(value,at);
 for(const items of [manifest.methods,manifest.measures])if(new Set(items.map(item=>item.id)).size!==items.length)refuse('invalid','A capability is listed twice');
 return manifest;
}});
/**
 * Everything in a configuration that this runtime cannot do, as {code, step, message}. An empty list means it can run.
 * `size` holds the training rows, and the number of columns after encoding when it is known. Pass null when it is not.
 */
export function capabilityProblems(config,manifest,{rows,encodedColumns=null}){
 const problems=[],add=(code,message,step=null)=>problems.push(Object.freeze({code,step,message}));
 const methods=new Map(manifest.methods.map(item=>[item.id,item])),{pipeline,roles,task}=config;
 const place=new Map([...LANES.flatMap(lane=>pipeline[lane].map(step=>[step,lane])),[pipeline.model,'model'],...(pipeline.targetTransform?[[pipeline.targetTransform,'target']]:[])]);
 if(!manifest.splits.includes(config.split.method))add('SPLIT_UNSUPPORTED','This way of splitting rows is not available yet');
 const measure=manifest.measures.find(item=>item.id===config.measure);
 if(!measure||measure.task!==task)add('MEASURE_UNSUPPORTED','This measure is not available for this kind of target');
 if(roles.weight!==null&&measure&&!measure.weights)add('WEIGHT_UNSUPPORTED','This measure cannot use row weights');
 for(const step of stepsOf(config)){
  const method=methods.get(step.method),lane=place.get(step);
  if(!method||method.lane!==lane){add('METHOD_UNKNOWN','This step is not available',step.id);continue;}
  if(method.version!==step.methodVersion){add('METHOD_VERSION','This step was made for another version of the method',step.id);continue;}
  if(!method.tasks.includes(task))add('TASK_UNSUPPORTED','This step does not work with this kind of target',step.id);
  const allowed=Object.keys(method.settings);
  // A missing setting is refused too, so that a later change of default cannot change an old recipe.
  if(allowed.length!==Object.keys(step.settings).length||allowed.some(key=>!Object.hasOwn(step.settings,key)||settingProblem(method.settings[key],step.settings[key])))add('SETTING_INVALID','A setting is missing, unknown or out of range',step.id);
  for(const [key,range] of Object.entries(step.tune)){
   const setting=Object.hasOwn(method.settings,key)?method.settings[key]:null;
   if(setting?.type!=='number'||!setting.tunable||range.some(value=>settingProblem(setting,value)))add('TUNING_INVALID','A setting cannot be tuned over this range',step.id);
  }
  if(method.internalSplit==='random'&&!config.split.rowsAreIndependent)add('INTERNAL_SPLIT','This step sets rows aside at random, which would break up related rows',step.id);
  if(rows>method.limits.rows)add('TOO_MANY_ROWS',`This step is limited to ${method.limits.rows} rows`,step.id);
  if(encodedColumns!==null&&rows*encodedColumns>method.limits.encodedCells)add('TOO_MANY_CELLS','The encoded table is too large for this step',step.id);
 }
 const model=methods.get(pipeline.model.method);
 if(roles.weight!==null&&model&&!model.weights)add('WEIGHT_UNSUPPORTED','This model cannot use row weights',pipeline.model.id);
 if(measure?.probabilities&&model&&!model.probabilities)add('PROBABILITY_UNSUPPORTED','This model gives no class chances, which the measure needs',pipeline.model.id);
 const encoders=pipeline.category.filter(step=>methods.get(step.method)?.encodes).length;
 if(encoders!==(roles.predictors.some(item=>item.as==='category')?1:0))add('ENCODING_NEEDED','Category columns need exactly one step that turns them into numbers');
 return Object.freeze(problems);
}
