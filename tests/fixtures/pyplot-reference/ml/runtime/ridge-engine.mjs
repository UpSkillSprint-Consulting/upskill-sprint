// Connects ridge_probe.py to the ML worker. It proves the contract end to end and is never published. ML08 brings the real engine.
import {fingerprint} from '/pyplot/core/ml/contracts/base.mjs';
import {CELL} from '/pyplot/core/ml/contracts/projection.mjs';
import {RUNTIME} from '/pyplot/core/ml/runtime/asset-list.mjs';
import {RuntimeFault} from '/pyplot/core/ml/runtime/python-runtime.mjs';
import {PROBE_SHA256,probeManifest} from './ridge-manifest.mjs';

const manifest=probeManifest(RUNTIME);
/** Evenly spaced on a log scale, from one end of the range to the other. */
export const candidates=([low,high],count)=>Array.from({length:count},(_,index)=>index===0?low:index===count-1?high:low*(high/low)**(index/(count-1)));
const measureOf=id=>manifest.measures.find(item=>item.id===id);

function call(python,name,...args){
 const method=python.globals.get('probe')[name],given=args.map(value=>python.toPy(value));
 try{
  const answer=method(...given),value=answer?.toJs?.({dict_converter:Object.fromEntries})??answer;answer?.destroy?.();return value;
 }catch(error){
  if(/TooLarge/.test(error.type??error.message))throw new RuntimeFault('UNSUPPORTED',String(error.message).trim().split('\n').at(-1).replace(/^\S+: /,''));
  throw error;
 }finally{given.forEach(value=>value?.destroy?.());method.destroy?.();}
}
function openRun({request,runtime,epoch}){
 const {config,projection,split}=request,{python}=runtime,byId=new Map(projection.columns.map(item=>[item.columnId,item]));
 const model=config.pipeline.model,range=model.tune.alpha,alphas=range?candidates(range,config.search.candidates):[model.settings.alpha];
 const measure=measureOf(config.measure),target=byId.get(config.roles.target),train=split.holdout.train,predictors=config.roles.predictors;
 const trials=[],guesses=new Map();let features=null,modelId=null,saved=null,savedCount=0;
 const positions={train,test:split.holdout.test};split.folds.forEach((fold,index)=>{positions['t'+index]=fold.train;positions['c'+index]=fold.check;});
 const bytes=array=>new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
 function prepare(){
  const rows=projection.rowCount,table=new Float64Array(rows*predictors.length);
  predictors.forEach(({columnId},place)=>{
   const column=byId.get(columnId);
   for(let row=0;row<rows;row++){
    const state=column.flags[row];
    table[row*predictors.length+place]=state===CELL.missing||state===CELL.invalid?NaN:column.type==='category'?column.codes[row]:column.values[row];
   }
  });
  const lane=as=>predictors.flatMap((item,index)=>item.as===as?[index]:[]),encoder=config.pipeline.category.find(step=>step.method==='one-hot');
  const setup={rows,columns:{numeric:lane('numeric'),category:lane('category')},rare:(encoder?.settings.minRows??1)>1,
   encodedCells:manifest.methods.find(item=>item.id===model.method).limits.encodedCells,
   lanes:Object.fromEntries(['numeric','category'].map(name=>[name,config.pipeline[name].map(({id,method,settings})=>({id,method,settings}))]))};
  python.globals.set('setup',python.toPy(setup));python.globals.set('table',bytes(table));python.globals.set('target',bytes(target.values));
  python.runPython('from ridge_probe import Probe\nprobe = Probe(setup, table.to_bytes(), target.to_bytes())\ndel setup, table, target');
  for(const [name,values] of Object.entries(positions)){
   python.globals.set('values',bytes(values));python.globals.set('name',name);python.runPython('probe.rows(name, values.to_bytes())\ndel values, name');
  }
 }
 const base=(state,extra)=>({kind:'ml-result',schemaVersion:1,resultId:request.runId,revision:1,runId:request.runId,state,finishedAt:new Date().toISOString(),
  source:config.source,task:config.task,...request.hashes,runtime:RUNTIME,
  rows:{train:train.length,test:split.holdout.test.length,leftOut:projection.rowCount-train.length-split.holdout.test.length},
  measure:{id:measure.id,better:measure.better},trials:trials.map(({id,settings,folds,mean,seconds})=>({id,settings,folds,mean,seconds})),trialsPlanned:alphas.length,
  selected:null,features:[],featuresTotal:0,predictions:[],finalTest:null,modelId:null,warnings:[],...extra});
 const nameOf=([place,code])=>{
  const {columnId}=predictors[place];if(code===null||code===undefined)return {name:columnId,from:[columnId]};
  return {name:`${columnId}: ${code===-1?'(rare values)':code===0?'(blank)':byId.get(columnId).levels[code-1]}`,from:[columnId]};
 };
 return {
  *steps(){
   yield {stage:'preparing',done:0,total:1,warnings:[]};
   prepare();
   const total=alphas.length*split.folds.length;let done=0;
   for(const [index,alpha] of alphas.entries()){
    const folds=[],found=[],begin=performance.now();
    for(const [fold,{check}] of split.folds.entries()){
     const {score,predicted}=call(python,'score_fold',alpha,'t'+fold,'c'+fold,measure.id);
     folds.push({value:score,reason:null});check.forEach((row,place)=>found.push([row,predicted[place]]));
     if(fold===split.folds.length-1){
      const id='trial-'+(index+1);
      trials.push({id,alpha,settings:range?{[model.id]:{alpha}}:{},folds,mean:{value:folds.reduce((sum,item)=>sum+item.value/folds.length,0),reason:null},seconds:(performance.now()-begin)/1000});
      guesses.set(id,found.sort((a,b)=>a[0]-b[0]));
     }
     yield {stage:'folds',done:++done,total,warnings:[]};
    }
   }
   const best=this.best();
   features=call(python,'finish',best.alpha,'train').map(nameOf);
   modelId=`model-${epoch}-${fingerprint({runId:request.runId,...request.hashes}).slice(0,16)}`;
   // The trained model stays in Python under its own name, so a later run cannot replace it.
   python.globals.set('kept',modelId);python.runPython("globals().setdefault('models', {})[kept] = probe\ndel kept, probe");
   yield {stage:'final-fit',done:1,total:1,warnings:[]};
  },
  best:()=>trials.reduce((a,b)=>(measure.better==='lower'?b.mean.value<a.mean.value:b.mean.value>a.mean.value)?b:a),
  checkpoint(){
   if(trials.length&&trials.length!==savedCount){savedCount=trials.length;saved=base('partial',{});}
   return saved;
  },
  finish(){
   const best=this.best(),found=guesses.get(best.id);
   return base('selected',{selected:best.id,modelId,features,featuresTotal:features.length,
    predictions:[{from:'folds',total:found.length,rows:found.map(item=>item[0]),actual:found.map(([row])=>target.values[row]),predicted:found.map(item=>item[1])}]});
  },
  get model(){return {modelId,test:[...split.holdout.test],actual:Array.from(split.holdout.test,row=>target.values[row]),
   destroy(){python.globals.set('kept',modelId);python.runPython("models.pop(kept, None)\ndel kept");}};}
 };
}
function openFinalTest({request,runtime:{python},model}){
 let answer=null;
 return {
  *steps(){
   python.globals.set('kept',request.modelId);python.runPython('probe = models[kept]\ndel kept');
   answer=call(python,'test','test');python.runPython('del probe');
   yield {stage:'finishing',done:1,total:1,warnings:[]};
  },
  finish:()=>({modelId:request.modelId,ledgerEntry:request.ledgerEntry,scores:Object.entries(answer.scores).map(([measure,value])=>({measure,score:{value,reason:null}})),
   predictions:{from:'final-test',total:model.test.length,rows:model.test,actual:model.actual,predicted:[...answer.predicted]}})
 };
}
export const ridgeEngine={manifest,sources:[{file:'ridge_probe.py',url:new URL('./ridge_probe.py',import.meta.url).href,sha256:PROBE_SHA256}],openRun,openFinalTest};
