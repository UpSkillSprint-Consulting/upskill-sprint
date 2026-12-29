import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {CANDIDATE_LIMITS,ROLES_BY_TYPE,SAMPLE,SCORES,SINGLE_ROLES,SPLITS,SPLIT_LIMITS,STEPS} from '../scripts/pyplot-ml-experiments/ux/catalog.mjs';
import {addStep,changeStep,check,columnCounts,duplicateStep,findStep,finalTestStatus,fitCount,fromRecipe,initialState,moveStep,removeStep,setRole,resetStep,setTask,spendFinalTest,tidy,toRecipe} from '../scripts/pyplot-ml-experiments/ux/model.mjs';
import {FILES,startPreview} from '../scripts/pyplot-ml-experiments/ux/preview.mjs';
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
 assert.equal(state.task,'classification');
 assert.equal(state.score,'balanced-accuracy');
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
 assert.throws(broken(r=>{r.version=1;}),/cannot be opened/);
 assert.throws(()=>fromRecipe('nonsense'),/not a recipe/);
});
test('groups and time order can be kept together, and both columns are needed',()=>{
 const state=initialState();state.split.method='grouped-ordered';
 assert.match(errors(state).join(),/time order column/);
 const ready=setRole(state,'cast','time');assert.deepEqual(check(ready),[]);
 assert.match(errors(setRole(ready,'heat','exclude')).join(),/group column/);
 ready.split.method='grouped';assert.match(check(ready)[0].message,/learn from later rows/);
 ready.split.method='ordered';assert.match(check(ready)[0].message,/same Heat no\./);
});
test('whole numbers are enforced in the form and in recipes',()=>{
 const change=(edit,message)=>{
  const state=structuredClone(addStep(initialState(),'polynomial').state);state.search.mode='tune';
  const id=idOf(state,'polynomial'),step=findStep(state,id).step;step.tune.degree=[2,3];assert.deepEqual(errors(state),[]);
  edit(state,step);assert.match(errors(state).join(),message);assert.throws(()=>fromRecipe(JSON.stringify(toRecipe(state))),message);
 };
 change(state=>{state.split.folds=2.5;},/Folds must be a whole number/);
 change(state=>{state.split.seed=1.5;},/Seed must be a whole number/);
 change(state=>{state.split.testPercent=20.5;},/Held back .* whole number/);
 change(state=>{state.search.candidates=9.5;},/Combinations to try must be a whole number/);
 change((state,step)=>{delete step.tune.degree;step.settings.degree=2.5;},/Highest power must be a whole number/);
 change((state,step)=>{step.tune.degree=[2,2.5];},/Highest power must be a whole number/);
 change(state=>{state.split.folds=11;},/from 2 to 10/);
 change((state,step)=>{delete step.tune.degree;step.settings.degree=9;},/from 2 to 3/);
});
test('the task is chosen, and a date can never be the target',()=>{
 const start=initialState();
 assert.equal(setRole(start,'cast','target'),start);
 const recipe=toRecipe(start);recipe.roles={...recipe.roles,yield:'exclude',cast:'target'};
 assert.throws(()=>fromRecipe(JSON.stringify(recipe)),/Cast date cannot be used that way/);
 const passes=setRole(start,'passes','target');
 assert.equal(passes.task,'regression');assert.deepEqual(errors(setTask(passes,'classification')),['Choose a model.']);
 assert.match(errors(setTask(start,'classification')).join(),/measurement with many values/);
 assert.match(errors(setRole(start,'sample','target')).join(),/too many different labels/);
});
test('stratified splits, gaps, weights and measures follow their rules',()=>{
 const start=initialState();start.split.method='stratified';
 assert.match(errors(start).join(),/needs a class target/);
 const state=addStep(setRole(start,'result','target'),'svm').state;assert.deepEqual(errors(state),[]);
 state.score='log-loss';assert.match(errors(state).join(),/no class chances/);
 const time=setRole(initialState(),'cast','time');time.split.gap=1.5;
 assert.equal(tidy(time).split.gap,0);time.split.method='ordered';assert.equal(tidy(time).split.gap,1.5);assert.match(errors(time).join(),/Days left out .* whole number/);
 const weighted=setRole(setRole(initialState(),'passes','weight'),'thickness','weight');
 assert.equal(weighted.roles.passes,'exclude');assert.equal(setRole(weighted,'grade','weight'),weighted);
 const wrong=toRecipe(initialState());wrong.score='log-loss';assert.throws(()=>fromRecipe(JSON.stringify(wrong)),/does not fit/);
});
test('a final test is spent once, and later experiments are told',()=>{
 const start=initialState();assert.equal(finalTestStatus([],start).status,'unused');
 const ledger=spendFinalTest([],start),frozen=JSON.stringify(ledger);
 assert.equal(finalTestStatus(ledger,start).status,'used');
 assert.equal(spendFinalTest(ledger,start),ledger);
 const next=addStep(start,'forest').state,status=finalTestStatus(ledger,next);
 assert.equal(status.status,'seen');assert.equal(status.experiment,2);assert.match(status.message,/already used these held-back rows/);
 const moved=structuredClone(next);moved.split.seed=2;assert.match(finalTestStatus(ledger,moved).message,/may not be independent/);
 assert.equal(spendFinalTest(ledger,next).length,2);assert.equal(JSON.stringify(ledger),frozen);
});
test('every whole-number box refuses fractions, negatives, blanks, infinity, text and values past its limits',()=>{
 const bad=({min,max})=>[min+.5,-1,NaN,Infinity,-Infinity,'3',null,undefined,min-1,max+1];
 for(const [key,limits] of Object.entries(SPLIT_LIMITS))for(const value of bad(limits)){
  const state=initialState();state.split[key]=value;
  assert.ok(errors(state).some(message=>message.startsWith(limits.label)),`${key} accepted ${value}`);
  assert.throws(()=>fromRecipe(JSON.stringify(toRecipe(state))),undefined,`recipe ${key} accepted ${value}`);
 }
 for(const value of bad(CANDIDATE_LIMITS)){const state=initialState();state.search.candidates=value;assert.ok(errors(state).length,`candidates accepted ${value}`);}
 let checked=0;
 for(const [type,rule] of Object.entries(STEPS))for(const field of rule.fields.filter(item=>item.integer))for(const value of bad(field)){
  const base=rule.tasks&&!rule.tasks.includes('regression')?setRole(initialState(),'result','target'):initialState(),{state,id}=addStep(base,type);
  findStep(state,id).step.settings[field.key]=value;checked++;
  assert.ok(check(state).some(problem=>problem.step===id&&problem.message.startsWith(field.label)),`${type}.${field.key} accepted ${value}`);
  assert.throws(()=>fromRecipe(JSON.stringify(toRecipe(state))),undefined,`recipe ${type}.${field.key} accepted ${value}`);
 }
 assert.ok(checked>=100);
});
test('copying, moving and resetting a step cannot hide a bad value',()=>{
 const added=addStep(initialState(),'polynomial'),bad=changeStep(added.state,added.id,{settings:{degree:2.5},tune:{degree:[3,2]}});
 const twin=duplicateStep(bad,added.id),count=state=>check(state).filter(problem=>/Highest power/.test(problem.message)).length;
 assert.equal(count(bad),1);assert.equal(count(twin.state),2);assert.equal(count(moveStep(twin.state,twin.id,0)),2);
 const reset=resetStep(bad,added.id);assert.equal(count(reset),0);assert.deepEqual(findStep(reset,added.id).step.tune,{});
});
test('a bad value is put back when its box leaves the screen',()=>{
 const start=initialState(),id=idOf(start,'impute-number');
 const constant=changeStep(start,id,{settings:{strategy:'constant',constant:1e9}});
 assert.match(errors(tidy(constant)).join(),/Fixed number/);
 assert.deepEqual(errors(tidy(changeStep(constant,id,{settings:{strategy:'median'}}))),[]);
 const ridge=idOf(start,'ridge'),tuned=changeStep(start,ridge,{tune:{alpha:[5,1]}});tuned.search.mode='tune';
 assert.match(errors(tidy(tuned)).join(),/must rise/);tuned.search.mode='manual';assert.deepEqual(errors(tidy(tuned)),[]);
});
test('steps with no columns to work on are pointed out',()=>{
 const state=setRole(setRole(initialState(),'line','exclude'),'grade','exclude');
 assert.deepEqual(errors(state),[]);assert.match(check(state).map(problem=>problem.message).join(),/category steps do nothing/);
});
test('random editing never breaks the rules, and every runnable pipeline reopens exactly',()=>{
 let seed=7;const random=n=>{seed=(seed*1103515245+12345)%2147483648;return Math.floor(seed/2147483648*n);},pick=list=>list[random(list.length)];
 let runnable=0;
 for(let round=0;round<3000;round++){
  let state=initialState();
  for(let step=0;step<8;step++){
   const steps=Object.values(state.lanes).flat(),id=steps.length?pick(steps).id:'step-0',column=pick(SAMPLE.columns);
   const action=random(9),number=pick([0,1,2,2.5,3,5,8,-1,50,NaN]);
   if(action===0)state=addStep(state,pick(Object.keys(STEPS))).state;
   else if(action===1)state=moveStep(state,id,random(4));
   else if(action===2)state=duplicateStep(state,id).state;
   else if(action===3)state=removeStep(state,id);
   else if(action===4)state=setRole(state,column.id,pick(['predictor',...SINGLE_ROLES,'exclude']));
   else if(action===5)state=setTask(state,pick(['regression','classification']));
   else if(action===6){const found=findStep(state,id),field=found&&pick(STEPS[found.step.type].fields.filter(item=>item.type==='number').concat(null));if(field)state=changeStep(state,id,{settings:{[field.key]:number},tune:field.tune?{[field.key]:pick([null,field.tune,[3,2],[2,2.5]])}:{}});}
   else if(action===7)state={...structuredClone(state),split:{...state.split,method:pick(Object.keys(SPLITS)),folds:pick([2,5,2.5]),gap:pick([0,3,.5])}};
   else state={...structuredClone(state),search:{mode:pick(['manual','tune']),candidates:pick([20,9.5])},score:pick(SCORES[state.task])[0]};
   state=tidy(state);
   assert.ok(state.lanes.model.length<=1);
   for(const role of SINGLE_ROLES)assert.ok(Object.values(state.roles).filter(value=>value===role).length<=1);
   for(const item of SAMPLE.columns)assert.ok(ROLES_BY_TYPE[item.type].includes(state.roles[item.id]));
   const ids=Object.values(state.lanes).flat().map(item=>item.id);assert.equal(new Set(ids).size,ids.length);
  }
  if(errors(state).length)continue;
  runnable++;assert.ok(Number.isInteger(fitCount(state).total));
  assert.deepEqual(toRecipe(fromRecipe(JSON.stringify(toRecipe(state)))),toRecipe(state));
 }
 assert.ok(runnable>100,'Too few runnable pipelines to prove anything: '+runnable);
});
test('a recipe cannot pair a model with the wrong kind of target',()=>{
 const recipe=toRecipe(setRole(initialState(),'result','target'));recipe.lanes.model=toRecipe(initialState()).lanes.model;
 assert.throws(()=>fromRecipe(JSON.stringify(recipe)),/Ridge regression cannot predict this kind of target/);
 const both=toRecipe(initialState());both.roles={...both.roles,yield:'predictor',result:'target'};
 assert.throws(()=>fromRecipe(JSON.stringify(both)),/cannot be predicted that way/);
});
test('spent final tests cannot be altered',()=>{
 const [entry]=spendFinalTest([],initialState());
 assert.throws(()=>{entry.experiment=9;},TypeError);
});
test('the prototype page is not an .html file, so site scans leave it alone',async()=>{
 const folder=new URL('../scripts/pyplot-ml-experiments/ux/',import.meta.url),files=await readdir(folder,{recursive:true});
 assert.ok(files.includes('prototype.html.tmpl'));
 assert.deepEqual(files.filter(file=>/\.html?$/i.test(file)),[]);
});
test('the preview serves the listed files as a web page and refuses the rest',async()=>{
 const preview=await startPreview();
 try{
  const origin=new URL(preview.url).origin,page=await fetch(origin+'/');
  assert.equal(page.url,preview.url);assert.match(page.headers.get('content-type'),/^text\/html/);
  const html=await page.text();assert.match(html,/<title>ML Studio prototype<\/title>/);
  for(const [,link] of html.matchAll(/(?:src|href)="([^"]+)"/g))assert.ok(Object.hasOwn(FILES,new URL(link,preview.url).pathname),link);
  for(const path of Object.keys(FILES))assert.equal((await fetch(origin+path)).status,200,path);
  for(const path of ['/package.json','/scripts/pyplot-ml-experiments/ux/README.md','/scripts/pyplot-ml-experiments/ux/..%2f..%2f..%2fpackage.json','/constructor'])assert.equal((await fetch(origin+path)).status,404,path);
 }finally{await preview.close();}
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
