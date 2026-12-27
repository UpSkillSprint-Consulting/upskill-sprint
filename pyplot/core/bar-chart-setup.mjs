import {worksheetSummary} from './worksheet-words.mjs';
import {BAR_AGGREGATIONS,BAR_CHART,BAR_MAX_SERIES,BAR_SORTS,barCount} from './bar-chart.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export function createBarChartSetup({document,api,onResult},{method=BAR_CHART,name='Bar Chart'}={}){
 const pareto=method!==BAR_CHART;
 const root=document.getElementById('pp-'+method),form=document.createElement('form');
 const Option=document.defaultView.Option;
 function section(title,...content){
  const group=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent=title;group.append(legend,...content.map(node=>node.closest('label')??node));form.append(group);
 }
 function field(label,type,choices){
  const wrap=document.createElement('label'),input=document.createElement(choices?'select':'input');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),input);form.append(wrap);
  input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([key,name])=>new Option(name,key)));
  else input.type=type;
  return input;
 }
 const layout=field('Data layout','',[['category','Category and value columns'],['columns','Groups in separate columns']]);
 const category=field(pareto?'Separate chart for each group (optional)':'Group by','',[]),thenBy=field(pareto?'Defect category':'Then by','',[]),series=field('Series (optional)','',[]);
 const measurement=field('Value column','',[]),columns=field('Value columns','',[]);
 columns.multiple=true;columns.size=6;
 const aggregation=field('Summarize by','',pareto?[['rows','Count rows'],['sum','Sum nonnegative values']]:BAR_AGGREGATIONS);
 aggregation.value=pareto?'rows':'sum';
 const percentile=field('Percentile (%)','number'),uncertainty=field('Mean error bars','',[
  ['none','None'],['ci','95% confidence interval'],['sd','One standard deviation'],
 ]);
 const sort=field('Category order','',BAR_SORTS),filter=field('Filter categories or series','search');
 const top=field('Top N categories per group','number'),other=field('Combine remaining categories as Other','checkbox');
 const rank=field('Rank categories by','',[]);
 const compare=pareto?{
  enabled:field('Compare Current vs Prior','checkbox'),column:field('Period column','',[]),
  current:field('Current period value','text'),prior:field('Prior period value','text'),
  rank:field('Rank by period','',[['current','Current'],['prior','Prior']]),
 }:null;
 if(compare){compare.current.value='Current';compare.prior.value='Prior';}
 const picker=document.createElement('details'),pickerTitle=document.createElement('summary');
 pickerTitle.textContent=pareto?'Choose categories':'Choose and order categories';picker.append(pickerTitle);form.append(picker);
 const pickerStatus=document.createElement('p'),categoryList=document.createElement('ol');
 categoryList.className='pp-bar-category-list';
 pickerStatus.setAttribute('role','status');
 const pickerButton=(label,run)=>{
  const button=document.createElement('button');button.type='button';button.textContent=label;
  button.addEventListener('click',run);picker.append(button);return button;
 };
 const loadCategories=pickerButton('Load categories',()=>void listCategories());
 const includeAll=pickerButton('Select all categories',()=>{excluded.clear();drawCategories();});
 const excludeAll=pickerButton('Clear category selections',()=>{for(const item of catalog)excluded.add(item.key);drawCategories();});
 const resetOrder=pickerButton('Reset category order',()=>{manual=[];drawCategories();});
 resetOrder.hidden=pareto;
 picker.append(pickerStatus,categoryList);
 section('Data',layout,category,thenBy,series,measurement,columns);
 section('Aggregation',aggregation,percentile,uncertainty);
 section('Categories and ordering',sort,filter,top,other,rank,picker);
 if(compare)section('Current vs Prior',compare.enabled,compare.column,compare.current,compare.prior,compare.rank);
 Object.assign(percentile,{min:0,max:100,step:'any',value:50,required:true});
 Object.assign(top,{min:1,max:100,step:1});filter.maxLength=160;
 const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
 run.type='submit';run.textContent='Create '+name;
 cancel.type='button';cancel.textContent='Cancel calculation';
 status.setAttribute('role','status');form.append(run,cancel,status);root.append(form);
 let dataset,task,editing,ready=false,catalogTask,catalog=[],excluded=new Set(),manual=[],categorySource='';
 const options=(input,list)=>input.replaceChildren(...list.map(([id,label])=>new Option(label,id)));
 function show(input,visible){
  input.parentElement.hidden=!visible;input.disabled=!visible||Boolean(task);
 }
 function sync(){
  const wide=layout.value==='columns',counts=aggregation.value==='rows';
  const rowCount=Array.from(aggregation.options).find(option=>option.value==='rows');
  rowCount.disabled=wide;
  if(wide&&counts)aggregation.value='sum';
  show(category,true);show(thenBy,Boolean(category.value));show(series,!wide);
  show(measurement,!wide&&aggregation.value!=='rows');show(columns,wide);
  if(pareto){
   show(thenBy,!wide);show(series,false);show(sort,false);show(other,false);
   thenBy.required=!wide;
   show(compare.enabled,true);
   for(const input of [compare.column,compare.current,compare.prior,compare.rank]){
    show(input,compare.enabled.checked);
    input.required=compare.enabled.checked;
   }
  }
  show(percentile,aggregation.value==='percentile');show(uncertainty,aggregation.value==='mean');show(other,!pareto&&Boolean(top.value));
  const previous=rank.value;
  const chosen=Array.from(columns.selectedOptions,option=>[option.value,option.textContent]);
  const chosenIds=new Set(chosen.map(([id])=>id));
  const distinctUnits=new Set((dataset?.columns??[]).filter(column=>chosenIds.has(column.id)).map(column=>column.unit??null));
  const requiresColumn=distinctUnits.size>1&&!barCount(aggregation.value);
  options(rank,[['',requiresColumn?'Choose a value column':'Combine selected columns'],...chosen]);
  rank.value=chosen.some(([id])=>id===previous)?previous:'';
  rank.required=requiresColumn;
  show(rank,!pareto&&wide&&(Boolean(top.value)||['ascending','descending'].includes(sort.value)));
  cancel.hidden=!task;run.disabled=!ready||!dataset||Boolean(task||catalogTask);
  const sourceKey=JSON.stringify([dataset?.id,dataset?.version,layout.value,category.value,thenBy.value,...(wide&&!category.value?chosenIds:[])]);
  if(categorySource!==sourceKey){
   categorySource=sourceKey;catalogTask?.abort();catalogTask=null;catalog=[];excluded.clear();manual=[];drawCategories();
   pickerStatus.textContent='Load categories for the selected columns.';
  }
  loadCategories.disabled=!ready||!dataset||Boolean(task||catalogTask);
 }
 function adopt(next){
  if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
  stop();dataset=next;
  const mappings=predicate=>(next?.columns??[]).filter(predicate).map(({id,name})=>[id,name]);
  for(const input of [category,thenBy,series,measurement,...(compare?[compare.column]:[])]){
   const value=input.value;
   options(input,[['',input===measurement?'Choose a column':'None'],...mappings(input===measurement?isScatterMeasurement:isHistogramCategory)]);
   input.value=Array.from(input.options).some(option=>option.value===value)?value:'';
  }
  const selected=new Set(Array.from(columns.selectedOptions,option=>option.value));
  options(columns,mappings(isScatterMeasurement));
  for(const option of columns.options)option.selected=selected.has(option.value);
  status.textContent=next?worksheetSummary(next):'Choose a worksheet first.';
  sync();
 }
 function stop(){task?.abort();task=null;sync();}
 function query(extra={}){
  const wide=layout.value==='columns',agg=aggregation.value;
  const group=pareto?(category.value||(!wide?thenBy.value:null)||null):category.value||null;
  const nested=pareto?(wide||!category.value?null:thenBy.value||null):group&&thenBy.value||null;
  const columnIds=wide?Array.from(columns.selectedOptions,option=>option.value):agg==='rows'?[]:[measurement.value].filter(Boolean);
  return {schemaVersion:1,method,methodVersion:1,
   source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:columnIds[0]??group},
   selection:editing?.request.selection??null,options:{layout:layout.value,columnIds,category:group,
    thenBy:nested,series:wide||pareto?null:series.value||null,aggregation:agg,
    percentile:agg==='percentile'?percentile.valueAsNumber:50,uncertainty:agg==='mean'?uncertainty.value:'none',
    sort:sort.value,filter:filter.value,top:top.value?top.valueAsNumber:null,other:Boolean(top.value)&&(pareto||other.checked),
    ...(compare?.enabled.checked?{comparison:{columnId:compare.column.value,current:compare.current.value,
     prior:compare.prior.value,rank:compare.rank.value}}:{}),
    ...(!rank.parentElement.hidden&&rank.value?{rankColumn:rank.value}:{}),
    excludedCategories:[...excluded],categoryOrder:manual,...extra}};
 }
 function drawCategories(focus){
  const order=new Map(manual.map((key,index)=>[key,index]));
  const items=[...catalog].sort((a,b)=>(order.get(a.key)??Infinity)-(order.get(b.key)??Infinity)||0);
  includeAll.disabled=excludeAll.disabled=resetOrder.disabled=!items.length;
  let nextFocus;
  categoryList.replaceChildren(...items.map((item,index)=>{
   const row=document.createElement('li'),label=document.createElement('label'),check=document.createElement('input');
   const name=[item.parent.label,item.label].filter(Boolean).join(' / ');
   check.type='checkbox';check.checked=!excluded.has(item.key);
   check.addEventListener('change',()=>{if(check.checked)excluded.delete(item.key);else excluded.add(item.key);});
   label.append(check,document.createTextNode(' '+name));row.append(label);
   for(const [step,direction] of pareto?[]:[[-1,'up'],[1,'down']]){
    const button=document.createElement('button');button.type='button';button.textContent='Move '+direction;
    button.setAttribute('aria-label','Move '+name+' '+direction);button.disabled=!items[index+step];
    if(focus?.key===item.key&&(!nextFocus||focus.step===step)&&!button.disabled)nextFocus=button;
    button.addEventListener('click',()=>{
     const keys=items.map(entry=>entry.key);
     [keys[index],keys[index+step]]=[keys[index+step],keys[index]];
     const visible=new Set(keys);
     manual=[...keys,...manual.filter(key=>!visible.has(key))];drawCategories({key:item.key,step});
    });
    row.append(button);
   }
   return row;
  }));
  nextFocus?.focus();
 }
 async function listCategories(){
  if(loadCategories.disabled)return;
  const controller=new AbortController();
  catalogTask=controller;sync();pickerStatus.textContent='Loading worksheet categories…';
  try{
   const response=await api.statisticalComputation(query({categoryCatalog:true}),{signal:controller.signal});
   if(catalogTask!==controller)return;
   catalog=response.result.categoryCatalog;drawCategories();
   pickerStatus.textContent=catalog.length+(pareto?' categories. Bars are ranked by value.':' categories. Order applies within each group.');
  }catch(error){if(catalogTask===controller)pickerStatus.textContent=error.message;}
  finally{if(catalogTask===controller){catalogTask=null;sync();}}
 }
 form.addEventListener('input',sync);form.addEventListener('change',sync);
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const request=query();
  if(request.options.columnIds.length>BAR_MAX_SERIES){status.textContent='Select up to 12 value columns.';return;}
  const source=dataset,edit=editing,controller=new AbortController();task=controller;sync();
  status.textContent='Summarizing worksheet observations…';
  try{
   const data=await api.statisticalComputation(request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   if(!data.result.categories.length){status.textContent=pareto?'Pareto needs at least one positive category total.':'No categories match the selected data and filters.';return;}
   status.textContent=onResult(data.request,data,(name+' · '+source.name).slice(0,120),edit?.id)?
    name+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect(){stop();catalogTask?.abort();catalogTask=null;sync();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
  open(next,request,id){
   stop();catalogTask?.abort();catalogTask=null;catalog=[];excluded.clear();manual=[];drawCategories();
   picker.open=false;adopt(next);editing=request?{request,id}:null;
   run.textContent=(editing?'Update ':'Create ')+name;
   if(request){
    const saved=request.options;
    layout.value=saved.layout;category.value=pareto&&saved.layout!=='columns'&&!saved.thenBy?'':saved.category??'';
    thenBy.value=(pareto&&saved.layout!=='columns'?saved.thenBy??saved.category:saved.thenBy)??'';series.value=saved.series??'';
    aggregation.value=saved.aggregation;measurement.value=saved.columnIds[0]??'';
    for(const option of columns.options)option.selected=saved.columnIds.includes(option.value);
    percentile.value=saved.percentile;uncertainty.value=saved.uncertainty;sort.value=saved.sort;
    filter.value=saved.filter;top.value=saved.top??'';other.checked=saved.other;
    if(compare){
     compare.enabled.checked=Boolean(saved.comparison);compare.column.value=saved.comparison?.columnId??'';
     compare.current.value=saved.comparison?.current??'Current';compare.prior.value=saved.comparison?.prior??'Prior';
     compare.rank.value=saved.comparison?.rank??'current';
    }
    sync();rank.value=saved.rankColumn??'';
    excluded=new Set(saved.excludedCategories);manual=[...(saved.categoryOrder??[])];
   }
   sync();
  },
 };
}
