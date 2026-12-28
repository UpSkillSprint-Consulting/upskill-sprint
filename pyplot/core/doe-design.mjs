import {DataError} from './data-error.mjs';

export const FACTORIAL='doe-factorial';
export const FACTORIAL_NAME='Factorial Analysis';
export const DOE_MAX_RUNS=4096;
export const DOE_RUN_COLUMNS=Object.freeze(['Run ID','Standard order','Run order','Block','Point type','Replicate']);
const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const name=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80;
const numeric=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const countBits=mask=>mask.toString(2).replaceAll('0','').length;

export function normalizeFactorialDesign(input){
 if(!input||input.version!==1||!name(input.name)||!name(input.response)||
    !Array.isArray(input.factors)||!integer(input.factors.length,2,8)||
    !integer(input.replicates,1,32)||!integer(input.centersPerBlock,0,64)||
    !integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||!['one','replicate'].includes(input.blocks)||
    !Array.isArray(input.generators)||input.generators.length>input.factors.length-2)
  invalid('Check the experiment, factor count, replication and run order settings.');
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
 const runCount=(1<<base)*input.replicates+blockCount*input.centersPerBlock;
 if(runCount>DOE_MAX_RUNS)invalid('The design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({version:1,name:input.name.trim(),response,factors:Object.freeze(factors),generators:Object.freeze(generators),
  replicates:input.replicates,centersPerBlock:input.centersPerBlock,blocks:input.blocks,seed:input.seed,randomize:input.randomize});
}

export function termName(mask,count){
 return Array.from({length:count},(_,i)=>mask&(1<<i)?String.fromCharCode(65+i):'').join('')||'I';
}

export function factorialAliases(recipe){
 const {factors,generators}=recipe,base=factors.length-generators.length;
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
 const recipe=normalizeFactorialDesign(input),{factors,generators,replicates,blocks,centersPerBlock}=recipe;
 const base=factors.length-generators.length,count=1<<base,groupCount=blocks==='one'?1:replicates;
 const groups=Array.from({length:groupCount},()=>[]);
 let standard=0;
 function add(group,replicate,point,codes){
  const settings=factors.map(({low,high},i)=>codes[i]===0?low/2+high/2:codes[i]>0?high:low);
  groups[group].push({id:'R'+(++standard),standard,block:group+1,replicate,point,codes,settings});
 }
 for(let group=0;group<groupCount;group++){
  for(let rep=1;rep<=replicates;rep++){
   if(blocks==='replicate'&&group!==rep-1)continue;
   for(let corner=0;corner<count;corner++){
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
