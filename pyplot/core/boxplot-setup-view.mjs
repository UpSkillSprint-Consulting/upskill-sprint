import {BOX_PLOT,MAX_BOX_GROUPS} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export function createBoxPlotSetup({document,api,onResult}){
 const root=document.getElementById('pp-boxplot');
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
 const columns=[1,2,3].map(index=>field('Measurement '+index,'',[]));
 const category=field('Category column','',[]),subgroup=field('Subgroup column','',[]);
 const groups=field('Category groups (choose up to three)','',[]);
 groups.multiple=true;groups.size=5;
 const points=field('Observation points','',[['outliers','Outliers only'],['inside','Over the boxes'],['outside','Beside the boxes'],['hidden','Hide all observations']]);
 const connect=field('Connect means by subgroup','checkbox');
 const orientation=field('Orientation','',[['vertical','Vertical'],['horizontal','Horizontal']]);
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
 const run=element('button','Create Box Plot'),cancel=element('button','Cancel');
 run.type='submit';cancel.type='button';
 const actions=element('div');actions.className='pp-boxplot-actions';actions.append(run,cancel);
 form.append(actions,status);root.append(form);
 let ready=false,dataset=null,editing=null,task=null,discovery=null;
 const values=input=>[...input.selectedOptions].map(option=>option.value).filter(Boolean);
 function update(){
  const grouped=layout.value==='category';
  for(const input of [...columns.slice(1),category,subgroup,groups]){
   const hidden=columns.includes(input)?grouped:!grouped;
   input.parentElement.hidden=hidden;input.disabled=hidden||Boolean(task);
  }
  factor.parentElement.hidden=whiskers.value!=='iqr';factor.disabled=factor.parentElement.hidden;
  for(const input of [low,high]){input.parentElement.hidden=whiskers.value!=='percentile';input.disabled=input.parentElement.hidden;}
  run.disabled=!ready||!dataset||!columns[0].value||Boolean(task)||grouped&&(!category.value||Boolean(discovery)||!values(groups).length||values(groups).length>MAX_BOX_GROUPS);
  cancel.hidden=!task;
 }
 function request(options){
  return {schemaVersion:1,method:BOX_PLOT,methodVersion:1,selection:editing?.selection??null,
   source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:columns[0].value},options};
 }
 const groupedRoles=()=>({layout:'category',categoryColumnId:category.value,
  ...(subgroup.value?{subgroupColumnId:subgroup.value}:{})});
 async function discover(selected=[]){
  discovery?.abort();discovery=null;groups.replaceChildren();
  if(!dataset||layout.value!=='category'||!columns[0].value||!category.value){update();return;}
  const controller=new AbortController();discovery=controller;update();
  status.textContent='Finding category groups…';
  try{
   const {result:{levels}}=await api.statisticalComputation(request({...groupedRoles(),listGroups:true}),{signal:controller.signal});
   if(discovery!==controller)return;
   populate(groups,levels.map(({key,label})=>[key,label]));
   const defaults=selected.length?selected:levels.length<=MAX_BOX_GROUPS?levels.map(item=>item.key):[];
   for(const option of groups.options)option.selected=defaults.includes(option.value);
   status.textContent=levels.length?'Choose up to three category groups.':'There are no eligible category levels.';
  }catch(error){if(discovery===controller)status.textContent=error.message;}
  finally{if(discovery===controller){discovery=null;update();}}
 }
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  task?.abort();task=null;discovery?.abort();discovery=null;
  dataset=next;
  const selectable=(next?.columns??[]).map(column=>[column.id,column.name+(column.unit?' ('+column.unit+')':'')]);
  const available=filter=>selectable.filter(([id])=>next.columns.some(column=>column.id===id&&filter(column)));
  for(const input of [...columns,category,subgroup]){
   const current=input.value;
   populate(input,[['','Choose a column'],...available(columns.includes(input)?isScatterMeasurement:isHistogramCategory)]);
   if([...input.options].some(option=>option.value===current))input.value=current;
  }
  populate(hover,selectable);
  status.textContent=next?next.name+' · Source version '+next.version:'Choose a worksheet first.';
  void discover();
 }
 function open(source,previous,id){
  if(source)adopt(source);
  editing=previous?{id,selection:previous.selection}:null;
  run.textContent=editing?'Update Box Plot':'Create Box Plot';
  if(previous){
   const options=previous.options;
   layout.value=options.layout;
   columns.forEach((input,i)=>{input.value=options.columnIds[i]??'';});
   category.value=options.categoryColumnId??'';subgroup.value=options.subgroupColumnId??'';
   for(const [input,key] of [[points,'points'],[orientation,'orientation'],[quartiles,'quartiles'],[whiskers,'whiskers'],[factor,'factor']])input.value=options[key];
   [low.value,high.value]=options.percentiles;
   connect.checked=options.connectMeans;showN.checked=options.showN;variableWidth.checked=options.variableWidth;
   for(const option of hover.options)option.selected=options.hoverColumns.includes(option.value);
   void discover(options.groupKeys);
  }
  update();
 }
 for(const input of [layout,category,columns[0]])input.addEventListener('change',()=>void discover());
 groups.addEventListener('change',()=>{status.textContent='Choose up to three category groups.';});
 form.addEventListener('change',update);
 cancel.addEventListener('click',()=>{task?.abort();task=null;status.textContent='Box Plot cancelled.';update();run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const controller=new AbortController();task=controller;update();
  status.textContent='Computing Box Plot…';
  try{
   const grouped=layout.value==='category';
   const config=request({...(grouped?{...groupedRoles(),groupKeys:values(groups)}:{layout:'columns'}),
    columnIds:(grouped?columns.slice(0,1):columns).map(input=>input.value).filter(Boolean),
    points:points.value,connectMeans:connect.checked,orientation:orientation.value,quartiles:quartiles.value,whiskers:whiskers.value,
    factor:factor.valueAsNumber,percentiles:[low.valueAsNumber,high.valueAsNumber],showN:showN.checked,
    variableWidth:variableWidth.checked,hoverColumns:values(hover)});
   const data=await api.statisticalComputation(config,{signal:controller.signal});
   if(task!==controller)return;
   if(!data.result.boxes.length){status.textContent='No eligible measurements match the selected groups.';return;}
   const title=(grouped?columns[0].selectedOptions[0].textContent:dataset.name)+' Box Plot';
   status.textContent=onResult(data.request,data,'Box Plot · '+title.replace(/ Box Plot$/,''),editing?.id)?'Box Plot opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;update();}}
 });
 return {adopt,open,willSelect(){task?.abort();task=null;discovery?.abort();discovery=null;update();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){editing=null;adopt(null);}
  update();
 }};
}
