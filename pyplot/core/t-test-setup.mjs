import {BOX_PLOT} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {PAIRED_DEFAULT_GRAPHS,PAIRED_GRAPHS,PAIRED_LAYOUTS,PAIRED_T,PAIRED_T_NAME} from './paired-t.mjs';
import {createTestForm} from './t-test-form.mjs';
import {T_ALTERNATIVES,T_GRAPHS,T_LAYOUTS,TWO_SAMPLE_T,TWO_SAMPLE_T_NAME,isTMeasurement} from './two-sample-t.mjs';

const TESTS={
 [TWO_SAMPLE_T]:{name:TWO_SAMPLE_T_NAME,layouts:T_LAYOUTS,graphs:T_GRAPHS,shown:T_GRAPHS.map(([key])=>key),difference:([a,b])=>'Difference = mean of '+a+' − mean of '+b+'.'},
 [PAIRED_T]:{name:PAIRED_T_NAME,layouts:PAIRED_LAYOUTS,graphs:PAIRED_GRAPHS,shown:PAIRED_DEFAULT_GRAPHS,difference:([a,b])=>'Difference = '+a+' − '+b+' for each pair.'},
};
export const createTwoSampleTSetup=config=>createTTestSetup(config,TWO_SAMPLE_T);
export const createPairedTSetup=config=>createTTestSetup(config,PAIRED_T);

function createTTestSetup(config,method){
 const {name,layouts,graphs:graphChoices,shown,difference:describe}=TESTS[method],paired=method===PAIRED_T,{api}=config,Option=config.document.defaultView.Option;
 const {field,section,fieldset,note,fill,start}=createTestForm(config,{method,name});
 const layout=field('Data arrangement','',layouts);
 const samples=field('Samples','',[]),ids=field('Sample IDs','',[]),first=field('Sample 1','',[]),second=field('Sample 2','',[]);
 const firstGroup=field('First sample','',[]),secondGroup=field('Second sample','',[]);
 const subject=paired?field('Pair IDs','',[]):null,colorBy=paired?field('Color pairs by (optional)','',[]):null,hint=note();
 const typed=(paired?[['Differences','Number of pairs','Mean difference','Standard deviation of the differences']]:
  [1,2].map(index=>['Sample '+index,'Sample '+index+' size','Sample '+index+' mean','Sample '+index+' standard deviation'])).map(([title,...labels])=>{
  const box=fieldset(title),named=paired?{}:{name:field(title+' name','text',null,box)},[n,mean,sd]=labels.map(label=>field(label,'number',null,box));
  if(named.name)Object.assign(named.name,{maxLength:80,placeholder:title});
  Object.assign(n,{min:2,step:1});mean.step='any';Object.assign(sd,{min:0,step:'any'});
  return {box,...named,n,mean,sd};
 });
 const options=section('Options'),graphs=section('Graphs');
 const confidence=field('Confidence level (%)','number',null,options),difference=field('Hypothesized difference','number',null,options);
 Object.assign(confidence,{min:51,max:99.99,step:'any',value:95,required:true});Object.assign(difference,{step:'any',value:0,required:true});
 const alternative=field('Alternative hypothesis','',T_ALTERNATIVES,options),equal=paired?null:field('Assume equal variances','checkbox',null,options);
 alternative.value='two-sided';
 const graphInputs=new Map(graphChoices.map(([key,label])=>[key,field(label,'checkbox',null,graphs)]));
 for(const [key,input] of graphInputs)input.checked=shown.includes(key);
 let dataset,levels=null,listing;
 function sync(busy){
  const kind=layout.value,show=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;};
  show(layout,true);show(samples,kind==='category');show(ids,kind==='category');show(first,kind==='columns');show(second,kind==='columns');
  const choose=kind==='category'&&levels?.length>1;
  show(firstGroup,choose);show(secondGroup,choose);
  if(paired){show(subject,kind==='category');show(colorBy,kind!=='summary');subject.required=kind==='category';}
  for(const {box,...inputs} of typed){box.hidden=kind!=='summary';for(const [key,input] of Object.entries(inputs)){input.disabled=box.hidden||busy;input.required=!box.hidden&&key!=='name';}}
  for(const input of [samples,ids,first,second,firstGroup,secondGroup])input.required=!input.parentElement.hidden;
  const names=kind==='columns'?[first,second].map(input=>input.selectedOptions[0]?.value?input.selectedOptions[0].text:''):
   kind==='category'&&choose?[firstGroup,secondGroup].map(input=>input.value):kind==='summary'&&!paired?typed.map(({name},index)=>name.value.trim()||'Sample '+(index+1)):[];
  hint.textContent=names[0]&&names[1]?describe(names):
   kind==='category'&&ids.value&&levels&&levels.length<2?'This column has fewer than two samples.':
   kind==='category'&&levels?.length>2?'This column has '+levels.length+' samples. Choose the two to compare.':'';
  hint.hidden=!hint.textContent;
  graphs.hidden=kind==='summary';
  for(const input of [confidence,difference,alternative,equal,...graphInputs.values()].filter(Boolean))input.disabled=busy;
 }
 async function listSamples(wanted=[]){
  listing?.abort();levels=null;frame.sync();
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
  }catch(error){if(listing===ticket&&error.code!=='ABORTED')frame.say(error.message);}
  if(listing===ticket)frame.sync();
 }
 const frame=start({
  sync,
  adopt(next){
   dataset=next;
   const columns=next?.columns??[],numeric=columns.filter(isTMeasurement);
   for(const input of [samples,first,second])fill(input,numeric,'Choose a column');
   fill(ids,columns.filter(isHistogramCategory),'Choose a column');
   if(paired){fill(subject,columns,'Choose a column');fill(colorBy,columns.filter(isHistogramCategory),'No groups');}
   void listSamples([firstGroup.value,secondGroup.value]);
  },
  problem(){
   if(layout.value==='columns'&&first.value===second.value)return 'Choose two different sample columns.';
   if(layout.value==='category'&&firstGroup.value&&firstGroup.value===secondGroup.value)return 'Choose two different samples.';
   if(layout.value!=='summary'&&![...graphInputs.values()].some(input=>input.checked))return 'Choose at least one graph.';
   return '';
  },
  query(source,selection){
   const kind=layout.value,numbers=({name,n,mean,sd})=>({...(name?{name:name.value}:{}),n:n.valueAsNumber,mean:mean.valueAsNumber,sd:sd.valueAsNumber});
   return {columnIds:kind==='columns'?[first.value,second.value]:[kind==='category'?samples.value:source.columns[0].id],selection:kind==='summary'?null:selection,options:{layout:kind,
    ...(kind==='category'?{categoryColumnId:ids.value,...(firstGroup.value?{firstGroup:firstGroup.value}:{}),...(secondGroup.value?{secondGroup:secondGroup.value}:{})}:{}),
    ...(paired&&kind==='category'?{subjectColumnId:subject.value}:{}),...(paired&&kind!=='summary'&&colorBy.value?{groupColumnId:colorBy.value}:{}),
    ...(kind==='summary'?paired?{sample:numbers(typed[0])}:{samples:typed.map(numbers)}:{graphs:[...graphInputs].filter(([,input])=>input.checked).map(([key])=>key)}),
    confidence:confidence.valueAsNumber,difference:difference.valueAsNumber,alternative:alternative.value,...(equal?{equalVariances:equal.checked}:{})}};
  },
  title:({request,result})=>paired&&request.options.layout==='summary'?'summarized data':(paired?result.names:result.samples.map(sample=>sample.label)).join(' and '),
  restore(saved){
   layout.value=saved.layout;confidence.value=saved.confidence;difference.value=saved.difference;alternative.value=saved.alternative;if(equal)equal.checked=saved.equalVariances;
   if(saved.layout!=='summary')for(const [key,input] of graphInputs)input.checked=saved.graphs.includes(key);
   if(saved.layout==='columns')[first.value,second.value]=saved.columnIds;
   if(saved.layout==='summary')(paired?[saved.sample]:saved.samples).forEach((sample,index)=>{for(const key of Object.keys(sample))typed[index][key].value=sample[key];});
   if(paired){subject.value=saved.subjectColumnId??'';colorBy.value=saved.groupColumnId??'';}
   if(saved.layout==='category'){samples.value=saved.columnIds[0];ids.value=saved.categoryColumnId;void listSamples([saved.firstGroup,saved.secondGroup]);}
  },
 });
 for(const input of [ids,samples])input.addEventListener('change',()=>void listSamples([firstGroup.value,secondGroup.value]));
 return frame.setup;
}
