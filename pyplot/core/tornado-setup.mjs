import {worksheetSummary} from './worksheet-words.mjs';
import {additiveBar} from './bar-chart.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {CORRELATION_METHODS,TORNADO,TORNADO_AGGREGATIONS,TORNADO_DIRECTIONS,TORNADO_LAYOUTS,TORNADO_MAX_BARS,TORNADO_MAX_INPUTS,
 TORNADO_NAME,TORNADO_SCALES,TORNADO_SORTS} from './tornado.mjs';

const HINTS={
 columns:'Use this for a population pyramid (Female %, Male %) or a sensitivity table (low result, high result).',
 category:'Use this when one column names the two groups, such as Female and Male or Day and Night.',
 single:'Bars go right of the baseline for higher values and left for lower ones.',
 correlation:'Ranks the inputs by how strongly each one moves with the outcome.',
};

export function createTornadoSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+TORNADO),form=document.createElement('form'),Option=document.defaultView.Option;
 function section(title,...content){
  const group=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent=title;group.append(legend,...content.map(node=>node.closest('label')??node));form.append(group);
  return group;
 }
 function field(label,type,choices){
  const wrap=document.createElement('label'),input=document.createElement(choices?'select':'input');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),input);form.append(wrap);
  input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([key,name])=>new Option(name,key)));
  else input.type=type;
  return input;
 }
 const layout=field('Chart data','',TORNADO_LAYOUTS),hint=document.createElement('p');
 hint.className='pp-note';form.append(hint);
 const category=field('Category column','',[]),left=field('Left value column','',[]),right=field('Right value column','',[]);
 const side=field('Group column','',[]),leftValue=field('Left group (optional)','text'),rightValue=field('Right group (optional)','text');
 const value=field('Value column','',[]),outcome=field('Outcome column','',[]),inputs=field('Input columns','',[]);
 inputs.multiple=true;inputs.size=8;
 leftValue.placeholder='First group in the worksheet';rightValue.placeholder='Second group in the worksheet';
 const method=field('Correlation method','',CORRELATION_METHODS),aggregation=field('Summarize rows by','',TORNADO_AGGREGATIONS);
 aggregation.value='sum';
 const scale=field('Show bars as','',TORNADO_SCALES),direction=field('Bar direction','',TORNADO_DIRECTIONS),baseline=field('Baseline value','number');
 Object.assign(baseline,{step:'any',placeholder:'0'});
 const sort=field('Bar order','',TORNADO_SORTS),top=field('Number of bars to show','number'),other=field('Combine the rest as Other','checkbox');
 Object.assign(top,{min:1,max:TORNADO_MAX_BARS,step:1,placeholder:'All'});
 const filter=field('Filter categories','search');filter.maxLength=160;
 section('Data',layout,hint,category,left,right,side,leftValue,rightValue,value,outcome,inputs);
 section('Calculation',aggregation,method);
 const display=section('Bar display',scale,direction,baseline);
 section('Categories and ordering',sort,top,other,filter);
 const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
 run.type='submit';run.textContent='Create '+TORNADO_NAME;cancel.type='button';cancel.textContent='Cancel calculation';
 status.setAttribute('role','status');form.append(run,cancel,status);root.append(form);
 let dataset,task,editing,ready=false;
 const numericChoices=[left,right,value,outcome];
 function show(input,visible){input.parentElement.hidden=!visible;input.disabled=!visible||Boolean(task);}
 function sync(){
  const kind=layout.value,correlation=kind==='correlation',rows=aggregation.value==='rows';
  hint.textContent=HINTS[kind];
  display.hidden=correlation;
  const rowCount=[...aggregation.options].find(option=>option.value==='rows');
  rowCount.disabled=kind==='columns';
  if(kind==='columns'&&rows)aggregation.value='sum';
  show(layout,true);show(category,!correlation);show(left,kind==='columns');show(right,kind==='columns');
  for(const input of [side,leftValue,rightValue])show(input,kind==='category');
  show(value,['category','single'].includes(kind)&&aggregation.value!=='rows');
  show(outcome,correlation);show(inputs,correlation);show(method,correlation);
  show(aggregation,!correlation);show(sort,true);show(top,true);show(filter,!correlation);
  const based=baseline.value!==''&&baseline.valueAsNumber!==0,additive=additiveBar(aggregation.value);
  show(scale,!correlation&&additive&&!based);
  show(direction,['columns','category'].includes(kind));
  show(baseline,!correlation&&(scale.value==='value'||based));
  show(other,!correlation&&Boolean(top.value)&&additive&&!based);
  for(const input of [category,left,right,side,value,outcome])input.required=!input.parentElement.hidden;
  cancel.hidden=!task;run.disabled=!ready||!dataset||Boolean(task);
 }
 function stop(){task?.abort();task=null;sync();}
 function adopt(next){
  if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
  stop();dataset=next;
  const list=test=>(next?.columns??[]).filter(test).map(({id,name})=>new Option(name,id));
  for(const [input,test] of [[category,isHistogramCategory],[side,isHistogramCategory],...numericChoices.map(input=>[input,isScatterMeasurement])]){
   const previous=input.value;
   input.replaceChildren(new Option('Choose a column',''),...list(test));
   input.value=[...input.options].some(option=>option.value===previous)?previous:'';
  }
  const selected=new Set([...inputs.selectedOptions].map(option=>option.value));
  inputs.replaceChildren(...list(isScatterMeasurement));
  for(const option of inputs.options)option.selected=selected.has(option.value);
  status.textContent=next?worksheetSummary(next):'Choose a worksheet first.';
  sync();
 }
 function query(){
  const kind=layout.value,visible=input=>!input.parentElement.hidden,number=input=>input.value===''?null:input.valueAsNumber;
  const columnIds=kind==='columns'?[left.value,right.value]:kind==='correlation'?
   [outcome.value,...[...inputs.selectedOptions].map(option=>option.value).filter(id=>id!==outcome.value)]:visible(value)?[value.value]:[];
  const options={layout:kind,columnIds,sort:sort.value,top:number(top),...(kind==='correlation'?{method:method.value}:{
   category:category.value,aggregation:aggregation.value,direction:kind==='single'?'signed':direction.value,baseline:visible(baseline)?number(baseline)??0:0,
   scale:visible(scale)?scale.value:'value',other:visible(other)&&other.checked,filter:filter.value,
   ...(kind==='category'?{side:side.value,leftValue:leftValue.value,rightValue:rightValue.value}:{})})};
  return {schemaVersion:1,method:TORNADO,methodVersion:1,source:{datasetId:dataset.id,version:dataset.version,
   datasetSchemaVersion:dataset.schemaVersion,columnId:columnIds[0]??category.value},selection:editing?.request.selection??null,options};
 }
 form.addEventListener('input',sync);form.addEventListener('change',sync);
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const request=query(),{layout:kind,columnIds}=request.options;
  if(kind==='columns'&&columnIds[0]===columnIds[1]){status.textContent='Choose two different value columns.';return;}
  if(kind==='correlation'&&(columnIds.length<2||columnIds.length>TORNADO_MAX_INPUTS+1)){
   status.textContent='Select 1 to '+TORNADO_MAX_INPUTS+' input columns besides the outcome.';return;
  }
  const source=dataset,edit=editing,controller=new AbortController();task=controller;sync();
  status.textContent='Calculating the Tornado Chart…';
  try{
   const data=await api.statisticalComputation(request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   if(!data.result.categories.length){status.textContent=data.result.notices.join(' ')||'No categories match the selected data and filters.';return;}
   status.textContent=onResult(data.request,data,(TORNADO_NAME+' · '+source.name).slice(0,120),edit?.id)?
    TORNADO_NAME+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect(){stop();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
  open(next,request,id){
   stop();adopt(next);editing=request?{request,id}:null;
   run.textContent=(editing?'Update ':'Create ')+TORNADO_NAME;
   if(request){
    const saved=request.options,[first='',second='']=saved.columnIds;
    layout.value=saved.layout;sort.value=saved.sort;top.value=saved.top??'';
    if(saved.layout==='correlation'){
     outcome.value=first;method.value=saved.method;
     for(const option of inputs.options)option.selected=saved.columnIds.slice(1).includes(option.value);
    }else{
     category.value=saved.category;aggregation.value=saved.aggregation;direction.value=saved.direction;
     scale.value=saved.scale;baseline.value=saved.baseline||'';other.checked=saved.other;filter.value=saved.filter;
     if(saved.layout==='columns'){left.value=first;right.value=second;}
     else value.value=first;
     if(saved.layout==='category'){side.value=saved.side;leftValue.value=saved.leftValue??'';rightValue.value=saved.rightValue??'';}
    }
   }
   sync();
  },
 };
}
