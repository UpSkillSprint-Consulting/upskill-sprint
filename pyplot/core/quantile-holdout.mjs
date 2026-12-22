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
export const QUANTILE_VALIDATION_LABELS=Object.freeze({
 explicit:'Selected test rows',random:'Random holdout',group:'Group holdout',time:'Ordered holdout',
 kfold:'K-fold cross-validation','group-kfold':'Grouped cross-validation',rolling:'Rolling-origin cross-validation',
});
const foldTypes=['kfold','group-kfold','rolling'];
const validSeed=seed=>Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff;
const validFraction=fraction=>Number.isFinite(fraction)&&fraction>0&&fraction<1;
const unique=values=>Array.isArray(values)&&values.length>0&&values.length<=limits.maxRows&&new Set(values).size===values.length;
export function normalizeQuantileValidation(input){
 const kind=input?.kind;
 if(!Object.hasOwn(QUANTILE_VALIDATION_LABELS,kind))fail('Choose a supported quantile validation method.');
 const extra={
  explicit:['testRows'],random:['testFraction','seed'],group:['columnId','testGroups'],
  time:['columnId','cutoff','gap'],kfold:['folds','repeats','seed'],'group-kfold':['columnId','folds','seed'],
  rolling:['columnId','folds','gap'],
 };
 checkFields(input,['kind',...extra[kind]],code);
 const {columnId,folds=5,repeats=1,seed=5489,gap=0,cutoff,testRows,testGroups,testFraction=.25}=input;
 if(extra[kind].includes('columnId')&&(typeof columnId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(columnId)))
  fail('Choose a worksheet group or order column.');
 if(foldTypes.includes(kind)&&(!Number.isInteger(folds)||folds<2||folds>10)||
    kind==='kfold'&&(!Number.isInteger(repeats)||repeats<1||repeats>3)||
    extra[kind].includes('seed')&&!validSeed(seed)||
    extra[kind].includes('gap')&&(!Number.isFinite(gap)||gap<0)||
    kind==='time'&&!Number.isFinite(cutoff)||kind==='random'&&!validFraction(testFraction))
  fail('Enter valid folds, repeats, seed, fraction, cutoff and gap for the chosen method.');
 if(kind==='explicit'&&(!unique(testRows)||Array.from(testRows).some(row=>!Number.isSafeInteger(row)||row<1)))
  fail('Choose distinct positive worksheet row numbers.');
 if(kind==='group'&&(!unique(testGroups)||Array.from(testGroups).some(value=>!groupKey(value))))
  fail('Choose distinct nonmissing test groups.');
 const values={columnId,folds,repeats,seed,gap,cutoff,testRows,testGroups,testFraction};
 return {kind,...Object.fromEntries(extra[kind].map(key=>[key,Array.isArray(values[key])?[...values[key]]:values[key]]))};
}

function shuffle(items,random,count=items.length){
 for(let i=0;i<count;i++){
  const next=i+Math.floor(random()*(items.length-i));
  [items[i],items[next]]=[items[next],items[i]];
 }
 return items;
}

function partitionRows(rows,classify){
 const partition={train:[],test:[],gap:[]};
 for(const row of rows)partition[classify(row)]?.push(row.rowId);
 if(!partition.train.length||!partition.test.length)fail('The holdout must leave eligible rows in both training and test.');
 return partition;
}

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
  if(!validFraction(testFraction)||!validSeed(seed))
   fail('Choose a test fraction between zero and one and a valid integer seed.');
  const count=Math.max(1,Math.min(rows.length-1,Math.round(rows.length*testFraction)));
  shuffle(rowIds,quantileRandom(seed),count);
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
 return partitionRows(rows,classify);
}

export function planQuantileValidation(rows,options){
 const normalized=normalizeQuantileValidation(options);
 const {kind,folds,seed,repeats=1,gap}=normalized;
 if(!foldTypes.includes(kind)){
  const {columnId,...split}=normalized;
  if(kind==='explicit'){
   const ids=new Map(rows.map(row=>[row.sourceRow,row.rowId]));
   split.testRows=options.testRows.map(row=>ids.get(row));
  }
  return [{repeat:1,fold:1,...planQuantileHoldout(rows,split)}];
 }
 const random=quantileRandom(seed);
 const splits=[];
 if(kind==='rolling'){
  if(rows.some(row=>!Number.isFinite(row.time)))fail('Every eligible row needs a finite order value.');
  const times=[...new Set(rows.map(row=>row.time))].sort((a,b)=>a-b);
  if(times.length<=folds)fail('Rolling validation needs at least one more distinct order value than folds.');
  for(let i=1;i<=folds;i++){
   const start=times[Math.floor(i*times.length/(folds+1))];
   const end=times[Math.floor((i+1)*times.length/(folds+1))]??Infinity;
   splits.push({repeat:1,fold:i,...partitionRows(rows,row=>row.time>=end?null:row.time>=start?'test':
    row.time>=start-gap?'gap':'train')});
  }
  return splits;
 }
 const groups=new Map();
 for(const row of rows){
  const key=kind==='group-kfold'?row.group:row.rowId;
  if(!groupKey(key))fail('Every eligible row needs a valid grouping value.');
  groups.set(key,(groups.get(key)??0)+1);
 }
 if(groups.size<folds)fail('Choose at least as many rows or groups as folds.');
 for(let repeat=1;repeat<=repeats;repeat++){
  const buckets=Array.from({length:folds},()=>({count:0,keys:new Set()}));
  const ordered=shuffle([...groups],random).sort((a,b)=>b[1]-a[1]);
  for(const [key,count] of ordered){
   const bucket=buckets.reduce((best,item)=>item.count<best.count?item:best);
   bucket.keys.add(key);bucket.count+=count;
  }
  for(const [i,bucket] of buckets.entries())splits.push({repeat,fold:i+1,...partitionRows(rows,row=>
   bucket.keys.has(kind==='group-kfold'?row.group:row.rowId)?'test':'train')});
 }
 return splits;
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
