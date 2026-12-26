import {BOX_PLOT} from './boxplot.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {ANOVA_BEST,ANOVA_COMPARISONS,ANOVA_DEFAULT_GRAPHS,ANOVA_GRAPHS,ANOVA_INTERVALS,ANOVA_LAYOUTS,ANOVA_UNEQUAL_COMPARISONS,MAX_ANOVA_COLUMNS,ONE_WAY_ANOVA,ONE_WAY_ANOVA_NAME} from './one-way-anova.mjs';
import {createTestForm} from './t-test-form.mjs';
import {isTMeasurement} from './two-sample-t.mjs';

export function createOneWayAnovaSetup(config){
 const {document,api}=config,Option=document.defaultView.Option,{field,section,fill,start}=createTestForm(config,{method:ONE_WAY_ANOVA,name:ONE_WAY_ANOVA_NAME});
 const layout=field('Data arrangement','',ANOVA_LAYOUTS),response=field('Response','',[]),factor=field('Factor','',[]),responses=field('Responses (choose 2 or more)','',[]);
 Object.assign(responses,{multiple:true,size:6});
 const options=section('Options'),equal=field('Assume equal variances','checkbox',null,options),confidence=field('Confidence level (%)','number',null,options);
 equal.checked=true;Object.assign(confidence,{min:51,max:99.99,step:'any',value:95,required:true});
 const interval=field('Type of confidence interval','',ANOVA_INTERVALS,options);
 const comparing=section('Comparisons'),comparison=field('Comparison method','',ANOVA_COMPARISONS,comparing),control=field('Control level','',[],comparing),best=field('Best mean','',ANOVA_BEST,comparing);
 const errorRate=field('Error rate for comparisons (%)','number',null,comparing);
 Object.assign(errorRate,{min:.001,max:50,step:'any',value:5,required:true});
 const graphs=section('Graphs'),graphInputs=new Map(ANOVA_GRAPHS.map(([key,name])=>[key,field(name,'checkbox',null,graphs)]));
 for(const [key,input] of graphInputs)input.checked=ANOVA_DEFAULT_GRAPHS.includes(key);
 const chosen=()=>[...responses.selectedOptions].map(option=>option.value),active=()=>[...graphInputs].filter(([,input])=>input.checked&&!input.disabled).map(([key])=>key);
 let dataset,listing,listed='',wanted='';
 function setLevels(levels){
  control.replaceChildren(new Option('Choose a level',''),...levels.map(level=>new Option(level,level)));
  control.value=levels.includes(wanted)?wanted:'';
 }
 // Dunnett needs the level names, so read them only when that method is chosen.
 async function listLevels(){
  if(comparison.value!=='dunnett')return;
  if(layout.value==='columns'){listing?.abort();listed='';setLevels([...responses.selectedOptions].map(option=>option.textContent));return;}
  const key=JSON.stringify([dataset?.id,dataset?.version,response.value,factor.value]);
  if(key===listed)return;
  listing?.abort();listed=key;setLevels([]);
  if(!dataset||!response.value||!factor.value||response.value===factor.value)return;
  const ticket=listing=new AbortController();
  try{
   const {result}=await api.statisticalComputation({schemaVersion:1,method:BOX_PLOT,methodVersion:1,source:{datasetId:dataset.id,version:dataset.version,
    datasetSchemaVersion:dataset.schemaVersion,columnId:response.value},options:{layout:'category',columnIds:[response.value],categoryColumnId:factor.value,listGroups:true}},{signal:ticket.signal});
   if(listing===ticket)setLevels(result.levels.map(level=>level.label).sort(new Intl.Collator('en',{numeric:true,sensitivity:'base'}).compare));
  }catch(error){if(listing===ticket&&error.code!=='ABORTED')frame.say(error.message);}
 }
 function methods(){
  const list=equal.checked?ANOVA_COMPARISONS:ANOVA_UNEQUAL_COMPARISONS,previous=comparison.value;
  if(comparison.options.length===list.length)return;
  comparison.replaceChildren(...list.map(([key,text])=>new Option(text,key)));
  comparison.value=previous==='none'?'none':list[0][0];
 }
 control.addEventListener('change',()=>{wanted=control.value;});
 const frame=start({
  sync(busy){
   methods();
   const columns=layout.value==='columns',show=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;input.required=visible;};
   show(layout,true);show(response,!columns);show(factor,!columns);show(responses,columns);
   show(control,comparison.value==='dunnett');show(best,comparison.value==='mcb');show(errorRate,comparison.value!=='none');
   for(const input of [equal,confidence,interval,comparison,...graphInputs.values()])input.disabled=busy;
   show(graphInputs.get('differences'),comparison.value!=='none');show(graphInputs.get('order'),!columns);
   for(const input of graphInputs.values())input.required=false;
   void listLevels();
  },
  adopt(next){
   dataset=next;
   const columns=next?.columns??[],numeric=columns.filter(isTMeasurement);
   fill(response,numeric,'Choose a column');fill(responses,numeric);fill(factor,columns.filter(isHistogramCategory),'Choose a column');
  },
  problem(){
   const count=chosen().length;
   if(layout.value==='columns'&&(count<2||count>MAX_ANOVA_COLUMNS))return 'Choose 2 to '+MAX_ANOVA_COLUMNS+' response columns.';
   if(layout.value==='category'&&response.value===factor.value)return 'Choose a different column for the factor.';
   return active().length?'':'Choose at least one graph.';
  },
  query(source,selection){
   const columns=layout.value==='columns';
   return {columnIds:columns?chosen():[response.value],selection,options:{layout:layout.value,...(columns?{}:{categoryColumnId:factor.value}),equalVariances:equal.checked,confidence:confidence.valueAsNumber,
    interval:interval.value,comparison:comparison.value,...(comparison.value==='none'?{}:{errorRate:errorRate.valueAsNumber}),...(comparison.value==='dunnett'?{control:control.value}:{}),
    ...(comparison.value==='mcb'?{best:best.value}:{}),graphs:active()}};
  },
  title:({request,result})=>request.options.layout==='category'?result.measurementLabel+' by '+result.categoryLabel:result.samples.length>3?result.samples.length+' columns':result.samples.map(sample=>sample.label).join(', '),
  restore(saved){
   layout.value=saved.layout;equal.checked=saved.equalVariances;methods();
   confidence.value=saved.confidence;interval.value=saved.interval;comparison.value=saved.comparison;errorRate.value=saved.errorRate;best.value=saved.best??'largest';wanted=saved.control??'';listed='';
   for(const [key,input] of graphInputs)input.checked=saved.graphs.includes(key);
   if(saved.layout==='columns')for(const option of responses.options)option.selected=saved.columnIds.includes(option.value);
   else{response.value=saved.columnIds[0];factor.value=saved.categoryColumnId;}
  },
 });
 return frame.setup;
}
