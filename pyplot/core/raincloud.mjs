import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {gaussianDensity} from './density-kernel.mjs';
import {percentile} from './profile-numeric.mjs';

export const RAINCLOUD='raincloud';
export const RAINCLOUD_PRESETS=Object.freeze({
 vertical:'Vertical · Split sides',horizontal:'Horizontal · Overlaid points',compact:'Compact',
 means:'Pre/Post · Connect group means',paired:'Pre/Post · Connect observations',
});
const defaults={
 orientation:'vertical',cloudSide:'positive',pointSide:'negative',cloudArrangement:'overlay',cloudWidth:.34,
 boxWidth:.105,pointSpread:.14,gap:.055,boxOffset:0,cloudOffset:0,pointOffset:0,cloudOpacity:.44,pointOpacity:.65,pointSize:5,
 boxOpacity:.3,boxLineWidth:1.5,cloudLineWidth:1.3,connectorWidth:1.25,connectorOpacity:.28,meanSize:8,meanSymbol:'diamond',
 connectorDash:'solid',connector:'none',location:'mean',summary:'box',rain:'stacked',cloud:true,
 widthMode:'maximum',smoothing:1,scope:'available',symbol:'circle',layoutMode:'combined',trimDensity:false,pointDensity:'auto',connectorDensity:'auto',
};
const presetOptions={
 horizontal:{orientation:'horizontal',pointSide:'center',rain:'jitter',boxOpacity:0},
 compact:{rain:'hidden',summary:'median'},
 means:{cloudSide:'outward',pointSide:'outward',connector:'summary',rain:'jitter',connectorOpacity:.9,trimDensity:true},
 paired:{cloudSide:'outward',pointSide:'inward',connector:'individual',rain:'jitter',trimDensity:true},
};
export const raincloudPreset=preset=>({...defaults,...presetOptions[preset],preset});
const choices={
 orientation:['vertical','horizontal'],cloudSide:['positive','negative','outward','inward'],
 pointSide:['positive','negative','outward','inward','center'],
 cloudArrangement:['overlay','separate'],connector:['none','summary','individual','both'],
 location:['mean','median'],summary:['box','median','mean','hidden'],
 rain:['stacked','jitter','swarm','outliers','hidden'],symbol:['circle','diamond','square','cross'],
 meanSymbol:['circle','diamond','square','cross'],
 connectorDash:['solid','dash','dot','dashdot'],widthMode:['maximum','area','sample-size'],
 scope:['available','complete'],layoutMode:['combined','grid','single'],
 pointDensity:['auto','light','full'],connectorDensity:['auto','light','full'],
};
const limits={cloudWidth:[.05,.75],boxWidth:[.02,.4],pointSpread:[0,.45],gap:[0,.3],
 boxOffset:[-.45,.45],cloudOffset:[-.45,.45],pointOffset:[-.45,.45],cloudOpacity:[0,1],
 pointOpacity:[0,1],pointSize:[1,20],boxOpacity:[0,1],boxLineWidth:[.5,8],cloudLineWidth:[0,8],
 connectorWidth:[.5,8],connectorOpacity:[0,1],whiskerWidth:[.5,8],medianWidth:[.5,8],meanSize:[1,20],
 smoothing:[.25,4],bandwidth:[Number.MIN_VALUE,Number.MAX_VALUE]};
const colors=['cloudColor','boxColor','pointColor','connectorColor','whiskerColor','medianColor','meanColor'];
export const RAINCLOUD_GROUP_NUMBERS=Object.freeze(Object.fromEntries(
 ['cloudWidth','cloudOpacity','cloudLineWidth','boxWidth','boxOpacity','boxLineWidth','pointOpacity','pointSize',
  'connectorWidth','connectorOpacity'].map(key=>[key,limits[key]])));
const code='INVALID_STATISTICAL_REQUEST';
const invalid=message=>{throw new DataError(code,message);};
const text=value=>typeof value==='string'&&value.length>0&&value.length<=4096;
export const raincloudIndividual=settings=>settings.connector==='individual'||settings.connector==='both'||settings.scope==='complete';

export function normalizeRaincloudOptions(input,firstColumn){
 if(!input||typeof input!=='object'||Array.isArray(input))invalid('Choose valid Raincloud Plot settings.');
 const {raincloud={},raincloudRead,...box}=input;
 if(raincloudRead!==undefined){
  checkFields(raincloudRead,['kind','query'],code);
  if(!['full','subjects'].includes(raincloudRead.kind)||
     (raincloudRead.kind==='subjects'?typeof raincloudRead.query!=='string'||!raincloudRead.query.trim()||raincloudRead.query.length>160:raincloudRead.query!==undefined))
   invalid('Choose a valid Raincloud data export or subject search.');
 }
 checkFields(raincloud,['preset','subjectColumnId','selectedGroup','groupColors','meanMarker','cloud','trimDensity',...Object.keys(choices),...Object.keys(limits),...colors],code);
 const preset=raincloud.preset??'vertical';
 if(!Object.hasOwn(RAINCLOUD_PRESETS,preset))invalid('Choose a Raincloud Plot preset.');
 const settings={...raincloudPreset(preset),meanMarker:true,...raincloud};
 for(const [key,values] of Object.entries(choices))if(!values.includes(settings[key]))invalid('Choose a supported '+key+' setting.');
 for(const [key,[min,max]] of Object.entries(limits)){
  const value=settings[key];
  if(['bandwidth','whiskerWidth','medianWidth'].includes(key)&&value===undefined)continue;
  if(!Number.isFinite(value)||value<min||value>max)invalid('Enter a valid '+key+' setting.');
 }
 for(const key of colors)if(settings[key]!==undefined&&!/^#[a-f0-9]{6}$/i.test(settings[key]))invalid('Enter a six-digit color.');
 if([settings.cloud,settings.meanMarker,settings.trimDensity].some(value=>typeof value!=='boolean'))invalid('Choose valid layer visibility settings.');
 if(settings.selectedGroup!==undefined&&!text(settings.selectedGroup))invalid('Choose a valid group.');
 if(settings.groupColors!==undefined){
  if(!Array.isArray(settings.groupColors)||settings.groupColors.length>500)invalid('Choose valid group colors.');
  const seen=new Set();
  for(const item of settings.groupColors){
   checkFields(item,['key','range',...colors,...Object.keys(RAINCLOUD_GROUP_NUMBERS)],code);
   if(!text(item.key)||seen.has(item.key)||colors.some(key=>item[key]!==undefined&&!/^#[a-f0-9]{6}$/i.test(item[key])))
    invalid('Choose valid group colors.');
   if(item.range!==undefined&&(!Array.isArray(item.range)||item.range.length!==2||
    item.range.some(v=>v!==null&&!Number.isFinite(v))||!item.range.some(Number.isFinite)||
    item.range.every(Number.isFinite)&&item.range[0]>=item.range[1]))invalid('Choose valid group measurement bounds.');
   for(const [key,[min,max]] of Object.entries(RAINCLOUD_GROUP_NUMBERS)){
    const value=item[key];
    if(value!==undefined&&(!Number.isFinite(value)||value<min||value>max))invalid('Choose valid group appearance settings.');
   }
   seen.add(item.key);
  }
 }
 const options=normalizeBoxPlotOptions({...box,orientation:settings.orientation,groupedAxis:false,
  points:settings.rain==='hidden'?'hidden':settings.rain==='outliers'?'outliers':'inside'},firstColumn);
 if(settings.subjectColumnId!==undefined&&(!text(settings.subjectColumnId)||options.layout!=='category'||
  [options.categoryColumnId,options.subgroupColumnId,firstColumn].includes(settings.subjectColumnId)))
  invalid('Choose a separate Subject ID column for long-format observations.');
 if(!options.listGroups&&raincloudIndividual(settings)&&options.layout==='category'&&!settings.subjectColumnId)
  invalid('Select a Subject ID column to connect observations or restrict summaries to complete pairs.');
 return {...options,raincloud:settings,...(raincloudRead?{raincloudRead}:{})};
}

export const raincloudSeries=item=>item.secondary?.key??'';
export function raincloudGroups(data){
 const s=data.request.options.raincloud;
 const compare=s.scope==='complete'||s.connector!=='none';
 return [...new Map(data.result.boxes.map(item=>[
  item.secondary?.key??(compare?'comparison':item.primary.key),item.secondary?.label??(compare?'All observations':item.primary.label),
 ]))];
}
export const RAINCLOUD_CSV_HEADER='Condition,Subgroup,Subject,Source row,Measurement,Displayed as\r\n';
const csvCell=value=>{
 if(typeof value==='number')return Number.isFinite(value)?String(value):'';
 const label=String(value??'');
 return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(label)?"'":'')+label.replaceAll('"','""')+'"';
};
export const raincloudCsvRow=(stage,group,id,row,value,role='')=>
 [stage,group,id,row,value,role].map(csvCell).join(',')+'\r\n';
const budget=(setting,count,groups,small,normal,large,total)=>
 Math.max(1,Math.min(setting==='light'?small:setting==='full'?large:count>normal*2?Math.ceil(normal/2):normal,
 Math.floor(total/Math.max(1,groups))));

export function raincloudSubjectColumn(dataset,request){
 const id=request.options.raincloud.subjectColumnId;
 const index=dataset.columns.findIndex(column=>column.id===id);
 if(id&&index<0)invalid('The Subject ID column is unavailable in this worksheet.');
 return index;
}

export async function computeRaincloud(dataset,request,control){
 const {options}=request,{raincloud:settings}=options;
 const paired=raincloudIndividual(settings)||Boolean(settings.subjectColumnId)||options.layout==='columns'&&options.columnIds.length>1;
 const read=options.raincloudRead;
 const idIndex=raincloudSubjectColumn(dataset,request);
 const prepare=async ({records,reader,checkpoint,excluded})=>{
  const subjects=new Map(),stages=options.layout==='columns'?[...options.columnIds]:[...options.groupKeys];
  const labels=new Map(),groupLabels=new Map(),changes=new Map(),matches=[];
  const idAt=row=>options.layout==='columns'?row+1:idIndex<0?null:reader.value(row,idIndex);
  const query=read?.query?.trim().toLowerCase();
  let missingId=0,visits=0;
  for(const entry of records.values()){
   if(!entry.values.length)continue;
   labels.set(entry.primary.key,entry.primary.label);groupLabels.set(raincloudSeries(entry),entry.secondary?.label??'');
   if(!stages.includes(entry.primary.key))stages.push(entry.primary.key);
   if(!paired)continue;
   for(const [index,row] of entry.rows.entries()){
    if(++visits%2048===0)await checkpoint();
    const id=idAt(row);
    if(id==null||typeof id==='string'&&!id.trim()){missingId++;continue;}
    const key=JSON.stringify([raincloudSeries(entry),id]);
    if(!subjects.has(key))subjects.set(key,{id:String(id),group:raincloudSeries(entry),points:new Map()});
    const points=subjects.get(key).points;
    if(points.has(entry.primary.key))invalid('Duplicate Subject ID and condition within a subgroup. Keep one observation per subject and condition.');
    points.set(entry.primary.key,{stage:entry.primary.key,row:row+1,value:entry.values[index]});
   }
  }
  const complete=new Set(),pathsByGroup=new Map(),counts=new Map();
  for(const [key,{id,group,points}] of subjects){
   const ordered=stages.map(stage=>points.get(stage)??null);
   const full=stages.length>1&&ordered.every(Boolean);
   const count=counts.get(group)??{group,complete:0,incomplete:0};
   if(full){complete.add(key);count.complete++;}else count.incomplete++;
   counts.set(group,count);
   if(settings.scope==='available'||full){
    if(query&&matches.length<50&&id.toLowerCase().includes(query))matches.push({id,group,points:ordered});
    if(!read&&points.size>1){
     if(!pathsByGroup.has(group))pathsByGroup.set(group,[]);
     pathsByGroup.get(group).push({id,group,points:ordered});
     let intervals=changes.get(group);
     if(!intervals){intervals=stages.slice(1).map(()=>[]);changes.set(group,intervals);}
     for(let i=1;i<ordered.length;i++)if(ordered[i-1]&&ordered[i]){
      const change=ordered[i].value-ordered[i-1].value;
      if(Number.isFinite(change))intervals[i-1].push(change);
     }
    }
   }
   if(++visits%2048===0)await checkpoint();
  }
  if(settings.scope==='complete'){
   excluded.incompletePair=0;
   for(const entry of records.values()){
    let kept=0;
    for(const [index,row] of entry.rows.entries()){
     const id=idAt(row);
     if(complete.has(JSON.stringify([raincloudSeries(entry),id]))){
      entry.rows[kept]=row;
      entry.values[kept++]=entry.values[index];
     }else excluded.incompletePair++;
     if(++visits%2048===0)await checkpoint();
    }
    entry.rows.length=entry.values.length=kept;
   }
  }
  if(read?.kind==='subjects')return {matches,stages,labels:[...labels],groupLabels:[...groupLabels]};
  if(read?.kind==='full'){
   const parts=[RAINCLOUD_CSV_HEADER];let chunk='';
   for(const entry of records.values())for(const [index,row] of entry.rows.entries()){
    chunk+=raincloudCsvRow(entry.primary.label,entry.secondary?.label,idAt(row),row+1,entry.values[index]);
    if(++visits%2048===0){parts.push(chunk);chunk='';await checkpoint();}
   }
   return {csv:[...parts,chunk]};
  }
  if(!paired)return {stages};
  const changeSummary=[];
  for(const [group,intervals] of changes)for(const [index,values] of intervals.entries()){
   if(!values.length)continue;
   await checkpoint();
   const sorted=Float64Array.from(values).sort();
   let mean=0;
   for(const [i,value] of sorted.entries()){
    mean=mean*(i/(i+1))+value/(i+1);
    if(++visits%2048===0)await checkpoint();
   }
   changeSummary.push({group,from:stages[index],to:stages[index+1],n:values.length,mean,median:percentile(sorted,.5)});
  }
  const paths=['individual','both'].includes(settings.connector)?[...pathsByGroup.values()].flatMap(items=>{
   const limit=Math.min(items.length,budget(settings.connectorDensity,items.length,pathsByGroup.size,45,180,420,1600));
   return Array.from({length:limit},(_,i)=>items[Math.floor(i*items.length/limit)]);
  }):[];
  return {stages,paths,labels:[...labels],groupLabels:[...groupLabels],changeSummary,
   pairing:{missingId,counts:[...counts.values()],drawn:paths.length,
   eligible:[...pathsByGroup.values()].reduce((sum,items)=>sum+items.length,0)}};
 };
 return computeBoxPlot(dataset,request,{...control,recordOnly:Boolean(read),
  markSubject:(row,reader)=>options.layout==='columns'?row+1:idIndex<0?'':reader.value(row,idIndex),
  pointLimit:(count,groups)=>budget(settings.pointDensity,count,groups,60,240,500,6000)},!read&&settings.cloud?(values,_,checkpoint)=>
  gaussianDensity(values,settings.smoothing,checkpoint,{bandwidth:settings.bandwidth,pointBudget:512,bandLimit:384,
   ...(settings.trimDensity?{range:[values[0],values.at(-1)]}:{})}):undefined,prepare);
}
