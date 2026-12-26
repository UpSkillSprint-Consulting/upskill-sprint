import {compareMeans,groupLetters} from './anova-comparisons.mjs';
import {fTail} from './anova-distributions.mjs';
import {boxPlotColumns,computeBoxPlot} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {modelQuantile} from './distribution-fit.mjs';
import {histogramSteps} from './t-test-histogram.mjs';
import {checkTestOptions,chooseMarks,moments,normalityTest,pText,tBoxRequest,tInference,testDecimals} from './two-sample-t.mjs';
import {checkFields} from './validation-policy.mjs';

export const ONE_WAY_ANOVA='one-way-anova';
export const ONE_WAY_ANOVA_NAME='One-Way ANOVA';
export const ANOVA_LAYOUTS=Object.freeze([
 ['category','Response data are in one column for all factor levels'],['columns','Response data are in a separate column for each factor level'],
]);
export const ANOVA_COMPARISONS=Object.freeze([
 ['tukey','Tukey (all pairs)'],['fisher','Fisher (all pairs, individual error rate)'],['dunnett','Dunnett (each level against a control)'],['mcb','Hsu MCB (each level against the best)'],['none','None'],
]);
export const ANOVA_UNEQUAL_COMPARISONS=Object.freeze([['games-howell','Games-Howell (all pairs)'],['none','None']]);
export const ANOVA_BEST=Object.freeze([['largest','Largest mean is best'],['smallest','Smallest mean is best']]);
export const ANOVA_INTERVALS=Object.freeze([['two-sided','Two-sided'],['lower','Lower bound'],['upper','Upper bound']]);
export const ANOVA_GRAPHS=Object.freeze([
 ['points','Individual value plot'],['box','Boxplot'],['interval','Interval plot (mean and its confidence interval)'],['differences','Interval plot for differences of means'],
 ['probability','Normal probability plot of residuals'],['residuals','Histogram of residuals'],['fits','Residuals versus fits'],['order','Residuals versus order'],
]);
export const ANOVA_RESIDUAL_GRAPHS=Object.freeze(['probability','residuals','fits','order']);
export const ANOVA_DEFAULT_GRAPHS=Object.freeze(['points','box','interval','differences']);
export const MAX_ANOVA_LEVELS=20;
export const MAX_ANOVA_COLUMNS=10;
const MAX_POINTS=3000,MAX_RESIDUALS=1000;
/** Minitab's guidance: 15 values per level for 2 to 9 levels, and 20 for more. */
export const anovaRobustSize=levels=>levels>9?20:15;

const code='INVALID_STATISTICAL_REQUEST';
const invalid=(message,errorCode=code)=>{throw new DataError(errorCode,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);
export const comparisonName=key=>({tukey:'Tukey',fisher:'Fisher',dunnett:'Dunnett',mcb:'Hsu MCB','games-howell':'Games-Howell'})[key];

export function normalizeOneWayAnovaOptions(input,columnId){
 checkFields(input,['layout','columnIds','categoryColumnId','equalVariances','confidence','interval','comparison','errorRate','control','best','graphs'],code);
 const {layout='category',columnIds=[columnId],categoryColumnId,equalVariances=true,confidence=95,interval='two-sided',comparison=equalVariances?'tukey':'games-howell',
  errorRate=5,control='',best='largest',graphs=ANOVA_DEFAULT_GRAPHS}=input;
 if(!has(ANOVA_LAYOUTS,layout)||!has(ANOVA_INTERVALS,interval)||!has(ANOVA_BEST,best)||typeof equalVariances!=='boolean')invalid('Choose valid One-Way ANOVA settings.');
 if(!has(equalVariances?ANOVA_COMPARISONS:ANOVA_UNEQUAL_COMPARISONS,comparison))
  invalid(equalVariances?'Choose a valid comparison method.':'Without equal variances, use the Games-Howell comparisons.');
 checkTestOptions({confidence,difference:0});
 if(!Number.isFinite(errorRate)||errorRate<.001||errorRate>50)invalid('Enter an error rate from 0.001 to 50.');
 if(typeof control!=='string'||control.length>160)invalid('Choose a valid control level.');
 if(!Array.isArray(graphs)||!graphs.length||graphs.some(graph=>!has(ANOVA_GRAPHS,graph)))invalid('Choose at least one graph.');
 if(comparison==='none'&&graphs.every(graph=>graph==='differences'))invalid('Choose a comparison method, or another graph.');
 if(layout==='columns'&&(!Array.isArray(columnIds)||columnIds.length<2||columnIds.length>MAX_ANOVA_COLUMNS))invalid('Choose 2 to '+MAX_ANOVA_COLUMNS+' response columns.');
 if(layout==='columns'&&graphs.includes('order'))invalid('Residuals versus order needs all responses in one column.');
 if(layout==='category'&&!categoryColumnId)invalid('Choose the column that holds the factor levels.');
 const options={layout,columnIds:[...columnIds],...(layout==='category'?{categoryColumnId}:{}),equalVariances,confidence,interval,comparison,errorRate,
  ...(comparison==='dunnett'?{control:control.trim()}:{}),...(comparison==='mcb'?{best}:{}),graphs:ANOVA_GRAPHS.map(([key])=>key).filter(key=>graphs.includes(key))};
 tBoxRequest({options,source:{columnId}});
 return options;
}
export const oneWayAnovaColumns=(dataset,request)=>boxPlotColumns(dataset,tBoxRequest(request));

/** The analysis of variance itself, from the size, mean and standard deviation of each level. */
export function oneWayAnova(samples,{equalVariances=true}={}){
 const count=samples.length,total=samples.reduce((sum,{n})=>sum+n,0),grand=samples.reduce((sum,{n,mean})=>sum+n*mean,0)/total,df=count-1;
 const inside=samples.map(({n,sd})=>n>1?(n-1)*sd**2:0),between=samples.reduce((sum,{n,mean})=>sum+n*(mean-grand)**2,0),within=inside.reduce((sum,part)=>sum+part,0),whole=between+within;
 const press=samples.every(({n})=>n>1)?samples.reduce((sum,{n},index)=>sum+inside[index]/(1-1/n)**2,0):null;
 const error={df:total-count,ss:within,ms:within/(total-count)};
 const fit={s:Math.sqrt(error.ms),r2:between/whole,adjusted:1-error.ms/(whole/(total-1)),predicted:press===null?null:Math.max(0,1-press/whole)};
 let f,df2,p;
 if(equalVariances){f=between/df/error.ms;df2=error.df;}
 else{
  // Welch's test weighs each mean by its own precision.
  const weights=samples.map(({n,sd})=>n/sd**2),sum=weights.reduce((a,b)=>a+b,0),centre=samples.reduce((part,{mean},index)=>part+weights[index]*mean,0)/sum;
  const spread=samples.reduce((part,{n},index)=>part+(1-weights[index]/sum)**2/(n-1),0);
  f=samples.reduce((part,{mean},index)=>part+weights[index]*(mean-centre)**2,0)/df/(1+2*(count-2)/(count**2-1)*spread);
  df2=(count**2-1)/(3*spread);
 }
 p=fTail(f,df,df2);
 if(![f,df2,p,fit.r2].every(Number.isFinite)||!(error.ms>0))invalid('The values have no spread within the levels, or are too extreme, so the means cannot be compared.','STATISTICAL_NUMERIC_FAILURE');
 return {f,p,df,df2,factor:{df,ss:between,ms:between/df},error,total:{df:total-1,ss:whole},fit,grand};
}

const middle=values=>{const sorted=Float64Array.from(values).sort(),half=sorted.length>>1;return sorted.length%2?sorted[half]:(sorted[half-1]+sorted[half])/2;};
/** Levene's test for equal variances, around the medians (Brown and Forsythe). */
export function leveneTest(groups){
 const gaps=groups.map(values=>{const centre=middle(values);return moments(values.map(value=>Math.abs(value-centre)));});
 try{const {f,p}=oneWayAnova(gaps);return {f,p};}catch{return null;}
}

const amount=(value,decimals)=>Math.abs(value)<1e9?value.toFixed(decimals):value.toExponential(3);
const list=items=>items.length<3?items.join(' and '):items.slice(0,-1).join(', ')+' and '+items.at(-1);
export const anovaDecimals=samples=>testDecimals({se:Math.min(...samples.map(sample=>sample.se))});

function conclude(samples,test,comparisons,{confidence,comparison,best,layout},{unit,measurementLabel,categoryLabel}){
 const significant=test.p<1-confidence/100-1e-12,units=unit?' '+unit:'',decimals=anovaDecimals(samples),named=layout==='category';
 const found=(comparisons?.pairs??[]).filter(pair=>pair.significant),label=index=>samples[index].label;
 let text=significant?'There is evidence that '+(named?'mean '+measurementLabel+' differs between levels of '+categoryLabel:'the means are not all equal')+' ('+pText(test.p)+'). '+(named?categoryLabel:'The factor')+
   ' explains '+(test.fit.r2<.01?'less than 1':Math.round(100*test.fit.r2))+'% of the variation.':
  'Not enough evidence that '+(named?'mean '+measurementLabel+' differs between levels of '+categoryLabel:'the means differ')+' ('+pText(test.p)+'). This does not show that the means are equal.';
 if(!comparisons)return {significant,text};
 const method=comparisonName(comparison);
 if(comparison==='mcb'){
  const [first,...rest]=comparisons.contenders.map(label);
  return {significant,text:text+(rest.length?comparisons.contenders.length===samples.length?'':' '+method+': any of '+list([first,...rest])+' could have the '+best+' mean.':first?' '+method+': '+first+' has the '+best+' mean.':'')};
 }
 const facts=found.map(({from,to,estimate})=>[label(estimate>0?to:from),label(estimate>0?from:to),Math.abs(estimate),estimate>0]);
 if(!found.length)text+=significant?' '+method+' does not single out '+(comparison==='dunnett'?'a level that differs from '+label(comparisons.control):'which levels differ')+'.':'';
 else if(comparison==='dunnett')text+=' '+method+': '+list(found.slice(0,4).map(({to,estimate})=>label(to)+' ('+amount(Math.abs(estimate),decimals)+units+(estimate>0?' higher':' lower')+')'))+
   (found.length>4?' and '+(found.length-4)+' more':'')+(found.length>1?' differ':' differs')+' from '+label(comparisons.control)+'.';
 else if(found.length===1)text+=' '+method+': '+facts[0][0]+' averages '+amount(facts[0][2],decimals)+units+' higher than '+facts[0][1]+'.';
 else{
  const top=facts.reduce((a,b)=>b[2]>a[2]?b:a);
  text+=' '+method+': '+found.length+' of '+comparisons.pairs.length+' pairs differ. The widest gap is '+top[0]+' over '+top[1]+', by '+amount(top[2],decimals)+units+'.';
 }
 return {significant,text};
}

function checks(samples,skipped,residuals,levene,comparisons,{equalVariances,comparison}){
 const items=[],add=(name,ok,message)=>items.push({name,ok,message}),limit=anovaRobustSize(samples.length),small=samples.filter(sample=>sample.n<limit),names=group=>list(group.map(sample=>sample.label));
 if(skipped.length)add('Not analyzed',false,names(skipped)+' (no values).');
 const skew=residuals.normality?.p<.05,all=small.length===samples.length,where=all?'every level':small.length>4?small.length+' of '+samples.length+' levels':names(small);
 if(!small.length)add('Normality',true,skew?'The residuals do not look normal ('+pText(residuals.normality.p)+'). With '+limit+' values or more in every level, the test still works well unless the skew is severe.':
  'Every level has '+limit+' values or more, and the residuals show no clear departure from normal.');
 else add('Normality',false,skew?'The residuals do not look normal ('+pText(residuals.normality.p)+') and '+where+(!all&&small.length>1?' have':' has')+' fewer than '+limit+' values. Treat the p-value with caution.':
  'With fewer than '+limit+' values in '+where+', the test relies on normal data. '+(residuals.normality?'The residuals ('+pText(residuals.normality.p)+') show no clear departure, but small samples rarely show one.':'There are too few values to check this.'));
 if(!equalVariances)add('Equal variances',true,'Not needed. Welch’s test allows different spreads.');
 else if(!levene)add('Equal variances',false,'There are too few values to check this.');
 else add('Equal variances',levene.p>=.05,levene.p<.05?'The spreads differ (Levene’s test, '+pText(levene.p)+'). Clear “Assume equal variances” to use Welch’s test instead.':'No clear difference in spread (Levene’s test, '+pText(levene.p)+').');
 const unusual=samples.filter(sample=>sample.outliers);
 add('Unusual values',!unusual.length,unusual.length?list(unusual.slice(0,5).map(sample=>{
  const rows=sample.marks.filter(mark=>mark.outlier).slice(0,5).map(mark=>mark.row);
  return sample.label+': '+sample.outliers+' ('+(rows.length>1?'rows ':'row ')+rows.join(', ')+(sample.outliers>rows.length?', …':'')+')';
 }))+(unusual.length>5?', and '+(unusual.length-5)+' more levels':'')+'. Check for errors before you rely on the result.':'None beyond 1.5 times the interquartile range.');
 if(comparison==='fisher'&&samples.length>2)add('Several comparisons',false,'Fisher does not adjust for making '+comparisons.pairs.length+' comparisons. The chance of at least one false alarm can reach '+
  Math.round(100*(1-comparisons.simultaneous))+'%. Tukey keeps it at the error rate you set.');
 return items;
}

/** What each value misses its level mean by, with normal scores. Large worksheets are thinned for drawing only. */
function residualsOf(records,samples,equalVariances){
 const all=records.flatMap(({values,rows},sample)=>values.map((value,index)=>({residual:value-samples[sample].mean,sample,row:rows[index]+1})));
 all.sort((a,b)=>a.residual-b.residual);
 const last=all.length-1,picks=all.length<=MAX_RESIDUALS?all.map((_,index)=>index):Array.from({length:MAX_RESIDUALS},(_,index)=>Math.round(index*last/(MAX_RESIDUALS-1)));
 const normal={family:'normal',parameters:{location:0,scale:1}};
 // Without equal variances, residuals are put on one scale before the normality check.
 const checked=equalVariances?all.map(item=>item.residual):all.map(item=>item.residual/samples[item.sample].sd);
 return {total:all.length,normality:normalityTest(checked),sd:moments(all.map(item=>item.residual)).sd,histogram:histogramSteps([all.map(item=>item.residual)]),
  points:picks.map(index=>({...all[index],score:modelQuantile(normal,(index+.7)/(all.length+.4))}))};
}

const byName=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export async function computeOneWayAnova(dataset,request,{signal,onProgress}={}){
 const {options}=request,level=options.confidence/100;
 let records;
 const data=await computeBoxPlot(dataset,tBoxRequest(request),{signal,onProgress,groupLimit:MAX_ANOVA_LEVELS},undefined,async input=>{records=[...input.records.values()];});
 if(options.layout==='category')records.sort((a,b)=>byName.compare(a.primary.label,b.primary.label));
 const skipped=records.filter(record=>!record.values.length).map(record=>record.primary);
 records=records.filter(record=>record.values.length);
 if(records.length<2)invalid('One-Way ANOVA needs at least 2 levels with values. Levels found: '+(records.map(record=>record.primary.label).join(', ')||'none')+'.','STATISTICAL_INSUFFICIENT_DATA');
 if(records.every(record=>record.values.length<2))invalid('At least one level needs 2 or more values. Each level has only 1.'+(options.layout==='category'?' Choose a factor that repeats.':''),'STATISTICAL_INSUFFICIENT_DATA');
 const each=Math.max(20,Math.floor(MAX_POINTS/records.length));
 let samples=records.map(record=>{
  const {key,label}=record.primary,{box}=data.result.boxes.find(item=>item.primary.key===key);
  return {key,label,column:options.layout==='columns'?options.columnIds.indexOf(key):0,...moments(record.values),box,outliers:box.below+box.above,marks:chooseMarks(record,box,Math.min(500,each))};
 });
 const flat=options.equalVariances?[]:samples.filter(({n,sd})=>n<2||!(sd>0));
 if(flat.length)invalid('Welch’s test needs 2 different values in every level. Not enough in '+list(flat.map(sample=>sample.label))+'. Select “Assume equal variances”, or filter those levels out.','STATISTICAL_INSUFFICIENT_DATA');
 const test=oneWayAnova(samples,options);
 // As in Minitab, the interval of each mean uses the pooled spread when variances are assumed equal.
 samples=samples.map(sample=>{
  const se=(options.equalVariances?test.fit.s:sample.sd)/Math.sqrt(sample.n),df=options.equalVariances?test.error.df:sample.n-1;
  return {...sample,se,interval:tInference({estimate:sample.mean,se,t:0,df},{level,alternative:{lower:'greater',upper:'less'}[options.interval]??'two-sided'}).interval};
 });
 if(signal?.aborted)invalid('One-Way ANOVA cancelled.','ABORTED');
 let comparisons=null;
 if(options.comparison!=='none'){
  let control=0;
  if(options.control){
   control=samples.findIndex(sample=>sample.label===options.control);
   if(control<0)invalid('The control level “'+options.control+'” is not in the data. Levels found: '+samples.map(sample=>sample.label).join(', ')+'.');
  }
  comparisons=compareMeans(samples,{...options,control},test.error);
  const order=samples.map((_,index)=>index).sort((a,b)=>samples[b].mean-samples[a].mean||a-b);
  if(options.comparison==='dunnett'){
   const apart=new Set(comparisons.pairs.filter(pair=>pair.significant).map(pair=>pair.to));
   comparisons={...comparisons,control,letters:samples.map((_,index)=>apart.has(index)?[]:['A'])};
  }else if(options.comparison!=='mcb'){
   const apart=new Set(comparisons.pairs.filter(pair=>pair.significant).map(({from,to})=>from+':'+to)),letters=groupLetters(order,(a,b)=>apart.has(Math.min(a,b)+':'+Math.max(a,b)));
   comparisons={...comparisons,letters:samples.map((_,index)=>letters.get(index))};
  }
  const pooled=options.equalVariances?test.fit.s:null;
  comparisons.pairs=comparisons.pairs.map(pair=>({...pair,effect:pair.estimate/(pooled??Math.sqrt((samples[pair.from].sd**2+samples[pair.to].sd**2)/2))}));
  comparisons.order=order;
 }
 const residuals=residualsOf(records,samples,options.equalVariances),levene=leveneTest(records.map(record=>record.values));
 const {unit,categoryLabel}=data.result,names={unit,categoryLabel:categoryLabel??'',measurementLabel:data.result.measurementLabel??(samples.length>3?'Response':samples.map(sample=>sample.label).join(' / '))};
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit},observations:data.observations,warnings:[],
  result:{samples,test,comparisons,levene,residuals,conclusion:conclude(samples,test,comparisons,options,names),checks:checks(samples,skipped,residuals,levene,comparisons,options),...names}};
}
