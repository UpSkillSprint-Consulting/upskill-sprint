import {createTestForm} from './t-test-form.mjs';
import {doeDisplayText} from './doe-display.mjs';
import {MIXTURE,MIXTURE_DRAFT,MIXTURE_NAME,MIXTURE_FAMILIES,MIXTURE_NAMES,MIXTURE_UNITS,
 mixtureRunCells,mixtureSchedule,mixtureWorksheet} from './doe-mixture-design.mjs';
import {MIXTURE_MODELS,mixturePairs,normalizeMixtureOptions} from './doe-mixture.mjs';
import {isTMeasurement} from './two-sample-t.mjs';

const counts=(from,to)=>Array.from({length:to-from+1},(_,i)=>[String(from+i),String(from+i)]);
const fieldSet=(document,parent,label)=>{
 const box=document.createElement('fieldset'),legend=document.createElement('legend');
 legend.textContent=label;box.append(legend);parent.append(box);return box;
};
const show=(control,visible,disabled=false)=>{
 control.parentElement.hidden=!visible;control.disabled=!visible||disabled;
};
function integer(input,min,max,value){
 Object.assign(input,{min,max,step:1,value,required:true});
}
const raw=text=>text.trim()?text.split('|').map(value=>value.trim()):[];
const values=(text,numeric)=>raw(text).map(value=>numeric?(value===''?NaN:Number(value)):value);
const numberOr=(input,fallback)=>input.value===''?fallback:input.valueAsNumber;
const constraintsFrom=input=>input.value.trim()?JSON.parse(input.value):[];
function constraintsField(document,parent){
 const wrap=document.createElement('label');
 wrap.className='pp-field';
 const input=document.createElement('textarea');
 input.setAttribute('aria-label','Linear constraints (JSON)');
 input.placeholder='[{"weights":[1,0.5,0],"max":0.7}]';
 input.maxLength=4096;input.rows=3;
 wrap.append('Linear constraints (JSON)',input);parent.append(wrap);
 const note=document.createElement('p');
 note.textContent='Each inequality uses one coefficient per component in order. The weighted sum of proportions must be at most max. Negate both sides to specify a lower bound.';
 parent.append(note);
 return {input,note};
}
function componentsForm(document,field,section,columns=false){
 return Array.from({length:6},(_,i)=>{
  const title='Component '+String.fromCharCode(65+i),box=fieldSet(document,section,title);
  const name=columns?field(title+' column','',[],box):field(title+' name','text',null,box);
  if(!columns){name.value=title;name.required=true;name.maxLength=80;}
  const low=field(title+' lower proportion','number',null,box),high=field(title+' upper proportion','number',null,box);
  Object.assign(low,{min:0,max:1,step:'any',value:0,required:true});
  Object.assign(high,{min:0,max:1,step:'any',value:1,required:true});
  return {box,name,low,high};
 });
}
function table(document,headers,rows){
 const wrapper=document.createElement('div');wrapper.className='pp-table-scroll';
 const body=document.createElement('table'),top=body.createTHead().insertRow(),group=body.createTBody();
 headers.forEach(title=>{const cell=document.createElement('th');cell.scope='col';cell.textContent=title;top.append(cell);});
 for(const values of rows){const row=group.insertRow();for(const value of values)row.insertCell().textContent=doeDisplayText(value);}
 wrapper.append(body);return wrapper;
}

export function createMixtureDesignView(config){
 const {document,api,onCreated,canCreate}=config,root=document.getElementById('pp-'+MIXTURE_DRAFT);
 const {field,section}=createTestForm(config,{method:MIXTURE_DRAFT,name:'Create Mixture Design'});
 const form=document.createElement('form'),experiment=section('Experiment');
 const family=field('Design','',MIXTURE_FAMILIES,experiment),name=field('Experiment name','text',null,experiment),
  response=field('Response name','text',null,experiment),units=field('Worksheet units','',MIXTURE_UNITS,experiment);
 for(const [input,value] of [[name,'Blend experiment'],[response,'Quality']])Object.assign(input,{value,required:true,maxLength:80});
 const region=section('Components and bounds'),count=field('Number of components','',counts(2,6),region);
 count.value='3';
 const parts=componentsForm(document,field,region),constraint=constraintsField(document,region);
 const design=section('Design and run order'),degree=field('Design degree','number',null,design);
 integer(degree,1,10,2);
 const regionCentroid=field('Include region centroid','checkbox',null,design);
 const augment=field('Add interior blends','checkbox',null,design),replicates=field('Replicates','number',null,design);
 integer(replicates,1,12,1);
 const blocks=field('Block assignment','',[['one','One block'],['replicate','One block per replicate']],design);
 const random=field('Randomize within blocks','checkbox',null,design),seed=field('Random seed','number',null,design);
 random.checked=true;integer(seed,0,0xffffffff,42);
 const crossing=section('Mixture amount and process variables'),totals=field('Total mixture amounts (separate with |)','text',null,crossing);
 totals.value='1';totals.required=true;
 const processCount=field('Number of process variables','',counts(0,2),crossing);
 const process=Array.from({length:2},(_,i)=>{
  const label='Process variable '+(i+1),box=fieldSet(document,crossing,label);
  const name=field(label+' name','text',null,box),type=field(label+' type','',[['numeric','Numeric'],['text','Categorical']],box),
   levels=field(label+' levels (separate with |)','text',null,box);
  name.value=label;levels.value='0 | 1';
  return {box,name,type,levels};
 });
 const preview=document.createElement('details'),previewLabel=document.createElement('summary'),body=document.createElement('div');
 previewLabel.textContent='Preview mixture run schedule';preview.append(previewLabel,body);
 const reload=document.createElement('button');reload.type='button';reload.textContent='Load selected mixture design';experiment.append(reload);
 const status=document.createElement('p'),create=document.createElement('button');
 status.setAttribute('role','status');create.type='submit';create.textContent='Create mixture worksheet';
 form.append(experiment,region,design,crossing,preview,status,create);root.append(form);
 let ready=false,busy=null,saved=null,prepared=null,registration=null;
 function read(){
  const extreme=family.value==='extreme-vertices';
  return {version:9,name:name.value,response:response.value,units:units.value,family:family.value,
   degree:degree.valueAsNumber,augment:augment.checked,regionCentroid:extreme&&regionCentroid.checked,
   replicates:replicates.valueAsNumber,blocks:blocks.value,
   randomize:random.checked,seed:seed.valueAsNumber,totals:values(totals.value,true),
   components:parts.slice(0,Number(count.value)).map(part=>({name:part.name.value,low:part.low.valueAsNumber,high:extreme?part.high.valueAsNumber:1})),
   constraints:extreme?constraintsFrom(constraint.input):[],
   process:process.slice(0,Number(processCount.value)).map(item=>({name:item.name.value,levels:values(item.levels.value,item.type.value==='numeric')}))};
 }
 function sync(){
  if(busy)return;
  const extreme=family.value==='extreme-vertices';
  reload.hidden=!saved;
  degree.max=extreme?2:10;
  show(regionCentroid,extreme);
  show(degree,family.value!=='simplex-centroid');show(constraint.input,extreme);constraint.note.hidden=!extreme;
  parts.forEach((part,i)=>{
   const active=i<Number(count.value);
   part.box.hidden=!active;for(const input of [part.name,part.low])show(input,active);
   show(part.high,active&&extreme);
  });
  process.forEach((item,i)=>{
   const active=i<Number(processCount.value);item.box.hidden=!active;
   for(const input of [item.name,item.type,item.levels])show(input,active);
  });
  body.replaceChildren();prepared=null;
  try{
   const {recipe,runs}=mixtureSchedule(read());prepared=recipe;
   const distinct=new Set(runs.map(run=>JSON.stringify(run.point))).size;
   status.textContent=runs.length+' planned runs · '+distinct+' distinct blends';
   if(preview.open)body.append(table(document,[...MIXTURE_NAMES,...recipe.components.map(item=>item.name),...recipe.process.map(item=>item.name)],runs.slice(0,24).map(mixtureRunCells)));
  }catch(error){status.textContent=error instanceof SyntaxError?'Enter valid JSON for the linear constraints.':error.message;}
  create.disabled=!ready||!prepared;
 }
 reload.addEventListener('click',()=>{
  if(!saved)return;
  name.value=saved.name;response.value=saved.response;units.value=saved.units;family.value=saved.family;
  degree.value=saved.degree;count.value=String(saved.components.length);totals.value=saved.totals.join(' | ');
  constraint.input.value=saved.constraints.length?JSON.stringify(saved.constraints):'';
  saved.components.forEach(({name,low,high},i)=>{parts[i].name.value=name;parts[i].low.value=low;parts[i].high.value=high;});
  processCount.value=String(saved.process.length);
  saved.process.forEach(({name,levels},i)=>{
   process[i].name.value=name;process[i].type.value=typeof levels[0]==='string'?'text':'numeric';process[i].levels.value=levels.join(' | ');
  });
  augment.checked=saved.augment;regionCentroid.checked=Boolean(saved.regionCentroid);
  replicates.value=saved.replicates;blocks.value=saved.blocks;random.checked=saved.randomize;seed.value=saved.seed;sync();
 });
 form.addEventListener('input',sync);form.addEventListener('change',sync);preview.addEventListener('toggle',sync);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!ready||!prepared||busy)return;
  if(!canCreate()){status.textContent='Finish the active worksheet edit before creating a mixture.';return;}
  const key=JSON.stringify(prepared);
  if(registration?.key!==key)registration={key,id:document.defaultView.crypto.randomUUID()};
  const task=busy=new AbortController(),controls=[...form.elements].filter(control=>!control.disabled);
  controls.forEach(control=>control.disabled=true);
  try{
   const created=await api.register(mixtureWorksheet(prepared),{signal:task.signal,registrationKey:registration.id});
   if(task===busy&&ready){registration=null;onCreated(created);}
  }catch(error){if(task===busy)status.textContent=error.message;}
  finally{if(task===busy){busy=null;controls.forEach(control=>control.disabled=false);sync();}}
 });
 return {open(dataset){saved=dataset?.source.doe?.version===9?dataset.source.doe:null;sync();},show(state){
  ready=state==='ready';root.hidden=!ready;if(!ready){busy?.abort();registration=null;}sync();
 }};
}

export function createMixtureSetup(config){
 const {document}=config,{field,section,fill,start}=createTestForm(config,{method:MIXTURE,name:MIXTURE_NAME});
 const data=section('Response and units'),response=field('Response','',[],data),units=field('Worksheet units','',MIXTURE_UNITS,data),
  block=field('Block column','',[],data);
 const region=section('Component columns and bounds'),count=field('Number of components','',counts(2,6),region);
 const parts=componentsForm(document,field,region,true),constraint=constraintsField(document,region);
 const modifiers=section('Mixture amount and process variables'),totalColumn=field('Total amount column','',[],modifiers),
  amounts=field('Mixture totals (separate with |)','text',null,modifiers),processCount=field('Number of process variables','',counts(0,2),modifiers);
 const process=Array.from({length:2},(_,i)=>{
  const title='Process variable '+(i+1),box=fieldSet(document,modifiers,title);
  return {box,column:field(title+' column','',[],box),levels:field(title+' levels (separate with |)','text',null,box)};
 });
 const model=section('Model'),degree=field('Scheffé model','',MIXTURE_MODELS,model),basis=field('Model basis','',
  [['proportion','Actual proportions'],['pseudo','Lower-bound pseudocomponents']],model);
 const omitted=field('Omit mixture product terms','',[],model);omitted.multiple=true;omitted.size=5;
 const confidence=field('Confidence level (%)','number',null,model),quadratic=field('Include amount curvature','checkbox',null,model),
  crossed=field('Include modifier interactions and cross nonlinear blend terms','checkbox',null,model);
 Object.assign(confidence,{min:50.01,max:99.99,step:'any',value:95,required:true});degree.value='quadratic';
 const display=section('Ternary slice and trace'),kind=field('View','',
  [['ternary','Ternary contour'],['3d','Ternary 3D surface'],['trace','Response trace'],['diagnostics','Residuals versus fitted']],display);
 const direction=field('Trace direction','',[['cox','Cox (actual proportions)'],['piepel','Piepel (pseudocomponents)']],display);
 const axes=['First','Second','Third'].map(label=>field(label+' ternary component','',[],display));
 const heldAmount=field('Held total amount','',[],display),
  heldProcess=Array.from({length:2},(_,i)=>field('Held process variable '+(i+1),'',[],display));
 const amountOverride=field('Custom held amount','number',null,display),processOverride=heldProcess.map((_,i)=>
  field('Custom held value for process variable '+(i+1),'number',null,display));
 for(const input of [amountOverride,...processOverride])input.step='any';
 const reference=field('Reference proportions (separate with |)','text',null,display);
 reference.placeholder='Defaults to the design center';
 const goals=section('Prediction'),predict=field('Prediction proportions (separate with |)','text',null,goals);
 predict.placeholder='Uses the held process and amount settings';
 let dataset,saved;
 const active=()=>parts.slice(0,Number(count.value));
 const modifiersRead=()=>process.slice(0,Number(processCount.value)).map(entry=>{
  const numeric=isTMeasurement(dataset?.columns.find(item=>item.id===entry.column.value)??{});
  return {id:entry.column.value,levels:values(entry.levels.value,numeric)};
 });
 function query(selection){
  const components=active().map(item=>({id:item.name.value,name:dataset?.columns.find(column=>column.id===item.name.value)?.name??'',
   low:item.low.valueAsNumber,high:item.high.valueAsNumber}));
  const mods=modifiersRead(),levels=values(amounts.value,true),hold=mods.map(({levels},i)=>
   levels.every(Number.isFinite)?numberOr(processOverride[i],levels[Number(heldProcess[i].value)]):levels[Number(heldProcess[i].value)]);
  const amount=levels.length>1?numberOr(amountOverride,levels[Number(heldAmount.value)]):levels[0];
  const viewAxes=components.length===2?[0,1]:axes.map(item=>item.value===''?-1:Number(item.value));
  const columnIds=[response.value,...components.map(item=>item.id),...mods.map(item=>item.id),...[totalColumn.value,block.value].filter(Boolean)];
  return {columnIds,selection,options:{components,constraints:constraintsFrom(constraint.input),units:units.value,basis:basis.value,model:degree.value,
   confidence:confidence.valueAsNumber,process:mods,totalColumnId:totalColumn.value||null,fixedTotal:levels[0],amountLevels:levels,
   quadraticAmount:levels.length>=3&&quadratic.checked,crossed:crossed.checked,blockColumnId:block.value||null,
   omitPairs:degree.value==='linear'?[]:[...omitted.selectedOptions].map(item=>item.value),
   view:{kind:kind.value,axes:viewAxes,direction:direction.value,process:hold,amount},
   ...(reference.value.trim()?{reference:values(reference.value,true)}:{}),
   ...(predict.value.trim()?{prediction:{point:values(predict.value,true),process:hold,amount}}:{})}};
 }
 function selectors(options){
  options.components.forEach(({id,low,high},i)=>{parts[i].name.value=id;parts[i].low.value=low;parts[i].high.value=high;});
  options.process.forEach(({id,levels},i)=>{process[i].column.value=id;process[i].levels.value=levels.join(' | ');});
  count.value=String(options.components.length);processCount.value=String(options.process.length);
  units.value=options.units;amounts.value=options.amountLevels.join(' | ');totalColumn.value=options.totalColumnId??'';
  block.value=options.blockColumnId??'';constraint.input.value=options.constraints?.length?JSON.stringify(options.constraints):'';
 }
 const frame=start({
  adopt(next){
   dataset=next;saved=next?.source.doe?.version===9?next.source.doe:null;
   const columns=next?.columns??[],numeric=columns.filter(isTMeasurement);
   fill(response,numeric,'Choose a response');fill(block,columns,'None');fill(totalColumn,numeric,'Fixed total');
   for(const item of parts)fill(item.name,numeric,'Choose a component');
   for(const item of process)fill(item.column,columns,'Choose a process column');
   count.value='3';processCount.value='0';amounts.value='1';units.value='proportion';
   reference.value=predict.value=constraint.input.value=amountOverride.value='';
   for(const input of processOverride)input.value='';
   kind.value='ternary';
   for(const part of parts){part.low.value=0;part.high.value=1;}
   if(saved){
    const byName=name=>columns.find(column=>column.name===name)?.id??'';
    selectors({components:saved.components.map(component=>({...component,id:byName(component.name)})),
     process:saved.process.map(item=>({...item,id:byName(item.name)})),units:saved.units,amountLevels:saved.totals,
     totalColumnId:byName(MIXTURE_NAMES[6]),blockColumnId:byName(MIXTURE_NAMES[3]),constraints:saved.constraints});
    response.value=byName(saved.response);
   }
  },
  sync(busy){
   const locked=busy||Boolean(saved),selected=active(),mods=modifiersRead(),totals=values(amounts.value,true);
   for(const input of [units,count,block,totalColumn,amounts,processCount,constraint.input])input.disabled=locked;
   for(const input of [response,degree,basis,confidence,kind,heldAmount,reference,predict])input.disabled=busy;
   parts.forEach((item,i)=>{
    item.box.hidden=i>=selected.length;
    for(const input of [item.name,item.low,item.high])show(input,!item.box.hidden,locked);
   });
   process.forEach((item,i)=>{
    item.box.hidden=i>=mods.length;show(item.column,!item.box.hidden,locked);show(item.levels,!item.box.hidden,locked);
    fill(heldProcess[i],(mods[i]?.levels??[]).map((level,j)=>({id:String(j),name:String(level)})));
    if(!heldProcess[i].value&&mods[i]?.levels.length)heldProcess[i].value='0';
    show(heldProcess[i],i<mods.length,busy);
    show(processOverride[i],Boolean(mods[i]?.levels.length&&mods[i].levels.every(Number.isFinite)),busy);
   });
   fill(heldAmount,totals.map((value,i)=>({id:String(i),name:String(value)})));
   if(!heldAmount.value&&totals.length)heldAmount.value='0';
   show(amountOverride,totals.length>1,busy);
   show(quadratic,totals.length>=3,busy);show(crossed,totals.length>1||mods.length>0,busy);
   for(const option of kind.options)option.hidden=option.disabled=selected.length<3&&['ternary','3d'].includes(option.value);
   if(kind.selectedOptions[0]?.disabled)kind.value='trace';
   show(direction,kind.value==='trace',busy);
   const names=selected.map((item,i)=>dataset?.columns.find(column=>column.id===item.name.value)?.name??'Component '+(i+1));
   fill(omitted,mixturePairs(selected.length).map(id=>({id,name:id.split(':').map(index=>names[Number(index)]).join(' × ')})));
   show(omitted,degree.value!=='linear',busy);
   for(const [i,input] of axes.entries()){
    fill(input,selected.map((item,j)=>({id:String(j),name:dataset?.columns.find(column=>column.id===item.name.value)?.name??'Component '+(j+1)})));
    if(!input.value)input.value=String(i);
    show(input,selected.length>=3,busy);
   }
  },
  problem(){
   try{const {columnIds,options}=query(null);normalizeMixtureOptions({columnIds,...options},response.value);return '';}
   catch(error){return error instanceof SyntaxError?'Enter valid JSON for the linear constraints.':error.message;}
  },
  query:(_,selection)=>query(selection),title:({result})=>result.response,
  restore(options){
   selectors(options);response.value=options.columnIds[0];degree.value=options.model;basis.value=options.basis;
   confidence.value=options.confidence;quadratic.checked=options.quadraticAmount;crossed.checked=options.crossed;
   reference.value=options.reference?.join(' | ')??'';predict.value=options.prediction?.point.join(' | ')??'';
   kind.value=options.view?.kind??'diagnostics';direction.value=options.view?.direction??'cox';
   frame.sync();
   for(const option of omitted.options)option.selected=options.omitPairs.includes(option.value);
   options.view?.axes.forEach((value,i)=>{axes[i].value=String(value);});
   if(options.view){
    const at=options.amountLevels.indexOf(options.view.amount);heldAmount.value=String(Math.max(0,at));
    amountOverride.value=at<0?options.view.amount:'';
    options.view.process.forEach((value,i)=>{
     const index=options.process[i].levels.indexOf(value);heldProcess[i].value=String(Math.max(0,index));
     processOverride[i].value=index<0?value:'';
    });
   }
  },
 });
 return frame.setup;
}
