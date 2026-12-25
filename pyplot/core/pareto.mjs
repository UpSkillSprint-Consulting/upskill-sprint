import {BAR_MAX_CATEGORIES,BAR_MAX_SERIES,BAR_ROW_PAGE,barChartColumns,normalizeBarOptions} from './bar-chart.mjs';
import {DataError} from './data-error.mjs';
import {histogramCategoryKey} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {checkFields} from './validation-policy.mjs';

export const PARETO='pareto';
export const PARETO_NAME='Pareto Chart';
export const PARETO_CSV_PAGE_ROWS=1000;
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};
const limit=message=>{throw new DataError('STATISTICAL_RESOURCE_LIMIT',message);};
const fields=(value,names)=>checkFields(value,names,'INVALID_STATISTICAL_REQUEST');

export function normalizeParetoOptions(input,columnId){
 const {comparison,rowPage,drilldown,...base}=input;
 const {period,...barDrilldown}=drilldown??{};
 const options=normalizeBarOptions({...base,...(drilldown==null?{}:{drilldown:barDrilldown})},columnId);
 if(!['rows','sum'].includes(options.aggregation)||options.series||options.categoryOrder||
    options.layout==='columns'&&options.thenBy||options.percentile!==50||options.uncertainty!=='none'||options.rankColumn)
  invalid('Choose categories to count or nonnegative values to sum.');
 if(comparison!==undefined){
  fields(comparison,['columnId','current','prior','rank']);
  const {columnId:period,current,prior,rank='current'}=comparison;
  if(typeof period!=='string'||!period.trim()||period.length>4096||
     [...options.columnIds,options.category,options.thenBy].includes(period)||
     [current,prior].some(value=>typeof value!=='string'||!value.trim()||value.length>160)||
     current.trim()===prior.trim()||!['current','prior'].includes(rank))
   invalid('Choose a distinct period column and enter two different period values.');
  options.comparison={columnId:period,current:current.trim(),prior:prior.trim(),rank};
 }
 if(period!==undefined){
  if(!options.comparison||!['current','prior'].includes(period))invalid('Choose Current or Prior source rows.');
  options.drilldown.period=period;
 }
 if(rowPage!==undefined){
  if(!Number.isSafeInteger(rowPage)||rowPage<0||options.categoryCatalog||options.drilldown)
   invalid('Choose a valid contributing rows page.');
  options.rowPage=rowPage;
 }
 return {...options,sort:'descending',other:options.top!==null};
}

export function paretoColumns(dataset,request){
 const options={...request.options,series:request.options.comparison?.columnId??null};
 return barChartColumns(dataset,{...request,options});
}

function validLevel(reader,item,position){
 if(!item)return '';
 const raw=reader.value(position,item.index),reading=item.validate(raw);
 return reading.state==='valid'&&raw!==''?reading.interpreted??raw:null;
}

function percentages(bars,total,valueField,shareField,cumulativeField){
 let running=0;
 for(const [index,bar] of bars.entries()){
  running+=bar[valueField];
  bar[shareField]=total?100*(bar[valueField]/total):null;
  bar[cumulativeField]=total?(index===bars.length-1?100:100*(running/total)):null;
 }
}

function paretoPanels(buckets,top,comparison){
 const groups=new Map();
 for(const item of buckets.values()){
  if(!item.n&&!item.priorN)continue;
  const {key,label}=item.parent;
  if(!groups.has(key))groups.set(key,{key,label,ranked:[]});
  groups.get(key).ranked.push({key:item.key,series:item.series,label:item.label,value:item.value,n:item.n,
   ...(comparison?{prior:item.prior,priorN:item.priorN}:{})});
 }
 const panels=[];
 for(const group of groups.values()){
  const rankField=comparison?.rank==='prior'?'prior':'value';
  const ranked=group.ranked.sort((a,b)=>b[rankField]-a[rankField]);
  const total=ranked.reduce((sum,bar)=>sum+bar.value,0);
  const priorTotal=comparison?ranked.reduce((sum,bar)=>sum+bar.prior,0):0;
  if(!Number.isFinite(total)||!Number.isFinite(priorTotal))
   limit('The Pareto total is too large. Rescale the worksheet values first.');
  if(!total&&!priorTotal)continue;
  percentages(ranked,total,'value','share','cumulative');
  if(comparison)percentages(ranked,priorTotal,'prior','priorShare','priorCumulative');
  const bars=(top===null?ranked:ranked.slice(0,top)).map(bar=>({...bar}));
  if(bars.length<ranked.length){
   const remainder=ranked.slice(bars.length);
   const amount=field=>remainder.reduce((sum,bar)=>sum+bar[field],0);
   bars.push({key:group.key+'-remainder',series:group.key,label:'Other (remaining categories)',rolled:remainder.length,
    value:amount('value'),n:amount('n'),...(comparison?{prior:amount('prior'),priorN:amount('priorN')}:{})});
  }
  percentages(bars,total,'value','share','cumulative');
  if(comparison)percentages(bars,priorTotal,'prior','priorShare','priorCumulative');
  panels.push({...group,total,bars,...(comparison?{priorTotal}:{})});
 }
 return panels;
}

export async function computePareto(dataset,request,{signal,onProgress}={}){
 const {options}=request,{reader,values,categories,units}=paretoColumns(dataset,request);
 const [primary,nested,periodColumn]=categories;
 const {comparison,drilldown,categoryCatalog,rowPage}=options;
 const wide=options.layout==='columns',rowCount=options.aggregation==='rows';
 const inputs=rowCount?[null]:values;
 const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
 const from=rowPage===undefined?start:Math.min(end,start+rowPage),to=rowPage===undefined?end:Math.min(end,from+PARETO_CSV_PAGE_ROWS);
 const hidden=new Set(options.excludedCategories),query=options.filter.toLowerCase();
 const excluded={missing:0,invalid:0,unresolved:0,censored:0,missingGroup:0,filtered:0};
 const buckets=new Map(),parents=new Map(),series=new Map(),periodLevels=new Map(),page=[];
 let included=0,last=-Infinity;
 async function checkpoint(position){
  if(signal?.aborted)throw new DataError('ABORTED','Pareto Chart cancelled.');
  if(performance.now()-last>=8){
   onProgress?.(position-from,to-from);await yieldToEventLoop();last=performance.now();
   if(signal?.aborted)throw new DataError('ABORTED','Pareto Chart cancelled.');
  }
 }
 function getBucket(parentValue,child,input){
  const identity=JSON.stringify([parentValue,wide?input.column.id:child]);
  if(buckets.has(identity))return buckets.get(identity);
  if(buckets.size>=BAR_MAX_CATEGORIES)limit('Filter the worksheet to fewer Pareto categories.');
  if(!parents.has(parentValue))parents.set(parentValue,{key:histogramCategoryKey('bar-chart',parentValue),label:String(parentValue)});
  const parent=parents.get(parentValue),key=histogramCategoryKey('bar-category',identity);
  const seriesKey=wide?histogramCategoryKey('bar-chart',input.column.id):parent.key;
  if(!series.has(seriesKey))series.set(seriesKey,{key:seriesKey,label:wide?input.column.name:parent.label?'':'Values'});
  const bucket={key,parent,series:seriesKey,label:String(child),value:0,prior:0,n:0,priorN:0};
  buckets.set(identity,bucket);
  return bucket;
 }
 async function scan(first,lastPosition,visit){
  for(let position=first;position<lastPosition;position++){
   if((position-first)%1024===0)await checkpoint(position);
   if(reader.hidden(position))continue;
   const a=validLevel(reader,primary,position),b=validLevel(reader,nested,position);
   if(a===null||b===null){excluded.missingGroup+=inputs.length;continue;}
   const term=validLevel(reader,periodColumn,position);
   const period=comparison&&String(term);
   const prior=comparison&&period===comparison.prior;
   if(comparison&&!categoryCatalog){
    if(term===null||!prior&&period!==comparison.current){excluded.filtered+=inputs.length;continue;}
    if(periodLevels.has(period)&&periodLevels.get(period)!==term)
     invalid('A period label matches values with different worksheet types. Use one type in the period column.');
    periodLevels.set(period,term);
   }
   const parent=wide||nested?a:'';
   for(const input of inputs){
    const child=wide?input.column.name:nested?b:a;
    if(query&&![parent,child].some(value=>String(value).toLowerCase().includes(query))){excluded.filtered++;continue;}
    const bucket=getBucket(parent,child,input);
    if(categoryCatalog||hidden.has(bucket.key)){excluded.filtered++;continue;}
    const raw=rowCount?null:input.validate(reader.value(position,input.index));
    if(raw&&(raw.state!=='valid'||!Number.isFinite(raw.interpreted))){
     excluded[raw.state==='valid'?'invalid':raw.state]++;continue;
    }
    const value=rowCount?1:raw.interpreted;
    if(value<0)invalid('Pareto weights must be nonnegative. Filter negative values or choose Count rows.');
    visit(bucket,value,Boolean(prior),position,input);
   }
  }
  await checkpoint(lastPosition);
 }
 const rowItem=(bucket,value,prior,position,input)=>({row:position+1,group:bucket.parent.label,category:bucket.label,
  column:input?.column.name??'',value,...(comparison?{period:prior?comparison.prior:comparison.current}:{})});
 await scan(from,to,(bucket,value,prior,position,input)=>{
  if(rowPage!==undefined){page.push(rowItem(bucket,value,prior,position,input));return;}
  included++;
  if(prior){bucket.prior+=value;bucket.priorN++;}else{bucket.value+=value;bucket.n++;}
 });
 if(categoryCatalog)return {schemaVersion:1,request,result:{categoryCatalog:[...buckets.values()].map(({key,label,parent})=>({key,label,parent}))}};
 if(rowPage!==undefined)return {schemaVersion:1,request,result:{rows:page,next:to<end?to-start:null}};
 if(comparison&&periodLevels.size<2)invalid('Both Current and Prior values must appear in the selected worksheet rows.');
 const panels=paretoPanels(buckets,options.top,comparison);
 if(panels.length>BAR_MAX_SERIES)limit('Choose up to 12 Pareto groups. Filter the worksheet to narrow the chart.');
 if(panels.reduce((count,panel)=>count+panel.bars.length,0)>120)
  limit('Show up to 120 bars across all Pareto groups. Use Top N or filter the chart.');
 if(drilldown){
  const panel=panels.find(group=>group.bars.some(bar=>bar.key===drilldown.category&&bar.series===drilldown.series));
  const bar=panel?.bars.find(item=>item.key===drilldown.category);
  if(!bar)invalid('That bar is unavailable in the current result.');
  const selected=new Set(bar.rolled?panel.ranked.slice(options.top).map(item=>item.key):[bar.key]);
  let total=0;
  await scan(start,end,(bucket,value,prior,position,input)=>{
   if(!selected.has(bucket.key)||drilldown.period&&prior!==(drilldown.period==='prior'))return;
   const index=total++;
   if(index>=drilldown.offset&&page.length<BAR_ROW_PAGE)
    page.push({...rowItem(bucket,value,prior,position,input),state:'valid'});
  });
  return {schemaVersion:1,request,result:{drilldown:{label:[panel.label,bar.label].filter(Boolean).join(' / '),
   column:rowCount?null:'Contribution',showSourceColumn:!rowCount,showPeriod:Boolean(comparison),
   rows:page,total,offset:drilldown.offset}}};
 }
 const chartCategories=panels.flatMap(panel=>panel.bars.map(bar=>{
  if(!series.has(bar.series))series.set(bar.series,{key:bar.series,label:''});
  return {key:bar.key,label:bar.label,parent:{key:panel.key,label:panel.label},entries:[{key:bar.series,value:bar.value}]};
 }));
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit:!rowCount&&units.size===1?[...units][0]:null},
  observations:{total:reader.shownCount(start,end)*inputs.length,included,excluded},warnings:included?[]:['NO_ELIGIBLE_OBSERVATIONS'],
  result:{categories:chartCategories,series:[...series.values()],panels,measure:'Sum',comparison,
   categoryLabel:wide?'Worksheet column':(nested??primary).column.name}};
}
