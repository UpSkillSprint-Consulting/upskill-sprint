// What the person asked for: data, roles, split, pipeline and search. It holds no results and nothing about the screen.
import {checkBytes,contract,dictionary,fingerprint,flag,header,id,integer,list,nullable,number,oneOf,record,refuse,sourceId,text} from './base.mjs';
import {LIMITS} from './limits.mjs';

export const TASKS=Object.freeze(['regression','classification']);
/**
 * What each way of splitting needs. `independent` ones are valid only if no two rows are related.
 * A group or time role is a statement that rows are related, so a split must use every such role. Nothing overrides that,
 * including `rowsAreIndependent`. A column kept only for information belongs in `identifiers` or `excluded`.
 */
export const SPLIT_METHODS=Object.freeze({
 grouped:{group:true},'grouped-ordered':{group:true,time:true},ordered:{time:true},
 stratified:{independent:true,task:'classification'},random:{independent:true}
});
export const LANES=Object.freeze(['numeric','category','features']);
export const readSource=record({datasetId:sourceId,version:integer(1)});

const scalar=(value,at)=>typeof value==='boolean'||value===null?value:typeof value==='number'?number()(value,at):text(100)(value,at);
const setting=(value,at)=>Array.isArray(value)?list(scalar,{min:1,max:8})(value,at):scalar(value,at);
const range=(value,at)=>{
 const [low,high]=list(number(),{min:2,max:2})(value,at);
 return low<high?Object.freeze([low,high]):refuse('invalid',`${at} must rise`);
};
/** One step. `method` names an entry in the capability record; it is never code or an import path. */
const readStep=record({id,method:id,methodVersion:integer(1,1000),settings:dictionary(setting,{max:LIMITS.settings}),tune:dictionary(range,{max:LIMITS.settings})});
const readLane=list(readStep,{max:LIMITS.steps});
const readConfig=record({
 ...header('ml-config',1),analysisId:id,revision:integer(1),source:readSource,task:oneOf(TASKS),
 roles:record({
  target:sourceId,predictors:list(record({columnId:sourceId,as:oneOf(['numeric','category'])}),{min:1,max:LIMITS.predictors}),
  group:nullable(sourceId),time:nullable(sourceId),weight:nullable(sourceId),
  identifiers:list(sourceId,{max:LIMITS.predictors,unique:true}),excluded:list(sourceId,{max:2000,unique:true})
 }),
 policies:record({
  /** A row with a missing or invalid target. A target is never filled in. */
  missingTarget:oneOf(['exclude','reject']),
  /** A row with no usable group, time or weight. */
  missingRole:oneOf(['exclude','reject']),
  /** A predictor value that could not be read, such as text in a number column. It is not the same as a blank. */
  invalidPredictor:oneOf(['reject','treat-as-blank']),
  /** How to treat a value such as "<0.001". The person must choose; nothing is assumed. */
  censored:oneOf(['reject','exclude-row','use-limit','use-half-limit'])
 }),
 split:record({method:oneOf(Object.keys(SPLIT_METHODS)),testPercent:integer(10,50),folds:integer(2,LIMITS.folds),seed:integer(0,0xffffffff),gapDays:number(0,LIMITS.gapDays),
  /** Needed for shuffled splits: the person confirms that no two rows are related. */
  rowsAreIndependent:flag}),
 pipeline:record({numeric:readLane,category:readLane,features:readLane,model:readStep,targetTransform:nullable(readStep)}),
 measure:id,
 search:record({mode:oneOf(['fixed','random','grid']),candidates:integer(1,LIMITS.candidates)}),
 budget:record({seconds:integer(1,LIMITS.seconds)})
});
export const stepsOf=config=>[...LANES.flatMap(lane=>config.pipeline[lane]),config.pipeline.model,...(config.pipeline.targetTransform?[config.pipeline.targetTransform]:[])];

function checked(value,at){
 checkBytes(value,LIMITS.configBytes,'The configuration');
 const config=readConfig(value,at),{roles,split,search,pipeline,task}=config,rule=SPLIT_METHODS[split.method];
 const used=[roles.target,...roles.predictors.map(item=>item.columnId),roles.group,roles.time,roles.weight,...roles.identifiers,...roles.excluded].filter(item=>item!==null);
 if(new Set(used).size!==used.length)refuse('invalid','A column can have only one role');
 if(rule.group&&roles.group===null)refuse('invalid','This split needs a group column');
 if(rule.time&&roles.time===null)refuse('invalid','This split needs a time column');
 if(!rule.group&&roles.group!==null)refuse('invalid',`This split would ignore the group column and could put related rows on both sides. Choose a ${rule.time||roles.time!==null?'grouped split in time order':'grouped split'}, or remove the group role from that column`);
 if(!rule.time&&roles.time!==null)refuse('invalid',`This split would ignore the time column and could train on later rows. Choose ${rule.group?'a grouped split in time order':'a split in time order'}, or remove the time role from that column`);
 if(rule.task&&rule.task!==task)refuse('invalid','This split needs a class target');
 if(rule.independent&&!split.rowsAreIndependent)refuse('invalid','Confirm that the rows are independent, or keep related rows together');
 if(!rule.time&&split.gapDays)refuse('invalid','A gap needs a split in time order');
 if(task==='classification'&&pipeline.targetTransform)refuse('invalid','Only an amount can have a target transform');
 const steps=stepsOf(config);
 if(new Set(steps.map(step=>step.id)).size!==steps.length)refuse('invalid','Two steps share a name');
 if(steps.some(step=>Object.keys(step.tune).some(key=>!Object.hasOwn(step.settings,key))))refuse('invalid','A tuned setting must also have a fixed value');
 const tuned=steps.some(step=>Object.keys(step.tune).length);
 if((search.mode==='fixed')===tuned)refuse('invalid',tuned?'Tuned settings need a search':'A search needs at least one tuned setting');
 if((search.mode==='fixed')!==(search.candidates===1))refuse('invalid','Fixed settings use one combination, and a search uses two or more');
 return config;
}
export const readMLConfig=contract('ml-config',{1:checked});
/**
 * Identity of the question being asked. Two configurations with the same hash must give the same model.
 * Names, revisions, row labels, left-out columns and the time budget do not change the answer, so they do not count.
 * The order of predictors does count, because it can change a model that uses random choices.
 */
export function configHash(config){
 const step=({method,methodVersion,settings,tune})=>({method,methodVersion,settings,tune}),{roles,pipeline}=config;
 return fingerprint({contract:'ml-config',schemaVersion:config.schemaVersion,source:config.source,task:config.task,
  roles:{target:roles.target,predictors:roles.predictors,group:roles.group,time:roles.time,weight:roles.weight},
  policies:config.policies,split:config.split,measure:config.measure,search:config.search,
  pipeline:{...Object.fromEntries(LANES.map(lane=>[lane,pipeline[lane].map(step)])),model:step(pipeline.model),targetTransform:pipeline.targetTransform&&step(pipeline.targetTransform)}});
}

const readLayout=contract('ml-layout',{1:record({...header('ml-layout',1),analysisId:id,selected:nullable(id),collapsed:list(id,{max:100,unique:true}),zoom:number(.25,4)})});
/** Screen state. It is kept apart so that moving or folding something can never change a result. */
export function readMLLayout(value,config){
 const layout=readLayout(value),known=new Set(stepsOf(config).map(step=>step.id));
 if(layout.analysisId!==config.analysisId)refuse('mismatch','This layout belongs to another analysis');
 if([layout.selected,...layout.collapsed].some(item=>item!==null&&!known.has(item)))refuse('mismatch','This layout names a step that does not exist');
 return layout;
}
