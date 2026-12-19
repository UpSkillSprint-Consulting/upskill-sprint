import {BAR_AGGREGATIONS,BAR_CHART,BAR_MAX_SERIES,BAR_SORTS,barCount} from './bar-chart.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export function createBarChartSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+BAR_CHART),form=document.createElement('form');
 const Option=document.defaultView.Option;
 function field(label,type,choices){
  const wrap=document.createElement('label'),input=document.createElement(choices?'select':'input');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),input);form.append(wrap);
  input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([key,name])=>new Option(name,key)));
  else input.type=type;
  return input;
 }
 const layout=field('Data layout','',[['category','Category and value columns'],['columns','Groups in separate columns']]);
 const category=field('Group by','',[]),thenBy=field('Then by','',[]),series=field('Series (optional)','',[]);
 const measurement=field('Value column','',[]),columns=field('Value columns','',[]);
 columns.multiple=true;columns.size=6;
 const aggregation=field('Summarize by','',BAR_AGGREGATIONS);
 aggregation.value='sum';
 const percentile=field('Percentile (%)','number'),uncertainty=field('Mean error bars','',[
  ['none','None'],['ci','95% confidence interval'],['sd','One standard deviation'],
 ]);
 const sort=field('Category order','',BAR_SORTS),filter=field('Filter categories or series','search');
 const top=field('Top N categories per group','number'),other=field('Combine remaining categories as Other','checkbox');
 const rank=field('Rank categories by','',[]);
 Object.assign(percentile,{min:0,max:100,step:'any',value:50,required:true});
 Object.assign(top,{min:1,max:100,step:1});filter.maxLength=160;
 const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
 run.type='submit';run.textContent='Create Bar Chart';
 cancel.type='button';cancel.textContent='Cancel calculation';
 status.setAttribute('role','status');form.append(run,cancel,status);root.append(form);
 let dataset,task,editing,ready=false;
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
  show(percentile,aggregation.value==='percentile');show(uncertainty,aggregation.value==='mean');show(other,Boolean(top.value));
  const previous=rank.value;
  const chosen=Array.from(columns.selectedOptions,option=>[option.value,option.textContent]);
  const chosenIds=new Set(chosen.map(([id])=>id));
  const distinctUnits=new Set((dataset?.columns??[]).filter(column=>chosenIds.has(column.id)).map(column=>column.unit??null));
  const requiresColumn=distinctUnits.size>1&&!barCount(aggregation.value);
  options(rank,[['',requiresColumn?'Choose a value column':'Combine selected columns'],...chosen]);
  rank.value=chosen.some(([id])=>id===previous)?previous:'';
  rank.required=requiresColumn;
  show(rank,wide&&(Boolean(top.value)||['ascending','descending'].includes(sort.value)));
  cancel.hidden=!task;run.disabled=!ready||!dataset||Boolean(task);
 }
 function adopt(next){
  if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
  stop();dataset=next;
  const mappings=predicate=>(next?.columns??[]).filter(predicate).map(({id,name})=>[id,name]);
  for(const input of [category,thenBy,series,measurement]){
   const value=input.value;
   options(input,[['',input===measurement?'Choose a column':'None'],...mappings(input===measurement?isScatterMeasurement:isHistogramCategory)]);
   input.value=Array.from(input.options).some(option=>option.value===value)?value:'';
  }
  const selected=new Set(Array.from(columns.selectedOptions,option=>option.value));
  options(columns,mappings(isScatterMeasurement));
  for(const option of columns.options)option.selected=selected.has(option.value);
  status.textContent=next?next.name+' · Source version '+next.version:'Choose a worksheet first.';
  sync();
 }
 function stop(){task?.abort();task=null;sync();}
 form.addEventListener('input',sync);form.addEventListener('change',sync);
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const wide=layout.value==='columns',agg=aggregation.value,group=category.value||null;
  const columnIds=wide?Array.from(columns.selectedOptions,option=>option.value):agg==='rows'?[]:[measurement.value].filter(Boolean);
  if(columnIds.length>BAR_MAX_SERIES){status.textContent='Select up to 12 value columns.';return;}
  const source=dataset,edit=editing,controller=new AbortController();task=controller;sync();
  status.textContent='Summarizing worksheet observations…';
  try{
   const data=await api.statisticalComputation({schemaVersion:1,method:BAR_CHART,methodVersion:1,
    source:{datasetId:source.id,version:source.version,datasetSchemaVersion:source.schemaVersion,columnId:columnIds[0]??group},
    selection:edit?.request.selection??null,options:{layout:layout.value,columnIds,category:group,
     thenBy:group&&thenBy.value||null,series:wide?null:series.value||null,aggregation:agg,
     percentile:agg==='percentile'?percentile.valueAsNumber:50,uncertainty:agg==='mean'?uncertainty.value:'none',
     sort:sort.value,filter:filter.value,top:top.value?top.valueAsNumber:null,other:Boolean(top.value)&&other.checked,
     ...(!rank.parentElement.hidden&&rank.value?{rankColumn:rank.value}:{})}},
    {signal:controller.signal});
   if(task!==controller||!ready)return;
   if(!data.result.categories.length){status.textContent='No categories match the selected data and filters.';return;}
   status.textContent=onResult(data.request,data,('Bar Chart · '+source.name).slice(0,120),edit?.id)?
    'Bar Chart opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect(){stop();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
  open(next,request,id){
   stop();adopt(next);editing=request?{request,id}:null;
   if(request){
    const saved=request.options;
    layout.value=saved.layout;category.value=saved.category??'';thenBy.value=saved.thenBy??'';series.value=saved.series??'';
    aggregation.value=saved.aggregation;measurement.value=saved.columnIds[0]??'';
    for(const option of columns.options)option.selected=saved.columnIds.includes(option.value);
    percentile.value=saved.percentile;uncertainty.value=saved.uncertainty;sort.value=saved.sort;
    filter.value=saved.filter;top.value=saved.top??'';other.checked=saved.other;
    sync();rank.value=saved.rankColumn??'';
   }
   sync();
  },
 };
}
