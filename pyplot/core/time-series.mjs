import {normalizeChartSize} from './chart-sizing.mjs';
import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {checkFields} from './validation-policy.mjs';
import {DAY_MS,isTemporalValue,parseIsoDate,parseIsoDatetime,parseIsoTime} from './temporal.mjs';
import {imrRowRanges} from './imr.mjs';
import {fitScatterSmooth} from './scatter-smooth-fit.mjs';
import {normalizeScatterGuides,GUIDE_DASHES} from './scatter-guides.mjs';

export const TIME_SERIES='time-series';
export const TIME_SERIES_NAME='Time Series Plot';
export const TIME_PRESETS=[['simple','Simple'],['groups','With Groups'],['multiple','Multiple'],['multiple-groups','Multiple with Groups']];
export const TIME_UNITS=[['second','Seconds'],['minute','Minutes'],['hour','Hours'],['day','Days'],['week','Weeks'],['month','Months'],['quarter','Quarters'],['year','Years']];
const units={second:1000,minute:60000,hour:3600000,day:DAY_MS,week:7*DAY_MS};
const code='INVALID_TIME_SERIES_OPTIONS';
const fail=message=>{throw new DataError(code,message);};
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=4096;
const measurementTypes=['number','integer','date','datetime','time','duration'];
export const timeSeriesMeasurement=column=>measurementTypes.includes(column.type);
const finite=Number.isFinite;
const choice=(value,choices)=>choices.includes(value);
const idList=(list,min,max)=>Array.isArray(list)&&list.length>=min&&list.length<=max&&list.every(validId)&&new Set(list).size===list.length;
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const defaultLayout=preset=>preset.startsWith('multiple')?'overlay':'separate';

export function calendarOrigin(value){
 try{return value.includes('T')?parseIsoDatetime(value):/^\d{2}:/.test(value)?parseIsoTime(value):parseIsoDate(value)*DAY_MS;}
 catch{fail('Enter an ISO calendar date or a timestamp with an explicit offset.');}
}

export function calendarPosition(origin,unit,offset){
 let value;
 if(units[unit])value=origin+offset*units[unit];
 else{
  const date=new Date(origin),day=date.getUTCDate();
  const months=offset*({month:1,quarter:3,year:12}[unit]);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+months);
  const last=new Date(date);
  last.setUTCMonth(last.getUTCMonth()+1,0);
  date.setUTCDate(Math.min(day,last.getUTCDate()));
  value=date.getTime();
 }
 if(!isTemporalValue(value,'datetime'))fail('The generated time axis exceeds the supported date range.');
 return value;
}

export function timeTickRanges(input){
 if(!text(input,2000))fail('Enter tick positions such as 1 4 5:30/5.');
 const ranges=input.trim().split(/[\s,]+/).filter(Boolean).map(token=>{
  const match=/^(\d+)(?::(\d+)(?:\/(\d+))?)?$/.exec(token);
  const first=Number(match?.[1]),last=Number(match?.[2]??first),step=Number(match?.[3]??1);
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||!Number.isSafeInteger(step)||first<1||last<first||step<1)
   fail('Enter tick positions such as 1 4 5:30/5.');
  return [first,last,step];
 });
 if(ranges.length>200)fail('Enter no more than 200 tick ranges.');
 return ranges;
}

export function normalizeTimeSeriesOptions(input,columnId){
 checkFields(input,['preset','series','groups','facets','facetMode','layout','stream','clock','stamp','actual','order','indexStart','step',
  'unit','start','starts','rows','rowMode','condition','leaveGaps','missingGroups','emptyGroups','bridgeMissing','sharedX','sharedY',
  'scale','secondary','line','markers','projection','projectBase','projectDirection','lowess','labelMode','labelColumn',
  'subtitle','footnote','guides','styles','linked','columns','tickStart','tickStep','tickPositions','outerTicks','calendarLevels','stampStep'],code);
 const {preset='simple',series=[columnId],groups=[],facets=[],facetMode='combined',layout=defaultLayout(preset),stream='stages',
  clock='index',stamp=[],actual=null,order='worksheet',indexStart=1,step=1,unit='month',start='2000-01-01',starts={},
  rows='',rowMode='all',condition=null,leaveGaps=true,missingGroups='include',emptyGroups=false,bridgeMissing=false,
  sharedX=true,sharedY=false,scale='original',secondary=null,line='straight',markers=true,projection=false,projectBase=0,projectDirection='vertical',
  lowess=null,labelMode='none',labelColumn=null,subtitle='',footnote='',guides=[],styles=[],linked=true,columns=null,
  tickStart=null,tickStep=null,tickPositions='',outerTicks=[],calendarLevels=[],stampStep=1}=input;
 if(!idList(series,1,12)||!series.includes(columnId)||!idList(groups,0,3)||!idList(facets,0,3)||!idList(stamp,0,3))
  fail('Choose up to 12 measurements, three grouping columns, three panel columns and three stamp columns.');
 if(!TIME_PRESETS.some(([key])=>key===preset)||preset.includes('groups')!==Boolean(groups.length)||preset.startsWith('multiple')&&series.length<2)
  fail('Choose the measurements and grouping columns for the selected preset.');
 if(!choice(layout,['overlay','panels','separate'])||!choice(facetMode,['combined','individual'])||!choice(stream,['stages','parallel'])||
    !choice(clock,['index','calendar','stamp','actual'])||clock==='stamp'&&!stamp.length||clock==='actual'&&!validId(actual)||
    !choice(order,['worksheet','time'])||!Number.isSafeInteger(indexStart)||!Number.isSafeInteger(step)||step<1||!Number.isSafeInteger(stampStep)||stampStep<1||
    !TIME_UNITS.some(([key])=>key===unit)||!text(start,40))fail('Choose a valid time axis and series layout.');
 if(clock==='calendar')calendarOrigin(start);
 checkFields(starts,series,code);
 for(const value of Object.values(starts)){if(!text(value,40))fail('Enter a valid per-series start.');calendarOrigin(value);}
 const ranges=imrRowRanges(rows);
 timeTickRanges(tickPositions);
 const calendarUnits=TIME_UNITS.map(([value])=>value);
 if(!Array.isArray(calendarLevels)||calendarLevels.length>2||calendarLevels.some((level,i)=>
  calendarUnits.indexOf(level)<=calendarUnits.indexOf(calendarLevels[i-1]??unit)))fail('Choose calendar levels from the smallest unit to the largest.');
 if(!Array.isArray(outerTicks)||outerTicks.length>2)fail('Choose up to two outer tick levels.');
 const levelTicks=outerTicks.map(level=>{
  checkFields(level,['start','step','positions'],code);
  const {start=null,step=null,positions=''}=level;
  if([start,step].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<1)))fail('Tick starts and increments must be positive integers.');
  timeTickRanges(positions);
  return {start,step,positions};
 });
 if(!choice(rowMode,['all','include','exclude'])||rowMode!=='all'&&!ranges.length&&!condition||
    !choice(missingGroups,['include','exclude'])||!choice(scale,['original','percent','percent-range','log'])||
    secondary!==null&&(!series.includes(secondary)||series.length<2||['percent','percent-range'].includes(scale))||
    !choice(line,['none','straight','step'])||!finite(projectBase)||!choice(projectDirection,['vertical','horizontal'])||
    lowess!==null&&(!finite(lowess)||lowess<.05||lowess>1)||
    !choice(labelMode,['none','value','row','column'])||labelMode==='column'&&!validId(labelColumn)||
    !text(subtitle,160)||!text(footnote,240)||columns!==null&&(!Number.isInteger(columns)||columns<1||columns>6)||
    [tickStart,tickStep].some(n=>n!==null&&(!Number.isSafeInteger(n)||n<1)))
  fail('Choose valid row, label, scale and display options.');
 if([leaveGaps,emptyGroups,bridgeMissing,sharedX,sharedY,markers,projection,linked].some(value=>typeof value!=='boolean'))
  fail('Choose valid time series switches.');
 if(condition!==null){
  checkFields(condition,['columnId','operator','value'],code);
  if(!validId(condition.columnId)||!choice(condition.operator,['eq','ne','lt','le','gt','ge','missing','present'])||!text(condition.value,300))
   fail('Choose a column and a valid row condition.');
 }
 if(!Array.isArray(styles)||styles.length>250)fail('Choose up to 250 series or group styles.');
 const normalizedStyles=styles.map(style=>{
  checkFields(style,['key','color','dash','symbol','width','size','opacity'],code);
  const {key,color='',dash='',symbol='',width=null,size=null,opacity=null}=style;
  if(!text(key,500)||!key||color&&!/^#[0-9a-f]{6}$/i.test(color)||dash&&!GUIDE_DASHES.includes(dash)||
     symbol&&!['circle','square','diamond','cross','x','triangle-up','triangle-down'].includes(symbol)||
     [[width,.25,12],[size,1,36],[opacity,.05,1]].some(([n,min,max])=>n!==null&&(!finite(n)||n<min||n>max)))
   fail('Enter a valid series or group style.');
  return {key,color,dash,symbol,width,size,opacity};
 });
 if(new Set(normalizedStyles.map(style=>style.key)).size!==styles.length)fail('Use one override per style name.');
 return {preset,series:[...series],groups:[...groups],facets:[...facets],facetMode,layout,stream,clock,stamp:[...stamp],actual,order,
  indexStart,step,unit,start,starts:{...starts},rows,rowMode,condition:condition?{...condition}:null,leaveGaps,missingGroups,emptyGroups,bridgeMissing,
  sharedX,sharedY,scale,secondary,line,markers,projection,projectBase,projectDirection,lowess,labelMode,labelColumn,subtitle,footnote,
  guides:normalizeScatterGuides(guides),styles:normalizedStyles,linked,columns,tickStart,tickStep,tickPositions,stampStep,outerTicks:levelTicks,calendarLevels:[...calendarLevels]};
}

export function normalizeTimeSeriesView(input){
 checkFields(input,['sharedRange','panels','sizes','sizeKeys'],code);
 const range=value=>{
  if(!Array.isArray(value)||value.length!==2||!value.every(item=>finite(item)||
    typeof item==='string'&&/^\d{4}-\d{2}-\d{2}(?:[ T][0-9:.]+Z?)?$/.test(item)&&finite(Date.parse(item))))
   fail('The saved time series zoom is invalid.');
  return [...value];
 };
 const {sharedRange,panels=[],sizes=[],sizeKeys}=input;
 if(sizeKeys!==undefined&&(!Array.isArray(sizeKeys)||sizeKeys.length!==sizes.length||!sizeKeys.every(key=>text(key,32768))||
    new Set(sizeKeys).size!==sizeKeys.length))fail('The saved time series panel keys are invalid.');
 if(!Array.isArray(sizes)||sizes.length>72)fail('The saved time series sizing is invalid.');
 if(!Array.isArray(panels)||panels.length>288)fail('The saved time series view has too many panels.');
 const normalized=panels.map(axes=>{
  if(!axes||Object.keys(axes).length>864)fail('The saved time series axes are invalid.');
  return Object.fromEntries(Object.entries(axes).map(([axis,value])=>{
   if(!/^[xy]axis(?:[2-9]|[1-9]\d{1,2})?$/.test(axis))fail('The saved time series axis is invalid.');
   return [axis,range(value)];
  }));
 });
 return {...(sharedRange?{sharedRange:range(sharedRange)}:{}),panels:normalized,
  ...(sizes.some(Boolean)?{sizes:sizes.map(size=>size===null?null:normalizeChartSize(size)),...(sizeKeys?{sizeKeys}:{})}:{})};
}

export function timeSeriesPanelKey(facetId,seriesId){return JSON.stringify([facetId,seriesId]);}

export function timeSeriesSizes(view,previous){
 if(!view?.sizes?.some(Boolean))return {};
 const {series,facets}=previous?.result??{};
 const sizeKeys=view.sizeKeys??(series&&facets?facets.flatMap(([id])=>series.map(column=>timeSeriesPanelKey(id,column.id))):null);
 return normalizeTimeSeriesView({sizes:view.sizes,...(sizeKeys?.length===view.sizes.length?{sizeKeys}:{})});
}

export function timeSeriesColumns(dataset,{options:o}){
 const find=id=>{
  const index=dataset.columns.findIndex(column=>column.id===id);
  if(index<0)fail('A selected column is unavailable in this worksheet version.');
  return {index,column:dataset.columns[index]};
 };
 const series=o.series.map(find);
 if(series.some(({column})=>!timeSeriesMeasurement(column)))fail('Choose numeric or date/time measurements.');
 const activeActual=o.clock==='actual'?find(o.actual):null;
 if(activeActual&&!timeSeriesMeasurement(activeActual.column))fail('Choose a numeric or date/time column for actual timestamps.');
 return {series,groups:o.groups.map(find),facets:o.facets.map(find),stamps:o.clock==='stamp'?o.stamp.map(find):[],actual:activeActual,
  label:o.labelMode==='column'?find(o.labelColumn):null,condition:o.condition?find(o.condition.columnId):null};
}

const rawTime=(value,type)=>type==='date'?value*DAY_MS:value;
export const timeSeriesValue=(value,type)=>value===null?'':type==='date'?new Date(value*DAY_MS).toISOString().split('T')[0]:
 type==='datetime'?new Date(value).toISOString():type==='time'?new Date(value).toISOString().slice(11,23):String(value);
const groupKey=values=>JSON.stringify(values);
const inRanges=(ranges,row)=>ranges.some(([start,end])=>row>=start&&row<=end);
const groupLabel=values=>values.map(value=>value??'(Missing)').join(' / ');
const ops={eq:(a,b)=>a===b,ne:(a,b)=>a!==b,lt:(a,b)=>a!==null&&a<b,le:(a,b)=>a!==null&&a<=b,
 gt:(a,b)=>a!==null&&a>b,ge:(a,b)=>a!==null&&a>=b,missing:a=>a===null,present:a=>a!==null};
const timeValid=(value,type)=>['date','time','datetime','duration'].includes(type)?isTemporalValue(value,type):finite(value);
const tickLabel=(value,column)=>value===null?null:timeSeriesValue(value,column.type);
function setProduct(levels){
 let combinations=[[]];
 for(const level of levels){
  if(combinations.length*level.size>144)fail('Narrow the grouping or panel selections to show up to 144 combinations.');
  combinations=combinations.flatMap(values=>[...level].map(value=>[...values,value]));
 }
 return combinations;
}

function readCondition(column,condition){
 if(!column||['missing','present'].includes(condition.operator))return null;
 const {value}=condition;
 try{
  if(column.type==='date')return parseIsoDate(value);
  if(column.type==='time')return parseIsoTime(value);
  if(column.type==='datetime')return parseIsoDatetime(value);
  if(column.type==='boolean'){
   if(value!=='true'&&value!=='false')fail('Enter true or false for the row condition.');
   return value==='true';
  }
  if(timeSeriesMeasurement(column)){
   if(!value.trim()||!finite(Number(value)))fail('Enter a numeric row condition.');
   return Number(value);
  }
  return value;
 }catch{fail('Enter a row condition in the selected column’s format.');}
}

export async function computeTimeSeries(dataset,request,{signal,onProgress}={}){
 const o=request.options,c=timeSeriesColumns(dataset,request),reader=datasetReader(dataset);
 const from=request.selection?.start??0,to=request.selection?.end??reader.rowCount;
 if((to-from)*c.series.length*(o.facetMode==='individual'?Math.max(1,c.facets.length):1)>500000)fail('Select up to 500,000 row and measurement combinations.');
 const ranges=imrRowRanges(o.rows);
 if(ranges.some(([,end])=>end>reader.rowCount))fail('A row number exceeds the source worksheet.');
 const checkpoint=async()=>{await yieldToEventLoop();if(signal?.aborted)throw new DataError('ABORTED','Time series calculation cancelled.');};
 const validators=c.series.map(({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
 const origin=c.series.map(({column})=>o.clock==='calendar'?calendarOrigin(o.starts[column.id]??o.start):0);
 const levels=c.groups.map(()=>new Set()),facetLevels=c.facets.map(()=>new Set()),groups=new Map(),facets=new Map(),traceMap=new Map(),previousGroups=new Map();
 const conditionValue=readCondition(c.condition?.column,o.condition);
 let position=0,included=0,missingTimes=0,excluded=0;
 const valuesFor=(columns,row)=>columns.map(({index,column})=>tickLabel(reader.value(row,index),column));
 const chronological=c.actual&&o.order==='time'?[]:null;
 if(chronological){
  for(let row=from;row<to;row++){
   if((row-from)%2048===0)await checkpoint();
   const timestamp=reader.value(row,c.actual.index);
   chronological.push({row,time:timeValid(timestamp,c.actual.column.type)?timestamp:Infinity});
  }
  chronological.sort((a,b)=>a.time-b.time||a.row-b.row);
 }
 for(let offset=0;offset<to-from;offset++){
  if(offset%2048===0){onProgress?.(offset,to-from);await checkpoint();}
  const row=chronological?.[offset].row??from+offset;
  const at=row+1;
  const group=valuesFor(c.groups,row),facet=valuesFor(c.facets,row);
  const hit=inRanges(ranges,at)||Boolean(c.condition&&ops[o.condition.operator](reader.value(row,c.condition.index),conditionValue));
  const keep=(o.rowMode==='all'||(o.rowMode==='include'?hit:!hit))&&(o.missingGroups==='include'||![...group,...facet].includes(null));
  if(!keep){excluded++;if(!o.leaveGaps)continue;}
  const ordinal=position++;
  const actual=c.actual?reader.value(row,c.actual.index):null;
  const stamps=valuesFor(c.stamps,row);
  if(c.actual&&!timeValid(actual,c.actual.column.type)){if(keep)missingTimes++;continue;}
  const groupId=groupKey(group),groupName=groupLabel(group);
  const facetEntries=o.facetMode==='individual'&&facet.length?facet.map((value,i)=>[i,value]):[facet];
  if(keep){
   groups.set(groupId,groupName);group.forEach((value,i)=>levels[i].add(value));
   facet.forEach((value,i)=>facetLevels[i].add(value));
  }
  for(const [facetIndex,entry] of facetEntries.entries()){
   const facetId=groupKey(entry);
   const facetName=o.facetMode==='individual'&&facet.length?c.facets[entry[0]].column.name+' = '+groupLabel([entry[1]]):groupLabel(entry);
   if(keep)facets.set(facetId,facetName);
   const previous=previousGroups.get(facetId);
   const generation=previous?(previous.group===groupId?previous.generation:previous.generation+1):0;
   previousGroups.set(facetId,{group:groupId,generation});
   for(const [index,{column,index:col}] of c.series.entries()){
    const observed=reader.value(row,col);
    const y=keep&&timeValid(observed,column.type)&&validators[index](observed).state==='valid'?observed:null;
    const x=o.clock==='calendar'?calendarPosition(origin[index],o.unit,ordinal*o.step):c.actual?rawTime(actual,c.actual.column.type):
      o.clock==='stamp'?1+ordinal*o.stampStep:o.indexStart+ordinal*o.step;
    if(!finite(x)||['index','stamp'].includes(o.clock)&&!Number.isSafeInteger(x))fail('The observation index exceeds the supported range.');
    const segment=o.stream==='stages'&&c.groups.length?generation:0;
    const key=JSON.stringify([index,facetId,groupId]);
    let trace=traceMap.get(key);
    if(!trace){
     if(traceMap.size>=288)fail('Narrow the selected series or groups to display up to 288 traces.');
     trace={key,index,facetId,facetName,groupId,groupName,points:[]};traceMap.set(key,trace);
    }
    const label=c.label?valuesFor([c.label],row)[0]:null;
    trace.points.push({row:at,x,y,stamps,label,segment,...(o.clock==='actual'?{}:{position:ordinal+1})});
    if(y!==null&&facetIndex===0)included++;
   }
  }
 }
 if(o.emptyGroups){
  for(const g of setProduct(levels))groups.set(groupKey(g),groupLabel(g));
  if(o.facetMode==='combined')for(const f of setProduct(facetLevels))facets.set(groupKey(f),groupLabel(f));
 }
 const panelCount=facets.size*(o.layout==='overlay'?1:c.series.length);
 if(panelCount>72)fail('Narrow the panel columns or measurements to show up to 72 panels.');
 const traces=[];
 for(const trace of traceMap.values()){
  if(!trace.points.some(point=>point.y!==null))continue;
  if(o.lowess!==null){
   trace.smooth=[];
   const segments=new Map();
   for(const point of trace.points){
    if(point.y===null)continue;
    if(!segments.has(point.segment))segments.set(point.segment,{x:[],y:[]});
    const series=segments.get(point.segment);series.x.push(point.x);series.y.push(point.y);
   }
   let work=0;
   for(const segment of segments.values()){
    if(segment.x.length<3)continue;
    const [fit]=await fitScatterSmooth(segment,null,{method:'lowess',span:o.lowess},async()=>{if(++work%12===0||signal?.aborted)await checkpoint();});
    if(fit?.ok)trace.smooth.push({x:fit.x,y:fit.y});
   }
  }
  traces.push(trace);
 }
 const type=c.actual?.column.type;
 const timeType=o.clock==='calendar'||type==='date'||type==='datetime'?'date':type??'index';
 return {schemaVersion:1,request,observations:{included,excluded,missingTimes},result:{
  series:c.series.map(({column})=>({id:column.id,name:column.name,type:column.type,unit:column.unit??''})),
  groupNames:c.groups.map(({column})=>column.name),facetNames:c.facets.map(({column})=>column.name),
  stampNames:c.stamps.map(({column})=>column.name),timeName:c.actual?.column.name??(c.stamps.length?c.stamps.map(({column})=>column.name).join(' / '):o.clock==='index'?'Observation':'Time'),
  timeType,groups:[...groups],facets:[...facets],traces},
  warnings:[...(missingTimes?['TIME_SERIES_MISSING_TIME']:[]),...(o.scale==='percent'&&traces.some(t=>t.points.find(p=>p.y!==null)?.y===0)?['TIME_SERIES_ZERO_BASE']:[]),...(o.scale==='log'&&traces.some(t=>t.points.some(p=>p.y!==null&&p.y<=0))?['TIME_SERIES_NONPOSITIVE']:[])]};
}
