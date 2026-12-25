import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {histogramCategoryKey,isHistogramCategory} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {formatHoverValue,hoverColumnLabel,MAX_HOVER_COLUMNS} from './scatter-hover.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const SCATTER_3D='scatter-3d';
export const SCATTER_3D_NAME='3D Scatter & Bubble Plot';
export const BUBBLE_NAME='2D Bubble';
export const SCATTER_PLANES=Object.freeze({xy:['x','y'],xz:['x','z'],yz:['y','z']});
const limit=6000,perGroup=2400,maxGroups=24,pageSize=1000;
const code='INVALID_STATISTICAL_REQUEST';
const invalid=message=>{throw new DataError(code,message);};
const id=value=>typeof value==='string'&&value.trim()&&value.length<=4096;

export function normalizeScatter3dOptions(input,columnId){
 checkFields(input,['mode','x','y','z','size','color','category','subgroup','hover','fit','confidenceLevel','errorX','errorY','errorZ','rowPage'],code);
 const {mode='3d',x,y,z=null,size=null,color=null,category=null,subgroup=null,hover=[],fit='none',confidenceLevel=.95,errorX=null,errorY=null,errorZ=null,rowPage}=input;
 if(!['3d','bubble'].includes(mode)||x!==columnId||!id(x)||!id(y)||x===y||
    (mode==='3d'?(!id(z)||z===x||z===y):z!==null||!id(size)||size===x||size===y)||
    [size,color,category,subgroup,errorX,errorY,errorZ].some(value=>value!==null&&!id(value))||
    subgroup&&(!category||subgroup===category)||
    !Array.isArray(hover)||hover.length>MAX_HOVER_COLUMNS||new Set(hover).size!==hover.length||!Array.from(hover).every(id)||
    !['none','line','confidence','prediction','both'].includes(fit)||!Number.isFinite(confidenceLevel)||confidenceLevel<.8||confidenceLevel>.999||
    mode==='bubble'&&errorZ!==null||
    rowPage!==undefined&&(!Number.isSafeInteger(rowPage)||rowPage<0))
  invalid('Choose different coordinate columns, an optional group and subgroup, and a numeric bubble size for 2D Bubble.');
 return {mode,x,y,z,size,color,category,subgroup,hover:[...hover],fit,...(confidenceLevel!==.95?{confidenceLevel}:{}),
  ...(errorX?{errorX}:{}),...(errorY?{errorY}:{}),...(errorZ?{errorZ}:{}),...(rowPage===undefined?{}:{rowPage})};
}

export function scatter3dColumns(dataset,request){
 const {options,source,selection}=request,reader=datasetReader(dataset);
 if(dataset.schemaVersion!==source.datasetSchemaVersion||selection?.end>dataset.rowCount)
  invalid('Choose a valid worksheet revision and row range.');
 const lookup=new Map(dataset.columns.map((column,index)=>[column.id,{column,index}]));
 const get=(key,predicate)=>{
  const item=lookup.get(key);
  if(!item||!predicate(item.column))invalid('A selected coordinate, group, or tooltip column is unavailable on this worksheet revision.');
  return {...item,validate:createObservationValidator(item.column,item.column.validationPolicy??dataset.validationPolicy,reader.storedType(item.index))};
 };
 const numeric=Object.fromEntries(['x','y','z','size','color'].filter(key=>options[key]).map(key=>[key,get(options[key],isScatterMeasurement)]));
 const categorical=[options.category,options.subgroup].filter(Boolean).map(key=>get(key,isHistogramCategory));
 const errors=Object.fromEntries(['errorX','errorY','errorZ'].filter(key=>options[key]).map(key=>[key,get(options[key],isScatterMeasurement)]));
 return {reader,numeric,categorical,errors,hover:options.hover.map(key=>get(key,()=>true))};
}

function categoryValue(reader,item,row){
 const raw=reader.value(row,item.index),observation=item.validate(raw);
 return observation.state==='valid'&&raw!==''?observation.interpreted??raw:null;
}

function addSample(group,point){
 if(group.sample.length<perGroup){group.sample.push(point);return;}
 // Integer mixing yields a repeatable reservoir independent of worksheet sorting by value.
 let seed=Math.imul(group.count,0x9e3779b1);
 seed=Math.imul(seed^(seed>>>16),0x85ebca6b);
 seed=(seed^(seed>>>13))>>>0;
 const index=Math.floor(seed/4294967296*group.count);
 if(index<perGroup)group.sample[index]=point;
}

export async function computeScatter3d(dataset,request,{signal,onProgress}={}){
 const {options,selection}=request,{reader,numeric,categorical,errors,hover}=scatter3dColumns(dataset,request);
 const {rowPage}=options,full=rowPage===undefined,first=selection?.start??0,end=selection?.end??dataset.rowCount;
 const start=full?first:Math.min(end,first+rowPage),stop=full?end:Math.min(end,start+pageSize);
 const axes=options.z?['x','y','z']:['x','y'],fields=Object.entries(numeric);
 const ranges=Object.fromEntries(fields.map(([key])=>[key,[Infinity,-Infinity]]));
 const columns=Object.fromEntries(fields.map(([key,{column}])=>[key,{name:hoverColumnLabel(column)}]));
 const groups=new Map(),groupValues=new Map(),rows=[],positiveMinimum={};
 const fit=full&&options.fit!=='none',fitValues=fit?Object.fromEntries(axes.map(key=>[key,new Float64Array(end-first)])):null;
 const membership=fit&&categorical.length?new Uint8Array(end-first):null;
 let included=0,position=start,last=-Infinity;
 const excluded={coordinates:0,encoding:0};
 async function checkpoint(){
  if(signal?.aborted)throw new DataError('ABORTED','Scatter calculation cancelled.');
  if(performance.now()-last>=8){onProgress?.(position-start,stop-start);await yieldToEventLoop();last=performance.now();}
  if(signal?.aborted)throw new DataError('ABORTED','Scatter calculation cancelled.');
 }
 const annotate=(point,raw=false)=>({...point,errors:Object.fromEntries(Object.entries(errors).map(([key,item])=>{
  const value=item.validate(reader.value(point.row-1,item.index));
  return [key,value.state==='valid'&&Number.isFinite(value.interpreted)&&value.interpreted>=0?value.interpreted:null];
 })),hover:hover.map(item=>{
  const value=reader.value(point.row-1,item.index);
  return raw?value:formatHoverValue(value,item.column);
 })});
 for(;position<stop;position++){
  if((position-start)%1024===0)await checkpoint();
  if(reader.hidden(position))continue;
  const point={row:position+1};
  let valid=true;
  for(const [key,item] of fields){
   const value=item.validate(reader.value(position,item.index));
   if(value.state!=='valid'||!Number.isFinite(value.interpreted)||key==='size'&&value.interpreted<0){
    excluded[axes.includes(key)?'coordinates':'encoding']++;valid=false;break;
   }
   point[key]=value.interpreted;
  }
  if(!valid)continue;
  const levels=categorical.map(item=>categoryValue(reader,item,position));
  const identity=JSON.stringify(levels);
  let category=groupValues.get(identity);
  if(!category){
   category={key:histogramCategoryKey('scatter-3d-category',identity),label:levels.length?levels.map(value=>value??'Missing').join(' / '):'All rows'};
   groupValues.set(identity,category);
  }
  point.group=category.key;
  if(!full){rows.push({...annotate(point,true),groupLabel:category.label});continue;}
  if(!groups.has(category.key)){
   if(groups.size>=maxGroups)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Use up to 24 groups. Filter the worksheet or choose fewer grouping columns.');
   groups.set(category.key,{...category,index:groups.size,count:0,sample:[],positiveMinimum:{},ranges:Object.fromEntries(axes.map(key=>[key,[Infinity,-Infinity]]))});
  }
  const group=groups.get(category.key);
  for(const [key,range] of Object.entries(ranges)){
   const value=point[key];range[0]=Math.min(range[0],value);range[1]=Math.max(range[1],value);
   if(axes.includes(key)&&value>0){
    positiveMinimum[key]=Math.min(positiveMinimum[key]??Infinity,value);
    group.positiveMinimum[key]=Math.min(group.positiveMinimum[key]??Infinity,value);
   }
   if(group.ranges[key]){
    group.ranges[key][0]=Math.min(group.ranges[key][0],value);group.ranges[key][1]=Math.max(group.ranges[key][1],value);
   }
  }
  if(fit)for(const key of axes)fitValues[key][included]=point[key];
  if(membership)membership[included]=group.index;
  included++;group.count++;addSample(group,point);
 }
 await checkpoint();
 if(!full)return {schemaVersion:1,request,result:{rows,next:stop<end?stop-first:null}};
 const all=[...groups.values()];
 const samples=all.flatMap(group=>{
  const count=Math.min(group.sample.length,Math.max(1,Math.floor((limit-all.length)*group.count/Math.max(1,included))+1));
  group.sample.sort((a,b)=>a.row-b.row);
  return Array.from({length:count},(_,index)=>annotate(group.sample[Math.floor((index+.5)*group.sample.length/count)]));
 }).sort((a,b)=>a.row-b.row);
 const fits={};
 if(fit&&included){
  const fitGroups=membership?{labels:all.map(group=>group.label),membership:membership.subarray(0,included)}:null;
  for(const [plane,[a,b]] of Object.entries(SCATTER_PLANES)){
   if(!fitValues[b])continue;
   const pairs={x:fitValues[a].subarray(0,included),y:fitValues[b].subarray(0,included)};
   const intervals=fitGroups||options.fit!=='line'?'both':null;
   fits[plane]={pooled:(await fitScatterLines(pairs,null,checkpoint,intervals,null,options.confidenceLevel??.95))[0],
    groups:fitGroups?await fitScatterLines(pairs,fitGroups,checkpoint,intervals,null,options.confidenceLevel??.95):[]};
  }
 }
 return {schemaVersion:1,request,observations:{total:reader.shownCount(first,end),included,excluded},
  result:{columns,ranges,positiveMinimum,points:samples,fits,errors:Object.fromEntries(Object.entries(errors).map(([key,{column}])=>[key,hoverColumnLabel(column)])),hover: hover.map(({column})=>hoverColumnLabel(column)),
   groups:all.map(({key,label,count,ranges,positiveMinimum})=>({key,label,count,ranges,positiveMinimum}))}};
}
