import {createTestForm} from './t-test-form.mjs';
import {doeDisplayText} from './doe-display.mjs';
import {isTMeasurement} from './two-sample-t.mjs';
import {TAGUCHI,TAGUCHI_NAME,TAGUCHI_DRAFT,TAGUCHI_ARRAYS,TAGUCHI_HEADERS,TAGUCHI_VERSION,taguchiPairs,taguchiSchedule,taguchiWorksheet} from './doe-taguchi-design.mjs';
import {TAGUCHI_STATIC,TAGUCHI_METRICS,TAGUCHI_REFERENCE,normalizeTaguchiOptions} from './doe-taguchi.mjs';

const counts=(min,max)=>Array.from({length:max-min+1},(_,i)=>[String(min+i),String(min+i)]);
const split=text=>text.trim()?text.split('|').map(value=>value.trim()):[];
const numeric=value=>value===''?NaN:Number(value);
const typed=text=>{const values=split(text);return values.every(value=>Number.isFinite(numeric(value)))?values.map(Number):values;};
const selected=control=>[...control.selectedOptions].map(option=>option.value);
const pairsFrom=control=>selected(control).map(value=>value.split(':').map(Number));
const show=(input,visible,disable=false)=>{input.parentElement.hidden=!visible;input.disabled=!visible||disable;};
function group(document,parent,title){
 const item=document.createElement('fieldset'),legend=document.createElement('legend');
 legend.textContent=title;item.append(legend);parent.append(item);return item;
}
function choosePairs(control,fill,names,pairs){
 fill(control,taguchiPairs(names.length).map(pair=>({id:pair.join(':'),name:pair.map(i=>names[i]).join(' × ')})));
 if(pairs)for(const option of control.options)option.selected=pairs.some(pair=>pair.join(':')===option.value);
}
function arrayLabel(array){
 const counts=new Map();
 array.levels.forEach(level=>counts.set(level,1+(counts.get(level)??0)));
 return 'L'+array.runs+' · '+[...counts].sort((a,b)=>a[0]-b[0]).map(([levels,n])=>n+' × '+levels+' levels').join(', ');
}

export function createTaguchiDesignView(config){
 const {document,api,onCreated,canCreate}=config;
 const root=document.getElementById('pp-'+TAGUCHI_DRAFT),form=document.createElement('form');
 const {field,section,fill}=createTestForm(config,{method:TAGUCHI_DRAFT,name:'Create Taguchi Design'});
 const arrays=Object.values(TAGUCHI_ARRAYS).map(item=>[item.id,arrayLabel(item)]);
 const experiment=section('Experiment'),name=field('Experiment name','text',null,experiment),
  response=field('Response name','text',null,experiment),mode=field('Design type','',[['static','Static'],['dynamic','Dynamic']],experiment);
 name.value='Taguchi experiment';response.value='Response';
 for(const input of [name,response])Object.assign(input,{required:true,maxLength:80});
 const inner=section('Control factors and interactions'),array=field('Inner array','',arrays,inner),n=field('Number of control factors','',counts(1,8),inner);
 array.value='L8';n.value='3';
 const outerBox=section('Noise conditions'),outer=field('Outer noise array','',[['','None'],...arrays],outerBox),
  k=field('Number of noise factors','',counts(1,4),outerBox);k.value='1';
 function factorFields(parent,count,prefix){
  return Array.from({length:count},(_,i)=>{
   const title=prefix+' '+(i+1),box=group(document,parent,title),name=field(title+' name','text',null,box),
    column=field(title+' array column','',[],box),levels=field(title+' levels (separate with |)','text',null,box);
   name.value=title;levels.value='1 | 2';return {box,name,column,levels};
  });
 }
 const control=factorFields(inner,8,'Control factor'),noise=factorFields(outerBox,4,'Noise factor'),
  pairs=field('Two-factor interactions','',[],inner);
 pairs.multiple=true;pairs.size=5;
 const signalBox=section('Signal'),signalName=field('Signal name','text',null,signalBox),
  signals=field('Signal levels (separate with |)','text',null,signalBox),reference=field('Planned reference signal','number',null,signalBox);
 signalName.value='Signal';signals.value='0 | 1 | 2';reference.step='any';
 const schedule=section('Run schedule'),replicate=field('Replicates','number',null,schedule),
  random=field('Randomize measurement rows','checkbox',null,schedule),seed=field('Random seed','number',null,schedule);
 Object.assign(replicate,{min:1,max:12,value:1,required:true});Object.assign(seed,{min:0,max:0xffffffff,value:42,required:true});random.checked=true;
 const reload=document.createElement('button'),status=document.createElement('p'),run=document.createElement('button');
 reload.type='button';reload.textContent='Load selected Taguchi design';experiment.append(reload);
 status.setAttribute('role','status');run.type='submit';run.textContent='Create Taguchi worksheet';
 const preview=document.createElement('details'),summary=document.createElement('summary'),previewBody=document.createElement('p');
 summary.textContent='Preview run order';preview.append(summary,previewBody);
 form.append(experiment,inner,outerBox,signalBox,schedule,preview,status,run);root.append(form);
 let ready=false,saved=null,prepared=null,task=null,registration=null;
 function read(fields,count){
  return fields.slice(0,count).map(item=>({name:item.name.value,column:Number(item.column.value),levels:typed(item.levels.value)}));
 }
 function sync(){
  if(task)return;
  const dynamic=mode.value==='dynamic';signalBox.hidden=!dynamic;
  for(const input of [signalName,signals,reference])show(input,dynamic);
  const innerArray=TAGUCHI_ARRAYS[array.value],outerArray=TAGUCHI_ARRAYS[outer.value];
  function columns(fields,config,count,selector){
   for(const option of selector.options)option.disabled=Number(option.value)>(config?.levels.length??0);
   if(config&&selector.selectedOptions[0]?.disabled)selector.value=String(Math.min(Number(selector.value),config.levels.length));
   fields.forEach((item,i)=>{
    const active=Boolean(config)&&i<Number(count.value);item.box.hidden=!active;
    for(const input of [item.name,item.column,item.levels])show(input,active);
    if(!active)return;
    fill(item.column,config.levels.map((level,j)=>({id:String(j+1),name:'Column '+(j+1)+' · '+level+' levels'})));
    if(!item.column.value)item.column.value=String(i+1);
    item.levels.placeholder=Array.from({length:config.levels[Number(item.column.value)-1]},(_,j)=>j+1).join(' | ');
   });
  }
  columns(control,innerArray,n,n);columns(noise,outerArray,k,k);show(k,Boolean(outerArray));
  const factors=read(control,Number(n.value));choosePairs(pairs,fill,factors.map(item=>item.name));
  show(pairs,factors.length>1);reload.hidden=!saved;prepared=null;previewBody.textContent='';
  try{
   const plan=taguchiSchedule({version:TAGUCHI_VERSION,name:name.value,response:response.value,array:array.value,factors,pairs:pairsFrom(pairs),
    outer:outer.value||null,noise:read(noise,outer.value?Number(k.value):0),replicates:replicate.valueAsNumber,
    randomize:random.checked,seed:seed.valueAsNumber,signal:dynamic?{name:signalName.value,levels:split(signals.value).map(numeric),
     reference:reference.value===''?null:reference.valueAsNumber}:null});
   prepared=plan.design;status.textContent=plan.runs.length+' measurement rows · '+innerArray.runs+' inner runs per replicate';
   if(preview.open)previewBody.textContent=plan.runs.slice(0,12).map(row=>row.id+' ['+[...row.factors,...row.noiseLevels,
    ...(dynamic?[row.signal]:[])].map(doeDisplayText).join(', ')+']').join(' · ');
  }catch(error){status.textContent=error.message;}
  run.disabled=!ready||!prepared;
 }
 reload.addEventListener('click',()=>{
  if(!saved)return;
  name.value=saved.name;response.value=saved.response;mode.value=saved.signal?'dynamic':'static';array.value=saved.array;
  n.value=String(saved.factors.length);outer.value=saved.outer??'';k.value=String(saved.noise.length||1);
  if(saved.signal){signalName.value=saved.signal.name;signals.value=saved.signal.levels.join(' | ');reference.value=saved.signal.reference??'';}
  replicate.value=saved.replicates;random.checked=saved.randomize;seed.value=saved.seed;
  sync();
  for(const [fields,factors] of [[control,saved.factors],[noise,saved.noise]])factors.forEach((factor,i)=>{
   fields[i].name.value=factor.name;fields[i].column.value=String(factor.column);fields[i].levels.value=factor.levels.join(' | ');
  });
  choosePairs(pairs,fill,saved.factors.map(item=>item.name),saved.pairs);sync();
 });
 for(const event of ['input','change'])form.addEventListener(event,sync);
 preview.addEventListener('toggle',sync);
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(!ready||!prepared||task)return;
  if(!canCreate()){status.textContent='Finish the active worksheet edit before creating a design.';return;}
  const key=JSON.stringify(prepared);
  if(registration?.key!==key)registration={key,id:document.defaultView.crypto.randomUUID()};
  const controller=task=new AbortController(),controls=[...form.elements].filter(item=>!item.disabled);
  controls.forEach(item=>item.disabled=true);
  try{
   const dataset=await api.register(taguchiWorksheet(prepared),{registrationKey:registration.id,signal:controller.signal});
   if(ready&&task===controller){registration=null;onCreated(dataset);}
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;controls.forEach(item=>item.disabled=false);if(!ready)sync();else run.disabled=false;}}
 });
 return {open(dataset){saved=dataset?.source.doe?.version===TAGUCHI_VERSION?dataset.source.doe:null;sync();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){task?.abort();registration=null;}sync();}};
}

export function createTaguchiSetup(config){
 const {document}=config,{field,section,fill,start}=createTestForm(config,{method:TAGUCHI,name:TAGUCHI_NAME});
 const roles=section('Data and worksheet roles'),mode=field('Design type','',[['static','Static'],['dynamic','Dynamic']],roles),
  responses=field('Response columns','',[],roles),factors=field('Control factor columns','',[],roles),
  control=field('Control run identifier','',[],roles),noise=field('Noise run identifier','',[],roles),
  replicate=field('Replicate identifier','',[],roles),signal=field('Signal column','',[],roles);
 responses.multiple=factors.multiple=true;responses.size=4;factors.size=5;
 const model=section('Statistics and model'),sn=field('Static S/N convention','',TAGUCHI_STATIC,model),
  reference=field('Dynamic slope reference','',TAGUCHI_REFERENCE,model),
  xref=field('Reference signal','number',null,model),yref=field('Reference response','number',null,model),
  adjusted=field('Use adjusted dynamic S/N','checkbox',null,model),metric=field('Main effects chart statistic','',TAGUCHI_METRICS,model),
  pairs=field('Two-factor interactions','',[],model),confidence=field('Confidence level (%)','number',null,model);
 const display=section('Chart'),view=field('Taguchi view','',[
  ['effects','Main effects'],['interactions','Interactions'],['residuals','Residuals versus fitted'],['signal','Signal response fits']],display),
  interaction=field('Interaction chart pair','',[],display);
 pairs.multiple=true;pairs.size=5;
 Object.assign(confidence,{min:50.01,max:99.99,step:'any',value:95,required:true});xref.step=yref.step='any';
 const predictions=section('Prediction and confirmation'),scenario=field('Prediction levels (separate with |)','text',null,predictions);
 scenario.placeholder='Defaults to the preferred levels for the chart statistic';
 const confirmationLabel=document.createElement('label'),confirmation=document.createElement('textarea'),help=document.createElement('p');
 confirmationLabel.className='pp-field';confirmation.setAttribute('aria-label','Independent confirmation measurements');
 confirmationLabel.append('Independent confirmation measurements',confirmation);confirmation.rows=4;confirmation.maxLength=14000;
 predictions.append(confirmationLabel,help);
 let dataset,saved;
 const name=id=>dataset?.columns.find(column=>column.id===id)?.name??'';
 function read(selection){
  const factorsIds=selected(factors),responsesIds=selected(responses),dynamic=mode.value==='dynamic';
  const signalId=dynamic?signal.value||null:null,controlId=control.value||null,noiseId=noise.value||null;
  const replicateId=controlId?replicate.value||null:null,ref=dynamic?reference.value:'free';
  const confirm=confirmation.value.trim()?confirmation.value.trim().split(/\r?\n/).map(line=>line.trim().split(/[|,\t]/).map(value=>numeric(value.trim()))):[];
  return {selection,columnIds:[...responsesIds,...factorsIds,...[controlId,noiseId,replicateId,signalId].filter(Boolean)],
   options:{responses:responsesIds,factors:factorsIds,controlId,noiseId,replicateId,signalId,mode:mode.value,sn:sn.value,reference:ref,
    signalReference:ref==='free'?null:xref.valueAsNumber,responseReference:ref==='fixed'?yref.valueAsNumber:null,adjusted:adjusted.checked,
    pairs:saved?saved.pairs:pairsFrom(pairs),metric:metric.value,confidence:confidence.valueAsNumber,scenario:scenario.value.trim()?split(scenario.value):null,
    confirm,view:view.value,interaction:Number(interaction.value)}};
 }
 const pick=(input,values)=>{for(const option of input.options)option.selected=values.includes(option.value);};
 const frame=start({
  adopt(next){
   dataset=next;saved=next?.source.doe?.version===TAGUCHI_VERSION?next.source.doe:null;
   const columns=next?.columns??[],numeric=columns.filter(isTMeasurement),byName=name=>columns.find(column=>column.name===name)?.id??'';
   fill(responses,numeric);fill(factors,columns.filter(column=>['number','integer','text','category','boolean'].includes(column.type)));
   for(const item of [control,noise,replicate]){fill(item,columns,'None');item.value='';}
   fill(signal,numeric,'Choose a signal');signal.value='';pick(responses,[]);pick(factors,[]);
   mode.value=saved?.signal?'dynamic':'static';reference.value='free';sn.value='smaller';adjusted.checked=false;
   xref.value=yref.value=scenario.value=confirmation.value='';metric.value='sn';view.value='effects';choosePairs(pairs,fill,[],[]);
   if(saved){
    const ordered=saved.factors.map(item=>byName(item.name));
    const ids=new Set(ordered);
    factors.replaceChildren(...ordered.map(id=>new document.defaultView.Option(name(id),id)),...[...factors.options].filter(option=>!ids.has(option.value)));
    pick(factors,ordered.filter(Boolean));pick(responses,[byName(saved.response)]);
    control.value=byName(TAGUCHI_HEADERS[3]);noise.value=byName(TAGUCHI_HEADERS[4]);replicate.value=byName(TAGUCHI_HEADERS[5]);
    if(saved.signal){signal.value=byName(saved.signal.name);xref.value=saved.signal.reference??'';}
   }
  },
  sync(busy){
   const dynamic=mode.value==='dynamic',ref=reference.value,locked=busy||Boolean(saved);
   for(const item of [mode,responses,factors,control,noise])item.disabled=locked;
   show(replicate,Boolean(control.value),locked);show(signal,dynamic,locked);
   show(sn,!dynamic,busy);show(adjusted,dynamic,busy);show(reference,dynamic,busy);
   show(xref,dynamic&&ref!=='free',busy);show(yref,dynamic&&ref==='fixed',busy);
   for(const option of metric.options)option.hidden=option.disabled=option.value===(dynamic?'mean':'slope');
   if(metric.selectedOptions[0]?.disabled)metric.value='sn';
   choosePairs(pairs,fill,selected(factors).map(name),saved?.pairs);pairs.disabled=locked;
   const activePairs=saved?.pairs??pairsFrom(pairs),factorIds=selected(factors);
   for(const option of view.options)option.hidden=option.disabled=(option.value==='interactions'&&!activePairs.length)||(option.value==='signal'&&!dynamic);
   if(view.selectedOptions[0]?.disabled)view.value='effects';
   fill(interaction,activePairs.map((pair,index)=>({id:String(index),name:pair.map(i=>name(factorIds[i])).join(' × ')})));
   if(!interaction.value&&activePairs.length)interaction.value='0';
   show(interaction,view.value==='interactions',busy);view.disabled=busy;
   help.textContent=dynamic?'Enter signal and response on each line, separated by a comma. These observations are separate from the fitted model.':
    'Enter one response per line. These observations are separate from the fitted model.';
   metric.disabled=confidence.disabled=scenario.disabled=confirmation.disabled=busy;
  },
  problem(){
   try{const {columnIds,options}=read(null);normalizeTaguchiOptions({columnIds,...options},columnIds[0]);return '';}
   catch(error){return error.message;}
  },
  query:(_,selection)=>read(selection),
  title:({result})=>result.response,
  restore(options){
   pick(responses,options.responses);pick(factors,options.factors);
   mode.value=options.mode;control.value=options.controlId??'';noise.value=options.noiseId??'';replicate.value=options.replicateId??'';
   signal.value=options.signalId??'';sn.value=options.sn;reference.value=options.reference;xref.value=options.signalReference??'';
   yref.value=options.responseReference??'';adjusted.checked=options.adjusted;metric.value=options.metric;
   confidence.value=options.confidence;scenario.value=options.scenario?.join(' | ')??'';
   confirmation.value=options.confirm.map(row=>row.join(', ')).join('\n');
   choosePairs(pairs,fill,selected(factors).map(name),options.pairs);
   view.value=options.view;frame.sync();interaction.value=String(options.interaction);
  },
 });
 return frame.setup;
}
