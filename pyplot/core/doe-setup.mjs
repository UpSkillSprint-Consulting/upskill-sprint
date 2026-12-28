import {createTestForm} from './t-test-form.mjs';
import {DOE_RUN_COLUMNS,FACTORIAL,FACTORIAL_NAME,factorialAliases,factorialLevels,factorialSchedule,factorialWorksheet,normalizeFactorialDesign} from './doe-design.mjs';
import {FACTORIAL_DIAGNOSTICS,factorialTerms,normalizeFactorialOptions} from './doe-factorial.mjs';
import {isTMeasurement} from './two-sample-t.mjs';
import {PB12_MAX_FACTORS,PB12_RUNS,plackettBurman12,screeningAliasCorrelations} from './doe-screening.mjs';

const counts=Array.from({length:PB12_MAX_FACTORS-1},(_,i)=>[String(i+2),String(i+2)]);
function limitFactors(count,screening){
 const maximum=screening?PB12_MAX_FACTORS:8;
 for(const option of count.options)option.hidden=option.disabled=Number(option.value)>maximum;
 if(Number(count.value)>maximum)count.value=String(maximum);
}
const defaults=[
 ['Temperature',150,170],['Dwell time',2,4],['Pressure',30,50],
];
const types=[['continuous','Continuous'],['categorical','Categorical']];
const letter=i=>String.fromCharCode(65+i);
const parseLevels=(value,numeric)=>{
 let labels;
 if(value.trim().startsWith('[')){
  try{labels=JSON.parse(value);}catch{return [];}
  if(!Array.isArray(labels)||labels.some(label=>!['string','number'].includes(typeof label)))return [];
 }else labels=value.split('|').map(part=>part.trim());
 return labels.map(label=>numeric?(String(label).trim()?Number(label):NaN):String(label));
};
const showLevels=levels=>levels.some(value=>typeof value==='string'&&(value.includes('|')||value.startsWith('[')))?
 JSON.stringify(levels):levels.join(' | ');
function showField(input,visible,busy=false){
 input.parentElement.hidden=!visible;
 input.disabled=busy||!visible;
}
function defineInteger(input,min,max,value){
 Object.assign(input,{min,max,step:1,value,required:true});
}
function labeledFactors(document,field,host,create){
 return Array.from({length:PB12_MAX_FACTORS},(_,i)=>{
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
  const factor={name:input('name','text'),type:input('type','',types),low:input('low level','number'),high:input('high level','number'),levels:input('levels (separate with |)','text')};
  const [name,low,high]=defaults[i]??['Factor '+letter(i),-1,1];
  Object.assign(factor.name,{value:name,required:true,maxLength:80});
  Object.assign(factor.low,{value:low,step:'any',required:true});
  Object.assign(factor.high,{value:high,step:'any',required:true});
  factor.levels.value=low+' | '+(low/2+high/2)+' | '+high;
  return factor;
 });
 const design=section('Design and run order');
 const family=field('Design','',[['full','Full factorial'],['fraction','Regular fraction'],['general','General full factorial'],['plackett-burman','Plackett–Burman (12 base runs)']],design);
 const generators=field('Signed generators','text',null,design);
 const foldover=field('Include full foldover','checkbox',null,design);
 generators.placeholder='For example D=ABC or D=-AB, E=AC';
 const replicates=field('Replicates','number',null,design),centers=field('Centers per block','number',null,design);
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
  const common={name:title.value,response:response.value,replicates:replicates.valueAsNumber,
   blocks:blocks.value,seed:seed.valueAsNumber,randomize:randomized.checked};
  if(family.value==='general')return normalizeFactorialDesign({...common,version:2,family:'general',
   factors:factors.slice(0,Number(count.value)).map(({name,type,levels})=>({name:name.value,
    levels:parseLevels(levels.value,type.value==='continuous')}))});
  const selected=factors.slice(0,Number(count.value)).map(({name,type,low,high})=>({name:name.value,type:type.value,
   low:type.value==='continuous'?low.valueAsNumber:low.value,high:type.value==='continuous'?high.valueAsNumber:high.value}));
  if(family.value==='plackett-burman')return normalizeFactorialDesign({...common,version:3,family:'plackett-burman',factors:selected,
   generators:[],centersPerBlock:0,foldover:foldover.checked});
  const equations=family.value==='full'?[]:generators.value.toUpperCase().replaceAll(/\s/g,'').split(',');
  const base=selected.length-equations.length;
  const terms=equations.map((equation,i)=>{
   const match=/^([A-H])=(-?)([A-H]{2,8})$/.exec(equation);
   if(!match||match[1]!==letter(base+i)||[...match[3]].some(factor=>factor>=letter(base))||
      new Set(match[3]).size!==match[3].length)
    throw new Error('Specify generated factors in order using distinct base factors, such as D=ABC.');
   return {mask:[...match[3]].reduce((mask,factor)=>mask|(1<<(factor.charCodeAt(0)-65)),0),sign:match[2]?-1:1};
  });
  return normalizeFactorialDesign({...common,version:1,factors:selected,generators:terms,centersPerBlock:centers.valueAsNumber});
 }
 function refresh(){
  if(session)return;
  const general=family.value==='general',screening=family.value==='plackett-burman';
  limitFactors(count,screening);
  for(const [i,factor] of factors.entries()){
   factor.section.hidden=i>=Number(count.value);
   for(const input of [factor.low,factor.high])showField(input,!general&&!factor.section.hidden);
   showField(factor.levels,general&&!factor.section.hidden);
   const previous=factor.low.type,next=factor.type.value==='continuous'?'number':'text';
   if(next!==previous){
    factor.low.type=factor.high.type=next;
    factor.low.value=next==='text'?'Low':'-1';factor.high.value=next==='text'?'High':'1';
   }
  }
  showField(generators,family.value==='fraction');
  showField(centers,!general&&!screening);showField(foldover,screening);
  roots.at(-1).hidden=general||screening;
  previewBody.replaceChildren();
  try{
   prepared=recipe();
   const {runs}=factorialSchedule(prepared),alias=factorialAliases(prepared),corners=runs.filter(row=>row.point==='Corner').length;
   status.textContent=runs.length+' planned runs · '+(general?runs.length/prepared.replicates+' treatment combinations':
    screening?PB12_RUNS+' screening runs per replicate'+(prepared.foldover?' plus '+PB12_RUNS+' foldover runs':''):
    corners+' corners · '+(runs.length-corners)+' centers')+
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
    if(screening){
     const rows=plackettBurman12(prepared.factors.length);
     const count=prepared.factors.length,main=factorialTerms(count,1),terms=factorialTerms(count,2);
     const peak=points=>Math.max(0,...screeningAliasCorrelations(points,terms)
      .filter(({first,second})=>main.includes(first)!==main.includes(second)).map(({correlation})=>Math.abs(correlation??0)));
     const folded=[...rows,...rows.map(row=>row.map(value=>-value))];
     const aliasNote=document.createElement('p');
     aliasNote.textContent='Largest absolute main effect to interaction correlation · Base '+peak(rows).toFixed(2)+' · Full foldover '+peak(folded).toFixed(2);
     previewBody.append(aliasNote);
    }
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
  finally{if(session===task){session=null;for(const input of controls)input.disabled=false;refresh();}}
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
 const family=field('Factorial model','',[['two-level','Two-level factorial'],['general','General factorial'],['screening','Plackett–Burman screening']]);
 const factorFields=section('Factors and levels');
 const factors=labeledFactors(config.document,field,factorFields,(_,input)=>({
  column:input('column','',[]),low:input('low level','text'),high:input('high level','text'),
  levels:input('levels (separate with |)','text'),
 }));
 const execution=section('Run information'),block=field('Block column','',[],execution),run=field('Run ID column','',[],execution);
 const terms=section('Model'),degree=field('Highest interaction order','',[
  ['1','Main effects'],['2','Through two-factor interactions'],['3','Through three-factor interactions'],
  ...Array.from({length:5},(_,i)=>[String(i+4),'Through '+(i+4)+'-factor interactions']),['custom','Select model terms'],
 ],terms);
 const manual=field('Model terms','',[],terms);manual.multiple=true;manual.size=7;
 const termHint=config.document.createElement('p');
 termHint.className='pp-note';termHint.textContent='Select terms using Ctrl or Command. Include every lower-order term of each selected interaction.';
 terms.append(termHint);
 const confidence=field('Confidence level (%)','number',null,terms),curvature=field('Include center curvature if available','checkbox',null,terms);
 Object.assign(confidence,{min:50.01,max:99.99,step:'any',value:95,required:true});curvature.checked=true;
 const diagnostic=section('Diagnostics'),plots=field('Diagnostic plots','',FACTORIAL_DIAGNOSTICS,diagnostic);
 plots.multiple=true;plots.size=6;plots.options[0].selected=true;
 const inspect=field('Residual factor','',[],diagnostic);
 const predict=section('Prediction'),predictEnabled=field('Predict a new run','checkbox',null,predict);
 const predictionFields=factors.map((_,i)=>field('Prediction level for factor '+letter(i),'',[],predict));
 let dataset,custom=false,fixedFamily=false;
 const selected=()=>factors.slice(0,Number(count.value));
 function readings(entry){
  const id=entry.column.value,column=dataset?.columns.find(column=>column.id===id);
  const numeric=Boolean(column&&isTMeasurement(column));
  if(family.value==='general')return {id,levels:parseLevels(entry.levels.value,numeric)};
  const raw=[entry.low.value.trim(),entry.high.value.trim()];
  return {id,levels:numeric&&raw.every(Boolean)?raw.map(Number):raw};
 }
 function query(selection){
  const entries=selected().map(readings),columnIds=[response.value,...entries.map(entry=>entry.id),...[block.value,run.value].filter(Boolean)];
  return {columnIds,selection,options:{factors:entries,blockColumnId:block.value||null,runColumnId:run.value||null,
   family:family.value,order:degree.value==='custom'?1:Math.min(Number(degree.value),Number(count.value)),
   ...(degree.value==='custom'?{terms:[...manual.selectedOptions].map(option=>Number(option.value))}:{}),
   diagnostics:[...plots.selectedOptions].map(option=>option.value),...(inspect.value?{diagnosticFactor:inspect.value}:{}),
   ...(predictEnabled.checked?{prediction:entries.map(({levels},i)=>{
    const value=predictionFields[i].value;
    return value==='center'?levels[0]/2+levels[1]/2:value===''?null:levels[Number(value)];
   })}:{}),confidence:confidence.valueAsNumber,curvature:curvature.checked}};
 }
 const frame=start({
  adopt(next){
   dataset=next;
   const columns=next?.columns??[];
   fill(response,columns.filter(isTMeasurement),'Choose a response');
   fill(block,columns,'None');fill(run,columns,'Use worksheet row');
   for(const entry of factors)fill(entry.column,columns,'Choose a factor');
   const recipe=next?.source.doe;fixedFamily=Boolean(recipe);custom=false;
   family.value=recipe?.family==='general'?'general':recipe?.family==='plackett-burman'?'screening':'two-level';
   if(!recipe)return;
   const byName=name=>columns.find(column=>column.name===name)?.id??'';
   count.value=String(recipe.factors.length);response.value=byName(recipe.response);
   block.value=byName(DOE_RUN_COLUMNS[3]);run.value=byName(DOE_RUN_COLUMNS[0]);
   degree.value=recipe.generators?.length||recipe.family==='plackett-burman'?'1':'2';
   recipe.factors.forEach((factor,i)=>{
    const entry=factors[i],levels=factorialLevels(factor);entry.column.value=byName(factor.name);
    [entry.low.value,entry.high.value]=levels;entry.levels.value=showLevels(levels);
   });
  },
  sync(busy){
   const general=family.value==='general',screening=family.value==='screening';
   limitFactors(count,screening);
   for(const option of degree.options)option.hidden=option.disabled=screening&&Number(option.value)>2;
   if(screening&&Number(degree.value)>2)degree.value='1';
   const entries=selected().map(readings);
   const termOptions=factorialTerms(entries.length,screening?2:entries.length).map(mask=>({id:String(mask),
    name:entries.flatMap(({id},i)=>mask&(1<<i)?[dataset?.columns.find(column=>column.id===id)?.name??letter(i)]:[]).join(' × ')}));
   const desired=degree.value==='custom';
   fill(manual,termOptions);
   if(desired&&!custom&&!manual.selectedOptions.length)for(const option of manual.options)
    option.selected=(Number(option.value)&(Number(option.value)-1))===0;
   custom=desired;
   showField(manual,custom,busy);termHint.hidden=!custom;
   fill(inspect,entries.filter(({id})=>id).map(({id})=>dataset.columns.find(column=>column.id===id)));
   if(!inspect.value&&inspect.options.length)inspect.selectedIndex=0;
   showField(inspect,[...plots.selectedOptions].some(option=>option.value==='factor'),busy);
   for(const [i,input] of predictionFields.entries()){
    const levels=entries[i]?.levels??[],settings=levels.map((level,j)=>({id:String(j),name:String(level)}));
    if(!general&&!screening&&levels.length===2&&levels.every(Number.isFinite))
     settings.push({id:'center',name:String(levels[0]/2+levels[1]/2)+' (center)'});
    fill(input,settings,'Choose a level');
    showField(input,predictEnabled.checked&&i<entries.length,busy);
   }
   factors.forEach((entry,i)=>{
    entry.section.hidden=i>=Number(count.value);
    entry.column.disabled=busy||entry.section.hidden;
    for(const input of [entry.low,entry.high])showField(input,!general&&!entry.section.hidden,busy);
    showField(entry.levels,general&&!entry.section.hidden,busy);
   });
   for(const control of [response,count,block,run,degree,confidence,plots,predictEnabled])control.disabled=busy;
   family.disabled=busy||fixedFamily;showField(curvature,!general&&!screening,busy);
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
   block.value=options.blockColumnId??'';run.value=options.runColumnId??'';
   family.value=options.family??'two-level';degree.value=options.terms?'custom':String(options.order);
   confidence.value=options.confidence;curvature.checked=options.curvature;
   options.factors.forEach(({id,levels},i)=>{
    const entry=factors[i];entry.column.value=id;[entry.low.value,entry.high.value]=levels;entry.levels.value=showLevels(levels);
   });
   for(const option of plots.options)option.selected=(options.diagnostics??['fits']).includes(option.value);
   predictEnabled.checked=Boolean(options.prediction);
   frame.sync();
   for(const option of manual.options)option.selected=Boolean(options.terms?.includes(Number(option.value)));
   if(options.diagnosticFactor)inspect.value=options.diagnosticFactor;
   options.prediction?.forEach((value,i)=>{
    const index=options.factors[i].levels.indexOf(value);predictionFields[i].value=index<0?'center':String(index);
   });
  },
 });
 return frame.setup;
}
