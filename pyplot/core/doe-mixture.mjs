import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {fTail} from './anova-distributions.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {MIXTURE_EPS,MIXTURE_LIMIT,MIXTURE_NAMES,MIXTURE_UNITS,feasibleMixture,fromMixtureProportions,
 mixtureRunCells,mixtureSchedule,normalizeMixtureRegion,toMixtureProportions} from './doe-mixture-design.mjs';

export const MIXTURE_MODELS=[['linear','Linear'],['quadratic','Quadratic'],['special-cubic','Special cubic'],['full-cubic','Full cubic']];
const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const id=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
const number=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const sum=values=>values.reduce((total,value)=>total+value,0);
const dot=(line,beta)=>sum(line.map((value,i)=>value*beta[i]));
const same=(a,b)=>a.length===b.length&&a.every((value,i)=>typeof value==='number'&&typeof b[i]==='number'?Math.abs(value-b[i])<=MIXTURE_EPS:value===b[i]);
const blank=value=>value==null||value==='';

export function normalizeMixtureOptions(input,response){
 checkFields(input,['columnIds','components','constraints','units','basis','model','confidence','process','totalColumnId','fixedTotal',
  'amountLevels','quadraticAmount','crossed','blockColumnId','view','reference','prediction','omitPairs'],'INVALID_STATISTICAL_REQUEST');
 const {components,constraints,model='quadratic',units='proportion',basis='proportion',confidence=95,process=[],
  totalColumnId=null,fixedTotal=1,amountLevels=[fixedTotal],quadraticAmount=false,crossed=false,blockColumnId=null,view,omitPairs=[]}=input;
 const region=normalizeMixtureRegion({components,constraints});
 if(!Array.isArray(omitPairs)||new Set(omitPairs).size!==omitPairs.length||omitPairs.some(value=>!mixturePairs(components.length).includes(value))||
    model==='linear'&&omitPairs.length)invalid('Choose valid mixture product terms to omit.');
 if(!MIXTURE_MODELS.some(([item])=>item===model)||!MIXTURE_UNITS.some(([key])=>key===units)||
    !['proportion','pseudo'].includes(basis)||!number(confidence)||confidence<=50||confidence>=100)
  invalid('Choose supported units, model basis, and a confidence level above 50% and below 100%.');
 if(!Array.isArray(amountLevels)||amountLevels.length<1||amountLevels.length>4||
    amountLevels.some((value,i)=>!number(value)||value<=0||i>0&&value<=amountLevels[i-1])||
    !number(fixedTotal)||fixedTotal<=0||totalColumnId===null&&(amountLevels.length!==1||amountLevels[0]!==fixedTotal)||
    typeof quadraticAmount!=='boolean'||quadraticAmount&&amountLevels.length<3||typeof crossed!=='boolean')
  invalid('Specify increasing positive mixture totals and a total column when they vary. The amount square needs three totals.');
 if(!Array.isArray(process)||process.length>2)invalid('Select at most two process variables.');
 const modifiers=process.map(item=>{
  const {levels}=item??{};
  if(!Array.isArray(levels)||levels.length<2||levels.length>3||new Set(levels).size!==levels.length||
     !(levels.every(number)&&levels.every((value,i)=>i===0||value>levels[i-1])||
       levels.length===2&&levels.every(level=>typeof level==='string'&&level.trim().length>0&&level.length<=80)))
   invalid('Each process variable needs distinct numeric levels or two text levels.');
  return {id:item.id,levels:[...levels]};
 });
 const columnIds=[response,...components.map(item=>item.id),...modifiers.map(item=>item.id),...[totalColumnId,blockColumnId].filter(value=>value!==null)];
 if(!columnIds.every(id)||new Set(columnIds).size!==columnIds.length||!Array.isArray(input.columnIds)||
    input.columnIds.length!==columnIds.length||!same(input.columnIds,columnIds))
  invalid('Use a distinct worksheet column for each response, component, process variable, amount and block.');
 const output={...region,components:region.components.map((component,i)=>({...component,id:components[i].id})),columnIds,model,units,basis,
  confidence,process:modifiers,totalColumnId,fixedTotal,amountLevels:[...amountLevels],quadraticAmount,crossed,blockColumnId,omitPairs:[...omitPairs].sort()};
 if(view!==undefined){
  checkFields(view,['kind','axes','direction','process','amount'],'INVALID_STATISTICAL_REQUEST');
  const {kind,axes,direction}=view;
  if(!['ternary','3d','trace','diagnostics'].includes(kind)||!['cox','piepel'].includes(direction)||
     !Array.isArray(axes)||axes.length!==Math.min(3,components.length)||new Set(axes).size!==axes.length||
     axes.some(index=>!Number.isInteger(index)||!components[index])||components.length<3&&['ternary','3d'].includes(kind)||
     !validModifiers(output,view.process,view.amount))invalid('Choose valid slice axes, trace direction, and held amount and process values.');
  output.view={kind,axes:[...axes],direction,process:[...view.process],amount:view.amount};
 }
 if(input.reference!==undefined){
  if(!feasibleMixture(region,input.reference))invalid('The reference blend must meet the mixture bounds and total.');
  output.reference=[...input.reference];
 }
 if(input.prediction!==undefined){
  const {point,process,amount}=input.prediction;
  if(!feasibleMixture(region,point)||!validModifiers(output,process,amount))invalid('Prediction requires a feasible blend and in-range process and amount settings.');
  output.prediction={point:[...point],process:[...process],amount};
 }
 return output;
}

const inRange=(levels,value)=>typeof levels[0]==='string'?levels.includes(value):
 number(value)&&value>=levels[0]&&value<=levels.at(-1);
function validModifiers(options,process,amount){
 return Array.isArray(process)&&process.length===options.process.length&&process.every((value,i)=>inRange(options.process[i].levels,value))&&
  inRange(options.amountLevels,amount);
}

export function mixturePairs(count){
 return Array.from({length:count},(_,i)=>Array.from({length:count-i-1},(_,j)=>i+':'+(i+j+1))).flat();
}
function blendTerms(components,model,omitPairs){
 const omitted=new Set(omitPairs);
 const terms=components.map(({name},i)=>({name,value:point=>point[i],linear:true}));
 if(model==='linear')return terms;
 for(let i=0;i<components.length;i++)for(let j=i+1;j<components.length;j++){
  if(omitted.has(i+':'+j))continue;
  const name=components[i].name+' × '+components[j].name;
  terms.push({name,value:point=>point[i]*point[j]});
  if(model==='full-cubic')terms.push({name:name+' × difference',value:point=>point[i]*point[j]*(point[i]-point[j])});
  if(model==='full-cubic'||model==='special-cubic')for(let k=j+1;k<components.length;k++)
   if(!omitted.has(i+':'+k)&&!omitted.has(j+':'+k))terms.push({name:name+' × '+components[k].name,value:point=>point[i]*point[j]*point[k]});
 }
 return terms;
}

const encode=(value,levels)=>typeof value==='string'?value===levels[0]?-1:1:
 (value-(levels[0]/2+levels.at(-1)/2))/(levels.at(-1)/2-levels[0]/2);
function modelTerms(options,blocks,processNames){
 const blend=blendTerms(options.components,options.model,options.omitPairs);
 const modifiers=options.process.map(({levels},i)=>({name:processNames[i],value:row=>encode(row.process[i],levels)}));
 if(options.amountLevels.length>1){
  const value=row=>encode(row.amount,options.amountLevels);
  modifiers.push({name:'Amount',value});
  if(options.quadraticAmount)modifiers.push({name:'Amount²',value:row=>value(row)**2});
 }
 const blendInputs=options.crossed?blend:blend.filter(term=>term.linear);
 const firstOrder=options.quadraticAmount?modifiers.slice(0,-1):modifiers;
 const combinations=options.crossed?firstOrder.flatMap((left,i)=>firstOrder.slice(i+1).map(right=>
  ({name:left.name+' × '+right.name,value:row=>left.value(row)*right.value(row)}))):[];

 const coordinate=row=>options.basis==='pseudo'?fromMixtureProportions(row.point,options,'pseudo',row.amount):row.point;
 const full=[...blend.map(term=>({name:term.name,value:row=>term.value(coordinate(row))})),
  ...[...modifiers,...combinations].flatMap(modifier=>blendInputs.map(term=>({name:term.name+' × '+modifier.name,
   value:row=>term.value(coordinate(row))*modifier.value(row)}))),
  ...blocks.slice(0,-1).map(block=>({name:'Block '+block,value:row=>row.block===blocks.at(-1)?-1:Number(row.block===block),block:true}))];
 return full;
}

function supportedTrace(region,reference,index,pseudo){
 const lows=region.components.map(item=>item.low),remaining=1-sum(lows);
 const base=pseudo?fromMixtureProportions(reference,region,'pseudo',1):reference;
 const other=1-base[index];
 if(other<=MIXTURE_EPS)return null;
 const p0=base.map((value,i)=>i===index?0:value/other),p1=base.map((_,i)=>Number(i===index));
 const lowPoint=pseudo?p0.map((value,i)=>lows[i]+remaining*value):p0;
 const highPoint=pseudo?p1.map((value,i)=>lows[i]+remaining*value):p1;
 const slope=highPoint.map((value,i)=>value-lowPoint[i]);
 let low=0,high=1;
 function limit(value,change,max){
  if(change>1e-13)high=Math.min(high,(max-value)/change);
  else if(change< -1e-13)low=Math.max(low,(max-value)/change);
 }
 for(const [i,{low,high}] of region.components.entries()){
  limit(lowPoint[i],slope[i],high);limit(-lowPoint[i],-slope[i],-low);
 }
 for(const {weights,max} of region.constraints){
  const scale=Math.max(...weights.map(Math.abs)),normal=weights.map(value=>value/scale);
  limit(dot(normal,lowPoint),dot(normal,slope),max/scale);
 }
 if(high-low<=MIXTURE_EPS)return null;
 return Array.from({length:41},(_,i)=>lowPoint.map((value,j)=>value+(low+(high-low)*i/40)*slope[j]));
}

export function mixtureSlice(options,reference,rows,evaluate){
 const {view}=options;if(!view||view.kind==='diagnostics')return null;
 const scenario=point=>evaluate({point,process:view.process,amount:view.amount});
 if(view.kind==='trace'){
  return {kind:'trace',referenceValue:scenario(reference),traces:options.components.flatMap(({name},index)=>{
   const points=supportedTrace(options,reference,index,view.direction==='piepel');
   return points?[{name,points:points.map(point=>({point,x:point[index]-reference[index],fit:scenario(point)}))}]:[];
  })};
 }
 const [a,b,c]=view.axes,total=sum(view.axes.map(index=>reference[index])),steps=30;
 if(total<=MIXTURE_EPS)return {kind:'ternary',grid:[],total,observations:[]};
 const rowsByPosition=Array.from({length:steps+1},(_,row)=>Array.from({length:steps+1},(_,column)=>{
  const point=[...reference];
  point[a]=total*column/steps;point[b]=total*row/steps;point[c]=total*(steps-column-row)/steps;
  return {point,x:(column+row/2)/steps,y:Math.sqrt(3)/2*row/steps,
   fit:column+row<=steps&&feasibleMixture(options,point)?scenario(point):null};
 }));
 const observations=rows.filter(row=>same(row.process,view.process)&&Math.abs(row.amount-view.amount)<=MIXTURE_EPS&&
  row.point.every((value,i)=>view.axes.includes(i)||Math.abs(value-reference[i])<=MIXTURE_EPS));
 return {kind:'ternary',grid:rowsByPosition,total,observations:total>MIXTURE_EPS?observations.map(row=>({
  row:row.row,x:(row.point[a]+row.point[b]/2)/total,y:Math.sqrt(3)/2*row.point[b]/total,value:row.value,
 })):[]};
}

export function mixtureColumns(dataset,request){
 const {options,source}=request;
 const indices=new Map(options.columnIds.map(id=>[id,dataset.columns.findIndex(column=>column.id===id)]));
 if([...indices.values()].some(index=>index<0)||dataset.schemaVersion!==source.datasetSchemaVersion)
  invalid('The source schema or selected columns have changed.');
 const measurements=[source.columnId,...options.components.map(item=>item.id),options.totalColumnId].filter(Boolean);
 if(measurements.some(id=>!['number','integer'].includes(dataset.columns[indices.get(id)].type)))
  invalid('The response, component and total amount columns must be numeric.');
 return indices;
}
export async function computeMixture(dataset,request,{original,signal,onProgress,onPredictor}={}){
 const options=request.options,reader=datasetReader(dataset);
 if(request.selection||dataset.rowCount>MIXTURE_LIMIT)invalid('Analyze a complete mixture worksheet of up to '+MIXTURE_LIMIT+' rows.');
 const indices=mixtureColumns(dataset,request);
 const recipe=dataset.source.doe;
 if(recipe&&recipe.version!==9)invalid('Choose a mixture worksheet.');
 let known=null,identities=null,vertexReference=null;
 if(recipe){
  const {runs}=mixtureSchedule(recipe),plannedNames=[...MIXTURE_NAMES,...recipe.components.map(item=>item.name),...recipe.process.map(item=>item.name)];
  const originalReader=datasetReader(original);
  const vertices=[...new Map(runs.filter(run=>/vertex/i.test(run.kind)).map(run=>[JSON.stringify(run.point),run.point])).values()];
  vertexReference=recipe.components.map((_,i)=>sum(vertices.map(point=>point[i]))/vertices.length);
  known=new Map(runs.map(run=>[run.id,run]));
  identities=new Map(runs.map((run,i)=>[originalReader.rowId(i),run.id]));
  if(dataset.rowCount!==runs.length||options.components.length!==recipe.components.length||options.process.length!==recipe.process.length||
     options.units!==recipe.units||options.totalColumnId!==original.columns[6].id||!same(options.amountLevels,recipe.totals)||
     options.blockColumnId!==original.columns[3].id||
     JSON.stringify(options.constraints)!==JSON.stringify(recipe.constraints)||
     options.components.some(({id,low,high},i)=>id!==original.columns[MIXTURE_NAMES.length+i].id||
      low!==recipe.components[i].low||high!==recipe.components[i].high)||
     options.process.some(({id,levels},i)=>id!==original.columns[MIXTURE_NAMES.length+recipe.components.length+i].id||!same(levels,recipe.process[i].levels))||
     plannedNames.some((_,i)=>!dataset.columns.some(column=>column.id===original.columns[i]?.id)))
   invalid('Use the original design columns, units, constraints and levels for a generated mixture.');
 }

 const yIndex=indices.get(request.source.columnId),yColumn=dataset.columns[yIndex];
 const responseCheck=createObservationValidator(yColumn,yColumn.validationPolicy??dataset.validationPolicy,reader.storedType(yIndex));
 const rows=[],excluded={missing:0,invalid:0,filtered:0};
 const originalIndices=original?.columns.map(({id})=>dataset.columns.findIndex(column=>column.id===id));
 for(let i=0;i<dataset.rowCount;i++){
  if(i%256===0){await yieldToEventLoop();if(signal?.aborted)invalid('Mixture analysis cancelled.','ABORTED');onProgress?.(i,dataset.rowCount);}
  const get=id=>reader.value(i,indices.get(id));
  if(known){
   const run=known.get(reader.value(i,originalIndices[0]));
   if(!run||identities.get(reader.rowId(i))!==run.id||!same(mixtureRunCells(run),mixtureRunCells(run).map((_,j)=>reader.value(i,originalIndices[j])))||
      reader.hidden(i))invalid('Worksheet row '+(i+1)+' changes or hides the recorded mixture schedule.');
  }
  if(reader.hidden(i)){excluded.filtered++;continue;}
  const value=get(request.source.columnId);
  if(blank(value)){excluded.missing++;continue;}
  if(!number(value)||responseCheck(value).state!=='valid'){excluded.invalid++;continue;}
  const amount=options.totalColumnId?get(options.totalColumnId):options.fixedTotal;
  const process=options.process.map(({id})=>get(id)),settings=options.components.map(({id})=>get(id));
  if(!validModifiers(options,process,amount))invalid('Worksheet row '+(i+1)+' has an invalid amount or process setting.');
  let point;
  try{point=toMixtureProportions(settings,options,options.units,amount);}
  catch(error){invalid('Worksheet row '+(i+1)+' · '+error.message);}
  const block=options.blockColumnId?get(options.blockColumnId):1;
  if(blank(block))invalid('Worksheet row '+(i+1)+' needs a block ID.');
  rows.push({row:i+1,value,point,process,amount,block});
 }
 if(!rows.length)invalid('Record at least one eligible response.','STATISTICAL_INSUFFICIENT_DATA');
 const blocks=[...new Set(rows.map(row=>row.block))];
 if(blocks.length>16)invalid('The mixture model supports up to 16 blocks.');
 const processNames=options.process.map(({id})=>dataset.columns[indices.get(id)].name);
 const terms=modelTerms(options,blocks,processNames);
 if(terms.length>96||terms.length>rows.length)invalid('There are too many model terms for the eligible runs. Choose a simpler model.','STATISTICAL_INSUFFICIENT_DATA');
 const matrix=rows.map(row=>terms.map(term=>term.value(row)));
 // A constant shift is represented exactly by the sum of the linear mixture terms.
 const origin=rows[0].value,y=rows.map(row=>row.value-origin),fit=leastSquares(matrix,y);
 if(!fit)invalid('The mixture terms are aliased for these runs. Use a lower-order model or add independent blends.','STATISTICAL_INSUFFICIENT_DATA');
 const line=row=>terms.map(term=>term.block?0:term.value(row));
 const raw=row=>origin+dot(line(row),fit.beta);
 const rss=sum(y.map((value,i)=>(value-dot(matrix[i],fit.beta))**2)),df=rows.length-terms.length;
 const grand=sum(y)/rows.length,totalSS=sum(y.map(value=>(value-grand)**2));
 const infer=df>0&&rss>1e-24*totalSS,ms=infer?rss/df:null,critical=infer?studentCritical(df,options.confidence/100):null;
 const residuals=rows.map((row,i)=>{
  const fitted=origin+dot(matrix[i],fit.beta);
  return {...row,fit:fitted,residual:row.value-fitted};
 });
 const coefficients=terms.map((term,i)=>{
  const shift=i<options.components.length?origin:0,estimate=fit.beta[i]+shift;
  const se=infer?Math.sqrt(ms*fit.leverage(terms.map((_,j)=>Number(i===j)))):null;
  return {name:term.name,estimate,se,p:se>0&&i>=options.components.length?studentTail(estimate/se,df):null,
   low:se===null?null:estimate-critical*se,high:se===null?null:estimate+critical*se};
 });
 const byBlend=Map.groupBy(rows,row=>JSON.stringify([row.block,row.amount,row.process,row.point]));
 const pureDF=rows.length-byBlend.size;
 const pureSS=sum([...byBlend.values()].map(group=>{
  const mean=sum(group.map(row=>row.value-origin))/group.length;
  return sum(group.map(row=>(row.value-origin-mean)**2));
 }));
 const lackDF=df-pureDF,lackSS=Math.max(0,rss-pureSS),lackF=lackDF>0&&pureDF>0&&pureSS>0?lackSS/lackDF/(pureSS/pureDF):null;
 const reference=options.reference??vertexReference??options.components.map((_,i)=>sum(rows.map(row=>row.point[i]))/rows.length);
 const predict=(row,intervals=true)=>{
  const estimate=raw(row);
  if(!intervals)return {estimate};
  const leverage=fit.leverage(line(row));
  const interval=factor=>infer?[estimate-critical*Math.sqrt(ms*factor),estimate+critical*Math.sqrt(ms*factor)]:[null,null];
  return {estimate,confidence:interval(leverage),prediction:interval(1+leverage)};
 };
 if(onPredictor){
  const n=options.components.length,total=options.amountLevels.length>1;
  onPredictor({points:rows.map(row=>[...row.point,...row.process,...(total?[row.amount]:[])]),predict(settings,intervals){
   const point=settings.slice(0,n),process=settings.slice(n,n+options.process.length),amount=total?settings.at(-1):options.amountLevels[0];
   return feasibleMixture(options,point)&&validModifiers(options,process,amount)?predict({point,process,amount},intervals):null;
  }});
 }
 const scenario=options.prediction?{...options.prediction,...predict(options.prediction)}:null;
 return {schemaVersion:1,request,result:{response:yColumn.name,processNames,used:rows.length,excluded,coefficients,residuals,reference,scenario,
  df,rss,rSquared:totalSS>0?1-rss/totalSS:null,pureDF,pureSS,lackDF,lackSS,lackF,lackP:lackF===null?null:fTail(lackF,lackDF,pureDF),
  slice:mixtureSlice(options,reference,rows,raw),
  warning:infer?null:df<=0?'The model is saturated. Ordinary p-values and intervals are unavailable.':
   'Residual variation is zero at working precision. Ordinary p-values and intervals are unavailable.'}};
}
