// Which rows train, which rows check and which rows are held back. This module does not build a split; it proves that one is safe to use.
import {contract,fingerprint,hash,header,integer,list,number,oneOf,record,refuse} from './base.mjs';
import {readSource,SPLIT_METHODS} from './config.mjs';
import {LIMITS} from './limits.mjs';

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
/**
 * Checks a plan against its data. Any overlap, leak or gap in coverage is refused. There is no fallback to a weaker split.
 * Pass the already checked configuration and projection, and the projection's own fingerprint.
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
   const seen=new Set(Array.from(learn,row=>groups[row]));
   if(score.some(row=>seen.has(groups[row])))refuse('invalid',`${name} has the same group in training and scoring`);
  }
  if(time){
   const last=learn.reduce((most,row)=>Math.max(most,time[row]),-Infinity),first=score.reduce((least,row)=>Math.min(least,time[row]),Infinity);
   if(!(last+plan.gapDays*DAY<first))refuse('invalid',`${name} trains on rows that are not earlier than the rows it scores`);
  }
 }
 const all=plan.holdout.train.length+plan.holdout.test.length;
 // Only a split in time order may leave rows out, to make room for the gap.
 if(!time&&all!==rows)refuse('invalid','The split leaves rows out');
 const checked=new Set();
 plan.folds.forEach((fold,index)=>{
  if([...fold.train,...fold.check].some(row=>!training.has(row)))refuse('invalid',`Fold ${index+1} uses a held-back row`);
  for(const row of fold.check){if(checked.has(row))refuse('invalid','A row is checked in more than one fold');checked.add(row);}
  if(!time&&fold.train.length+fold.check.length!==training.size)refuse('invalid',`Fold ${index+1} leaves rows out`);
 });
 if(!time&&checked.size!==training.size)refuse('invalid','Some training rows are never checked');
 if(config.task==='classification'){
  const {codes}=column('target'),classes=new Set(codes);
  for(const [name,learn] of sets)if(new Set(Array.from(learn,row=>codes[row])).size!==classes.size)refuse('invalid',`${name} has a class with no training rows`);
  if(plan.method==='stratified')for(const code of classes){
   const counts=plan.folds.map(fold=>fold.check.reduce((sum,row)=>sum+(codes[row]===code),0));
   if(Math.max(...counts)-Math.min(...counts)>1)refuse('invalid','The folds do not have equal class shares');
  }
 }
 return plan;
}
