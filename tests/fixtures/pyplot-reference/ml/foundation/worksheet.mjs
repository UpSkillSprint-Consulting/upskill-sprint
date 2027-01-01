// A real worksheet for the Part 1 checks, in Node and in the browser. It holds the stored ML04 rows in their own order, mixed with rows that
// must be left out: hidden rows, rows without a target, and tests that were entered twice. What is left must be exactly the stored rows.
import {readMLConfig} from '../../../../../pyplot/core/ml/contracts/config.mjs';
import {projectionFingerprint} from '../../../../../pyplot/core/ml/contracts/projection.mjs';
import {readMLSplitPlan} from '../../../../../pyplot/core/ml/contracts/split-plan.mjs';
import {makeSetup} from '../runtime/setup.mjs';

export const COLUMNS=Object.freeze(['heat','carbon','finish','speed','line','strength','sample','use']);
/** Stored rows that are entered a second time at the end of the worksheet. Row 100 is entered three times in all. */
export const TWICE=Object.freeze([3,50,100,100]);
/** `change(row, index)` may edit a stored row before it is entered. */
export function buildWorksheet(fixture,{change=row=>row}={}){
 const {columns}=fixture,rows=[],places=[],stored=index=>[...['heat','carbon','finish','speed','line','strength'].map(name=>columns[name][index]),'S'+index,'yes'];
 for(let index=0;index<columns.heat.length;index++){
  if(index%60===20)rows.push(['H999',.5,1,1,'Line 9',9999,'hidden-'+index,'no']);
  if(index%60===40)rows.push([columns.heat[index],.08,820,3,'Line 1',null,'no-result-'+index,'yes']);
  places.push(rows.length);rows.push(change(stored(index),index));
 }
 for(const index of TWICE)rows.push(change(stored(index),index));
 return {input:{name:'Strength tests',source:{kind:'manual'},columns:COLUMNS.map(name=>({name,type:['carbon','finish','speed','strength'].includes(name)?'number':'text'})),rows},places};
}
/** Enters the worksheet and hides its "no" rows, or those that another filter of the "use" column hides. `ask` is session.request or a worker service. */
export async function enterWorksheet(ask,input,filter={values:{mode:'keep',items:['yes']}}){
 const sheet=await ask('register',{input}),id=Object.fromEntries(sheet.columns.map(column=>[column.name,column.id]));
 const shown=await ask('explorerFilter',{datasetId:sheet.id,version:sheet.version,columnId:id.use,...filter});
 return {source:{datasetId:shown.id,version:shown.version},id};
}
/** The ML04 test job, for the columns of this worksheet. */
export function configFor(fixture,{source,id},change=config=>config){
 const {config}=makeSetup(fixture),plain=structuredClone(config);
 plain.source=source;plain.roles={...plain.roles,target:id.strength,group:id.heat,identifiers:id.sample?[id.sample]:[],predictors:plain.roles.predictors.map(item=>({...item,columnId:id[item.columnId]}))};
 return readMLConfig(change(plain)??plain);
}
export const rulesFor=(id,mode='remove',more={})=>({kind:'ml-row-rules',schemaVersion:1,duplicates:{mode,keys:[id.heat,id.sample],blanks:'differ',keep:mode==='remove'?'first':null,...more}});
/** The stored ML04 split, for this data. Its answers are known. */
export function storedSplit(fixture,projection){
 const list=values=>Uint32Array.from(values),{train,test,folds}=fixture.split;
 return readMLSplitPlan({kind:'ml-split-plan',schemaVersion:1,source:projection.source,projection:projectionFingerprint(projection),method:'grouped',seed:1,gapDays:0,
  holdout:{train:list(train),test:list(test)},folds:folds.map(fold=>({train:list(fold.train),check:list(fold.check)}))});
}
