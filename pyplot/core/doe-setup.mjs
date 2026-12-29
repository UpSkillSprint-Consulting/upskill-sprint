import {surfaceFamily,surfaceMode} from './doe-surface.mjs';
import {createTestForm} from './t-test-form.mjs';
import {DOE_RUN_COLUMNS,SPLIT_PLOT_COLUMNS,FACTORIAL,FACTORIAL_NAME,designFamily,factorialAliases,factorialLevels,factorialSchedule,factorialWorksheet,normalizeFactorialDesign} from './doe-design.mjs';
import {FACTORIAL_DIAGNOSTICS,factorialTerms,normalizeFactorialOptions} from './doe-factorial.mjs';
import {DOE_RESPONSES} from './doe-response.mjs';
import {isTMeasurement} from './two-sample-t.mjs';
import {PB12_MAX_FACTORS,PB12_RUNS,plackettBurman12,screeningAliasCorrelations} from './doe-screening.mjs';

import {compareScreeningDesigns,DEFAULT_DOE_PLANNING,screeningPower} from './doe-planning.mjs';

const textNode=(document,tag,text)=>Object.assign(document.createElement(tag),{textContent:String(text)});
function makeButton(document,label,action){
 const button=textNode(document,'button',label);button.type='button';
 if(action)button.addEventListener('click',action);
 return button;
}
function reportTable(document,caption,headers,rows){
 const container=document.createElement('div');container.className='pp-table-scroll';
 const table=document.createElement('table'),top=table.createTHead().insertRow(),body=table.createTBody();
 table.createCaption().textContent=caption;
 for(const label of headers){const th=textNode(document,'th',label);th.scope='col';top.append(th);}
 for(const values of rows){
  const row=body.insertRow();
  for(const value of values){const cell=row.insertCell();if(value instanceof document.defaultView.Node)cell.append(value);else cell.textContent=String(value);}
 }
 container.append(table);return container;
}

const counts=Array.from({length:PB12_MAX_FACTORS-1},(_,i)=>[String(i+2),String(i+2)]);
function limitFactors(count,screening){
 const maximum=screening?PB12_MAX_FACTORS:8;
 for(const option of count.options)option.hidden=option.disabled=Number(option.value)>maximum;
 if(Number(count.value)>maximum)count.value=String(maximum);
}
const defaults=[
 ['Temperature',150,170],['Dwell time',2,4],['Pressure',30,50],
];
const alphaModes=[['rotatable','Rotatable'],['face','Face-centered'],['manual','Custom alpha']];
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
function fillHardFactors(select,entries,selected){
 const current=selected??[...select.selectedOptions].map(option=>Number(option.value));
 const Option=select.ownerDocument.defaultView.Option;
 select.replaceChildren(...entries.map(([index,name])=>new Option('Factor '+letter(index)+' · '+(name||letter(index)),String(index),false,current.includes(index))));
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
 const {document,api,onCreated,canCreate,onDraftChange}=config,root=document.getElementById('pp-doe-design');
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
 const family=field('Design','',[['full','Full factorial'],['fraction','Regular fraction'],['general','General full factorial'],['plackett-burman','Plackett–Burman (12 base runs)'],['definitive','Definitive screening'],['split-plot','Two-level split-plot'],['central-composite','Central composite'],['box-behnken','Box–Behnken']],design);
 const generators=field('Signed generators','text',null,design);
 const foldover=field('Include full foldover','checkbox',null,design);
 const separateFoldover=field('Separate foldover blocks','checkbox',null,design);
 separateFoldover.checked=true;
 generators.placeholder='For example D=ABC or D=-AB, E=AC';
 const replicates=field('Replicates','number',null,design),centers=field('Centers per block','number',null,design);
 const screeningCenters=field('Screening center runs per replicate','number',null,design);
 defineInteger(replicates,1,32,2);defineInteger(centers,0,64,4);defineInteger(screeningCenters,0,64,0);
 const surfaceSettings=section('Response-surface design');
 const alphaMode=field('Alpha mode','',[...alphaModes,['orthogonal','Orthogonal blocks']],surfaceSettings),alpha=field('Custom alpha','number',null,surfaceSettings);
 Object.assign(alpha,{min:1,max:4,value:2,step:'any',required:true});
 const inscribed=field('Inscribe within the entered bounds','checkbox',null,surfaceSettings);
 const separateAxial=field('Place axial runs in separate blocks','checkbox',null,surfaceSettings);
 const axialCenters=field('Center runs with axial points','number',null,surfaceSettings);
 defineInteger(axialCenters,0,32,2);
 const splitSettings=section('Split-plot randomization');
 const wholeReplicates=field('Whole-plot replicates','number',null,splitSettings);
 const subplotReplicates=field('Subplot replicates per whole plot','number',null,splitSettings);
 const hard=field('Hard-to-change factors','',[],splitSettings);
 splitSettings.append(textNode(document,'p','Whole plots are randomized within each block. Subplots are randomized separately inside each whole plot.'));
 const splitKind=field('Split-plot design','',[['full','Full factorial'],['fraction','Regular fraction']],splitSettings);
 defineInteger(wholeReplicates,1,32,2);defineInteger(subplotReplicates,1,16,1);
 hard.multiple=true;hard.size=4;
 const blocks=field('Block assignment','',[['one','One block'],['replicate','One block per replicate'],['generated','Block generators']],design);
 const generatedBlocks=field('Block generators','text',null,design);
 generatedBlocks.placeholder='ABC or ABC, ABD';
 const randomized=field('Randomize within blocks','checkbox',null,design);randomized.checked=true;
 const seed=field('Random seed','number',null,design);defineInteger(seed,0,0xffffffff,42);
 const planningTools=section('Quick Design and power');
 const planningFields=Object.fromEntries([
  ['effect','Detectable low-to-high effect',.000001,1e12],['sigma','Response standard deviation',.000001,1e12],
  ['alpha','Significance level',.001,.25],['target','Target power',.05,.999],['budget','Maximum planned runs',1,4096],
 ].map(([key,label,min,max])=>{
  const input=field(label,'number',null,planningTools);
  Object.assign(input,{min,max,step:key==='budget'?1:'any',value:DEFAULT_DOE_PLANNING[key]});
  return [key,input];
 }));
 const objective=field('Experiment objective','',[['screen','Screen main effects'],['interactions','Estimate interactions'],['curvature','Find curvature']],planningTools);
 const planActions=document.createElement('div'),comparison=document.createElement('div');
 const compare=makeButton(document,'Compare screening designs'),power=makeButton(document,'Calculate power');
 planActions.className='pp-actions';planActions.append(compare,power);comparison.setAttribute('aria-live','polite');
 planningTools.append(planActions,comparison);
 const loadPlan=makeButton(document,'Load selected worksheet design');
 const saveDraft=makeButton(document,'Save draft to project'),discardDraft=makeButton(document,'Remove saved draft');
 planning.append(loadPlan);
 const footer=document.createElement('div'),status=document.createElement('p'),create=document.createElement('button');
 const preview=document.createElement('details'),summary=document.createElement('summary'),previewBody=document.createElement('div');
 summary.textContent='Preview run schedule';preview.append(summary,previewBody);
 status.setAttribute('role','status');create.type='submit';create.textContent='Create design worksheet';
 const roots=[planning,levels,design,splitSettings,surfaceSettings,planningTools,note()];
 roots.at(-1).textContent='With categorical factors, each center uses the numeric midpoints and is repeated for every combination of categorical levels.';
 footer.append(create,saveDraft,discardDraft,status);form.append(...roots,preview,footer);root.append(form);
 let ready=false,session=null,prepared=null,registration=null,saved=null,hardInitialized=false,draft=null;
 const planningValues=()=>({...Object.fromEntries(Object.entries(planningFields).map(([key,input])=>[key,input.valueAsNumber])),objective:objective.value});
 function recipe(){
  const split=family.value==='split-plot';
  const common={name:title.value,response:response.value,replicates:(split?wholeReplicates:replicates).valueAsNumber,
   blocks:blocks.value,seed:seed.valueAsNumber,randomize:randomized.checked};
  if(family.value==='general')return normalizeFactorialDesign({...common,version:2,family:'general',
   factors:factors.slice(0,Number(count.value)).map(({name,type,levels})=>({name:name.value,
    levels:parseLevels(levels.value,type.value==='continuous')}))});
  const selected=factors.slice(0,Number(count.value)).map(({name,type,low,high})=>({name:name.value,type:type.value,
   low:type.value==='continuous'?low.valueAsNumber:low.value,high:type.value==='continuous'?high.valueAsNumber:high.value}));
  if(surfaceFamily(family.value)){
   const ccd=family.value==='central-composite';
   return normalizeFactorialDesign({...common,version:7,family:family.value,factors:selected,centersPerBlock:centers.valueAsNumber,
    alphaMode:alphaMode.value,alpha:alpha.valueAsNumber,inscribed:ccd&&inscribed.checked,axialBlock:ccd&&separateAxial.checked,
    axialCenters:ccd?axialCenters.valueAsNumber:0});
  }
  const plan=planningValues();
  if(family.value==='plackett-burman'||family.value==='definitive')return normalizeFactorialDesign({...common,
   version:family.value==='definitive'?4:3,family:family.value,factors:selected,planning:plan,
   generators:[],centersPerBlock:family.value==='plackett-burman'?screeningCenters.valueAsNumber:0,foldover:family.value==='plackett-burman'&&foldover.checked,
   ...(family.value==='plackett-burman'&&foldover.checked&&separateFoldover.checked?{separateFoldoverBlocks:true}:{})});
  const equations=family.value==='full'||split&&splitKind.value==='full'?[]:generators.value.toUpperCase().replaceAll(/\s/g,'').split(',');
  const base=selected.length-equations.length;
  const terms=equations.map((equation,i)=>{
   const match=/^([A-H])=(-?)([A-H]{2,8})$/.exec(equation);
   if(!match||match[1]!==letter(base+i)||[...match[3]].some(factor=>factor>=letter(base))||
      new Set(match[3]).size!==match[3].length)
    throw new Error('Specify generated factors in order using distinct base factors, such as D=ABC.');
   return {mask:[...match[3]].reduce((mask,factor)=>mask|(1<<(factor.charCodeAt(0)-65)),0),sign:match[2]?-1:1};
  });
  if(split)return normalizeFactorialDesign({...common,version:6,family:'split-plot',factors:selected,generators:terms,
   centersPerBlock:0,hardFactors:[...hard.selectedOptions].map(option=>Number(option.value)),subplotReplicates:subplotReplicates.valueAsNumber});
  const blockGenerators=blocks.value==='generated'?generatedBlocks.value.toUpperCase().split(',').map(raw=>{
   const word=raw.trim();
   if(!/^[A-H]{1,8}$/.test(word)||new Set(word).size!==word.length||[...word].some(value=>value>=letter(selected.length)))
    throw new Error('Enter distinct factor letters in each block generator, such as ABC.');
   return [...word].reduce((mask,factor)=>mask|(1<<(factor.charCodeAt(0)-65)),0);
  }):undefined;
  return normalizeFactorialDesign({...common,version:1,factors:selected,generators:terms,centersPerBlock:centers.valueAsNumber,planning:plan,blockGenerators});
 }
 function refresh(){
  if(session)return;
  const general=family.value==='general',pb=family.value==='plackett-burman',screening=pb||family.value==='definitive';
  const split=family.value==='split-plot',surface=surfaceFamily(family.value),ccd=family.value==='central-composite';
  limitFactors(count,screening);
  const allowsGenerated=!general&&!screening&&!split&&!surface;
  const option=[...blocks.options].find(item=>item.value==='generated');
  option.hidden=option.disabled=!allowsGenerated;
  if(!allowsGenerated&&blocks.value==='generated')blocks.value='one';
  showField(generatedBlocks,allowsGenerated&&blocks.value==='generated');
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
  splitSettings.hidden=!split;
  for(const input of [wholeReplicates,subplotReplicates,hard,splitKind])showField(input,split);
  fillHardFactors(hard,factors.slice(0,Number(count.value)).map(({name},i)=>[i,name.value]));
  if(split&&!hardInitialized){hard.options[0].selected=true;hardInitialized=true;}
  showField(generators,family.value==='fraction'||split&&splitKind.value==='fraction');
  showField(replicates,!split);
  surfaceSettings.hidden=!ccd;
  for(const input of [alphaMode,inscribed,separateAxial,axialCenters])showField(input,ccd);
  showField(alpha,ccd&&alphaMode.value==='manual');
  showField(centers,!split&&!general&&!screening);showField(screeningCenters,pb);showField(foldover,pb);showField(separateFoldover,pb&&foldover.checked);
  planningTools.hidden=general||split||surface;objective.disabled=planningTools.hidden;
  for(const input of Object.values(planningFields))input.disabled=planningTools.hidden;
  loadPlan.hidden=!saved;
  roots.at(-1).hidden=general||screening||split||surface;
  previewBody.replaceChildren();
  try{
   prepared=recipe();
   const {runs}=factorialSchedule(prepared),alias=factorialAliases(prepared),corners=runs.filter(row=>row.point==='Corner').length;
   const plotCount=split?new Set(runs.map(row=>row.wholePlot)).size:null;
   status.textContent=runs.length+' planned runs · '+(split?plotCount+' whole plots · '+runs.length/plotCount+' subplots per whole plot':general?runs.length/prepared.replicates+' treatment combinations':
    surface?((ccd?runs.filter(row=>row.point==='Axial').length+' axial runs · α '+prepared.alpha.toFixed(2)+' · ':'')+
     runs.filter(row=>row.point==='Center').length+' center runs'):
    pb?PB12_RUNS+' screening runs per replicate'+(prepared.foldover?' plus '+PB12_RUNS+' foldover runs':'')+
     (prepared.centersPerBlock?' · '+runs.filter(row=>['Center','Pseudo center'].includes(row.point)).length+' center runs':''):
    screening?runs.length/prepared.replicates+' runs per replicate · definitive screening':
    corners+' corners · '+(runs.length-corners)+' centers')+
    (alias.blockAliases.length?' · '+new Set(runs.map(row=>row.block)).size+' blocks · Resolution with blocks '+alias.resolutionWithBlocks:'')+
    (alias.resolution?' · Resolution '+alias.resolution+' · Defining relation '+alias.relation.slice(1).map(({mask,sign})=>
     (sign<0?'−':'')+Array.from({length:prepared.factors.length},(_,i)=>mask&(1<<i)?letter(i):'').join('')).join(', '):'')+
    (ccd&&!prepared.inscribed&&prepared.alpha>1?' · Axial runs extend beyond the entered levels.':'');
   if(preview.open){
    const table=document.createElement('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const name of ['Run order','Run ID','Block','Point',...(split?SPLIT_PLOT_COLUMNS:[]),...prepared.factors.map(factor=>factor.name)]){
     const cell=document.createElement('th');cell.scope='col';cell.textContent=name;head.append(cell);
    }
    for(const run of runs.slice(0,20)){
     const row=body.insertRow();for(const value of [run.order,run.id,run.block,run.point,...(split?[run.wholePlot,run.subplot]:[]),...run.settings])row.insertCell().textContent=value;
    }
    const note=document.createElement('p');note.textContent='Showing '+Math.min(20,runs.length)+' of '+runs.length+' planned runs.';
    previewBody.append(note,table);
    if(alias.blockAliases.length)previewBody.append(reportTable(document,'Block confounding',['Block contrast','Factorial terms'],
     alias.blockAliases.map(({term,aliases})=>[term,aliases.map(item=>(item.sign<0?'−':'')+item.term).join(', ')])));
    if(ccd&&!prepared.inscribed&&prepared.alpha>1){
     const limits=prepared.factors.flatMap(({name,type},i)=>type==='continuous'?[[name,
      Math.min(...runs.map(run=>run.settings[i])).toPrecision(6),Math.max(...runs.map(run=>run.settings[i])).toPrecision(6)]]:[]);
     previewBody.append(textNode(document,'p','Axial settings extend beyond the entered factorial levels. Check these ranges before creating the worksheet.'),
      reportTable(document,'Physical ranges including axial points',['Factor','Minimum','Maximum'],limits));
    }
    if(pb){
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
  saveDraft.disabled=create.disabled=!ready||!prepared;
  discardDraft.hidden=!draft;
  compare.disabled=power.disabled=!ready||!prepared||general||split||surface;
 }
 function applyPlan(plan){
  const kind=designFamily(plan);
  family.value=surfaceFamily(kind)?kind:kind==='split-plot'?'split-plot':kind==='general'?'general':kind==='plackett-burman'||kind==='definitive'?kind:plan.generators?.length?'fraction':'full';
  count.value=String(plan.factors.length);title.value=plan.name;response.value=plan.response;
  replicates.value=plan.replicates;centers.value=plan.centersPerBlock??0;screeningCenters.value=plan.centersPerBlock??0;blocks.value=plan.blocks;
  generatedBlocks.value=(plan.blockGenerators??[]).map(mask=>plan.factors.flatMap((_,i)=>mask&(1<<i)?[letter(i)]:[]).join('')).join(', ');
  seed.value=plan.seed;randomized.checked=plan.randomize;foldover.checked=Boolean(plan.foldover);
  separateFoldover.checked=!plan.foldover||Boolean(plan.separateFoldoverBlocks);
  generators.value=(plan.generators??[]).map(({mask,sign},i)=>letter(plan.factors.length-plan.generators.length+i)+'='+
    (sign<0?'-':'')+plan.factors.flatMap((_,j)=>mask&(1<<j)?[letter(j)]:[]).join('')).join(', ');
  for(const [i,factor] of plan.factors.entries()){
   const entry=factors[i],values=factorialLevels(factor);
   entry.name.value=factor.name;entry.type.value=factor.type;
   entry.low.type=entry.high.type=factor.type==='continuous'?'number':'text';
   [entry.low.value,entry.high.value]=values;entry.levels.value=showLevels(values);
  }
  if(kind==='central-composite'){
   alphaMode.value=plan.alphaMode;alpha.value=plan.alpha;inscribed.checked=plan.inscribed;
   separateAxial.checked=plan.axialBlock;axialCenters.value=plan.axialCenters;
  }
  if(kind==='split-plot'){
   wholeReplicates.value=plan.replicates;subplotReplicates.value=plan.subplotReplicates;
   splitKind.value=plan.generators.length?'fraction':'full';
   fillHardFactors(hard,plan.factors.map(({name},i)=>[i,name]),plan.hardFactors);
   hardInitialized=true;
  }
  for(const [key,input] of Object.entries(planningFields))input.value=(plan.planning??DEFAULT_DOE_PLANNING)[key];
  objective.value=plan.planning?.objective??'screen';
  comparison.replaceChildren();refresh();
 }
 const percent=value=>value===null?'Unavailable':(100*value).toFixed(1)+'%';
 const shown=value=>value===null?'Unavailable':Number(value.toPrecision(4)).toString();
 const targetNote='Power uses a two-sided test of a linear effect, the least precise factor, and a model with all main effects, applicable replicate blocks, and Plackett–Burman curvature when center runs are included.';
 compare.addEventListener('click',()=>{
  if(!prepared)return;
  const settings=planningValues(),candidates=compareScreeningDesigns(prepared,settings);
  comparison.replaceChildren(textNode(document,'p',targetNote), reportTable(document,'Screening design comparison',
   ['Candidate','Runs','Within budget','Main-effect power','Replicates for target','Largest main-effect alias','Pure quadratic terms','Recommendation'],candidates.map(item=>item.recipe?[
    makeButton(document,'Use '+item.label,()=>applyPlan(item.recipe)),item.runs,item.withinBudget?'Yes':'No',percent(item.power),
    shown(item.replicates),item.alias.toFixed(2),item.quadratic?'Available':'Unavailable',item.recommendation??'—'
   ]:[item.label,'—','—','—','—','—','—',item.error])));
 });
 power.addEventListener('click',()=>{
  if(!prepared)return;
  const computed=screeningPower(prepared,planningValues());
  comparison.replaceChildren(textNode(document,'p',targetNote),reportTable(document,'Power for the current plan',
   ['Runs','Residual degrees of freedom','Power','Minimum effect at target power','Replicates for target within budget'],
   [[computed.runs,computed.df,percent(computed.power),shown(computed.detectable),shown(computed.replicates)]]),
   reportTable(document,'Power by replicate count',['Replicates','Runs','Power'],
    computed.curve.map(row=>[row.replicates,row.runs,percent(row.power)])));
 });
 loadPlan.addEventListener('click',()=>{if(saved)applyPlan(saved);});
 saveDraft.addEventListener('click',()=>{
  if(!prepared)return;
  draft=prepared;onDraftChange();refresh();
  status.textContent='Draft saved to this project. Save the project to reopen the draft later.';
 });
 discardDraft.addEventListener('click',()=>{draft=null;onDraftChange();refresh();});
 const changed=()=>{comparison.replaceChildren();refresh();};
 form.addEventListener('input',changed);form.addEventListener('change',changed);preview.addEventListener('toggle',refresh);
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
   registration=null;
   if(draft&&JSON.stringify(draft)===identity){draft=null;onDraftChange();}
   onCreated(dataset);
  }catch(error){if(session===task)status.textContent=error.message;}
  finally{if(session===task){session=null;for(const input of controls)input.disabled=false;refresh();}}
 });
 return {
  getDraft:()=>draft,restoreDraft(value){draft=value??null;},
  open(dataset){
   saved=dataset?.source.doe?.version===9||['foldover','axial-augmentation','replication'].includes(dataset?.source.doe?.family)?null:dataset?.source.doe??null;
   if(draft)applyPlan(draft);else refresh();
  },
  show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){session?.abort();registration=null;}
  refresh();
 }};
}

export function createFactorialSetup(config){
 const {field,section,fill,start}=createTestForm(config,{method:FACTORIAL,name:FACTORIAL_NAME});
 const responseSection=section('Response'),responseMode=field('Response format','',DOE_RESPONSES,responseSection);
 const response=field('Response','',[],responseSection),count=field('Number of factors','',counts);
 const event=field('Event value','text',null,responseSection),nonEvent=field('Non-event value','text',null,responseSection);
 event.value='1';nonEvent.value='0';
 const trials=field('Trial count column','',[],responseSection),measurements=field('Additional measurement columns','',[],responseSection);
 const sampleCount=field('Measurement count column','',[],responseSection),sampleMean=field('Sample mean column','',[],responseSection);
 measurements.multiple=true;measurements.size=5;
 const family=field('Factorial model','',[['two-level','Two-level factorial'],['general','General factorial'],['screening','Plackett–Burman screening'],['definitive','Definitive screening'],['split-plot','Two-level split-plot'],['response-surface','Response surface']]);
 const factorFields=section('Factors and levels');
 const factors=labeledFactors(config.document,field,factorFields,(_,input)=>({
  column:input('column','',[]),low:input('low level','text'),high:input('high level','text'),
  levels:input('levels (separate with |)','text'),
 }));
 const execution=section('Run information'),block=field('Block column','',[],execution),run=field('Run ID column','',[],execution);
 const assignment=section('Whole-plot assignments'),whole=field('Whole plot column','',[],assignment),
  subplot=field('Subplot column','',[],assignment),hardAssignment=field('Hard-to-change factors','',[],assignment);
 hardAssignment.multiple=true;hardAssignment.size=4;
 const splitInference=field('Unequal subplot inference','',[
  ['ems','Split-plot expected mean squares'],['strata','Separate whole-plot and subplot fits'],['reml','Random-intercept REML'],
 ],assignment);
 const assignmentHint=textNode(config.document,'p','A whole plot is one experimental unit that shares its hard-to-change settings. Whole plot IDs are interpreted within blocks.');
 assignment.append(assignmentHint);
 const terms=section('Model'),degree=field('Highest interaction order','',[
  ['1','Main effects'],['2','Through two-factor interactions'],['3','Through three-factor interactions'],
  ...Array.from({length:5},(_,i)=>[String(i+4),'Through '+(i+4)+'-factor interactions']),['custom','Select model terms'],
 ],terms);
 const manual=field('Model terms','',[],terms);manual.multiple=true;manual.size=7;
 const squares=field('Pure quadratic terms','',[],terms);squares.multiple=true;squares.size=5;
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
 const numericPrediction=factors.map((_,i)=>field('Prediction value for factor '+letter(i),'number',null,predict));
 const surfaceSection=section('Response-surface slice');
 const plot=field('Surface view','',[['contour','Contour'],['3d','3D surface'],['none','Effects and diagnostics']],surfaceSection);
 const xAxis=field('Surface X factor','',[],surfaceSection),yAxis=field('Surface Y factor','',[],surfaceSection);
 const noteSurface=textNode(config.document,'p','Leave a held value blank to use the midpoint. Predictions outside the design region are marked in Results.');
 surfaceSection.append(noteSurface);
 const heldFields=factors.map((_,i)=>field('Held value for factor '+letter(i),'number',null,surfaceSection));
 const heldCategories=factors.map((_,i)=>field('Held level for factor '+letter(i),'',[],surfaceSection));
 for(const input of [...numericPrediction,...heldFields])input.step='any';
 let dataset,custom=false,fixedFamily=false,responseList=null,wasSurface=false;
 function outcome(value){
  if(!value.trim())return null;
  const column=dataset?.columns.find(item=>item.id===response.value);
  if(column?.type==='boolean')return ['true','false'].includes(value.trim().toLowerCase())?value.trim().toLowerCase()==='true':null;
  return column&&isTMeasurement(column)?Number(value):value;
 }
 function showResponseList(){
  const binary=responseMode.value==='binary';
  if(responseList===binary)return;
  responseList=binary;
  const current=response.value;
  fill(response,(dataset?.columns??[]).filter(column=>binary||isTMeasurement(column)),'Choose a response');
  if([...response.options].some(option=>option.value===current))response.value=current;
 }
 const selected=()=>factors.slice(0,Number(count.value));
 function readings(entry){
  const id=entry.column.value,column=dataset?.columns.find(column=>column.id===id);
  const numeric=Boolean(column&&isTMeasurement(column));
  if(family.value==='general')return {id,levels:parseLevels(entry.levels.value,numeric)};
  const raw=[entry.low.value.trim(),entry.high.value.trim()];
  return {id,levels:numeric&&raw.every(Boolean)?raw.map(Number):raw};
 }
 function query(selection){
  const entries=selected().map(readings),mode=family.value==='split-plot'?'continuous':responseMode.value;
  const surface=family.value==='response-surface',axes=[xAxis.value,yAxis.value].map(value=>value===''?-1:Number(value));
  const midpoint=levels=>levels[0]/2+levels[1]/2;
  const splitPlot=family.value==='split-plot'?{wholePlotColumnId:whole.value,subplotColumnId:subplot.value||null,
   hardFactors:[...hardAssignment.selectedOptions].map(option=>Number(option.value)),inference:splitInference.value}:null;
  const additional=mode==='readings'?[...measurements.selectedOptions].map(option=>option.value):
   mode==='events'?[trials.value]:mode==='sd'?[sampleCount.value,...(sampleMean.value?[sampleMean.value]:[])]:[];
  const responseOptions=mode==='binary'?{event:outcome(event.value),nonEvent:outcome(nonEvent.value)}:
   mode==='events'?{trials:trials.value}:mode==='readings'?{readings:additional}:
   mode==='sd'?{count:sampleCount.value,...(sampleMean.value?{mean:sampleMean.value}:{})}:{};
  const columnIds=[response.value,...entries.map(entry=>entry.id),
   ...[block.value,run.value,splitPlot?.wholePlotColumnId,splitPlot?.subplotColumnId].filter(Boolean),...additional];
  return {columnIds,selection,options:{factors:entries,blockColumnId:block.value||null,runColumnId:run.value||null,
   ...(mode==='continuous'?{}:{responseMode:mode,responseOptions}),...(splitPlot?{splitPlot}:{}),
   family:family.value,order:degree.value==='custom'?1:Math.min(Number(degree.value),Number(count.value)),
   ...(degree.value==='custom'?{terms:[...manual.selectedOptions].map(option=>Number(option.value))}:{}),
   ...(surface&&plot.value!=='none'?{surfaceView:{axes,plot:plot.value,held:entries.map(({levels},i)=>axes.includes(i)?null:
    levels.every(Number.isFinite)?heldFields[i].value===''?midpoint(levels):heldFields[i].valueAsNumber:levels[Number(heldCategories[i].value)])}}:{}),
   ...(family.value==='definitive'||surface?{squares:[...squares.selectedOptions].map(option=>Number(option.value))}:{}),
   diagnostics:[...plots.selectedOptions].filter(option=>!option.disabled).map(option=>option.value),...(inspect.value?{diagnosticFactor:inspect.value}:{}),
   ...(predictEnabled.checked?{prediction:entries.map(({levels},i)=>{
    if(surface&&levels.every(Number.isFinite))return numericPrediction[i].value===''?midpoint(levels):numericPrediction[i].valueAsNumber;
    const value=predictionFields[i].value;
    return value==='center'?levels[0]/2+levels[1]/2:value===''?null:levels[Number(value)];
   })}:{}),confidence:confidence.valueAsNumber,curvature:curvature.checked}};
 }
 const frame=start({
  adopt(next){
   dataset=next;wasSurface=false;
   const columns=next?.columns??[];
   responseMode.value='continuous';responseList=null;showResponseList();
   const numeric=columns.filter(isTMeasurement);
   fill(trials,numeric,'Choose a count column');fill(sampleCount,numeric,'Choose a count column');
   fill(sampleMean,numeric,'None');fill(measurements,numeric);
   fill(block,columns,'None');fill(run,columns,'Use worksheet row');
   fill(whole,columns,'Choose a whole plot column');fill(subplot,columns,'Use worksheet row');
   for(const entry of factors)fill(entry.column,columns,'Choose a factor');
   const recipe=next?.source.doe?.version===9?null:next?.source.doe;fixedFamily=Boolean(recipe);custom=false;
   const kind=designFamily(recipe);
   family.value=surfaceMode(kind)==='response-surface'?'response-surface':kind==='split-plot'?'split-plot':kind==='general'?'general':kind==='definitive'?'definitive':kind==='plackett-burman'?'screening':'two-level';
   fillHardFactors(hardAssignment,[],[]);
   splitInference.value='ems';
   const definition=next?.source.factorialDefinition;
   if(definition){
    fixedFamily=true;
    count.value=String(definition.factors.length);response.value=definition.response;
    block.value=definition.block??'';run.value=definition.run??'';
    definition.factors.forEach(({column,levels},i)=>{
     const entry=factors[i];entry.column.value=column;
     [entry.low.value,entry.high.value]=levels;entry.levels.value=showLevels(levels);
    });
    return;
   }
   if(!recipe)return;
   const byName=name=>columns.find(column=>column.name===name)?.id??'';
   count.value=String(recipe.factors.length);response.value=byName(recipe.response);
   block.value=byName(DOE_RUN_COLUMNS[3]);run.value=byName(DOE_RUN_COLUMNS[0]);
   if(kind==='split-plot'){
    [whole.value,subplot.value]=SPLIT_PLOT_COLUMNS.map(byName);
    fillHardFactors(hardAssignment,recipe.factors.map(({name},i)=>[i,name]),recipe.hardFactors);
    [...plots.options].find(option=>option.value==='whole-plots').selected=true;
   }
   degree.value=recipe.generators?.length||recipe.base?.generators?.length||kind==='plackett-burman'||kind==='definitive'?'1':'2';
   if(kind==='definitive')fill(squares,recipe.factors.flatMap((factor,i)=>factor.type==='continuous'?[{id:String(i),name:factor.name}]:[]));
   if(kind==='definitive')for(const option of squares.options)option.selected=true;
   recipe.factors.forEach((factor,i)=>{
    const entry=factors[i],levels=factorialLevels(factor);entry.column.value=byName(factor.name);
    [entry.low.value,entry.high.value]=levels;entry.levels.value=showLevels(levels);
   });
  },
  sync(busy){
   const split=family.value==='split-plot',surface=family.value==='response-surface';
   if(split)responseMode.value='continuous';
   const mode=responseMode.value;
   showResponseList();
   for(const option of responseMode.options)option.hidden=option.disabled=surface&&['readings','replicates','sd'].includes(option.value);
   if(surface&&responseMode.selectedOptions[0]?.disabled){responseMode.value='continuous';showResponseList();}
   for(const option of plots.options)option.hidden=option.disabled=mode!=='continuous'?
    !['fits','order','factor','histogram'].includes(option.value):split?['qq','leverage','cooks'].includes(option.value):option.value==='whole-plots';
   for(const input of [event,nonEvent])showField(input,mode==='binary',busy);
   showField(trials,mode==='events',busy);showField(measurements,mode==='readings',busy);
   showField(sampleCount,mode==='sd',busy);showField(sampleMean,mode==='sd',busy);
   const general=family.value==='general',definitive=family.value==='definitive',screening=definitive||family.value==='screening';
   const restricted=screening||surface;
   limitFactors(count,screening);
   for(const option of degree.options)option.hidden=option.disabled=restricted&&Number(option.value)>2;
   if(restricted&&Number(degree.value)>2)degree.value=surface?'2':'1';
   const entries=selected().map(readings);
   assignment.hidden=!split;
   fillHardFactors(hardAssignment,entries.map(({id},i)=>[i,dataset?.columns.find(column=>column.id===id)?.name]));
   for(const input of [whole,subplot,hardAssignment])showField(input,split,busy||fixedFamily);
   showField(splitInference,split,busy);
   const termOptions=factorialTerms(entries.length,restricted?2:entries.length).map(mask=>({id:String(mask),
    name:entries.flatMap(({id},i)=>mask&(1<<i)?[dataset?.columns.find(column=>column.id===id)?.name??letter(i)]:[]).join(' × ')}));
   const desired=degree.value==='custom';
   fill(manual,termOptions);
   if(desired&&!custom&&!manual.selectedOptions.length)for(const option of manual.options)
    option.selected=(Number(option.value)&(Number(option.value)-1))===0;
   custom=desired;
   showField(manual,custom,busy);termHint.hidden=!custom;
   fill(squares,entries.flatMap(({id,levels},i)=>id&&levels.every(Number.isFinite)?[{id:String(i),name:dataset.columns.find(column=>column.id===id).name}]:[]));
   if(surface&&!wasSurface)for(const option of squares.options)option.selected=true;
   wasSurface=surface;
   showField(squares,definitive||surface,busy);
   surfaceSection.hidden=!surface;
   const numericAxes=entries.flatMap(({id,levels},i)=>id&&levels.every(Number.isFinite)?
    [{id:String(i),name:dataset.columns.find(column=>column.id===id).name}]:[]);
   fill(xAxis,numericAxes,'Choose a factor');fill(yAxis,numericAxes,'Choose a factor');
   if(!xAxis.value)xAxis.value=numericAxes[0]?.id??'';
   if(!yAxis.value)yAxis.value=numericAxes.find(({id})=>id!==xAxis.value)?.id??'';
   for(const input of [plot,xAxis,yAxis])showField(input,surface&&(input===plot||plot.value!=='none'),busy);
   entries.forEach(({levels},i)=>{
    const visible=surface&&plot.value!=='none'&&![xAxis.value,yAxis.value].includes(String(i)),numeric=levels.every(Number.isFinite);
    showField(heldFields[i],visible&&numeric,busy);showField(heldCategories[i],visible&&!numeric,busy);
    fill(heldCategories[i],levels.map((level,j)=>({id:String(j),name:String(level)})));
    if(!heldCategories[i].value)heldCategories[i].value='0';
   });
   for(let i=entries.length;i<factors.length;i++){
    showField(heldFields[i],false);showField(heldCategories[i],false);
   }
   fill(inspect,entries.filter(({id})=>id).map(({id})=>dataset.columns.find(column=>column.id===id)));
   if(!inspect.value&&inspect.options.length)inspect.selectedIndex=0;
   showField(inspect,[...plots.selectedOptions].some(option=>option.value==='factor'),busy);
   for(const [i,input] of predictionFields.entries()){
    const levels=entries[i]?.levels??[],settings=levels.map((level,j)=>({id:String(j),name:String(level)}));
    if(!general&&!split&&levels.length===2&&levels.every(Number.isFinite))
     settings.push({id:'center',name:String(levels[0]/2+levels[1]/2)+' (center)'});
    fill(input,settings,'Choose a level');
    const numeric=surface&&levels.every(Number.isFinite);
    showField(input,predictEnabled.checked&&i<entries.length&&!numeric,busy);
    showField(numericPrediction[i],predictEnabled.checked&&i<entries.length&&numeric,busy);
    if(surface&&!numeric&&!input.value)input.value='0';
   }
   factors.forEach((entry,i)=>{
    entry.section.hidden=i>=Number(count.value);
    entry.column.disabled=busy||entry.section.hidden;
    for(const input of [entry.low,entry.high])showField(input,!general&&!entry.section.hidden,busy);
    showField(entry.levels,general&&!entry.section.hidden,busy);
   });
   for(const control of [response,count,block,run,degree,confidence,plots,predictEnabled])control.disabled=busy;
   showField(responseMode,!split,busy);
   family.disabled=busy||fixedFamily;showField(curvature,!surface&&!split&&!general&&!definitive,busy);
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
  title:({result})=>result.responseSurface?(result.mode?'Binary response surface':'Response surface')+' · '+result.response:result.splitPlot?'Split-plot · '+result.response:result.mode?(DOE_RESPONSES.find(([key])=>key===result.mode)[1]+' · '+result.response):result.response,
  restore(options){
   responseMode.value=options.responseMode??'continuous';showResponseList();
   const output=options.responseOptions??{};
   event.value=String(output.event??1);nonEvent.value=String(output.nonEvent??0);
   trials.value=output.trials??'';sampleCount.value=output.count??'';sampleMean.value=output.mean??'';
   for(const option of measurements.options)option.selected=output.readings?.includes(option.value)??false;
   response.value=options.columnIds[0];count.value=String(options.factors.length);
   block.value=options.blockColumnId??'';run.value=options.runColumnId??'';
   family.value=options.family??'two-level';plot.value=options.surfaceView?.plot??'none';degree.value=options.terms?'custom':String(options.order);
   confidence.value=options.confidence;curvature.checked=options.curvature;
   options.factors.forEach(({id,levels},i)=>{
    const entry=factors[i];entry.column.value=id;[entry.low.value,entry.high.value]=levels;entry.levels.value=showLevels(levels);
   });
   for(const option of plots.options)option.selected=(options.diagnostics??['fits']).includes(option.value);
   predictEnabled.checked=Boolean(options.prediction);
   frame.sync();
   for(const option of manual.options)option.selected=Boolean(options.terms?.includes(Number(option.value)));
   for(const option of squares.options)option.selected=Boolean(options.squares?.includes(Number(option.value)));
   if(options.surfaceView){
    [xAxis.value,yAxis.value]=options.surfaceView.axes.map(String);
    options.surfaceView.held.forEach((value,i)=>{
     heldFields[i].value=typeof value==='number'?value:'';
     if(typeof value==='string')heldCategories[i].value=String(options.factors[i].levels.indexOf(value));
    });
   }
   if(options.splitPlot){
    whole.value=options.splitPlot.wholePlotColumnId;subplot.value=options.splitPlot.subplotColumnId??'';
    splitInference.value=options.splitPlot.inference??'reml';
    for(const option of hardAssignment.options)option.selected=options.splitPlot.hardFactors.includes(Number(option.value));
   }
   if(options.diagnosticFactor)inspect.value=options.diagnosticFactor;
   options.prediction?.forEach((value,i)=>{
    const index=options.factors[i].levels.indexOf(value);predictionFields[i].value=index<0?'center':String(index);
    numericPrediction[i].value=typeof value==='number'?value:'';
   });
  },
 });
 return frame.setup;
}

export function createDoeFoldoverView(config,axial=false){
 const method=axial?'doe-axial':'doe-foldover',kind=axial?'axial-augmentation':'foldover';
 const {document,api,onCreated,canCreate}=config,root=document.getElementById('pp-'+method);
 const {field,section,fill}=createTestForm(config,{method,name:axial?'Add axial points':'Fold over a worksheet'});
 const form=document.createElement('form'),settings=section(axial?'Axial stage settings':'Foldover settings');
 const name=field('New worksheet name','text',null,settings),factors=field('Factors to reverse','',[],settings);
 factors.multiple=true;factors.size=6;
 const mode=axial?field('Alpha mode','',alphaModes,settings):null;
 const alpha=axial?field('Custom alpha','number',null,settings):null;
 const centers=axial?field('Center runs in axial stage','number',null,settings):null;
 if(axial){Object.assign(alpha,{min:1,max:4,value:2,step:'any',required:true});defineInteger(centers,1,32,2);}
 const seed=field(axial?'Axial stage seed':'Foldover seed','number',null,settings),randomized=field('Randomize new runs within blocks','checkbox',null,settings);
 defineInteger(seed,0,0xffffffff,42);randomized.checked=true;
 const actions=document.createElement('div');actions.className='pp-actions';
 const previewButton=makeButton(document,axial?'Preview axial runs':'Preview foldover'),create=makeButton(document,axial?'Create augmented worksheet':'Create foldover worksheet');
 const status=document.createElement('p'),report=document.createElement('div');status.setAttribute('role','status');
 actions.append(previewButton,create);form.append(settings,actions,status,report);root.append(form);
 let source,ready=false,task=null,previewKey=null,registration=null;
 const eligible=()=>{
  const recipe=source?.source.doe;
  return Boolean(recipe&&(axial?recipe.version===1&&recipe.factors.length<=6&&recipe.factors.every(factor=>factor.type==='continuous')&&
   (!recipe.generators.length||factorialAliases(recipe).resolution>=5):
   recipe.version===3&&!recipe.foldover||recipe.version===1&&recipe.generators.length));
 };
 const sync=()=>{const disabled=!ready||!eligible()||Boolean(task);
  previewButton.disabled=disabled;create.disabled=disabled||!previewKey;
  for(const input of [name,seed,randomized])input.disabled=disabled;
  showField(factors,!axial,disabled);
  if(axial){mode.disabled=centers.disabled=disabled;showField(alpha,mode.value==='manual',disabled);}
 };
 function clear(){previewKey=null;report.replaceChildren();sync();}
 function args(){
  return {datasetId:source.id,version:source.version,name:name.value,
   ...(axial?{alphaMode:mode.value,alpha:alpha.valueAsNumber,axialCenters:centers.valueAsNumber}:
   {flip:[...factors.selectedOptions].map(option=>Number(option.value))}),
   seed:seed.valueAsNumber,randomize:randomized.checked};
 }
 async function compute(action){
  if(!ready||task||!eligible()||!form.reportValidity())return;
  const request=args(),key=JSON.stringify(request);
  if(action==='apply'&&(key!==previewKey||!canCreate())){
   status.textContent='Finish the current worksheet edit and preview the new runs before creating the worksheet.';return;
  }
  if(action==='preview')clear();
  const current=task=new AbortController();sync();
  try{
   if(action==='apply'&&registration?.key!==key)registration={key,id:document.defaultView.crypto.randomUUID()};
   const result=await (axial?api.doeAxial:api.doeFoldover)({...request,action,...(action==='apply'?{registrationKey:registration.id}:{})},{signal:current.signal});
   if(task!==current||!ready)return;
   if(action==='apply'){clear();status.textContent=axial?'Axial stage created.':'Foldover worksheet created.';onCreated(result);return;}
   if(JSON.stringify(args())!==key)return;
   previewKey=key;
   status.textContent=result.original+' original runs retained · '+result.added+(axial?' new axial-stage runs':' new foldover runs');
   if(axial)report.replaceChildren(textNode(document,'p','Axial distance α '+result.alpha.toFixed(2)),
    ...(result.limits.length?[textNode(document,'p','Axial settings extend beyond the recorded factorial levels. Check the physical limits before proceeding.'),
     reportTable(document,'Physical ranges for new axial settings',['Factor','Minimum','Maximum'],result.limits.map(row=>row.map(value=>typeof value==='number'?value.toPrecision(6):value)))]:[]),
    reportTable(document,'New axial-stage runs',result.columns,result.rows));
   else report.replaceChildren(textNode(document,'p','Largest absolute main effect to interaction correlation · Before '+result.before.toFixed(2)+
    ' · After '+result.after.toFixed(2)),reportTable(document,'New foldover runs',result.columns,result.rows));
  }catch(error){if(task===current)status.textContent=error.message;}
  finally{if(task===current){task=null;sync();}}
 }
 previewButton.addEventListener('click',()=>void compute('preview'));
 create.addEventListener('click',()=>void compute('apply'));
 form.addEventListener('submit',event=>{event.preventDefault();void compute('preview');});
 form.addEventListener('input',clear);form.addEventListener('change',clear);
 name.required=true;name.maxLength=80;
 return {
  open(dataset){
   task?.abort();task=null;source=dataset;registration=null;
   const recipe=source?.source.doe,restored=recipe?.family===kind,available=eligible()||restored;
   fill(factors,available?recipe.factors.map(({name},i)=>({name,id:String(i)})):[]);
   for(const option of factors.options)option.selected=!restored||Boolean(recipe.flip?.includes(Number(option.value)));
   if(axial){mode.value=restored?recipe.alphaMode:'rotatable';alpha.value=restored?recipe.alpha:2;centers.value=restored?recipe.axialCenters:2;}
   seed.value=restored?recipe.seed:42;
   randomized.checked=restored?recipe.randomize:true;
   name.value=restored?source.name:available?source.name.slice(0,69)+(axial?' · Axial':' · Foldover'):'';
   status.textContent=restored?(axial?'Saved axial stage':'Saved foldover')+' · source worksheet version '+source.source.parentVersion:
    available?'Source worksheet version '+source.version:axial?'Select a generated continuous full or resolution V factorial worksheet.':
    'Select a generated regular fraction or unfolded Plackett–Burman worksheet.';
   clear();
  },
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){task?.abort();task=null;source=null;clear();}sync();},
 };
}
