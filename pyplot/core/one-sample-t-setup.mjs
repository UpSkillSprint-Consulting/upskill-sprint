import {isHistogramCategory} from './histogram-groups.mjs';
import {MAX_ONE_SAMPLES,ONE_SAMPLE_ALTERNATIVES,ONE_SAMPLE_DEFAULT_GRAPHS,ONE_SAMPLE_GRAPHS,ONE_SAMPLE_LAYOUTS,ONE_SAMPLE_T,ONE_SAMPLE_T_NAME} from './one-sample-t.mjs';
import {createTestForm} from './t-test-form.mjs';
import {isTMeasurement} from './two-sample-t.mjs';

export function createOneSampleTSetup(config){
 const {field,section,fieldset,fill,start}=createTestForm(config,{method:ONE_SAMPLE_T,name:ONE_SAMPLE_T_NAME});
 const layout=field('Data arrangement','',ONE_SAMPLE_LAYOUTS),samples=field('Samples (choose one or more)','',[]);
 Object.assign(samples,{multiple:true,size:6});
 const value=field('Sample','',[]),split=field('Split by','',[]),box=fieldset('Sample');
 const typed={name:field('Sample name','text',null,box),n:field('Sample size','number',null,box),mean:field('Sample mean','number',null,box),sd:field('Standard deviation','number',null,box)};
 Object.assign(typed.name,{maxLength:80,placeholder:'Sample'});Object.assign(typed.n,{min:2,step:1});typed.mean.step='any';Object.assign(typed.sd,{min:0,step:'any'});
 const test=field('Perform hypothesis test','checkbox'),hypothesized=field('Hypothesized mean','number');
 test.checked=true;Object.assign(hypothesized,{step:'any',placeholder:'For example a target'});
 const options=section('Options'),graphs=section('Graphs'),confidence=field('Confidence level (%)','number',null,options);
 Object.assign(confidence,{min:51,max:99.99,step:'any',value:95,required:true});
 const alternative=field('Alternative hypothesis','',ONE_SAMPLE_ALTERNATIVES,options);
 alternative.value='two-sided';
 const graphInputs=new Map(ONE_SAMPLE_GRAPHS.map(([key,name])=>[key,field(name,'checkbox',null,graphs)]));
 for(const [key,input] of graphInputs)input.checked=ONE_SAMPLE_DEFAULT_GRAPHS.includes(key);
 const chosen=()=>[...samples.selectedOptions].map(option=>option.value);
 return start({
  sync(busy){
   const kind=layout.value,show=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;input.required=visible;};
   show(layout,true);show(samples,kind==='columns');show(value,kind==='category');show(split,kind==='category');
   box.hidden=kind!=='summary';
   for(const [key,input] of Object.entries(typed)){input.disabled=box.hidden||busy;input.required=!box.hidden&&key!=='name';}
   show(hypothesized,test.checked);
   graphs.hidden=kind==='summary';
   for(const input of [test,confidence,alternative,...graphInputs.values()])input.disabled=busy;
  },
  adopt(dataset){
   const columns=dataset?.columns??[],numeric=columns.filter(isTMeasurement);
   fill(samples,numeric);fill(value,numeric,'Choose a column');fill(split,columns.filter(isHistogramCategory),'Choose a column');
  },
  problem(){
   if(layout.value==='columns'&&chosen().length>MAX_ONE_SAMPLES)return 'Choose up to '+MAX_ONE_SAMPLES+' columns.';
   if(layout.value==='category'&&value.value===split.value)return 'Choose a different column to split by.';
   if(layout.value!=='summary'&&![...graphInputs.values()].some(input=>input.checked))return 'Choose at least one graph.';
   return '';
  },
  query(dataset,selection){
   const kind=layout.value;
   return {columnIds:kind==='columns'?chosen():[kind==='category'?value.value:dataset.columns[0].id],selection:kind==='summary'?null:selection,options:{layout:kind,
    ...(kind==='category'?{categoryColumnId:split.value}:{}),
    ...(kind==='summary'?{sample:{name:typed.name.value,n:typed.n.valueAsNumber,mean:typed.mean.valueAsNumber,sd:typed.sd.valueAsNumber}}:
     {graphs:[...graphInputs].filter(([,input])=>input.checked).map(([key])=>key)}),
    confidence:confidence.valueAsNumber,test:test.checked,...(test.checked?{hypothesized:hypothesized.valueAsNumber}:{}),alternative:alternative.value}};
  },
  title({request,result}){
   const names=result.samples.map(sample=>sample.label);
   return request.options.layout==='category'?result.measurementLabel+' by '+result.categoryLabel:names.length>2?names.length+' samples':names.join(' and ');
  },
  restore(saved){
   layout.value=saved.layout;confidence.value=saved.confidence;test.checked=saved.test;hypothesized.value=saved.hypothesized??'';alternative.value=saved.alternative;
   if(saved.layout!=='summary')for(const [key,input] of graphInputs)input.checked=saved.graphs.includes(key);
   if(saved.layout==='columns')for(const option of samples.options)option.selected=saved.columnIds.includes(option.value);
   if(saved.layout==='category'){value.value=saved.columnIds[0];split.value=saved.categoryColumnId;}
   if(saved.layout==='summary')for(const [key,input] of Object.entries(typed))input.value=saved.sample[key];
  },
 }).setup;
}
