// The base regression methods of ML Studio: what they are, what they can take and what they cost. The page reads this file too, so it holds no
// engine. Nothing loads it on the live page yet.
import {mostColumns} from '../../../runtime/budgets.mjs';
import {LIMITS} from '../../../contracts/limits.mjs';

/** Pinned like every other file that the worker loads. */
export const SOURCE=Object.freeze({file:'regression_base.py',sha256:'12e5fdb027a34280b3c24862ef7cda392434aeefc3ab38b4c38521144c6e1f81'});
export const EVIDENCE='tests/fixtures/pyplot-reference/ml/regression-base/evidence.json',PYTHON_EVIDENCE='tests/fixtures/pyplot-reference/ml/regression-base/python-evidence.json';
const choice=(initial,...others)=>({type:'choice',options:[initial,...others],initial});
const method=(id,lane,settings={},rest={})=>({id,version:1,lane,tasks:['regression'],settings,blanks:'refuses',encodes:false,sparse:{accepts:false,gives:'same',denseSetting:null},
 weights:false,probabilities:false,internalSplit:'none',explain:'none',limits:{rows:LIMITS.rows,encodedCells:LIMITS.encodedCells},...rest});
/** Every table is a full one. The limit on its size is the same either way, and a sparse table makes the library use a solver that only comes close. */
export const METHODS=Object.freeze([
 method('fill-number','numeric',{strategy:choice('median','mean')},{blanks:'fills'}),
 method('standardize','numeric',{},{blanks:'keeps'}),
 method('fill-category','category',{},{blanks:'fills'}),
 /** Values with fewer rows than `minRows` are counted together as "rare". 1 keeps every value. */
 method('one-hot','category',{minRows:{type:'number',min:1,max:500,whole:true,initial:1,tunable:false}},{encodes:true,sparse:{accepts:false,gives:'dense',denseSetting:null}}),
 /** Always predicts the same number. A model that is not clearly better than this has learned nothing useful. It looks at no column, so blanks do not matter to it. */
 method('baseline','model',{strategy:choice('mean','median')},{blanks:'keeps'}),
 method('linear','model',{},{explain:'linear'}),
 method('ridge','model',{alpha:{type:'number',min:.0001,max:1e6,whole:false,initial:1,tunable:false}},{explain:'linear'}),
 /** The model learns the natural logarithm of the target, or of 1 + the target. Predictions and scores are turned back into the unit of the worksheet. */
 method('target-log','target',{},{blanks:'keeps'}),
 method('target-log1p','target',{},{blanks:'keeps'})
]);
export const MEASURES=Object.freeze([['rmse','lower'],['mae','lower'],['r2','higher']].map(([id,better])=>({id,task:'regression',better,probabilities:false,weights:false})));
/** Every split for an amount. The last one, equal class shares, is only for classes. */
export const SPLITS=Object.freeze(['grouped','grouped-ordered','ordered','random']);
export const regressionManifest=runtime=>({kind:'ml-capabilities',schemaVersion:1,runtime,splits:[...SPLITS],methods:METHODS.map(item=>({...item,evidence:EVIDENCE})),measures:MEASURES.map(item=>({...item}))});

const MB=1024*1024;
/**
 * The memory and time that one job may need, from the size of the largest table it could make. Both are upper limits: `evidence.json` holds what
 * the browsers really used. The work of a fit grows with the table and with its shorter side. A table above `encodedCells` is never fitted.
 */
export function regressionCost({config,projection}){
 const rows=projection.rowCount,own=rows*(config.roles.predictors.length+1)*8,columns=config.pipeline.model.method==='baseline'?1:mostColumns(config,projection),table=rows*mostColumns(config,projection)*8,short=Math.min(rows,columns);
 return {peakBytes:table*8+short*short*8*6+own*3+64*MB,modelBytes:own+(columns+short)*64+MB,stepSeconds:1+Math.min(rows*columns,LIMITS.encodedCells)*Math.min(short,Math.sqrt(LIMITS.encodedCells))/2e7};
}
