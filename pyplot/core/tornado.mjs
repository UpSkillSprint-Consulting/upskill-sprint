import {additiveBar,BAR_AGGREGATIONS,barChartColumns,computeBarChart,normalizeBarOptions} from './bar-chart.mjs';
import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {histogramCategoryKey} from './histogram-groups.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const TORNADO='tornado';
export const TORNADO_NAME='Tornado Chart';
export const TORNADO_MAX_INPUTS=40;
export const TORNADO_MAX_BARS=120;
export const TORNADO_LAYOUTS=Object.freeze([
 ['columns','Two value columns (left and right)'],['category','Two groups in one column'],
 ['single','One value per category (above and below a baseline)'],['correlation','Correlation of inputs with an outcome'],
]);
export const TORNADO_AGGREGATIONS=Object.freeze(BAR_AGGREGATIONS.filter(([key])=>!['sampleStdDev','percentile'].includes(key)));
export const TORNADO_SORTS=Object.freeze([
 ['impact','Largest impact first'],['impact-reverse','Smallest impact first'],
 ['source','Worksheet order'],['source-reverse','Worksheet order, reversed'],
 ['label','Category name (A to Z, 0 to 9)'],['label-reverse','Category name (Z to A, 9 to 0)'],
]);
export const TORNADO_DIRECTIONS=Object.freeze([
 ['auto','Auto'],['mirror','Mirror the two sides'],['signed','Measure both sides from the baseline'],
]);
export const TORNADO_SCALES=Object.freeze([
 ['value','Values'],['total','Percent of both sides together'],['side','Percent of each side'],
]);
export const CORRELATION_METHODS=Object.freeze([['spearman','Spearman (rank)'],['pearson','Pearson (linear)']]);

const code='INVALID_STATISTICAL_REQUEST';
const invalid=message=>{throw new DataError(code,message);};
const has=(choices,value)=>choices.some(([key])=>key===value);
const text=value=>typeof value==='string'&&value.length<=160;

// Two sides and signed values are Bar Chart summaries. The tornado adds sides, impact and a baseline.
const barOptions=({layout,columnIds,category,side,aggregation,filter,drilldown})=>({
 layout:layout==='columns'?'columns':'category',columnIds,category,series:layout==='category'?side:null,aggregation,filter,
 ...(drilldown?{drilldown}:{}),
});

export function normalizeTornadoOptions(input,columnId){
 checkFields(input,['layout','columnIds','category','side','leftValue','rightValue','aggregation','direction','baseline','scale',
  'sort','top','other','filter','method','drilldown'],code);
 const {layout='columns',columnIds=[],category=null,side=null,leftValue='',rightValue='',aggregation='sum',direction='auto',
  baseline=0,scale='value',sort='impact',top=null,other=false,filter='',method='spearman',drilldown=null}=input;
 if(!has(TORNADO_LAYOUTS,layout)||!has(TORNADO_AGGREGATIONS,aggregation)||!has(TORNADO_DIRECTIONS,direction)||
    !has(TORNADO_SCALES,scale)||!has(TORNADO_SORTS,sort)||!has(CORRELATION_METHODS,method)||!Array.isArray(columnIds))
  invalid('Choose a valid Tornado Chart layout.');
 if(!Number.isFinite(baseline)||!text(leftValue)||!text(rightValue)||!text(filter)||typeof other!=='boolean'||
    top!==null&&(!Number.isInteger(top)||top<1||top>TORNADO_MAX_BARS))
  invalid('Enter a numeric baseline and show 1 to '+TORNADO_MAX_BARS+' bars.');
 const common={layout,columnIds:[...columnIds],sort,top};
 if(layout==='correlation'){
  if(columnIds.length<2||columnIds.length>TORNADO_MAX_INPUTS+1||new Set(columnIds).size!==columnIds.length||
     columnIds.some(id=>typeof id!=='string'||!id.trim()||id.length>4096)||columnIds[0]!==columnId||drilldown)
   invalid('Choose an outcome and 1 to '+TORNADO_MAX_INPUTS+' other numeric columns.');
  return {...common,method};
 }
 if(layout==='columns'&&(columnIds.length!==2||aggregation==='rows'))invalid('Choose a left and a right value column.');
 if(layout==='category'&&!side)invalid('Choose the column that holds the two groups.');
 if(!category)invalid('Choose a category column.');
 normalizeBarOptions(barOptions({layout,columnIds,category,side,aggregation,filter,drilldown}),columnId);
 const additive=additiveBar(aggregation);
 if(scale!=='value'&&(!additive||baseline!==0))invalid('Percentages need counts or sums and a baseline of 0.');
 if(other&&(top===null||!additive||baseline!==0))invalid('Combining the rest as Other needs a bar limit, counts or sums, and a baseline of 0.');
 const names=layout==='category'?{side,...(leftValue.trim()?{leftValue:leftValue.trim()}:{}),...(rightValue.trim()?{rightValue:rightValue.trim()}:{})}:{};
 if(names.leftValue&&names.leftValue.toLowerCase()===names.rightValue?.toLowerCase())invalid('Choose two different groups.');
 return {...common,category,...names,aggregation,direction:layout==='single'?'signed':direction,baseline,scale,other,
  filter:filter.trim(),...(drilldown?{drilldown:{...drilldown}}:{})};
}

export function tornadoColumns(dataset,request){
 const {options,source,selection}=request;
 if(options.layout!=='correlation')
  return barChartColumns(dataset,{...request,options:normalizeBarOptions(barOptions(options),source.columnId)});
 if(dataset.schemaVersion!==source.datasetSchemaVersion||selection?.end>dataset.rowCount)invalid('Choose a valid source revision for the Tornado Chart.');
 const reader=datasetReader(dataset);
 return {reader,values:options.columnIds.map(id=>{
  const index=dataset.columns.findIndex(column=>column.id===id&&isScatterMeasurement(column));
  if(index<0)invalid('The saved Tornado Chart columns are unavailable on this worksheet revision.');
  const column=dataset.columns[index];
  return {column,index,validate:createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index))};
 })};
}

/** Average ranks, so tied values share one rank. */
export function averageRanks(values){
 const order=Uint32Array.from(values,(_,index)=>index).sort((a,b)=>values[a]-values[b]),ranks=new Float64Array(values.length);
 for(let start=0;start<order.length;){
  let end=start+1;
  while(end<order.length&&values[order[end]]===values[order[start]])end++;
  for(let i=start;i<end;i++)ranks[order[i]]=(start+end+1)/2;
  start=end;
 }
 return ranks;
}
export function pearson(x,y){
 const n=x.length;
 if(n<3)return null;
 // Scaling first keeps very large measurements from overflowing.
 const unit=values=>{
  let largest=0,mean=0;
  for(const value of values)largest=Math.max(largest,Math.abs(value));
  if(!largest)return null;
  const scaled=Float64Array.from(values,value=>value/largest);
  scaled.forEach((value,index)=>{mean+=(value-mean)/(index+1);});
  return scaled.map(value=>value-mean);
 };
 const a=unit(x),b=unit(y);
 if(!a||!b)return null;
 let xx=0,yy=0,xy=0;
 for(let i=0;i<n;i++){xx+=a[i]*a[i];yy+=b[i]*b[i];xy+=a[i]*b[i];}
 if(xx<=n*1e-30||yy<=n*1e-30)return null;
 return Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy)));
}

async function correlations(dataset,request,{signal,onProgress}){
 const {options}=request,{reader,values:[outcome,...inputs]}=tornadoColumns(dataset,request);
 const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
 let last=-Infinity,done=0;
 const total=(inputs.length+1)*Math.max(1,end-start);
 async function checkpoint(){
  if(signal?.aborted)throw new DataError('ABORTED','Tornado Chart cancelled.');
  if(performance.now()-last<8)return;
  onProgress?.(done,total);await yieldToEventLoop();last=performance.now();
  if(signal?.aborted)throw new DataError('ABORTED','Tornado Chart cancelled.');
 }
 const excluded={missing:0,invalid:0,unresolved:0,censored:0};
 async function read(item,count){
  const values=new Float64Array(end-start).fill(NaN);
  for(let row=start;row<end;row++){
   if((row-start)%1024===0)await checkpoint();
   done++;
   if(reader.hidden(row))continue;
   const value=item.validate(reader.value(row,item.index));
   if(value.state==='valid'&&Number.isFinite(value.interpreted))values[row-start]=value.interpreted;
   else if(count)excluded[value.state==='valid'?'invalid':value.state]++;
  }
  return values;
 }
 const target=await read(outcome,false),categories=[],skipped=[];
 let included=0;
 for(const input of inputs){
  const values=await read(input,true),x=[],y=[];
  for(let i=0;i<values.length;i++)if(!Number.isNaN(values[i])&&!Number.isNaN(target[i])){x.push(values[i]);y.push(target[i]);}
  await checkpoint();
  const value=options.method==='spearman'?pearson(averageRanks(x),averageRanks(y)):pearson(x,y);
  included+=x.length;
  if(value===null){skipped.push(input.column.name);continue;}
  categories.push({key:histogramCategoryKey('tornado-input',input.column.id),label:input.column.name,parent:{key:'',label:''},
   entries:[{key:'value',value,n:x.length,rows:x.length}]});
 }
 return {categories,series:[{key:'value',label:'Correlation'}],unit:null,
  observations:{total:reader.shownCount(start,end)*inputs.length,included,excluded},
  notices:skipped.length?['No correlation for '+skipped.join(', ')+': fewer than 3 complete pairs, or a column with one repeated value.']:[],
  measure:(options.method==='spearman'?'Spearman':'Pearson')+' correlation with '+outcome.column.name,categoryLabel:'Input'};
}

function chooseSides(result,options){
 const {series}=result,notices=[];
 const find=name=>series.find(group=>group.label.trim().toLowerCase()===name.toLowerCase());
 const named=name=>{
  const group=find(name);
  if(!group)notices.push('No rows have “'+name+'” in the group column.');
  return group??{key:histogramCategoryKey('tornado-side',name),label:name};
 };
 let left=options.leftValue?named(options.leftValue):null,right=options.rightValue?named(options.rightValue):null;
 left??=series.find(group=>group.key!==right?.key)??null;
 right??=series.find(group=>group.key!==left?.key)??null;
 const sides=[left,right].filter(Boolean),unused=series.filter(group=>!sides.some(side=>side.key===group.key));
 if(unused.length)notices.push('Not shown: '+unused.map(group=>group.label).join(', ')+'. Choose the left and right groups in the setup.');
 return {sides,notices};
}

/** How far a row reaches: the whole spread around the baseline, or both mirrored bars together. */
export function tornadoImpact(entries,baseline,mirror){
 const values=entries.map(entry=>entry.value).filter(Number.isFinite);
 if(!values.length)return null;
 return mirror?values.reduce((sum,value)=>sum+Math.abs(value),0):Math.max(baseline,...values)-Math.min(baseline,...values);
}

const names=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export function sortTornado(rows,sort){
 const [field,reverse]=sort.split('-');
 const sorted=[...rows];
 if(field==='label')sorted.sort((a,b)=>names.compare(a.label,b.label));
 if(field==='impact')sorted.sort((a,b)=>(b.impact??-1)-(a.impact??-1));
 return reverse?sorted.reverse():sorted;
}

export async function computeTornado(dataset,request,control={}){
 const {options}=request;
 let base;
 if(options.layout==='correlation')base=await correlations(dataset,request,control);
 else{
  const bar=await computeBarChart(dataset,{...request,options:normalizeBarOptions(barOptions(options),request.source.columnId)},{...control,maxDisplay:Infinity});
  if(options.drilldown)return {schemaVersion:1,request,result:bar.result};
  const {result}=bar,column=id=>dataset.columns.find(item=>item.id===id)?.name;
  const valueNames=options.columnIds.map(column),summary=TORNADO_AGGREGATIONS.find(([key])=>key===options.aggregation)[1];
  const chosen=options.layout==='category'?chooseSides(result,options):
   {sides:options.layout==='columns'?options.columnIds.map((id,index)=>({key:histogramCategoryKey('bar-chart',id),label:valueNames[index]})):
    result.series.map(group=>({...group,label:valueNames[0]??'Rows'})),notices:[]};
  if(result.mixedUnits)chosen.notices.push('The two columns have different units.');
  const keys=new Set(chosen.sides.map(side=>side.key));
  base={categories:result.categories.map(item=>({...item,entries:item.entries.filter(entry=>keys.has(entry.key))}))
    .filter(item=>item.entries.some(entry=>entry.value!==null)),
   series:chosen.sides.map(({key,label})=>({key,label})),notices:chosen.notices,observations:bar.observations,unit:bar.provenance.unit,
   measure:options.aggregation==='rows'?'Number of rows':(options.aggregation==='sum'?'':summary+' of ')+valueNames.join(' / '),categoryLabel:result.categoryLabel};
 }
 const {baseline=0,scale='value'}=options,notices=[...base.notices];
 const values=base.categories.flatMap(item=>item.entries.map(entry=>entry.value)).filter(Number.isFinite),negative=values.some(value=>value<0);
 if(scale!=='value'){
  if(negative)invalid('Percentages need values of zero or more.');
  const totals=new Map(base.series.map(({key})=>[key,0]));
  for(const item of base.categories)for(const entry of item.entries)totals.set(entry.key,totals.get(entry.key)+(entry.value??0));
  const all=[...totals.values()].reduce((sum,value)=>sum+value,0);
  for(const item of base.categories)for(const entry of item.entries){
   const total=scale==='total'?all:totals.get(entry.key);
   entry.amount=entry.value;entry.value=entry.value===null||!total?null:100*entry.value/total;
  }
 }
 const twoSided=['columns','category'].includes(options.layout);
 let mirror=twoSided&&(options.direction==='mirror'||options.direction==='auto'&&baseline===0&&!negative);
 if(mirror&&negative){mirror=false;notices.push('Mirrored sides need values of zero or more. Showing both sides from the baseline.');}
 const rows=base.categories.map(item=>({...item,impact:tornadoImpact(item.entries,baseline,mirror)}));
 let shown=sortTornado(rows,options.sort??'impact');
 if(options.top&&rows.length>options.top){
  const kept=new Set(sortTornado(rows,'impact').slice(0,options.top));
  shown=shown.filter(row=>kept.has(row));
  if(options.other){
   const rest=rows.filter(row=>!kept.has(row));
   const entries=base.series.map(({key})=>{
    const parts=rest.flatMap(row=>row.entries.filter(entry=>entry.key===key&&entry.value!==null));
    const sum=field=>parts.reduce((total,entry)=>total+entry[field],0);
    return {key,value:parts.length?sum('value'):null,n:sum('n'),rows:sum('rows'),...(scale==='value'?{}:{amount:parts.length?sum('amount'):null})};
   });
   shown.push({key:histogramCategoryKey('tornado','other'),label:'Other ('+rest.length+')',parent:{key:'',label:''},entries,other:true,
    impact:tornadoImpact(entries,baseline,mirror)});
  }else notices.push('Showing the '+options.top+' largest of '+rows.length+' categories.');
 }
 if(shown.length>TORNADO_MAX_BARS+1)
  throw new DataError('STATISTICAL_RESOURCE_LIMIT','A Tornado Chart shows up to '+TORNADO_MAX_BARS+' categories. Limit the number of bars or filter the worksheet.');
 return {schemaVersion:1,request,provenance:{selection:request.selection,unit:scale==='value'?base.unit:null},
  observations:base.observations,warnings:base.observations.included?[]:['NO_ELIGIBLE_OBSERVATIONS'],
  result:{categories:shown,series:base.series,twoSided,mirror,baseline,scale,notices,
   measure:scale==='total'?'Percent of total':scale==='side'?'Percent of each side':base.measure,categoryLabel:base.categoryLabel}};
}
