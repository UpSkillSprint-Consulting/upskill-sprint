import {computeBoxPlot} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {gaussianDensity} from './density-kernel.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {boxPlot} from './scatter-marginal-statistics.mjs';
import {studentCritical} from './scatter-fit-intervals.mjs';
import {pearson} from './tornado.mjs';
import {T_ALTERNATIVES,checkTestOptions,chooseGroups,chooseMarks,conclude,moments,normalityTest,pText,tBoxRequest,tInference} from './two-sample-t.mjs';
import {checkFields} from './validation-policy.mjs';

export const PAIRED_T='paired-t';
export const PAIRED_T_NAME='Paired t';
export const PAIRED_LAYOUTS=Object.freeze([
 ['columns','Each sample is in a column'],['category','Both samples are in one column, with a pair ID'],['summary','Summarized data (differences)'],
]);
export const PAIRED_GRAPHS=Object.freeze([
 ['raincloud','Paired raincloud plot'],['points','Individual value plot of differences'],['box','Boxplot of differences'],
 ['histogram','Histogram of differences'],['difference','Mean difference and its confidence interval'],
]);
export const PAIRED_DEFAULT_GRAPHS=Object.freeze(['raincloud','points','box','difference']);
export const MAX_PAIR_GROUPS=6;
/** Minitab's guidance for a test on one set of values: 20 or more. */
export const PAIRED_ROBUST_SIZE=20;
const MAX_DRAWN_PAIRS=300,NO_GROUP='No group';

const code='INVALID_STATISTICAL_REQUEST';
const invalid=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);
const text=(value,max=160)=>typeof value==='string'&&value.length<=max;

export function normalizePairedTOptions(input,columnId){
 checkFields(input,['layout','columnIds','categoryColumnId','subjectColumnId','firstGroup','secondGroup','groupColumnId','sample','confidence','difference','alternative','graphs'],code);
 const {layout='columns',columnIds=[columnId],categoryColumnId,subjectColumnId,firstGroup='',secondGroup='',groupColumnId,sample,confidence=95,difference=0,
  alternative='two-sided',graphs=PAIRED_DEFAULT_GRAPHS}=input;
 if(!has(PAIRED_LAYOUTS,layout)||!has(T_ALTERNATIVES,alternative))invalid('Choose valid Paired t settings.');
 checkTestOptions({confidence,difference});
 if(!Array.isArray(graphs)||!graphs.length||graphs.some(graph=>!has(PAIRED_GRAPHS,graph)))invalid('Choose at least one graph.');
 const common={layout,columnIds:[...columnIds],confidence,difference,alternative,graphs:PAIRED_GRAPHS.map(([key])=>key).filter(key=>graphs.includes(key))};
 if(layout==='summary'){
  if(columnIds.length!==1||columnIds[0]!==columnId||!sample)invalid('Enter the number of pairs, the mean difference and its standard deviation.');
  checkFields(sample,['n','mean','sd'],code);
  const {n,mean,sd}=sample;
  if(!Number.isInteger(n)||n<2||n>1e9||!Number.isFinite(mean)||!Number.isFinite(sd)||sd<0)
   invalid('Enter 2 or more pairs, a mean difference, and a standard deviation of 0 or more.');
  return {...common,graphs:['difference'],sample:{n,mean,sd}};
 }
 if(layout==='columns'&&(columnIds.length!==2||columnIds[0]===columnIds[1]))invalid('Choose two different sample columns.');
 if(layout==='category'&&(!categoryColumnId||!subjectColumnId))invalid('Choose the sample ID column and the pair ID column.');
 if(layout==='category'&&(subjectColumnId===categoryColumnId||subjectColumnId===columnId))invalid('Choose a separate pair ID column.');
 if([subjectColumnId,groupColumnId].some(id=>id!==undefined&&!text(id,4096))||groupColumnId&&[...columnIds,categoryColumnId].includes(groupColumnId))
  invalid('Choose a separate column to color the pairs by.');
 if(!text(firstGroup)||!text(secondGroup)||firstGroup&&firstGroup===secondGroup)invalid('Choose two different samples.');
 const options={...common,...(layout==='category'?{categoryColumnId,subjectColumnId,...(firstGroup?{firstGroup}:{}),...(secondGroup?{secondGroup}:{})}:{}),
  ...(groupColumnId?{groupColumnId}:{})};
 tBoxRequest({options,source:{columnId}});
 return options;
}

export function pairedTColumns(dataset,request){
 const {options,source}=request,find=id=>dataset.columns.findIndex(column=>column.id===id);
 if(dataset.schemaVersion!==source.datasetSchemaVersion||find(source.columnId)<0||
    options.subjectColumnId&&find(options.subjectColumnId)<0||options.groupColumnId&&!isHistogramCategory(dataset.columns[find(options.groupColumnId)]??{}))
  invalid('The saved Paired t columns are unavailable on this worksheet revision.');
 return {subject:find(options.subjectColumnId),group:find(options.groupColumnId)};
}

/** The test on the differences: their number, mean and standard deviation. */
export function pairedT({n,mean,sd},{confidence=95,difference=0,alternative='two-sided'}={}){
 const se=sd/Math.sqrt(n),t=(mean-difference)/se;
 if(!Number.isFinite(se)||!Number.isFinite(t)||!(se>0))
  invalid('Every pair has the same difference, or the values are too extreme, so a t-test cannot be calculated.','STATISTICAL_NUMERIC_FAILURE');
 const test={estimate:mean,se,t,df:n-1};
 return {...test,...tInference(test,{level:confidence/100,alternative}),effect:mean/sd};
}

/** Matches the two samples by worksheet row, or by pair ID. Only complete pairs are kept. */
function matchPairs(records,keys,{subject,group},reader,layout){
 const partners=new Map(),order=[],empty=value=>value==null||typeof value==='string'&&!value.trim();
 let missingId=0;
 keys.forEach((key,side)=>{
  const record=records.get(key);
  record?.rows.forEach((row,index)=>{
   const id=layout==='columns'?row+1:reader.value(row,subject);
   if(empty(id)){missingId++;return;}
   let pair=partners.get(id);
   if(!pair){pair={id:String(id).slice(0,160),values:[null,null],rows:[null,null]};partners.set(id,pair);order.push(pair);}
   if(pair.values[side]!==null)invalid('Pair ID “'+pair.id+'” appears more than once in '+record.primary.label+'. Keep one value per pair and sample.');
   pair.values[side]=record.values[index];pair.rows[side]=row;
  });
 });
 const pairs=order.filter(pair=>!pair.values.includes(null));
 for(const pair of pairs){
  pair.difference=pair.values[0]-pair.values[1];
  const value=group<0?null:pair.rows.map(row=>reader.value(row,group)).find(item=>!empty(item));
  pair.group=group<0?'':value===undefined?NO_GROUP:String(value).slice(0,160);
 }
 return {pairs,incomplete:order.length-pairs.length,missingId};
}

/** Clouds, boxes, points and connecting lines, in the form that the Raincloud Plot draws. */
async function pairedCloud(pairs,keys,labels,groups,checkpoint){
 const boxes=[],paths=[],drawn=new Map();
 for(const {key,label} of groups){
  const members=pairs.filter(pair=>pair.group===label||!key),limit=Math.min(members.length,Math.max(20,Math.floor(MAX_DRAWN_PAIRS/groups.length)));
  drawn.set(label,Array.from({length:limit},(_,index)=>members[Math.floor(index*members.length/limit)]));
 }
 for(const [side,stage] of keys.entries())for(const {key,label} of groups){
  const members=pairs.filter(pair=>pair.group===label||!key),typed=Float64Array.from(members,pair=>pair.values[side]);
  const {box}=await boxPlot(typed,{},checkpoint);
  const curve=typed.length>1&&typed[0]<typed.at(-1)?await gaussianDensity(typed,1,checkpoint,{pointBudget:256,bandLimit:384,range:[typed[0],typed.at(-1)]}):{bandwidth:null,curve:null};
  boxes.push({primary:{key:stage,label:labels[side]},secondary:key?{key,label}:null,n:members.length,box,curve,
   marks:drawn.get(label).map(pair=>({value:pair.values[side],row:pair.rows[side]+1,fields:[]}))});
 }
 for(const {key,label} of groups)for(const pair of drawn.get(label))
  paths.push({id:pair.id,group:key,points:keys.map((stage,side)=>({stage,row:pair.rows[side]+1,value:pair.values[side]}))});
 return {boxes,paths,stages:keys,groupLabels:groups.map(({key,label})=>[key,label])};
}

function differenceHistogram(values){
 let low=Infinity,high=-Infinity;
 for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
 if(!(low<high))return null;
 const rough=(high-low)/Math.min(40,Math.ceil(1+Math.log2(values.length))),power=10**Math.floor(Math.log10(rough));
 const step=[1,2,2.5,5,10].map(size=>size*power).findLast(size=>size<=rough*1.0000001),start=Math.floor(low/step),counts=[];
 for(const value of values){const bin=Math.floor(value/step)-start;counts[bin]=(counts[bin]??0)+1;}
 return {step,bins:Array.from(counts,(count,index)=>({from:(start+index)*step,count:count??0}))};
}

function checks({n,normality,outliers,marks},{options,correlation,incomplete,names}){
 const list=[],add=(name,ok,message)=>list.push({name,ok,message}),small=n<PAIRED_ROBUST_SIZE;
 if(options.layout==='summary'){
  if(small)add('Sample size',false,'With fewer than '+PAIRED_ROBUST_SIZE+' pairs, the test relies on normal differences. Summary values cannot show whether that holds.');
  else add('Sample size',true,'With '+PAIRED_ROBUST_SIZE+' pairs or more, the test works well unless the differences are severely skewed.');
  return list;
 }
 const skewed=normality&&normality.p<.05;
 if(skewed&&small)add('Normality',false,'The differences do not look normal ('+pText(normality.p)+'), and there are fewer than '+PAIRED_ROBUST_SIZE+' pairs. Treat the p-value with caution.');
 else if(small)add('Normality',false,'With fewer than '+PAIRED_ROBUST_SIZE+' pairs, the test relies on normal differences. '+
  (normality?'No clear departure was found, but small samples rarely show one.':'There are too few pairs to check this.'));
 else add('Normality',true,skewed?'The differences do not look normal ('+pText(normality.p)+'). With '+PAIRED_ROBUST_SIZE+' pairs or more, the test still works well unless the skew is severe.':
  'There are '+PAIRED_ROBUST_SIZE+' pairs or more, and the differences show no clear departure from normal.');
 const unusual=marks.filter(mark=>mark.outlier).slice(0,5).map(mark=>mark.id);
 add('Unusual differences',!outliers,outliers?outliers+' beyond 1.5 times the interquartile range ('+(options.layout==='columns'?(unusual.length>1?'rows ':'row '):unusual.length>1?'pairs ':'pair ')+unusual.join(', ')+(outliers>unusual.length?', …':'')+
  '). Check for errors before you rely on the result.':'None beyond 1.5 times the interquartile range.');
 if(correlation!==null)add('Pairing',correlation>0,correlation>0?names[0]+' and '+names[1]+' move together (correlation '+correlation.toFixed(2)+'), as pairs usually do.':
  names[0]+' and '+names[1]+' do not move together (correlation '+correlation.toFixed(2)+'). Check that the two values in each pair belong to the same item.');
 if(incomplete)add('Incomplete pairs',false,incomplete+(incomplete===1?' item has':' items have')+' only one of the two values and '+(incomplete===1?'is':'are')+' left out.');
 return list;
}

/** Summarized differences have no sample names. */
function concludeSummary(test,{difference,alternative,confidence}){
 const significant=test.p<1-confidence/100-1e-12,claim='the mean difference is '+{less:'less than ','two-sided':'not ',greater:'greater than '}[alternative]+Number(difference.toPrecision(7));
 return {significant,text:(significant?'There is evidence that ':'Not enough evidence that ')+claim+' ('+pText(test.p)+').'+
  (significant&&Math.abs(test.effect)<.2?' The difference is very small next to its spread, so decide whether it matters in practice.':'')};
}

export async function computePairedT(dataset,request,{signal,onProgress}={}){
 const {options}=request,columns=pairedTColumns(dataset,request);
 const conclusion=(names,test,unit)=>conclude(names,test,options,unit);
 if(options.layout==='summary'){
  const {n,mean,sd}=options.sample,test=pairedT(options.sample,options),names=['Sample 1','Sample 2'];
  return {schemaVersion:1,request,provenance:{selection:request.selection,unit:null},observations:{included:n,excluded:{}},warnings:[],
   result:{names,samples:[],differences:{n,mean,sd,se:test.se},test,conclusion:concludeSummary(test,options),
    checks:checks({n},{options}),unit:null,measurementLabel:'',categoryLabel:'',groupLabel:''}};
 }
 let last=performance.now();
 const checkpoint=async()=>{
  if(signal?.aborted)invalid('Paired t cancelled.','ABORTED');
  if(performance.now()-last>=8){await yieldToEventLoop();last=performance.now();}
  if(signal?.aborted)invalid('Paired t cancelled.','ABORTED');
 };
 const chosen=options.layout==='category'?await chooseGroups(dataset,request,{signal}):null;
 const keys=chosen?chosen.map(level=>level.key):options.columnIds;
 let matched,labels;
 const data=await computeBoxPlot(dataset,tBoxRequest(request,chosen?{groupKeys:keys}:{}),{signal,onProgress},undefined,async({records,reader})=>{
  const byKey=new Map([...records.values()].map(record=>[record.primary.key,record]));
  labels=keys.map((key,index)=>chosen?.[index].label??byKey.get(key)?.primary.label);
  matched=matchPairs(byKey,keys,columns,reader,options.layout);
 });
 const {pairs,incomplete,missingId}=matched,{unit}=data.result;
 if(pairs.length<2)invalid('A Paired t needs at least 2 complete pairs. Pairs found: '+pairs.length+'.','STATISTICAL_INSUFFICIENT_DATA');
 const values=pairs.map(pair=>pair.difference),summary=moments(values),test=pairedT(summary,options);
 const {box}=await boxPlot(Float64Array.from(values),{},checkpoint);
 const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
 const groupNames=columns.group<0?[]:[...new Set(pairs.map(pair=>pair.group))].sort((a,b)=>(a===NO_GROUP)-(b===NO_GROUP)||byName.compare(a,b));
 if(groupNames.length>MAX_PAIR_GROUPS)invalid('Color the pairs by a column with up to '+MAX_PAIR_GROUPS+' groups. This column has '+groupNames.length+'.');
 const groups=groupNames.length?groupNames.map((label,index)=>({key:'group-'+(index+1),label})):[{key:'',label:''}];
 const marks=chooseMarks({values,rows:pairs.map(pair=>pair.rows[0]),ids:pairs.map(pair=>pair.id),groups:pairs.map(pair=>groupNames.indexOf(pair.group))},box);
 const interval=group=>{const margin=studentCritical(group.n-1,options.confidence/100)*group.sd/Math.sqrt(group.n);return [group.mean-margin,group.mean+margin];};
 const samples=keys.map((key,side)=>{
  const sample={key,label:labels[side],...moments(pairs.map(pair=>pair.values[side]))};
  return {...sample,se:sample.sd/Math.sqrt(sample.n),interval:interval(sample)};
 });
 const differences={...summary,se:test.se,box,outliers:box.below+box.above,marks,normality:normalityTest(values)};
 const correlation=pairs.length>2?pearson(pairs.map(pair=>pair.values[0]),pairs.map(pair=>pair.values[1])):null;
 const groupSummary=groupNames.map(label=>({label,...moments(pairs.filter(pair=>pair.group===label).map(pair=>pair.difference))}));
 const excluded={...data.observations.excluded,...(missingId?{missingPairId:missingId}:{}),...(incomplete?{incompletePair:incomplete}:{})};
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit},observations:{included:pairs.length*2,excluded},warnings:[],
  result:{names:labels,samples,differences,test,conclusion:conclusion(labels,test,unit),checks:checks(differences,{options,correlation,incomplete,names:labels}),
   ...(groupSummary.length?{pairGroups:groupSummary}:{}),
   ...(options.graphs.includes('raincloud')?{cloud:await pairedCloud(pairs,keys,labels,groups,checkpoint)}:{}),
   ...(options.graphs.includes('histogram')?{histogram:differenceHistogram(values)}:{}),
   unit,measurementLabel:data.result.measurementLabel??labels.join(' / '),categoryLabel:data.result.categoryLabel??'',
   groupLabel:columns.group<0?'':dataset.columns[columns.group].name}};
}
