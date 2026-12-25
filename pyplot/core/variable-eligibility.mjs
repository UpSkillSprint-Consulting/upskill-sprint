import {datasetReader} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {fail} from './variable-selection-contract.mjs';

const ORDER=['censored','invalid','unresolved','missing'];
const counts=()=>({missing:0,invalid:0,unresolved:0,censored:0});
const MAX_WORK=5000000,MAX_KEYS=20000,MAX_EXAMPLES=8;
const numeric=type=>type==='number'||type==='integer';
const temporal=type=>['time','date','datetime','duration'].includes(type);
const boundedText=value=>typeof value!=='string'||value.length<=1024;
function constraint(check,value){
 switch(check){
  case 'positive':return typeof value==='number'&&value>0;
  case 'nonnegative':return typeof value==='number'&&value>=0;
  case 'positive-integer':return Number.isSafeInteger(value)&&value>0;
  case 'nonnegative-integer':return Number.isSafeInteger(value)&&value>=0;
  default:return true;
 }
}
export async function inspectEligibility(dataset,assignments,plan,spec,{signal,onProgress}={}){
 const abort=()=>{if(signal?.aborted)fail('ABORTED','Selection validation cancelled');};
 abort();
 await yieldToEventLoop();abort();
 const reader=datasetReader(dataset),totalRows=dataset.rowCount;
 const cols=new Map();
 for(const a of assignments)if(!cols.has(a.column.id))cols.set(a.column.id,{
  index:a.index,column:a.column,validate:createObservationValidator(a.column,a.column.validationPolicy??dataset.validationPolicy,reader.storedType(a.index))
 });
 const companion=assignments.filter(item=>item.rule.companion||item.rule.min>0&&!['x','y','measurement'].includes(item.rule.id));
 const conditions=new Map(assignments.map(item=>[item.rule.id+'|'+item.column.id,{...item,
  measures:{...counts(),eligible:0,violations:0,zero:0},total:0,limited:false,
  keys:item.checks.some(check=>['category-cardinality','duplicate-time','duplicate-order'].includes(check))?new Set():null,
  duplicates:0,decreasingRows:0,previousTime:null,unresolvedTies:0,textUnits:0,examples:[],combined:new Map()}]));
 const all=[...cols.keys()];
 const sets=(!plan.pairs.length?[{x:null,y:null}]:plan.pairs).map(pair=>{
  const ids=spec.policies.missingValues==='pairwise-complete'&&pair.x?
   [...new Set([pair.x,pair.y,...companion.map(item=>item.column.id)])]:all;
  return {...pair,ids,eligible:0,excluded:0,counts:counts()};
 });
 const workPerRow=Math.max(1,cols.size+assignments.length+sets.reduce((n,pair)=>n+pair.ids.length,0));
 const examinedRows=Math.min(totalRows,Math.max(1,Math.floor(MAX_WORK/workPerRow)));
 const exact=examinedRows===totalRows;
 const order=new Map();
 const matters=spec.options.timeTies??'warn';
 const binomial=spec.roles.defectiveCount?.[0]&&spec.roles.sampleSize?.[0];
 let crossViolations=0,invalidCross=0,lastYield=performance.now(),lastProgress=-Infinity;
 const crossExamples=[];
 const observation=new Map();
 for(let sample=0;sample<examinedRows;sample++){
  const row=exact?sample:Math.floor(sample*totalRows/examinedRows);
  if(reader.hidden(row))continue;
  observation.clear();order.clear();
  for(const [id,c] of cols){
   const source=reader.value(row,c.index),result=c.validate(source);
   const discrete=c.column.roles.some(role=>['nominal','ordinal','identifier'].includes(role));
   const state=result.state==='valid'&&numeric(c.column.type)&&!discrete&&typeof source!=='number'?'unresolved':result.state;
   const value=temporal(c.column.type)||c.column.type==='boolean'?result.interpreted:source;
   observation.set(id,{state,value:state==='valid'?value:null});
  }
  for(const a of conditions.values()){
   const item=observation.get(a.column.id),{value,state}=item;
   if(state!=='valid'){a.measures[state]++;continue;}
   const checks=spec.options.weightType==='frequency'&&a.rule.id==='weight'?
    [...a.checks,'nonnegative-integer']:a.checks;
   if(!checks.every(check=>constraint(check,value))){
    a.measures.violations++;order.set(a.column.id,'invalid');
    if(a.examples.length<MAX_EXAMPLES)a.examples.push({sourceRow:row+1,code:'ROLE_CONSTRAINT'});
    continue;
   }
   a.measures.eligible++;
   if(a.checks.includes('duplicate-time')){
    if(a.previousTime!==null&&value<a.previousTime)a.decreasingRows++;
    a.previousTime=value;
   }
   if(a.checks.some(check=>check==='total-frequency'||check==='total-weight')||a.rule.id==='weight'&&spec.options.weightType==='frequency'){
    a.total+=value;
    if(value===0)a.measures.zero++;
   }
   if(a.keys&&!a.limited){
    if(!boundedText(value)){
     a.limited=true;a.keys.clear();a.combined.clear();
     continue;
    }
    const key=Object.is(value,-0)?'-zero':JSON.stringify([typeof value,value]);
    const repeats=a.keys.has(key);
    if(repeats)a.duplicates++;
    else{
     a.textUnits+=key?.length??0;
     if(a.keys.size>=MAX_KEYS||a.textUnits>262144){
      a.limited=true;a.keys.clear();a.combined.clear();
     }else a.keys.add(key);
    }
    if(!a.limited&&a.checks.includes('duplicate-time')&&spec.options.timeTies==='require-secondary'&&spec.options.secondaryOrderColumnId){
     const other=observation.get(spec.options.secondaryOrderColumnId);
     const secondary=other?.state==='valid'?JSON.stringify([other.value]):null;
     let group=a.combined.get(key);
     if(!group){group=new Set();a.combined.set(key,group);}
     if(repeats&&(secondary===null||group.has(null)||group.has(secondary)))a.unresolvedTies++;
     if(a.textUnits+(secondary?.length??1)>262144){a.limited=true;a.combined.clear();}
     else if(!group.has(secondary)){a.textUnits+=secondary?.length??1;group.add(secondary);}
    }
   }
  }
  if(binomial){
   const d=observation.get(spec.roles.defectiveCount[0]),n=observation.get(spec.roles.sampleSize[0]);
   if(d.state==='valid'&&n.state==='valid'&&d.value>n.value){
    crossViolations++;order.set(spec.roles.defectiveCount[0],'invalid');
    if(crossExamples.length<MAX_EXAMPLES)crossExamples.push({sourceRow:row+1,code:'DEFECTIVES_EXCEED_SAMPLE_SIZE'});
   }else if(d.state!=='valid'||n.state!=='valid')invalidCross++;
  }
  for(const pair of sets){
   let reason=null;
   for(const id of pair.ids){
    const state=order.get(id)??observation.get(id).state;
    if(state==='valid'||state==='missing'&&spec.policies.missingValues==='preserve')continue;
    if(reason===null||ORDER.indexOf(state)<ORDER.indexOf(reason))reason=state;
   }
   if(reason===null)pair.eligible++;else{pair.counts[reason]++;pair.excluded++;}
  }
  if((sample+1)%256===0||sample+1===examinedRows){
   abort();const now=performance.now();
   if(now-lastProgress>=250||sample+1===examinedRows){onProgress?.(sample+1,examinedRows);lastProgress=now;}
   if(now-lastYield>=8){await yieldToEventLoop();abort();lastYield=performance.now();}
  }
 }
 abort();
 const roleChecks=[...conditions.values()].map(a=>({
  roleId:a.rule.id,columnId:a.column.id,...a.measures,
  total:a.checks.some(check=>check.startsWith('total-'))||a.rule.id==='weight'&&spec.options.weightType==='frequency'?
   (Number.isFinite(a.total)?a.total:null):undefined,
  distinct:a.keys&&!a.limited?a.keys.size:undefined,duplicates:a.keys&&!a.limited?a.duplicates:undefined,
  cardinalityLimited:a.limited,decreasingRows:a.decreasingRows,unresolvedTies:a.unresolvedTies,examples:a.examples,checks:a.checks
 }));
 return {mode:exact?'exact':'sampled',totalRows,examinedRows,
  pairs:sets.map(({ids,...p})=>p),roleChecks,crossChecks:{defectivesExceedSampleSize:crossViolations,notEvaluable:invalidCross,examples:crossExamples},
  timeTiePolicy:matters};
}
