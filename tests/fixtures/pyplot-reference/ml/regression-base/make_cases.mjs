// Makes cases.json: two made-up worksheets, the questions asked about them, and the split that PyPlot itself planned. It holds no answers:
// make_reference.py works those out. Usage: node make_cases.mjs, then python make_reference.py
import {writeFile} from 'node:fs/promises';
import {addWorkerOperation,createWorkerService} from '../../../../../pyplot/core/worker-service.mjs';
import {createMLDataService} from '../../../../../pyplot/core/ml/integration/data-service.mjs';
import {enter,prepare,step} from './sheets.mjs';

addWorkerOperation('mlData',createMLDataService);
/** A small, fixed random source, so that the file is the same every time. */
const source=seed=>{let state=seed;const next=()=>{state=Math.imul(state^state>>>15,state|1);state^=state+Math.imul(state^state>>>7,state|61);return ((state^state>>>14)>>>0)/2**32;};return {next:()=>{state=state+0x6d2b79f5|0;const keep=state,value=next();state=keep;return value;}};};
const round=(value,digits)=>Number(value.toFixed(digits));
function steel(){
 const {next}=source(20270101),normal=()=>next()+next()+next()+next()+next()+next()-3,rows=[];
 for(let heat=0;heat<48;heat++){
  const carbon=.08+.012*normal(),base=4*normal(),grade=heat%16===5?'X70':heat===9?'Trial "A"':heat===20?'blank':['X52','X60','X65'][Math.floor(next()*3)];
  for(let test=0;test<5;test++){
   const place=rows.length,finish=820+15*normal(),speed=3+.4*normal(),copper=.02+.01*normal(),line=1+Math.floor(next()*4),load=1250000+40000*normal();
   const strength=480+900*(carbon-.08)-.4*(finish-820)+3*(speed-3)+[0,6,-4,2][line-1]+(grade==='X70'?14:0)+load/2e5+base+5*normal();
   rows.push([`H${100+heat}`,round(carbon+.001*normal(),4),place%17===3?null:round(finish,1),place%23===7?null:round(speed,2),copper<.015?'<0.015':round(copper,3),round(load,0),7,place%29===4?null:`Line ${line}`,place%41===6?null:grade,round(strength,1)]);
  }
 }
 return {columns:[['heat','text'],['carbon','number'],['finish','number'],['speed','number'],['copper','number'],['load','number'],['plant','number'],['line','text'],['grade','text'],['strength','number']],rows};
}
/** Few rows and many categories, so that there are more columns than training rows. */
function small(){
 const {next}=source(77),rows=[];
 for(let heat=0;heat<20;heat++)for(let test=0;test<2;test++)rows.push([`S${heat}`,round(10*next(),2),round(5*next(),3),`P${Math.floor(next()*26)}`,`Q${Math.floor(next()*22)}`,round(50+20*next(),2)]);
 return {columns:[['heat','text'],['width','number'],['depth','number'],['part','text'],['place','text'],['strength','number']],rows};
}
const fill=strategy=>step('fill','fill-number',{strategy}),scale=step('scale','standardize'),blank=step('blank','fill-category'),encode=minRows=>step('encode','one-hot',{minRows}),model=(method,settings={})=>step('model',method,settings);
const numbers=['carbon','finish','speed','copper','load','plant'].map(name=>[name,'numeric']),names=[['line','category'],['grade','category']],few=[['width','numeric'],['part','category'],['depth','numeric'],['place','category']];
const usual={sheet:'steel',predictors:[...numbers,...names],numeric:[fill('median'),scale],category:[blank,encode(1)],measure:'rmse'},tight={sheet:'small',predictors:few,numeric:[fill('median'),scale],category:[blank,encode(1)],measure:'rmse'};
export const CASES=[
 {...usual,name:'linear-all',model:model('linear')},
 {...usual,name:'ridge-all',model:model('ridge',{alpha:1})},
 {...usual,name:'ridge-rare-mean-unscaled',numeric:[fill('mean')],category:[blank,encode(10)],model:model('ridge',{alpha:100}),measure:'mae',censored:'use-limit'},
 {...usual,name:'ridge-weak-unscaled',numeric:[fill('median')],model:model('ridge',{alpha:.0001}),measure:'r2'},
 {...usual,name:'linear-numbers-unscaled',predictors:numbers,numeric:[fill('mean')],category:[],model:model('linear'),measure:'mae'},
 {...usual,name:'ridge-categories',predictors:names,numeric:[],model:model('ridge',{alpha:5})},
 {...usual,name:'baseline-mean',model:model('baseline',{strategy:'mean'})},
 {...usual,name:'baseline-median',model:model('baseline',{strategy:'median'}),measure:'mae'},
 {...tight,name:'linear-wide',model:model('linear')},
 {...tight,name:'ridge-wide',model:model('ridge',{alpha:.5})}
];
/** The same questions with every target multiplied by a very small or very large number. Squares of such numbers do not fit in a computer's numbers. */
export const SCALED=[[1e-200,'tiny'],[1e-160,'small'],[1e97,'large']].flatMap(([scale,size])=>[
 {...usual,name:'linear-'+size,model:model('linear'),measure:'r2',scale},{...usual,name:'ridge-'+size,model:model('ridge',{alpha:1}),scale},{...usual,name:'baseline-'+size,model:model('baseline',{strategy:'mean'}),measure:'mae',scale}]);
/**
 * 90 heats in the order they were cast. Every sixth heat has one more sample weeks later, so it runs across cuts in time. Some samples are
 * entered twice. The target is never 0 or less, and differs by a factor, as a life or a toughness does.
 */
function dated(){
 const {next}=source(8891),normal=()=>next()+next()+next()+next()+next()+next()-3,rows=[],start=Date.UTC(2026,0,5,6),iso=time=>new Date(time).toISOString();
 for(let heat=0;heat<90;heat++){
  const carbon=.09+.015*normal(),base=.12*normal(),cast=start+heat*15*3600000,count=2+Math.floor(next()*3);
  for(let test=0;test<count;test++){
   const late=heat%6===4&&test===count-1,finish=830+18*normal(),plate=['Plate','Coil','Strip'][Math.floor(next()*3)],drift=heat/300;
   rows.push([`D${100+heat}`,iso(cast+test*1800000+(late?16*86400000:0)),round(carbon+.001*normal(),4),rows.length%19===3?null:round(finish,1),plate,round(Math.exp(4.6-6*(carbon-.09)-.006*(finish-830)+(plate==='Coil'?.15:0)+drift+base+.15*normal()),2)]);
  }
 }
 for(const row of [12,77,140,201])rows.push([...rows[row]]);
 return {columns:[['heat','text'],['cast','datetime'],['carbon','number'],['finish','number'],['form','text'],['strength','number']],rows};
}
const learned=method=>step('learn',method),parts=[['carbon','numeric'],['finish','numeric'],['form','category']],later={sheet:'dated',predictors:parts,numeric:[fill('median'),scale],category:[blank,encode(1)],measure:'rmse',model:model('ridge',{alpha:1})};
const PLANS={random:{method:'random',rowsAreIndependent:true,seed:5},ordered:{method:'ordered'},gap:{method:'ordered',gapDays:4.5,testPercent:25},'grouped-ordered':{method:'grouped-ordered',folds:3},'grouped-gap':{method:'grouped-ordered',gapDays:2,folds:3,testPercent:25},grouped:{method:'grouped',seed:3,testPercent:30},few:{method:'grouped',seed:3,testPercent:15}};
/** Every split with its own plan, the two target transforms, and the intervals of the final test. */
export const EVALUATION=[
 ...Object.entries(PLANS).flatMap(([plan,split])=>[{...later,name:'ridge-'+plan,plan,split},{...later,name:'linear-'+plan,plan,split,model:model('linear'),measure:'r2'},{...later,name:'baseline-'+plan,plan,split,model:model('baseline',{strategy:'mean'}),measure:'mae'}]),
 ...['target-log','target-log1p'].flatMap(method=>[{...later,name:'ridge-'+method,plan:'grouped',split:PLANS.grouped,target:learned(method)},{...later,name:'linear-later-'+method,plan:'grouped-gap',split:PLANS['grouped-gap'],target:learned(method),model:model('linear'),measure:'mae'},{...later,name:'baseline-'+method,plan:'random',split:PLANS.random,target:learned(method),model:model('baseline',{strategy:method==='target-log'?'mean':'median'}),measure:'r2'}]),
 {...later,name:'ridge-repeats',plan:'repeats',split:PLANS.random,rules:{mode:'keep-together',keys:['heat','cast'],blanks:'differ',keep:null}}];
const sheets={steel:steel(),small:small()},evaluation={sheet:dated()};
export async function plan(name,sheet){
 const service=createWorkerService(),ask=async(...args)=>service(...args),{split}=await prepare(ask,CASES.find(item=>item.sheet===name),await enter(ask,sheet)),list=values=>[...values];
 return {train:list(split.holdout.train),test:list(split.holdout.test),folds:split.folds.map(fold=>({train:list(fold.train),check:list(fold.check)}))};
}
export async function evaluationPlans(sheet){
 const service=createWorkerService(),ask=async(...args)=>service(...args),list=values=>[...values],entered=await enter(ask,sheet),plans={};
 for(const item of EVALUATION)if(!plans[item.plan]){const {split,projection}=await prepare(ask,item,entered);plans[item.plan]={train:list(split.holdout.train),test:list(split.holdout.test),folds:split.folds.map(fold=>({train:list(fold.train),check:list(fold.check)})),links:projection.links&&list(projection.links)};}
 return plans;
}
if(process.argv[1]===new URL(import.meta.url).pathname){
 const splits={steel:await plan('steel',sheets.steel),small:await plan('small',sheets.small)};
 const text=JSON.stringify({note:'Made-up worksheets. Made by make_cases.mjs.',sheets,splits,cases:CASES,scaled:SCALED},null,1).replace(/\[\s+([^[\]{}]*?)\s+\]/g,(_,inner)=>'['+inner.replace(/\s*\n\s*/g,' ')+']');
 await writeFile(new URL('cases.json',import.meta.url),text+'\n');
 const more=JSON.stringify({note:'A made-up worksheet with dates. Made by make_cases.mjs.',sheet:evaluation.sheet,plans:await evaluationPlans(evaluation.sheet),cases:EVALUATION},null,1).replace(/\[\s+([^[\]{}]*?)\s+\]/g,(_,inner)=>'['+inner.replace(/\s*\n\s*/g,' ')+']');
 await writeFile(new URL('evaluation.json',import.meta.url),more+'\n');console.log(splits.steel.train.length,splits.steel.test.length,splits.small.train.length,splits.small.test.length);
}
