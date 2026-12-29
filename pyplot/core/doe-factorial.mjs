import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {checkFields} from './validation-policy.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {PB12_MAX_FACTORS,screeningAliasCorrelations} from './doe-screening.mjs';
import {computeDoeLikelihood,dispersionMode,doeResponseColumns,normalizeDoeResponse,readDoeResponse,summarizeDoeDispersion} from './doe-response.mjs';
import {surfaceCode,surfaceFamily,surfaceGrid,surfaceMode,surfacePredictionSupport} from './doe-surface.mjs';
import {computeSplitPlot} from './doe-split-plot.mjs';
import {inspectFactorialDefinition,isFactorialCenter} from './doe-experiment.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {fTail} from './anova-distributions.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {DOE_MAX_RUNS,MAX_FACTOR_LEVELS,designFamily,factorialAliases,factorialLevels,factorialSchedule,termName} from './doe-design.mjs';

export const FACTORIAL_DIAGNOSTICS=[
 ['fits','Residuals versus fits'],['order','Residuals versus run order'],['qq','Normal Q–Q'],
 ['histogram','Residual histogram'],['leverage','Residuals versus leverage'],['cooks','Cook’s distance'],
 ['factor','Residuals versus factor'],['observed','Observed versus fitted'],['pareto','Standardized effects Pareto'],
 ['normal-effects','Normal effects'],['half-normal','Half-normal effects'],['whole-plots','Whole-plot residuals'],
];
const MAX_MODEL_COLUMNS=96;

const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const id=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
const limit=1e100;
const number=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=limit;
const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
function validLevels(levels,general){
 return Array.isArray(levels)&&levels.length>=2&&levels.length<=(general?MAX_FACTOR_LEVELS:2)&&
  new Set(levels).size===levels.length&&(
   levels.every(number)&&(general||levels[0]<levels[1])||levels.every(text));
}

export function factorialTerms(count,order){
 return Array.from({length:(1<<count)-1},(_,i)=>i+1)
  .filter(mask=>bits(mask)<=order).sort((a,b)=>bits(a)-bits(b)||a-b);
}

export function normalizeFactorialOptions(input,response){
 checkFields(input,['columnIds','factors','blockColumnId','runColumnId','order','confidence','curvature',
  'family','terms','squares','diagnostics','diagnosticFactor','prediction','responseMode','responseOptions','splitPlot','surfaceView'],'INVALID_STATISTICAL_REQUEST');
 const {factors,order=2,confidence=95,curvature=true,blockColumnId=null,runColumnId=null,
  family='two-level',terms,squares,diagnostics,diagnosticFactor,prediction,responseMode='continuous',splitPlot,surfaceView}=input;
 const responseOptions=normalizeDoeResponse(responseMode,input.responseOptions);
 if(dispersionMode(responseMode)&&family!=='two-level'&&family!=='screening')
  invalid('Variability analysis supports two-level factorial and Plackett–Burman designs.');
 if(!['general','two-level','screening','definitive','split-plot','response-surface'].includes(family))invalid('Choose an available factorial design family.');
 const definitive=family==='definitive',screening=definitive||family==='screening',split=family==='split-plot',surface=family==='response-surface';
 if(!Array.isArray(factors)||factors.length<2||factors.length>(screening?PB12_MAX_FACTORS:8)||
    !Number.isInteger(order)||order<1||order>Math.min(factors.length,screening||surface?2:factors.length)||
    !Number.isFinite(confidence)||confidence<=50||confidence>=100||typeof curvature!=='boolean')
  invalid('Choose a supported factor count, a valid interaction order, and a confidence level above 50% and below 100%.');
 for(const factor of factors){
  checkFields(factor,['id','levels'],'INVALID_STATISTICAL_REQUEST');
  if(!id(factor.id)||!validLevels(factor.levels,family==='general'))invalid('Specify distinct levels of one type for each factor. Two-level numeric settings must be in increasing order.');
 }
 if(surface&&factors.filter(factor=>factor.levels.every(number)).length<2)
  invalid('A response surface needs at least two continuous factors.');
 if(surface&&factors.filter(factor=>factor.levels.every(text)).length>1)
  invalid('A response surface currently supports at most one categorical factor.');
 if(split){
  if(responseMode!=='continuous')invalid('Split plots currently support continuous responses.');
  checkFields(splitPlot,['wholePlotColumnId','subplotColumnId','hardFactors','inference'],'INVALID_STATISTICAL_REQUEST');
  if(splitPlot.inference!==undefined&&!['ems','strata','reml'].includes(splitPlot.inference))invalid('Choose a split-plot inference method.');
  const {wholePlotColumnId,subplotColumnId,hardFactors}=splitPlot;
  if(!id(wholePlotColumnId)||subplotColumnId!==null&&!id(subplotColumnId)||
     !Array.isArray(hardFactors)||!hardFactors.length||hardFactors.length>=factors.length||
     new Set(hardFactors).size!==hardFactors.length||
     hardFactors.some(index=>!Number.isInteger(index)||index<0||index>=factors.length))
   invalid('Select a whole-plot column and at least one hard-to-change and one easy-to-change factor.');
 }else if(splitPlot!==undefined)invalid('Whole-plot assignments require the split-plot model.');
 const columnIds=[response,...factors.map(factor=>factor.id),...[blockColumnId,runColumnId,
  splitPlot?.wholePlotColumnId??null,splitPlot?.subplotColumnId??null].filter(value=>value!==null),...doeResponseColumns(responseMode,responseOptions)];
 if(!columnIds.every(id)||new Set(columnIds).size!==columnIds.length||
    !Array.isArray(input.columnIds)||input.columnIds.length!==columnIds.length||
    columnIds.some((value,index)=>input.columnIds[index]!==value))
  invalid('Select distinct worksheet columns for the response, factors, run ID and block.');
 if(terms!==undefined){
  const allowed=new Set(factorialTerms(factors.length,screening||surface?2:factors.length));
  if(!Array.isArray(terms)||!terms.length||terms.some(mask=>!allowed.has(mask))||new Set(terms).size!==terms.length)
   invalid('Select at least one valid, distinct model term.');
  const chosen=new Set(terms);
  for(const mask of terms)for(let bit=1;bit<=mask;bit*=2)
   if((mask&bit)&&mask!==bit&&!chosen.has(mask^bit))
    invalid('Include lower-order terms required by '+termName(mask,factors.length)+'.');
 }
 if(squares!==undefined&&(!(definitive||surface)||!Array.isArray(squares)||new Set(squares).size!==squares.length||
    squares.some(i=>!Number.isInteger(i)||!factors[i]?.levels.every(number)||terms&&!terms.includes(1<<i))))
  invalid('Select squared terms only for continuous factors whose linear terms are in the model.');
 if(diagnostics!==undefined&&(!Array.isArray(diagnostics)||diagnostics.length>FACTORIAL_DIAGNOSTICS.length||
   new Set(diagnostics).size!==diagnostics.length||diagnostics.some(key=>!FACTORIAL_DIAGNOSTICS.some(([id])=>id===key)||
    (key==='whole-plots'&&!split)||(split&&['qq','leverage','cooks'].includes(key)))))
  invalid('Choose valid diagnostic plots.');
 if(diagnosticFactor!==undefined&&!factors.some(factor=>factor.id===diagnosticFactor))
  invalid('Choose a model factor for the diagnostic.');
 if(prediction!==undefined&&(!Array.isArray(prediction)||prediction.length!==factors.length||
    prediction.some((value,i)=>surface?surfaceCode(factors[i].levels,value)===null:!factors[i].levels.includes(value)&&
      !((family==='two-level'||screening)&&number(value)&&factors[i].levels.every(number)&&
        value===(factors[i].levels[0]/2+factors[i].levels[1]/2)))))
  invalid('Choose a recorded factor level or the exact numeric center for prediction.');
 if(surfaceView!==undefined){
  checkFields(surfaceView,['axes','held','plot'],'INVALID_STATISTICAL_REQUEST');
  const {axes,held,plot}=surfaceView;
  if(!surface||!Array.isArray(axes)||axes.length!==2||axes[0]===axes[1]||
     axes.some(index=>!Number.isInteger(index)||!factors[index]?.levels.every(number))||
     !Array.isArray(held)||held.length!==factors.length||held.some((value,i)=>axes.includes(i)?value!==null:surfaceCode(factors[i].levels,value)===null)||
     !['contour','3d'].includes(plot))invalid('Choose two distinct continuous surface axes and a valid held setting for each other factor.');
 }
 return {columnIds,factors:factors.map(({id,levels})=>({id,levels:[...levels]})),blockColumnId,runColumnId,order,confidence,
  ...(split?{splitPlot:{...splitPlot,hardFactors:[...splitPlot.hardFactors].sort((a,b)=>a-b)}}:{}),
  ...(surfaceView?{surfaceView:{axes:[...surfaceView.axes],held:[...surfaceView.held],plot:surfaceView.plot}}:{}),
  ...(responseOptions?{responseMode,responseOptions}:{}),curvature:(family==='two-level'||family==='screening')&&curvature,...(input.family?{family}:{}),...(terms===undefined?{}:{terms:[...terms].sort((a,b)=>bits(a)-bits(b)||a-b)}),
  ...(squares===undefined?{}:{squares:[...squares].sort((a,b)=>a-b)}),...(diagnostics===undefined?{}:{diagnostics:[...diagnostics]}),...(diagnosticFactor===undefined?{}:{diagnosticFactor}),
  ...(prediction===undefined?{}:{prediction:[...prediction]})};
}

export function factorialColumns(dataset,request){
 const {columnIds}=normalizeFactorialOptions(request.options,request.source.columnId);
 if(dataset.schemaVersion!==request.source.datasetSchemaVersion)invalid('The pinned experiment schema has changed.');
 const items=columnIds.map(id=>{
  const index=dataset.columns.findIndex(column=>column.id===id);
  if(index<0)invalid('A factorial analysis column is missing from the worksheet.');
  return {column:dataset.columns[index],index};
 });
 return {response:items[0],factors:items.slice(1,1+request.options.factors.length),
  block:items.find(item=>item.column.id===request.options.blockColumnId),
  run:items.find(item=>item.column.id===request.options.runColumnId),
  whole:items.find(item=>item.column.id===request.options.splitPlot?.wholePlotColumnId),
  subplot:items.find(item=>item.column.id===request.options.splitPlot?.subplotColumnId),
  additional:doeResponseColumns(request.options.responseMode,request.options.responseOptions).map(id=>items.find(item=>item.column.id===id))};
}

const sumSquares=values=>values.reduce((total,value)=>total+value*value,0);
function compare(ss,df,error){
 const ms=df>0?ss/df:null;
 const f=ms===null||!(error.ms>0)?null:ms/error.ms;
 return {df,ss,ms,f,p:f===null?null:fTail(f,df,error.df)};
}
function entry(name,key,ss,df,error){return {name,key,...compare(ss,df,error)};}
const bits=mask=>mask.toString(2).replaceAll('0','').length;
const exactLevel=(value,level)=>typeof level==='number'?number(value)&&value===level:value===level;
function coding(settings,factors,general,surface=false){
 return factors.map(({levels},i)=>{
  const value=settings[i];
  if(surface)return surfaceCode(levels,value);
  const index=levels.findIndex(level=>exactLevel(value,level));
  if(general)return index<0?null:index;
  return index===0?-1:index===1?1:number(levels[0])&&exactLevel(value,levels[0]/2+levels[1]/2)?0:null;
 });
}

function contrasts(factor,index){
 const levels=factor.levels;
 return levels.slice(0,-1).map((_,i)=>index===levels.length-1?-1:Number(index===i));
}

function factorTerm(mask,columns,factors,general){
 const indices=factors.map((_,i)=>i).filter(i=>mask&(1<<i));
 const name=indices.map(i=>columns[i].column.name).join(' × ');
 const width=general?indices.reduce((size,i)=>size*(factors[i].levels.length-1),1):1;
 if(width>MAX_MODEL_COLUMNS)invalid('A term exceeds '+MAX_MODEL_COLUMNS+' model columns. Reduce the interaction order or factor levels.');
 const coefficientNames=general?indices.reduce((names,i)=>names.flatMap(prefix=>factors[i].levels.slice(0,-1)
  .map(level=>(prefix?prefix+' × ':'')+columns[i].column.name+' = '+level)),['']):[name];
 return {key:termName(mask,factors.length),mask,name,width,names:coefficientNames,effectContrast:!general&&indices.length===1,
  values:row=>general?indices.reduce((values,i)=>values.flatMap(a=>contrasts(factors[i],row.codes[i]).map(b=>a*b)),[1]):
   [indices.reduce((product,i)=>product*row.codes[i],1)]};
}

export async function computeFactorial(dataset,request,{signal,onProgress,original=dataset,onPredictor}={}){
 if(request.selection||dataset.rowCount>DOE_MAX_RUNS)
  invalid('Analyze a complete worksheet of at most '+DOE_MAX_RUNS+' runs. Worksheet filters may be applied to custom designs.');
 const {options}=request,columns=factorialColumns(dataset,request),reader=datasetReader(dataset);
 const general=options.family==='general',screening=options.family==='screening',definitive=options.family==='definitive';
 const surface=options.family==='response-surface';
 const split=options.family==='split-plot',hardFactors=options.splitPlot?.hardFactors??[];
 const mode=options.responseMode??'continuous',likelihood=mode!=='continuous',dispersion=dispersionMode(mode);
 const responseChecks=[columns.response,...columns.additional].map(({column,index})=>
  createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
 const recipe=dataset.source.doe;
 if(recipe?.version===9)invalid('Open Mixture Analysis for this worksheet.');
 const definition=dataset.source.factorialDefinition;
 if(definition){
  if(general||screening||definitive||surface||split||columns.response.column.id!==definition.response||
     (columns.block?.column.id??null)!==definition.block||(columns.run?.column.id??null)!==definition.run||
     options.factors.length!==definition.factors.length||options.factors.some(({id,levels},i)=>
      id!==definition.factors[i].column||levels.some((value,j)=>value!==definition.factors[i].levels[j])))
   invalid('Use the declared response, factors, run ID and block for this custom factorial design.');
  inspectFactorialDefinition(dataset,reader,definition);
 }
 const customOrder=definition?.order?dataset.columns.findIndex(column=>column.id===definition.order):-1;
 const schedule=recipe?factorialSchedule(recipe):null;
 const known=schedule&&new Map(schedule.runs.map(run=>[run.id,run]));
 const expectedRows=schedule&&datasetReader(original);
 const plannedIndex=schedule&&new Map(schedule.runs.map((run,index)=>[expectedRows.rowId(index),run.id]));
 if(schedule&&(
    dataset.rowCount!==known.size||general!==(designFamily(recipe)==='general')||screening!==(designFamily(recipe)==='plackett-burman')||definitive!==(designFamily(recipe)==='definitive')||
    split!==(designFamily(recipe)==='split-plot')||surface!==(surfaceMode(designFamily(recipe))==='response-surface')||columns.factors.length!==recipe.factors.length||
    split&&(columns.whole?.column.id!==original.columns[6]?.id||columns.subplot?.column.id!==original.columns[7]?.id||
     recipe.hardFactors.length!==hardFactors.length||recipe.hardFactors.some((index,i)=>index!==hardFactors[i]))||
    columns.run?.column.id!==original.columns[0]?.id||columns.block?.column.id!==original.columns[3]?.id||
    columns.factors.some((item,i)=>item.column.id!==original.columns[i+(split?8:6)]?.id||
     options.factors[i].levels.length!==factorialLevels(recipe.factors[i]).length||
     options.factors[i].levels.some((level,j)=>level!==factorialLevels(recipe.factors[i])[j]))))
  invalid('Use the original run ID, block, and factor columns and planned levels for a generated experiment.');
 const excluded={missing:0,invalid:0,filtered:0};
 const inputRows=[],runIds=new Set(),plotSettings=new Map(),subplotIds=new Set();
 for(let row=0;row<dataset.rowCount;row++){
  if(row%512===0){
   await yieldToEventLoop();
   if(signal?.aborted)invalid('Factorial analysis cancelled.','ABORTED');
   onProgress?.(row,dataset.rowCount);
  }
  const settings=columns.factors.map(item=>reader.value(row,item.index));
  const run=columns.run?reader.value(row,columns.run.index):row+1;
  const block=columns.block?reader.value(row,columns.block.index):1;
  const wholePlot=columns.whole?reader.value(row,columns.whole.index):null;
  const subplot=columns.subplot?reader.value(row,columns.subplot.index):row+1;
  const planned=known?.get(run);
  if(schedule&&(!planned||plannedIndex.get(reader.rowId(row))!==run||runIds.has(run)||block!==planned.block||
    split&&(wholePlot!==planned.wholePlot||subplot!==planned.subplot)||
    settings.some((value,i)=>!exactLevel(value,planned.settings[i]))||reader.hidden(row)))
   invalid('Run '+(row+1)+' changes or hides the recorded schedule. Restore its planned identity, block, and settings before analysis.');
  if(reader.hidden(row)){excluded.filtered++;continue;}
  if(run==null||run===''||runIds.has(run)||block==null||block==='')
   invalid('Run '+(row+1)+' needs a unique run ID and a nonblank block.');
  runIds.add(run);
  const codes=coding(settings,options.factors,general,surface);
  const center=!general&&isFactorialCenter(codes,options.factors);
  if(codes.some(code=>code===null)||!surface&&!general&&!definitive&&(!center||split)&&codes.includes(0))
   invalid(general?'Run '+(row+1)+' contains an undeclared factor level.':
    'Run '+(row+1)+' is neither a two-level corner nor an all-factor center point.');
  if(split){
   const validId=value=>number(value)||text(value);
   if(!validId(wholePlot)||!validId(subplot)||!validId(block))invalid('Run '+(row+1)+' needs valid block, whole-plot and subplot identifiers.');
   const key=JSON.stringify([block,wholePlot]),subKey=JSON.stringify([key,subplot]);
   const assignment=hardFactors.map(index=>codes[index]).join(',');
   if(plotSettings.has(key)&&plotSettings.get(key)!==assignment)
    invalid('Run '+(row+1)+' changes a hard-to-change setting inside its whole plot.');
   if(subplotIds.has(subKey))invalid('Run '+(row+1)+' repeats a subplot ID inside its whole plot.');
   plotSettings.set(key,assignment);subplotIds.add(subKey);
  }
  const value=reader.value(row,columns.response.index);
  const released=planned&&dataset.source.experiment?.order[planned.standard-1];
  if(released!==undefined&&released!==null&&reader.value(row,2)!==released)
   invalid('Restore the recorded run order before analyzing the experiment.');
  const order=released??planned?.order??(customOrder>=0?reader.value(row,customOrder):row+1);
  const provenance={row:row+1,run,order,block,center,codes,settings,...(split?{wholePlot,subplot}:{})};
  if(likelihood){
   const extras=columns.additional.map(item=>reader.value(row,item.index));
   const valid=[value,...extras].map((cell,i)=>responseChecks[i](cell).state==='valid');
   const response=readDoeResponse(mode,options.responseOptions,value,extras,valid,row+1);
   if(response)inputRows.push({...provenance,...response});else excluded.missing++;
   continue;
  }
  if(value==null||value===''){excluded.missing++;continue;}
  if(!number(value)||responseChecks[0](value).state!=='valid'){excluded.invalid++;continue;}
  inputRows.push({...provenance,value});
 }
 const groups=dispersion?summarizeDoeDispersion(mode,inputRows):inputRows;
 const rows=dispersion?groups.filter(row=>row.n>=2):groups;
 if(dispersion){
  excluded.insufficientMeasurements=groups.length-rows.length;
  const zero=rows.find(row=>!(row.value>0));
  if(zero)invalid('Worksheet row '+zero.row+' starts a variability group with zero SD. The log-variance model needs positive SDs.');
 }
 if(!rows.some(row=>!row.center))invalid('Enter valid responses at the factorial corners.','STATISTICAL_INSUFFICIENT_DATA');
 const blocks=[...new Set(rows.map(row=>row.block))];
 const maximumBlocks=surface||recipe?.separateFoldoverBlocks?64:32;
 if(blocks.length>maximumBlocks)invalid('Choose at most '+maximumBlocks+' analysis blocks.');
 const hasCurvature=options.curvature&&rows.some(row=>row.center);
 const masks=options.terms??factorialTerms(columns.factors.length,options.order);
 const squares=options.squares??(surface?options.factors.flatMap(({levels},i)=>levels.every(number)&&masks.includes(1<<i)?[i]:[]):[]);
 const terms=[
  {key:'intercept',name:'Constant',width:1,values:()=>[1]},
  ...(blocks.length>1?[{key:'block',name:'Blocks',width:blocks.length-1,values:row=>blocks.slice(0,-1).map(block=>row.block===blocks.at(-1)?-1:Number(row.block===block))}]:[]),
  ...masks.map(mask=>factorTerm(mask,columns.factors,options.factors,general)),
  ...squares.map(i=>({key:termName(-(1<<i),columns.factors.length),name:columns.factors[i].column.name+'²',width:1,quadratic:i,
   values:row=>[row.codes[i]**2]})),
  ...(hasCurvature?[{key:'curvature',name:'Curvature',width:1,values:row=>[Number(row.center)]}]:[]),
 ];
 const parameters=terms.reduce((total,term)=>total+term.width,0);
 if(parameters>MAX_MODEL_COLUMNS)invalid('The model exceeds '+MAX_MODEL_COLUMNS+' estimable columns. Reduce the model terms or factor levels.');
 const supportsCenter=rows.some(row=>row.center);
 const surfaceSupport=surface?surfacePredictionSupport(rows,options.factors,recipe):null;
 const supported=codes=>!codes.includes(null)&&(surface?surfaceSupport.contains(codes):
  general||definitive||!codes.includes(0)||supportsCenter&&isFactorialCenter(codes,options.factors));
 const publishPredictor=(line,predict)=>{
  onPredictor?.({points:rows.map(row=>row.settings),
   centers:rows.filter(row=>row.center).map(row=>options.factors.map(({levels},i)=>typeof levels[0]==='number'?
    levels[0]/2+levels[1]/2:row.settings[i])),predict(settings,intervals){
   const codes=coding(settings,options.factors,general,surface);
   return supported(codes)?predict(line(codes),intervals):null;
  }});
 };
 if(split){
  const hardMask=hardFactors.reduce((mask,index)=>mask|(1<<index),0);
  const line=codes=>terms.flatMap(term=>term.key==='block'?Array(term.width).fill(0):term.values({codes}));
  const settings=options.prediction;
  const scenario=settings?{settings,line:line(coding(settings,options.factors,false))}:null;
  const fitted=await computeSplitPlot(rows,terms,hardMask,options.confidence,scenario,signal,
   onPredictor?predict=>publishPredictor(line,predict):undefined,options.splitPlot.inference);
  return {schemaVersion:1,request,result:{...fitted,splitPlot:true,used:rows.length,plannedRuns:dataset.rowCount,
   plannedWholePlots:plotSettings.size,excluded,response:columns.response.column.name,
   factors:columns.factors.map(({column},i)=>({name:column.name,levels:options.factors[i].levels})),
   aliases:recipe?.generators.length?factorialAliases(recipe):null}};
 }
 const matrix=rows.map(row=>terms.flatMap(term=>term.values(row)));
 const averageLine=codes=>terms.flatMap(term=>term.key==='block'?Array(term.width).fill(0):term.values({codes,center:isFactorialCenter(codes,options.factors)}));
 const support=surfaceSupport;
 const grid=(evaluate,points=rows)=>options.surfaceView?surfaceGrid(options.surfaceView,options.factors,points,support,evaluate):null;
 if(likelihood){
  let scenario=null;
  if(options.prediction){
   const settings=options.prediction,codes=coding(settings,options.factors,general,surface);
   if(codes.includes(null)||!surface&&!general&&!definitive&&codes.includes(0)&&(!isFactorialCenter(codes,options.factors)||!supportsCenter))
    invalid('Predict at declared factor levels or a supported center from the fit.');
   scenario={settings,line:averageLine(codes),...(surface?{outside:!support.contains(codes)}:{})};
  }
  const result=await computeDoeLikelihood(rows,matrix,terms,options,scenario,signal,onPredictor?predict=>publishPredictor(averageLine,predict):undefined);
  const evaluated=codes=>{
   const line=averageLine(codes),eta=line.reduce((total,value,i)=>total+value*result.coefficients[i].estimate,0);
   return 1/(1+Math.exp(-eta));
  };
  return {schemaVersion:1,request,result:{...result,mode,sourceUsed:inputRows.length,plannedRuns:dataset.rowCount,excluded,
   response:columns.response.column.name,...(recipe?.blockGenerators?{aliases:factorialAliases(recipe)}:{}),...(surface?{responseSurface:true,surfaceGrid:grid(evaluated,result.diagnostics)}:{}),measurementGroups:dispersion?groups:null,
   factors:columns.factors.map(({column},i)=>({name:column.name,levels:options.factors[i].levels}))}};
 }
 const grand=rows.reduce((total,row)=>total+row.value,0)/rows.length;
 const y=rows.map(row=>row.value-grand);
 const full=leastSquares(matrix,y);
 if(!full)invalid('These terms cannot be estimated together. Review the aliases and recorded responses, then lower the interaction order or add runs.','STATISTICAL_INSUFFICIENT_DATA');
 const dot=(a,b)=>a.reduce((total,value,i)=>total+value*b[i],0);
 const residuals=rows.map(({codes,center,...row},i)=>{
  const fit=grand+dot(matrix[i],full.beta);
  return {...row,fit,residual:y[i]-dot(matrix[i],full.beta),leverage:full.leverage(matrix[i])};
 });
 const ss=sumSquares(residuals.map(row=>row.residual)),df=rows.length-full.beta.length;
 const totalSS=sumSquares(y),error={df,ss,ms:df>0?ss/df:null};
 const infer=df>0&&ss>1e-24*totalSS;
 const testError=infer?error:{...error,ms:null},critical=infer?studentCritical(df,options.confidence/100):null;
 const diagnostics=residuals.map(row=>{
  const remaining=1-row.leverage;
  if(!infer||remaining<1e-12)return {...row,standardized:null,cook:null};
  const standardized=row.residual/Math.sqrt(error.ms*remaining);
  return {...row,standardized,cook:standardized**2*row.leverage/(parameters*remaining)};
 });
 const coefficients=[],anova=[];
 let offset=0;
 for(const term of terms){
  const start=offset;
  offset+=term.width;
  if(signal?.aborted)invalid('Factorial analysis cancelled.','ABORTED');
  const termVariances=[];
  for(let j=0;j<term.width;j++){
   const i=start+j,estimate=full.beta[i]+(i===0?grand:0);
   const variance=full.leverage(full.beta.map((_,k)=>+(k===i)));
   termVariances.push(variance);
   const se=infer?Math.sqrt(error.ms*variance):null;
   const t=se>0?estimate/se:null;
   coefficients.push({term:term.key,name:term.key==='block'?'Block '+String(blocks[j]):term.names?.[j]??term.name,estimate,
    effect:!general&&term.quadratic===undefined&&!['intercept','block','curvature'].includes(term.key)?2*estimate:null,se,t,p:t===null?null:studentTail(t,df),
    low:se===null?null:estimate-critical*se,high:se===null?null:estimate+critical*se});
  }
  if(term.key==='intercept')continue;
  // In the orthogonal projection, removing a term raises RSS by its adjusted SS.
  let adjusted;
  if(term.width===1)adjusted=full.beta[start]**2/termVariances[0];
  else{
   await yieldToEventLoop();
   const reduced=leastSquares(matrix.map(row=>row.filter((_,i)=>i<start||i>=offset)),y);
   adjusted=Math.max(0,sumSquares(full.projected)-sumSquares(reduced.projected));
  }
  anova.push(entry(term.name,term.key,adjusted,term.width,testError));
 }
 let curvature=null;
 if(surface&&squares.length){
  const reduced=leastSquares(matrix.map(line=>line.slice(0,-squares.length)),y);
  curvature=compare(Math.max(0,sumSquares(full.projected)-sumSquares(reduced.projected)),squares.length,testError);
 }
 const cells=new Map();
 for(const row of rows){
  const key=JSON.stringify([row.block,row.codes]),cell=cells.get(key)??{n:0,mean:0,ss:0};
  const delta=row.value-cell.mean;
  cell.n++;cell.mean+=delta/cell.n;cell.ss+=delta*(row.value-cell.mean);
  cells.set(key,cell);
 }
 const pure={df:rows.length-cells.size,ss:[...cells.values()].reduce((total,cell)=>total+cell.ss,0)};
 pure.ms=pure.df?pure.ss/pure.df:null;
 const lof=compare(Math.max(0,ss-pure.ss),df-pure.df,pure);
 const press=residuals.every(row=>row.leverage<1-1e-12)?
  sumSquares(residuals.map(row=>row.residual/(1-row.leverage))):null;
 if(signal?.aborted)invalid('Factorial analysis cancelled.','ABORTED');
 const predictLine=(line,intervals=true)=>{
  const estimate=grand+dot(line,full.beta);
  if(!intervals)return {estimate};
  const leverage=full.leverage(line),interval=scale=>infer?[estimate-critical*scale,estimate+critical*scale]:[null,null];
  return {estimate,confidence:interval(Math.sqrt(error.ms*leverage)),prediction:interval(Math.sqrt(error.ms*(1+leverage)))};
 };
 if(onPredictor)publishPredictor(averageLine,predictLine);
 const predict=(settings,values=coding(settings,options.factors,general,surface))=>{
  if(values.some(value=>value===null))return null;
  const center=!general&&isFactorialCenter(values,options.factors);
  if(!surface&&!general&&!definitive&&!center&&values.includes(0))return null;
  if(!surface&&center&&!definitive&&!rows.some(row=>row.center))return null;
  // Sum-to-zero block contrasts make zero the equally weighted block average.
  const line=terms.flatMap(term=>term.key==='block'?Array(term.width).fill(0):term.values({codes:values,center}));
  return {settings,...predictLine(line),
   observed:rows.filter(row=>row.codes.every((value,i)=>value===values[i])).length,...(surface?{outside:!support.contains(values)}:{})};
 };
 const scenario=options.prediction?predict(options.prediction):null;
 if(options.prediction&&!scenario)invalid('Predict at recorded factor levels or an all-factor center present in the fit.');
 const means=surface?[]:options.factors.flatMap(({levels},i)=>(definitive&&levels.every(number)?[...levels,levels[0]/2+levels[1]/2]:levels).map((level,index)=>{
  // Average each other factor uniformly under the fitted crossed model.
  const line=terms.flatMap(term=>{
   if(term.key==='intercept')return [1];
   if(term.quadratic!==undefined)return [term.quadratic===i?Number(index!==2):2/3];
   if(term.key===termName(1<<i,options.factors.length)){
    const codes=options.factors.map((_,j)=>i===j?(general?index:index===2?0:2*index-1):0);
    return term.values({codes});
   }
   return Array(term.width).fill(0);
  });
  const estimate=grand+dot(line,full.beta),half=infer?critical*Math.sqrt(error.ms*full.leverage(line)):null;
  return {factor:columns.factors[i].column.name,level,estimate,lower:half===null?null:estimate-half,upper:half===null?null:estimate+half};
 }));
 return {schemaVersion:1,request,result:{
  ...(surface?{responseSurface:true,curvature,surfaceGrid:grid(codes=>grand+dot(averageLine(codes),full.beta))}:{}),
  plannedRuns:dataset.rowCount,used:rows.length,excluded,factors:columns.factors.map(({column},i)=>({name:column.name,levels:options.factors[i].levels})),
  response:columns.response.column.name,coefficients,anova,means,scenario,parameters,blockCount:blocks.length,
  model:compare(Math.max(0,totalSS-ss),full.beta.length-1,testError),error,pure,lof,total:{df:rows.length-1,ss:totalSS},residuals:diagnostics,
  rSquared:totalSS>0?1-ss/totalSS:null,adjustedRSquared:totalSS>0&&df>0?1-(ss/df)/(totalSS/(rows.length-1)):null,
  predictedRSquared:totalSS>0&&press!==null?Math.max(0,1-press/totalSS):null,
  warning:infer?null:df<=0?'The model is saturated. Ordinary p-values and intervals need residual degrees of freedom.':'Residual variation is zero at working precision. Ordinary p-values and intervals are unavailable.',
  aliases:recipe&&!surface&&!screening&&!definitive&&recipe.family!=='foldover'?factorialAliases(recipe):null,
  screeningAliases:screening||definitive||recipe?.family==='foldover'?screeningAliasCorrelations(rows.filter(row=>!screening||!row.center).map(row=>row.codes),[
   ...factorialTerms(columns.factors.length,2),...(definitive?options.factors.flatMap(({levels},i)=>levels.every(number)?[-(1<<i)]:[]):[])
  ])
   .filter(pair=>pair.correlation===null||Math.abs(pair.correlation)>1e-12)
   .filter(({first,second})=>masks.includes(first)||masks.includes(second)||squares.some(i=>first===-(1<<i)||second===-(1<<i)))
   .map(({first,second,correlation})=>({first:termName(first,columns.factors.length),second:termName(second,columns.factors.length),correlation})):null,
 }};
}
