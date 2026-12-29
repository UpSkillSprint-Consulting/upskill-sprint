// Pipeline state and rules, with no page code. Every edit returns a new state, which makes undo simple.
import {CANDIDATE_LIMITS,LANES,ROLES_BY_TYPE,SAMPLE,SCORES,SINGLE_ROLES,SPLITS,SPLIT_LIMITS,STEPS} from './catalog.mjs';

export const LANE_IDS=Object.keys(LANES);
const defaults=type=>Object.fromEntries(STEPS[type].fields.map(field=>[field.key,field.value]));
const make=(id,type)=>({id,type,settings:defaults(type),tune:{}});

export function initialState(){
 const state={nextId:1,roles:Object.fromEntries(SAMPLE.columns.map(column=>[column.id,column.role])),
  task:'regression',score:'rmse',split:{method:'grouped',testPercent:20,folds:5,seed:1,gap:0},search:{mode:'manual',candidates:20},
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
const columnOf=id=>SAMPLE.columns.find(column=>column.id===id);
/** Which tasks a target allows. Text is always a class. A number is an amount, or a class when it has only a few values. */
export function tasksFor(column){
 if(!column||column.type==='date'||column.type==='text'&&column.levels>50)return [];
 return column.type==='text'?['classification']:column.levels&&column.levels<=20?['regression','classification']:['regression'];
}
export function setTask(state,task){
 const next=copy(state);next.task=task;
 if(!SCORES[task].some(([id])=>id===next.score))next.score=SCORES[task][0][0];
 next.lanes.model=next.lanes.model.filter(step=>STEPS[step.type].tasks.includes(task));
 return next;
}
export function setRole(state,column,role){
 if(!ROLES_BY_TYPE[columnOf(column).type].includes(role))return state;
 const next=copy(state);
 // A worksheet has one target, group, time and weight column. The previous holder becomes "Leave out".
 if(SINGLE_ROLES.includes(role))for(const id of Object.keys(next.roles))if(next.roles[id]===role)next.roles[id]='exclude';
 next.roles[column]=role;
 const allowed=role==='target'?tasksFor(columnOf(column)):[];
 return allowed.length&&!allowed.includes(next.task)?setTask(next,allowed[0]):next;
}
const withRole=(state,role)=>SAMPLE.columns.filter(column=>state.roles[column.id]===role);
export const targetColumn=state=>withRole(state,'target')[0]??null;
/** One rule for every number, used by the form, the tuning ranges and opened recipes. Returns a message, or null when it is fine. */
export function numberProblem({label,min,max,integer},value){
 if(typeof value!=='number'||!Number.isFinite(value))return `${label} needs a number.`;
 if(integer&&!Number.isInteger(value))return `${label} must be a whole number.`;
 return value<min||value>max?`${label} must be from ${min} to ${max}.`:null;
}
function rangeProblem(field,range){
 return numberProblem(field,range[0])??numberProblem(field,range[1])??(range[0]<range[1]?null:`The range for ${field.label} must rise.`);
}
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
  // A power outside its limits is reported by check(). Counting with it could take forever.
  if(step.type==='polynomial'&&!numberProblem(STEPS.polynomial.fields[0],step.settings.degree)){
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
 for(const step of state.lanes.features){const key=STEPS[step.type].width;if(key&&step.settings[key]>=1)width=Math.min(width,Math.floor(step.settings[key]));counts[step.id]=width;}
 counts.final=width;return counts;
}
const plural=(count,word)=>count+' '+word+(count===1?'':'s');
/** Puts a bad value back to its default once its box is no longer on screen. A person could not see it to correct it,
 *  and every number, shown or not, must be valid before a run or in a recipe. */
export function tidy(state){
 const next=copy(state),tuning=next.search.mode==='tune';
 if(!SPLITS[next.split.method].time&&numberProblem(SPLIT_LIMITS.gap,next.split.gap))next.split.gap=0;
 if(!tuning&&numberProblem(CANDIDATE_LIMITS,next.search.candidates))next.search.candidates=20;
 for(const step of LANE_IDS.flatMap(lane=>next.lanes[lane]))for(const field of STEPS[step.type].fields){
  if(field.type!=='number')continue;
  const range=step.tune[field.key];
  if(range&&!tuning&&rangeProblem(field,range))delete step.tune[field.key];
  if((!visible(field,step)||tuning&&range)&&numberProblem(field,step.settings[field.key]))step.settings[field.key]=field.value;
 }
 return next;
}
/** Returns problems with a plain message, the section to fix it in and, where there is one, the step. */
export function check(state){
 const problems=[],add=(level,section,message,step)=>problems.push({level,section,message,...(step?{step}:{})});
 const target=targetColumn(state),{numeric,category}=predictors(state),kind=state.task,counts=columnCounts(state),model=state.lanes.model[0];
 if(!target)add('error','data','Choose a target: the column you want to predict.');
 else if(!tasksFor(target).length)add('error','data',`${target.name} cannot be predicted: it has too many different labels.`);
 else if(!tasksFor(target).includes(kind))add('error','data',kind==='classification'?`${target.name} is a measurement with many values. Predict it as an amount.`:`${target.name} holds labels. Predict it as a class.`);
 if(!numeric.length&&!category.length)add('error','data','Choose at least one predictor.');
 const wide=category.filter(column=>column.levels>50);
 for(const column of wide)add('warning','data',`${column.name} has ${column.levels} different values. It may only label the rows.`);
 const group=withRole(state,'group')[0],time=withRole(state,'time')[0],split=SPLITS[state.split.method];
 if(split.groups&&!group)add('error','validation','Choose a group column, or pick another way to split the rows.');
 if(split.time&&!time)add('error','validation','Choose a time order column, or pick another way to split the rows.');
 if(split.task&&split.task!==kind)add('error','validation',`“${split.name}” needs a class target.`);
 if(!split.groups&&group)add('warning','validation',`Rows with the same ${group.name} can land in both training and test. Scores will look better than they should.`);
 if(!split.time&&time)add('warning','validation',`Rows are not kept in ${time.name} order, so the model can learn from later rows. If you will predict future rows, pick a time order split.`);
 for(const [key,limits] of Object.entries(SPLIT_LIMITS)){const problem=numberProblem(limits,state.split[key]);if(problem)add('error','validation',problem);}

 if(!numeric.length&&state.lanes.numeric.length)add('warning','build','No numeric predictors are chosen, so the numeric steps do nothing.');
 if(!category.length&&state.lanes.category.length)add('warning','build','No category predictors are chosen, so the category steps do nothing.');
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
  if(rule.noProbability&&state.score==='log-loss')add('error','validation',`${rule.name} gives no class chances, so log loss cannot compare it. Pick another measure.`);
 }
 for(const lane of LANE_IDS)for(const step of state.lanes[lane])for(const field of STEPS[step.type].fields){
  if(field.type!=='number')continue;
  const range=step.tune[field.key],problem=numberProblem(field,step.settings[field.key])??(range?rangeProblem(field,range):null);
  if(problem)add('error','build',problem,step.id);
 }
 if(state.search.mode==='tune'){
  if(!tuned(state).length)add('error','run','Choose at least one setting to tune, or run with fixed settings.');
 }
 const amount=numberProblem(CANDIDATE_LIMITS,state.search.candidates);if(amount)add('error','run',amount);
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
/** The final test is spent once. Later experiments on the same worksheet are told so, whatever was edited or undone since. */
export function spendFinalTest(ledger,state){
 const recipe=JSON.stringify(toRecipe(state));
 return ledger.some(entry=>entry.recipe===recipe)?ledger:[...ledger,Object.freeze({experiment:ledger.length+1,recipe,rows:heldBackRows(state)})];
}
const heldBackRows=state=>JSON.stringify([SPLITS[state.split.method].groups?withRole(state,'group')[0]?.id:null,SPLITS[state.split.method].time?withRole(state,'time')[0]?.id:null,state.split.method,state.split.testPercent,state.split.seed]);
export function finalTestStatus(ledger,state){
 const recipe=JSON.stringify(toRecipe(state)),same=ledger.find(entry=>entry.recipe===recipe),rows=heldBackRows(state);
 if(same)return {status:'used',experiment:same.experiment,message:`Experiment ${same.experiment} already used its final test. Its score is permanent and cannot be run again.`};
 if(!ledger.length)return {status:'unused',experiment:1,message:'The held-back rows have not been used.'};
 const earlier=ledger.findLast(entry=>entry.rows===rows);
 return {status:'seen',experiment:ledger.length+1,message:earlier?`This is a new experiment, but experiment ${earlier.experiment} already used these held-back rows. A score on them is no longer an independent test.`
  :'This is a new experiment with different held-back rows. Some of them may have been seen in an earlier experiment, so its score may not be independent.'};
}
/** The saved recipe holds what changes the answer. Selection, open panels and screen layout are left out on purpose. */
export function toRecipe(state){
 return {format:'pyplot-ml-recipe-prototype',version:2,task:state.task,score:state.score,roles:state.roles,split:state.split,search:state.search,
  lanes:Object.fromEntries(LANE_IDS.map(lane=>[lane,state.lanes[lane].map(({id,type,settings,tune})=>({id,type,settings,tune}))]))};
}
/** Reads a recipe strictly. Anything unknown is refused with a reason; nothing is dropped or repaired silently. */
export function fromRecipe(text){
 const refuse=reason=>{throw Error(reason);};
 const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 const only=(value,keys,where)=>{if(!plain(value))refuse(where+' is missing or is not valid.');for(const key of Object.keys(value))if(!keys.includes(key))refuse(`${where} has an unknown entry: ${key}.`);};
 if(typeof text!=='string'||text.length>100000)refuse('The recipe is too large.');
 let input;try{input=JSON.parse(text);}catch{refuse('This is not a recipe file.');}
 only(input,['format','version','task','score','roles','split','search','lanes'],'The recipe');
 if(input.format!=='pyplot-ml-recipe-prototype'||input.version!==2)refuse('This recipe comes from a version that cannot be opened here.');
 const ids=SAMPLE.columns.map(column=>column.id),fine=(limits,value)=>{const problem=numberProblem(limits,value);if(problem)refuse(problem);};
 if(!Object.hasOwn(SCORES,input.task))refuse('The kind of prediction is not valid.');
 if(!SCORES[input.task].some(([id])=>id===input.score))refuse('The measure does not fit this kind of prediction.');
 only(input.roles,ids,'The column list');
 for(const column of SAMPLE.columns)if(!ROLES_BY_TYPE[column.type].includes(input.roles[column.id]))refuse(`${column.name} cannot be used that way.`);
 for(const role of SINGLE_ROLES)if(ids.filter(id=>input.roles[id]===role).length>1)refuse('Only one column can be the '+role+'.');
 const target=ids.find(id=>input.roles[id]==='target');
 if(target&&!tasksFor(columnOf(target)).includes(input.task))refuse(`${columnOf(target).name} cannot be predicted that way.`);
 only(input.split,['method',...Object.keys(SPLIT_LIMITS)],'The split');
 if(!Object.hasOwn(SPLITS,input.split.method))refuse('The split is not valid.');
 for(const [key,limits] of Object.entries(SPLIT_LIMITS))fine(limits,input.split[key]);
 only(input.search,['mode','candidates'],'The search');
 if(!['manual','tune'].includes(input.search.mode))refuse('The search is not valid.');
 fine(CANDIDATE_LIMITS,input.search.candidates);
 only(input.lanes,LANE_IDS,'The pipeline');
 const seen=new Set();let highest=0;
 for(const lane of LANE_IDS){
  if(!Array.isArray(input.lanes[lane])||input.lanes[lane].length>20)refuse('A pipeline lane is missing or too long: '+lane+'.');
  if(lane==='model'&&input.lanes.model.length>1)refuse('A pipeline can have only one model.');
  for(const step of input.lanes[lane]){
   only(step,['id','type','settings','tune'],'A step');
   if(!Object.hasOwn(STEPS,step.type))refuse('Unknown step: '+step.type+'.');
   const rule=STEPS[step.type],match=/^step-([1-9]\d{0,5})$/.exec(step.id);
   if(rule.tasks&&!rule.tasks.includes(input.task))refuse(`${rule.name} cannot predict this kind of target.`);
   if(rule.lane!==lane)refuse(`${rule.name} cannot be used with ${LANES[lane].title.toLowerCase()}.`);
   if(!match||seen.has(step.id))refuse('Two steps share a label, or a label is not valid.');
   seen.add(step.id);highest=Math.max(highest,Number(match[1]));
   const keys=rule.fields.map(field=>field.key);only(step.settings,keys,rule.name);only(step.tune,rule.fields.filter(field=>field.tune).map(field=>field.key),rule.name+' tuning');
   for(const field of rule.fields){
    const value=step.settings[field.key],range=step.tune[field.key];
    if(field.type==='number'){const problem=numberProblem(field,value);if(problem)refuse(`${rule.name}: ${problem}`);}
    else if(field.type==='flag'?typeof value!=='boolean':!field.options.some(([key])=>key===value))refuse(`${rule.name}: ${field.label} is not valid.`);
    if(range===undefined)continue;
    const problem=Array.isArray(range)&&range.length===2?rangeProblem(field,range):'its range is not valid.';
    if(problem)refuse(`${rule.name}: ${problem}`);
   }
  }
 }
 return {nextId:highest+1,task:input.task,score:input.score,roles:input.roles,split:input.split,search:input.search,lanes:input.lanes};
}
