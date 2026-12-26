import {boxPlotColumns,computeBoxPlot} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {histogramSteps} from './t-test-histogram.mjs';
import {checkTestOptions,chooseMarks,moments,normalityTest,pText,tBoxRequest,tInference,testDecimals} from './two-sample-t.mjs';
import {checkFields} from './validation-policy.mjs';

export const ONE_SAMPLE_T='one-sample-t';
export const ONE_SAMPLE_T_NAME='1-Sample t';
export const ONE_SAMPLE_LAYOUTS=Object.freeze([
 ['columns','One or more samples, each in a column'],['category','One column, split by a group'],['summary','Summarized data'],
]);
export const ONE_SAMPLE_ALTERNATIVES=Object.freeze([
 ['less','Mean < hypothesized mean'],['two-sided','Mean ≠ hypothesized mean'],['greater','Mean > hypothesized mean'],
]);
export const ONE_SAMPLE_GRAPHS=Object.freeze([
 ['histogram','Histogram'],['points','Individual value plot'],['box','Boxplot'],['interval','Mean and its confidence interval'],
]);
export const ONE_SAMPLE_DEFAULT_GRAPHS=Object.freeze(['points','box','interval']);
export const MAX_ONE_SAMPLES=10;
/** Minitab's guidance for a test on one sample: 20 values or more. */
export const ONE_SAMPLE_ROBUST_SIZE=20;

const code='INVALID_STATISTICAL_REQUEST';
const invalid=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);

export function normalizeOneSampleTOptions(input,columnId){
 checkFields(input,['layout','columnIds','categoryColumnId','sample','confidence','test','hypothesized','alternative','graphs'],code);
 const {layout='columns',columnIds=[columnId],categoryColumnId,sample,confidence=95,test=true,hypothesized=0,alternative='two-sided',graphs=ONE_SAMPLE_DEFAULT_GRAPHS}=input;
 if(!has(ONE_SAMPLE_LAYOUTS,layout)||!has(ONE_SAMPLE_ALTERNATIVES,alternative)||typeof test!=='boolean')invalid('Choose valid 1-Sample t settings.');
 if(test&&!Number.isFinite(hypothesized))invalid('Enter a numeric hypothesized mean.');
 checkTestOptions({confidence,difference:0});
 if(!Array.isArray(graphs)||!graphs.length||graphs.some(graph=>!has(ONE_SAMPLE_GRAPHS,graph)))invalid('Choose at least one graph.');
 if(!Array.isArray(columnIds)||!columnIds.length||columnIds.length>MAX_ONE_SAMPLES||new Set(columnIds).size!==columnIds.length||columnIds[0]!==columnId)
  invalid('Choose 1 to '+MAX_ONE_SAMPLES+' numeric columns.');
 const common={layout,columnIds:[...columnIds],confidence,test,...(test?{hypothesized}:{}),alternative,graphs:ONE_SAMPLE_GRAPHS.map(([key])=>key).filter(key=>graphs.includes(key))};
 if(layout==='summary'){
  if(columnIds.length!==1||!sample)invalid('Enter the sample size, mean and standard deviation.');
  checkFields(sample,['name','n','mean','sd'],code);
  const {name='',n,mean,sd}=sample;
  if(typeof name!=='string'||name.length>80||!Number.isInteger(n)||n<2||n>1e9||!Number.isFinite(mean)||!Number.isFinite(sd)||sd<=0)
   invalid('Enter a whole-number size of 2 or more, a mean, and a standard deviation above 0.');
  return {...common,graphs:['interval'],sample:{name:name.trim()||'Sample',n,mean,sd}};
 }
 if(layout==='category'&&(!categoryColumnId||columnIds.length!==1))invalid('Choose one measurement column and the column that splits it.');
 const options={...common,...(layout==='category'?{categoryColumnId}:{})};
 tBoxRequest({options,source:{columnId}});
 return options;
}

export function oneSampleTColumns(dataset,request){
 if(request.options.layout!=='summary')return boxPlotColumns(dataset,tBoxRequest(request));
 // Summary statistics are typed in. The worksheet only anchors the result.
 if(dataset.schemaVersion!==request.source.datasetSchemaVersion||!dataset.columns.some(column=>column.id===request.source.columnId))
  invalid('The worksheet for this 1-Sample t is unavailable.');
 return {};
}

/** The interval of one mean and, when asked for, its test against a hypothesized mean. */
export function oneSampleT({n,mean,sd},{confidence=95,test=true,hypothesized=0,alternative='two-sided'}={}){
 const se=sd/Math.sqrt(n),df=n-1,t=test?(mean-hypothesized)/se:0;
 const {p,interval}=tInference({estimate:mean,se,t,df},{level:confidence/100,alternative});
 if(![se,t,...interval.filter(end=>end!==null)].every(Number.isFinite)||!(se>0))
  invalid('The values have no spread, or are too extreme, so a t-test cannot be calculated.','STATISTICAL_NUMERIC_FAILURE');
 return {se,df,interval,...(test?{t,p,effect:(mean-hypothesized)/sd}:{})};
}

const amount=(value,decimals)=>Math.abs(value)<1e9?value.toFixed(decimals):value.toExponential(3);
const plain=value=>Number(value.toPrecision(7)).toString();
const list=items=>items.length<3?items.join(' and '):items.slice(0,-1).join(', ')+' and '+items.at(-1);

// Decimals follow the precision of the mean. A typed mean keeps every digit that was typed.
export const oneSampleDecimals=(samples,{layout,sample})=>Math.max(testDecimals({se:Math.min(...samples.map(item=>item.se))}),
 layout==='summary'?Math.min(8,(/\.(\d+)$/.exec(String(sample.mean))?.[1]??'').length):0);

function conclude(samples,options,unit){
 const units=unit?' '+unit:'',{confidence,test,hypothesized,alternative}=options,decimals=oneSampleDecimals(samples,options);
 if(!test){
  const {label,mean,interval:[low,high]}=samples[0],level=Number(confidence.toPrecision(6))+'%';
  return {significant:false,text:samples.length>1?'Estimated means for '+samples.length+' samples, with '+level+' confidence. No hypothesis test was requested.':
   'The mean of '+label+' is estimated at '+amount(mean,decimals)+units+', and with '+level+' confidence it is '+
   (low===null?'at most '+amount(high,decimals):high===null?'at least '+amount(low,decimals):'between '+amount(low,decimals)+' and '+amount(high,decimals))+units+'.'};
 }
 const relation={less:'less than ','two-sided':'not ',greater:'greater than '}[alternative]+plain(hypothesized)+units,passes=sample=>sample.p<1-confidence/100-1e-12;
 const found=samples.filter(passes);
 if(samples.length===1){
  const [{label,mean,p,effect}]=samples,gap=mean-hypothesized;
  return found.length?{significant:true,text:'There is evidence that the mean of '+label+' is '+relation+' ('+pText(p)+'). It averages '+amount(mean,decimals)+units+', which is '+
    amount(Math.abs(gap),decimals)+(gap<0?' below.':' above.')+(Math.abs(effect)<.2?' That gap is very small next to the spread of the data, so decide whether it matters in practice.':'')}:
   {significant:false,text:'Not enough evidence that the mean of '+label+' is '+relation+' ('+pText(p)+').'+(alternative==='two-sided'?' This does not show that the mean equals '+plain(hypothesized)+'.':'')};
 }
 const names=items=>list(items.map(item=>item.label+' ('+pText(item.p)+')'));
 return found.length?{significant:true,text:'There is evidence that '+(found.length===1?'the mean of ':'the means of ')+names(found)+(found.length===1?' is ':' are ')+relation+'.'+
   (found.length<samples.length?' Not enough evidence for '+list(samples.filter(sample=>!passes(sample)).map(sample=>sample.label))+'.':'')}:
  {significant:false,text:'Not enough evidence that any of the '+samples.length+' means is '+relation+'.'};
}

function checks(samples,skipped,{layout,test,confidence}){
 const items=[],add=(name,ok,message)=>items.push({name,ok,message}),limit=ONE_SAMPLE_ROBUST_SIZE,small=samples.filter(sample=>sample.n<limit);
 const names=group=>list(group.map(sample=>sample.label));
 if(skipped.length)add('Not analyzed',false,list(skipped.map(({label,reason})=>label+' ('+reason+')'))+'.');
 if(layout==='summary')add('Sample size',!small.length,small.length?'With fewer than '+limit+' values, the test relies on normal data. Summary values cannot show whether that holds.':
  'With '+limit+' values or more, the test works well unless the data are severely skewed.');
 else{
  const skewed=samples.filter(sample=>sample.normality?.p<.05),wrong=skewed.filter(sample=>sample.n<limit),describe=group=>list(group.map(sample=>sample.label+' ('+pText(sample.normality.p)+')'));
  if(wrong.length)add('Normality',false,describe(wrong)+(wrong.length>1?' do':' does')+' not look normal and the sample is small. Treat the result with caution.');
  else if(small.length)add('Normality',false,'With fewer than '+limit+' values in '+names(small)+', the test relies on normal data. '+
   (small.every(sample=>sample.normality)?'No clear departure was found, but small samples rarely show one.':'There are too few values to check this.'));
  else add('Normality',true,skewed.length?describe(skewed)+(skewed.length>1?' do':' does')+' not look normal. With '+limit+' values or more, the test still works well unless the skew is severe.':
   'There are '+limit+' values or more, and no clear departure from normal.');
  const unusual=samples.filter(sample=>sample.outliers);
  add('Unusual values',!unusual.length,unusual.length?list(unusual.map(sample=>{
   const rows=sample.marks.filter(mark=>mark.outlier).slice(0,5).map(mark=>mark.row);
   return sample.label+': '+sample.outliers+' ('+(rows.length>1?'rows ':'row ')+rows.join(', ')+(sample.outliers>rows.length?', …':'')+')';
  }))+'. Check for errors before you rely on the result.':'None beyond 1.5 times the interquartile range.');
 }
 if(test&&samples.length>1)add('Several tests',false,'With '+samples.length+' tests, the chance of at least one false alarm can reach '+
  Math.round(100*(1-(confidence/100)**samples.length))+'%. Treat a single small p-value with care.');
 return items;
}

const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export async function computeOneSampleT(dataset,request,{signal,onProgress}={}){
 const {options}=request;
 let samples,skipped=[],unit=null,measurementLabel='Mean',categoryLabel='',observations;
 if(options.layout==='summary'){
  oneSampleTColumns(dataset,request);
  const {name,...summary}=options.sample;
  samples=[{key:'sample',label:name,...summary}];observations={included:summary.n,excluded:{}};
 }else{
  let records;
  const data=await computeBoxPlot(dataset,tBoxRequest(request),{signal,onProgress},undefined,async input=>{records=[...input.records.values()];});
  if(options.layout==='category')records.sort((a,b)=>byName.compare(a.primary.label,b.primary.label));
  samples=[];
  for(const record of records){
   const {key,label}=record.primary,summary=moments(record.values);
   if(summary.n<2||!(summary.sd>0)){skipped.push({label,reason:summary.n<2?summary.n===1?'only 1 value':'no values':'no spread'});continue;}
   const {box}=data.result.boxes.find(item=>item.primary.key===key);
   samples.push({key,label,column:options.layout==='columns'?options.columnIds.indexOf(key):0,...summary,box,outliers:box.below+box.above,marks:chooseMarks(record,box),
    normality:normalityTest(record.values),...(options.graphs.includes('histogram')?{values:record.values}:{})});
  }
  if(!samples.length)invalid('A 1-Sample t needs at least 2 different values. '+(skipped.length?list(skipped.map(({label,reason})=>label+': '+reason))+'.':'No values were found.'),'STATISTICAL_INSUFFICIENT_DATA');
  unit=data.result.unit;categoryLabel=data.result.categoryLabel??'';observations=data.observations;
  measurementLabel=data.result.measurementLabel??(samples.length>3?'Value':samples.map(sample=>sample.label).join(' / '));
 }
 if(signal?.aborted)invalid('1-Sample t cancelled.','ABORTED');
 const histogram=options.graphs.includes('histogram')?histogramSteps(samples.map(sample=>sample.values)):null;
 samples=samples.map(({values,...sample})=>({...sample,...oneSampleT(sample,options)}));
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit},observations,warnings:[],
  result:{samples,conclusion:conclude(samples,options,unit),checks:checks(samples,skipped,options),...(histogram?{histogram}:{}),unit,measurementLabel,categoryLabel}};
}
