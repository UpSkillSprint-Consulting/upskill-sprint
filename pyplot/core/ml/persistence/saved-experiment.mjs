// One experiment as it is stored in a project: the recipe, which rows were used and how they were divided, and the finished result.
// It holds no worksheet values besides the target of the predicted rows, no trained model and no code. Reading it never trains, scores or
// reads the worksheet again. The parts prove each other by hash, so a recipe, a rule or a row cannot be swapped under an old score.
import {contract,fingerprint,hash,header,integer,list,nullable,oneOf,record,refuse} from '../contracts/base.mjs';
import {configHash,readMLConfig} from '../contracts/config.mjs';
import {LIMITS} from '../contracts/limits.mjs';
import {EXCLUSIONS,matchProjection,matchRowRules,projectionFingerprint,readMLRowRules} from '../contracts/projection.mjs';
import {readMLResult} from '../contracts/result.mjs';
import {readMLSplitPlan,splitFingerprint} from '../contracts/split-plan.mjs';
import {packRows,unpackRows} from './row-bits.mjs';

const REASONS=[...EXCLUSIONS,'duplicate'],bits=(value,at)=>typeof value==='string'?value:refuse('invalid',`${at} must be packed rows`);
const readShape=record({...header('ml-experiment',1),config:readMLConfig,rules:readMLRowRules,
 data:record({sourceRowCount:integer(1),filter:nullable(hash),
  /** The worksheet rows that were used. Their order is the order of the split. */
  used:bits,excluded:list(record({reason:oneOf(REASONS),count:integer(1)}),{max:REASONS.length}),
  repeats:nullable(record({sets:integer(0),rows:integer(0),removed:integer(0)})),
  /** Hash of the worksheet's own labels of the used rows, in order. The worksheet can answer it without showing a value. */
  rowIds:hash}),
 split:record({train:bits,test:bits,folds:list(record({train:bits,check:bits}),{min:2,max:LIMITS.folds})}),
 result:readMLResult,
 /** Ties the data above to the run, as it was when the whole projection was still there to compare with. See `provenanceOf`. */
 provenance:hash});
/** The rows that this recipe may leave out. A person's own filter always may, and is always counted. */
const mayLeaveOut=({roles,policies},rules)=>reason=>({
 filtered:true,'missing-target':policies.missingTarget==='exclude','invalid-target':policies.missingTarget==='exclude',censored:policies.censored==='exclude-row',duplicate:rules.duplicates?.mode==='remove',
 'missing-group':roles.group!==null&&policies.missingRole==='exclude','missing-time':roles.time!==null&&policies.missingRole==='exclude',
 'missing-weight':roles.weight!==null&&policies.missingRole==='exclude','invalid-weight':roles.weight!==null&&policies.missingRole==='exclude'
})[reason];
const sum=items=>items.reduce((total,item)=>total+item.count,0);

/** The labels of the used rows, in the order of the split. */
export const rowIdsHash=(source,rowIds)=>fingerprint({contract:'ml-row-ids',datasetId:source.datasetId,rows:[...rowIds]});
/**
 * One hash over everything that says where the numbers came from. The hash of the projection covers the worksheet values too, and those are not
 * stored, so it cannot be worked out again later. That is why `makeSavedExperiment` compares every part with the real projection first, and
 * this hash then keeps them together. It does not change when the final test is added.
 */
export const provenanceOf=({config,rules,data,split,result})=>fingerprint({contract:'ml-provenance',schemaVersion:1,source:config.source,config:result.config,projection:result.projection,plan:result.split,
 resultId:result.resultId,runId:result.runId,rules,data,split});
/** The worksheet rows that were used, in the order of the split. */
export const usedRows=({data})=>unpackRows(data.used,data.sourceRowCount,'The used rows');
/** Builds the exact split again from its stored rows. The hash in the result proves that it is the same one. */
export function splitOf({config,split,result}){
 const count=result.rows.train+result.rows.test+result.rows.leftOut,rows=(text,name)=>unpackRows(text,count,name);
 return readMLSplitPlan({kind:'ml-split-plan',schemaVersion:1,source:config.source,projection:result.projection,method:config.split.method,seed:config.split.seed,gapDays:config.split.gapDays,
  holdout:{train:rows(split.train,'The training rows'),test:rows(split.test,'The held-back rows')},
  folds:split.folds.map((fold,index)=>({train:rows(fold.train,`Fold ${index+1}`),check:rows(fold.check,`Fold ${index+1}`)}))});
}
export const readSavedExperiment=contract('ml-experiment',{1:(value,at)=>{
 const experiment=readShape(value,at),{config,data,result}=experiment,wrong=what=>refuse('mismatch',`A saved experiment does not fit together: ${what}`);
 if(result.config!==configHash(config))wrong('the result was made with another configuration');
 if(result.source.datasetId!==config.source.datasetId||result.source.version!==config.source.version||result.task!==config.task||result.measure.id!==config.measure||result.trialsPlanned!==config.search.candidates)wrong('the result answers another question');
 const used=usedRows(experiment).length,{train,test,leftOut}=result.rows;
 if(used!==train+test+leftOut||used+sum(data.excluded)!==data.sourceRowCount||new Set(data.excluded.map(item=>item.reason)).size!==data.excluded.length)wrong('the row counts do not add up');
 if((data.filter===null)&&data.excluded.some(item=>item.reason==='filtered')||!data.excluded.every(item=>mayLeaveOut(config,experiment.rules)(item.reason)))wrong('rows were left out for a reason that the recipe does not allow');
 matchRowRules(experiment.rules,config);
 const {repeats}=data;
 // The same sums as in the data contract: each set has two rows or more, one of them stays, and none can come from rows that were not used.
 if(repeats&&(repeats.rows<repeats.sets*2||!repeats.sets&&repeats.rows||repeats.rows>used+repeats.removed||repeats.removed!==(experiment.rules.duplicates?.mode==='remove'?repeats.rows-repeats.sets:0)))wrong('the counts of repeated rows do not add up');
 if((data.excluded.find(item=>item.reason==='duplicate')?.count??0)!==(data.repeats?.removed??0)||(data.repeats===null)!==(experiment.rules.duplicates===null))wrong('the repeated rows do not match their rule');
 const split=splitOf(experiment),{holdout,folds}=split;
 if(splitFingerprint(split)!==result.split)wrong('the split is not the one that was used');
 if(holdout.train.length!==train||holdout.test.length!==test||result.trials.some(trial=>trial.folds.length!==folds.length))wrong('the split has other sizes');
 const parts={folds:new Set(folds.flatMap(fold=>[...fold.check])),'final-test':new Set(holdout.test)};
 for(const {from,total,rows} of result.predictions)if(total!==parts[from].size||rows.some(row=>!parts[from].has(row)))wrong('a prediction belongs to a row that was not predicted');
 if(experiment.provenance!==provenanceOf(experiment))wrong('its rows, filter, left-out rows or repeat rules are not the ones that the run used');
 return experiment;
}});
/**
 * Packs what `prepare` and the run returned. `rowReasons` has a 0 for every worksheet row that was used, and else the number of its reason.
 * This is the only moment at which the whole projection is there, so everything is compared with it now.
 */
export function makeSavedExperiment({config,projection,split,rowReasons,result}){
 const wrong=what=>refuse('mismatch',`This run cannot be saved: ${what}`);
 if(projectionFingerprint(matchProjection(projection,config))!==result.projection)wrong('the result was made with other data');
 if(splitFingerprint(split)!==result.split||split.projection!==result.projection)wrong('the result was made with another split');
 const count=projection.rowCount,used=[],left=new Map();
 rowReasons.forEach((reason,row)=>{if(reason)left.set(REASONS[reason-1],(left.get(REASONS[reason-1])??0)+1);else used.push(row);});
 if(rowReasons.length!==projection.sourceRowCount||used.length!==count||left.size!==projection.excluded.length||projection.excluded.some(item=>left.get(item.reason)!==item.count))wrong('the left-out rows are not the ones in the data');
 const parts={kind:'ml-experiment',schemaVersion:1,config,rules:projection.rules??{kind:'ml-row-rules',schemaVersion:1,duplicates:null},
  data:{sourceRowCount:projection.sourceRowCount,filter:projection.filter,used:packRows(used,projection.sourceRowCount),excluded:projection.excluded,repeats:projection.repeats??null,rowIds:rowIdsHash(projection.source,projection.rowIds)},
  split:{train:packRows(split.holdout.train,count),test:packRows(split.holdout.test,count),folds:split.folds.map(fold=>({train:packRows(fold.train,count),check:packRows(fold.check,count)}))},result};
 return readSavedExperiment({...parts,provenance:provenanceOf(parts)});
}
