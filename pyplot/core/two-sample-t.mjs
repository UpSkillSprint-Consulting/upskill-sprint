import {BOX_PLOT,boxPlotColumns,computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
export {isScatterMeasurement as isTMeasurement} from './scatter-design.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {pearson} from './tornado.mjs';
import {checkFields} from './validation-policy.mjs';

export const TWO_SAMPLE_T='two-sample-t';
export const TWO_SAMPLE_T_NAME='2-Sample t';
export const T_LAYOUTS=Object.freeze([
 ['category','Both samples are in one column'],['columns','Each sample is in its own column'],['summary','Summarized data'],
]);
export const T_ALTERNATIVES=Object.freeze([
 ['less','Difference < hypothesized difference'],['two-sided','Difference ≠ hypothesized difference'],['greater','Difference > hypothesized difference'],
]);
export const T_GRAPHS=Object.freeze([
 ['points','Individual value plot'],['box','Boxplot'],['difference','Difference and its confidence interval'],
]);
/** Minitab's guidance for a 2-sample t-test: more than 15 values in each sample. */
export const T_ROBUST_SIZE=15;
const MAX_MARKS=500,MAX_OUTLIERS=100;

const code='INVALID_STATISTICAL_REQUEST';
const invalid=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);
const text=(value,max=160)=>typeof value==='string'&&value.length<=max;

export function checkTestOptions({confidence,difference}){
 if(!Number.isFinite(confidence)||confidence<51||confidence>99.99)invalid('Enter a confidence level from 51 to 99.99.');
 if(!Number.isFinite(difference))invalid('Enter a numeric hypothesized difference.');
}
export function normalizeTwoSampleTOptions(input,columnId){
 checkFields(input,['layout','columnIds','categoryColumnId','firstGroup','secondGroup','samples','confidence','difference','alternative','equalVariances','graphs'],code);
 const {layout='category',columnIds=[columnId],categoryColumnId,firstGroup='',secondGroup='',samples,confidence=95,difference=0,
  alternative='two-sided',equalVariances=false,graphs=T_GRAPHS.map(([key])=>key)}=input;
 if(!has(T_LAYOUTS,layout)||!has(T_ALTERNATIVES,alternative)||typeof equalVariances!=='boolean')invalid('Choose valid 2-Sample t settings.');
 checkTestOptions({confidence,difference});
 if(!Array.isArray(graphs)||!graphs.length||graphs.some(graph=>!has(T_GRAPHS,graph)))invalid('Choose at least one graph.');
 const common={layout,columnIds:[...columnIds],confidence,difference,alternative,equalVariances,graphs:T_GRAPHS.map(([key])=>key).filter(key=>graphs.includes(key))};
 if(layout==='summary'){
  if(columnIds.length!==1||columnIds[0]!==columnId||!Array.isArray(samples)||samples.length!==2)invalid('Enter the size, mean and standard deviation of both samples.');
  const cleaned=samples.map((sample,index)=>{
   checkFields(sample,['name','n','mean','sd'],code);
   const {name='',n,mean,sd}=sample;
   if(!text(name,80)||!Number.isInteger(n)||n<2||n>1e9||!Number.isFinite(mean)||!Number.isFinite(sd)||sd<0)
    invalid('Each sample needs a whole-number size of 2 or more, a mean, and a standard deviation of 0 or more.');
   return {name:name.trim()||'Sample '+(index+1),n,mean,sd};
  });
  if(cleaned[0].name===cleaned[1].name)invalid('Give the two samples different names.');
  return {...common,graphs:['difference'],samples:cleaned};
 }
 if(layout==='columns'&&(columnIds.length!==2||columnIds[0]===columnIds[1]))invalid('Choose two different sample columns.');
 if(layout==='category'&&!categoryColumnId)invalid('Choose the column that holds the sample IDs.');
 if(!text(firstGroup)||!text(secondGroup)||firstGroup&&firstGroup===secondGroup)invalid('Choose two different samples.');
 normalizeBoxPlotOptions(boxOptions({layout,columnIds,categoryColumnId}),columnId);
 return {...common,...(layout==='category'?{categoryColumnId,...(firstGroup?{firstGroup}:{}),...(secondGroup?{secondGroup}:{})}:{})};
}

const boxOptions=({layout,columnIds,categoryColumnId},extra={})=>({layout,columnIds,...(layout==='category'?{categoryColumnId}:{}),points:'hidden',...extra});
export const tBoxRequest=(request,extra)=>({...request,method:BOX_PLOT,options:normalizeBoxPlotOptions(boxOptions(request.options,extra),request.source.columnId)});

export function twoSampleTColumns(dataset,request){
 if(request.options.layout!=='summary')return boxPlotColumns(dataset,tBoxRequest(request));
 // Summary statistics are typed in. The worksheet only anchors the result.
 if(dataset.schemaVersion!==request.source.datasetSchemaVersion||!dataset.columns.some(column=>column.id===request.source.columnId))
  invalid('The worksheet for this 2-Sample t is unavailable.');
 return {};
}

export function moments(values){
 let scale=0,mean=0,squares=0;
 for(const value of values)scale=Math.max(scale,Math.abs(value));
 if(!scale)return {n:values.length,mean:0,sd:0};
 for(let index=0;index<values.length;index++){
  const value=values[index]/scale,change=value-mean;
  mean+=change/(index+1);squares+=change*(value-mean);
 }
 return {n:values.length,mean:mean*scale,sd:values.length>1?Math.sqrt(squares/(values.length-1))*scale:null};
}

// Natural log of the lower normal tail. The continued fraction keeps far tails accurate.
function logNormalTail(z){
 if(z>-3){
  // Series for the area between 0 and z.
  let term=z,sum=z;
  for(let k=1;k<200&&Math.abs(term)>1e-17*Math.abs(sum);k++){term*=-z*z/2/k;sum+=term/(2*k+1);if(!term)break;}
  if(z<6)return Math.log(Math.max(Number.MIN_VALUE,.5+sum/Math.sqrt(2*Math.PI)));
  return Math.log1p(-Math.exp(logNormalTail(-z)));
 }
 const x=-z;
 let fraction=x;
 for(let k=60;k>0;k--)fraction=x+k/fraction;
 return -x*x/2-Math.log(fraction*Math.sqrt(2*Math.PI));
}

/** Anderson–Darling normality test with estimated mean and standard deviation (D'Agostino and Stephens p-value). */
export function normalityTest(values){
 const {n,mean,sd}=moments(values);
 if(n<8||!(sd>0))return null;
 const sorted=Float64Array.from(values).sort();
 let sum=0;
 for(let i=0;i<n;i++)sum+=(2*i+1)*(logNormalTail((sorted[i]-mean)/sd)+logNormalTail(-(sorted[n-1-i]-mean)/sd));
 const statistic=-n-sum/n,a=statistic*(1+.75/n+2.25/n**2);
 const p=a>=.6?Math.exp(1.2937-5.709*a+.0186*a*a):a>=.34?Math.exp(.9177-4.279*a-1.38*a*a):
  a>=.2?1-Math.exp(-8.318+42.796*a-59.938*a*a):1-Math.exp(-13.436+101.14*a-223.73*a*a);
 // The formula turns up again far beyond the values it was fitted to.
 return {statistic,p:a>13?0:Math.max(0,Math.min(1,p))};
}

/** The p-value and the interval of any t statistic. */
export function tInference({estimate,se,t,df},{level,alternative}){
 const both=studentTail(t,df),above=t>0?both/2:1-both/2;
 const margin=studentCritical(df,alternative==='two-sided'?level:2*level-1)*se;
 return {p:alternative==='two-sided'?both:alternative==='greater'?above:t>0?1-both/2:both/2,
  // A one-sided test has one bound. The other end is open.
  interval:[alternative==='less'?null:estimate-margin,alternative==='greater'?null:estimate+margin]};
}

/** The 2-sample t-test and its interval, from two sample sizes, means and standard deviations. */
export function twoSampleT([a,b],{confidence=95,difference=0,alternative='two-sided',equalVariances=false}={}){
 const pooledSd=Math.sqrt(((a.n-1)*a.sd**2+(b.n-1)*b.sd**2)/(a.n+b.n-2));
 const first=a.sd**2/a.n,second=b.sd**2/b.n;
 const se=equalVariances?pooledSd*Math.sqrt(1/a.n+1/b.n):Math.sqrt(first+second);
 const df=equalVariances?a.n+b.n-2:(first+second)**2/(first**2/(a.n-1)+second**2/(b.n-1));
 const estimate=a.mean-b.mean,t=(estimate-difference)/se,level=confidence/100;
 if(![se,df,t].every(Number.isFinite)||!(se>0))
  invalid('The values have no spread, or are too extreme, so a t-test cannot be calculated.','STATISTICAL_NUMERIC_FAILURE');
 return {estimate,se,t,df,...tInference({estimate,se,t,df},{level,alternative}),pooledSd,effect:estimate/pooledSd};
}

export const formatP=p=>p<.001?'< 0.001':p.toFixed(3);
export const pText=p=>'p '+(p<.001?'< 0.001':'= '+p.toFixed(3));
const plain=value=>Number(value.toPrecision(4)).toString();
/** Enough decimal places to tell both ends of the interval apart. */
export const testDecimals=({se})=>Math.max(0,Math.min(8,1-Math.floor(Math.log10(se))));
export function effectSize(d){
 const size=Math.abs(d);
 return size<.2?'very small':size<.5?'small':size<.8?'medium':'large';
}

export function conclude([a,b],test,{difference,alternative,confidence},unit){
 const significant=test.p<1-confidence/100-1e-12,units=unit?' '+unit:'';
 const zero=difference===0;
 const claim=alternative==='two-sided'?(zero?'the means of '+a+' and '+b+' differ':'the difference in means ('+a+' − '+b+') is not '+plain(difference)+units):
  zero?'the mean of '+a+' is '+(alternative==='less'?'less':'greater')+' than the mean of '+b:
   'the difference in means ('+a+' − '+b+') is '+(alternative==='less'?'less':'greater')+' than '+plain(difference)+units;
 if(!significant)return {significant,text:'Not enough evidence that '+claim+' ('+pText(test.p)+').'+
  (alternative==='two-sided'&&zero?' This does not show that the means are equal.':'')};
 const size=Math.abs(test.estimate),amount=size<1e9&&size>1e-7?size.toFixed(testDecimals(test)):plain(size);
 const direction=test.estimate===0?'':' '+a+' averages '+amount+units+(test.estimate>0?' higher':' lower')+' than '+b+'.';
 return {significant,text:'There is evidence that '+claim+' ('+pText(test.p)+').'+direction+
  (Math.abs(test.effect)<.2?' The gap is very small next to the spread of the data, so decide whether it matters in practice.':'')};
}

function checks(groups,options,pairing){
 const list=[],small=groups.filter(group=>group.n<=T_ROBUST_SIZE),add=(name,ok,message)=>list.push({name,ok,message});
 const names=items=>items.map(item=>item.label).join(' and ');
 if(options.layout!=='summary'){
  const skewed=groups.filter(group=>group.normality&&group.normality.p<.05),describe=items=>items.map(item=>item.label+' ('+pText(item.normality.p)+')').join(' and ');
  const wrong=skewed.filter(group=>group.n<=T_ROBUST_SIZE);
  if(wrong.length)add('Normality',false,describe(wrong)+' does not look normal, and the sample is small. Treat the p-value with caution.');
  else if(small.length)add('Normality',false,'With '+T_ROBUST_SIZE+' values or fewer in '+names(small)+', the test relies on normal data. '+
   (groups.every(group=>group.normality)?'No clear departure was found, but small samples rarely show one.':'There are too few values, or no spread, to check this.'));
  else if(skewed.length)add('Normality',true,describe(skewed)+' does not look normal. Both samples have more than '+T_ROBUST_SIZE+' values, so the test still works well unless the skew is severe.');
  else add('Normality',true,'Both samples have more than '+T_ROBUST_SIZE+' values and show no clear departure from normal.');
  const outliers=groups.filter(group=>group.outliers);
  add('Unusual values',!outliers.length,outliers.length?outliers.map(group=>group.label+': '+group.outliers).join(', ')+
   '. Check these rows for errors before you rely on the result.':'None beyond 1.5 times the interquartile range.');
 }else if(small.length)add('Sample size',false,'With '+T_ROBUST_SIZE+' values or fewer in '+names(small)+', the test relies on normal data. Summary values cannot show whether that holds.');
 const spreads=groups.map(group=>group.sd),ratio=Math.max(...spreads)/Math.min(...spreads);
 if(options.equalVariances)add('Equal variances',!(ratio>=2),ratio>=2?
  'One standard deviation is '+(Number.isFinite(ratio)?plain(ratio)+' times the other':'zero')+'. Clear “Assume equal variances”.':
  'The standard deviations are similar enough (ratio '+plain(ratio)+').');
 else add('Equal variances',true,'Not needed. This test allows different spreads.');
 if(pairing)add('Pairing',false,'Values on the same worksheet row move together (correlation '+pairing.r.toFixed(2)+'). If each row is the same part or person measured twice, the samples are not independent. Use Paired t instead (Stat > Basic Statistics).');
 return list;
}

const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export async function chooseGroups(dataset,request,control){
 const {options}=request;
 const {result:{levels}}=await computeBoxPlot(dataset,tBoxRequest(request,{listGroups:true}),control);
 const sorted=[...levels].sort((a,b)=>byName.compare(a.label,b.label)),listed=sorted.slice(0,8).map(level=>level.label).join(', ')+(sorted.length>8?', …':'');
 const find=label=>sorted.find(level=>level.label===label)??invalid('The sample “'+label+'” is not in the worksheet. Samples found: '+(listed||'none')+'.');
 const first=options.firstGroup&&find(options.firstGroup),second=options.secondGroup&&find(options.secondGroup);
 if(sorted.length<2)invalid('This test needs two samples. Samples found: '+(listed||'none')+'.');
 if(sorted.length>2&&!(first&&second))invalid('The sample ID column has '+sorted.length+' samples ('+listed+'). Choose which two to compare.');
 return first&&second?[first,second]:first?[first,sorted.find(level=>level!==first)]:second?[sorted.find(level=>level!==second),second]:sorted;
}

/** Values that belong to the same worksheet row in both sample columns. */
function pairedRows([a,b]){
 const other=new Map(b.rows.map((row,index)=>[row,b.values[index]])),x=[],y=[];
 a.rows.forEach((row,index)=>{if(other.has(row)){x.push(a.values[index]);y.push(other.get(row));}});
 if(x.length<6||x.length<.9*Math.max(a.rows.length,b.rows.length))return null;
 const r=pearson(x,y);
 if(r===null||r<.5)return null;
 const t=r*Math.sqrt((x.length-2)/Math.max(1e-300,1-r*r));
 return studentTail(t,x.length-2)<.05?{r,n:x.length}:null;
}

export function chooseMarks({values,rows,ids,groups},box,limit=MAX_MARKS){
 const all=values.map((value,index)=>({value,row:rows[index]+1,outlier:value<box.lowerWhisker||value>box.upperWhisker,
  ...(ids?{id:ids[index],group:groups[index]}:{})}));
 if(all.length<=limit)return all;
 const outliers=all.filter(mark=>mark.outlier).slice(0,Math.min(MAX_OUTLIERS,limit/2)),usual=all.filter(mark=>!mark.outlier),room=limit-outliers.length;
 return [...Array.from({length:Math.min(room,usual.length)},(_,index)=>usual[Math.floor(index*usual.length/room)]),...outliers];
}

export async function computeTwoSampleT(dataset,request,{signal,onProgress}={}){
 const {options}=request;
 let groups,unit=null,measurementLabel='Value',categoryLabel='',observations,pairing=null;
 if(options.layout==='summary'){
  twoSampleTColumns(dataset,request);
  groups=options.samples.map(({name,n,mean,sd},index)=>({key:'sample-'+(index+1),label:name,n,mean,sd}));
  measurementLabel='Mean';
  observations={included:groups[0].n+groups[1].n,excluded:{}};
 }else{
  const chosen=options.layout==='category'?await chooseGroups(dataset,request,{signal}):null;
  let records;
  const data=await computeBoxPlot(dataset,tBoxRequest(request,chosen?{groupKeys:chosen.map(level=>level.key)}:{}),{signal,onProgress},undefined,
   async input=>{records=new Map([...input.records.values()].map(record=>[record.primary.key,record]));});
  const {boxes}=data.result,keys=chosen?chosen.map(level=>level.key):options.columnIds;
  const short=keys.map((key,index)=>({label:chosen?chosen[index].label:records.get(key).primary.label,n:records.get(key)?.values.length??0})).filter(group=>group.n<2);
  if(short.length)invalid('Each sample needs at least 2 values. '+short.map(group=>group.label+' has '+group.n).join(', ')+'.','STATISTICAL_INSUFFICIENT_DATA');
  groups=keys.map(key=>{
   const {box}=boxes.find(item=>item.primary.key===key),record=records.get(key);
   return {key,label:record.primary.label,...moments(record.values),box,outliers:box.below+box.above,marks:chooseMarks(record,box),normality:normalityTest(record.values)};
  });
  if(options.layout==='columns')pairing=pairedRows(keys.map(key=>records.get(key)));
  unit=data.result.unit;categoryLabel=data.result.categoryLabel??'';
  measurementLabel=data.result.measurementLabel??groups.map(group=>group.label).join(' / ');
  observations=data.observations;
 }
 if(signal?.aborted)invalid('2-Sample t cancelled.','ABORTED');
 const test=twoSampleT(groups,options);
 for(const group of groups){
  group.se=group.sd/Math.sqrt(group.n);
  const margin=studentCritical(group.n-1,options.confidence/100)*group.se;
  group.interval=[group.mean-margin,group.mean+margin];
 }
 const conclusion=conclude(groups.map(group=>group.label),test,options,unit);
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit},observations,warnings:[],
  result:{samples:groups,test,conclusion,checks:checks(groups,options,pairing),unit,measurementLabel,categoryLabel}};
}

