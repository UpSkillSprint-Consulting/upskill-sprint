import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {checkFields} from './validation-policy.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {fTail} from './anova-distributions.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {DOE_MAX_RUNS,factorialAliases,factorialSchedule,termName} from './doe-design.mjs';

const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const id=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
const limit=1e100;
const number=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=limit;
const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
function validLevels(levels){
 return Array.isArray(levels)&&levels.length===2&&(
  levels.every(number)&&levels[0]<levels[1]||levels.every(text)&&levels[0]!==levels[1]);
}

export function normalizeFactorialOptions(input,response){
 checkFields(input,['columnIds','factors','blockColumnId','runColumnId','order','confidence','curvature'],'INVALID_STATISTICAL_REQUEST');
 const {factors,order=2,confidence=95,curvature=true,blockColumnId=null,runColumnId=null}=input;
 if(!Array.isArray(factors)||factors.length<2||factors.length>8||
    !Number.isInteger(order)||order<1||order>Math.min(3,factors.length)||
    !Number.isFinite(confidence)||confidence<=50||confidence>=100||typeof curvature!=='boolean')
  invalid('Choose two to eight factors, a valid interaction order, and a confidence level above 50% and below 100%.');
 for(const factor of factors){
  checkFields(factor,['id','levels'],'INVALID_STATISTICAL_REQUEST');
  if(!id(factor.id)||!validLevels(factor.levels))invalid('Specify two distinct levels for each factor. Numeric levels must be in increasing order.');
 }
 const columnIds=[response,...factors.map(factor=>factor.id),...[blockColumnId,runColumnId].filter(value=>value!==null)];
 if(!columnIds.every(id)||new Set(columnIds).size!==columnIds.length||
    !Array.isArray(input.columnIds)||input.columnIds.length!==columnIds.length||
    columnIds.some((value,index)=>input.columnIds[index]!==value))
  invalid('Select distinct worksheet columns for the response, factors, run ID and block.');
 return {columnIds,factors:factors.map(({id,levels})=>({id,levels:[...levels]})),blockColumnId,runColumnId,order,confidence,curvature};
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
  run:items.find(item=>item.column.id===request.options.runColumnId)};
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

export async function computeFactorial(dataset,request,{signal,onProgress,original=dataset}={}){
 if(request.selection||dataset.rowCount>DOE_MAX_RUNS)
  invalid('Analyze a complete worksheet of at most '+DOE_MAX_RUNS+' runs. Worksheet filters may be applied to custom designs.');
 const {options}=request,columns=factorialColumns(dataset,request),reader=datasetReader(dataset);
 const responseCheck=createObservationValidator(columns.response.column,columns.response.column.validationPolicy??dataset.validationPolicy,reader.storedType(columns.response.index));
 const recipe=dataset.source.doe;
 const schedule=recipe?factorialSchedule(recipe):null;
 const known=schedule&&new Map(schedule.runs.map(run=>[run.id,run]));
 const expectedRows=schedule&&datasetReader(original);
 const plannedIndex=schedule&&new Map(schedule.runs.map((run,index)=>[expectedRows.rowId(index),run.id]));
 if(schedule&&(
    dataset.rowCount!==known.size||columns.factors.length!==recipe.factors.length||
    columns.run?.column.id!==original.columns[0]?.id||columns.block?.column.id!==original.columns[3]?.id||
    columns.factors.some((item,i)=>item.column.id!==original.columns[i+6]?.id||
     options.factors[i].levels.some((level,j)=>level!==[recipe.factors[i].low,recipe.factors[i].high][j]))))
  invalid('Use the original run ID, block, and factor columns and planned levels for a generated experiment.');
 const excluded={missing:0,invalid:0,filtered:0};
 const rows=[],runIds=new Set();
 for(let row=0;row<dataset.rowCount;row++){
  if(row%512===0){
   await yieldToEventLoop();
   if(signal?.aborted)invalid('Factorial analysis cancelled.','ABORTED');
   onProgress?.(row,dataset.rowCount);
  }
  const settings=columns.factors.map(item=>reader.value(row,item.index));
  const run=columns.run?reader.value(row,columns.run.index):row+1;
  const block=columns.block?reader.value(row,columns.block.index):1;
  const planned=known?.get(run);
  if(schedule&&(!planned||plannedIndex.get(reader.rowId(row))!==run||runIds.has(run)||block!==planned.block||
    settings.some((value,i)=>!exactLevel(value,planned.settings[i]))||reader.hidden(row)))
   invalid('Run '+(row+1)+' changes or hides the recorded schedule. Restore its planned identity, block, and settings before analysis.');
  if(reader.hidden(row)){excluded.filtered++;continue;}
  if(run==null||run===''||runIds.has(run)||block==null||block==='')
   invalid('Run '+(row+1)+' needs a unique run ID and a nonblank block.');
  runIds.add(run);
  const codes=settings.map((value,i)=>{
   const [low,high]=options.factors[i].levels;
   return exactLevel(value,low)?-1:exactLevel(value,high)?1:
     number(low)&&exactLevel(value,low/2+high/2)?0:null;
  });
  const center=codes.every(code=>code===0);
  if(!center&&codes.some(code=>code!==-1&&code!==1))
   invalid('Run '+(row+1)+' is neither a two-level corner nor an all-factor center point.');
  const value=reader.value(row,columns.response.index);
  if(value==null||value===''){excluded.missing++;continue;}
  if(!number(value)||responseCheck(value).state!=='valid'){excluded.invalid++;continue;}
  rows.push({row:row+1,run,order:planned?.order??row+1,block,center,codes,value});
 }
 if(!rows.some(row=>!row.center))invalid('Enter valid responses at the factorial corners.','STATISTICAL_INSUFFICIENT_DATA');
 const blocks=[...new Set(rows.map(row=>row.block))];
 if(blocks.length>32)invalid('Choose at most 32 analysis blocks.');
 const hasCurvature=options.curvature&&rows.some(row=>row.center);
 const masks=Array.from({length:(1<<columns.factors.length)-1},(_,i)=>i+1).filter(mask=>bits(mask)<=options.order);
 const terms=[
  {key:'intercept',name:'Constant',width:1,values:()=>[1]},
  ...(blocks.length>1?[{key:'block',name:'Blocks',width:blocks.length-1,values:row=>blocks.slice(0,-1).map(block=>row.block===blocks.at(-1)?-1:Number(row.block===block))}]:[]),
  ...masks.map(mask=>({key:termName(mask,columns.factors.length),name:columns.factors.filter((_,i)=>mask&(1<<i)).map(item=>item.column.name).join(' × '),
   width:1,values:row=>[row.codes.reduce((product,code,i)=>mask&(1<<i)?product*code:product,1)]})),
  ...(hasCurvature?[{key:'curvature',name:'Curvature',width:1,values:row=>[Number(row.center)]}]:[]),
 ];
 const grand=rows.reduce((total,row)=>total+row.value,0)/rows.length;
 const y=rows.map(row=>row.value-grand),matrix=rows.map(row=>terms.flatMap(term=>term.values(row)));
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
 const coefficients=[],anova=[];
 let offset=0;
 for(const term of terms){
  const start=offset;
  offset+=term.width;
  for(let j=0;j<term.width;j++){
   const i=start+j,estimate=full.beta[i]+(i===0?grand:0);
   const se=infer?Math.sqrt(error.ms*full.leverage(full.beta.map((_,k)=>+(k===i)))):null;
   const t=se>0?estimate/se:null;
   coefficients.push({term:term.key,name:term.key==='block'?'Block '+String(blocks[j]):term.name,estimate,
    effect:!['intercept','block','curvature'].includes(term.key)?2*estimate:null,se,t,p:t===null?null:studentTail(t,df),
    low:se===null?null:estimate-critical*se,high:se===null?null:estimate+critical*se});
  }
  if(term.key==='intercept')continue;
  // In the orthogonal projection, removing a term raises RSS by its adjusted SS.
  const reduced=leastSquares(matrix.map(row=>row.filter((_,i)=>i<start||i>=offset)),y);
  const adjusted=Math.max(0,sumSquares(full.projected)-sumSquares(reduced.projected));
  anova.push(entry(term.name,term.key,adjusted,term.width,testError));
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
 return {schemaVersion:1,request,result:{
  plannedRuns:dataset.rowCount,used:rows.length,excluded,factors:columns.factors.map(({column},i)=>({name:column.name,levels:options.factors[i].levels})),
  response:columns.response.column.name,coefficients,anova,
  model:compare(Math.max(0,totalSS-ss),full.beta.length-1,testError),error,pure,lof,total:{df:rows.length-1,ss:totalSS},residuals,
  rSquared:totalSS>0?1-ss/totalSS:null,adjustedRSquared:totalSS>0&&df>0?1-(ss/df)/(totalSS/(rows.length-1)):null,
  predictedRSquared:totalSS>0&&press!==null?Math.max(0,1-press/totalSS):null,
  warning:infer?null:df<=0?'The model is saturated. Ordinary p-values and intervals need residual degrees of freedom.':'Residual variation is zero at working precision. Ordinary p-values and intervals are unavailable.',
  aliases:recipe?factorialAliases(recipe):null,
 }};
}
