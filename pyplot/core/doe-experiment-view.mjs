import {EXPERIMENT_DESIGN_VERSIONS} from './doe-design.mjs';
import {createTestForm} from './t-test-form.mjs';

function button(document,label,action){
 const control=document.createElement('button');
 control.type='button';control.textContent=label;control.addEventListener('click',action);
 return control;
}

function controller(config,method){
 const {document,canUpdate,onUpdated}=config,root=document.getElementById('pp-'+method);
 const fields=createTestForm(config,{method}),{form}=fields,status=document.createElement('p');
 let dataset=null,task=null,ready=false;
 status.setAttribute('role','status');
 form.addEventListener('submit',event=>event.preventDefault());
 async function run(api,options,{writes=false}={}){
  if(!ready||!dataset||task)return;
  if(writes&&!canUpdate()){status.textContent='Finish the current worksheet edit first.';return;}
  const current=new AbortController(),source=dataset;
  task=current;status.textContent='';form.setAttribute('aria-busy','true');
  try{
   const result=await api({...options,datasetId:source.id,version:source.version},{signal:current.signal});
   if(task!==current)return;
   if(writes){dataset=result;onUpdated(result,method);}
   return result;
  }catch(error){
   if(task===current)status.textContent=error.message;
  }finally{
   if(task===current){task=null;form.removeAttribute('aria-busy');}
  }
 }
 function reset(){
  task?.abort();task=null;form.removeAttribute('aria-busy');status.textContent='';
 }
 return {...fields,status,run,attach(){form.append(status);root.append(form);},get dataset(){return dataset;},
  open(next){reset();dataset=next;},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready)reset();}};
}

export function createCustomFactorialView(config){
 const {document,api}=config;
 const ui=controller(config,'doe-define-factorial'),{form,field,section,fill,status}=ui;
 const source=section('Worksheet roles');
 const response=field('Response column','',[],source),block=field('Block column','',[],source);
 const run=field('Run ID column','',[],source),order=field('Run order column','',[],source),point=field('Point type column','',[],source);
 const variables=section('Factors and levels'),count=field('Number of factors','',Array.from({length:7},(_,i)=>[String(i+2),String(i+2)]),variables);
 const factors=Array.from({length:8},(_,i)=>{
  const box=document.createElement('fieldset'),legend=document.createElement('legend'),label='Factor '+String.fromCharCode(65+i);
  legend.textContent=label;box.append(legend);variables.append(box);
  return {box,column:field(label+' column','',[],box),
   type:field(label+' level type','',[['number','Numbers'],['text','Categories']],box),
   low:field(label+' low level','text',null,box),high:field(label+' high level','text',null,box)};
 });
 function definition(){
  return {response:response.value,block:block.value||null,run:run.value||null,order:order.value||null,point:point.value||null,
   factors:factors.slice(0,Number(count.value)).map(({column,type,low,high})=>({column:column.value,
    levels:[low.value,high.value].map(value=>type.value==='number'?(value.trim()?Number(value):null):value)}))};
 }
 function showCount(){
  factors.forEach(({box},i)=>{box.hidden=i>=Number(count.value);});
 }
 async function submit(action){
  const result=await ui.run(api.doeDefineFactorial,{action,definition:definition()},{writes:action==='apply'});
  if(result)status.textContent=action==='preview'?result.runs+' runs · '+result.blocks+' blocks · '+result.corners+' corners · '+result.centers+' centers':
   'Factorial definition attached. Open Analyze Factorial Design to use these settings.';
 }
 const preview=button(document,'Validate definition',()=>submit('preview'));
 const apply=button(document,'Attach factorial definition',()=>submit('apply'));
 form.append(preview,apply);count.addEventListener('change',showCount);ui.attach();
 return {show:ui.show,open(dataset){
  ui.open(dataset);const visible=Boolean(dataset&&!dataset.source.doe),columns=dataset?.columns??[];
  source.hidden=variables.hidden=!visible;preview.disabled=apply.disabled=!visible;
  for(const menu of [response,block,run,order,point,...factors.map(item=>item.column)]){menu.value='';fill(menu,columns,'None');}
  const saved=dataset?.source.factorialDefinition;
  response.value=saved?.response??'';block.value=saved?.block??'';run.value=saved?.run??'';
  order.value=saved?.order??'';point.value=saved?.point??'';count.value=String(saved?.factors.length??2);
  factors.forEach(({column,type,low,high},i)=>{
   const factor=saved?.factors[i];column.value=factor?.column??'';
   type.value=typeof factor?.levels[0]==='string'?'text':'number';
   [low.value,high.value]=factor?.levels??['',''];
  });
  showCount();
  status.textContent=visible?dataset.name:'Select an existing worksheet to define its factorial design.';
 }};
}

export function createExperimentView(config){
 const {document,api}=config;
 const ui=controller(config,'doe-experiment'),{form,field,section,fill,status}=ui;
 const settings=section('Experiment schedule'),seed=field('New random seed','text',null,settings);
 Object.assign(seed,{inputMode:'numeric',value:'42'});
 const copies=field('Additional replicates','number',null,settings);
 Object.assign(copies,{min:1,max:31,step:1,value:1});
 const runs=field('Runs to mark complete','',[],settings);runs.multiple=true;runs.size=8;
 const summary=document.createElement('p');settings.prepend(summary);
 let start,record,complete,randomize,replicate;
 function display(result){
  const {experiment,remaining,runs:rows}=result,active=experiment.state==='In progress';
  seed.value=String(experiment.seed);
  replicate.hidden=copies.parentElement.hidden=ui.dataset.source.doe.version!==1;
  summary.textContent=experiment.state+' · '+experiment.finished.length+' of '+rows.length+' runs marked complete · '+remaining+' without a response or completion mark';
  start.disabled=experiment.state!=='Scheduled';record.disabled=complete.disabled=!active;
  randomize.disabled=!active||remaining<2;runs.disabled=!active;seed.disabled=randomize.disabled;
  fill(runs,rows.map(row=>({id:String(row.standard),name:'Order '+row.order+' · '+row.id+' · Block '+row.block+' · '+row.point+
   (row.finished?' · Complete':row.hasResponse?' · Response entered':'')})));
  [...runs.options].forEach((option,i)=>{option.disabled=rows[i].finished;option.selected=false;});
 }
 async function inspect(){
  settings.hidden=true;
  const result=await ui.run(api.doeExperiment,{action:'inspect'});
  if(result){settings.hidden=false;display(result);}
  return result;
 }
 async function apply(action){
  if(settings.hidden||form.hasAttribute('aria-busy'))return;
  const seedText=seed.value.trim(),randomSeed=Number(seedText);
  if(action==='rerandomize'&&(!/^\d+$/.test(seedText)||randomSeed>0xffffffff)){
   status.textContent='Enter a whole-number seed from 0 to 4294967295.';
   seed.focus();return;
  }
  const finish=[...runs.selectedOptions].map(option=>Number(option.value));
  const result=await ui.run(api.doeExperiment,{action,finish,...(action==='rerandomize'?{seed:randomSeed}:{}),
   ...(action==='replicate'?{copies:copies.valueAsNumber,registrationKey:document.defaultView.crypto.randomUUID()}:{})},{writes:true});
  if(result&&await inspect())status.textContent='Experiment schedule saved to the worksheet.';
 }
 start=button(document,'Start experiment',()=>apply('start'));
 record=button(document,'Mark selected runs complete',()=>apply('record'));
 complete=button(document,'Complete experiment',()=>apply('complete'));
 randomize=button(document,'Rerandomize unrun runs',()=>apply('rerandomize'));
 replicate=button(document,'Create replicated worksheet',()=>apply('replicate'));
 settings.append(start,record,randomize,complete,replicate);ui.attach();
 return {show:ui.show,open(dataset){
  ui.open(dataset);settings.hidden=true;
  if(!EXPERIMENT_DESIGN_VERSIONS.includes(dataset?.source.doe?.version)){status.textContent='Select a generated two-level factorial worksheet.';return;}
  inspect();
 }};
}
