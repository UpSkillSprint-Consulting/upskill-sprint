// Builds checked jobs from the stored worksheet, for the browser page and the Node tests.
import {readMLConfig} from '../../../../../pyplot/core/ml/contracts/config.mjs';
import {CELL,projectionFingerprint,readMLProjection} from '../../../../../pyplot/core/ml/contracts/projection.mjs';
import {readMLSplitPlan} from '../../../../../pyplot/core/ml/contracts/split-plan.mjs';

export const SOURCE={datasetId:'dataset-1',version:1};
const source=SOURCE,step=(id,method,settings={},tune={})=>({id,method,methodVersion:1,settings,tune});

/** A checked job: the stored worksheet, or a made-up one with `size` rows and `width` number columns. */
export function makeSetup(fixture,{name='probe',size=0,width=0,candidates=4,seconds=120,resultBytes=2e6,runId=name+'-run'}={}){
 const n=size||fixture.columns.heat.length,numeric=size?Array.from({length:width},(_,index)=>'x'+index):['carbon','finish','speed'];
 const config=readMLConfig({kind:'ml-config',schemaVersion:1,analysisId:name,revision:1,source,task:'regression',
  roles:{target:'strength',predictors:[...numeric.map(columnId=>({columnId,as:'numeric'})),...(size?[]:[{columnId:'line',as:'category'}])],group:'heat',time:null,weight:null,identifiers:[],excluded:[]},
  policies:{missingTarget:'exclude',missingRole:'exclude',invalidPredictor:'reject',censored:'reject'},split:{method:'grouped',testPercent:20,folds:4,seed:1,gapDays:0,rowsAreIndependent:false},
  pipeline:{numeric:[step('fill','fill-number',{strategy:'median'}),step('scale','standardize')],category:size?[]:[step('label','fill-category',{label:'Missing'}),step('encode','one-hot',{minRows:1,dense:false})],features:[],
   model:step('model','ridge',{alpha:1},{alpha:[.1,100]}),targetTransform:null},measure:'rmse',search:{mode:'grid',candidates},budget:{seconds}});
 const heat=size?Array.from({length:n},(_,row)=>'H'+(row%50)):fixture.columns.heat;
 const category=(columnId,values)=>{const levels=[...new Set(values.filter(value=>value!==null))].sort();return {columnId,type:'category',codes:Uint32Array.from(values,value=>levels.indexOf(value)+1),flags:Uint8Array.from(values,value=>value===null?CELL.missing:CELL.value),levels};};
 const number=(columnId,values)=>({columnId,type:'number',values:Float64Array.from(values,value=>value??NaN),flags:Uint8Array.from(values,value=>value===null?CELL.missing:CELL.value)});
 const made=index=>Array.from({length:n},(_,row)=>((row*(index*7+3))%1009)/1009);
 const projection=readMLProjection({kind:'ml-projection',schemaVersion:1,source,rowCount:n,sourceRowCount:n,rowIds:Array.from({length:n},(_,row)=>'r'+row),filter:null,excluded:[],
  columns:[number('strength',size?made(99):fixture.columns.strength),...numeric.map((id,index)=>number(id,size?made(index):fixture.columns[id])),...(size?[]:[category('line',fixture.columns.line)]),category('heat',heat)]});
 const at=keep=>Uint32Array.from(Array.from({length:n},(_,row)=>row).filter(row=>keep(row%50))),own=fixture.split,list=values=>Uint32Array.from(values);
 const split=readMLSplitPlan({kind:'ml-split-plan',schemaVersion:1,source,projection:projectionFingerprint(projection),method:'grouped',seed:1,gapDays:0,
  ...(size?{holdout:{train:at(heat=>heat>=10),test:at(heat=>heat<10)},folds:[0,1,2,3].map(fold=>({train:at(heat=>heat>=10&&heat%4!==fold),check:at(heat=>heat>=10&&heat%4===fold)}))}
   :{holdout:{train:list(own.train),test:list(own.test)},folds:own.folds.map(fold=>({train:list(fold.train),check:list(fold.check)}))})});
 return {runId,config,projection,split,limits:{seconds,resultBytes}};
}
