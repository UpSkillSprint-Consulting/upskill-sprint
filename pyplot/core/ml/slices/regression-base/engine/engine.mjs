// The base regression engine of ML Studio, for the ML worker. It turns a checked request into numbers for regression_base.py and the answers into
// a result. Python gets the held-back rows only in a final test.
import {fingerprint} from '../../../contracts/base.mjs';
import {CELL} from '../../../contracts/projection.mjs';
import {RUNTIME} from '../../../runtime/asset-list.mjs';
import {RuntimeFault} from '../../../runtime/python-runtime.mjs';
import {LIMITS} from '../../../contracts/limits.mjs';
import {regressionCost,regressionManifest,SOURCE} from './methods.mjs';

const manifest=regressionManifest(RUNTIME),bytes=array=>new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
/**
 * Calls one function of the Python object and gives back a plain answer. Only the two messages that regression_base.py writes itself may reach the
 * person. Any other message of a library could quote a value of the worksheet, so it is replaced.
 */
function call(target,name,...args){
 const method=target[name];
 try{const answer=method(...args),value=answer?.toJs?.({dict_converter:Object.fromEntries})??answer;answer?.destroy?.();return value;}
 catch(error){
  const words=`${error?.type??''} ${error?.message??error}`,own=/(TooLarge|NotTrained): (.+)\s*$/.exec(words.trim());
  if(own)throw new RuntimeFault(own[1]==='TooLarge'?'UNSUPPORTED':'FIT_FAILED',own[2]);
  if(error?.name!=='PythonError'||/MemoryError/.test(words))throw error;
  throw new RuntimeFault('FIT_FAILED','The model could not be trained on this data');
 }finally{method.destroy?.();}
}
/**
 * One number for each row and predictor. Blank and unreadable cells are NaN, and categories are their codes. The data holds the detection limit of a
 * value such as "<0.01", so half the limit is worked out here if the person chose it. `known` can give the categories other codes.
 */
export function predictorTable({config,projection},use=null,known=null){
 const {predictors}=config.roles,byId=new Map(projection.columns.map(item=>[item.columnId,item])),list=use??Array.from({length:projection.rowCount},(_,row)=>row),rows=list.length,table=new Float64Array(rows*predictors.length),half=config.policies.censored==='use-half-limit';
 predictors.forEach(({columnId},place)=>{
  const {type,flags,codes,values}=byId.get(columnId),own=known?.get(columnId)?.codes;
  for(let index=0;index<rows;index++){
   const row=list[index],state=flags[row],amount=type!=='category'?values[row]:own&&codes[row]?own[codes[row]]:codes[row];
   table[index*predictors.length+place]=state===CELL.missing||state===CELL.invalid?NaN:state===CELL.below&&half?amount/2:amount;
  }
 });
 return table;
}
/**
 * The categories that the training rows have, in the order of the worksheet, with a code from 1 for each. Every other category gets one and the
 * same code after the last, so neither Python nor the names of the columns can tell which categories only the held-back rows have.
 */
export function trainingLevels({config,projection,split}){
 const found=new Map(projection.columns.map(item=>[item.columnId,item]));
 return new Map(config.roles.predictors.filter(item=>item.as==='category').map(({columnId})=>{
  const {codes:all,levels:names}=found.get(columnId),seen=new Uint8Array(names.length+1),codes=new Uint32Array(names.length+1),levels=[];
  for(const row of split.holdout.train)seen[all[row]]=1;
  names.forEach((name,index)=>{if(seen[index+1])codes[index+1]=levels.push(name);});
  for(let code=1;code<codes.length;code++)codes[code]||=levels.length+1;
  return [columnId,{levels,codes}];
 }));
}
/** What ends the names below. A column whose own name ends like this, or holds the start of a value, could be mistaken for one of them. */
const TAIL=/(?:: blank|: rare values|"|#[0-9a-f]{64})$/,cut=(text,most)=>text.length>most?text.slice(0,most).replace(/[\uD800-\uDBFF]$/,'')+'…':text;
/**
 * The name of one column of the finished table. Values are in quotes, so the value "blank" and a blank cell have different names. A name that is
 * too long, or that could be mistaken for another, is cut and ends with the hash of the whole one. Only a cut name can end like that, because
 * every other one ends with a quote, a fixed word, or a column name that does not. So no two columns can have the same name.
 */
export function featureName([place,code],predictors,levels){
 const {columnId}=predictors[place],from=[columnId],kind=code===null||code===undefined?'number':code===-1?'rare':code===0?'blank':'value',value=kind==='value'?levels.get(columnId)[code-1]:null;
 const label=(column,text)=>kind==='number'?column:kind==='rare'?`${column}: rare values`:kind==='blank'?`${column}: blank`:`${column} = "${text}"`;
 if(columnId.length<=150&&!columnId.includes(' = "')&&!TAIL.test(columnId)&&(value===null||value.length<=400))return {name:label(columnId,value),from};
 return {name:`${label(cut(columnId,150),value===null?null:cut(value,300))} #${fingerprint([columnId,kind,value])}`,from};
}
const plural=(count,one,many=one+'s')=>`${count} ${count===1?one:many}`;
/** What people should know about the run, from the notes of every fit. Counts only: no value and no name. */
export function warningsFrom(folds,final,changed=false){
 const all=[...folds,final],list=[],most=key=>Math.max(...all.map(item=>item[key])),where=key=>{const hit=folds.filter(item=>item[key]).length;return hit?`in ${hit} of ${plural(folds.length,'fold')}`:'in the final training';};
 if(changed)list.push({code:'target-transform',message:'The model learned the logarithm of the target. Its predictions are typical values, which are usually lower than the average of the same rows. Nothing corrects for that'});
 const unseen=folds.reduce((sum,item)=>sum+item.unseen,0);
 if(unseen)list.push({code:'unseen-category',message:`${plural(unseen,'checked row')} had a category that no training row of that fold had. The model treats it as unknown, or as a rare value if rare values are counted together`});
 if(most('same'))list.push({code:'constant-column',message:`Up to ${plural(most('same'),'number column')} had the same value in every training row, ${where('same')}. Such a column has no effect there`});
 if(all.some(item=>item.wide))list.push({code:'more-columns-than-rows',message:`After encoding there were at least as many columns as training rows, ${where('wide')}. Linear regression can then fit noise exactly. Use fewer columns, or ridge`});
 return list;
}
function openRun({request,runtime:{python},modelId}){
 const {config,projection,split}=request,{predictors}=config.roles,byId=new Map(projection.columns.map(item=>[item.columnId,item])),target=byId.get(config.roles.target).values,{train,test}=split.holdout,{model,targetTransform}=config.pipeline;
 const measure=manifest.measures.find(item=>item.id===config.measure),folds=[],found=[],notes=[];let run=null,trial=null,saved=null,final=null,finished=false;
 const known=trainingLevels(request),part=rows=>[bytes(predictorTable(request,rows,known)),bytes(Float64Array.from(rows,row=>target[row]))];
 const base=(state,rest)=>({kind:'ml-result',schemaVersion:1,resultId:request.runId,revision:1,runId:request.runId,state,finishedAt:new Date().toISOString(),source:config.source,task:config.task,...request.hashes,runtime:RUNTIME,
  rows:{train:train.length,test:test.length,leftOut:projection.rowCount-train.length-test.length},measure:{id:measure.id,better:measure.better},trials:[trial],trialsPlanned:1,selected:null,features:[],featuresTotal:0,predictions:[],finalTest:null,modelId:null,warnings:[],...rest});
 function prepare(){
  if(measure.id==='r2'){
   // Found out before any training, because a model without an average score can never be chosen.
   const same=split.folds.findIndex(({check})=>check.every(row=>target[row]===target[check[0]]));
   if(same>=0)throw new RuntimeFault('UNSUPPORTED',`R² cannot be worked out for fold ${same+1}, because all its actual values are the same. Choose another measure, or fewer folds`);
  }
  const lane=as=>predictors.flatMap((item,index)=>item.as===as?[index]:[]),steps=name=>config.pipeline[name].map(({method,settings})=>({method,settings}));
  const setup=python.toPy({predictors:predictors.length,columns:{numeric:lane('numeric'),category:lane('category')},lanes:{numeric:steps('numeric'),category:steps('category')},
   model:{method:model.method,settings:model.settings},target:targetTransform?.method??null,encodedCells:manifest.methods.find(item=>item.id===model.method).limits.encodedCells}),code=python.pyimport('regression_base');
  try{run=code.Run(setup,...part(train),bytes(train));}finally{setup.destroy?.();code.destroy?.();}
  call(run,'check',bytes(train));
 }
 return {
  *steps(){
   yield {stage:'preparing',done:0,total:1,warnings:[]};
   prepare();
   const begin=performance.now();
   for(const [index,fold] of split.folds.entries()){
    const answer=call(run,'fold',bytes(fold.train),bytes(fold.check),measure.id),[value,reason]=answer.score;
    folds.push({value:value??null,reason:reason??null});notes.push(answer.notes);fold.check.forEach((row,place)=>found.push([row,answer.predicted[place]]));
    if(index===split.folds.length-1)trial={id:'trial-1',settings:{},folds,mean:{value:folds.reduce((sum,item)=>sum+item.value/folds.length,0),reason:null},seconds:(performance.now()-begin)/1000};
    yield {stage:'folds',done:index+1,total:split.folds.length,warnings:[]};
   }
   final=call(run,'finish',bytes(train));finished=true;
   yield {stage:'final-fit',done:1,total:1,warnings:[]};
  },
  checkpoint(){if(trial&&!saved)saved=base('partial',{});return saved;},
  finish(){
   const levels=new Map([...known].map(([columnId,item])=>[columnId,item.levels])),rows=found.sort((a,b)=>a[0]-b[0]);
   return base('selected',{selected:trial.id,modelId,features:final.names.slice(0,LIMITS.encodedFeatures).map(item=>featureName(item,predictors,levels)),featuresTotal:final.names.length,warnings:warningsFrom(notes,final.notes,targetTransform!==null),
    predictions:[{from:'folds',total:rows.length,rows:rows.map(item=>item[0]),actual:rows.map(([row])=>target[row]),predicted:rows.map(item=>item[1])}]});
  },
  close(){run?.destroy?.();run=null;},
  /** Only what the final test needs. The Python object holds the trained model. The held-back rows wait here, outside Python, until the test. */
  get model(){if(!finished)throw Error('The model is not trained yet');const own=run,rows=test.slice(),[table,actual]=part(rows);return {run:own,rows,table,actual,destroy(){own.destroy?.();}};}
 };
}
function openFinalTest({request,model}){
 let answer=null;
 return {
  *steps(){answer=call(model.run,'test',bytes(model.rows),model.table,model.actual);yield {stage:'finishing',done:1,total:1,warnings:[]};},
  finish:()=>({modelId:request.modelId,ledgerEntry:request.ledgerEntry,scores:manifest.measures.map(({id})=>{const [value,reason]=answer.scores[id];return {measure:id,score:{value:value??null,reason:reason??null}};}),
   predictions:{from:'final-test',total:model.rows.length,rows:[...model.rows],actual:[...new Float64Array(model.actual.buffer)],predicted:[...answer.predicted]}})
 };
}
export const regressionEngine=Object.freeze({manifest,sources:[{...SOURCE,url:new URL('./'+SOURCE.file,import.meta.url).href}],cost:regressionCost,openRun,openFinalTest});
