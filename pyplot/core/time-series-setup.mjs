import {TIME_SERIES,TIME_SERIES_NAME,TIME_PRESETS,TIME_UNITS,timeSeriesMeasurement,normalizeTimeSeriesOptions,calendarOrigin} from './time-series.mjs';
import {createScatterGuidesView} from './scatter-guides-view.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

const options=(...labels)=>labels.map(([value,label])=>[value,label]);
const checks=['leaveGaps','emptyGroups','bridgeMissing','sharedX','sharedY','markers','projection','linked'];
const numbers=['indexStart','step','stampStep','projectBase','lowess','columns','tickStart','tickStep'];
const symbols=['circle','square','diamond','cross','x','triangle-up','triangle-down'];

export function createTimeSeriesSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+TIME_SERIES),form=document.createElement('form');
 const node=(tag,text)=>{const element=document.createElement(tag);if(text)element.textContent=text;return element;};
 const Opt=document.defaultView.Option;
 const fields={},slots={},selectors=new Map(),styleRows=[];
 let parent=form,dataset,edit,task,ready=false;
 function section(label){
  const details=node('details');details.append(node('summary',label));form.append(details);
  parent=node('div');parent.className='pp-time-series-fields';details.append(parent);
  return details;
 }
 function field(key,label,type='text',choices){
  const input=node(choices?'select':'input'),wrap=node('label',label);
  wrap.className='pp-field';input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([value,name])=>new Opt(name,value)));
  else if(type==='number'){input.type=type;input.step='any';}
  else input.type=type;
  wrap.append(input);parent.append(wrap);fields[key]=input;return input;
 }
 const select=(key,label,choices)=>field(key,label,'',choices);
 function column(key,label,filter=()=>true){
  const input=select(key,label,[]);selectors.set(input,{filter});return input;
 }
 function levels(key,label){
  slots[key]=Array.from({length:3},(_,i)=>column(key+i,label+' '+(i+1)));
 }
 function show(input,visible){input.parentElement.hidden=!visible;input.disabled=!visible;}
 parent=node('div');parent.className='pp-time-series-fields';form.append(parent);
 select('preset','Time Series preset',TIME_PRESETS);
 const measurements=column('series','Series columns',timeSeriesMeasurement);
 measurements.multiple=true;measurements.size=5;
 levels('groups','Group by');
 section('Time scale');
 select('clock','Time scale',options(['index','Observation index'],['calendar','Calendar or clock'],['stamp','Worksheet stamps'],['actual','Actual timestamp']));
 const actual=column('actual','Timestamp column',timeSeriesMeasurement);
 select('order','Timestamp order',options(['worksheet','Worksheet order'],['time','Chronological order']));
 field('indexStart','First index','number');field('step','Increment','number');
 select('unit','Calendar unit',TIME_UNITS);field('start','Starting date or time').placeholder='YYYY-MM-DD, HH:MM:SS, or ISO timestamp';
 const calendarLevels=[1,2].map(i=>select('calendarLevel'+i,'Calendar outer level '+i,[['','None'],...TIME_UNITS]));
 const startRows=node('div');parent.append(startRows);
 const starts=new Map();let startSelection='';
 levels('stamp','Stamp column');
 field('stampStep','Stamp data increment','number');
 field('tickStart','First tick position','number');field('tickStep','Tick interval','number');
 field('tickPositions','Explicit tick positions').placeholder='1 3 5:30/5';
 const tickHelp=node('small','Positions start at 1. Outer levels count consecutive groups of labels. Use a stepped range like 5:30/5.');
 parent.append(tickHelp);
 const outerTicks=[2,3].map(i=>({
  start:field('tickStart'+i,'Level '+i+' first tick position','number'),
  step:field('tickStep'+i,'Level '+i+' tick interval','number'),
  positions:field('tickPositions'+i,'Level '+i+' explicit tick positions')
 }));
 outerTicks.forEach(level=>{level.positions.placeholder='1 3 5:30/5';});
 section('Layout and scales');
 select('layout','Series layout',options(['overlay','Overlay'],['panels','Panel matrix'],['separate','Separate plots']));
 select('stream','Group connection',options(['stages','Consecutive stages'],['parallel','Parallel streams']));
 levels('facets','Panel by');
 select('facetMode','Panel combinations',options(['combined','Combine panel columns'],['individual','Panel each column independently']));
 field('columns','Plots per row (blank for Auto)','number');
 field('sharedX','Share time axes','checkbox');field('sharedY','Share vertical axes','checkbox');field('linked','Link time zoom and cursor','checkbox');
 select('scale','Vertical scale',options(['original','Original values'],['percent','Percent of first value'],['percent-range','Percent of range'],['log','Logarithmic']));
 column('secondary','Secondary Y series',timeSeriesMeasurement);
 section('Data options');
 select('rowMode','Worksheet rows',options(['all','All rows'],['include','Include matching rows'],['exclude','Exclude matching rows']));
 field('rows','Row numbers or ranges').placeholder='3 12:15';column('conditionColumn','Condition column');
 select('conditionOperator','Condition operator',options(['eq','Equals'],['ne','Does not equal'],['lt','Less than'],['le','At most'],['gt','Greater than'],['ge','At least'],['missing','Is missing'],['present','Is present']));
 field('conditionValue','Condition value');field('leaveGaps','Leave gaps for excluded rows','checkbox');
 select('missingGroups','Missing group or panel values',options(['include','Show as Missing'],['exclude','Exclude rows']));
 field('emptyGroups','Include empty combinations','checkbox');field('bridgeMissing','Connect across missing measurements','checkbox');
 section('Display and labels');
 select('line','Connect observations',options(['straight','Straight'],['step','Step'],['none','No lines']));
 field('markers','Observation markers','checkbox');field('projection','Projection lines','checkbox');field('projectBase','Projection baseline','number');
 select('projectDirection','Projection direction',options(['vertical','Vertical stems'],['horizontal','Horizontal stems']));
 field('lowess','LOWESS span (blank for Off)','number');
 select('labelMode','Data labels',options(['none','None'],['value','Measurement'],['row','Worksheet row'],['column','Worksheet column']));
 column('labelColumn','Data label column');field('subtitle','Subtitle');field('footnote','Footnote');
 const guideView=createScatterGuidesView(document);form.append(guideView.panel);
 const stylePanel=section('Series and group styles');
 const styleHint=node('p','Overrides can use All, a series name, a group name, or a combined label such as Center 1 · 2.');
 const styleList=node('div'),addStyle=node('button','Add style override');addStyle.type='button';
 parent.append(styleHint,styleList,addStyle);
 function addOverride(style={}){
  const row=node('fieldset');row.append(node('legend','Style override'));
  const values={};
  function control(key,label,type,choices){
   const input=node(choices?'select':'input'),wrap=node('label',label);
   if(choices)input.replaceChildren(new Opt('Auto',''),...choices.map(value=>new Opt(value,value)));
   else{input.type=type;if(type==='number')input.step='any';}
   wrap.className='pp-field';input.setAttribute('aria-label',label);input.value=style[key]??'';
   wrap.append(input);row.append(wrap);values[key]=input;
   return input;
  }
  const key=control('key','Style target','text');key.required=true;key.placeholder='All or name shown in legend';
  const color=control('color','Style color','text');color.pattern='#[a-fA-F0-9]{6}';color.placeholder='#167597';
  const picker=node('input');picker.type='color';picker.value=color.value||'#167597';picker.setAttribute('aria-label','Pick style color');
  picker.addEventListener('input',()=>{color.value=picker.value;});color.after(picker);
  control('dash','Line dash','',GUIDE_DASHES);control('symbol','Marker symbol','',symbols);
  control('width','Line width','number');control('size','Marker size','number');control('opacity','Opacity','number');
  const remove=node('button','Remove style override');remove.type='button';
  remove.addEventListener('click',()=>{styleRows.splice(styleRows.indexOf(values),1);row.remove();addStyle.focus();});
  row.append(remove);styleRows.push(values);styleList.append(row);
 }
 addStyle.addEventListener('click',()=>{addOverride();styleRows.at(-1).key.focus();});
 const run=node('button','Create Time Series Plot'),cancel=node('button','Cancel calculation'),status=node('p');
 run.type='submit';cancel.type='button';status.setAttribute('role','status');
 form.append(run,cancel,status);root.append(form);
 const val=key=>fields[key].value;
 const chosen=key=>slots[key].map(input=>input.value).filter(Boolean);
 const chosenSeries=()=>Array.from(measurements.selectedOptions,option=>option.value);
 const numeric=input=>input.value===''?null:input.valueAsNumber;
 function defaults(next){
  const id=next?.columns.find(timeSeriesMeasurement)?.id??'measurement';
  return normalizeTimeSeriesOptions({},id);
 }
 function listStarts(series){
  const ids=JSON.stringify(series);
  if(startSelection===ids)return;
  startSelection=ids;startRows.replaceChildren();
  for(const id of series){
   const name=dataset?.columns.find(column=>column.id===id)?.name??id;
   const wrap=node('label','Start for '+name),input=node('input');
   input.placeholder='Use common start';input.value=starts.get(id)??'';input.setAttribute('aria-label','Start for '+name);
   input.addEventListener('input',()=>starts.set(id,input.value));wrap.append(input);startRows.append(wrap);
  }
 }
 function sync(){
  const preset=val('preset'),grouped=preset.includes('groups'),clock=val('clock'),filtered=val('rowMode')!=='all';
  const series=chosenSeries().slice(0,12);
  slots.groups.forEach(input=>show(input,grouped));show(fields.stream,grouped);
  slots.stamp.forEach(input=>show(input,clock==='stamp'));show(actual,clock==='actual');show(fields.order,clock==='actual');
  show(fields.indexStart,clock==='index');show(fields.step,['index','calendar'].includes(clock));show(fields.stampStep,clock==='stamp');
  for(const key of ['unit','start'])show(fields[key],clock==='calendar');
  listStarts(series);
  startRows.hidden=clock!=='calendar'||series.length<2;
  calendarLevels.forEach((input,i)=>show(input,clock==='calendar'&&(i===0||Boolean(calendarLevels[0].value))));
  tickHelp.hidden=clock==='actual';
  for(const key of ['tickStart','tickStep','tickPositions'])show(fields[key],clock!=='actual');
  const levelCount=clock==='stamp'?chosen('stamp').length:clock==='calendar'?1+calendarLevels.filter(input=>input.value).length:1;
  outerTicks.forEach((level,i)=>Object.values(level).forEach(input=>show(input,i+2<=levelCount)));
  for(const key of ['rows','conditionColumn'])show(fields[key],filtered);
  show(fields.conditionOperator,filtered&&Boolean(val('conditionColumn')));
  show(fields.conditionValue,filtered&&Boolean(val('conditionColumn'))&&!['missing','present'].includes(val('conditionOperator')));
  show(fields.facetMode,chosen('facets').length>1);
  show(fields.columns,val('layout')!=='overlay'||Boolean(chosen('facets').length));
  show(fields.secondary,series.length>1&&!['percent','percent-range'].includes(val('scale'))&&val('layout')==='overlay');
  for(const key of ['projectBase','projectDirection'])show(fields[key],fields.projection.checked);
  show(fields.labelColumn,val('labelMode')==='column');
  cancel.hidden=!task;run.disabled=!ready||Boolean(task)||!series.length||grouped&&!chosen('groups').length||
    preset.startsWith('multiple')&&series.length<2||clock==='actual'&&!val('actual')||clock==='stamp'&&!chosen('stamp').length;
 }
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  task?.abort();task=null;dataset=next;
  for(const [input,{filter}] of selectors){
   const selected=new Set(Array.from(input.selectedOptions,option=>option.value));
   const matching=(next?.columns??[]).filter(filter).map(({id,name})=>new Opt(name,id));
   input.replaceChildren(...(input.multiple?[]:[new Opt('None','')]),...matching);
   for(const option of input.options)if(selected.has(option.value))option.selected=true;
  }
  sync();
 }
 function load(saved){
  for(const [key,input] of Object.entries(fields)){
   if(checks.includes(key))input.checked=saved[key];
   else if(Object.hasOwn(saved,key)&&!['series','groups','facets','stamp','starts','guides','styles'].includes(key))input.value=saved[key]??'';
  }
  calendarLevels.forEach((input,i)=>{input.value=saved.calendarLevels[i]??'';});
  outerTicks.forEach((level,i)=>Object.entries(level).forEach(([key,input])=>{input.value=saved.outerTicks[i]?.[key]??'';}));
  for(const key of Object.keys(slots))slots[key].forEach((input,i)=>{input.value=saved[key][i]??'';});
  for(const option of measurements.options)option.selected=saved.series.includes(option.value);
  fields.conditionColumn.value=saved.condition?.columnId??'';fields.conditionOperator.value=saved.condition?.operator??'eq';
  fields.conditionValue.value=saved.condition?.value??'';
  starts.clear();for(const [id,start] of Object.entries(saved.starts))starts.set(id,start);startSelection='';
  styleRows.length=0;styleList.replaceChildren();saved.styles.forEach(addOverride);
  stylePanel.open=false;guideView.load(true,{guides:saved.guides},undefined,false,false,false,false,usesDates());sync();
 }
 function request(){
  const preset=val('preset'),series=chosenSeries(),options={preset,series,groups:preset.includes('groups')?chosen('groups'):[],facets:chosen('facets'),
   stamp:val('clock')==='stamp'?chosen('stamp'):[],actual:val('actual')||null,secondary:fields.secondary.disabled?null:val('secondary')||null,
   labelColumn:val('labelColumn')||null,starts:Object.fromEntries(series.filter(id=>val('clock')==='calendar'&&starts.get(id)).map(id=>[id,starts.get(id)])),
   condition:fields.conditionColumn.disabled||!val('conditionColumn')?null:
    {columnId:val('conditionColumn'),operator:val('conditionOperator'),value:val('conditionValue')},
   guides:guideView.capture(),styles:styleRows.map(row=>Object.fromEntries(Object.entries(row)
    .map(([key,input])=>[key,input.type==='number'?numeric(input):input.value.trim()])))};
  for(const key of checks)options[key]=fields[key].checked;
  for(const key of numbers)options[key]=numeric(fields[key])??(['step','stampStep','indexStart','projectBase'].includes(key)?defaults(dataset)[key]:null);
  for(const key of ['facetMode','layout','stream','clock','order','unit','start','rows','rowMode','missingGroups','scale','line','projectDirection','labelMode','subtitle','footnote','tickPositions'])
   options[key]=val(key);
  options.calendarLevels=calendarLevels.filter(input=>!input.disabled&&input.value).map(input=>input.value);
  options.outerTicks=outerTicks.filter(level=>!level.start.disabled).map(level=>({
   start:numeric(level.start),step:numeric(level.step),positions:level.positions.value}));
  if(options.clock==='calendar')calendarOrigin(options.start);
  return {schemaVersion:1,method:TIME_SERIES,methodVersion:1,
   source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:series[0]},
   selection:edit?.request.selection??null,options:normalizeTimeSeriesOptions(options,series[0])};
 }
 function usesDates(){
  const column=dataset?.columns.find(item=>item.id===val('actual'));
  return val('clock')==='calendar'||val('clock')==='actual'&&['date','datetime'].includes(column?.type);
 }
 for(const input of [fields.clock,actual])input.addEventListener('change',()=>guideView.setDateTimeX(usesDates()));
 fields.preset.addEventListener('change',()=>{
  if(!edit)fields.layout.value=val('preset').startsWith('multiple')?'overlay':'separate';
 });
 form.addEventListener('input',sync);form.addEventListener('change',sync);
 cancel.addEventListener('click',()=>{task?.abort();task=null;sync();status.textContent='Calculation cancelled.';});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  let query;
  try{query=request();}catch(error){status.textContent=error.message;return;}
  const controller=new AbortController(),name=dataset.name,editing=edit;task=controller;sync();
  status.textContent='Reading worksheet observations…';
  try{
   const data=await api.statisticalComputation(query,{signal:controller.signal});
   if(task!==controller||!ready)return;
   if(!data.result.traces.length){status.textContent='No eligible observations match the selected columns and rows.';return;}
   task=null;sync();
   const currentResult=onResult(data.request,data,(TIME_SERIES_NAME+' · '+name).slice(0,120),editing?.id);
   status.textContent=currentResult?'Time Series Plot opened in Results.':'The workspace could not add this result.';
  }catch(error){if(!controller.signal.aborted&&(!task||task===controller))status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect(){task?.abort();task=null;sync();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){edit=null;adopt(null);}sync();},
  open(next,saved,id){task?.abort();task=null;adopt(next);edit=saved?{request:saved,id}:null;
   load(saved?.options??defaults(next));run.textContent=(edit?'Update ':'Create ')+TIME_SERIES_NAME;
   status.textContent='';sync();}
 };
}
