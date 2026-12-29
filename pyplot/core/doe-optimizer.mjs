import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {FACTORIAL} from './doe-design.mjs';
import {MIXTURE} from './doe-mixture-design.mjs';
import {computeFactorial,factorialColumns,normalizeFactorialOptions} from './doe-factorial.mjs';
import {computeMixture,mixtureColumns,normalizeMixtureOptions} from './doe-mixture.mjs';
import {dispersionMode} from './doe-response.mjs';
import {studentCritical} from './scatter-fit-intervals.mjs';
import {createProbabilityModel,probabilityQuantile} from './probability-distributions.mjs';
import {desirability,desirabilityScore,inOptimizerDomain,optimizerDomains,optimizeResponses,sensitivityProfile} from './doe-optimizer-search.mjs';

export const OPTIMIZER='doe-optimizer',OPTIMIZER_NAME='Response Optimizer';
export const OPTIMIZER_MODES=[['maximize','Maximize'],['minimize','Minimize'],['target','Target'],['band','Target band']];
export const OPTIMIZER_MODELS=[FACTORIAL,MIXTURE];
export const OPTIMIZER_MAX_MODELS=5;
const code='INVALID_STATISTICAL_REQUEST';
const normal=createProbabilityModel('normal',[0,1]);
const invalid=message=>{throw new DataError(code,message);};
const id=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
const number=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e90;
const scalar=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096||number(value);
const sum=values=>values.reduce((total,value)=>total+value,0);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function optimizerFit(document){
 const {id,title,kind,request}=document;
 if(!OPTIMIZER_MODELS.includes(kind)||request?.method!==kind||request.selection)return null;
 const {source,methodVersion,options}=request;
 const {prediction,surfaceView,diagnostics,diagnosticFactor,view,reference,...fitOptions}=options;
 return {id,title,method:kind,methodVersion,response:source.columnId,options:fitOptions};
}

function formatFields(model,columns){
 const {method,options}=model;
 const lookup=id=>columns.find(column=>column.id===id)??{name:id};
 const levelsField=({id,levels},continuous)=>{
  const {name,unit}=lookup(id),label=unit?name+' ('+unit+')':name;
  return continuous&&typeof levels[0]==='number'?{id,name:label,min:levels[0],max:levels.at(-1)}:{id,name:label,levels};
 };
 if(method===MIXTURE){
  const amount=options.amountLevels.length>1?[levelsField({id:options.totalColumnId,levels:options.amountLevels},true)]:[];
  return [...options.components.map(({id,low,high})=>({id,name:lookup(id).name+' (proportion)',min:low,max:high})),
   ...options.process.map(item=>levelsField(item,true)),...amount];
 }
 return options.factors.map(item=>{
  const field=levelsField(item,options.family==='response-surface');
  if(options.family==='response-surface'&&field.levels===undefined){
   // The declared levels are the factorial low/high settings. The fitted
   // support and observed axial rows determine the actual search bounds.
   field.surface=true;
  }else if(options.family==='definitive'&&typeof item.levels[0]==='number'){
   field.levels=[item.levels[0],item.levels[0]/2+item.levels[1]/2,item.levels[1]];
  }
  return field;
 });
}
export const optimizerFields=formatFields;
export function optimizerResponseType(model){
 const mode=model.options.responseMode??'continuous';
 return dispersionMode(mode)?'sd':mode==='continuous'?'continuous':'probability';
}
function signature(model){
 const {method,options}=model;
 return method===MIXTURE?[method,options.components.map(({id,low,high})=>[id,low,high]),options.process,
  options.totalColumnId,options.amountLevels,options.constraints]:
  [method,options.family??'two-level',options.factors,options.splitPlot?.hardFactors??[]];
}

export function normalizeOptimizerOptions(input,columnId){
 checkFields(input,['columnIds','models','goals','rules','constraints','seed','scenario','sensitivity','confirmationRuns','confirmation'],code);
 if(!Array.isArray(input.models)||input.models.length<1||input.models.length>OPTIMIZER_MAX_MODELS||
    input.models[0]?.response!==columnId)invalid('Choose one to five saved fits for this worksheet revision.');
 const models=input.models.map(source=>{
  checkFields(source,['id','title','method','methodVersion','response','options'],code);
  if(!id(source.id)||!id(source.response)||!id(source.title)||source.title.length>120||
     !OPTIMIZER_MODELS.includes(source.method)||source.methodVersion!==1)invalid('Choose supported saved fits.');
  const raw=source.options;
  const fit=source.method===FACTORIAL?normalizeFactorialOptions(raw,source.response):normalizeMixtureOptions(raw,source.response);
  const {prediction,surfaceView,diagnostics,diagnosticFactor,view,reference,...options}=fit;
  return {id:source.id,title:source.title,method:source.method,methodVersion:1,response:source.response,options};
 });
 if(new Set(models.map(model=>model.id)).size!==models.length||models.some(model=>!same(signature(model),signature(models[0]))))
  invalid('Choose saved fits with the same design family, factor columns, levels and mixture region.');
 if(input.columnIds!==undefined&&!same(input.columnIds,models.map(model=>model.response)))
  invalid('The response columns must match the selected fits.');
 const fields=formatFields(models[0],[]);
 if(!Array.isArray(input.goals)||input.goals.length!==models.length)invalid('Set a response goal for each fit.');
 const goals=input.goals.map((item,i)=>{
  checkFields(item,['mode','lower','upper','target','targetHigh','weight','importance'],code);
  const {mode,lower=null,upper=null,target,weight=1,importance=1}=item;
  const targetHigh=mode==='band'?item.targetHigh:target;
  if(!OPTIMIZER_MODES.some(([key])=>key===mode)||!number(target)||!number(targetHigh)||
     (lower!==null&&!number(lower))||(upper!==null&&!number(upper))||
     mode!=='minimize'&&lower===null||mode!=='maximize'&&upper===null||
     lower!==null&&(mode==='minimize'?lower>target:lower>=target)||
     upper!==null&&(mode==='maximize'?upper<targetHigh:upper<=targetHigh)||targetHigh<target||
     !(number(weight)&&weight>=.1&&weight<=10&&number(importance)&&importance>=.1&&importance<=10))
   invalid('Check response '+(i+1)+' bounds, target, weight and importance.');
  const type=optimizerResponseType(models[i]);
  if(type!=='continuous'&&[lower,upper,target,targetHigh].some(value=>value!==null&&(value<0||type==='probability'&&value>1)))
   invalid(type==='probability'?'Binary response goals must use probabilities from 0 to 1.':'Standard-deviation goals must be nonnegative.');
  return {mode,lower,upper,target,targetHigh,weight,importance};
 });
 const rules=input.rules??fields.map(()=>({}));
 if(!Array.isArray(rules)||rules.length!==fields.length)invalid('Supply one factor rule per model field.');
 const restrictions=rules.map(item=>{
  checkFields(item,['low','high','step','fixed'],code);
  const {low=null,high=null,step=null,fixed=null}=item;
  if([low,high,step].some(value=>value!==null&&!number(value))||step!==null&&step<=0||
     low!==null&&high!==null&&low>high||fixed!==null&&!scalar(fixed))invalid('Check factor bounds, steps and held values.');
  return {low,high,step,fixed};
 });
 const constraints=input.constraints??[];
 if(!Array.isArray(constraints)||constraints.length>12)invalid('Enter up to 12 linear inequalities.');
 const inequalities=constraints.map(item=>{
  checkFields(item,['weights','max'],code);
  if(!Array.isArray(item.weights)||item.weights.length!==fields.length||
     item.weights.some((value,i)=>!number(value)||value!==0&&typeof fields[i].levels?.[0]==='string')||
     item.weights.every(value=>value===0)||!number(item.max))
   invalid('Enter one numeric coefficient per factor, with a zero coefficient for each categorical factor.');
  return {weights:[...item.weights],max:item.max};
 });
 const {seed=42,scenario=null,sensitivity=0,confirmationRuns=3,confirmation=null}=input;
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff||!Number.isInteger(sensitivity)||sensitivity<0||sensitivity>=fields.length||
    !Number.isInteger(confirmationRuns)||confirmationRuns<1||confirmationRuns>30||
    scenario!==null&&(!Array.isArray(scenario)||scenario.length!==fields.length||scenario.some(value=>!scalar(value))))
  invalid('Check the seed, factor settings, sensitivity axis and confirmation run count.');
 let measurements=null;
 if(confirmation!==null){
  checkFields(confirmation,['key','name','datasetId','version','rows'],code);
  const {key,name,datasetId,version,rows}=confirmation;
  if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)||!id(name)||!id(datasetId)||!Number.isSafeInteger(version)||version<1||
     !Array.isArray(rows)||rows.length<1||rows.length>30||rows.some(row=>!Array.isArray(row)||row.length!==models.length||row.some((cell,i)=>{
      const type=optimizerResponseType(models[i]);
      if(cell===null)return false;
      if(type==='continuous')return !number(cell);
      return !Array.isArray(cell)||cell.length!==2||!number(cell[0])||cell[0]<0||!Number.isSafeInteger(cell[1])||cell[1]<1||
       (type==='probability'?(!Number.isSafeInteger(cell[0])||cell[0]>cell[1]):cell[1]<2);
     })))invalid('Confirmation observations must match the selected response types.');
  measurements={key,name,datasetId,version,rows:rows.map(row=>row.map(value=>Array.isArray(value)?[...value]:value))};
 }
 return {models,goals,rules:restrictions,constraints:inequalities,seed,scenario:scenario?[...scenario]:null,sensitivity,confirmationRuns,confirmation:measurements};
}

const modelRequest=(request,model)=>({schemaVersion:1,method:model.method,methodVersion:1,source:{...request.source,columnId:model.response},
 selection:null,options:model.options});
export function optimizerColumns(dataset,request){
 if(request.selection)invalid('Optimize fits from the entire pinned experiment worksheet.');
 for(const model of request.options.models){
  (model.method===MIXTURE?mixtureColumns:factorialColumns)(dataset,modelRequest(request,model));
 }
}

export async function confirmationKey(request,settings){
 const {source,options}=request;
 const fit=options.models.map(({id,method,methodVersion,response,options})=>({id,method,methodVersion,response,options}));
 const bytes=new TextEncoder().encode(JSON.stringify({source,fit,settings}));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}

function aggregateConfirmation(rows,type,level){
 const usable=rows.filter(value=>value!==null),runs=usable.length;
 if(!runs)return {runs,observed:null,interval:[null,null]};
 if(type==='probability'){
  const events=sum(usable.map(row=>row[0])),trials=sum(usable.map(row=>row[1])),observed=events/trials;
  const z=probabilityQuantile(normal,(1+level)/2);
  const denom=1+z*z/trials,mid=(observed+z*z/(2*trials))/denom;
  const half=z*Math.sqrt(observed*(1-observed)/trials+z*z/(4*trials*trials))/denom;
  return {runs,trials,observed,interval:[Math.max(0,mid-half),Math.min(1,mid+half)]};
 }
 if(type==='sd'){
  const df=sum(usable.map(row=>row[1]-1));
  return {runs,observed:Math.sqrt(sum(usable.map(([sd,n])=>sd*sd*(n-1)))/df),interval:[null,null]};
 }
 const observed=sum(usable)/runs,half=runs<2?null:studentCritical(runs-1,level)*Math.sqrt(sum(usable.map(value=>(value-observed)**2))/(runs*(runs-1)));
 return {runs,observed,interval:half===null?[null,null]:[observed-half,observed+half]};
}

export async function computeOptimizer(dataset,request,{original,signal,onProgress}={}){
 optimizerColumns(dataset,request);
 const {options}=request,{models,goals,rules,constraints}=options;
 const predictors=[];
 const responses=[];
 for(const model of models){
  let predictor;
  const compute=model.method===MIXTURE?computeMixture:computeFactorial;
  const {result}=await compute(dataset,modelRequest(request,model),{original,signal,onPredictor:value=>{predictor=value;}});
  if(!predictor)invalid('The saved model cannot score response settings.');
  predictors.push(predictor);
  responses.push({name:result.response,id:model.id,title:model.title,method:model.method,mode:optimizerResponseType(model),confidence:model.options.confidence,
   warning:result.warning??null});
 }
 const observed=predictors.flatMap(predictor=>predictor.points);
 const baseFields=formatFields(models[0],dataset.columns);
 const centers=models[0].method===FACTORIAL&&['two-level','screening'].includes(models[0].options.family??'two-level')?
  predictors[0].centers:[];
 // A pseudo-center combines every numeric midpoint with an observed categorical combination.
 const otherCenters=centers.length?predictors.slice(1).map(predictor=>new Set(predictor.centers.map(point=>JSON.stringify(point)))):[];
 const sharedCenters=centers.filter(point=>otherCenters.every(supported=>supported.has(JSON.stringify(point))));
 const centerKeys=new Set(sharedCenters.map(point=>JSON.stringify(point)));
 const midpoints=baseFields.map(({levels})=>typeof levels?.[0]==='number'?levels[0]/2+levels[1]/2:null);
 const fields=baseFields.map((field,i)=>{
  if(sharedCenters.length&&midpoints[i]!==null)return {...field,levels:[field.levels[0],midpoints[i],field.levels[1]]};
  if(!field.surface)return field;
  const bounds=predictors.map(model=>{
   const values=model.points.map(settings=>settings[i]);return [Math.min(...values),Math.max(...values)];
  });
  return {...field,min:Math.max(...bounds.map(([lo])=>lo)),max:Math.min(...bounds.map(([,hi])=>hi))};
 });
 const domains=optimizerDomains(fields,rules),mixture=models[0].method===MIXTURE?models[0].options.components.length:0;
 function evaluate(settings,intervals=false){
  if(settings.some((value,i)=>!inOptimizerDomain(value,domains[i])))return null;
  if(sharedCenters.length&&settings.some((value,i)=>midpoints[i]===value)&&!centerKeys.has(JSON.stringify(settings)))return null;
  if(constraints.some(({weights,max})=>sum(weights.map((weight,i)=>weight===0?0:weight*settings[i]))-max>1e-10*Math.max(1,Math.abs(max))))return null;
  const predictions=predictors.map(predictor=>predictor.predict(settings,intervals));
  if(predictions.some(row=>!row||!Number.isFinite(row.estimate)))return null;
  return {settings:[...settings],predictions,...desirabilityScore(predictions.map(row=>row.estimate),goals)};
 }
 const search=await optimizeResponses({domains,mixture,region:models[0].options,evaluate,observed:[...sharedCenters,...observed],
  scenario:options.scenario,seed:options.seed,signal,onProgress});
 const alternatives=search.alternatives.map(point=>evaluate(point.settings,true));
 const selected=options.scenario?evaluate(options.scenario,true):alternatives[0]??null;
 const sensitivity=selected?sensitivityProfile(evaluate,selected.settings,domains,options.sensitivity,mixture):null;
 const key=selected?await confirmationKey(request,selected.settings):null;
 let confirmation=null;
 if(options.confirmation){
  const observations=options.confirmation;
  confirmation={name:observations.name,datasetId:observations.datasetId,version:observations.version,matched:observations.key===key,rows:[]};
  if(confirmation.matched)confirmation.rows=responses.map(({mode,confidence},i)=>{
   const stat=aggregateConfirmation(observations.rows.map(row=>row[i]),mode,confidence/100);
   const estimate=selected.predictions[i].estimate;
   return {...stat,difference:stat.observed===null?null:stat.observed-estimate,
    desirability:stat.observed===null?null:desirability(stat.observed,goals[i])};
  });
 }
 const {alternatives:rough,...evidence}=search;
 return {request,result:{name:dataset.name,domains,responses,alternatives,selected,sensitivity,key,confirmation,
  search:evidence,scenarioOutside:Boolean(options.scenario&&!selected),
  allUnacceptable:search.feasible>0&&search.acceptable===0}};
}
