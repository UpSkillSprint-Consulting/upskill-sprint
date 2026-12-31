// Builds the split that a configuration asks for: the final test, and the folds inside the training rows.
// It decides from groups, times, repeats and, for equal class shares, classes. It never looks at an amount or a predictor.
// The contract then proves the plan. If the data cannot support the request, that is said; nothing weaker is used instead.
import {quantileRandom} from '../../quantile-random.mjs';
import {refuse} from '../contracts/base.mjs';
import {SPLIT_METHODS} from '../contracts/config.mjs';
import {LIMITS} from '../contracts/limits.mjs';
import {projectionFingerprint} from '../contracts/projection.mjs';
import {joinUnits,linksOf,matchSplitPlan,readMLSplitPlan} from '../contracts/split-plan.mjs';

const DAY=86400000,size=units=>units.reduce((sum,unit)=>sum+unit.rows.length,0),positions=units=>Uint32Array.from(units.flatMap(unit=>unit.rows)).sort();
function shuffle(items,random){
 const list=[...items];
 for(let last=list.length-1;last>0;last--){const other=Math.floor(random()*(last+1));[list[last],list[other]]=[list[other],list[last]];}
 return list;
}
/** Rows that must stay together, in the order of their first row. */
function unitsOf(count,keys,time){
 const units=new Map();
 for(let row=0;row<count;row++){
  const key=keys?keys[row]:row,unit=units.get(key)??units.set(key,{rows:[],first:Infinity,last:-Infinity}).get(key);
  unit.rows.push(row);if(time){unit.first=Math.min(unit.first,time[row]);unit.last=Math.max(unit.last,time[row]);}
 }
 return [...units.values()];
}
/**
 * Whole units that together come as close to `wanted` rows as they can. The first try takes units in shuffled order while they fit, which
 * is close enough unless units are very large. Then every reachable size is worked out, and the nearest one is used.
 */
function takeUnits(units,wanted,total){
 const quick=[];let held=0;
 for(const unit of units)if(held+unit.rows.length<=wanted){quick.push(unit);held+=unit.rows.length;}
 if(held&&wanted-held<=Math.max(1,total*LIMITS.splitTolerance/100))return quick;
 const from=new Int32Array(total+1).fill(-1);from[0]=units.length;
 units.forEach((unit,index)=>{for(let sum=total;sum>=unit.rows.length;sum--)if(from[sum]<0&&from[sum-unit.rows.length]>=0)from[sum]=index;});
 let best=-1;for(let sum=1;sum<total;sum++)if(from[sum]>=0&&(best<0||Math.abs(sum-wanted)<Math.abs(best-wanted)))best=sum;
 if(best<0)refuse('invalid','All rows belong together, so none can be held back for a final test');
 const taken=[];for(let sum=best;sum>0;sum-=units[from[sum]].rows.length)taken.push(units[from[sum]]);
 return taken;
}
/** The largest units first, each into the fold that is smallest so far. */
function evenFolds(units,folds,random){
 if(units.length<folds)refuse('invalid',`After the final test is held back, the training part has ${units.length} separate ${units.length===1?'group or row':'groups or rows'}, which is too few for ${folds} folds. The largest group in it has ${Math.max(...units.map(unit=>unit.rows.length))} rows. Use ${folds>2?'fewer folds or ':''}smaller groups`);
 const parts=Array.from({length:folds},()=>[]),sizes=new Array(folds).fill(0);
 for(const unit of shuffle(units,random).sort((a,b)=>b.rows.length-a.rows.length)){const place=sizes.indexOf(Math.min(...sizes));parts[place].push(unit);sizes[place]+=unit.rows.length;}
 return parts;
}
function shuffled(units,{testPercent,folds,seed}){
 const random=quantileRandom(seed),total=size(units),mixed=shuffle(units,random),test=new Set(takeUnits(mixed,total*testPercent/100,total)),train=units.filter(unit=>!test.has(unit));
 const parts=evenFolds(train,folds,random);
 return {holdout:{train:positions(train),test:positions([...test])},folds:parts.map(part=>({train:positions(parts.filter(other=>other!==part).flat()),check:positions(part)}))};
}
/**
 * How many rows of each class are held back when the final test has `wanted` rows, or null if that is impossible. The contract asks for less
 * than one row of difference from an equal share, at least one held-back row, and at least one training row for each fold. That leaves
 * one or two choices for each class, so starting low and giving the rest to the largest remainders finds an answer whenever there is one.
 */
function shareOut(classes,wanted,total,folds){
 const shares=classes.map(({code,rows})=>{
  const exact=rows.length*wanted/total,least=Math.max(1,Math.floor(exact));
  return {code,rows,exact,take:least,most:Math.min(rows.length-folds,Math.ceil(exact))};
 });
 let left=wanted-shares.reduce((sum,item)=>sum+item.take,0);
 if(left<0||shares.some(item=>item.take>item.most))return null;
 for(const item of shares.toSorted((a,b)=>(b.exact-b.take)-(a.exact-a.take)||a.code-b.code))if(left>0&&item.take<item.most){item.take++;left--;}
 return left?null:shares;
}
/** Every class is divided as evenly as whole rows allow. */
function stratified(codes,{testPercent,folds,seed},levels){
 const random=quantileRandom(seed),total=codes.length,asked=total*testPercent/100,nearest=Math.round(asked),classes=new Map();
 codes.forEach((code,row)=>classes.get(code)?.push(row)??classes.set(code,[row]));
 const mixed=[...classes].sort((a,b)=>a[0]-b[0]).map(([code,rows])=>({code,rows:shuffle(rows,random)})),rare=mixed.find(({rows})=>rows.length<=folds);
 if(rare)refuse('invalid',`Class "${levels[rare.code-1]}" has ${rare.rows.length} rows, which is too few for a final test and ${folds} folds. Use ${folds>2?'fewer folds or ':''}more rows of that class`);
 // Rounding the final test the other way can make room for a rare class. Both sizes are what was asked for, within one row.
 const shares=[...new Set([nearest,Math.floor(asked),Math.ceil(asked)])].filter(wanted=>wanted>0&&wanted<total).map(wanted=>shareOut(mixed,wanted,total,folds)).find(Boolean);
 if(!shares)refuse('invalid',`A final test of about ${nearest} rows cannot have an equal share of all ${mixed.length} classes and leave enough rows for ${folds} folds. Ask for another share${folds>2?', use fewer folds':''} or add rows of the rare classes`);
 const parts=Array.from({length:folds},()=>[]);let next=0;
 // Dealing goes on where the last class stopped, so the folds stay about the same size.
 for(const {rows,take} of shares)for(const row of rows.slice(take))parts[next++%folds].push(row);
 const sorted=rows=>Uint32Array.from(rows).sort(),train=parts.flat();
 return {holdout:{train:sorted(train),test:sorted(shares.flatMap(item=>item.rows.slice(0,item.take)))},folds:parts.map(part=>({train:sorted(parts.filter(other=>other!==part).flat()),check:sorted(part)}))};
}
/** Every moment at which a unit starts, in order, with the number of rows in units that started earlier. */
function startsOf(units){
 const starts=[];let begun=0;
 for(const unit of units.toSorted((a,b)=>a.first-b.first)){if(starts.at(-1)?.start!==unit.first)starts.push({start:unit.first,begun});begun+=unit.rows.length;}
 return starts;
}
/** Time order: train on the past, score the future. Whole units that end before a cut, less the gap, train. Units that start at or after it are scored. */
function ordered(units,{testPercent,folds,gapDays}){
 const total=size(units),wanted=total*testPercent/100,gap=gapDays*DAY,before=(list,cut)=>list.filter(unit=>unit.last+gap<cut);
 const cuts=startsOf(units).slice(1),ends=units.toSorted((a,b)=>a.last-b.last);let ended=0,learned=0;
 // Cuts only move later, so the training rows can be counted in one pass.
 for(const item of cuts){while(ended<ends.length&&ends[ended].last+gap<item.start)learned+=ends[ended++].rows.length;item.learned=learned;item.held=total-item.begun;}
 const inside=item=>item.learned&&Math.abs(item.held-wanted)<=Math.max(1,total*LIMITS.splitTolerance/100)&&Math.abs(item.held/(item.held+item.learned)*100-testPercent)<=LIMITS.splitTolerance;
 const near=[cuts.filter(item=>item.held<=wanted).sort((a,b)=>b.held-a.held)[0],cuts.filter(item=>item.held>=wanted).sort((a,b)=>a.held-b.held)[0]].filter(Boolean).sort((a,b)=>Math.abs(a.held-wanted)-Math.abs(b.held-wanted));
 if(!near.length)refuse('invalid','All rows have the same time, so there is no later part to hold back');
 // If neither fits, the nearest one goes to the contract, which explains why it is refused.
 const cut=(near.find(inside)??near[0]).start,test=units.filter(unit=>unit.first>=cut),train=before(units,cut);
 if(!train.length)refuse('invalid','No row is early enough to train on. Use a shorter gap or a smaller final test');
 const own=startsOf(train),block=size(train)/(folds+1);
 if(own.length<=folds)refuse('invalid',`The training rows start at ${own.length} different times, which is too few for ${folds} folds in time order. Use fewer folds`);
 // Each fold starts where about one more block of rows has begun. Starts always move forward and leave enough moments for the folds after it.
 const points=[];
 for(let fold=1,at=0;fold<=folds;fold++){
  let best=at+1;
  for(let index=at+1;index<=own.length-1-(folds-fold);index++)if(Math.abs(own[index].begun-block*fold)<Math.abs(own[best].begun-block*fold))best=index;
  points.push(own[best].start);at=best;
 }
 const scored=index=>train.filter(unit=>unit.first>=points[index]&&unit.last<(points[index+1]??Infinity));
 // A group that runs into the next fold is left out. If it was the first one, the fold really starts later. Starts only move later, so this ends.
 for(let moved=true;moved;){
  moved=false;
  points.forEach((start,index)=>{const first=scored(index).reduce((least,unit)=>Math.min(least,unit.first),Infinity);if(first>start&&first<Infinity){points[index]=first;moved=true;}});
 }
 return {holdout:{train:positions(train),test:positions(test)},folds:points.map((start,index)=>{
  const check=scored(index),learn=before(train,start);
  if(!check.length||!learn.length)refuse('invalid',`Fold ${index+1} would have no rows to ${learn.length?'check':'train on'}. Use a shorter gap, fewer folds or smaller groups`);
  return {train:positions(learn),check:positions(check)};
 })};
}
/** Returns a plan that has passed the contract for exactly this configuration and data. The same seed gives the same plan. */
export function planSplit(config,projection){
 const {split,roles}=config,rule=SPLIT_METHODS[split.method],column=id=>projection.columns.find(item=>item.columnId===id),hash=projectionFingerprint(projection);
 let parts;
 if(split.method==='stratified'){
  if(linksOf(projection))refuse('invalid','Repeats cannot be kept together in a split with equal class shares. Remove them, or choose a grouped or random split');
  const {codes,levels}=column(roles.target);parts=stratified(codes,split,levels);
 }else{
  const group=rule.group?column(roles.group):null,time=rule.time?column(roles.time).values:null,units=unitsOf(projection.rowCount,joinUnits(group&&(group.codes??group.values),linksOf(projection)),time);
  parts=time?ordered(units,split):shuffled(units,split);
 }
 return matchSplitPlan(readMLSplitPlan({kind:'ml-split-plan',schemaVersion:1,source:config.source,projection:hash,method:split.method,seed:split.seed,gapDays:split.gapDays,...parts}),config,projection,hash);
}
