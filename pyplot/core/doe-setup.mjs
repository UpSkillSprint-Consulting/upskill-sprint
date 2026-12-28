import {createTestForm} from './t-test-form.mjs';
import {DOE_RUN_COLUMNS,FACTORIAL,FACTORIAL_NAME,factorialAliases,factorialSchedule,factorialWorksheet,normalizeFactorialDesign} from './doe-design.mjs';
import {normalizeFactorialOptions} from './doe-factorial.mjs';
import {isTMeasurement} from './two-sample-t.mjs';

const counts=Array.from({length:7},(_,i)=>[String(i+2),String(i+2)]);
const defaults=[
 ['Temperature',150,170],['Dwell time',2,4],['Pressure',30,50],
];
const types=[['continuous','Continuous'],['categorical','Categorical']];
const letter=i=>String.fromCharCode(65+i);
function defineInteger(input,min,max,value){
 Object.assign(input,{min,max,step:1,value,required:true});
}
function labeledFactors(document,field,host,create){
 return Array.from({length:8},(_,i)=>{
  const section=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent='Factor '+letter(i);section.append(legend);host.append(section);
  return {section,...create(i,(label,type,items)=>field('Factor '+letter(i)+' '+label,type,items,section))};
 });
}

export function createDoeDesignView(config){
 const {document,api,onCreated,canCreate}=config,root=document.getElementById('pp-doe-design');
 const {field,section,note}=createTestForm(config,{method:'doe-design',name:'Create Design'});
 const form=document.createElement('form');
 const planning=section('Experiment'),title=field('Experiment name','text',null,planning),response=field('Response name','text',null,planning);
 title.value='Packaging seal experiment';response.value='Seal strength';
 const levels=section('Factors and levels'),count=field('Number of factors','',counts,levels);
 count.value='3';
 const factors=labeledFactors(document,field,levels,(i,input)=>{
  const factor={name:input('name','text'),type:input('type','',types),low:input('low level','number'),high:input('high level','number')};
  const [name,low,high]=defaults[i]??['Factor '+letter(i),-1,1];
  Object.assign(factor.name,{value:name,required:true,maxLength:80});
  Object.assign(factor.low,{value:low,step:'any',required:true});
  Object.assign(factor.high,{value:high,step:'any',required:true});
  return factor;
 });
 const design=section('Design and run order');
 const family=field('Design','',[['full','Full factorial'],['fraction','Regular fraction']],design);
 const generators=field('Signed generators','text',null,design);
 generators.placeholder='For example D=ABC or D=-AB, E=AC';
 const replicates=field('Corner replicates','number',null,design),centers=field('Centers per block','number',null,design);
 defineInteger(replicates,1,32,2);defineInteger(centers,0,64,4);
 const blocks=field('Block assignment','',[['one','One block'],['replicate','One block per replicate']],design);
 const randomized=field('Randomize within blocks','checkbox',null,design);randomized.checked=true;
 const seed=field('Random seed','number',null,design);defineInteger(seed,0,0xffffffff,42);
 const footer=document.createElement('div'),status=document.createElement('p'),create=document.createElement('button');
 const preview=document.createElement('details'),summary=document.createElement('summary'),previewBody=document.createElement('div');
 summary.textContent='Preview run schedule';preview.append(summary,previewBody);
 status.setAttribute('role','status');create.type='submit';create.textContent='Create design worksheet';
 const roots=[planning,levels,design,note()];
 roots.at(-1).textContent='Centers apply when all factors are continuous. Use zero centers for categorical factors.';
 footer.append(create,status);form.append(...roots,preview,footer);root.append(form);
 let ready=false,session=null,prepared=null,registration=null;
 function recipe(){
  const selected=factors.slice(0,Number(count.value)).map(({name,type,low,high})=>({name:name.value,type:type.value,
   low:type.value==='continuous'?low.valueAsNumber:low.value,high:type.value==='continuous'?high.valueAsNumber:high.value}));
  const equations=family.value==='full'?[]:generators.value.toUpperCase().replaceAll(/\s/g,'').split(',');
  const base=selected.length-equations.length;
  const terms=equations.map((equation,i)=>{
   const match=/^([A-H])=(-?)([A-H]{2,8})$/.exec(equation);
   if(!match||match[1]!==letter(base+i)||[...match[3]].some(factor=>factor>=letter(base))||
      new Set(match[3]).size!==match[3].length)
    throw new Error('Specify generated factors in order using distinct base factors, such as D=ABC.');
   return {mask:[...match[3]].reduce((mask,factor)=>mask|(1<<(factor.charCodeAt(0)-65)),0),sign:match[2]?-1:1};
  });
  return normalizeFactorialDesign({version:1,name:title.value,response:response.value,factors:selected,generators:terms,
   replicates:replicates.valueAsNumber,centersPerBlock:centers.valueAsNumber,blocks:blocks.value,seed:seed.valueAsNumber,randomize:randomized.checked});
 }
 function refresh(){
  for(const [i,factor] of factors.entries()){
   factor.section.hidden=i>=Number(count.value);
   const previous=factor.low.type,next=factor.type.value==='continuous'?'number':'text';
   if(next!==previous){
    factor.low.type=factor.high.type=next;
    factor.low.value=next==='text'?'Low':'-1';factor.high.value=next==='text'?'High':'1';
   }
  }
  generators.parentElement.hidden=family.value==='full';
  if(session)return;
  previewBody.replaceChildren();
  try{
   prepared=recipe();
   const {runs}=factorialSchedule(prepared),alias=factorialAliases(prepared),corners=runs.filter(row=>row.point==='Corner').length;
   status.textContent=runs.length+' planned runs · '+corners+' corners · '+(runs.length-corners)+' centers'+
    (alias.resolution?' · Resolution '+alias.resolution+' · Defining relation '+alias.relation.slice(1).map(({mask,sign})=>
     (sign<0?'−':'')+Array.from({length:prepared.factors.length},(_,i)=>mask&(1<<i)?letter(i):'').join('')).join(', '):'');
   if(preview.open){
    const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const name of ['Run order','Run ID','Block','Point',...prepared.factors.map(factor=>factor.name)]){
     const cell=document.createElement('th');cell.scope='col';cell.textContent=name;head.append(cell);
    }
    for(const run of runs.slice(0,20)){
     const row=body.insertRow();for(const value of [run.order,run.id,run.block,run.point,...run.settings])row.insertCell().textContent=value;
    }
    const note=document.createElement('p');note.textContent='Showing '+Math.min(20,runs.length)+' of '+runs.length+' planned runs.';
    previewBody.append(note,table);
   }
  }catch(error){prepared=null;status.textContent=error.message;}
  create.disabled=!ready||!prepared;
 }
 form.addEventListener('input',refresh);form.addEventListener('change',refresh);preview.addEventListener('toggle',refresh);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!ready||!prepared||session)return;
  if(!canCreate()){status.textContent='Finish the current worksheet edit before creating another worksheet.';return;}
  const input=factorialWorksheet(prepared),identity=JSON.stringify(prepared);
  if(registration?.identity!==identity)registration={identity,key:document.defaultView.crypto.randomUUID()};
  const task=session=new AbortController();
  const controls=[...form.elements].filter(input=>!input.disabled);
  for(const input of controls)input.disabled=true;
  status.textContent='Creating the experiment worksheet…';
  try{
   const dataset=await api.register(input,{registrationKey:registration.key,signal:task.signal});
   if(session!==task||!ready)return;
   registration=null;onCreated(dataset);
  }catch(error){if(session===task)status.textContent=error.message;}
  finally{if(session===task){session=null;for(const input of controls)input.disabled=false;create.disabled=false;}}
 });
 return {open(){refresh();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){session?.abort();registration=null;}
  refresh();
 }};
}

export function createFactorialSetup(config){
 const {field,section,fill,start}=createTestForm(config,{method:FACTORIAL,name:FACTORIAL_NAME});
 const response=field('Response','',[]),count=field('Number of factors','',counts);
 const factorFields=section('Factors and levels');
 const factors=labeledFactors(config.document,field,factorFields,(_,input)=>({
  column:input('column','',[]),low:input('low level','text'),high:input('high level','text'),
 }));
 const execution=section('Run information'),block=field('Block column','',[],execution),run=field('Run ID column','',[],execution);
 const terms=section('Model'),degree=field('Highest interaction order','',[['1','Main effects'],['2','Main effects and two-factor interactions'],['3','Through three-factor interactions']],terms);
 const confidence=field('Confidence level (%)','number',null,terms),curvature=field('Include center curvature if available','checkbox',null,terms);
 Object.assign(confidence,{min:50.01,max:99.99,step:'any',value:95,required:true});curvature.checked=true;
 let dataset;
 const selected=()=>factors.slice(0,Number(count.value));
 function readings(entry){
  const id=entry.column.value,column=dataset?.columns.find(column=>column.id===id);
  const raw=[entry.low.value.trim(),entry.high.value.trim()];
  return {id,levels:column&&isTMeasurement(column)&&raw.every(Boolean)?raw.map(Number):raw};
 }
 function query(selection){
  const entries=selected().map(readings),columnIds=[response.value,...entries.map(entry=>entry.id),...[block.value,run.value].filter(Boolean)];
  return {columnIds,selection,options:{factors:entries,blockColumnId:block.value||null,runColumnId:run.value||null,
   order:Math.min(Number(degree.value),Number(count.value)),confidence:confidence.valueAsNumber,curvature:curvature.checked}};
 }
 const frame=start({
  adopt(next){
   dataset=next;
   const columns=next?.columns??[];
   fill(response,columns.filter(isTMeasurement),'Choose a response');
   fill(block,columns,'None');fill(run,columns,'Use worksheet row');
   for(const entry of factors)fill(entry.column,columns,'Choose a factor');
   const recipe=next?.source.doe;
   if(!recipe)return;
   const byName=name=>columns.find(column=>column.name===name)?.id??'';
   count.value=String(recipe.factors.length);response.value=byName(recipe.response);
   block.value=byName(DOE_RUN_COLUMNS[3]);run.value=byName(DOE_RUN_COLUMNS[0]);
   degree.value=recipe.generators.length?'1':'2';
   recipe.factors.forEach((factor,i)=>{
    const entry=factors[i];entry.column.value=byName(factor.name);entry.low.value=factor.low;entry.high.value=factor.high;
   });
  },
  sync(busy){
   factors.forEach((entry,i)=>{
    entry.section.hidden=i>=Number(count.value);
    for(const input of [entry.column,entry.low,entry.high]){input.required=!entry.section.hidden;input.disabled=busy||entry.section.hidden;}
   });
   for(const control of [response,count,block,run,degree,confidence,curvature])control.disabled=busy;
   response.required=true;
  },
  problem(){
   try{
    const {columnIds,options}=query(null);
    normalizeFactorialOptions({columnIds,...options},response.value);
    return '';
   }catch(error){return error.message;}
  },
  query:(_,selection)=>query(selection),
  title:({result})=>result.response,
  restore(options){
   response.value=options.columnIds[0];count.value=String(options.factors.length);
   block.value=options.blockColumnId??'';run.value=options.runColumnId??'';degree.value=options.order;
   confidence.value=options.confidence;curvature.checked=options.curvature;
   options.factors.forEach(({id,levels},i)=>{
    const entry=factors[i];entry.column.value=id;[entry.low.value,entry.high.value]=levels;
   });
  },
 });
 return frame.setup;
}
