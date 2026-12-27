import {createHistogramSetup} from './histogram-setup-view.mjs';
import {histogramBarHeight,histogramScaleLabel} from './histogram-scale.mjs';
import {histogramDistributionName} from './histogram-distribution-fit.mjs';
import {createApplicationIcon} from './application-icons.mjs';
import {formatExplorerValue} from './explorer-values.mjs';
import {REFERENCE_HISTOGRAM,normalizeHistogramRequest} from './reference-histogram.mjs';
import {DESCRIPTIVE_STATISTICS} from './descriptive-statistics.mjs';
import {createDescriptiveSetup} from './descriptive-statistics-setup.mjs';
import {buildDescriptivePlot,descriptiveGroupSpans,descriptiveHeaders,descriptiveSummaryCsv,descriptiveVariableLabel} from './descriptive-statistics-render.mjs';
import {downloadScatterFile} from './scatterplot-export.mjs';

const VARIABLE_LIMIT=60;
const STATES=['valid','missing','invalid','censored','unresolved'];
const STANDARD_PERCENTILES=[0.01,0.05,0.1,0.25,0.5,0.75,0.9,0.95,0.99];
const REASONS={
 INSUFFICIENT_OBSERVATIONS:'Too few eligible observations',NO_ELIGIBLE_OBSERVATIONS:'No eligible observations',
 NO_OBSERVATIONS:'No eligible observations',CONSTANT_DATA:'Constant observations',CONSTANT_OBSERVATIONS:'Constant observations',
 CONSTANT_VARIABLE:'At least one variable is constant',UNREPRESENTABLE_SPAN:'Outside the numeric range',
 NONPOSITIVE_OBSERVATIONS:'Requires positive observations',NONPOSITIVE_OBSERVATION:'Requires positive observations',
 NONFINITE_RESULT:'Outside the numeric range',OVERFLOW:'Outside the numeric range',UNDERFLOW:'Below the representable numeric range',
 RATIO_SCALE_REQUIRED:'Requires a meaningful zero',ZERO_MEAN:'Mean is zero',RESOURCE_LIMIT:'Workspace limit reached',NOT_REQUESTED:'Not requested'
};
const LABELS={
 mean:'Arithmetic mean',min:'Minimum',max:'Maximum',sampleStdDev:'Sample standard deviation',
 populationStdDev:'Population standard deviation',standardError:'Standard error of the mean',
 coefficientOfVariation:'Coefficient of variation (%)',medianAbsoluteDeviation:'Median absolute deviation (raw)',
 iqr:'Interquartile range',sampleSkewness:'Adjusted sample skewness',populationSkewness:'Population moment skewness',
 sampleExcessKurtosis:'Adjusted sample excess kurtosis',zeroCount:'Zeros',positiveCount:'Positive',negativeCount:'Negative',
 pearson:'Pearson correlation',spearman:'Spearman rank correlation'
};
const WARNINGS={
 HIGH_MISSINGNESS:'This variable has substantial missingness.',
 CHECK_VALIDATION:'Some observations are invalid or unresolved under the selected validation policy.',
 MIXED_OR_UNDECLARED:'This variable has mixed or undeclared types.',
 CONSTANT:'All eligible observations have the same value.',
 NEAR_CONSTANT:'Eligible observations have very little spread.',
 HIGH_CARDINALITY:'Many distinct values were observed.',
 CENSORED_EXCLUDED:'Censored observations were excluded from numerical statistics.',
 INSUFFICIENT_OBSERVATIONS:'There are too few eligible observations for some statistics.',
 NO_OBSERVATIONS:'The selected dataset has no observations.',
 COMPATIBLE_TEXT_EXCLUDED:'Compatible text values were excluded. Convert them explicitly before numerical profiling.',
 NO_ELIGIBLE_OBSERVATIONS:'No observations meet this profile’s eligibility rule.'
};
const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:10});
const percent=new Intl.NumberFormat(undefined,{style:'percent',maximumFractionDigits:2});
const formatted=value=>{
 if(typeof value!=='number'||!Number.isFinite(value))return 'Unavailable';
 if(Object.is(value,-0))return '−0';
 return value!==0&&(Math.abs(value)<1e-6||Math.abs(value)>=1e10)?value.toExponential(6):number.format(value);
};
const label=value=>LABELS[value]??String(value).replace(/([a-z0-9])([A-Z])/g,'$1 $2').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const reason=value=>REASONS[value]??label(String(value).toLowerCase());
const ratioText=value=>value==null?'Unavailable':percent.format(value);
function displayMetric(metric){
 if(metric&&typeof metric==='object')return metric.value==null?metric.reason?reason(metric.reason):'Unavailable':formatted(metric.value);
 return formatted(metric);
}
const exactNumber=value=>Object.is(value,-0)?'−0':String(value);
const category=value=>typeof value==='string'?JSON.stringify(value):typeof value==='number'?exactNumber(value):String(value);
const categoryLabel=item=>item && typeof item==='object'?category(item.value)+(item.truncated?' …':''):category(item);
const samePin=(a,b)=>a?.id===b?.id&&a?.version===b?.version;
const measurement=column=>['number','integer'].includes(column.type)&&
 !column.roles?.some(role=>['identifier','nominal','ordinal'].includes(role));
const METRIC_GROUPS=[
 ['Observation counts',['count','zeroCount','positiveCount','negativeCount']],
 ['Central tendency',['mean','median','geometricMean','harmonicMean','sum','sumOfSquares']],
 ['Dispersion',['range','populationVariance','sampleVariance','populationStdDev','sampleStdDev','standardError',
  'coefficientOfVariation','meanAbsoluteDeviation','medianAbsoluteDeviation','iqr']],
 ['Distribution',['min','max','populationSkewness','sampleSkewness','populationExcessKurtosis','sampleExcessKurtosis']]
];

export function createProfileView({document,api,onResult,onOpenResult,authorize}){
 const root=document.getElementById('pp-statistical-profile');
 const find=name=>document.getElementById('sp-'+name);
 const context=find('context'),state=find('state'),progress=find('progress'),controls=find('controls'),form=find('form');
 const kind=find('kind'),search=find('search'),first=find('first'),second=find('second'),choices=find('choices');
 const settings=find('settings'),detail=find('detail'),percentiles=find('percentiles'),bins=find('bins'),ratio=find('ratio');
 const graphHeading=find('graph-heading'),settingsTitle=settings.querySelector('summary'),ratioHelp=find('ratio-help');
 let graphMode=false;
 const run=find('run'),cancel=find('cancel'),overview=find('overview'),results=find('results');
 let dataset=null,ready=false,pending=null,query={first:'',second:''},editing=null,resultId=null;
 const histogramSetup=graphHeading?createHistogramSetup({document,form,search,changed:configure}):null;
 const descriptiveSetup=createDescriptiveSetup({document,host:find('descriptive'),search,measurement,changed:configure});
 const openResult=onOpenResult?document.createElement('button'):null;
 if(openResult){
  kind.append(new document.defaultView.Option('Reference histogram',REFERENCE_HISTOGRAM));
  openResult.type='button';openResult.hidden=true;openResult.textContent='Open result document';
  state.after(openResult);
  openResult.addEventListener('click',()=>{if(resultId&&ready)onOpenResult(resultId);});
 }
 const node=(tag,text)=>{
  const item=document.createElement(tag);
  if(text!==undefined)item.textContent=text;
  return item;
 };
 function table(title,headings,rows,{groupSpans,rowHeader=true}={}){
  const wrapper=node('div'),content=node('table'),caption=node('caption',title),head=node('thead'),tr=node('tr'),body=node('tbody');
  wrapper.className='pp-table-scroll';
  wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label',title);wrapper.tabIndex=0;
  for(const heading of headings){const cell=node('th',heading);cell.scope='col';tr.append(cell);}
  head.append(tr);
  for(const [index,item] of rows.entries()){
   const row=node('tr');
   for(const [column,value] of item.entries()){
    if(column===0&&rowHeader){
     const heading=node('th',value);heading.scope='row';row.append(heading);
     continue;
    }
    const span=groupSpans?.[index][column-Number(rowHeader)];
    if(span===0)continue;
    const cell=node('td',value);
    if(span!==undefined)cell.className='pp-desc-group-label';
    if(span>1)cell.rowSpan=span;
    row.append(cell);
   }
   body.append(row);
  }
  content.append(caption,head,body);wrapper.append(content);
  return wrapper;
 }
 function disclosure(title,body){
  const element=node('details');element.append(node('summary',title),body);return element;
 }
 function bars(rows,vertical=false){
  const chart=node('div');
  chart.className=vertical?'pp-sp-histogram':'pp-sp-bars';
  chart.setAttribute('aria-hidden','true');
  const maximum=Math.max(1,...rows.map(x=>x.count));
  for(const row of rows){
   const bar=node('div');
   bar.title=row.label+' · '+formatted(row.count);
   bar.style.setProperty('--sp-share',(100*row.count/maximum)+'%');
   if(vertical)chart.append(bar);
   else {
    const line=node('div');line.append(node('span',row.label),bar,node('span',formatted(row.count)));chart.append(line);
   }
  }
  return chart;
 }
 function composition(counts,total,fractions){
  const rows=STATES.map(name=>({label:label(name),count:counts[name]??0}));
  const figure=node('figure');
  figure.append(node('figcaption','Observation quality · '+formatted(total)+' total'),bars(rows),
   table('Quality counts and share of all observations',['State','Count','Share'],rows.map(row=>
    [row.label,formatted(row.count),total?ratioText(fractions?.[row.label.toLowerCase()]??row.count/total):'No observations'])));
  return figure;
 }
 function showHistogram(profile,container,graphic){
  const {bins:intervals,method}=profile.histogram??{};
  if(!intervals?.length)return;
  const rows=intervals.map((bin,index)=>{
   const range=exactNumber(bin.lower)+' to '+exactNumber(bin.upper);
   return {label:range,count:bin.count,cells:[range,index===intervals.length-1?'Both endpoints':'Lower endpoint',formatted(bin.count)]};
  });
  const figure=node('figure');
  const heading=method==='shared-sturges'?'Histogram · shared Sturges bins':method==='sturges'?'Histogram · Sturges':method==='fixed-count'?'Histogram · fixed bin count':
   method==='constant'?'Histogram · constant values':'Histogram';
  figure.append(node('figcaption',heading),graphic??bars(rows,true),
   disclosure('View histogram intervals and counts',table('Histogram intervals',['Range','Endpoint inclusion','Frequency'],rows.map(row=>row.cells))));
  container.append(figure);
 }
 function showBox(profile,container,graphic){
  const box=profile.box;
  if(!box||!Number.isFinite(box.lowerWhisker)||!Number.isFinite(box.upperWhisker))return;
  const figure=node('figure'),chart=node('div');
  chart.className='pp-sp-box';chart.setAttribute('aria-hidden','true');
  const low=box.lowerWhisker,high=box.upperWhisker;
  const range=high-low;
  const extent=Number.isFinite(range)?range:high/2-low/2;
  const position=value=>extent?Math.max(0,Math.min(100,100*((Number.isFinite(range)?value-low:value/2-low/2)/extent))):50;
  const boxShape=node('span'),median=node('span'),whisker=node('span');
  boxShape.className='pp-sp-iqr';median.className='pp-sp-median';whisker.className='pp-sp-whisker';
  const start=position(box.q1),end=position(box.q3);
  boxShape.style.insetInlineStart=start+'%';boxShape.style.inlineSize=Math.max(0,end-start)+'%';
  median.style.insetInlineStart=position(box.median)+'%';
  if(extent===0){whisker.style.insetInlineStart='50%';whisker.style.insetInlineEnd='50%';}
  chart.append(whisker,boxShape,median);
  const rows=[['Lower whisker',box.lowerWhisker],['First quartile',box.q1],['Median',box.median],
   ['Third quartile',box.q3],['Upper whisker',box.upperWhisker],['Lower Tukey fence',{value:box.lowerFence,reason:box.lowerFenceReason}],
   ['Upper Tukey fence',{value:box.upperFence,reason:box.upperFenceReason}],['Observations below fence',box.below],
   ['Observations above fence',box.above]];
  figure.append(node('figcaption','Box plot · Tukey whiskers'),graphic??chart,
   disclosure('View box plot statistics',table('Box plot statistics',['Statistic','Result'],rows.map(([key,value])=>[key,displayMetric(value)]))),
   node('p','Tukey flags identify unusually distant observations. Flagged values remain eligible for other statistics.'));
  container.append(figure);
 }
 function duplicateRows(value){
  return [['Distinct keys',value.distinct],['Repeated key groups',value.groups],['Rows in repeated groups',value.rows],
   ['Repeat rows after the first',value.extra]].filter(([,count])=>count!==undefined).map(([key,count])=>[key,displayMetric(count)]);
 }
 function renderColumn(column){
  const panel=node('section'),profile=column.profile??{};
  panel.className='pp-sp-result-block';
  panel.append(node('h3',column.name+' · '+column.type+(column.unit?' · '+column.unit:'')),
   node('p',formatted(column.eligible)+' eligible · '+formatted(column.excluded)+' excluded'+
    (column.compatibleText?' · '+formatted(column.compatibleText)+' compatible text values excluded':'')));
  const total=column.total??STATES.reduce((sum,name)=>sum+(column.counts?.[name]??0),0);
  if(column.counts)panel.append(composition(column.counts,total,column.fractions));
  if(column.policy)panel.append(disclosure('Validation policy',table('Validation policy',['Setting','Value'],[
   ['Numeric locale',column.policy.locale],['Date format',column.policy.dateFormat],
   ['Configured missing indicators',formatted(column.policy.missingIndicators)],
   ['Recognize censored values',column.policy.censoring?'Yes':'No']
  ])));
  if(column.warnings?.length){
   const warnings=node('ul');warnings.className='pp-sp-warnings';
   for(const warning of column.warnings)warnings.append(node('li',WARNINGS[warning]??label(String(warning).toLowerCase())));
   panel.append(warnings);
  }
  if(profile.metrics)for(const [heading,keys] of METRIC_GROUPS){
   const rows=keys.filter(key=>profile.metrics[key]&&profile.metrics[key].reason!=='NOT_REQUESTED');
   if(rows.length)panel.append(node('h4',heading),table(heading,['Statistic','Result'],rows.map(key=>[label(key),displayMetric(profile.metrics[key])])));
  }
  if(profile.quantiles?.length)panel.append(disclosure('Percentiles',table('Type 7 percentiles',['Percentile','Value'],
   profile.quantiles.map(({p,value})=>['P'+formatted(100*p),displayMetric(value)]))));
  const mode=profile.modes;
  if(mode?.values?.length)panel.append(node('p','Most frequent '+(mode.values.length===1?'value':'values')+' · '+
   mode.values.map(categoryLabel).join(', ')+' · '+formatted(mode.count)+' observations each'+(mode.truncated?' · Additional tied values omitted':'')));
  if(column.format==='categorical'&&profile.distinct!=null)
   panel.append(node('p',formatted(profile.distinct)+' distinct categories'));
  if(profile.frequencies?.length){
   const rows=profile.frequencies.map(item=>({label:categoryLabel(item),count:item.count,
    valid:item.validFraction,total:item.totalFraction}));
   if(profile.otherCount)rows.push({label:'Other categories',count:profile.otherCount,
    valid:column.eligible?profile.otherCount/column.eligible:null,total:total?profile.otherCount/total:null});
   const heading=column.format==='boolean'?'Boolean distribution':'Category frequency';
   panel.append(node('h4',heading),bars(rows),
    table(heading,['Value','Count','Share of eligible','Share of all'],rows.map(row=>
     [row.label,formatted(row.count),ratioText(row.valid),ratioText(row.total)])));
  }
  if(profile.leastFrequent?.length)panel.append(disclosure('Least frequent categories',
   table('Least frequent categories',['Value','Count','Share of eligible','Share of all'],profile.leastFrequent.map(item=>
    [categoryLabel(item),formatted(item.count),ratioText(item.validFraction),ratioText(item.totalFraction)]))));
  if(profile.limited)panel.append(node('p','The exact profiling limit was reached. The observation quality totals are still available.'));
  if(column.format==='temporal'&&profile.earliest!=null){
   panel.append(table('Temporal coverage',['Statistic','Result'],[
    ['Earliest',formatExplorerValue(profile.earliest,column.type)],['Latest',formatExplorerValue(profile.latest,column.type)],
    ['Observed span',profile.span==null?reason(profile.spanReason):formatted(profile.span)+' '+profile.unit],
    ['Distinct values',formatted(profile.distinct)]]));
   if(profile.groups?.length)panel.append(table('Temporal frequency',['Time period · '+profile.grouping,'Count'],profile.groups.map(item=>[item.label,formatted(item.count)])));
  }
  if(profile.duplicates&&!profile.limited)panel.append(disclosure('Repeated values',table('Repeated values',['Statistic','Count'],duplicateRows(profile.duplicates))));
  if(profile.empirical?.length){
   const description=node('div');
   description.append(node('p','Each displayed value gives the exact count at or below it. The display omits intermediate steps for larger distributions.'),
    table('Selected cumulative distribution points',['Value','Observations at or below','Proportion'],profile.empirical.map(row=>
     [exactNumber(row.value),formatted(row.count),ratioText(row.proportion)])));
   panel.append(disclosure('Cumulative distribution',description));
  }
  showHistogram(profile,panel);showBox(profile,panel);
  return panel;
 }
 function renderOverview(summary,results){
  if(!summary)return;
  if(summary.counts)results.append(composition(summary.counts,summary.cells));
  const rows=[['Rows',summary.rows],['Columns',summary.columnCount],['Cells',summary.cells],
   ['Complete columns',summary.completeColumns],['Columns with missing values',summary.missingColumns],
   ['Columns with invalid values',summary.invalidColumns],['Constant columns',summary.constantColumns]];
  results.append(table('Dataset overview',['Measure','Count'],rows.map(([name,value])=>[name,formatted(value)])));
  results.append(table('Dataset completeness',['Measure','Share'],[
   ['Present cells',ratioText(summary.presentFraction)],['Valid cells',ratioText(summary.validFraction)]
  ]));
  if(summary.types)results.append(table('Declared types',['Data type','Columns'],Object.entries(summary.types).map(([type,count])=>[type,formatted(count)])));
 }
 function renderPair(pair,results){
  const names=pair.columns.map(column=>column.name+(column.unit?' ('+column.unit+')':'')).join(' and ');
  results.append(node('h3',names),node('p','Complete eligible pairs · '+formatted(pair.eligible)+' · '+formatted(pair.excluded)+' excluded'));
  if(pair.exclusions)results.append(table('Pair exclusions',['First applicable reason','Pairs'],Object.entries(pair.exclusions).map(
   ([why,count])=>[label(why),formatted(count)])));
  const units=pair.columns.map(column=>column.unit);
  results.append(table('Relationship statistics',['Statistic','Result'],Object.entries(pair.metrics).map(([name,value])=>
   [label(name)+(name.endsWith('Covariance')&&units.every(Boolean)?' ('+units.join(' × ')+')':''),displayMetric(value)])),
   node('p','Pairs use two eligible measurements from the same source row. Rows with either measurement missing or excluded are left out. '+
    'Covariance describes how the measurements vary together and uses the product of their units. Correlation is unitless.'));
 }
 function renderDescriptive(data,results){
  const {metrics,graphs,excludedGroups,rows,scales}=data;
  const decimal=new Intl.NumberFormat(undefined,{maximumFractionDigits:2});
  const metricText=(key,entry)=>{
   if(key==='mode'&&entry?.values)return entry.values.map(value=>decimal.format(value)).join(', ')+
    (entry.truncated?' …':'')+' (frequency '+entry.count+')';
   if(entry?.reason==='NO_REPEATED_VALUES')return 'No repeated values';
   if(entry?.reason)return reason(entry.reason);
   const value=typeof entry==='number'?entry:entry?.value;
   return Number.isFinite(value)?decimal.format(value)+(['percent','cumulativePercent','coefficientOfVariation'].includes(key)?'%':''):'Unavailable';
  };
  const details=[];
  const groupExcluded=Object.values(excludedGroups).reduce((total,value)=>total+value,0);
  const measurementExcluded=rows.reduce((total,row)=>total+row.excluded,0);
  if(groupExcluded)details.push(groupExcluded+' source rows excluded because a grouping value was missing or invalid.');
  if(measurementExcluded)details.push(measurementExcluded+' measurement cells excluded by validation or numeric type.');
  const byMeasurement=new Map();
  for(const row of rows){
   if(!byMeasurement.has(row.measurementId))byMeasurement.set(row.measurementId,[]);
   byMeasurement.get(row.measurementId).push(row);
  }
  const singleVariable=byMeasurement.size===1;
  results.append(node('h3','Descriptive statistics'+(singleVariable?' · '+descriptiveVariableLabel(rows[0]):'')));
  if(details.length)results.append(node('p',details.join(' ')));
  if(!rows.length){results.append(node('p','No source rows have eligible grouping values.'));return;}
  if(authorize){
   const download=node('button','Summary CSV'),status=node('p');
   download.type='button';status.setAttribute('role','status');
   download.addEventListener('click',async()=>{
    download.disabled=true;
    try{
     const current=await authorize();
     if(!current()||!download.isConnected||download.closest('[hidden]'))return;
     const csv=new document.defaultView.Blob([descriptiveSummaryCsv(data)],{type:'text/csv;charset=utf-8'});
     downloadScatterFile(document,'descriptive-statistics.csv',csv);
    }catch(error){status.textContent=error.message??'The summary could not be exported.';}
    finally{download.disabled=false;}
   });
   results.append(download,status);
  }
  const headers=descriptiveHeaders(data).slice(singleVariable?1:0);
  const cells=[],spans=[];
  for(const measurementRows of byMeasurement.values()){
   const groupSpans=descriptiveGroupSpans(measurementRows);
   const variable=descriptiveVariableLabel(measurementRows[0]);
   for(const [index,row] of measurementRows.entries()){
    cells.push([...(singleVariable?[]:[variable]),...row.labels,...metrics.map(key=>metricText(key,row.metrics[key]))]);
    spans.push([...(singleVariable?[]:[index===0?measurementRows.length:0]),...groupSpans[index]]);
   }
  }
  results.append(table('Descriptive statistics by variable',headers,cells,{groupSpans:spans,rowHeader:false}));
  const notes=['Quartiles use Type 7. N eligible counts valid stored measurements. N nonmissing also counts values excluded by validation.'];
  if(metrics.some(key=>['percent','cumulativePercent','cumulativeN'].includes(key)))
   notes.push('Percentages use the eligible measurements for each variable. Cumulative values follow the displayed subgroup order.');
  if(metrics.includes('mssd'))notes.push('MSSD is half the mean squared difference between successive eligible measurements within each subgroup, in worksheet order.');
  if(metrics.includes('trimmedMean'))notes.push('The trimmed mean removes the nearest whole number of observations to 5% from each end.');
  const note=node('p',notes.join(' '));note.className='pp-note';results.append(note);
  if(graphs.length){
   const figures=node('div');
   for(const row of rows){
    if(!row.histogram&&!row.box)continue;
    const charts=node('div');
    const group=disclosure([descriptiveVariableLabel(row),...row.labels].join(' · '),charts);
    group.addEventListener('toggle',()=>{
     charts.replaceChildren();
     if(!group.open)return;
     const scale=scales[row.measurementId];
     if(row.histogram){
      const bins=row.histogram.map((count,index)=>({lower:scale.edges[index],upper:scale.edges[index+1],count}));
      showHistogram({histogram:{bins,method:'shared-sturges'}},charts,buildDescriptivePlot(document,row,scale,'histogram'));
     }
     if(row.box)showBox(row,charts,buildDescriptivePlot(document,row,scale,'box'));
    });
    figures.append(group);
   }
   if(figures.childElementCount){
    figures.prepend(node('p','Subgroups of the same variable share the measurement axis. Histograms also share bin edges and the count axis.'));
    results.append(disclosure('Graphs by variable and subgroup',figures));
   }
  }
 }
 function render(data,results=find('results')){
  results.replaceChildren();
  if(data.descriptive){renderDescriptive(data.descriptive,results);return;}
  if(data.request?.method==='histogram'){
   const {total,included,excluded}=data.observations;
   const {profileVersion,validationVersion,selection}=data.provenance;
   const intervals=data.result.histogram.bins;
   const bins=data.request.options.bins;
   const versions=node('p','Statistical schema '+data.schemaVersion+' · Profiling algorithm '+profileVersion+
    ' · Validation '+validationVersion+' · '+(bins===null?'Automatic bins (Sturges)':bins+' requested bins'));
   versions.dataset.ppCopy='skip';results.append(versions,
    node('p','Source row interval ['+selection.start+', '+selection.end+') · '+total+
      (data.request.options.grouping?.kind==='columns'?' measurement cells':' source rows')+' · '+included+' included'),
    table('Histogram exclusions',['Reason','Rows'],Object.entries(excluded).map(([why,count])=>[label(why),formatted(count)])));
   const groups=data.result.groups;
   const scale=data.request.options.scale,percentMode=scale==='percent';
   results.append(node('p','Y-axis metric · '+histogramScaleLabel(scale,Boolean(groups))));
   if(groups?.length)results.append(table('Histogram groups',['Group','Eligible measurements'],
    groups.map(group=>[group.label,formatted(group.included)])));
   const fitChoice=data.request.options.fit;
   if(fitChoice){
    const automatic=fitChoice==='auto';
    const fits=groups??[{label:'Histogram',distributionFit:data.result.distributionFit}];
    results.append(node('h3',automatic?'Auto fit comparison':'Distribution fit'));
    if(automatic)results.append(node('p','Auto fit ranks eligible distributions for each group by AICc. A difference of 0 marks the best candidate. Small differences indicate a close comparison. Weibull, Lognormal, Gamma, and Exponential are considered only when every eligible value is positive.'));
    for(const {label:group,distributionFit:fit} of fits){
     if(!fit){
      results.append(node('p',group+' · No fit available. Fits require varying measurements and enough eligible values. Weibull, Lognormal, Gamma, and Exponential require strictly positive values.'));
      continue;
     }
     results.append(node('p',group+' · '+histogramDistributionName(fit.method)+' fit'));
     if(automatic)results.append(table(group+' distribution comparison',['Distribution','Δ AICc'],
      fit.ranking.map(({method,delta})=>[histogramDistributionName(method),formatted(delta)])));
    }
   }
   if(intervals.length)results.append(table('Histogram intervals',['Range','Endpoint inclusion',
    ...(groups?groups.map(group=>group.label):[histogramScaleLabel(scale)])],intervals.map((bin,index)=>
    [exactNumber(bin.lower)+' to '+exactNumber(bin.upper),index===intervals.length-1?'Both endpoints':'Lower endpoint',
     ...(groups?groups.map(group=>renderHeight(group.counts[index],group.included,bin)): [renderHeight(bin.count,included,bin)])])));
   function renderHeight(count,size,bin){
    const value=histogramBarHeight(count,size,scale,bin);
    if(value===null)return 'Unavailable';
    const height=formatted(value);
    return percentMode?height+'%':height;
   }
   if(!intervals.length)results.append(node('p','No observations meet the histogram eligibility rule.'));
   return;
  }
  if(data.kind==='overview')renderOverview(data.overview,results);
  if(data.pair)renderPair(data.pair,results);
  if(data.duplicates){
   const value=data.duplicates;
   results.append(node('h3','Duplicate selected keys'),node('p',formatted(value.eligible)+' eligible rows · '+formatted(value.excluded)+' excluded'));
   if(value.limited)results.append(node('p','The exact distinct-key limit was reached.'));
   else results.append(table('Duplicate keys',['Statistic','Count'],duplicateRows(value)));
  }
  if(data.kind==='column'&&data.columns?.length>1){
   const columns=data.columns;
   const compare=['mean','median','sampleStdDev','sampleVariance'].filter(
    metric=>columns.some(column=>Object.hasOwn(column.profile?.metrics??{},metric)));
   results.append(table('Variable comparison',['Measure',...columns.map(c=>c.name+(c.unit?' ('+c.unit+')':''))],
    [['Eligible observations',...columns.map(c=>formatted(c.eligible))],
     ...compare.map(metric=>[label(metric),...columns.map(c=>displayMetric(c.profile?.metrics?.[metric]))])]),
    node('p','The comparison summarizes each variable independently. Read the summaries in their displayed units.'));
  }
  if(data.kind==='column')for(const column of data.columns??[])results.append(renderColumn(column));
  const method=node('p','Exact results for the selected version. Numerical statistics use stored measurements that qualify as valid under the dataset’s validation policy. '+
   (data.kind==='column'?'Quantiles use Hyndman–Fan Type 7, which interpolates between adjacent sorted values. ':'')+
   (data.kind==='column'||data.kind==='pair'?'Sample variance and covariance divide by n−1. Population variance and covariance divide by n.':''));
  method.className='pp-note';if(data.kind!=='column'&&data.kind!=='pair')method.dataset.ppCopy='skip';
  results.append(method);
 }
 function updateControls(){
  const active=Boolean(pending);
  const histogram=kind.value===REFERENCE_HISTOGRAM;
  const descriptive=kind.value===DESCRIPTIVE_STATISTICS;
  const descriptiveConfig=descriptive?descriptiveSetup.capture():null;
  const multipleColumns=histogram&&histogramSetup?.mode()==='columns';
  const valid=descriptive?descriptiveConfig.columnIds.length>0&&descriptiveConfig.metrics.length>0:
   histogram&&histogramSetup?histogramSetup.ready(query.first):!!query.first;
  histogramSetup?.update(histogram,active);
  descriptiveSetup?.update(descriptive);
  first.closest('label').hidden=multipleColumns||descriptive;
  run.disabled=active||!valid||(kind.value==='pair'&&!query.second)||Boolean(!histogram&&!descriptive&&query.second&&query.first===query.second);
  run.textContent=editing?.docked?'Apply changes':graphMode?'Create Histogram':histogram?'Run histogram':
   descriptive?'Run descriptive statistics':'Run profile';
  overview.disabled=active||!dataset||histogram;
  overview.hidden=graphMode;
  kind.closest('label').hidden=graphMode;
  settingsTitle.textContent=graphMode?'Histogram settings':'Profile settings';
  if(graphHeading)graphHeading.hidden=!graphMode;
  if(ratioHelp)ratioHelp.hidden=histogram;
  second.closest('label').hidden=histogram||descriptive;
  cancel.hidden=!active;progress.hidden=!active;
  results.setAttribute('aria-busy',String(active));
  const columnProfile=kind.value==='column';
  const numerical=columnProfile&&dataset?.columns.some(column=>
   (column.id===query.first||column.id===query.second)&&measurement(column));
  settings.hidden=!columnProfile&&!histogram;
  for(const input of [detail,ratio,percentiles])input.closest('label').hidden=histogram;
  detail.disabled=!columnProfile;
  ratio.disabled=!numerical;
  percentiles.disabled=!numerical||detail.value!=='distribution';
  bins.disabled=!histogram&&percentiles.disabled;
 }
 function stop(message){
  if(!pending)return;
  const task=pending;
  pending=null;task.controller.abort();
  if(message)state.textContent=message;
  const restore=document.activeElement===cancel;
  updateControls();
  if(restore&&task.trigger.isConnected&&!task.trigger.disabled)task.trigger.focus();
 }
 function cancelEdit(){
  editing=null;
  stop();
  updateControls();
 }
 root.addEventListener('pp-tool-close',cancelEdit);
 function selectOptions(){
  if(kind.value===DESCRIPTIVE_STATISTICS){
   choices.textContent='';
   descriptiveSetup.showVariables();
   updateControls();
   return;
  }
  const columns=(dataset?.columns??[]).filter(column=>
   !['pair',REFERENCE_HISTOGRAM].includes(kind.value)||measurement(column));
  const filter=search.value.trim().toLocaleLowerCase();
  const matches=columns.filter(column=>(column.name+' '+column.type+' '+(column.unit??'')).toLocaleLowerCase().includes(filter));
  const visible=matches.slice(0,VARIABLE_LIMIT);
  for(const id of [query.first,query.second].filter(Boolean))if(!visible.some(c=>c.id===id)){
   const selected=columns.find(column=>column.id===id);
   if(selected)visible.push(selected);
  }
  const nameCounts=new Map();
  for(const column of columns)nameCounts.set(column.name,(nameCounts.get(column.name)??0)+1);
  for(const [input,id,placeholder] of [[first,query.first,'Choose a variable'],[second,query.second,
   kind.value==='pair'?'Choose a second variable':'No second variable']]){
   const option=node('option',placeholder);option.value='';
   input.replaceChildren(option);
   for(const column of visible){
    const sameName=nameCounts.get(column.name)>1?' · '+column.id.slice(0,8):'';
    const item=node('option',column.name+sameName+' · '+column.type+(column.unit?' · '+column.unit:''));
    item.value=column.id;input.append(item);
   }
   input.value=id;
  }
  choices.textContent=matches.length>VARIABLE_LIMIT?'Showing the first '+VARIABLE_LIMIT+' of '+formatted(matches.length)+' matches. Refine search to find a variable.':
   matches.length?formatted(matches.length)+' matching variables.':'No matching variables.';
  updateControls();
 }
 function configure(){
  stop('Profile cancelled because the selection changed.');
  results.replaceChildren();
  const histogram=kind.value===REFERENCE_HISTOGRAM;
  if(dataset&&kind.value===DESCRIPTIVE_STATISTICS){
   const {columnIds,metrics}=descriptiveSetup.capture();
   state.textContent=!columnIds.length?'Choose measurements to summarize.':!metrics.length?'Select at least one statistic.':'';
  }else if(dataset&&histogramSetup&&histogram&&histogramSetup.mode()!=='single'){
   state.textContent=histogramSetup.ready(query.first)?'Create a histogram with shared bins for all groups.':
    'Select the measurement and group columns.';
  }else if(dataset)state.textContent=query.first&&query.first===query.second?'Choose two different variables.':
   kind.value==='pair'&&(!query.first||!query.second)?'Choose two numerical measurement variables.':
   !query.first?(histogram?'Choose a numerical variable.':'Choose a variable or check dataset quality.'):
   histogram?'Run a histogram for the selected settings.':'Run a profile for the selected settings.';
  updateControls();
 }
 function resetSettings(){
  detail.value='distribution';percentiles.value='standard';bins.value='';ratio.checked=false;
  configure();
 }
 function submit(type,trigger){
  if(!ready||!dataset||pending)return;
  const histogram=type===REFERENCE_HISTOGRAM;
  const columnIds=[query.first,query.second].filter(Boolean);
  let params;
  const histogramOptions=histogram?histogramSetup?.capture():null;
  try{
   params=histogram?normalizeHistogramRequest({
    schemaVersion:1,method:'histogram',methodVersion:1,
    source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,columnId:histogramOptions?.grouping?.columnIds?.[0]??query.first},
    selection:editing?.selection??null,options:{bins:bins.value?Number(bins.value):null,...histogramOptions},
   }):{datasetId:dataset.id,version:dataset.version,kind:type,columnIds:type==='overview'?[]:columnIds};
  }catch(error){state.textContent=error.message;return;}
  if(type==='column')Object.assign(params,{detail:detail.value,ratioScale:!ratio.disabled&&ratio.checked,
   percentiles:percentiles.disabled?[]:percentiles.value==='quartiles'?[0.25,0.5,0.75]:STANDARD_PERCENTILES,
   bins:!bins.disabled&&bins.value?Number(bins.value):null});
  if(type===DESCRIPTIVE_STATISTICS)Object.assign(params,descriptiveSetup.capture());
  const task={controller:new AbortController(),trigger};
  const editKey=editing?.id,source=histogram?params.source:params;
  if(openResult)openResult.hidden=true;
  const moveFocus=document.activeElement===trigger;
  pending=task;results.replaceChildren();progress.removeAttribute('value');progress.removeAttribute('max');
  state.textContent=histogram?(params.options.fit?'Computing histogram and distribution fits…':'Computing exact histogram…'):'Computing exact profile…';updateControls();
  if(moveFocus)cancel.focus();
  const current=()=>ready&&pending===task&&!task.controller.signal.aborted;
  const compute=histogram?api.statisticalComputation:api.statisticalProfile;
  Promise.resolve().then(()=>compute(params,{
   signal:task.controller.signal,onProgress:(completed,total)=>{
    if(!current()||!Number.isFinite(total)||total<=0||!Number.isFinite(completed))return;
    progress.max=total;progress.value=Math.min(completed,total);
   }
  })).then(data=>{
   if(!current())return;
   const resolved=histogram?data.request?.source:data;
   if(resolved?.datasetId!==source.datasetId||resolved.version!==source.version){
    state.textContent='The dataset version changed. Run the analysis again.';return;
   }
   let histogramTitle;
   if(histogram){
    const {grouping}=params.options;
    const valueName=dataset.columns.find(column=>column.id===source.columnId).name;
    histogramTitle=grouping?.kind==='columns'?'Grouped histogram':valueName+' histogram';
    if(grouping?.kind==='category')histogramTitle+=' by '+dataset.columns.find(column=>column.id===grouping.columnId).name;
   }
   const title=type===DESCRIPTIVE_STATISTICS?'Descriptive statistics · '+dataset.name:
    dataset.name+' · '+(histogram?histogramTitle:type==='overview'?'Dataset overview':
     type==='pair'?'Relationship profile':data.columns.map(column=>column.name).join(', ')||'Profile');
   resultId=onResult?.(params,data,title,editKey,histogram?REFERENCE_HISTOGRAM:'profile');
   render(data);
   if(openResult)openResult.hidden=!resultId;
   editing=null;
   if(histogram){state.textContent=resultId?'Exact histogram complete.':'Histogram computed. The result could not be added.';return;}
   const limited=data.columns.some(column=>column.profile?.limited)||data.duplicates?.limited;
   state.textContent=(data.cached?'Cached exact profile loaded.':'Exact profile complete.')+
    (dataset.rowCount===0?' The dataset has no observations.':'')+
    (limited?' Some breakdowns reached the workspace limit.':'');
  }).catch(error=>{
   if(current())state.textContent=error?.code==='ABORTED'?'Profile cancelled.':
    'Profile could not finish. '+(error?.message??'Try again.');
  }).finally(()=>{
   if(pending!==task)return;
   const restore=document.activeElement===cancel;
   pending=null;updateControls();
   if(restore&&!trigger.disabled)trigger.focus();
  });
 }
 search.addEventListener('input',selectOptions);
 first.addEventListener('change',()=>{query.first=first.value;configure();});
 second.addEventListener('change',()=>{query.second=second.value;configure();});
 function changeKind(){
  if(editing&&(kind.value===REFERENCE_HISTOGRAM)!==(editing.kind===REFERENCE_HISTOGRAM))editing=null;
  if(kind.value===REFERENCE_HISTOGRAM)query.second='';
  if(['pair',REFERENCE_HISTOGRAM].includes(kind.value))for(const key of ['first','second']){
   if(!dataset?.columns.some(column=>column.id===query[key]&&measurement(column)))query[key]='';
  }
  selectOptions();configure();
 }
 kind.addEventListener('change',changeKind);
 for(const control of [detail,percentiles,ratio])control.addEventListener('change',configure);
 bins.addEventListener('input',configure);
 find('reset').addEventListener('click',resetSettings);
 form.addEventListener('submit',event=>{event.preventDefault();if(!run.disabled)submit(kind.value,run);});
 overview.addEventListener('click',()=>submit('overview',overview));
 cancel.addEventListener('click',()=>stop('Profile cancelled.'));
 function adopt(next,{historical=false}={}){
  if(next)context.textContent=next.name+' · v'+next.version+(historical?' · Historical version':'')+' · '+
   formatted(next.rowCount)+' rows × '+formatted(next.columnCount)+' columns';
  if(samePin(dataset,next))return;
  editing=resultId=null;
  if(openResult)openResult.hidden=true;
  const priorId=dataset?.id;
  stop();results.replaceChildren();
  dataset=next;
  histogramSetup?.adopt(next);
  descriptiveSetup?.adopt(next);
  controls.hidden=!next;
  if(!next){
   query={first:'',second:''};search.value='';selectOptions();
   context.textContent='Choose a dataset in the Dataset Manager.';state.textContent='';
   return;
  }
  if(priorId!==next.id){query={first:'',second:''};search.value='';}
  else for(const key of ['first','second'])
   if(!next.columns.some(column=>column.id===query[key]&&(!['pair',REFERENCE_HISTOGRAM].includes(kind.value)||measurement(column))))query[key]='';
  state.textContent='Choose variables or check dataset quality.';
  selectOptions();
 }
 return Object.freeze({
  renderResult:render,
  openGraph({label,icon}){
   graphMode=true;editing=null;kind.value=REFERENCE_HISTOGRAM;
   graphHeading?.replaceChildren(createApplicationIcon(document,icon),document.createTextNode(label));
   changeKind();
  },
  openStat(){
   cancelEdit();
   if(graphMode){graphMode=false;kind.value='column';changeKind();}
  },
  cancelPlotEdit:cancelEdit,
  editResult(source,request,id,resultKind='profile',{docked=false}={}){
   graphMode=false;adopt(source);
   if(resultKind===REFERENCE_HISTOGRAM){
    kind.value=REFERENCE_HISTOGRAM;
    query={first:request.source.columnId,second:''};search.value='';
    histogramSetup?.load(request.options);
    bins.value=request.options.bins??'';selectOptions();configure();
    settings.open=true;
    editing={id,kind:resultKind,selection:request.selection,docked};
    state.textContent=docked?'Apply changes to update this histogram.':'Run histogram to update this result.';
    if(histogramSetup)histogramSetup.focus(first);else first.focus();
    return;
   }
   if(request.kind===DESCRIPTIVE_STATISTICS){
    kind.value=DESCRIPTIVE_STATISTICS;
    search.value='';
    descriptiveSetup.load(request);
    selectOptions();configure();editing={id,kind:resultKind};
    descriptiveSetup.focus();
    return;
   }
   kind.value=request.kind==='pair'?'pair':'column';
   query={first:request.columnIds[0]??'',second:request.columnIds[1]??''};
   detail.value=request.detail??'distribution';
   percentiles.value=request.percentiles?.length===3?'quartiles':'standard';
   bins.value=request.bins??'';ratio.checked=request.ratioScale??false;
   search.value='';selectOptions();configure();editing={id,kind:resultKind};
   state.textContent=request.kind==='overview'?'Use Check dataset quality to update this result.':'Run profile to update this result.';
   (request.kind==='overview'?overview:first).focus();
  },
  adopt,willSelect(pin){if(!samePin(dataset,pin))stop('Profile cancelled while changing datasets.');},
  show(viewState){
   ready=viewState==='ready';root.hidden=!ready;
   if(!ready){
    graphMode=false;adopt(null);histogramSetup?.load();kind.value='column';resetSettings();context.textContent='';choices.textContent='';
   }else if(!dataset){context.textContent='Choose a dataset in the Dataset Manager.';}
  }
 });
}
