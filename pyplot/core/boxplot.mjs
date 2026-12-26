import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {histogramCategoryKey,isHistogramCategory} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {numericProfile,percentile} from './profile-numeric.mjs';
import {boxPlot} from './scatter-marginal-statistics.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const BOX_PLOT='boxplot';
export const MAX_BOX_GROUPS=10;
export const MAX_BOX_SUBGROUPS=4;
export const MAX_BOX_GROUPING_COLUMNS=4;
const MAX_LEVELS=500,MAX_POINTS=240;
const code='INVALID_STATISTICAL_REQUEST';
const fail=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const levelKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const validId=value=>typeof value==='string'&&Boolean(value.trim())&&value.length<=4096;
const uniqueList=(values,max,check)=>Array.isArray(values)&&values.length<=max&&Array.from(values).every(check)&&new Set(values).size===values.length;

export const usesExpandedBoxPlotGroups=options=>options.columnIds.length>3||
 Boolean(options.summaryMode==='mean-sd'||options.groupKeys?.length>3||options.subgroupKeys?.length||options.groupingColumnIds||options.layout==='columns'&&options.subgroupColumnId);

export function normalizeBoxPlotOptions(input,firstColumn){
 checkFields(input,['layout','columnIds','categoryColumnId','subgroupColumnId','groupingColumnIds','groupKeys','subgroupKeys','points','connectMeans','orientation','groupedAxis','summaryMode',
  'quartiles','whiskers','factor','percentiles','showN','variableWidth','hoverColumns','listGroups'],code);
 const {layout='columns',columnIds=[firstColumn],categoryColumnId,subgroupColumnId,groupingColumnIds,groupKeys=[],subgroupKeys=[],
  points='outliers',connectMeans=false,orientation='vertical',groupedAxis=false,summaryMode='quartiles',quartiles='linear',whiskers='iqr',factor=1.5,
  percentiles=[5,95],showN=false,variableWidth=false,hoverColumns=[],listGroups=false}=input;
 if(!['columns','category'].includes(layout)||!uniqueList(columnIds,MAX_BOX_GROUPS,validId)||columnIds[0]!==firstColumn||
    !uniqueList(groupKeys,MAX_BOX_GROUPS,levelKey)||!uniqueList(subgroupKeys,MAX_BOX_SUBGROUPS,levelKey)||
    subgroupKeys.length&&!subgroupColumnId||
    groupingColumnIds!==undefined&&(layout!=='columns'||subgroupColumnId!==undefined||
     !uniqueList(groupingColumnIds,MAX_BOX_GROUPING_COLUMNS,validId)||!groupingColumnIds.length||
     groupingColumnIds.some(id=>columnIds.includes(id)))||
    subgroupColumnId!==undefined&&(!validId(subgroupColumnId)||subgroupColumnId===categoryColumnId||columnIds.includes(subgroupColumnId))||
    !uniqueList(hoverColumns,8,validId)||
    layout==='columns'&&(categoryColumnId!==undefined||groupKeys.length||listGroups&&!subgroupColumnId&&!groupingColumnIds)||
    layout==='category'&&(columnIds.length!==1||!validId(categoryColumnId)||categoryColumnId===firstColumn)||
    !['quartiles','mean-sd'].includes(summaryMode)||
    groupedAxis&&(!groupingColumnIds||orientation!=='vertical')||
    !['hidden','outliers','inside','outside'].includes(points)||!['vertical','horizontal'].includes(orientation)||
    !['linear','inclusive','exclusive'].includes(quartiles)||!['iqr','range','percentile'].includes(whiskers)||
    !Number.isFinite(factor)||factor<=0||factor>10||
    !Array.isArray(percentiles)||percentiles.length!==2||!Array.from(percentiles).every(Number.isFinite)||
    percentiles[0]<0||percentiles[0]>25||percentiles[1]<75||percentiles[1]>100||
    [showN,variableWidth,connectMeans,listGroups,groupedAxis].some(value=>typeof value!=='boolean'))fail('Choose valid Box Plot settings.');
 return {layout,columnIds:[...columnIds],...(layout==='category'?{categoryColumnId,groupKeys:[...groupKeys]}:{}),
  ...(subgroupColumnId?{subgroupColumnId}:{}),...(groupingColumnIds?{groupingColumnIds:[...groupingColumnIds]}:{}),
  ...(subgroupKeys.length?{subgroupKeys:[...subgroupKeys]}:{}),
  points,connectMeans,orientation,...(groupedAxis?{groupedAxis:true}:{}),...(summaryMode==='mean-sd'?{summaryMode}:{}),quartiles,whiskers,
  factor,percentiles:[...percentiles],showN,variableWidth,hoverColumns:[...hoverColumns],...(listGroups?{listGroups:true}:{})};
}

export function boxPlotColumns(dataset,request){
 const {options,source,selection}=request;
 const columns=new Map(dataset.columns.map((column,index)=>[column.id,{column,index}]));
 const measurements=options.columnIds.map(id=>columns.get(id));
 const category=columns.get(options.categoryColumnId),subgroup=columns.get(options.subgroupColumnId);
 const grouping=(options.groupingColumnIds??[]).map(id=>columns.get(id));
 const hover=options.hoverColumns.map(id=>columns.get(id));
 if(source.datasetSchemaVersion!==dataset.schemaVersion||selection?.end>dataset.rowCount||
    measurements.some(item=>!item||!isScatterMeasurement(item.column))||
    measurements.some(item=>(item.column.unit??null)!==(measurements[0].column.unit??null))||
    options.categoryColumnId&&(!category||!isHistogramCategory(category.column))||
    options.subgroupColumnId&&(!subgroup||!isHistogramCategory(subgroup.column))||
    grouping.some(item=>!item||!isHistogramCategory(item.column))||hover.some(item=>!item))
  fail('Choose numeric measurements with matching units and compatible group columns.','INVALID_STATISTICAL_MEASUREMENT');
 return {measurements,category,subgroup,grouping,hover,unit:measurements[0].column.unit??null};
}

export async function computeBoxPlot(dataset,request,{signal,onProgress,pointLimit=MAX_POINTS,recordOnly=false,markSubject,groupLimit=MAX_BOX_GROUPS,subgroupLimit=MAX_BOX_SUBGROUPS}={},density,prepareRecords){
 const {options,selection}=request;
 const {measurements,category,subgroup,grouping,hover,unit}=boxPlotColumns(dataset,request);
 const reader=datasetReader(dataset),start=selection?.start??0,end=selection?.end??dataset.rowCount;
 const validate=({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
 const levels=[],groups=new Map(),subgroups=new Map(),selected=new Set(options.groupKeys);
 const selectedSubgroups=new Set(options.subgroupKeys);
 const records=new Map(),paths=new Map();
 const excluded={missing:0,invalid:0,censored:0,unresolved:0,compatibleText:0,missingGroup:0,unselectedGroup:0,unselectedSubgroup:0};
 let last=-Infinity,processed=0;
 async function checkpoint(){
  if(performance.now()-last>=8){await yieldToEventLoop();last=performance.now();onProgress?.(processed,Math.max(1,end-start));}
  if(signal?.aborted)fail('Box Plot cancelled.','ABORTED');
 }
 const idFor=(item,value)=>histogramCategoryKey(item.column.id,value);
 const categoryValue=(item,check,row)=>{
  const value=reader.value(row,item.index);
  return value==null||value===''||check(value).state!=='valid'?null:value;
 };
 function addRecord(primary,secondary){
  const key=primary.key+'/'+(secondary?.key??'');
  if(!records.has(key)){
   if(grouping.length&&records.size>=MAX_LEVELS)fail('This Box Plot exceeds '+MAX_LEVELS+' boxes. Filter the worksheet or use fewer grouping columns.','STATISTICAL_RESOURCE_LIMIT');
   records.set(key,{primary,secondary,values:[],rows:[]});
  }
  return records.get(key);
 }
 const readers=measurements.map(item=>{
  const primary={key:item.column.id,label:item.column.name};
  return {...item,check:validate(item),primary,record:category||subgroup||grouping.length?null:addRecord(primary,null)};
 });
 const observationsPerRow=measurements.length;
 const groupingChecks=grouping.map(validate);
 const categoryCheck=category&&validate(category),subgroupCheck=subgroup&&validate(subgroup);
 for(let row=start;row<end;row++){
  processed++;
  if((row-start)%2048===0)await checkpoint();
  if(reader.hidden(row))continue;
  let primary=null,secondary=null;
  if(category){
   const value=categoryValue(category,categoryCheck,row);
   if(value===null){excluded.missingGroup++;continue;}
   primary=groups.get(value);
   if(!primary){
    if(groups.size>=MAX_LEVELS)fail('Filter the worksheet to fewer category levels before making a Box Plot.','STATISTICAL_RESOURCE_LIMIT');
    primary={key:idFor(category,value),label:String(value).slice(0,160)};
    groups.set(value,primary);levels.push(primary);
   }
   if(options.listGroups&&!subgroup)continue;
   if(selected.size&&!selected.has(primary.key)){excluded.unselectedGroup++;continue;}
   if(!options.listGroups&&!selected.size&&levels.length>groupLimit)fail(groupLimit===MAX_BOX_GROUPS?'Select up to '+MAX_BOX_GROUPS+' category values.':'“'+category.column.name+'” has more than '+groupLimit+' levels. Filter the worksheet, or choose a column with fewer levels.');
  }
  if(subgroup){
   const value=categoryValue(subgroup,subgroupCheck,row);
   if(value===null){excluded.missingGroup+=observationsPerRow;continue;}
   secondary=subgroups.get(value);
   if(!secondary){
    if(subgroups.size>=MAX_LEVELS)fail('Filter the worksheet to fewer subgroup levels before making a Box Plot.','STATISTICAL_RESOURCE_LIMIT');
    secondary={key:idFor(subgroup,value),label:String(value).slice(0,160)};
    subgroups.set(value,secondary);
   }
   if(!options.listGroups){
    if(selectedSubgroups.size&&!selectedSubgroups.has(secondary.key)){excluded.unselectedSubgroup+=observationsPerRow;continue;}
    if(!selectedSubgroups.size&&subgroups.size>subgroupLimit)fail(subgroupLimit===MAX_BOX_SUBGROUPS?'Select up to '+MAX_BOX_SUBGROUPS+' subgroup values.':'“'+subgroup.column.name+'” has more than '+subgroupLimit+' levels. Filter the worksheet, or choose a column with fewer levels.');
   }
  }
  if(options.listGroups&&!grouping.length)continue;
  if(grouping.length){
   if(options.listGroups&&!readers.some(item=>{
    const value=reader.value(row,item.index);
    return Number.isFinite(value)&&item.check(value).state==='valid';
   }))continue;
   const path=grouping.map((item,index)=>categoryValue(item,groupingChecks[index],row));
   if(path.includes(null)){excluded.missingGroup+=observationsPerRow;continue;}
   const identity=JSON.stringify(path);
   secondary=paths.get(identity);
   if(!secondary){
    if(paths.size>=MAX_LEVELS)fail('Filter the worksheet to fewer subgroup combinations before making a Box Plot.','STATISTICAL_RESOURCE_LIMIT');
    const labels=path.map(value=>String(value).slice(0,80));
    secondary={key:histogramCategoryKey(options.groupingColumnIds,path),label:labels.join(' › '),path:labels,
     ...(options.groupedAxis?{prefixes:path.map((_,index)=>JSON.stringify(path.slice(0,index+1)))}:{})};
    paths.set(identity,secondary);
   }
  }
  if(options.listGroups)continue;
  const record=primary?addRecord(primary,secondary):null;
  for(const measurement of readers){
   const value=reader.value(row,measurement.index),state=measurement.check(value).state;
   if(state!=='valid'||!Number.isFinite(value)){excluded[state==='valid'?'compatibleText':state]++;continue;}
   const entry=record??measurement.record??addRecord(measurement.primary,secondary);
   entry.values.push(value);
   if(prepareRecords||options.points!=='hidden')entry.rows.push(row);
  }
 }
 await checkpoint();
 if(options.listGroups)return {request,result:{levels,subgroups:grouping.length?[...paths.values()]:[...subgroups.values()]}};
 const extra=await prepareRecords?.({records,reader,checkpoint,excluded});
 if(recordOnly)return {request,result:extra};
 const boxes=[];
 for(const {primary,secondary,values,rows} of records.values()){
  if(!values.length)continue;
  const typed=Float64Array.from(values),meanMode=options.summaryMode==='mean-sd';
  let box;
  if(meanMode){
   const {metrics}=await numericProfile(typed,{detail:'summary'},checkpoint);
   const mean=metrics.mean.value,sampleStdDev=metrics.sampleStdDev.value;
   const low=mean-3*sampleStdDev,high=mean+3*sampleStdDev;
   const bounds=Number.isFinite(sampleStdDev)&&Number.isFinite(low)&&Number.isFinite(high)?[low,high]:null;
   box={mean,sampleStdDev,bounds,outside:null};
   if(prepareRecords){
    typed.sort();
    box.median=percentile(typed,.5);
   }
  }else ({box}=await boxPlot(typed,options,checkpoint));
  const marks=[],candidates=[];
  const lower=meanMode?box.bounds?.[0]:box.lowerWhisker,upper=meanMode?box.bounds?.[1]:box.upperWhisker;
  const pointRows=options.points==='hidden'?[]:rows;
  if(pointRows.length||meanMode&&box.bounds){
   let outside=0;
   for(let i=0;i<values.length;i++){
    const beyond=values[i]<lower||values[i]>upper;
    if(beyond)outside++;
    if(pointRows.length&&(options.points!=='outliers'||beyond))candidates.push(i);
    if(i%2048===2047)await checkpoint();
   }
   if(meanMode&&box.bounds)box.outside=outside;
   const limit=typeof pointLimit==='function'?pointLimit(candidates.length,records.size):pointLimit;
   const shown=Math.min(limit,candidates.length);
   for(let i=0;i<shown;i++){
    const index=candidates[shown===1?0:Math.floor(i*(candidates.length-1)/(shown-1))],row=pointRows[index];
    marks.push({value:values[index],row:row+1,fields:hover.map(({column,index})=>[column.name,String(reader.value(row,index)??'').slice(0,160)]),
     ...(markSubject?{subject:markSubject(row,reader)}:{})});
   }
  }
  if(density&&meanMode&&!prepareRecords)typed.sort();
  const curve=density?await density(typed,options,checkpoint):undefined;
  boxes.push({primary,secondary,n:values.length,box,marks,...(density?{curve}:{})});
 }
 const primaryOrder=category?(selected.size?options.groupKeys:levels.map(item=>item.key)):measurements.map(({column})=>column.id);
 boxes.sort((a,b)=>primaryOrder.indexOf(a.primary.key)-primaryOrder.indexOf(b.primary.key));
 const included=boxes.reduce((total,box)=>total+box.n,0);
 return {request,result:{boxes,unit,measurementLabel:measurements.length===1?measurements[0].column.name:null,categoryLabel:category?.column.name??null,...extra},observations:{included,excluded}};
}
