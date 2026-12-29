import { factorialSchedule, DOE_MAX_RUNS } from './doe-design.mjs';
import { screeningMainAlias } from './doe-screening.mjs';
import { leastSquares } from './two-way-anova-model.mjs';
import { studentCritical } from './scatter-fit-intervals.mjs';
import { twoSidedStudentPower } from './anova-distributions.mjs';

export const DEFAULT_DOE_PLANNING=Object.freeze({effect:2,sigma:1,alpha:.05,target:.8,budget:48,objective:'screen'});

function designInformation(runs,factors,curvature){
 const blocks=[...new Set(runs.map(({block})=>block))];
 const matrix=runs.map(({codes,block,point})=>[1,...codes,
  ...blocks.slice(0,-1).map(level=>block===blocks.at(-1)?-1:Number(level===block)),
  ...(curvature?[Number(point==='Center'||point==='Pseudo center')]:[])]);
 const df=matrix.length-matrix[0].length;
 if(df<1)return {df,variance:null};
 const fit=leastSquares(matrix,Array(matrix.length).fill(0));
 if(!fit)return {df,variance:null};
 const variance=Math.max(...factors.map((_,i)=>fit.leverage(matrix[0].map((__,j)=>Number(j===i+1)))));
 return {df,variance};
}

function powerAt(information,settings,effect=settings.effect){
 if(information.variance===null)return null;
 const {df,variance}=information,critical=studentCritical(df,1-settings.alpha);
 // In a ±1 coding, the low-to-high change is twice the linear coefficient.
 return twoSidedStudentPower(df,critical,(effect/settings.sigma)/(2*Math.sqrt(variance)));
}

export function screeningPower(recipe,settings){
 const plan=factorialSchedule(recipe);
 if(plan.recipe.family==='general')throw new RangeError('Power here estimates a two-level contrast or a definitive screening linear effect.');
 const {runs}=plan,curvature=plan.recipe.family==='plackett-burman'&&plan.recipe.centersPerBlock>0;
 const information=designInformation(runs,plan.recipe.factors,curvature);
 const power=powerAt(information,settings);
 let detectable=null;
 if(power!==null&&settings.target<=settings.alpha)detectable=0;
 else if(power!==null){
  let high=settings.sigma;
  for(let i=0;i<60&&powerAt(information,settings,high)<settings.target;i++)high*=2;
  let low=0;
  for(let i=0;i<48;i++){
   const mid=low+(high-low)/2;
   if(powerAt(information,settings,mid)<settings.target)low=mid;else high=mid;
  }
  detectable=high;
 }
 const curve=[];
 if(recipe.family!=='foldover'){
  // All replicates add the same number of rows and the same within-block settings.
  const first=factorialSchedule({...recipe,replicates:1}).runs,cap=Math.min(32,Math.floor(Math.min(settings.budget,DOE_MAX_RUNS)/first.length));
  // A saturated replicate still identifies coefficient variances for planning repeated runs.
  const variance=curvature?designInformation(first,plan.recipe.factors,true).variance:informationForOneReplicate(first,plan.recipe.factors);
  for(let replicates=1;replicates<=cap;replicates++){
   const count=first.length*replicates;
   const blocks=(recipe.blocks==='replicate'?replicates:1)*(recipe.separateFoldoverBlocks?2:1);
   const df=count-plan.recipe.factors.length-blocks-Number(curvature);
   const result=df>0&&variance!==null?powerAt({df,variance:variance/replicates},settings):null;
   curve.push({replicates,runs:count,power:result});
  }
 }
 return {power,detectable,df:information.df,runs:runs.length,
  replicates:curve.find(row=>row.power!==null&&row.power>=settings.target)?.replicates??null,curve};
}
function informationForOneReplicate(runs,factors){
 const matrix=runs.map(({codes})=>[1,...codes]),fit=leastSquares(matrix,Array(matrix.length).fill(0));
 return fit?Math.max(...factors.map((_,i)=>fit.leverage(matrix[0].map((__,j)=>Number(j===i+1))))):null;
}

export function compareScreeningDesigns(input,settings){
 const {factors}=input;
 const base={name:input.name,response:input.response,factors,blocks:input.blocks,replicates:input.replicates,seed:input.seed,
  randomize:input.randomize,generators:[],centersPerBlock:0,planning:settings};
 const screening={...base,version:3,family:'plackett-burman',centersPerBlock:input.family==='plackett-burman'?input.centersPerBlock:0};
 const candidates=[
  ...(factors.length<=8?[{label:'Full factorial',recipe:{...base,version:1}}]:[]),
  ...(input.generators?.length?[{label:'Regular fraction',recipe:{...base,version:1,generators:input.generators}}]:[]),
  {label:'Plackett–Burman',recipe:{...screening,foldover:false}},
  {label:'Plackett–Burman with foldover',recipe:{...screening,foldover:true,separateFoldoverBlocks:true}},
  ...(factors.some(factor=>factor.type==='continuous')?[{label:'Definitive screening',recipe:{...base,version:4,family:'definitive',foldover:false}}]:[]),
 ];
 const results=candidates.flatMap(({label,recipe})=>{
  try{
   const {runs}=factorialSchedule(recipe),power=screeningPower(recipe,settings);
   return [{label,recipe,...power,withinBudget:runs.length<=settings.budget,
    alias:screeningMainAlias(runs.filter(run=>recipe.family!=='plackett-burman'||run.point==='Screening'||run.point==='Foldover').map(run=>run.codes),factors),quadratic:recipe.family==='definitive',
    capability:recipe.family==='definitive'||recipe.family==='plackett-burman'&&recipe.centersPerBlock?'curvature':recipe.version===1&&!recipe.generators.length?'interactions':'screen'}];
  }catch(error){
   if(error.code!=='INVALID_DOE_DESIGN')throw error;
   return [{label,recipe:null,error:error.message}];
  }
 });
 const objective=settings.objective??'screen';
 const ranked=results.filter(item=>item.recipe&&item.withinBudget&&item.power!==null&&
  (objective==='screen'||item.capability===objective)).sort((a,b)=>
  Number(b.power>=settings.target)-Number(a.power>=settings.target)||a.runs-b.runs||a.alias-b.alias);
 if(ranked[0])ranked[0].recommendation=ranked[0].power>=settings.target?'Meets target for the selected objective':'Eligible within budget. Target power is higher.';
 return results;
}
