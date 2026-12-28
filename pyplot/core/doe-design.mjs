import {DataError} from './data-error.mjs';
import {PB12_MAX_FACTORS,PB12_RUNS,plackettBurman12} from './doe-screening.mjs';

export const FACTORIAL='doe-factorial';
export const FACTORIAL_NAME='Factorial Analysis';
export const DOE_MAX_RUNS=4096;
export const DOE_RUN_COLUMNS=Object.freeze(['Run ID','Standard order','Run order','Block','Point type','Replicate']);
const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const name=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80;
const numeric=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const countBits=mask=>mask.toString(2).replaceAll('0','').length;

export const factorialLevels=factor=>factor.levels??[factor.low,factor.high];
export const MAX_FACTOR_LEVELS=12;

export function normalizeFactorialDesign(input){
 if(input?.version===2)return normalizeGeneralDesign(input);
 const screening=input?.version===3&&input.family==='plackett-burman';
 if(!input||(input.version!==1&&!screening)||!name(input.name)||!name(input.response)||
    !Array.isArray(input.factors)||!integer(input.factors.length,2,screening?PB12_MAX_FACTORS:8)||
    !integer(input.replicates,1,32)||!integer(input.centersPerBlock,0,64)||
    !integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||!['one','replicate'].includes(input.blocks)||
    !Array.isArray(input.generators)||input.generators.length>input.factors.length-2)
  invalid('Check the experiment, factor count, replication and run order settings.');
 if(screening&&(input.generators.length||input.centersPerBlock||typeof input.foldover!=='boolean'))
  invalid('The 12-run screening design uses its fixed construction and optional full foldover.');
 const names=new Set(DOE_RUN_COLUMNS.map(value=>value.toLowerCase()));
 const unique=value=>{
  if(!name(value)||names.has(value.trim().toLowerCase()))invalid('Use unique factor and response names that differ from the run columns.');
  names.add(value.trim().toLowerCase());
  return value.trim();
 };
 const response=unique(input.response);
 const factors=input.factors.map(factor=>{
  if(!factor||!['continuous','categorical'].includes(factor.type))invalid('Choose continuous or categorical for each factor.');
  const {low,high,type}=factor;
  if(type==='continuous'?(!numeric(low)||!numeric(high)||!(high>low)):(!name(low)||!name(high)||low.trim()===high.trim()))
   invalid('Each factor needs two distinct levels. For continuous factors enter low then high.');
  return Object.freeze({name:unique(factor.name),type,low:type==='categorical'?low.trim():low,high:type==='categorical'?high.trim():high});
 });
 const base=factors.length-input.generators.length;
 const generators=input.generators.map(generator=>{
  if(!generator||!integer(generator.mask,1,(1<<base)-1)||countBits(generator.mask)<2||![1,-1].includes(generator.sign))
   invalid('Each generator must be a signed product of at least two base factors.');
  return Object.freeze({mask:generator.mask,sign:generator.sign});
 });
 if(new Set(generators.map(value=>value.mask)).size!==generators.length)invalid('Choose distinct generator products so that main effects do not coincide.');
 if(input.centersPerBlock&&factors.some(factor=>factor.type!=='continuous'))
  invalid('This center-point design needs continuous factors. Set centers per block to zero or use numeric factors.');
 if(input.centersPerBlock&&factors.some(({low,high})=>!(low/2+high/2>low&&low/2+high/2<high)))
  invalid('A center point must be numerically distinct from both levels.');
 const blockCount=input.blocks==='one'?1:input.replicates;
 const baseRuns=screening?PB12_RUNS*(input.foldover?2:1):1<<base;
 const runCount=baseRuns*input.replicates+blockCount*input.centersPerBlock;
 if(runCount>DOE_MAX_RUNS)invalid('The design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({version:input.version,...(screening?{family:'plackett-burman',foldover:input.foldover}:{}),
  name:input.name.trim(),response,factors:Object.freeze(factors),generators:Object.freeze(generators),
  replicates:input.replicates,centersPerBlock:input.centersPerBlock,blocks:input.blocks,seed:input.seed,randomize:input.randomize});
}

function normalizeGeneralDesign(input){
 if(input.family!=='general'||!name(input.name)||!name(input.response)||
    !Array.isArray(input.factors)||!integer(input.factors.length,2,8)||
    !integer(input.replicates,1,32)||!integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||
    !['one','replicate'].includes(input.blocks))
  invalid('Check the general factorial design settings.');
 const names=new Set([...DOE_RUN_COLUMNS,input.response.trim()].map(value=>value.toLowerCase()));
 if(names.size!==DOE_RUN_COLUMNS.length+1)invalid('Use a response name different from the run columns.');
 const factors=input.factors.map(factor=>{
  if(!name(factor?.name)||names.has(factor.name.trim().toLowerCase())||
     !Array.isArray(factor.levels)||!integer(factor.levels.length,2,MAX_FACTOR_LEVELS)||
     !(factor.levels.every(numeric)||factor.levels.every(name)))
   invalid('Each general factorial factor needs a unique name and 2 to '+MAX_FACTOR_LEVELS+' levels of one type.');
  names.add(factor.name.trim().toLowerCase());
  const levels=factor.levels.map(value=>typeof value==='string'?value.trim():value);
  if(new Set(levels).size!==levels.length)invalid('Factor levels must be distinct.');
  return Object.freeze({name:factor.name.trim(),type:levels.every(numeric)?'continuous':'categorical',levels:Object.freeze(levels)});
 });
 if(factors.reduce((total,factor)=>total*factor.levels.length,input.replicates)>DOE_MAX_RUNS)
  invalid('The design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({version:2,family:'general',name:input.name.trim(),response:input.response.trim(),
  factors:Object.freeze(factors),replicates:input.replicates,blocks:input.blocks,seed:input.seed,randomize:input.randomize});
}

export function termName(mask,count){
 return Array.from({length:count},(_,i)=>mask&(1<<i)?String.fromCharCode(65+i):'').join('')||'I';
}

export function factorialAliases(recipe){
 const {factors,generators=[]}=recipe,base=factors.length-generators.length;
 const relation=[{mask:0,sign:1}];
 generators.forEach(({mask,sign},i)=>{
  const word=mask|(1<<(base+i));
  relation.push(...relation.map(item=>({mask:item.mask^word,sign:item.sign*sign})));
 });
 const resolution=generators.length?Math.min(...relation.slice(1).map(({mask})=>countBits(mask))):null;
 return {resolution,relation,terms:Array.from({length:(1<<factors.length)-1},(_,i)=>({
  term:termName(i+1,factors.length),
  aliases:relation.slice(1).map(({mask,sign})=>({term:termName((i+1)^mask,factors.length),sign})),
 }))};
}

// The integer RNG and Fisher–Yates order are part of recipe version 1.
function seeded(seed){
 let state=seed;
 return ()=>{
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return state/4294967296;
 };
}
function reorder(rows,random){
 for(let i=rows.length-1;i>0;i--){
  const j=Math.floor(random()*(i+1));
  [rows[i],rows[j]]=[rows[j],rows[i]];
 }
}
export function factorialSchedule(input){
 const recipe=normalizeFactorialDesign(input),{factors,generators=[],replicates,blocks,centersPerBlock=0}=recipe;
 const general=recipe.family==='general',base=factors.length-generators.length;
 const screening=recipe.family==='plackett-burman'?plackettBurman12(factors.length):null;
 const count=screening?screening.length:general?factors.reduce((total,factor)=>total*factor.levels.length,1):1<<base;
 const groupCount=blocks==='one'?1:replicates;
 const groups=Array.from({length:groupCount},()=>[]);
 let standard=0;
 function add(group,replicate,point,codes){
  const settings=factors.map(({levels,low,high},i)=>general?levels[codes[i]]:codes[i]===0?low/2+high/2:codes[i]>0?high:low);
  groups[group].push({id:'R'+(++standard),standard,block:group+1,replicate,point,codes,settings});
 }
 for(let group=0;group<groupCount;group++){
  for(let rep=1;rep<=replicates;rep++){
   if(blocks==='replicate'&&group!==rep-1)continue;
   if(screening){
    for(const codes of screening)add(group,rep,'Screening',codes);
    if(recipe.foldover)for(const codes of screening)add(group,rep,'Foldover',codes.map(value=>-value));
    continue;
   }
   for(let corner=0;corner<count;corner++){
    if(general){
     let remainder=corner;
     const indices=factors.map(({levels})=>{
      const index=remainder%levels.length;
      remainder=Math.floor(remainder/levels.length);
      return index;
     });
     add(group,rep,'Factorial',indices);
     continue;
    }
    const codes=Array.from({length:base},(_,i)=>corner&(1<<i)?1:-1);
    for(const {mask,sign} of generators)codes.push(codes.slice(0,base).reduce((p,c,i)=>mask&(1<<i)?p*c:p,sign));
    add(group,rep,'Corner',codes);
   }
  }
  for(let i=0;i<centersPerBlock;i++)add(group,null,'Center',factors.map(()=>0));
 }
 if(recipe.randomize){
  const random=seeded(recipe.seed);
  for(const group of groups)reorder(group,random);
 }
 return {recipe,runs:groups.flat().map((row,i)=>({...row,order:i+1}))};
}

export function factorialWorksheet(input){
 const {recipe,runs}=factorialSchedule(input);
 return {name:recipe.name,source:{kind:'manual',doe:recipe},
  columns:[
   {name:DOE_RUN_COLUMNS[0],type:'text',roles:['identifier']},
   ...DOE_RUN_COLUMNS.slice(1).map((name,index)=>({name,type:index===3?'text':'integer'})),
   ...recipe.factors.map(({name,type})=>({name,type:type==='continuous'?'number':'text',roles:['predictor']})),
   {name:recipe.response,type:'number',roles:['response']},
  ],
  rows:runs.map(run=>[run.id,run.standard,run.order,run.block,run.point,run.replicate,...run.settings,null]),
 };
}
