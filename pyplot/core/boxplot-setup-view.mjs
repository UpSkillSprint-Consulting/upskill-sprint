import {worksheetSummary} from './worksheet-words.mjs';
import {BOX_VIOLIN} from './boxviolin.mjs';
import {BOX_HISTOGRAM,BOX_HISTOGRAM_NAME} from './box-histogram.mjs';
import {HISTOGRAM_FIT_CHOICES} from './histogram-distribution-fit.mjs';
import {HISTOGRAM_SCALES} from './histogram-scale.mjs';
import {RAINCLOUD} from './raincloud.mjs';
import {createRaincloudControls} from './raincloud-controls.mjs';
import {VIOLIN_PLOT} from './violin-plot.mjs';
import {DENSITY_PLOT} from './density-plot.mjs';
import {DISTRIBUTION_PLOTS,isDistributionPlot} from './distribution-plot.mjs';
import {createDistributionSetupControls} from './distribution-setup-controls.mjs';
import {BOX_PLOT,MAX_BOX_GROUPS,MAX_BOX_SUBGROUPS,MAX_BOX_GROUPING_COLUMNS} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export function createBoxPlotSetup({document,api,onResult,method=BOX_PLOT}){
 const violin=method===VIOLIN_PLOT,combined=method===BOX_VIOLIN,densityPlot=method===DENSITY_PLOT,raincloud=method===RAINCLOUD;
 const distribution=isDistributionPlot(method),simple=densityPlot||distribution;
 const boxHistogram=method===BOX_HISTOGRAM;
 const density=violin||combined,name=boxHistogram?BOX_HISTOGRAM_NAME:distribution?DISTRIBUTION_PLOTS[method]:densityPlot?'Density Plot':raincloud?'Raincloud Plot':combined?'BoxViolin':violin?'Violin Plot':'Box Plot';
 const root=document.getElementById('pp-'+method);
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
 const order=raincloud?element('fieldset'):null;
 if(order){
  order.append(element('legend','Select and order categories'),element('div'));
  const categoryOrder=element('select');categoryOrder.setAttribute('aria-label','Category to reorder');order.append(categoryOrder);
  for(const [label,step] of [['Move category earlier',-1],['Move category later',1]]){
   const move=element('button',label);move.type='button';
   move.addEventListener('click',()=>{
    const options=[...groups.options],i=options.findIndex(option=>option.value===categoryOrder.value);
    if(i<0||!options[i+step])return;
    if(step<0)options[i+step].before(options[i]);else options[i+step].after(options[i]);
    syncCategoryOrder();
   });
   order.append(move);
  }
  form.append(order);
 }
 function syncCategoryOrder(){
  if(!order)return;
  order.hidden=layout.value!=='category'||!groups.options.length;
  const checkboxes=order.querySelector('div'),options=[...groups.options];
  if(options.length!==checkboxes.children.length||options.some((option,index)=>option.value!==checkboxes.children[index]?.dataset.key)){
   checkboxes.replaceChildren(...options.map(option=>{
    const label=element('label',option.textContent+' '),input=element('input');input.type='checkbox';
    label.dataset.key=option.value;input.checked=option.selected;
    input.addEventListener('change',()=>{
     option.selected=input.checked;
     groups.dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));
    });
    label.prepend(input);return label;
   }));
  }
  for(const [index,option] of options.entries()){
   const input=checkboxes.children[index].firstElementChild;
   input.checked=option.selected;input.disabled=Boolean(task)||Boolean(discovery);
  }
  const select=order.querySelector('select'),current=select.value;
  populate(select,[...groups.selectedOptions].map(option=>[option.value,option.textContent]));
  if([...select.options].some(option=>option.value===current))select.value=current;
 }
 const violinOptions=combined?element('fieldset'):form;
 if(combined){violinOptions.append(element('legend','Violin panel'));form.append(violinOptions);}
 const arrangement=density?field('Violin arrangement','',[['side-by-side','Side by side'],['split','Split halves (two groups)']],violinOptions):null;
 const splitLeft=arrangement?field('First split group (left or bottom)','',[],violinOptions):null;
 const splitNote=arrangement?element('p','Select exactly two measurements, categories, or subgroup levels to split.'):null;
 if(splitNote)violinOptions.append(splitNote);
 const smoothing=density||densityPlot?field('Smoothing multiplier','number',null,violinOptions):null;
 const showQuartiles=density?field('Show quartile markers','checkbox',null,violinOptions):null;
 const violinPoints=combined?field('Violin observation points','',[['hidden','Hide all observations'],['inside','Inside the violins'],['outside','Beside the violins'],['outliers','Outliers only']],violinOptions):null;
 const quartileDisplay=combined?field('Violin summary marks','',[['quartiles','Quartiles and median'],['median','Median only'],['hidden','Hide summary marks']],violinOptions):null;
 const violinWidth=combined?field('Violin width scaling','',[['maximum','Equal maximum width'],['area','Equal area'],['sample-size','Scale by sample size']],violinOptions):null;
 if(smoothing)Object.assign(smoothing,{min:.25,max:4,step:'any',value:1,required:densityPlot});
 if(density)showQuartiles.checked=true;
 if(combined)showQuartiles.parentElement.hidden=true;
 const summaryMode=field('Box summary','',[['quartiles','Quartiles'],['mean-sd','Mean ± 3 SD']]);
 const points=field(combined?'Box observation points':'Observation points','',[['outliers','Outliers only'],['inside','Over the boxes'],['outside','Beside the boxes'],['hidden','Hide all observations']]);
 const connect=field('Connect means by subgroup','checkbox');
 const orientation=field('Orientation','',[['vertical','Vertical'],['horizontal','Horizontal']]);
 if(boxHistogram)orientation.value='horizontal';
 const histogramOptions=boxHistogram?element('fieldset'):null;
 let histogramBins,histogramScale,histogramDisplay,histogramFit,histogramTitle,boxShare;
 if(histogramOptions){
  histogramOptions.append(element('legend','Histogram panel'));form.append(histogramOptions);
  histogramBins=field('Histogram bins','number',null,histogramOptions);
  Object.assign(histogramBins,{min:1,max:80,step:1,placeholder:'Automatic'});
  histogramScale=field('Histogram scale','',HISTOGRAM_SCALES,histogramOptions);
  histogramDisplay=field('Bar arrangement','',[['overlay','Overlay'],['side-by-side','Side by side']],histogramOptions);
  histogramFit=field('Distribution fit','',HISTOGRAM_FIT_CHOICES.map(([value,label])=>[value,value==='none'?'No fit':label]),histogramOptions);
  histogramTitle=field('Histogram panel title','text',null,histogramOptions);histogramTitle.maxLength=80;
  boxShare=field('Box panel size (%)','number',null,histogramOptions);
  Object.assign(boxShare,{min:15,max:55,step:1,value:24,required:true});
 }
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
 if(raincloud){
  for(const [label,step] of [['Move selected hover field earlier',-1],['Move selected hover field later',1]]){
   const move=element('button',label);move.type='button';
   move.addEventListener('click',()=>{
    const selected=[...hover.selectedOptions],option=step<0?selected[0]:selected.at(-1);
    const target=step<0?option?.previousElementSibling:option?.nextElementSibling;
    if(!target)return;
    if(step<0)target.before(option);else target.after(option);
   });
   detail.append(move);
  }
 }
 if(violin){
  for(const input of [summaryMode,connect,groupedAxis])input.parentElement.hidden=true;
  points.value='hidden';detail.firstElementChild.textContent='Quartiles and point hover';
  variableWidth.parentElement.firstChild.textContent='Scale width by sample size ';
 }
 if(simple){
  for(const input of [summaryMode,points,connect,orientation,groupedAxis])input.parentElement.hidden=true;
  detail.hidden=true;
 }
 const distributionControls=distribution?createDistributionSetupControls({field,form,method}):null;
 const rainControls=raincloud?createRaincloudControls({document,form,field,isGrouped:()=>layout.value==='category'}):null;
 if(raincloud)for(const input of [points,orientation,connect,groupedAxis])input.parentElement.hidden=true;
 const run=element('button','Create '+name),cancel=element('button','Cancel');
 run.type='submit';cancel.type='button';
 const actions=element('div');actions.className='pp-boxplot-actions';actions.append(run,cancel);
 form.append(actions,status);root.append(form);
 let ready=false,dataset=null,editing=null,task=null,discovery=null,legacyWide=false,splitPaths=[];
 const values=input=>[...input.selectedOptions].map(option=>option.value).filter(Boolean);
 const isGrouped=()=>layout.value==='category';
 const usesSubgroupPicker=()=>!simple&&(violin||isGrouped()||!grouping[0].value&&(combined||boxHistogram||raincloud||legacyWide));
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
  const nested=combined&&grouping[0].value&&!isGrouped();
  const options=nested?splitPaths.map(({key,label})=>[key,label]):selected.map(option=>[option.value,option.textContent]);
  if(splitLeft.options.length!==options.length||options.some(([value],index)=>splitLeft.options[index]?.value!==value)){
   populate(splitLeft,options);
   if(options.some(([value])=>value===current))splitLeft.value=current;
  }
  const invalid=split&&options.length!==2;
  splitLeft.parentElement.hidden=!split||invalid;
  splitLeft.disabled=!split||invalid;
  splitNote.hidden=!split;
  splitNote.textContent=nested&&discovery?'Finding ordered subgroup combinations…':
   invalid&&nested?'Split halves require exactly two usable ordered subgroup combinations.':
   invalid?'Select exactly two measurements, categories, or subgroup levels to split.':'Choose the group for the left half (bottom half in horizontal plots).';
  return invalid;
 }
 function update(){
  const grouped=isGrouped();
  syncCategoryOrder();
  const lastColumn=columns.findLastIndex(input=>input.value);
  columns.forEach((input,index)=>{
   const hidden=index>0&&(grouped||index>=Math.max(3,lastColumn+2));
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  });
  grouping.forEach((input,index)=>{
   const hidden=violin||simple||grouped||index>0&&!grouping[index-1].value;
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  });
  groupedAxis.parentElement.hidden=raincloud||violin||simple||grouped||!grouping[0].value||orientation.value!=='vertical';
  groupedAxis.disabled=groupedAxis.parentElement.hidden||Boolean(task);
  const usePicker=usesSubgroupPicker();
  if(rainControls){
   const levels=usePicker&&subgroup.value?subgroupGroups:isGrouped()?groups:null;
   const selected=levels?[...levels.selectedOptions]:columns.map(input=>input.selectedOptions[0]).filter(option=>option?.value);
   rainControls.groups(!levels&&grouping[0].value?splitPaths.map(({key,label})=>[key,label]):
    selected.map(option=>[option.value,option.textContent]));
  }
  for(const input of [category,groups,subgroup,subgroupGroups]){
   const hidden=(input===category||input===groups)?!grouped:!usePicker||input===subgroupGroups&&!subgroup.value;
   input.parentElement.hidden=hidden||raincloud&&input===groups;input.disabled=hidden||Boolean(task);
  }
  const meanMode=summaryMode.value==='mean-sd';
  points.options[0].textContent=meanMode?'Outside ±3 SD only':'Outliers only';
  for(const [input,hide] of [[quartiles,meanMode],[whiskers,meanMode],[factor,meanMode||whiskers.value!=='iqr'],
   [low,meanMode||whiskers.value!=='percentile'],[high,meanMode||whiskers.value!=='percentile']]){
   input.parentElement.hidden=hide;input.disabled=hide;
  }
  const validSelection=(input,max)=>values(input).length>0&&values(input).length<=max;
  const invalidSplit=updateSplit();
  run.disabled=Boolean(rainControls?.update())||invalidSplit||!ready||!dataset||!columns[0].value||Boolean(task)||Boolean(discovery)||
   grouped&&(!category.value||!validSelection(groups,MAX_BOX_GROUPS))||usePicker&&subgroup.value&&!validSelection(subgroupGroups,MAX_BOX_SUBGROUPS);
  cancel.hidden=!task;
  distributionControls?.update();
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
  if(raincloud&&input===groups&&selected.length){
   const byId=new Map([...input.options].map(option=>[option.value,option]));
   input.prepend(...selected.map(key=>byId.get(key)).filter(Boolean));
  }
  const defaults=new Set(selected.length?selected:levels.length<=limit?levels.map(item=>item.key):[]);
  for(const option of input.options)option.selected=defaults.has(option.value);
 }
 function selectionStatus(){
  if(isGrouped()){
   if(!groups.options.length)return 'There are no usable category levels.';
   if(!values(groups).length||values(groups).length>MAX_BOX_GROUPS)return 'Choose 1 to '+MAX_BOX_GROUPS+' category groups.';
  }
  if(subgroup.value){
   if(!subgroupGroups.options.length)return 'There are no usable subgroups in the selected categories.';
   if(!values(subgroupGroups).length||values(subgroupGroups).length>MAX_BOX_SUBGROUPS)return 'Choose 1 to '+MAX_BOX_SUBGROUPS+' subgroups.';
  }
  return '';
 }
 async function discover({selected=[],selectedSubgroups=[],refreshCategories=true}={}){
  discovery?.abort();discovery=null;splitPaths=[];
  if(refreshCategories)groups.replaceChildren();
  subgroupGroups.replaceChildren();syncSubgroupColumn();syncGroupingColumns();
  const grouped=isGrouped();
  const findPaths=!grouped&&grouping[0].value&&(raincloud||combined&&arrangement.value==='split');
  if(!dataset||!columns[0].value||grouped&&!category.value||!grouped&&!findPaths&&(!usesSubgroupPicker()||!subgroup.value)){
   status.textContent=dataset?worksheetSummary(dataset):'Choose a worksheet first.';
   update();return;
  }
  const controller=new AbortController();discovery=controller;update();
  const find=options=>api.statisticalComputation(request({...options,listGroups:true}),{signal:controller.signal});
  try{
   if(findPaths){
    const {result:{subgroups}}=await find(roles());
    if(discovery!==controller)return;
    splitPaths=subgroups;
   }
   if(grouped&&refreshCategories){
    status.textContent='Finding category groups…';
    const {result:{levels}}=await find({layout:'category',categoryColumnId:category.value});
    if(discovery!==controller)return;
    selectLevels(groups,levels,selected,MAX_BOX_GROUPS);
   }
   const groupKeys=values(groups);
   if(usesSubgroupPicker()&&subgroup.value&&(!grouped||groupKeys.length&&groupKeys.length<=MAX_BOX_GROUPS)){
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
  rainControls?.adopt(choices(()=>true));
  status.textContent=next?worksheetSummary(next):'Choose a worksheet first.';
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
   const oldGrouping=options.layout==='columns'&&!legacyWide&&!density&&!boxHistogram&&options.subgroupColumnId?[options.subgroupColumnId]:[];
   syncGroupingColumns(options.groupingColumnIds??oldGrouping);
   if(distribution)distributionControls.load(options);
   else if(densityPlot)smoothing.value=options.smoothing;
   else{
    for(const [input,key] of [[points,'points'],[orientation,'orientation'],[quartiles,'quartiles'],[whiskers,'whiskers'],[factor,'factor']])input.value=options[key];
    [low.value,high.value]=options.percentiles;
   }
   if(raincloud)rainControls.load(options.raincloud);
   if(boxHistogram){
    histogramBins.value=options.histogram.bins??'';histogramScale.value=options.histogram.scale??'count';
    histogramDisplay.value=options.histogram.display;histogramFit.value=options.histogram.fit??'none';
    histogramTitle.value=options.histogram.panelTitle;boxShare.value=options.histogram.boxShare;
   }
   groupedAxis.checked=options.groupedAxis===true;
   summaryMode.value=options.summaryMode??'quartiles';
   if(density){
    const settings=combined?options.violin:options;
    arrangement.value=settings.arrangement;smoothing.value=settings.smoothing;showQuartiles.checked=settings.showQuartiles;
    if(combined){
     violinPoints.value=settings.points;
     quartileDisplay.value=settings.medianOnly?'median':settings.showQuartiles?'quartiles':'hidden';
     violinWidth.value=settings.widthMode??(settings.variableWidth?'sample-size':'maximum');
    }
   }
   connect.checked=options.connectMeans;showN.checked=options.showN;variableWidth.checked=options.variableWidth;
   if(raincloud&&options.hoverColumns?.length){
    const fields=new Map([...hover.options].map(option=>[option.value,option]));
    hover.prepend(...options.hoverColumns.map(id=>fields.get(id)).filter(Boolean));
   }
   for(const option of hover.options)option.selected=options.hoverColumns?.includes(option.value)??false;
   void discover({selected:options.groupKeys,selectedSubgroups:options.subgroupKeys})
    .then(()=>{if(density&&editing?.id===id&&(combined?options.violin:options).splitLeft)
      splitLeft.value=(combined?options.violin:options).splitLeft;});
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
 if(combined)arrangement.addEventListener('change',()=>{
  if(grouping[0].value&&!isGrouped())void discover({refreshCategories:false});
 });
 form.addEventListener('change',update);
 cancel.addEventListener('click',()=>{task?.abort();task=null;status.textContent=name+' cancelled.';update();run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const useStackedAxis=!groupedAxis.disabled&&groupedAxis.checked;
  const controller=new AbortController();task=controller;update();
  status.textContent='Computing '+name+'…';
  try{
   const subgroupKeys=values(subgroupGroups);
   const split=density&&arrangement.value==='split';
   const presentation=density?{arrangement:arrangement.value,smoothing:smoothing.valueAsNumber,showQuartiles:showQuartiles.checked,...(split?{splitLeft:splitLeft.value}:{})}:null;
   const selectedSubgroups=usesSubgroupPicker()&&subgroup.value&&(split||subgroupKeys.length<subgroupGroups.options.length)?{subgroupKeys}:{};
   const groupSettings={...roles(),...(isGrouped()?{groupKeys:values(groups)}:{})};
   const config=request(distribution?{...groupSettings,...distributionControls.capture()}:densityPlot?{...groupSettings,smoothing:smoothing.valueAsNumber}:{...groupSettings,...selectedSubgroups,
    ...(combined?{violin:{...presentation,showQuartiles:quartileDisplay.value==='quartiles',medianOnly:quartileDisplay.value==='median',
      points:violinPoints.value,widthMode:violinWidth.value}}:presentation??{}),
    ...(boxHistogram?{histogram:{bins:histogramBins.value?histogramBins.valueAsNumber:null,
     scale:histogramScale.value,display:histogramDisplay.value,fit:histogramFit.value,
     panelTitle:histogramTitle.value,boxShare:boxShare.valueAsNumber}}:{}),
    summaryMode:summaryMode.value,points:points.value,connectMeans:connect.checked,orientation:orientation.value,
    ...(useStackedAxis?{groupedAxis:true}:{}),quartiles:quartiles.value,whiskers:whiskers.value,
    factor:factor.valueAsNumber,percentiles:[low.valueAsNumber,high.valueAsNumber],showN:showN.checked,
    variableWidth:variableWidth.checked,hoverColumns:values(hover),...(raincloud?{raincloud:rainControls.capture()}:{})});
   const data=await api.statisticalComputation(config,{signal:controller.signal,
    ...(distribution&&config.options.distribution==='auto'?{onProgress(completed,total){
     if(task===controller)status.textContent=completed===0?'Preparing usable measurements…':
       'Comparing distributions · '+(completed-1)+' of '+(total-(method==='distribution-fit-comparison'?2:1))+' candidate fits';
    }}:{})});
   if(task!==controller)return;
   if(!(simple?data.result.groups:data.result.boxes).length){status.textContent='No usable measurements match the selected groups.';return;}
   const title=isGrouped()?columns[0].selectedOptions[0].textContent:dataset.name;
   status.textContent=onResult(data.request,data,name+' · '+title,editing?.id)?name+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;update();}}
 });
 return {root,adopt,open,willSelect(){task?.abort();task=null;discovery?.abort();discovery=null;update();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){editing=null;adopt(null);}
  update();
 }};
}
