import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {gaussianDensity} from './density-kernel.mjs';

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
 widthMode:'maximum',smoothing:1,scope:'available',symbol:'circle',layoutMode:'combined',trimDensity:false,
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
 const {raincloud={},...box}=input;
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
   checkFields(item,['key',...colors,...Object.keys(RAINCLOUD_GROUP_NUMBERS)],code);
   if(!text(item.key)||seen.has(item.key)||colors.some(key=>item[key]!==undefined&&!/^#[a-f0-9]{6}$/i.test(item[key])))
    invalid('Choose valid group colors.');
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
 return {...options,raincloud:settings};
}

export const raincloudSeries=item=>item.secondary?.key??'';
const sampleLimit=180;

export function raincloudSubjectColumn(dataset,request){
 const id=request.options.raincloud.subjectColumnId;
 const index=dataset.columns.findIndex(column=>column.id===id);
 if(id&&index<0)invalid('The Subject ID column is unavailable in this worksheet.');
 return index;
}

export async function computeRaincloud(dataset,request,control){
 const {options}=request,{raincloud:settings}=options;
 const paired=raincloudIndividual(settings);
 const idIndex=raincloudSubjectColumn(dataset,request);
 const prepare=async ({records,reader,checkpoint,excluded})=>{
  const subjects=new Map(),stages=options.layout==='columns'?[...options.columnIds]:[...options.groupKeys];
  let missingId=0,visits=0;
  for(const entry of records.values()){
   if(!entry.values.length)continue;
   if(!stages.includes(entry.primary.key))stages.push(entry.primary.key);
   if(!paired)continue;
   for(const [index,row] of entry.rows.entries()){
    if(++visits%2048===0)await checkpoint();
    const id=options.layout==='columns'?row+1:reader.value(row,idIndex);
    if(id==null||typeof id==='string'&&!id.trim()){missingId++;continue;}
    const key=JSON.stringify([raincloudSeries(entry),id]);
    if(!subjects.has(key))subjects.set(key,{id:String(id).slice(0,160),group:raincloudSeries(entry),points:new Map()});
    const points=subjects.get(key).points;
    if(points.has(entry.primary.key))invalid('Duplicate Subject ID and condition within a subgroup. Keep one observation per subject and condition.');
    points.set(entry.primary.key,{stage:entry.primary.key,row:row+1,value:entry.values[index]});
   }
  }
  if(!paired)return {stages};
  const complete=new Set(),pathsByGroup=new Map(),counts=new Map();
  for(const [key,{id,group,points}] of subjects){
   const ordered=stages.map(stage=>points.get(stage)??null);
   const full=stages.length>1&&ordered.every(Boolean);
   const count=counts.get(group)??{group,complete:0,incomplete:0};
   if(full){complete.add(key);count.complete++;}else count.incomplete++;
   counts.set(group,count);
   if(points.size>1&&(settings.scope==='available'||full)){
    if(!pathsByGroup.has(group))pathsByGroup.set(group,[]);
    pathsByGroup.get(group).push({id,group,points:ordered});
   }
   if(++visits%2048===0)await checkpoint();
  }
  if(settings.scope==='complete'){
   excluded.incompletePair=0;
   for(const entry of records.values()){
    let kept=0;
    for(const [index,row] of entry.rows.entries()){
     const id=options.layout==='columns'?row+1:reader.value(row,idIndex);
     if(complete.has(JSON.stringify([raincloudSeries(entry),id]))){
      entry.rows[kept]=row;
      entry.values[kept++]=entry.values[index];
     }else excluded.incompletePair++;
     if(++visits%2048===0)await checkpoint();
    }
    entry.rows.length=entry.values.length=kept;
   }
  }
  const limit=Math.min(sampleLimit,Math.max(1,Math.floor(1600/pathsByGroup.size)));
  const paths=[...pathsByGroup.values()].flatMap(items=>Array.from({length:Math.min(limit,items.length)},(_,i)=>
   items[Math.floor(i*items.length/Math.min(limit,items.length))]));
  return {stages,paths,pairing:{missingId,counts:[...counts.values()],drawn:paths.length,
   eligible:[...pathsByGroup.values()].reduce((sum,items)=>sum+items.length,0)}};
 };
 return computeBoxPlot(dataset,request,control,settings.cloud?(values,_,checkpoint)=>
  gaussianDensity(values,settings.smoothing,checkpoint,{bandwidth:settings.bandwidth,pointBudget:512,bandLimit:384,
   ...(settings.trimDensity?{range:[values[0],values.at(-1)]}:{})}):undefined,prepare);
}
