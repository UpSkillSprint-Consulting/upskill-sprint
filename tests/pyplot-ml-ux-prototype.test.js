import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {STEPS} from '../scripts/pyplot-ml-experiments/ux/catalog.mjs';
import {addStep,changeStep,check,columnCounts,duplicateStep,findStep,fitCount,fromRecipe,initialState,moveStep,removeStep,setRole,task,toRecipe} from '../scripts/pyplot-ml-experiments/ux/model.mjs';
import {stagePublicSite} from '../scripts/stage-public-site.mjs';

const types=(state,lane)=>state.lanes[lane].map(step=>step.type);
const errors=state=>check(state).filter(problem=>problem.level==='error').map(problem=>problem.message);
const idOf=(state,type)=>Object.values(state.lanes).flat().find(step=>step.type===type).id;

test('the starting pipeline is ready to run',()=>{
 assert.deepEqual(check(initialState()),[]);
});
test('steps move, copy and go within their own lane, and the earlier state is untouched',()=>{
 const start=initialState(),before=JSON.stringify(start);
 const added=addStep(start,'power');
 assert.deepEqual(types(added.state,'numeric'),['impute-number','scale-standard','power']);
 const moved=moveStep(added.state,added.id,0);
 assert.deepEqual(types(moved,'numeric'),['power','impute-number','scale-standard']);
 assert.equal(findStep(moved,added.id).step.id,added.id);
 assert.equal(moveStep(moved,added.id,-1),moved);
 const twin=duplicateStep(moved,added.id);
 assert.notEqual(twin.id,added.id);
 assert.deepEqual(types(removeStep(twin.state,added.id),'numeric'),types(moved,'numeric'));
 assert.equal(JSON.stringify(start),before);
});
test('there is never more than one model',()=>{
 const {state}=addStep(initialState(),'forest');
 assert.deepEqual(types(state,'model'),['forest']);
 assert.equal(duplicateStep(state,idOf(state,'forest')).state,state);
});
test('a class target removes models that only predict numbers',()=>{
 const state=setRole(initialState(),'result','target');
 assert.equal(task(state),'classification');
 assert.equal(state.roles.yield,'exclude');
 assert.deepEqual(types(state,'model'),[]);
 assert.ok(errors(state).includes('Choose a model.'));
});
test('blanks are caught where they would break a step',()=>{
 const state=removeStep(initialState(),idOf(initialState(),'impute-number'));
 assert.match(errors(state).join(),/Ridge regression cannot use blanks/);
 assert.deepEqual(errors(addStep(state,'boosting').state),[]);
});
test('categories need one encoder, and nothing may follow it',()=>{
 const start=initialState(),encoder=idOf(start,'one-hot');
 assert.match(errors(removeStep(start,encoder)).join(),/2 category columns must be turned into numbers/);
 assert.match(errors(moveStep(start,encoder,0)).join(),/Fill missing categories must come before/);
});
test('a step cannot keep more columns than reach it',()=>{
 const start=initialState();
 assert.equal(columnCounts(start).final,6+3+5+1);
 const {state,id}=addStep(start,'select-best');
 assert.deepEqual(errors(state),[]);
 assert.match(errors(changeStep(state,id,{settings:{k:40}})).join(),/asks for 40 columns, but only about 15 reach it/);
});
test('polynomial columns are counted exactly',()=>{
 const added=addStep(initialState(),'polynomial');
 assert.equal(columnCounts(added.state)[added.id],27);
 assert.equal(columnCounts(changeStep(added.state,added.id,{settings:{interactionOnly:true}}))[added.id],21);
});
test('random splitting warns when the rows belong to groups',()=>{
 const state=initialState();state.split.method='random';
 assert.match(check(state)[0].message,/same Heat no\./);
});
test('tuning needs a rising range within limits, and the fit count includes the last fit',()=>{
 const state=initialState();state.search.mode='tune';
 assert.match(errors(state).join(),/at least one setting to tune/);
 const ridge=idOf(state,'ridge'),good=changeStep(state,ridge,{tune:{alpha:[.01,100]}});
 assert.deepEqual(errors(good),[]);
 assert.match(errors(changeStep(state,ridge,{tune:{alpha:[5,1]}})).join(),/must rise/);
 assert.deepEqual(fitCount(good),{candidates:20,folds:5,total:101});
});
test('a recipe reopens exactly and holds no screen state',()=>{
 const state=addStep(initialState(),'pca').state,text=JSON.stringify(toRecipe(state));
 assert.deepEqual(fromRecipe(text),state);
 assert.doesNotMatch(text,/selected|section|undo|theme/);
});
test('recipes with unknown, misplaced or repeated parts are refused',()=>{
 const broken=change=>{const recipe=structuredClone(toRecipe(initialState()));change(recipe);return ()=>fromRecipe(JSON.stringify(recipe));};
 assert.throws(broken(r=>{r.lanes.numeric[0].type='python';}),/Unknown step/);
 assert.throws(broken(r=>{r.lanes.numeric[0].type='constructor';}),/Unknown step/);
 assert.throws(broken(r=>{r.lanes.numeric.push({...r.lanes.category[1],id:'step-9'});}),/cannot be used with numeric columns/);
 assert.throws(broken(r=>{r.lanes.model.push({...r.lanes.model[0],id:'step-9'});}),/only one model/);
 assert.throws(broken(r=>{r.lanes.numeric[1].id=r.lanes.numeric[0].id;}),/share a label/);
 assert.throws(broken(r=>{r.lanes.numeric[0].settings.code='x';}),/unknown entry/);
 assert.throws(broken(r=>{r.edges=[];}),/unknown entry: edges/);
 assert.throws(broken(r=>{r.roles.carbon='target';}),/Only one column can be the target/);
 assert.throws(broken(r=>{r.version=2;}),/cannot be opened/);
 assert.throws(()=>fromRecipe('nonsense'),/not a recipe/);
});
test('every tuning default sits inside its limits',()=>{
 for(const rule of Object.values(STEPS))for(const field of rule.fields)if(field.tune)assert.ok(field.tune[0]>=field.min&&field.tune[1]<=field.max&&field.tune[0]<field.tune[1],rule.name+' '+field.label);
});
test('the prototype never reaches the published site',async()=>{
 const destination=await mkdtemp(join(tmpdir(),'pyplot-ml-ux-'));
 try{
  await stagePublicSite(fileURLToPath(new URL('..',import.meta.url)),destination);
  const files=await readdir(destination,{recursive:true});
  assert.ok(files.includes('index.html'));
  assert.deepEqual(files.filter(file=>/pyplot-ml-experiments|ml-ux/i.test(file)),[]);
  for(const file of files.filter(name=>/^pyplot\/.*\.(?:mjs|js|html)$/.test(name)))assert.doesNotMatch(await readFile(join(destination,file),'utf8'),/pyplot-ml-experiments/);
 }finally{await rm(destination,{recursive:true,force:true});}
});
