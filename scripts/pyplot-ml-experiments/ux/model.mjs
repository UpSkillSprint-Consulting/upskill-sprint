// Pipeline state and rules, with no page code. Every edit returns a new state, which makes undo simple.
import {LANES,SAMPLE,STEPS} from './catalog.mjs';

export const LANE_IDS=Object.keys(LANES);
const defaults=type=>Object.fromEntries(STEPS[type].fields.map(field=>[field.key,field.value]));
const make=(id,type)=>({id,type,settings:defaults(type),tune:{}});

export function initialState(){
 const state={nextId:1,roles:Object.fromEntries(SAMPLE.columns.map(column=>[column.id,column.role])),
  split:{method:'grouped',testPercent:20,folds:5,seed:1},search:{mode:'manual',candidates:20},
  lanes:{numeric:[],category:[],features:[],model:[]}};
 for(const type of ['impute-number','scale-standard','impute-category','one-hot','ridge']){
  state.lanes[STEPS[type].lane].push(make('step-'+state.nextId++,type));
 }
 return state;
}
const copy=state=>structuredClone(state);
export function findStep(state,id){
 for(const lane of LANE_IDS){
  const index=state.lanes[lane].findIndex(step=>step.id===id);
  if(index>=0)return {lane,index,step:state.lanes[lane][index]};
 }
 return null;
}
/** Adds a step to its own lane. Choosing a model replaces the current one, so there is always at most one. */
export function addStep(state,type,position=Infinity){
 const next=copy(state),lane=STEPS[type].lane,step=make('step-'+next.nextId++,type);
 if(lane==='model')next.lanes.model=[step];
 else next.lanes[lane].splice(Math.min(position,next.lanes[lane].length),0,step);
 return {state:next,id:step.id};
}
/** Moves a step within its lane. A step cannot change lanes, because it only works on that kind of column. */
export function moveStep(state,id,position){
 const found=findStep(state,id);
 if(!found)return state;
 const last=state.lanes[found.lane].length-1,to=Math.max(0,Math.min(last,position));
 if(to===found.index)return state;
 const next=copy(state),[step]=next.lanes[found.lane].splice(found.index,1);
 next.lanes[found.lane].splice(to,0,step);
 return next;
}
export function removeStep(state,id){
 const found=findStep(state,id);if(!found)return state;
 const next=copy(state);next.lanes[found.lane].splice(found.index,1);return next;
}
export function duplicateStep(state,id){
 const found=findStep(state,id);if(!found||found.lane==='model')return {state,id};
 const next=copy(state),twin={...structuredClone(found.step),id:'step-'+next.nextId++};
 next.lanes[found.lane].splice(found.index+1,0,twin);return {state:next,id:twin.id};
}
export function resetStep(state,id){
 const next=copy(state),found=findStep(next,id);if(found){found.step.settings=defaults(found.step.type);found.step.tune={};}return next;
}
export function changeStep(state,id,{settings={},tune={}}){
 const next=copy(state),found=findStep(next,id);if(!found)return state;
 Object.assign(found.step.settings,settings);
 for(const [key,range] of Object.entries(tune))if(range)found.step.tune[key]=range;else delete found.step.tune[key];
 return next;
}
export function setRole(state,column,role){
 const next=copy(state);
 // A worksheet has one target, one group and one time column. The previous holder becomes "Leave out".
 if(['target','group','time'].includes(role))for(const id of Object.keys(next.roles))if(next.roles[id]===role)next.roles[id]='exclude';
 next.roles[column]=role;
 const target=targetColumn(next);
 if(target){const task=taskOf(target);next.lanes.model=next.lanes.model.filter(step=>STEPS[step.type].tasks.includes(task));}
 return next;
}
const withRole=(state,role)=>SAMPLE.columns.filter(column=>state.roles[column.id]===role);
export const targetColumn=state=>withRole(state,'target')[0]??null;
const taskOf=column=>column.type==='number'?'regression':'classification';
export const task=state=>targetColumn(state)?taskOf(targetColumn(state)):null;
export function predictors(state){
 const all=withRole(state,'predictor');
 return {numeric:all.filter(column=>column.type==='number'),category:all.filter(column=>column.type!=='number')};
}
const choose=(n,k)=>{let value=1;for(let i=1;i<=k;i++)value=value*(n-k+i)/i;return Math.round(value);};
/** Estimated number of columns after each step. The real count can differ, because it depends on the training rows. */
export function columnCounts(state){
 const {numeric,category}=predictors(state),counts={};
 let numbers=numeric.length,categories=category.length;
 for(const step of state.lanes.numeric){
  if(step.type==='polynomial'){
   const {degree,interactionOnly}=step.settings;
   numbers=interactionOnly?Array.from({length:degree},(_,i)=>choose(numbers,i+1)).reduce((a,b)=>a+b,0):choose(numbers+degree,degree)-1;
  }
  counts[step.id]=numbers;
 }
 const filled=state.lanes.category.some(step=>step.type==='impute-category'&&step.settings.strategy==='constant');
 for(const step of state.lanes.category){
  if(step.type==='one-hot')categories=category.reduce((sum,column)=>sum+column.levels+(filled&&column.missing?1:0),0);
  counts[step.id]=categories;
 }
 let width=numbers+categories;counts.combined=width;
 for(const step of state.lanes.features){const key=STEPS[step.type].width;if(key)width=Math.min(width,step.settings[key]);counts[step.id]=width;}
 counts.final=width;return counts;
}
const plural=(count,word)=>count+' '+word+(count===1?'':'s');
/** Returns problems with a plain message, the section to fix it in and, where there is one, the step. */
export function check(state){
 const problems=[],add=(level,section,message,step)=>problems.push({level,section,message,...(step?{step}:{})});
 const target=targetColumn(state),{numeric,category}=predictors(state),kind=task(state),counts=columnCounts(state),model=state.lanes.model[0];
 if(!target)add('error','data','Choose a target: the column you want to predict.');
 if(!numeric.length&&!category.length)add('error','data','Choose at least one predictor.');
 const wide=category.filter(column=>column.levels>50);
 for(const column of wide)add('warning','data',`${column.name} has ${column.levels} different values. It may only label the rows.`);
 const group=withRole(state,'group')[0],time=withRole(state,'time')[0],{method,folds,testPercent}=state.split;
 if(method==='grouped'&&!group)add('error','validation','Choose a group column, or pick another way to split the rows.');
 if(method==='ordered'&&!time)add('error','validation','Choose a time order column, or pick another way to split the rows.');
 if(method==='random'&&group)add('warning','validation',`Rows with the same ${group.name} can land in both training and test. Scores will look better than they should.`);
 if(!(folds>=2&&folds<=10))add('error','validation','Use 2 to 10 folds.');
 if(!(testPercent>=10&&testPercent<=50))add('error','validation','Hold back 10% to 50% of the rows for the final test.');

 let numbersComplete=!numeric.some(column=>column.missing),scaled=false;
 for(const step of state.lanes.numeric){
  const rule=STEPS[step.type];
  if(rule.needsComplete&&!numbersComplete&&numeric.length)add('error','build',`${rule.name} cannot use blanks. Put “Fill missing values” before it.`,step.id);
  if(rule.fills){if(numbersComplete&&numeric.some(column=>column.missing))add('warning','build',`${rule.name} has nothing left to fill.`,step.id);numbersComplete=true;}
  if(step.type==='polynomial'&&counts[step.id]>200)add('warning','build',`${rule.name} makes about ${counts[step.id]} columns.`,step.id);
  scaled=step.type==='polynomial'?false:scaled||!!rule.scales&&step.settings.standardize!==false;
 }
 let encoded=false,categoriesComplete=!category.some(column=>column.missing);
 for(const step of state.lanes.category){
  const rule=STEPS[step.type];
  if(encoded)add('error','build',`${rule.name} must come before the step that turns categories into numbers.`,step.id);
  if(rule.fills)categoriesComplete=true;
  if(rule.encodes&&!encoded){encoded=true;if(rule.ordinal&&model&&STEPS[model.type].linear)add('warning','build',`${STEPS[model.type].name} will treat the category numbers as real amounts. “One column per category” is usually safer.`,step.id);
   if(rule.ordinal&&!categoriesComplete)categoriesComplete=false;else categoriesComplete=true;}
 }
 if(category.length&&!encoded)add('error','build',`${plural(category.length,'category column')} must be turned into numbers. Add “One column per category”.`);
 const complete=(numbersComplete||!numeric.length)&&(categoriesComplete||!category.length);
 let width=counts.combined;
 for(const step of state.lanes.features){
  const rule=STEPS[step.type];
  if(rule.needsComplete&&!complete)add('error','build',`${rule.name} cannot use blanks. Fill them in the lanes above.`,step.id);
  if(rule.needsScale&&!scaled&&numeric.length)add('warning','build',`${rule.name} works best on standardized numeric columns.`,step.id);
  if(rule.width&&step.settings[rule.width]>width)add('error','build',`${rule.name} asks for ${step.settings[rule.width]} columns, but only about ${width} reach it.`,step.id);
  width=counts[step.id];
 }
 if(!model)add('error','build','Choose a model.');
 else{
  const rule=STEPS[model.type];
  if(kind&&!rule.tasks.includes(kind))add('error','build',`${rule.name} cannot predict this kind of target.`,model.id);
  if(rule.needsComplete&&!complete)add('error','build',`${rule.name} cannot use blanks. Fill them in the lanes above.`,model.id);
  if(rule.needsScale&&!scaled&&numeric.length)add('warning','build',`${rule.name} works best on standardized numeric columns.`,model.id);
 }
 for(const lane of LANE_IDS)for(const step of state.lanes[lane])for(const field of STEPS[step.type].fields){
  const value=step.settings[field.key];
  if(field.type==='number'&&visible(field,step)&&!(Number.isFinite(value)&&value>=field.min&&value<=field.max))add('error','build',`${field.label} must be from ${field.min} to ${field.max}.`,step.id);
  const range=step.tune[field.key];
  if(state.search.mode==='tune'&&range&&!(range[0]>=field.min&&range[1]<=field.max&&range[0]<range[1]))add('error','build',`The range for ${field.label} must rise and stay from ${field.min} to ${field.max}.`,step.id);
 }
 if(state.search.mode==='tune'){
  if(!tuned(state).length)add('error','run','Choose at least one setting to tune, or run with fixed settings.');
  if(!(state.search.candidates>=2&&state.search.candidates<=100))add('error','run','Try 2 to 100 combinations.');
 }
 return problems;
}
export const visible=(field,step)=>!field.when||Object.entries(field.when).every(([key,value])=>step.settings[key]===value);
export function tuned(state){
 return LANE_IDS.flatMap(lane=>state.lanes[lane].flatMap(step=>STEPS[step.type].fields.filter(field=>step.tune[field.key]).map(field=>({step,field,range:step.tune[field.key]}))));
}
/** Fits needed: every combination in every fold, then one fit on all training rows. */
export function fitCount(state){
 const candidates=state.search.mode==='tune'?state.search.candidates:1;
 return {candidates,folds:state.split.folds,total:candidates*state.split.folds+1};
}
/** The saved recipe holds what changes the answer. Selection, open panels and screen layout are left out on purpose. */
export function toRecipe(state){
 return {format:'pyplot-ml-recipe-prototype',version:1,roles:state.roles,split:state.split,search:state.search,
  lanes:Object.fromEntries(LANE_IDS.map(lane=>[lane,state.lanes[lane].map(({id,type,settings,tune})=>({id,type,settings,tune}))]))};
}
/** Reads a recipe strictly. Anything unknown is refused with a reason; nothing is dropped or repaired silently. */
export function fromRecipe(text){
 const refuse=reason=>{throw Error(reason);};
 const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 const only=(value,keys,where)=>{if(!plain(value))refuse(where+' is missing or is not valid.');for(const key of Object.keys(value))if(!keys.includes(key))refuse(`${where} has an unknown entry: ${key}.`);};
 if(typeof text!=='string'||text.length>100000)refuse('The recipe is too large.');
 let input;try{input=JSON.parse(text);}catch{refuse('This is not a recipe file.');}
 only(input,['format','version','roles','split','search','lanes'],'The recipe');
 if(input.format!=='pyplot-ml-recipe-prototype'||input.version!==1)refuse('This recipe comes from a version that cannot be opened here.');
 const base=initialState(),ids=SAMPLE.columns.map(column=>column.id),allowed=['predictor','target','group','time','identifier','exclude'];
 only(input.roles,ids,'The column list');
 for(const id of ids)if(!allowed.includes(input.roles[id]))refuse('A column has no valid role: '+id+'.');
 for(const role of ['target','group','time'])if(ids.filter(id=>input.roles[id]===role).length>1)refuse('Only one column can be the '+role+'.');
 only(input.split,['method','testPercent','folds','seed'],'The split');
 if(!['random','grouped','ordered'].includes(input.split.method)||!['testPercent','folds','seed'].every(key=>Number.isInteger(input.split[key])))refuse('The split is not valid.');
 only(input.search,['mode','candidates'],'The search');
 if(!['manual','tune'].includes(input.search.mode)||!Number.isInteger(input.search.candidates))refuse('The search is not valid.');
 only(input.lanes,LANE_IDS,'The pipeline');
 const seen=new Set();let highest=0;
 for(const lane of LANE_IDS){
  if(!Array.isArray(input.lanes[lane])||input.lanes[lane].length>20)refuse('A pipeline lane is missing or too long: '+lane+'.');
  if(lane==='model'&&input.lanes.model.length>1)refuse('A pipeline can have only one model.');
  for(const step of input.lanes[lane]){
   only(step,['id','type','settings','tune'],'A step');
   if(!Object.hasOwn(STEPS,step.type))refuse('Unknown step: '+step.type+'.');
   const rule=STEPS[step.type],match=/^step-([1-9]\d{0,5})$/.exec(step.id);
   if(rule.lane!==lane)refuse(`${rule.name} cannot be used with ${LANES[lane].title.toLowerCase()}.`);
   if(!match||seen.has(step.id))refuse('Two steps share a label, or a label is not valid.');
   seen.add(step.id);highest=Math.max(highest,Number(match[1]));
   const keys=rule.fields.map(field=>field.key);only(step.settings,keys,rule.name);only(step.tune,rule.fields.filter(field=>field.tune).map(field=>field.key),rule.name+' tuning');
   for(const field of rule.fields){
    const value=step.settings[field.key],good=field.type==='flag'?typeof value==='boolean':field.type==='choice'?field.options.some(([key])=>key===value):Number.isFinite(value);
    if(!good)refuse(`${rule.name}: ${field.label} is not valid.`);
    const range=step.tune[field.key];if(range!==undefined&&!(Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)))refuse(`${rule.name}: the range for ${field.label} is not valid.`);
   }
  }
 }
 return {...base,nextId:highest+1,roles:input.roles,split:input.split,search:input.search,lanes:input.lanes};
}
