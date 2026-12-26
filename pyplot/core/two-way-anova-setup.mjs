import {isHistogramCategory} from './histogram-groups.mjs';
import {createTestForm} from './t-test-form.mjs';
import {TWO_WAY_ANOVA,TWO_WAY_ANOVA_NAME,TWO_WAY_DEFAULT_GRAPHS,TWO_WAY_DESIGNS,TWO_WAY_GRAPHS,TWO_WAY_LINES,TWO_WAY_METHODS,TWO_WAY_TERMS} from './two-way-anova.mjs';
import {isTMeasurement} from './two-sample-t.mjs';

export function createTwoWayAnovaSetup(config){
 const {field,section,fill,start}=createTestForm(config,{method:TWO_WAY_ANOVA,name:TWO_WAY_ANOVA_NAME});
 const response=field('Response','',[]),first=field('First factor','',[]),second=field('Second factor','',[]),design=field('Design','',TWO_WAY_DESIGNS);
 for(const input of [response,first,second])input.required=true;
 const model=section('Model'),interaction=field('Include the interaction','checkbox',null,model),confidence=field('Confidence level (%)','number',null,model);
 interaction.checked=true;Object.assign(confidence,{min:51,max:99.99,step:'any',value:95,required:true});
 const comparing=section('Comparisons'),comparison=field('Comparison method','',TWO_WAY_METHODS,comparing);
 const terms=new Map(TWO_WAY_TERMS.map(([key,name])=>[key,field(name,'checkbox',null,comparing)]));
 terms.get('first').checked=terms.get('second').checked=true;
 const errorRate=field('Error rate for comparisons (%)','number',null,comparing);
 Object.assign(errorRate,{min:.001,max:50,step:'any',value:5});
 const graphs=section('Graphs'),graphInputs=new Map(TWO_WAY_GRAPHS.map(([key,name])=>[key,field(name,'checkbox',null,graphs)]));
 for(const [key,input] of graphInputs)input.checked=TWO_WAY_DEFAULT_GRAPHS.includes(key);
 const lines=field('Lines in the interaction plot','',TWO_WAY_LINES,graphs);
 const replicated=()=>design.value==='with',active=inputs=>[...inputs].filter(([,input])=>input.checked&&!input.disabled).map(([key])=>key);
 return start({
  sync(busy){
   const comparisons=comparison.value!=='none',show=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible||busy;};
   for(const input of [response,first,second,design,confidence,comparison,lines,...graphInputs.values()])input.disabled=busy;
   // One value per combination leaves nothing to test the interaction with, and nothing to draw a box from.
   show(interaction,replicated());show(graphInputs.get('box'),replicated());
   for(const [key,input] of terms)show(input,comparisons&&(key!=='interaction'||replicated()&&interaction.checked));
   show(errorRate,comparisons);errorRate.required=comparisons;show(graphInputs.get('differences'),comparisons);
  },
  adopt(next){
   const columns=next?.columns??[],factors=columns.filter(isHistogramCategory);
   fill(response,columns.filter(isTMeasurement),'Choose a column');fill(first,factors,'Choose a column');fill(second,factors,'Choose a column');
  },
  problem(){
   if(new Set([response.value,first.value,second.value]).size<3)return 'Choose three different columns for the response and the two factors.';
   if(comparison.value!=='none'&&!active(terms).length)return 'Choose what to compare, or set the comparison method to None.';
   return active(graphInputs).length?'':'Choose at least one graph.';
  },
  query:(source,selection)=>({columnIds:[response.value],selection,options:{categoryColumnId:first.value,subgroupColumnId:second.value,replication:replicated(),interaction:replicated()&&interaction.checked,confidence:confidence.valueAsNumber,
   comparison:comparison.value,...(comparison.value==='none'?{}:{compare:active(terms),errorRate:errorRate.valueAsNumber}),lines:lines.value,graphs:active(graphInputs)}}),
  title:({result})=>result.measurementLabel+' by '+result.factors.map(factor=>factor.label).join(' and '),
  restore(saved){
   response.value=saved.columnIds[0];first.value=saved.categoryColumnId;second.value=saved.subgroupColumnId;design.value=saved.replication?'with':'without';interaction.checked=saved.interaction||!saved.replication;confidence.value=saved.confidence;
   comparison.value=saved.comparison;lines.value=saved.lines;errorRate.value=saved.errorRate??5;
   for(const [key,input] of terms)input.checked=saved.compare?saved.compare.includes(key):key!=='interaction';
   for(const [key,input] of graphInputs)input.checked=saved.graphs.includes(key);
  },
 }).setup;
}
