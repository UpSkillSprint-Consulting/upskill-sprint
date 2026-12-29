import {DataError} from './data-error.mjs';
import {DOE_MAX_RUNS,EXPERIMENT_DESIGN_VERSIONS,factorialSchedule,seeded,reorder} from './doe-design.mjs';

const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const whole=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const id=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
const level=value=>typeof value==='number'&&Number.isFinite(value)||typeof value==='string'&&value.trim().length>0&&value.length<=80;
export const EXPERIMENT_STATES=Object.freeze(['Scheduled','In progress','Completed']);

export function normalizeFactorialDefinition(input){
 const {response,factors,block=null,run=null,order=null,point=null}=input??{};
 if(!id(response)||!Array.isArray(factors)||!whole(factors.length,2,8)||
    ![block,run,order,point].every(value=>value===null||id(value)))
  invalid('Select a response, two to eight factor columns, and the optional worksheet roles.');
 const entries=factors.map(({column,levels}={})=>{
  if(!id(column)||!Array.isArray(levels)||levels.length!==2||!levels.every(level)||
     typeof levels[0]!==typeof levels[1]||levels[0]===levels[1]||
     typeof levels[0]==='number'&&levels[0]>=levels[1])invalid('Enter two distinct levels for every factor, low first for numbers.');
  return Object.freeze({column,levels:Object.freeze([...levels])});
 });
 const roles=[response,...entries.map(factor=>factor.column),...[block,run,order,point].filter(Boolean)];
 if(new Set(roles).size!==roles.length)invalid('Assign each worksheet column to one design role.');
 return Object.freeze({response,factors:Object.freeze(entries),block,run,order,point});
}

export function isFactorialCenter(codes,factors){
 return codes.includes(0)&&codes.every((code,i)=>typeof factors[i].levels[0]==='number'?code===0:code===-1||code===1);
}

export function inspectFactorialDefinition(dataset,reader,input){
 const definition=normalizeFactorialDefinition(input);
 const column=id=>id===null?-1:dataset.columns.findIndex(item=>item.id===id);
 const roles=[definition.response,...definition.factors.map(factor=>factor.column),...[definition.block,definition.run,definition.order,definition.point].filter(Boolean)];
 if(roles.some(role=>column(role)<0)||!whole(dataset.rowCount,1,DOE_MAX_RUNS))
  invalid('Use existing worksheet columns and one to '+DOE_MAX_RUNS+' runs.');
 const factorColumns=definition.factors.map(({column:role})=>column(role));
 const [block,run,order,point]=[definition.block,definition.run,definition.order,definition.point].map(column);
 const runIds=new Set(),orders=new Set(),blocks=new Set();
 let centers=0,corners=0;
 for(let row=0;row<dataset.rowCount;row++){
  const read=index=>reader.value(row,index);
  const codes=factorColumns.map((index,i)=>{
   const [low,high]=definition.factors[i].levels,value=read(index);
   return value===low?-1:value===high?1:typeof low==='number'&&value===low/2+high/2?0:null;
  });
  const center=isFactorialCenter(codes,definition.factors);
  if(codes.includes(null)||codes.includes(0)&&!center)
   invalid('Worksheet row '+(row+1)+' contains a setting outside the declared factorial levels.');
  if(point>=0){
   const flag=read(point),label=typeof flag==='string'?flag.toLowerCase().trim():'';
   const declared=[0,'0','center','pseudo center','pseudo-center'].includes(flag)||['center','pseudo center','pseudo-center'].includes(label)?true:
    [1,'1','corner','factorial'].includes(flag)||['corner','factorial'].includes(label)?false:null;
   if(declared!==center)invalid('Point type disagrees with the factor settings in worksheet row '+(row+1)+'.');
  }
  if(center)centers++;else corners++;
  const runId=run<0?row+1:read(run),rank=order<0?row+1:read(order),blockId=block<0?1:read(block);
  if(!level(runId)||runIds.has(runId)||!whole(rank,1,dataset.rowCount)||orders.has(rank)||!level(blockId))
   invalid('Provide unique run IDs, sequential run-order ranks, and nonblank blocks.');
  runIds.add(runId);orders.add(rank);blocks.add(blockId);
 }
 if(!corners||blocks.size>32)invalid('A custom design needs factorial corners and at most 32 blocks.');
 return {definition,preview:{corners,centers,blocks:blocks.size,runs:dataset.rowCount}};
}

export function normalizeExperiment(input){
 const {state,order,finished,seed,algorithm}=input??{};
 if(!EXPERIMENT_STATES.includes(state)||algorithm!=='lcg32-fisher-yates-v1'||
    !whole(seed,0,0xffffffff)||!Array.isArray(order)||!whole(order.length,1,DOE_MAX_RUNS)||
    order.some(rank=>!whole(rank,1,order.length))||new Set(order).size!==order.length||
    !Array.isArray(finished)||finished.length>order.length||finished.some(run=>!whole(run,1,order.length))||
    new Set(finished).size!==finished.length||state==='Scheduled'&&finished.length||state==='Completed'&&finished.length!==order.length)
  invalid('The recorded experiment state or run order is invalid.');
 return Object.freeze({state,algorithm,seed,order:Object.freeze([...order]),finished:Object.freeze([...finished].sort((a,b)=>a-b))});
}

export function prepareExperiment(dataset,original,reader,originalReader,{action,seed,finish=[]}){
 const recipe=dataset.source.doe;
 if(!EXPERIMENT_DESIGN_VERSIONS.includes(recipe?.version))invalid('Choose a generated two-level factorial worksheet.');
 const {runs}=factorialSchedule(recipe);
 const initial=normalizeExperiment({state:'Scheduled',algorithm:'lcg32-fisher-yates-v1',seed:recipe.seed,
  order:[...runs].sort((a,b)=>a.standard-b.standard).map(run=>run.order),finished:[]});
 const current=dataset.source.experiment??initial;
 if(current.order.length!==runs.length||dataset.rowCount!==runs.length||
    original.columns.slice(0,6+recipe.factors.length).some(({id},i)=>dataset.columns[i]?.id!==id))
  invalid('Restore the planned columns and runs before managing this experiment.');
 const response=dataset.columns.findIndex(column=>column.id===original.columns[6+recipe.factors.length]?.id);
 if(response<0)invalid('Restore the planned response column before managing this experiment.');
 const byId=new Map(runs.map((run,index)=>[run.id,{run,rowId:originalReader.rowId(index)}]));
 const observed=new Set();
 const rowRuns=Array.from({length:dataset.rowCount},(_,row)=>{
  const known=byId.get(reader.value(row,0)),run=known?.run;
  if(!run||known.rowId!==reader.rowId(row)||
     [run.standard,current.order[run.standard-1],run.block,run.point,run.replicate,...run.settings]
      .some((value,i)=>value!==reader.value(row,i+1)))invalid('Restore the recorded settings and run order before changing the experiment.');
  const value=reader.value(row,response);
  if(value!==null&&value!=='')observed.add(run.standard);
  return run;
 });
 const completed=new Set(current.finished);
 const remaining=rowRuns.filter(run=>!completed.has(run.standard)&&!observed.has(run.standard));
 if(action==='inspect')return {experiment:current,runs:rowRuns.map(run=>({id:run.id,standard:run.standard,
  order:current.order[run.standard-1],block:run.block,point:run.point,finished:completed.has(run.standard),hasResponse:observed.has(run.standard)}))
   .sort((a,b)=>a.order-b.order),remaining:remaining.length};
 if(!Array.isArray(finish)||finish.length>runs.length||finish.some(item=>!whole(item,1,runs.length)))
  invalid('Select valid runs to mark complete.');
 if(action==='start'&&current.state==='Scheduled')return {experiment:normalizeExperiment({...current,state:'In progress'})};
 if(current.state!=='In progress')invalid('Start the experiment before recording or rerandomizing runs.');
 if(action==='record'||action==='complete'){
  if(action==='record'&&!finish.length)invalid('Select at least one run to mark complete.');
  for(const standard of finish)completed.add(standard);
  if(action==='complete'&&completed.size!==runs.length)invalid('Mark every run complete before completing the experiment.');
  return {experiment:normalizeExperiment({...current,state:action==='complete'?'Completed':current.state,finished:[...completed]})};
 }
 if(action!=='rerandomize'||!whole(seed,0,0xffffffff)||remaining.length<2)
  invalid('Enter a valid seed and leave at least two unrun runs to rerandomize.');
 const order=[...current.order],groups=new Map(),rng=seeded(seed);
 for(const run of remaining.sort((a,b)=>current.order[a.standard-1]-current.order[b.standard-1])){
  if(!groups.has(run.block))groups.set(run.block,[]);
  groups.get(run.block).push(run.standard);
 }
 for(const members of groups.values()){
  const positions=members.map(standard=>current.order[standard-1]);
  members.sort((a,b)=>a-b);
  reorder(members,rng);
  members.forEach((standard,i)=>{order[standard-1]=positions[i];});
 }
 return {experiment:normalizeExperiment({...current,order,seed}),rankValues:rowRuns.map(run=>order[run.standard-1])};
}
