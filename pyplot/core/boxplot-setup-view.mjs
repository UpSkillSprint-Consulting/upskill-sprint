import {VIOLIN_PLOT} from './violin-plot.mjs';
import {BOX_PLOT,MAX_BOX_GROUPS,MAX_BOX_SUBGROUPS,MAX_BOX_GROUPING_COLUMNS} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export function createBoxPlotSetup({document,api,onResult,method=BOX_PLOT}){
 const violin=method===VIOLIN_PLOT,name=violin?'Violin Plot':'Box Plot';
 const root=document.getElementById(violin?'pp-violin':'pp-boxplot');
 if(!root)return {adopt(){},show(){},open(){},willSelect(){}};
 const element=(tag,label)=>{const node=document.createElement(tag);if(label)node.textContent=label;return node;};
 const form=element('form'),status=element('p');
 status.setAttribute('role','status');
 function field(label,type,choices,host=form){
  const wrap=element('label',label+' '),input=element(choices?'select':'input');
  wrap.className='pp-field';input.setAttribute('aria-label',label);
  if(choices)populate(input,choices);
  else input.type=type;
  wrap.append(input);host.append(wrap);
  return input;
 }
 function populate(input,choices){
  input.replaceChildren(...choices.map(([value,label])=>new document.defaultView.Option(label,value)));
 }
 const layout=field('Data layout','',[['columns','Groups in separate columns'],['category','Category and value columns']]);
 const columns=Array.from({length:MAX_BOX_GROUPS},(_,index)=>field('Measurement '+(index+1),'',[]));
 const category=field('Category column','',[]),subgroup=field('Subgroup column','',[]);
 const grouping=Array.from({length:MAX_BOX_GROUPING_COLUMNS},(_,i)=>
  field(i===0?'Group by (A)':'Then by ('+String.fromCharCode(65+i)+')','',[]));
 const groups=field('Category groups (choose up to '+MAX_BOX_GROUPS+')','',[]);
 const subgroupGroups=field('Subgroups (choose up to '+MAX_BOX_SUBGROUPS+')','',[]);
 groups.multiple=subgroupGroups.multiple=true;
 groups.size=8;subgroupGroups.size=4;
 const arrangement=violin?field('Violin arrangement','',[['side-by-side','Side by side'],['split','Split halves (two groups)']]):null;
 const splitLeft=arrangement?field('First split group (left or bottom)','',[],form):null;
 const splitNote=arrangement?element('p','Select exactly two measurements, categories, or subgroup levels to split.'):null;
 if(splitNote)form.append(splitNote);
 const smoothing=violin?field('Smoothing multiplier','number'):null;
 const showQuartiles=violin?field('Show quartile markers','checkbox'):null;
 if(violin){Object.assign(smoothing,{min:.25,max:4,step:'any',value:1});showQuartiles.checked=true;}
 const summaryMode=field('Box summary','',[['quartiles','Quartiles'],['mean-sd','Mean ± 3 SD']]);
 const points=field('Observation points','',[['outliers','Outliers only'],['inside','Over the boxes'],['outside','Beside the boxes'],['hidden','Hide all observations']]);
 const connect=field('Connect means by subgroup','checkbox');
 const orientation=field('Orientation','',[['vertical','Vertical'],['horizontal','Horizontal']]);
 const groupedAxis=field('Stacked group labels','checkbox');
 const detail=element('details');detail.append(element('summary','Box statistics and point hover'));form.append(detail);
 const quartiles=field('Quartile method','',[['linear','Linear interpolation (Type 7)'],['inclusive','Median of halves, include median'],['exclusive','Median of halves, exclude median']],detail);
 const whiskers=field('Whiskers','',[['iqr','IQR fences'],['range','Minimum and maximum'],['percentile','Percentiles']],detail);
 const factor=field('IQR multiplier','number',null,detail);
 Object.assign(factor,{min:.01,max:10,step:'any',value:1.5});
 const low=field('Lower percentile','number',null,detail),high=field('Upper percentile','number',null,detail);
 Object.assign(low,{min:0,max:25,value:5});Object.assign(high,{min:75,max:100,value:95});
 const showN=field('Show sample sizes','checkbox',null,detail),variableWidth=field('Size boxes by sample size','checkbox',null,detail);
 const hover=field('Worksheet fields in point hover (up to eight)','',[],detail);
 hover.multiple=true;hover.size=4;
 if(violin){
  for(const input of [summaryMode,connect,groupedAxis])input.parentElement.hidden=true;
  points.value='hidden';detail.firstElementChild.textContent='Quartiles and point hover';
  variableWidth.parentElement.firstChild.textContent='Scale width by sample size ';
 }
 const run=element('button','Create '+name),cancel=element('button','Cancel');
 run.type='submit';cancel.type='button';
 const actions=element('div');actions.className='pp-boxplot-actions';actions.append(run,cancel);
 form.append(actions,status);root.append(form);
 let ready=false,dataset=null,editing=null,task=null,discovery=null,legacyWide=false;
 const values=input=>[...input.selectedOptions].map(option=>option.value).filter(Boolean);
 const isGrouped=()=>layout.value==='category';
 const usesSubgroupPicker=()=>violin||isGrouped()||legacyWide&&!grouping[0].value;
 const groupingIds=()=>grouping.map(input=>input.value).filter(Boolean);
 const measurementIds=()=>(isGrouped()?columns.slice(0,1):columns).map(input=>input.value).filter(Boolean);
 const choices=filter=>(dataset?.columns??[]).filter(filter).map(column=>[column.id,column.name+(column.unit?' ('+column.unit+')':'')]);
 function syncSubgroupColumn(selected=subgroup.value){
  const measurements=new Set(measurementIds());
  const allowed=column=>!measurements.has(column.id)&&(!isGrouped()||column.id!==category.value)&&isHistogramCategory(column);
  populate(subgroup,[['','None'],...choices(allowed)]);
  if([...subgroup.options].some(option=>option.value===selected))subgroup.value=selected;
 }
 function syncGroupingColumns(selected=grouping.map(input=>input.value)){
  const used=new Set(measurementIds());
  for(const [index,input] of grouping.entries()){
   populate(input,[['','None'],...choices(column=>!used.has(column.id)&&isHistogramCategory(column))]);
   const value=selected[index];
   if((index===0||grouping[index-1].value)&&[...input.options].some(option=>option.value===value))input.value=value;
   if(input.value)used.add(input.value);
  }
 }
 function updateSplit(){
  if(!arrangement)return false;
  const split=arrangement.value==='split';
  const chosen=usesSubgroupPicker()&&subgroup.value?subgroupGroups:isGrouped()?groups:null;
  const selected=chosen?[...chosen.selectedOptions]:columns.map(input=>input.selectedOptions[0]).filter(option=>option?.value);
  const current=splitLeft.value;
  const options=selected.map(option=>[option.value,option.textContent]);
  if(splitLeft.options.length!==options.length||options.some(([value],index)=>splitLeft.options[index]?.value!==value)){
   populate(splitLeft,options);
   if(options.some(([value])=>value===current))splitLeft.value=current;
  }
  const nested=Boolean(false);
  const invalid=split&&(options.length!==2||nested);
  splitLeft.parentElement.hidden=!split||invalid;
  splitLeft.disabled=!split||invalid;
  splitNote.hidden=!split;
  splitNote.textContent=nested?'Split halves use one subgroup column. Clear the ordered grouping columns and choose two subgroup levels.':
   invalid?'Select exactly two measurements, categories, or subgroup levels to split.':'Choose the group for the left half (bottom half in horizontal plots).';
  return invalid;
 }
 function update(){
  const grouped=isGrouped();
  const lastColumn=columns.findLastIndex(input=>input.value);
  columns.forEach((input,index)=>{
   const hidden=index>0&&(grouped||index>=Math.max(3,lastColumn+2));
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  });
  grouping.forEach((input,index)=>{
   const hidden=violin||grouped||index>0&&!grouping[index-1].value;
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  });
  groupedAxis.parentElement.hidden=violin||grouped||!grouping[0].value||orientation.value!=='vertical';
  groupedAxis.disabled=groupedAxis.parentElement.hidden||Boolean(task);
  const usePicker=usesSubgroupPicker();
  for(const input of [category,groups,subgroup,subgroupGroups]){
   const hidden=(input===category||input===groups)?!grouped:!usePicker||input===subgroupGroups&&!subgroup.value;
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  }
  const meanMode=summaryMode.value==='mean-sd';
  points.options[0].textContent=meanMode?'Outside ±3 SD only':'Outliers only';
  for(const [input,hide] of [[quartiles,meanMode],[whiskers,meanMode],[factor,meanMode||whiskers.value!=='iqr'],
   [low,meanMode||whiskers.value!=='percentile'],[high,meanMode||whiskers.value!=='percentile']]){
   input.parentElement.hidden=hide;input.disabled=hide;
  }
  const validSelection=(input,max)=>values(input).length>0&&values(input).length<=max;
  const invalidSplit=updateSplit();
  run.disabled=invalidSplit||!ready||!dataset||!columns[0].value||Boolean(task)||Boolean(discovery)||
   grouped&&(!category.value||!validSelection(groups,MAX_BOX_GROUPS))||usePicker&&subgroup.value&&!validSelection(subgroupGroups,MAX_BOX_SUBGROUPS);
  cancel.hidden=!task;
 }
 function request(options){
  return {schemaVersion:1,method,methodVersion:1,selection:editing?.selection??null,
   source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:columns[0].value},options};
 }
 const roles=()=>({layout:layout.value,columnIds:measurementIds(),...(isGrouped()?{categoryColumnId:category.value}:{}),
  ...(usesSubgroupPicker()&&subgroup.value?{subgroupColumnId:subgroup.value}:{}),
  ...(!isGrouped()&&grouping[0].value?{groupingColumnIds:groupingIds()}: {})});
 function selectLevels(input,levels,selected,limit){
  populate(input,levels.map(({key,label})=>[key,label]));
  const defaults=new Set(selected.length?selected:levels.length<=limit?levels.map(item=>item.key):[]);
  for(const option of input.options)option.selected=defaults.has(option.value);
 }
 function selectionStatus(){
  if(isGrouped()){
   if(!groups.options.length)return 'There are no eligible category levels.';
   if(!values(groups).length||values(groups).length>MAX_BOX_GROUPS)return 'Choose 1 to '+MAX_BOX_GROUPS+' category groups.';
  }
  if(subgroup.value){
   if(!subgroupGroups.options.length)return 'There are no eligible subgroups in the selected categories.';
   if(!values(subgroupGroups).length||values(subgroupGroups).length>MAX_BOX_SUBGROUPS)return 'Choose 1 to '+MAX_BOX_SUBGROUPS+' subgroups.';
  }
  return '';
 }
 async function discover({selected=[],selectedSubgroups=[],refreshCategories=true}={}){
  discovery?.abort();discovery=null;
  if(refreshCategories)groups.replaceChildren();
  subgroupGroups.replaceChildren();syncSubgroupColumn();syncGroupingColumns();
  const grouped=isGrouped();
  if(!dataset||!columns[0].value||grouped&&!category.value||!grouped&&(!usesSubgroupPicker()||!subgroup.value)){
   status.textContent=dataset?dataset.name+' · Source version '+dataset.version:'Choose a worksheet first.';
   update();return;
  }
  const controller=new AbortController();discovery=controller;update();
  const find=options=>api.statisticalComputation(request({...options,listGroups:true}),{signal:controller.signal});
  try{
   if(grouped&&refreshCategories){
    status.textContent='Finding category groups…';
    const {result:{levels}}=await find({layout:'category',categoryColumnId:category.value});
    if(discovery!==controller)return;
    selectLevels(groups,levels,selected,MAX_BOX_GROUPS);
   }
   const groupKeys=values(groups);
   if(subgroup.value&&(!grouped||groupKeys.length&&groupKeys.length<=MAX_BOX_GROUPS)){
    status.textContent='Finding subgroups…';
    const {result:{subgroups}}=await find({...roles(),...(grouped?{groupKeys}:{})});
    if(discovery!==controller)return;
    selectLevels(subgroupGroups,subgroups,selectedSubgroups,MAX_BOX_SUBGROUPS);
   }
   status.textContent=selectionStatus();
  }catch(error){if(discovery===controller)status.textContent=error.message;}
  finally{if(discovery===controller){discovery=null;update();}}
 }
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  task?.abort();task=null;discovery?.abort();discovery=null;
  dataset=next;
  for(const input of [...columns,category]){
   const current=input.value;
   populate(input,[['','Choose a column'],...choices(columns.includes(input)?isScatterMeasurement:isHistogramCategory)]);
   if([...input.options].some(option=>option.value===current))input.value=current;
  }
  populate(hover,choices(()=>true));
  status.textContent=next?next.name+' · Source version '+next.version:'Choose a worksheet first.';
  void discover();
 }
 function open(source,previous,id){
  if(source)adopt(source);
  editing=previous?{id,selection:previous.selection}:null;
  legacyWide=previous?.options.layout==='columns'&&Boolean(previous.options.subgroupKeys?.length);
  run.textContent=(editing?'Update ':'Create ')+name;
  if(previous){
   const options=previous.options;
   layout.value=options.layout;
   columns.forEach((input,i)=>{input.value=options.columnIds[i]??'';});
   category.value=options.categoryColumnId??'';syncSubgroupColumn(options.subgroupColumnId??'');
   const oldGrouping=options.layout==='columns'&&!legacyWide&&options.subgroupColumnId?[options.subgroupColumnId]:[];
   syncGroupingColumns(options.groupingColumnIds??oldGrouping);
   for(const [input,key] of [[points,'points'],[orientation,'orientation'],[quartiles,'quartiles'],[whiskers,'whiskers'],[factor,'factor']])input.value=options[key];
   [low.value,high.value]=options.percentiles;
   groupedAxis.checked=options.groupedAxis===true;
   summaryMode.value=options.summaryMode??'quartiles';
   if(violin){arrangement.value=options.arrangement;smoothing.value=options.smoothing;showQuartiles.checked=options.showQuartiles;}
   connect.checked=options.connectMeans;showN.checked=options.showN;variableWidth.checked=options.variableWidth;
   for(const option of hover.options)option.selected=options.hoverColumns.includes(option.value);
   void discover({selected:options.groupKeys,selectedSubgroups:options.subgroupKeys})
    .then(()=>{if(violin&&editing?.id===id&&options.splitLeft)splitLeft.value=options.splitLeft;});
  }else if(!isGrouped()&&!grouping[0].value){
   syncSubgroupColumn('');
   subgroupGroups.replaceChildren();
  }
  update();
 }
 for(const [i,input] of grouping.entries())input.addEventListener('change',()=>{
  const selected=grouping.map(field=>field.value);
  syncGroupingColumns(input.value?selected:selected.slice(0,i));
  void discover({refreshCategories:false});
 });
 for(const input of [layout,category])input.addEventListener('change',()=>void discover());
 for(const input of columns)input.addEventListener('change',()=>void discover({refreshCategories:!groups.options.length,
  selected:values(groups),selectedSubgroups:values(subgroupGroups)}));
 groups.addEventListener('change',()=>void discover({refreshCategories:false,selectedSubgroups:values(subgroupGroups)}));
 subgroup.addEventListener('change',()=>void discover({refreshCategories:!groups.options.length,selected:values(groups)}));
 subgroupGroups.addEventListener('change',()=>{status.textContent=selectionStatus();});
 form.addEventListener('change',update);
 cancel.addEventListener('click',()=>{task?.abort();task=null;status.textContent=name+' cancelled.';update();run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const useStackedAxis=!groupedAxis.disabled&&groupedAxis.checked;
  const controller=new AbortController();task=controller;update();
  status.textContent='Computing '+name+'…';
  try{
   const subgroupKeys=values(subgroupGroups);
   const split=violin&&arrangement.value==='split';
   const selectedSubgroups=usesSubgroupPicker()&&subgroup.value&&(split||subgroupKeys.length<subgroupGroups.options.length)?{subgroupKeys}:{};
   const config=request({...roles(),...(isGrouped()?{groupKeys:values(groups)}:{}),...selectedSubgroups,
    ...(violin?{arrangement:arrangement.value,smoothing:smoothing.valueAsNumber,showQuartiles:showQuartiles.checked,...(split?{splitLeft:splitLeft.value}:{})}:{}),
    summaryMode:summaryMode.value,points:points.value,connectMeans:connect.checked,orientation:orientation.value,
    ...(useStackedAxis?{groupedAxis:true}:{}),quartiles:quartiles.value,whiskers:whiskers.value,
    factor:factor.valueAsNumber,percentiles:[low.valueAsNumber,high.valueAsNumber],showN:showN.checked,
    variableWidth:variableWidth.checked,hoverColumns:values(hover)});
   const data=await api.statisticalComputation(config,{signal:controller.signal});
   if(task!==controller)return;
   if(!data.result.boxes.length){status.textContent='No eligible measurements match the selected groups.';return;}
   const title=isGrouped()?columns[0].selectedOptions[0].textContent:dataset.name;
   status.textContent=onResult(data.request,data,name+' · '+title,editing?.id)?name+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;update();}}
 });
 return {adopt,open,willSelect(){task?.abort();task=null;discovery?.abort();discovery=null;update();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){editing=null;adopt(null);}
  update();
 }};
}
