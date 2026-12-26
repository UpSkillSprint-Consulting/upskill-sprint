import {BOX_PLOT} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {T_ALTERNATIVES,T_GRAPHS,T_LAYOUTS,TWO_SAMPLE_T,TWO_SAMPLE_T_NAME,isTMeasurement} from './two-sample-t.mjs';

export function createTwoSampleTSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+TWO_SAMPLE_T),form=document.createElement('form'),Option=document.defaultView.Option;
 function field(label,type,choices,parent=form){
  const wrap=document.createElement('label'),input=document.createElement(choices?'select':'input');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),input);parent.append(wrap);
  input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([key,name])=>new Option(name,key)));
  else input.type=type;
  return input;
 }
 const section=title=>{
  const group=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;group.open=true;group.append(heading);form.append(group);return group;
 };
 const layout=field('Data arrangement','',T_LAYOUTS);
 const samples=field('Samples','',[]),ids=field('Sample IDs','',[]),first=field('Sample 1','',[]),second=field('Sample 2','',[]);
 const firstGroup=field('First sample','',[]),secondGroup=field('Second sample','',[]),hint=document.createElement('p');
 hint.className='pp-note';form.append(hint);
 const typed=[1,2].map(index=>{
  const box=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent='Sample '+index;box.append(legend);form.append(box);
  const name=field('Sample '+index+' name','text',null,box),n=field('Sample '+index+' size','number',null,box);
  const mean=field('Sample '+index+' mean','number',null,box),sd=field('Sample '+index+' standard deviation','number',null,box);
  Object.assign(name,{maxLength:80,placeholder:'Sample '+index});Object.assign(n,{min:2,step:1});mean.step='any';Object.assign(sd,{min:0,step:'any'});
  return {box,name,n,mean,sd};
 });
 const options=section('Options'),graphs=section('Graphs');
 const confidence=field('Confidence level (%)','number',null,options),difference=field('Hypothesized difference','number',null,options);
 Object.assign(confidence,{min:51,max:99.99,step:'any',value:95,required:true});Object.assign(difference,{step:'any',value:0,required:true});
 const alternative=field('Alternative hypothesis','',T_ALTERNATIVES,options),equal=field('Assume equal variances','checkbox',null,options);
 alternative.value='two-sided';
 const graphInputs=new Map(T_GRAPHS.map(([key,name])=>[key,field(name,'checkbox',null,graphs)]));
 for(const input of graphInputs.values())input.checked=true;
 const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
 run.type='submit';cancel.type='button';cancel.textContent='Cancel calculation';status.setAttribute('role','status');form.append(run,cancel,status);root.append(form);
 let dataset,task,editing,ready=false,levels=null,listing;
 const show=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible||Boolean(task);};
 function sync(){
  const kind=layout.value;
  show(layout,true);show(samples,kind==='category');show(ids,kind==='category');show(first,kind==='columns');show(second,kind==='columns');
  const choose=kind==='category'&&levels?.length>1;
  show(firstGroup,choose);show(secondGroup,choose);
  for(const {box,...inputs} of typed){box.hidden=kind!=='summary';for(const [key,input] of Object.entries(inputs)){input.disabled=box.hidden||Boolean(task);input.required=!box.hidden&&key!=='name';}}
  for(const input of [samples,ids,first,second,firstGroup,secondGroup])input.required=!input.parentElement.hidden;
  const names=kind==='columns'?[first,second].map(input=>input.selectedOptions[0]?.value?input.selectedOptions[0].text:''):
   kind==='category'&&choose?[firstGroup,secondGroup].map(input=>input.value):kind==='summary'?typed.map(({name},index)=>name.value.trim()||'Sample '+(index+1)):[];
  hint.textContent=names[0]&&names[1]?'Difference = mean of '+names[0]+' − mean of '+names[1]+'.':
   kind==='category'&&ids.value&&levels&&levels.length<2?'This column has fewer than two samples.':
   kind==='category'&&levels?.length>2?'This column has '+levels.length+' samples. Choose the two to compare.':'';
  hint.hidden=!hint.textContent;
  graphs.hidden=kind==='summary';
  for(const input of [confidence,difference,alternative,equal,...graphInputs.values()])input.disabled=Boolean(task);
  if(ready&&!dataset)status.textContent='Type or import data first. A result belongs to a worksheet, even for summarized data.';
  cancel.hidden=!task;run.disabled=!ready||!dataset||Boolean(task);
 }
 function stop(){task?.abort();task=null;sync();}
 async function listSamples(wanted=[]){
  listing?.abort();levels=null;sync();
  if(!dataset||!ids.value||!samples.value)return;
  const ticket=listing=new AbortController();
  try{
   const {result}=await api.statisticalComputation({schemaVersion:1,method:BOX_PLOT,methodVersion:1,source:{datasetId:dataset.id,version:dataset.version,
    datasetSchemaVersion:dataset.schemaVersion,columnId:samples.value},options:{layout:'category',columnIds:[samples.value],categoryColumnId:ids.value,listGroups:true}},{signal:ticket.signal});
   if(listing!==ticket)return;
   const order=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
   levels=result.levels.map(level=>level.label).sort(order.compare);
   for(const [index,input] of [firstGroup,secondGroup].entries()){
    input.replaceChildren(new Option('Choose a sample',''),...levels.map(level=>new Option(level,level)));
    input.value=levels.includes(wanted[index])?wanted[index]:levels.length===2?levels[index]:'';
   }
  }catch(error){if(listing===ticket&&error.code!=='ABORTED')status.textContent=error.message;}
  if(listing===ticket)sync();
 }
 function adopt(next){
  if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
  stop();dataset=next;
  const list=test=>(next?.columns??[]).filter(test).map(({id,name})=>new Option(name,id));
  for(const [input,test] of [[samples,isTMeasurement],[ids,isHistogramCategory],[first,isTMeasurement],[second,isTMeasurement]]){
   const previous=input.value;
   input.replaceChildren(new Option('Choose a column',''),...list(test));
   input.value=[...input.options].some(option=>option.value===previous)?previous:'';
  }
  status.textContent=next?next.name+' · Source version '+next.version:'Choose a worksheet first.';
  void listSamples([firstGroup.value,secondGroup.value]);
 }
 function query(){
  const kind=layout.value,columnIds=kind==='columns'?[first.value,second.value]:[kind==='category'?samples.value:dataset.columns[0].id];
  return {schemaVersion:1,method:TWO_SAMPLE_T,methodVersion:1,source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:columnIds[0]},
   selection:kind==='summary'?null:editing?.request.selection??null,options:{layout:kind,columnIds,
   ...(kind==='category'?{categoryColumnId:ids.value,...(firstGroup.value?{firstGroup:firstGroup.value}:{}),...(secondGroup.value?{secondGroup:secondGroup.value}:{})}:{}),
   ...(kind==='summary'?{samples:typed.map(({name,n,mean,sd})=>({name:name.value,n:n.valueAsNumber,mean:mean.valueAsNumber,sd:sd.valueAsNumber}))}:{}),
   confidence:confidence.valueAsNumber,difference:difference.valueAsNumber,alternative:alternative.value,equalVariances:equal.checked,
   ...(kind==='summary'?{}:{graphs:[...graphInputs].filter(([,input])=>input.checked).map(([key])=>key)})}};
 }
 form.addEventListener('input',sync);form.addEventListener('change',event=>{
  if(event.target===ids||event.target===samples)void listSamples([firstGroup.value,secondGroup.value]);
  sync();
 });
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  if(layout.value==='columns'&&first.value===second.value){status.textContent='Choose two different sample columns.';return;}
  if(layout.value==='category'&&firstGroup.value&&firstGroup.value===secondGroup.value){status.textContent='Choose two different samples.';return;}
  if(layout.value!=='summary'&&![...graphInputs.values()].some(input=>input.checked)){status.textContent='Choose at least one graph.';return;}
  const source=dataset,edit=editing,controller=new AbortController(),request=query();task=controller;sync();
  status.textContent='Calculating the 2-Sample t…';
  try{
   const data=await api.statisticalComputation(request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   const {samples:groups}=data.result,title=TWO_SAMPLE_T_NAME+': '+groups[0].label+' and '+groups[1].label+' · '+source.name;
   status.textContent=onResult(data.request,data,title.slice(0,120),edit?.id)?TWO_SAMPLE_T_NAME+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect(){stop();},
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
  open(next,request,id){
   stop();adopt(next);editing=request?{request,id}:null;
   run.textContent=(editing?'Update ':'Create ')+TWO_SAMPLE_T_NAME;
   if(request){
    const saved=request.options;
    layout.value=saved.layout;confidence.value=saved.confidence;difference.value=saved.difference;alternative.value=saved.alternative;equal.checked=saved.equalVariances;
    if(saved.layout!=='summary')for(const [key,input] of graphInputs)input.checked=saved.graphs.includes(key);
    if(saved.layout==='columns')[first.value,second.value]=saved.columnIds;
    if(saved.layout==='summary')saved.samples.forEach((sample,index)=>{for(const key of ['name','n','mean','sd'])typed[index][key].value=sample[key];});
    if(saved.layout==='category'){samples.value=saved.columnIds[0];ids.value=saved.categoryColumnId;void listSamples([saved.firstGroup,saved.secondGroup]);}
   }
   sync();
  },
 };
}
