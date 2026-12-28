import {surfaceAlpha,surfaceFamily,surfacePoints,surfaceValue} from './doe-surface.mjs';
import {DataError} from './data-error.mjs';
import {DSD_MAX_FACTORS,PB12_MAX_FACTORS,PB12_RUNS,definitiveScreening,plackettBurman12} from './doe-screening.mjs';

export const FACTORIAL='doe-factorial';
export const FACTORIAL_NAME='Factorial Analysis';
export const DOE_MAX_RUNS=4096;
export const DOE_RUN_COLUMNS=Object.freeze(['Run ID','Standard order','Run order','Block','Point type','Replicate']);
export const SPLIT_PLOT_COLUMNS=Object.freeze(['Whole plot','Subplot']);
const invalid=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
const name=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80;
const numeric=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const countBits=mask=>mask.toString(2).replaceAll('0','').length;

export const factorialLevels=factor=>factor.levels??[factor.low,factor.high];
export const MAX_FACTOR_LEVELS=12;

export const designFamily=recipe=>recipe?.family==='foldover'?designFamily(recipe.base):recipe?.family??'two-level';

function normalizePlanning(input){
 if(input===undefined)return {};
 if(!input||!numeric(input.effect)||input.effect<=0||!numeric(input.sigma)||input.sigma<=0||
    !Number.isFinite(input.alpha)||input.alpha<.001||input.alpha>.25||!Number.isFinite(input.target)||input.target<.05||
    input.target>.999||!integer(input.budget,1,DOE_MAX_RUNS))invalid('Check the planning effect, standard deviation, alpha, target power and run budget.');
 const {effect,sigma,alpha,target,budget,objective='screen'}=input;
 if(!['screen','interactions','curvature'].includes(objective))invalid('Choose a planning objective.');
 return {planning:Object.freeze({effect,sigma,alpha,target,budget,...(input.objective?{objective}:{})})};
}

export function normalizeFactorialDesign(input){
 if(input?.version===2)return normalizeGeneralDesign(input);
 if(input?.version===5)return normalizeFoldover(input);
 if(input?.version===6)return normalizeSplitPlot(input);
 if(input?.version===7)return normalizeSurfaceDesign(input);
 if(input?.version===8)return normalizeAxialAugmentation(input);
 const pb=input?.version===3&&input.family==='plackett-burman';
 const dsd=input?.version===4&&input.family==='definitive';
 const screening=pb||dsd;
 if(!input||(input.version!==1&&!screening)||!name(input.name)||!name(input.response)||
    !Array.isArray(input.factors)||!integer(input.factors.length,2,dsd?DSD_MAX_FACTORS:pb?PB12_MAX_FACTORS:8)||
    !integer(input.replicates,1,32)||!integer(input.centersPerBlock,0,64)||
    !integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||!['one','replicate'].includes(input.blocks)||
    !Array.isArray(input.generators)||input.generators.length>input.factors.length-2)
  invalid('Check the experiment, factor count, replication and run order settings.');
 if(screening&&(input.generators.length||input.centersPerBlock||typeof input.foldover!=='boolean'||dsd&&input.foldover))
  invalid('Screening designs use their fixed construction. Add foldover only to Plackett–Burman.');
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
 if(dsd&&factors.some(({type,low,high})=>type==='continuous'&&!(low/2+high/2>low&&low/2+high/2<high)))
  invalid('Each continuous factor needs a distinct midpoint.');
 const baseRuns=dsd?definitiveScreening(factors).length:pb?PB12_RUNS*(input.foldover?2:1):1<<base;
 const runCount=baseRuns*input.replicates+blockCount*input.centersPerBlock;
 if(runCount>DOE_MAX_RUNS)invalid('The design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({version:input.version,...(screening?{family:input.family,foldover:input.foldover}:{}),...normalizePlanning(input.planning),
  name:input.name.trim(),response,factors:Object.freeze(factors),generators:Object.freeze(generators),
  replicates:input.replicates,centersPerBlock:input.centersPerBlock,blocks:input.blocks,seed:input.seed,randomize:input.randomize});
}

function normalizeSurfaceDesign(input){
 const {family,alphaMode,inscribed,axialBlock,axialCenters}=input;
 const box=family==='box-behnken';
 if(!box&&family!=='central-composite'||typeof inscribed!=='boolean'||typeof axialBlock!=='boolean'||
    !integer(axialCenters,0,32)||!integer(input.centersPerBlock,1,32)||
    box&&(inscribed||axialBlock||axialCenters))
  invalid('Check the response-surface design, center runs and block settings.');
 const base=normalizeFactorialDesign({...input,version:1,planning:undefined,centersPerBlock:0,generators:[]});
 if([base.response,...base.factors.map(factor=>factor.name)].some(label=>label.toLowerCase()==='stage'))
  invalid('Reserve Stage for the run schedule.');
 const numeric=base.factors.filter(factor=>factor.type==='continuous');
 if(box?(numeric.length<3||numeric.length>5||numeric.length!==base.factors.length):
    numeric.length<2||numeric.length>6||base.factors.length-numeric.length>1)
  invalid(box?'Box–Behnken supports three through five continuous factors.':
   'Central composite supports two through six continuous factors and at most one crossed categorical factor.');
 const corners=2**numeric.length;
 if(!box&&alphaMode==='orthogonal'&&!axialBlock)invalid('Orthogonal alpha requires separate axial blocks.');
 const alpha=box?null:alphaMode==='orthogonal'?
  Math.sqrt(corners*(2*numeric.length+axialCenters)/(2*(corners+input.centersPerBlock))):surfaceAlpha(alphaMode,input.alpha,corners);
 if(inscribed&&alpha<1)invalid('Inscribed designs need alpha of at least 1 to keep corner runs within the entered bounds.');
 const recipe={...base,version:7,family,centersPerBlock:input.centersPerBlock,axialCenters,alpha,
  alphaMode:box?null:alphaMode,inscribed,axialBlock};
 const points=surfacePoints(recipe);
 if(points.length*base.replicates>DOE_MAX_RUNS)invalid('The design exceeds the '+DOE_MAX_RUNS+' run limit.');
 validateSurfaceSettings(recipe,points);
 return Object.freeze(recipe);
}

function validateSurfaceSettings(recipe,points){
 for(const [i,factor] of recipe.factors.entries()){
  const codes=[...new Set(points.map(row=>row.codes[i]))];
  const settings=codes.map(code=>surfaceValue(factorialLevels(factor),code));
  if(new Set(settings).size!==codes.length||settings.some(value=>typeof value==='number'&&!numeric(value)))
   invalid('The generated settings for '+factor.name+' must be distinct, finite and in the supported numeric range.');
 }
}

function normalizeAxialAugmentation(input){
 if(input.family!=='axial-augmentation'||input.base?.version!==1||!name(input.name)||
    !integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||!integer(input.axialCenters,1,32))
  invalid('Select a two-level factorial worksheet and at least one center run in the axial stage.');
 const base=normalizeFactorialDesign(input.base);
 if(base.factors.length>6||base.factors.some(factor=>factor.type!=='continuous')||
    base.generators.length&&factorialAliases(base).resolution<5)
  invalid('Axial augmentation requires two through six continuous factors and a full or resolution V factorial.');
 const alpha=surfaceAlpha(input.alphaMode,input.alpha,(1<<(base.factors.length-base.generators.length))*base.replicates);
 const recipe={version:8,family:'axial-augmentation',base,name:input.name.trim(),response:base.response,factors:base.factors,
  alpha,alphaMode:input.alphaMode,axialCenters:input.axialCenters,randomize:input.randomize,seed:input.seed};
 const original=factorialSchedule(base).runs,points=surfacePoints(recipe,{axialOnly:true});
 if(original.length+points.length>DOE_MAX_RUNS)invalid('The augmented design exceeds the '+DOE_MAX_RUNS+' run limit.');
 validateSurfaceSettings(recipe,[...original,...points]);
 return Object.freeze(recipe);
}

function normalizeSplitPlot(input){
 const {hardFactors,subplotReplicates}=input;
 if(input.family!=='split-plot'||!Array.isArray(hardFactors)||!hardFactors.length||
    !integer(subplotReplicates,1,16)||input.centersPerBlock!==0)
  invalid('Select hard-to-change factors and one to sixteen subplot replicates. Split plots use two levels without centers.');
 const base=normalizeFactorialDesign({...input,version:1,planning:undefined});
 const independent=base.factors.length-base.generators.length;
 if(hardFactors.length>=independent||new Set(hardFactors).size!==hardFactors.length||
    hardFactors.some(index=>!integer(index,0,independent-1)))
  invalid('Use distinct base factors for whole plots and leave at least one base factor easy to change.');
 const hardMask=hardFactors.reduce((mask,index)=>mask|(1<<index),0);
 if(base.generators.some(({mask})=>(mask&hardMask)===mask))
  invalid('Each generated subplot factor must depend on at least one easy-to-change base factor.');
 if([base.response,...base.factors.map(factor=>factor.name)].some(label=>
    SPLIT_PLOT_COLUMNS.some(column=>column.toLowerCase()===label.toLowerCase())))
  invalid('Reserve Whole plot and Subplot for the run identifiers.');
 if((1<<independent)*base.replicates*subplotReplicates>DOE_MAX_RUNS)
  invalid('The split-plot design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({...base,version:6,family:'split-plot',hardFactors:Object.freeze([...hardFactors].sort((a,b)=>a-b)),subplotReplicates});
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
 return Object.freeze({version:2,family:'general',...normalizePlanning(input.planning),name:input.name.trim(),response:input.response.trim(),
  factors:Object.freeze(factors),replicates:input.replicates,blocks:input.blocks,seed:input.seed,randomize:input.randomize});
}

function normalizeFoldover(input){
 if(input.family!=='foldover'||!name(input.name)||!integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean'||
    ![1,3].includes(input.base?.version))invalid('Use an existing regular fraction or unfolded Plackett–Burman worksheet.');
 const base=normalizeFactorialDesign(input.base),{factors}=base;
 if(base.version===1&&!base.generators.length||base.foldover)invalid('This worksheet does not have an eligible unfolded screening design.');
 if(!Array.isArray(input.flip)||!input.flip.length||new Set(input.flip).size!==input.flip.length||
    input.flip.some(index=>!integer(index,0,factors.length-1)))invalid('Select at least one distinct factor to reverse.');
 const initial=factorialSchedule(base).runs;
 if(initial.length+initial.filter(run=>run.point!=='Center').length>DOE_MAX_RUNS)
  invalid('The augmented design exceeds the '+DOE_MAX_RUNS+' run limit.');
 return Object.freeze({version:5,family:'foldover',base,flip:Object.freeze([...input.flip].sort((a,b)=>a-b)),name:input.name.trim(),
  factors,response:base.response,seed:input.seed,randomize:input.randomize});
}

export function termName(mask,count){
 if(mask<0)return termName(-mask,count)+'²';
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
 if(recipe.family==='foldover')return {recipe,runs:foldoverSchedule(recipe)};
 if(recipe.family==='split-plot')return {recipe,runs:splitPlotSchedule(recipe)};
 if(surfaceFamily(recipe.family))return {recipe,runs:surfaceSchedule(recipe)};
 const general=recipe.family==='general',dsd=recipe.family==='definitive',base=factors.length-generators.length;
 const screening=dsd?definitiveScreening(factors):recipe.family==='plackett-burman'?plackettBurman12(factors.length):null;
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
    const categorical=factors.some(factor=>factor.type==='categorical');
    for(const [i,codes] of screening.entries()){
     const middle=dsd&&i>=screening.length-(categorical?2:1);
     add(group,rep,middle?(categorical?'Pseudo center':'Center'):'Screening',codes);
    }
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

function surfaceSchedule(recipe){
 const augmented=recipe.family==='axial-augmentation';
 const initial=augmented?factorialSchedule(recipe.base).runs.map(row=>({...row,stage:'Factorial'})):[];
 const points=surfacePoints(recipe,{axialOnly:augmented}),blockCount=recipe.blocks==='replicate'?recipe.replicates:1;
 const blocks=new Map(),random=seeded(recipe.seed);
 let standard=initial.length;
 const nextBlock=augmented?Math.max(...initial.map(row=>row.block))+1:0;
 for(let replicate=1;replicate<=(recipe.replicates??1);replicate++){
  for(const point of points){
   const block=augmented?nextBlock:(recipe.blocks==='replicate'?replicate:1)+(point.axial&&recipe.axialBlock?blockCount:0);
   if(!blocks.has(block))blocks.set(block,[]);
   const settings=recipe.factors.map((factor,i)=>surfaceValue(factorialLevels(factor),point.codes[i]));
   standard++;
   blocks.get(block).push({id:'R'+standard,standard,block,replicate,point:point.kind,codes:point.codes,settings,
    stage:point.axial?'Axial':'Surface'});
  }
 }
 const planned=[...blocks].sort(([a],[b])=>a-b).flatMap(([,rows])=>{
  if(recipe.randomize)reorder(rows,random);
  return rows;
 });
 return [...initial,...planned.map((row,i)=>({...row,order:initial.length+i+1}))];
}

function splitPlotSchedule(recipe){
 const base=factorialSchedule({...recipe,version:1,replicates:1,blocks:'one',randomize:false}).runs;
 const bySetting=Map.groupBy(base,run=>recipe.hardFactors.map(index=>run.codes[index]).join(','));
 const blocks=Array.from({length:recipe.blocks==='one'?1:recipe.replicates},()=>[]);
 let wholePlot=0,standard=0;
 for(let replicate=1;replicate<=recipe.replicates;replicate++){
  const block=recipe.blocks==='one'?1:replicate;
  for(const settings of bySetting.values()){
   wholePlot++;
   const rows=[];
   for(let repeat=0;repeat<recipe.subplotReplicates;repeat++)for(const run of settings){
    standard++;
    rows.push({...run,id:'R'+standard,standard,block,replicate,wholePlot,subplot:rows.length+1});
   }
   blocks[block-1].push(rows);
  }
 }
 if(recipe.randomize){
  const random=seeded(recipe.seed);
  for(const plots of blocks){
   reorder(plots,random);
   for(const rows of plots)reorder(rows,random);
  }
 }
 return blocks.flat(2).map((row,i)=>({...row,order:i+1}));
}

function foldoverSchedule(recipe){
 const initial=factorialSchedule(recipe.base).runs,flipped=new Set(recipe.flip);
 const blocks=new Map(),random=seeded(recipe.seed);
 for(const run of initial.filter(run=>run.point!=='Center').sort((a,b)=>a.standard-b.standard)){
  const codes=run.codes.map((value,i)=>flipped.has(i)?-value:value);
  const settings=recipe.factors.map(({low,high},i)=>codes[i]>0?high:low);
  if(!blocks.has(run.block))blocks.set(run.block,[]);
  blocks.get(run.block).push({...run,codes,settings,point:'Foldover'});
 }
 let standard=initial.length;
 for(const group of blocks.values()){
  for(const row of group){row.standard=++standard;row.id='R'+standard;}
  if(recipe.randomize)reorder(group,random);
 }
 return [...initial,...[...blocks.values()].flat().map((row,i)=>({...row,order:initial.length+i+1}))];
}

export function factorialWorksheet(input){
 const {recipe,runs}=factorialSchedule(input),split=recipe.family==='split-plot',surface=surfaceFamily(recipe.family);
 return {name:recipe.name,source:{kind:'manual',doe:recipe},
  columns:[
   {name:DOE_RUN_COLUMNS[0],type:'text',roles:['identifier']},
   ...DOE_RUN_COLUMNS.slice(1).map((name,index)=>({name,type:index===3?'text':'integer'})),
   ...(split?SPLIT_PLOT_COLUMNS.map(name=>({name,type:'integer',roles:['identifier']})):[]),
   ...recipe.factors.map(({name,type})=>({name,type:type==='continuous'?'number':'text',roles:['predictor']})),
   {name:recipe.response,type:'number',roles:['response']},
   ...(surface?[{name:'Stage',type:'text'}]:[]),
  ],
  rows:runs.map(run=>[run.id,run.standard,run.order,run.block,run.point,run.replicate,...(split?[run.wholePlot,run.subplot]:[]),...run.settings,null,...(surface?[run.stage]:[])]),
 };
}
