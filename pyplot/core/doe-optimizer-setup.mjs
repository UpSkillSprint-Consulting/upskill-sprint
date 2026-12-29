import {PB12_MAX_FACTORS} from './doe-screening.mjs';
import {createTestForm} from './t-test-form.mjs';
import {OPTIMIZER,OPTIMIZER_NAME,OPTIMIZER_MODES,OPTIMIZER_MAX_MODELS,optimizerFields,normalizeOptimizerOptions} from './doe-optimizer.mjs';

const selected=input=>[...input.selectedOptions].map(option=>option.value);
const show=(input,visible,busy)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;};
const readNumber=input=>input.value===''?null:input.valueAsNumber;
const nameOf=({levels},raw)=>raw.trim()===''?null:typeof levels?.[0]==='string'?raw: Number(raw);

function box(document,parent,label){
 const fieldset=document.createElement('fieldset'),legend=document.createElement('legend');
 legend.textContent=label;fieldset.append(legend);parent.append(fieldset);return {fieldset,legend};
}

export function createOptimizerSetup(config){
 const {document,getOptimizerFits=()=>[]}=config,{field,section,fill,start}=createTestForm(config,{method:OPTIMIZER,name:OPTIMIZER_NAME});
 const fitBox=section('Saved DOE fits'),fits=field('Saved response fits','',[],fitBox),note=document.createElement('p');
 fits.multiple=true;fits.size=6;
 note.textContent='Fit each response first, then choose compatible saved fits from the same worksheet revision.';
 fitBox.append(note);
 const goalBox=section('Response goals'),goals=Array.from({length:OPTIMIZER_MAX_MODELS},(_,i)=>{
  const label='Response '+(i+1),{fieldset,legend}=box(document,goalBox,label);
  const mode=field(label+' goal','',OPTIMIZER_MODES,fieldset),lower=field(label+' lower bound','number',null,fieldset),
   upper=field(label+' upper bound','number',null,fieldset),target=field(label+' target','number',null,fieldset),
   targetHigh=field(label+' upper target','number',null,fieldset),weight=field(label+' weight','number',null,fieldset),
   importance=field(label+' importance','number',null,fieldset);
  for(const control of [lower,upper,target,targetHigh,weight,importance])control.step='any';
  for(const control of [weight,importance])Object.assign(control,{min:.1,max:10,value:1});
  return {fieldset,legend,mode,lower,upper,target,targetHigh,weight,importance};
 });
 const factorsBox=section('Factor settings and sensitivity'),manual=field('Evaluate manual scenario','checkbox',null,factorsBox),
  sensitivity=field('Sensitivity factor','',[],factorsBox);
 const factors=Array.from({length:PB12_MAX_FACTORS},(_,i)=>{
  const label='Factor '+(i+1),{fieldset,legend}=box(document,factorsBox,label);
  const fixed=field(label+' fixed value','text',null,fieldset),low=field(label+' minimum','number',null,fieldset),
   high=field(label+' maximum','number',null,fieldset),step=field(label+' discrete step','number',null,fieldset),
   scenario=field(label+' scenario value','text',null,fieldset);
  for(const control of [low,high,step])control.step='any';
  return {fieldset,legend,fixed,low,high,step,scenario};
 });
 const search=section('Search and confirmation'),seed=field('Search seed','number',null,search),
  runs=field('Confirmation runs','number',null,search);
 Object.assign(seed,{min:0,max:0xffffffff,step:1,value:42,required:true});
 Object.assign(runs,{min:1,max:30,step:1,value:3,required:true});
 const label=document.createElement('label'),constraints=document.createElement('textarea'),description=document.createElement('p');
 label.className='pp-field';constraints.setAttribute('aria-label','Linear constraints (JSON)');constraints.rows=3;constraints.maxLength=4500;
 label.append('Linear constraints (JSON)',constraints);search.append(label,description);
 constraints.placeholder='[{"weights":[1,1],"max":10}]';
 description.textContent='Enter one numeric coefficient per factor, in order. The weighted sum must be at most max. Use zero for categorical factors.';
 let dataset,catalog=[],pinned=[],confirmation=null,previousModels=[];
 const entries=()=>[...pinned,...catalog.filter(item=>!pinned.some(saved=>saved.model.id===item.model.id))];
 const models=()=>selected(fits).map(id=>entries().find(item=>item.model.id===id)?.model).filter(Boolean);
 const fields=()=>models().length?optimizerFields(models()[0],dataset.columns):[];
 const choose=ids=>{for(const option of fits.options)option.selected=ids.includes(option.value);};
 const roleOptions=()=>entries().map(({model,name})=>({id:model.id,name:name??model.title}));
 function defaults(form,entry){
  const [low,high]=entry?.range??[];
  form.mode.value='maximize';form.lower.value=Number.isFinite(low)&&high>low?low:'';
  form.upper.value='';form.target.value=Number.isFinite(high)&&high>low?high:'';
  form.targetHigh.value='';form.weight.value=form.importance.value=1;
 }
 function sync(busy){
  const list=models(),active=fields();
  for(const input of [fits,manual,sensitivity,seed,runs,constraints])input.disabled=busy;
  goals.forEach((form,i)=>{
   const model=list[i];form.fieldset.hidden=!model;
   if(model&&previousModels[i]!==model.id)defaults(form,entries().find(entry=>entry.model.id===model.id));
   if(model)form.legend.textContent=model.title;
   for(const input of [form.mode,form.lower,form.upper,form.target,form.weight,form.importance])show(input,Boolean(model),busy);
   show(form.targetHigh,Boolean(model)&&form.mode.value==='band',busy);
  });
  previousModels=list.map(item=>item.id);
  factors.forEach((form,i)=>{
   const axis=active[i];form.fieldset.hidden=!axis;
   if(axis){
    form.legend.textContent=axis.name;
    form.fixed.placeholder=axis.levels?'Levels '+axis.levels.join(' / '):'Free';
    form.scenario.placeholder=form.fixed.placeholder;
   }
   for(const input of [form.low,form.high,form.step])show(input,Boolean(axis&&!axis.levels),busy);
   show(form.fixed,Boolean(axis),busy);show(form.scenario,Boolean(axis)&&manual.checked,busy);
  });
  fill(sensitivity,active.map((axis,i)=>({id:String(i),name:axis.name})));
  if(sensitivity.value===''&&active.length)sensitivity.value='0';
 }
 function query(selection){
  const modelList=models(),axis=fields();
  return {columnIds:modelList.map(model=>model.response),selection,options:{models:modelList,
   goals:goals.slice(0,modelList.length).map(form=>({mode:form.mode.value,lower:readNumber(form.lower),upper:readNumber(form.upper),
    target:readNumber(form.target),targetHigh:readNumber(form.targetHigh),weight:readNumber(form.weight),importance:readNumber(form.importance)})),
   rules:axis.map((field,i)=>{
    const item=factors[i];
    return {low:field.levels?null:readNumber(item.low),high:field.levels?null:readNumber(item.high),step:field.levels?null:readNumber(item.step),
     fixed:nameOf(field,item.fixed.value)};
   }),constraints:constraints.value.trim()?JSON.parse(constraints.value):[],
   seed:seed.valueAsNumber,confirmationRuns:runs.valueAsNumber,sensitivity:Number(sensitivity.value),
   scenario:manual.checked?axis.map((field,i)=>nameOf(field,factors[i].scenario.value)):null,confirmation}};
 }
 const frame=start({
  adopt(next){
   dataset=next;confirmation=null;pinned=[];catalog=next?getOptimizerFits(next):[];
   fill(fits,roleOptions());choose([]);
   constraints.value='';seed.value=42;runs.value=3;manual.checked=false;
   for(const item of factors)item.fixed.value=item.low.value=item.high.value=item.step.value=item.scenario.value='';
  },
  sync,
  problem(){
   try{const {options,columnIds}=query(null);normalizeOptimizerOptions(options,columnIds[0]);return '';}
   catch(error){return error instanceof SyntaxError?'Enter valid JSON for the linear constraints.':error.message;}
  },
  query:(_,selection)=>query(selection),title:({result})=>result.responses.map(response=>response.name).join(' / '),
  restore(options){
   pinned=options.models.map(model=>({model,name:model.title}));
   fill(fits,roleOptions());choose(options.models.map(model=>model.id));sync(false);
   options.goals.forEach((goal,i)=>{
    const form=goals[i];form.mode.value=goal.mode;
    for(const name of ['lower','upper','target','targetHigh','weight','importance'])form[name].value=goal[name]??'';
   });
   options.rules.forEach((rule,i)=>{
    for(const name of ['fixed','low','high','step'])factors[i][name].value=rule[name]??'';
    factors[i].scenario.value=options.scenario?.[i]??'';
   });
   manual.checked=Boolean(options.scenario);sensitivity.value=String(options.sensitivity);
   seed.value=options.seed;runs.value=options.confirmationRuns;confirmation=options.confirmation;
   constraints.value=options.constraints.length?JSON.stringify(options.constraints):'';
  },
 });
 return {...frame.setup,open(next,request,id){
  if(next){catalog=getOptimizerFits(next);pinned=[];fill(fits,roleOptions());}
  frame.setup.open(next,request,id);
 }};
}
