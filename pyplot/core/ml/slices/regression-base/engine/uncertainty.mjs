// How far the scores of a final test could be off. It works from the saved predictions alone: no training, no scoring and no Python. The same
// saved result always gives the same answer, so nothing extra has to be stored.
import {quantileRandom} from '../../../../quantile-random.mjs';
import {refuse} from '../../../contracts/base.mjs';
import {configHash,SPLIT_METHODS} from '../../../contracts/config.mjs';
import {isRecorded} from '../../../contracts/ledger.mjs';
import {matchProjection,projectionFingerprint,readMLProjection} from '../../../contracts/projection.mjs';
import {readMLResult} from '../../../contracts/result.mjs';
import {makeRunContext} from '../../../contracts/run-context.mjs';
import {joinUnits,linksOf,matchSplitPlan,readMLSplitPlan,splitFingerprint} from '../../../contracts/split-plan.mjs';
import {regressionManifest} from './methods.mjs';

export const LEVEL=.95,DRAWS=1999;
/** With fewer groups than this an interval leaves out the true score too often. coverage.json in the reference folder holds the measured shares. */
export const LEAST=20;
/** Divides by a power of two, so that squares stay in range. Two steps, because one power can be too large to write. */
const shift=(value,power)=>value*2**Math.trunc(power/2)*2**(power-Math.trunc(power/2));
const powerOf=values=>{const most=values.reduce((largest,value)=>Math.max(largest,Math.abs(value)),0);return most?Math.floor(Math.log2(most)):0;};
const shrink=values=>{const power=powerOf(values);return [values.map(value=>shift(value,-power)),power];};
const sum=values=>values.reduce((total,value)=>total+value,0);
/**
 * The logarithm of each error measure and how much it varies, from sums for each unit: rows, absolute errors, squared errors, and distance
 * and squared distance of the target from its average. Each of the three is a ratio of two sums, so every unit has a share in it that can be worked out.
 */
function measure(units,drawn){
 const size=drawn.length,total=[0,0,0,0,0];for(const unit of drawn)for(let part=0;part<5;part++)total[part]+=units[unit][part];
 const [rows,absolute,squares,distance,square]=total,middle=distance/rows,spread=square-distance*middle,vary=[0,0,0];
 for(const unit of drawn){
  const [count,own,error,far,wide]=units[unit];
  vary[0]+=(.5*(error/squares-count/rows))**2;vary[1]+=(own/absolute-count/rows)**2;vary[2]+=(error/squares-(wide-2*middle*far+middle*middle*count)/spread)**2;
 }
 return {total:squares,logs:[.5*Math.log(squares/rows),Math.log(absolute/rows),Math.log(squares/spread)],errors:vary.map(value=>Math.sqrt(value*size/(size-1)))};
}
/** The value below which this share of a sorted list lies, between two neighbours if needed. */
function quantile(sorted,share){const place=(sorted.length-1)*share,low=Math.floor(place),high=Math.ceil(place);return sorted[low]+(sorted[high]-sorted[low])*(place-low);}

/**
 * Proves that a saved result belongs to this data, this split and the final test that the project recorded. The contracts do the work: the split
 * has to be the original one and keep its rules, each prediction has to be for a held-back row, all of them, with the target that the worksheet
 * has there. Changed predictions show in the record of final tests, which holds the hash of every finished result.
 */
function proved({config,data,plan,given,ledger}){
 const result=readMLResult(given),tested=result.predictions.find(item=>item.from==='final-test');
 if(result.state!=='evaluated'||!tested)refuse('state','There is no finished final test');
 if(configHash(config)!==result.config||projectionFingerprint(data)!==result.projection)refuse('mismatch','This result was made with other data or another configuration');
 const projection=matchProjection(readMLProjection(data),config),split=matchSplitPlan(readMLSplitPlan(plan),config,projection,result.projection);
 if(splitFingerprint(split)!==result.split)refuse('mismatch','This result was made with another split');
 const context=makeRunContext({config,projection,split,manifest:regressionManifest(result.runtime)});
 if(['train','test','leftOut'].some(key=>result.rows[key]!==context.rows[key]))refuse('mismatch','The row counts of this result are not those of its split');
 if(tested.rows.length!==tested.total)refuse('invalid','Some held-back rows have no prediction');
 context.checkFinalTest({predictions:tested,scores:result.finalTest.scores});
 if(!isRecorded(ledger,result))refuse('mismatch','This is not the result that the project recorded for its final test');
 return {result,tested,projection};
}
const LATER='The held-back rows are one later period. Rows that are close in time are often alike, so an interval from these rows alone would look too sure';
/**
 * An interval for each score of the final test, or the reason why there is none. `config`, `projection`, `split` and `result` are those of the
 * finished run, and `ledger` is the record of final tests in the project. All of them have to belong together, whatever the answer is. Whole groups are drawn again and again, or single rows if the person said that the rows are independent. Rows that were kept together
 * because they repeat are drawn together. Each draw is compared with its own variation (a bootstrap-t on the logarithm of the error), which
 * comes much closer to the promised level than plain percentiles.
 */
export function finalTestUncertainty({config,projection:data,split:plan,result:given,ledger}){
 const {result,tested,projection}=proved({config,data,plan,given,ledger});
 const rule=SPLIT_METHODS[config.split.method],column=rule.group?projection.columns.find(item=>item.columnId===config.roles.group):null,links=linksOf(projection),keys=joinUnits(column&&(column.codes??column.values),links),places=new Map();
 const unitOf=tested.rows.map(row=>{const key=keys?keys[row]:row;if(!places.has(key))places.set(key,places.size);return places.get(key);}),count=places.size,sizes=new Array(count).fill(0);for(const unit of unitOf)sizes[unit]++;
 // Groups of very different size count as fewer: one that holds half of the rows decides most of the score.
 const effective=tested.rows.length**2/sum(sizes.map(size=>size*size)),[unit,several]=column?['group','groups']:links?['set of repeated rows','sets of repeated rows']:['row','rows'];
 const notes=['It is about the model as it was trained, on new rows like the held-back ones. It is not a range for a single prediction',
  '95% is the nominal level, not a promise. The real share can be substantially lower if a few errors are much larger than the rest, and also with few groups',
  ...(column?['It assumes that the groups are independent of each other. Groups that share a cause, such as the same week or the same supplier, make it look too sure']
   :rule.independent?[`It holds only if the ${several} are independent of each other, as was confirmed for this split`]:[]),
  ...(result.finalTest.reuse==='unused'?[]:['These held-back rows may have been used before, so the scores and their intervals can look better than they are'])];
 const say=intervals=>Object.freeze({level:LEVEL,draws:DRAWS,seed:config.split.seed,unit,units:count,effective:Math.round(effective*10)/10,rows:tested.rows.length,intervals:Object.freeze(intervals.map(item=>Object.freeze(item))),notes:Object.freeze(notes)});
 const none=reason=>({low:null,high:null,reason}),every=reason=>say(result.finalTest.scores.map(({measure:id,score})=>({measure:id,...none(score.reason??reason)})));
 const [errors,power]=shrink(tested.actual.map((value,index)=>value-tested.predicted[index])),[near]=shrink(tested.actual),[apart,own]=shrink(near.map(value=>value-near[0])),average=sum(apart)/apart.length,base=powerOf(tested.actual)+own;
 const units=Array.from({length:count},()=>[0,0,0,0,0]);
 unitOf.forEach((place,index)=>{const error=errors[index],far=apart[index]-average,item=units[place];item[0]++;item[1]+=Math.abs(error);item[2]+=error*error;item[3]+=far;item[4]+=far*far;});
 const order=['rmse','mae','r2'],whole=measure(units,units.map((_,index)=>index)),back=(log,index)=>index===2?1-shift(Math.exp(log),2*(power-base)):shift(Math.exp(log),power);
 // Before any answer, also one that gives no interval: the scores have to be those of these predictions.
 for(const {measure:id,score} of result.finalTest.scores){
  const index=order.indexOf(id);if(index<0||score.value===null)continue;
  const found=whole.total?back(whole.logs[index],index):id==='r2'?1:0;
  if(Number.isFinite(found)&&Math.abs(found-score.value)>1e-9*Math.max(Math.abs(score.value),id==='r2'?1:0))refuse('mismatch','The saved score does not follow from the saved predictions');
 }
 if(rule.time)return every(LATER);
 if(effective<LEAST)return every(`The held-back rows come from ${count===1?`one ${unit}`:`${count} ${several}`}${Math.round(effective)<count?`, and because of their sizes they count as about ${Math.round(effective)}`:''}. An interval needs at least ${LEAST}`);
 const random=quantileRandom(config.split.seed),ratios=[[],[],[]],drawn=new Uint32Array(count);
 for(let draw=0;draw<DRAWS;draw++){
  for(let index=0;index<count;index++)drawn[index]=Math.floor(random()*count);
  const one=measure(units,drawn);one.logs.forEach((log,index)=>ratios[index].push((log-whole.logs[index])/one.errors[index]));
 }
 const tail=(1-LEVEL)/2;
 return say(result.finalTest.scores.map(({measure:id,score})=>{
  const index=order.indexOf(id);
  if(index<0)return {measure:id,...none('There is no interval for this measure yet')};
  if(score.value===null)return {measure:id,...none(score.reason)};
  if(!whole.total)return {measure:id,...none('The predictions have no error at all, so there is nothing to work an interval out from')};
  // Shares that are all the same, or draws without any variation, say nothing about how much the score could differ.
  if(!(whole.errors[index]>1e-12)||!ratios[index].every(Number.isFinite))return {measure:id,...none(`The errors or the actual values of the ${several} are too much alike to work an interval out from them`)};
  const sorted=Float64Array.from(ratios[index]).sort(),ends=[1-tail,tail].map(share=>back(whole.logs[index]-quantile(sorted,share)*whole.errors[index],index)).sort((a,b)=>a-b);
  return ends.every(Number.isFinite)&&ends[0]<ends[1]&&(id==='r2'||ends[0]>0)?{measure:id,low:ends[0],high:ends[1],reason:null}:{measure:id,...none('The interval is too large or too small to be written as numbers')};
 }));
}
