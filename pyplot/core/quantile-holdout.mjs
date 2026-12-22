import {DataError} from './data-error.mjs';
import {MULTIVARIABLE_QUANTILE_ADAPTER as limits} from './quantile-multivariable-adapter.mjs';
import {quantileRandom} from './quantile-random.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_QUANTILE_HOLDOUT';
const fail=message=>{throw new DataError(code,message);};
const groupKey=value=>typeof value==='string'&&value!==''||typeof value==='boolean'||Number.isFinite(value);
const fields={
 explicit:['kind','testRows'],random:['kind','testFraction','seed'],
 group:['kind','testGroups'],time:['kind','cutoff','gap'],
};

function knownSelection(values,available,message){
 if(!Array.isArray(values)||!values.length||values.length!==new Set(values).size||
    Array.from(values).some(value=>!available.has(value)))fail(message);
 return new Set(values);
}

// Accept the complete, eligible worksheet identities before fitting any transformations.
export function planQuantileHoldout(rows,options){
 if(!Object.hasOwn(fields,options?.kind))fail('Choose an explicit, random, grouped or ordered holdout.');
 checkFields(options,fields[options.kind],code);
 if(!Array.isArray(rows)||rows.length<2||rows.length>limits.maxRows)
  fail('Holdout needs 2 to '+limits.maxRows+' eligible rows.');
 const rowIds=Array.from(rows,row=>row?.rowId);
 const ids=new Set(rowIds);
 if(ids.size!==rows.length||rowIds.some(id=>typeof id!=='string'||!id))
  fail('Holdout rows need distinct worksheet row identifiers.');
 let classify;
 if(options.kind==='explicit'){
  const test=knownSelection(options.testRows,ids,'Choose distinct eligible test rows.');
  classify=row=>test.has(row.rowId)?'test':'train';
 }else if(options.kind==='random'){
  const {testFraction,seed}=options;
  if(!Number.isFinite(testFraction)||testFraction<=0||testFraction>=1||
     !Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)
   fail('Choose a test fraction between zero and one and a valid integer seed.');
  const count=Math.max(1,Math.min(rows.length-1,Math.round(rows.length*testFraction)));
  const random=quantileRandom(seed);
  for(let i=0;i<count;i++){
   const next=i+Math.floor(random()*(rowIds.length-i));
   [rowIds[i],rowIds[next]]=[rowIds[next],rowIds[i]];
  }
  const test=new Set(rowIds.slice(0,count));
  classify=row=>test.has(row.rowId)?'test':'train';
 }else if(options.kind==='group'){
  if(rows.some(row=>!groupKey(row.group)))fail('Every eligible row needs a valid group for grouped holdout.');
  const groups=new Set(rows.map(row=>row.group));
  const test=knownSelection(options.testGroups,groups,'Choose distinct test groups found among eligible rows.');
  classify=row=>test.has(row.group)?'test':'train';
 }else{
  const {cutoff,gap=0}=options;
  if(!Number.isFinite(cutoff)||!Number.isFinite(gap)||gap<0||
     rows.some(row=>!Number.isFinite(row.time)))
   fail('Choose finite ordered values, a cutoff and a nonnegative gap.');
  const trainEnd=cutoff-gap;
  classify=row=>row.time>=cutoff?'test':row.time>=trainEnd?'gap':'train';
 }
 const partition={train:[],test:[],gap:[]};
 for(const row of rows)partition[classify(row)].push(row.rowId);
 if(!partition.train.length||!partition.test.length)fail('The holdout must leave eligible rows in both training and test.');
 return partition;
}

export function scoreQuantileHoldout(q,training,observed,predicted){
 if(!Number.isFinite(q)||q<=0||q>=1||[training,observed,predicted].some(
  values=>!(values instanceof Float64Array)||!values.length||values.some(value=>!Number.isFinite(value)))||
  observed.length!==predicted.length)
  fail('Supply a quantile, finite training responses and aligned test responses and predictions.');
 const ranked=training.slice().sort();
 const baseline=ranked[Math.ceil(q*ranked.length)-1];
 const loss=(actual,estimate)=>{
  const residual=actual-estimate;
  return residual<0?(q-1)*residual:q*residual;
 };
 let meanLoss=0,baselineLoss=0,below=0,ties=0;
 for(const [i,actual] of observed.entries()){
  meanLoss+=loss(actual,predicted[i])/observed.length;
  baselineLoss+=loss(actual,baseline)/observed.length;
  if(actual<predicted[i])below++;
  if(actual===predicted[i])ties++;
 }
 if(!Number.isFinite(meanLoss)||!Number.isFinite(baselineLoss))fail('Test loss exceeds numerical precision.');
 const improvement=1-meanLoss/baselineLoss;
 return {q,observations:observed.length,baseline,meanLoss,baselineLoss,
  improvement:baselineLoss>0&&Number.isFinite(improvement)?improvement:null,
  strictCoverage:below/observed.length,inclusiveCoverage:(below+ties)/observed.length,ties};
}
