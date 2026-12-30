// Which rows train, which rows check and which rows are held back. This module does not build a split; it proves that one is safe to use.
import {contract,fingerprint,hash,header,integer,list,number,oneOf,record,refuse} from './base.mjs';
import {readSource,SPLIT_METHODS} from './config.mjs';
import {LIMITS} from './limits.mjs';
import {CELL} from './projection.mjs';

const DAY=86400000;
/** Row positions in the projection: at least one, in rising order, so no row can repeat. */
const positions=(value,at)=>{
 if(!(value instanceof Uint32Array)||!(value.buffer instanceof ArrayBuffer)||!value.length)refuse('invalid',`${at} must be a list of row positions`);
 if(value.length>LIMITS.rows)refuse('limit',`${at} has too many rows`);
 for(let index=1;index<value.length;index++)if(value[index]<=value[index-1])refuse('invalid',`${at} must be in rising order without repeats`);
 return value.slice();
};
export const readMLSplitPlan=contract('ml-split-plan',{1:record({
 ...header('ml-split-plan',1),source:readSource,projection:hash,method:oneOf(Object.keys(SPLIT_METHODS)),seed:integer(0,0xffffffff),gapDays:number(0,LIMITS.gapDays),
 holdout:record({train:positions,test:positions}),folds:list(record({train:positions,check:positions}),{min:2,max:LIMITS.folds})
})});
export function splitFingerprint(plan){
 return fingerprint({...plan,holdout:plan.holdout.train.length,folds:plan.folds.map(fold=>fold.train.length)},[plan.holdout.train,plan.holdout.test,...plan.folds.flatMap(fold=>[fold.train,fold.check])]);
}

/** Rows that must stay together: a whole group, or a single row when there are no groups. */
function unitsOf(rows,groups,time){
 const units=new Map();
 for(const row of rows){
  const key=groups?groups[row]:row,unit=units.get(key)??units.set(key,{rows:[],first:Infinity,last:-Infinity}).get(key);
  unit.rows.push(row);
  if(time){unit.first=Math.min(unit.first,time[row]);unit.last=Math.max(unit.last,time[row]);}
 }
 return [...units.values()];
}
const count=(rows,keep)=>rows.reduce((sum,row)=>sum+(keep(row)?1:0),0);
const largest=units=>Math.max(...units.map(unit=>unit.rows.length));

/**
 * Size of the final test. Rows can be rounded, but whole groups cannot be divided, so:
 * - too small is allowed only if no training unit would still fit in the shortfall;
 * - too large is allowed only if no held-back unit could be returned without falling short;
 * - and never by more than LIMITS.splitTolerance percentage points. Past that, the data cannot support the request.
 */
function checkHoldoutSize(units,test,wanted,total){
 const held=units.filter(unit=>test.has(unit.rows[0])),kept=units.filter(unit=>!test.has(unit.rows[0])),difference=test.size-wanted;
 const smallest=list=>Math.min(...list.map(unit=>unit.rows.length));
 if(difference<0&&smallest(kept)<=-difference||difference>0&&smallest(held)<=difference||Math.abs(difference)>Math.max(1,total*LIMITS.splitTolerance/100))
  refuse('invalid',`The final test holds ${test.size} rows, not about ${Math.round(wanted)} as requested`);
}
/** Equal class shares: each class is divided as evenly as whole rows allow, and every part has every class. */
function checkClassShares(plan,codes){
 const classes=new Set(codes),all=plan.holdout.train.length+plan.holdout.test.length;
 for(const code of classes){
  const is=row=>codes[row]===code,test=count(plan.holdout.test,is),training=count(plan.holdout.train,is),share=(test+training)*plan.holdout.test.length/all;
  if(!test||Math.abs(test-share)>=1)refuse('invalid','The final test does not have equal class shares');
  for(const fold of plan.folds){
   const checked=count(fold.check,is);
   if(!checked||Math.abs(checked-training/plan.folds.length)>=1)refuse('invalid','The folds do not have equal class shares');
  }
 }
}
/**
 * Time order. The first scored moment decides everything: whole units before it (less the gap) train, whole units from it on are scored.
 * A row may be left out only if it falls in the gap, or belongs to a group that has rows on both sides of a cut.
 */
function checkTimeOrder(plan,units,time,wanted,total){
 const gap=plan.gapDays*DAY,start=rows=>rows.reduce((least,row)=>Math.min(least,time[row]),Infinity),cut=start(plan.holdout.test);
 const place=(list,name,learn,score,from,to)=>{
  for(const {rows,first,last} of list){
   const learns=last+gap<from,scores=first>=from&&last<to,row=rows[0];
   if(learns!==learn.has(row))refuse('invalid',learns?`${name} leaves out training rows without a reason`:`${name} trains on rows that are not earlier than the rows it scores`);
   if(scores!==score.has(row))refuse('invalid',scores?`${name} leaves out rows it should score`:`${name} scores rows outside its own period`);
  }
 };
 place(units,'The final test',new Set(plan.holdout.train),new Set(plan.holdout.test),cut,Infinity);
 // Rows on or after the cut, including groups that straddle it. Moving the cut can change this only by one moment or one group.
 const late=units.filter(unit=>unit.last>=cut),after=late.reduce((sum,unit)=>sum+count(unit.rows,row=>time[row]>=cut),0),moments=new Map();
 for(const unit of units)for(const row of unit.rows)moments.set(time[row],(moments.get(time[row])??0)+1);
 const split=late.filter(unit=>unit.first<cut).reduce((sum,unit)=>sum+unit.rows.length,0),step=Math.max(largest(units),...moments.values());
 if(Math.abs(after-wanted)>Math.min(step+split,Math.max(1,total*LIMITS.splitTolerance/100)))refuse('invalid',`The final test covers ${after} of the latest rows, not about ${Math.round(wanted)} as requested`);
 // Folds move forward through the training rows, in about equal blocks: one to start from, then one for each fold.
 const training=new Set(plan.holdout.train),own=units.filter(unit=>training.has(unit.rows[0])),starts=plan.folds.map(fold=>start(fold.check)),block=training.size/(plan.folds.length+1);
 if(starts.some((value,index)=>index&&value<=starts[index-1]))refuse('invalid','The folds are not in time order');
 plan.folds.forEach((fold,index)=>{
  const to=starts[index+1]??Infinity,name=`Fold ${index+1}`;
  place(own,name,new Set(fold.train),new Set(fold.check),starts[index],to);
  const straddling=own.filter(unit=>unit.first<starts[index]&&unit.last>=starts[index]||unit.first<to&&unit.last>=to).reduce((sum,unit)=>sum+unit.rows.length,0);
  if(Math.abs(fold.check.length-block)>step+straddling)refuse('invalid',`${name} checks ${fold.check.length} rows, not about ${Math.round(block)}`);
 });
}
/**
 * Checks a plan against its data and configuration. Any overlap, leak, unexplained omission or wrong size is refused.
 * There is no fallback to a weaker split. Pass the already checked configuration and projection, and the projection's fingerprint.
 */
export function matchSplitPlan(plan,config,projection,projectionHash){
 const {split,roles}=config,rule=SPLIT_METHODS[plan.method],rows=projection.rowCount,column=name=>projection.columns.find(item=>item.columnId===roles[name]);
 if(plan.projection!==projectionHash||plan.source.datasetId!==config.source.datasetId||plan.source.version!==config.source.version)refuse('mismatch','This split was made for other data');
 if(plan.method!==split.method||plan.seed!==split.seed||plan.gapDays!==split.gapDays||plan.folds.length!==split.folds)refuse('mismatch','This split does not follow the configuration');
 const group=rule.group?column('group'):null,groups=group&&(group.codes??group.values),time=rule.time?column('time').values:null;
 const sets=[['The final test',plan.holdout.train,plan.holdout.test],...plan.folds.map((fold,index)=>[`Fold ${index+1}`,fold.train,fold.check])];
 const training=new Set(plan.holdout.train);
 for(const [name,learn,score] of sets){
  if(learn.at(-1)>=rows||score.at(-1)>=rows)refuse('invalid',`${name} names a row that does not exist`);
  const learned=new Set(learn);
  if(score.some(row=>learned.has(row)))refuse('invalid',`${name} uses a row for both training and scoring`);
  if(groups){
   const seen=new Set(Array.from(learn,row=>groups[row])),scored=new Set(Array.from(score,row=>groups[row]));
   if([...scored].some(value=>seen.has(value)))refuse('invalid',`${name} has the same group in training and scoring`);
   const used=[...learn,...score].length,whole=(name==='The final test'?Array.from({length:rows},(_,row)=>row):[...training]).filter(row=>seen.has(groups[row])||scored.has(groups[row])).length;
   if(used!==whole)refuse('invalid',`${name} uses only part of a group`);
  }
 }
 const checked=new Set();
 plan.folds.forEach((fold,index)=>{
  if([...fold.train,...fold.check].some(row=>!training.has(row)))refuse('invalid',`Fold ${index+1} uses a held-back row`);
  for(const row of fold.check){if(checked.has(row))refuse('invalid','A row is checked in more than one fold');checked.add(row);}
 });
 const units=unitsOf(Array.from({length:rows},(_,row)=>row),groups,time),wanted=rows*split.testPercent/100;
 if(time)checkTimeOrder(plan,units,time,wanted,rows);
 else{
  // Without time order there is no reason to leave any row out.
  if(training.size+plan.holdout.test.length!==rows)refuse('invalid','The split leaves rows out');
  if(plan.folds.some(fold=>fold.train.length+fold.check.length!==training.size))refuse('invalid','A fold leaves rows out');
  if(checked.size!==training.size)refuse('invalid','Some training rows are never checked');
  checkHoldoutSize(units,new Set(plan.holdout.test),wanted,rows);
  // Even folds: within one row, one group, or one row for each class.
  const classes=plan.method==='stratified'?new Set(column('target').codes).size:0,step=groups?largest(units.filter(unit=>training.has(unit.rows[0]))):Math.max(1,classes);
  if(plan.folds.some(fold=>Math.abs(fold.check.length-training.size/plan.folds.length)>step))refuse('invalid','The folds are not about the same size');
 }
 if(config.task==='classification'){
  const {codes}=column('target'),classes=new Set(codes);
  for(const [name,learn] of sets)if(new Set(Array.from(learn,row=>codes[row])).size!==classes.size)refuse('invalid',`${name} has a class with no training rows`);
  if(plan.method==='stratified')checkClassShares(plan,codes);
 }
 // A predictor that is blank throughout a training set cannot be filled, and scikit-learn would quietly drop it.
 for(const {columnId} of roles.predictors){
  const {flags}=projection.columns.find(item=>item.columnId===columnId);
  for(const [name,learn] of sets)if(learn.every(row=>flags[row]===CELL.missing||flags[row]===CELL.invalid))refuse('invalid',`${name} has a predictor with no usable training values`);
 }
 return plan;
}
