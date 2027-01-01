// The ML04 test model described as a feature, with charts and a preset. It shows how a slice plugs in. It is not part of the product: the
// real charts belong to ML09 and later packages.
import {probeManifest} from '../runtime/ridge-manifest.mjs';
import {RUNTIME} from '../../../../../pyplot/core/ml/runtime/asset-list.mjs';

const manifest=probeManifest(RUNTIME),proof='tests/fixtures/pyplot-reference/ml/runtime/evidence.json',later='ML06 Part 4 makes and proves the Python files';
/** Runs in the browser. There are no Python files yet, so nothing of it may be switched on. */
export const MODES={browser:{evidence:proof,reason:null},script:{evidence:null,reason:later},notebook:{evidence:null,reason:later}};
export const BOTH={browser:{evidence:proof,reason:null},script:{evidence:'test only',reason:null},notebook:{evidence:'test only',reason:null}};
/** The ML04 engine spaces its values evenly, whatever the search is called and whatever the seed is. So nothing proves a random search. */
const none={evidence:null,reason:'The test model has no random search. ML15 brings and proves one'};
export const NO_RANDOM={browser:none,script:none,notebook:none};
const chart=(id,title,group,order,rest={})=>({entry:{id,version:1,title,group,order,recommended:true,tasks:['regression'],models:null,needs:['fold-predictions'],extra:null,...rest},modes:MODES});
const step=(id,method,settings={},tune={})=>({id,method,methodVersion:1,settings,tune});
const recipe=(alpha,tune,search)=>({pipeline:{numeric:[step('fill','fill-number',{strategy:'median'}),step('scale','standardize')],category:[step('blank','fill-category',{label:'Missing'}),step('encode','one-hot',{minRows:1,dense:false})],features:[],model:step('model','ridge',{alpha},tune),targetTransform:null},search});
const axis=(title,type='number')=>({title,type}),make=(x,y,series,notes=[])=>({kind:'ml-chart',schemaVersion:1,x,y,series,notes});
const agreement=({actual,predicted},name)=>{
 const all=[...actual,...predicted],ends=[Math.min(...all),Math.max(...all)];
 return make(axis('Actual'),axis('Predicted'),[{name,type:'points',role:'data',x:actual,y:predicted},{name:'Perfect agreement',type:'line',role:'reference',x:ends,y:ends}]);
};
export const PROBE={manifest:{kind:'ml-feature',schemaVersion:1,id:'ridge-probe',version:1,package:'ML04',
 methods:manifest.methods.map(({evidence:_,...method})=>({method,local:null,modes:MODES})),measures:manifest.measures.map(measure=>({measure,modes:MODES})),
 splits:manifest.splits.map(split=>({split,modes:MODES})),searches:['fixed','random','grid'].map(search=>({search,modes:search==='random'?NO_RANDOM:MODES})),
 charts:[
  chart('probe-agreement','Actual and predicted (folds)','performance',1),
  chart('probe-final-agreement','Actual and predicted (final test)','performance',2,{needs:['final-test-predictions']}),
  chart('probe-residuals','Residuals and predictions','errors',1),
  chart('probe-fold-scores','Scores of each fold','validation',1,{needs:['fold-scores','selected-model'],recommended:false}),
  chart('probe-alpha','Penalty and score','tuning',1,{models:['ridge'],needs:['several-trials'],recommended:false}),
  chart('probe-learning','Learning curve','tuning',2,{needs:[],extra:{what:'Trains the model on parts of the training rows',cost:'about ten more trainings'}}),
  chart('probe-classes','Confusion matrix','performance',3,{tasks:['classification'],needs:[]}),
  chart('probe-forest','Tree depth','model',1,{models:['forest'],needs:[]})],
 presets:[{id:'probe-ridge',version:1,name:'Ridge regression',description:'Fills blanks, puts columns on one scale and fits a ridge model.',task:'regression',
  variants:[{id:'fixed',name:'One penalty',recipe:recipe(1,{},{mode:'fixed',candidates:1})},{id:'tuned',name:'Look for the best penalty',recipe:recipe(1,{alpha:[.01,100]},{mode:'grid',candidates:4})}]}]},
 charts:{
  'probe-agreement':input=>agreement(input.foldPredictions,'Training rows, predicted by folds that did not see them'),
  'probe-final-agreement':input=>agreement(input.finalTest.predictions,'Held-back rows'),
  'probe-residuals':({foldPredictions:{actual,predicted}})=>make(axis('Predicted'),axis('Actual minus predicted'),[{name:'Training rows',type:'points',role:'data',x:predicted,y:actual.map((value,index)=>value-predicted[index])},{name:'Zero',type:'line',role:'reference',x:[Math.min(...predicted),Math.max(...predicted)],y:[0,0]}]),
  'probe-fold-scores':({trials,selected,measure})=>{const {folds}=trials.find(item=>item.id===selected);return make(axis('Fold','category'),axis(measure.id),[{name:'Chosen model',type:'bars',role:'data',x:folds.map((_,index)=>'Fold '+(index+1)),y:folds.map(item=>item.value)}]);},
  'probe-alpha':({trials,measure})=>{const sorted=[...trials].sort((a,b)=>a.settings.model.alpha-b.settings.model.alpha);return make(axis('Penalty'),axis('Average '+measure.id),[{name:'Combinations',type:'points',role:'data',x:sorted.map(item=>item.settings.model.alpha),y:sorted.map(item=>item.mean.value)}]);},
  'probe-learning':()=>{throw Error('A chart with its own calculation must never be made by showing it');},
  'probe-classes':()=>{throw Error('not for regression');},'probe-forest':()=>{throw Error('not for ridge');}}};
/** The same feature with other proofs. Only the tests use it. */
export const withModes=(modes,change=item=>item)=>{const copy=structuredClone(PROBE.manifest);for(const key of ['methods','measures','splits','searches','charts'])for(const item of copy[key])item.modes=structuredClone(modes);change(copy);return {manifest:copy,charts:PROBE.charts};};
