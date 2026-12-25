import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {isScatterMeasurement,scatterSampleIndex} from './scatter-design.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {normalizeCorrelationOptions,pearsonPValue,assignCorrelationQValues} from './correlation-heatmap.mjs';
import {pearsonCorrelation} from './profile-paired.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';
import {formatHoverValue} from './scatter-hover.mjs';
import {computeScatterMarginal,computeGroupedScatterMarginal} from './scatter-marginal-statistics.mjs';
import {MARGINAL_CHOICES,isHistogramMarginal,marginalEdges,MAX_MARGINAL_BINS} from './scatter-marginal-options.mjs';

export const GPM='generalized-scatter-matrix';
export const GPM_NAME='Enhanced Generalized Scatterplot Matrix (GPM)';
export const GPM_LIMIT=12;
export const GPM_MARGINALS=[['none','None'],...MARGINAL_CHOICES];
export const GPM_PANELS=[['correlation','Pearson correlation'],['points','Scatter points'],['fit','Scatter and linear fit'],['density','2D density bins'],['none','Hide']];
export const GPM_MIXED=[['box','Box plot'],['histogram','Histogram by level'],['violin','Violin'],['strip','Strip'],['raincloud','Raincloud'],['none','Hide']];
export const GPM_DIAGONALS=[...GPM_MARGINALS,['box-kde','Box Plot + Density'],['box-violin','Box Plot + Violin'],['box-histogram','Box Plot + Histogram'],['box-normal','Box Plot + Histogram with normal fit'],['box-ecdf','Box Plot + ECDF'],['density-rug','Density + Rug'],['violin-histogram','Violin + Histogram'],['label','Variable name']];
export const GPM_CELL_TYPES=[...GPM_PANELS.filter(([key])=>key!=='none'),...GPM_DIAGONALS,['bars','Category bars'],['heatmap','Contingency heatmap'],['mosaic','Mosaic']];
export const GPM_RAILS=[['top1','Top layer 1'],['top2','Top layer 2'],['right1','Right layer 1'],['right2','Right layer 2']];
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};
const code='INVALID_STATISTICAL_REQUEST';
const hex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const numeric=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const member=(options,value)=>options.some(([key])=>key===value);
export const gpmColumn=column=>isScatterMeasurement(column)||isHistogramCategory(column);
export const gpmDiagonalTypes=type=>({ 'box-kde':['box','kde'],'box-violin':['box','violin'],'box-histogram':['box','histogram'],
 'box-normal':['box','normal'],'box-ecdf':['box','ecdf'],'density-rug':['kde','rug'],'violin-histogram':['violin','histogram'] })[type]??(type==='none'?[]:[type]);

export function normalizeGpmOptions(input,columnId){
 checkFields(input,['columnIds','missing','categoryColumnId','categoricalIds','hoverColumnIds','upper','lower','diagonal','mixedUpper',
  'mixedLower','categoricalPair','layout','correlationScope','significance','showN','decimals','fitScope','intervals','confidenceLevel','bins','smoothing',
  'marker','pointSize','opacity','pointLimit','colors','axes','cells','rails','linkedAxes','linkedSelection','histogramScale','cellSize','ticks','showR','showEquation','showR2','fitColor','densityFill','includeFitBands'],code);
 const {columnIds,missing='pairwise',categoryColumnId=null,categoricalIds=[],hoverColumnIds=[],upper='correlation',lower='points',
  diagonal='kde',mixedUpper='box',mixedLower='histogram',categoricalPair='heatmap',layout='full',correlationScope='pooled',significance='stars',showN=true,
  decimals=3,fitScope='pooled',intervals='none',confidenceLevel=95,bins=16,smoothing=1,marker='circle',pointSize=5,opacity=.72,pointLimit=400,
  colors=[],axes=[],cells=[],rails={},linkedAxes=true,linkedSelection=true,histogramScale='count',cellSize=140,ticks=true,showR=true,showEquation=false,showR2=false,fitColor='',densityFill=false,includeFitBands=true}=input;
 const base=normalizeCorrelationOptions({columnIds,missing},columnId);
 const ids=(list,max)=>Array.isArray(list)&&list.length<=max&&new Set(list).size===list.length&&
  list.every(id=>typeof id==='string'&&id.trim()&&id.length<=4096);
 if(columnIds.length>GPM_LIMIT||!ids(categoricalIds,GPM_LIMIT)||categoricalIds.some(id=>!columnIds.includes(id))||
   !ids(hoverColumnIds,4)||categoryColumnId!==null&&(!ids([categoryColumnId],1)||columnIds.includes(categoryColumnId)))
  invalid('Choose up to 12 variables, a separate optional grouping column, and up to four tooltip columns.');
 if(!member(GPM_PANELS,upper)||!member(GPM_PANELS,lower)||!member(GPM_DIAGONALS,diagonal)||
   !member(GPM_MIXED,mixedUpper)||!member(GPM_MIXED,mixedLower)||!['heatmap','mosaic','none'].includes(categoricalPair)||
   !['full','upper','lower'].includes(layout)||!['none','stars','p','q'].includes(significance)||
   !['pooled','group','both'].includes(fitScope)||!['pooled','group','both'].includes(correlationScope)||!['none','confidence','prediction','both'].includes(intervals)||
   !['count','density','percent'].includes(histogramScale)||!['circle','square','diamond','cross','x','triangle-up','triangle-down'].includes(marker)||
   !numeric(confidenceLevel,50,99.9)||!Number.isInteger(decimals)||!numeric(decimals,1,6)||!Number.isInteger(bins)||!numeric(bins,4,64)||
   !Number.isInteger(pointLimit)||!numeric(pointLimit,50,1200)||!numeric(smoothing,.25,4)||!numeric(pointSize,2,14)||
   !numeric(opacity,.1,1)||(!Number.isInteger(cellSize)||!numeric(cellSize,100,260))||fitColor!==''&&!hex(fitColor)||[showN,linkedAxes,linkedSelection,ticks,showR,showEquation,showR2,densityFill,includeFitBands].some(value=>typeof value!=='boolean'))invalid('Choose valid matrix and display settings.');
 if(!Array.isArray(colors)||colors.length>12||!Array.isArray(axes)||axes.length>GPM_LIMIT)invalid('Choose valid matrix colors and axis ranges.');
 const colorKeys=new Set(),axisKeys=new Set();
 const palette=colors.map(entry=>{
  checkFields(entry,['key','color'],code);
  if(typeof entry.key!=='string'||entry.key.length>512||colorKeys.has(entry.key)||!hex(entry.color))invalid('Choose a unique group and a hex color.');
  colorKeys.add(entry.key);return {...entry};
 });
 const ranges=axes.map(entry=>{
  checkFields(entry,['id','min','max','reference'],code);
  if(!columnIds.includes(entry.id)||axisKeys.has(entry.id)||!(entry.min===null&&entry.max===null||
    Number.isFinite(entry.min)&&Number.isFinite(entry.max)&&entry.min<entry.max)||entry.reference!==null&&!Number.isFinite(entry.reference))
   invalid('Enter increasing axis bounds and a finite reference value.');
  axisKeys.add(entry.id);return {...entry};
 });
 if(!Array.isArray(cells)||cells.length>GPM_LIMIT**2)invalid('Choose at most one override per matrix cell.');
 const seenCells=new Set();
 const overrides=cells.map(entry=>{
  checkFields(entry,['row','column','type','variable','fitScope','intervals','color','bins','smoothing','opacity','width',
   'distribution','showOutliers','showPoints','showMean','quartiles','confidenceLevel'],code);
  const {row,column,type,variable='x',fitScope:scope=null,intervals:bands=null,color='',bins=null,smoothing=null,opacity=null,
   width=null,confidenceLevel:nullLevel=null,distribution='logistic',showOutliers=false,showPoints=false,showMean=false,quartiles='linear'}=entry;
  const key=JSON.stringify([row,column]);
  if(!columnIds.includes(row)||!columnIds.includes(column)||seenCells.has(key)||!member(GPM_CELL_TYPES,type)||
    !['x','y'].includes(variable)||scope!==null&&!['pooled','group','both'].includes(scope)||
    bands!==null&&!['none','confidence','prediction','both'].includes(bands)||color!==''&&!hex(color)||
    bins!==null&&(!Number.isInteger(bins)||!numeric(bins,4,64))||smoothing!==null&&!numeric(smoothing,.25,4)||
    opacity!==null&&!numeric(opacity,.1,1)||width!==null&&!numeric(width,.5,6)||nullLevel!==null&&!numeric(nullLevel,50,99.9)||
    !['logistic','uniform'].includes(distribution)||!['linear','inclusive','exclusive'].includes(quartiles)||
    [showOutliers,showPoints,showMean].some(value=>typeof value!=='boolean'))
   invalid('Choose a valid chart and format for each selected matrix cell.');
  seenCells.add(key);return {row,column,type,variable,fitScope:scope,intervals:bands,color,bins,smoothing,opacity,width,
   distribution,showOutliers,showPoints,showMean,quartiles,confidenceLevel:nullLevel};
 });
 checkFields(rails,GPM_RAILS.map(([key])=>key),code);
 const layers={};
 for(const [key] of GPM_RAILS){
  const rail=rails[key]??{};
  checkFields(rail,['type','grouped','bins','smoothing','color','opacity','width','scale','cumulative','quartiles','showOutliers','showPoints','showMean','distribution','range'],code);
  const {type='none',grouped=false,bins=null,smoothing=1,color='',opacity=1,width=1.5,scale='count',cumulative=false,
   quartiles='linear',showOutliers=false,showPoints=false,showMean=false,distribution='logistic',range=null}=rail;
  if(!member(GPM_MARGINALS,type)||bins!==null&&(!Number.isInteger(bins)||!numeric(bins,1,MAX_MARGINAL_BINS))||!numeric(smoothing,.25,4)||
    color!==''&&!hex(color)||!numeric(opacity,.1,1)||!numeric(width,.5,6)||!['count','density'].includes(scale)||
    !['linear','inclusive','exclusive'].includes(quartiles)||!['logistic','uniform'].includes(distribution)||
    [grouped,cumulative,showOutliers,showPoints,showMean].some(value=>typeof value!=='boolean'))invalid('Choose valid settings for each marginal layer.');
  if(range!==null){
   checkFields(range,['start','end','width'],code);
   const {start,end,width}=range;
   if(!isHistogramMarginal(type)||!Number.isFinite(start)||!Number.isFinite(end)||start>=end||
     width!==undefined&&(!Number.isFinite(width)||width<=0||bins!==null))invalid('Enter increasing histogram bounds and use either a positive bin width or a fixed bin count.');
   marginalEdges(start,end,width,bins??16);
  }
  layers[key]={type,grouped,bins,smoothing,color,opacity,width,scale,cumulative,quartiles,showOutliers,showPoints,showMean,distribution,...(range?{range:{...range}}:{})};
 }
 return {...base,categoryColumnId,categoricalIds:[...categoricalIds],hoverColumnIds:[...hoverColumnIds],upper,lower,diagonal,mixedUpper,mixedLower,
  categoricalPair,layout,correlationScope,significance,showN,decimals,fitScope,intervals,confidenceLevel,bins,smoothing,marker,pointSize,opacity,pointLimit,
  colors:palette,axes:ranges,cells:overrides,rails:layers,linkedAxes,linkedSelection,histogramScale,cellSize,ticks,showR,showEquation,showR2,fitColor,densityFill,includeFitBands};
}

export function gpmColumns(dataset,request){
 const indices=new Map(dataset.columns.map((column,index)=>[column.id,index]));
 const pick=id=>({index:indices.get(id),column:dataset.columns[indices.get(id)]});
 const columns=request.options.columnIds.map(pick),group=request.options.categoryColumnId?pick(request.options.categoryColumnId):null;
 if(dataset.schemaVersion!==request.source.datasetSchemaVersion||request.selection?.end>dataset.rowCount||
  columns.some(({column})=>!column||!gpmColumn(column))||group&&(!group.column||!gpmColumn(group.column))||
  request.options.hoverColumnIds.some(id=>!indices.has(id)))invalid('Choose variables from the pinned worksheet version.');
 return {columns,group,hover:request.options.hoverColumnIds.map(pick)};
}

const label=(value,column)=>String(formatHoverValue(value,column));
function makeLevels(limit,name){
 const ids=new Map(),labels=[];
 return {labels,add(value,caption){
  if(ids.has(value))return ids.get(value);
  if(ids.size===limit)invalid(name+' exceeds '+limit+' levels. Filter the worksheet or use fewer categories.');
  const index=labels.length;ids.set(value,index);labels.push(caption);return index;
 }};
}

const emptyGroups=length=>Array.from({length},()=>[]);
async function summary(values,groups,labels,type,checkpoint,bins,detail){
 if(!values.length)return {type};
 if(!labels)return computeScatterMarginal(Float64Array.from(values),type,checkpoint,bins,detail);
 return computeGroupedScatterMarginal(Float64Array.from(values),{labels,keys:labels.map((_,i)=>String(i)),membership:groups},type,checkpoint,bins,detail);
}

export async function computeGpm(dataset,request,{signal,onProgress}={}){
 const {columns,group,hover}=gpmColumns(dataset,request),o=request.options,reader=datasetReader(dataset),n=columns.length;
 const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
 const shown=reader.shownCount(start,end);
 if(shown*n>1500000)invalid('Filter the worksheet to at most 1,500,000 row and variable combinations.');
 const variables=columns.map(({column,index})=>{
  const categorical=o.categoricalIds.includes(column.id)||!isScatterMeasurement(column);
  return {id:column.id,label:column.name,categorical,levels:categorical?makeLevels(24,column.name):null,
   validate:createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index))};
 });
 const groups=makeLevels(12,'The grouping column');
 if(!group)groups.add('all','All observations');
 const values=variables.map(()=>new Float64Array(shown)),rowIds=new Uint32Array(shown),membership=new Uint8Array(shown);
 let used=0,last=-Infinity,work=0;
 const total=1+n+n*(n-1)/2;
 async function checkpoint(){
  if(signal?.aborted)throw new DataError('ABORTED','Generalized matrix calculation cancelled.');
  if(performance.now()-last<8)return;
  last=performance.now();onProgress?.(work,total);
  await yieldToEventLoop();
  if(signal?.aborted)throw new DataError('ABORTED','Generalized matrix calculation cancelled.');
 }
 for(let row=start;row<end;row++){
  if((row-start)%1024===0)await checkpoint();
  if(reader.hidden(row))continue;
  const raw=columns.map(({index,column},i)=>{
   const value=reader.value(row,index);
   return value!==null&&variables[i].validate(value).state==='valid'&&(variables[i].categorical||Number.isFinite(value))?value:null;
  });
  if(o.missing==='listwise'?raw.includes(null):raw.every(value=>value===null))continue;
  rowIds[used]=row+1;
  const groupValue=group?reader.value(row,group.index):null;
  membership[used]=group?groups.add(groupValue,groupValue===null?'(Missing)':label(groupValue,group.column)):0;
  for(let i=0;i<n;i++){
   const value=raw[i];
   values[i][used]=value===null?NaN:variables[i].categorical?
    variables[i].levels.add(value,label(value,columns[i].column)):value;
  }
  used++;
 }
 work++;
 const groupLabels=group?groups.labels:null,groupCount=groups.labels.length;
 const variableList=variables.map(({id,label,categorical,levels})=>({id,label,categorical,levels:levels?.labels??[]}));
 const diagonal=[],rails=[],pairs=[],tested=[],hoverRows=new Map();
 const cellOptions=new Map(o.cells.map(cell=>[JSON.stringify([cell.row,cell.column]),cell]));
 const override=(row,col)=>cellOptions.get(JSON.stringify([variableList[row].id,variableList[col].id]));
 const detail={smoothing:o.smoothing,scale:o.histogramScale==='density'?'density':'count'};
 const details=cell=>cell?{...detail,...cell,smoothing:cell.smoothing??o.smoothing}:detail;
 for(let i=0;i<n;i++){
  const input=[],memberIds=[],variable=variableList[i],counts=Array.from({length:groupCount},()=>Array(variable.levels.length).fill(0));
  for(let j=0;j<used;j++){
   if(j%1024===0)await checkpoint();
   const value=values[i][j];
   if(!Number.isFinite(value))continue;
   if(variable.categorical)counts[membership[j]][value]++;
   else{input.push(value);memberIds.push(membership[j]);}
  }
  if(input.length){
   let min=Infinity,max=-Infinity;
   for(const value of input){min=Math.min(min,value);max=Math.max(max,value);}
   variable.bounds=[min,max];
  }
  const plots=[],cell=override(i,i);
  if(!variable.categorical)for(const type of gpmDiagonalTypes(cell?.type??o.diagonal).filter(type=>member(GPM_MARGINALS,type)))plots.push({
   type,plot:await summary(input,memberIds,groupLabels,type,checkpoint,cell?.bins??o.bins,details(cell)),
  });
  diagonal.push({counts,plots});
  const margins={};
  for(const [key] of GPM_RAILS){
   const rail=o.rails[key];
   if(rail.type!=='none'&&!variable.categorical)margins[key]=await summary(input,memberIds,rail.grouped?groupLabels:null,
    rail.type,checkpoint,rail.bins??o.bins,rail);
  }
  rails.push(margins);work++;
 }
 for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
  const xVar=variableList[i],yVar=variableList[j],kind=xVar.categorical&&yVar.categorical?'categorical':
   xVar.categorical||yVar.categorical?'mixed':'numeric';
  const x=[],y=[],ids=[],gs=[],xs=emptyGroups(groupCount),ys=emptyGroups(groupCount);
  const categoryFirst=xVar.categorical,levelCount=(categoryFirst?xVar:yVar).levels.length;
  const byLevel=kind==='mixed'?emptyGroups(levelCount):[];
  const levelGroups=kind==='mixed'?emptyGroups(levelCount):[];
  const table=kind==='categorical'?yVar.levels.map(()=>Array(xVar.levels.length).fill(0)):[];
  for(let row=0;row<used;row++){
   if(row%1024===0)await checkpoint();
   const a=values[i][row],b=values[j][row];
   if(!Number.isFinite(a)||!Number.isFinite(b))continue;
   const g=membership[row];
   if(kind==='categorical')table[b][a]++;
   else if(kind==='mixed'){
    const level=categoryFirst?a:b;
    byLevel[level].push(categoryFirst?b:a);levelGroups[level].push(g);
   }else{xs[g].push(a);ys[g].push(b);}
   x.push(a);y.push(b);ids.push(rowIds[row]);gs.push(g);
  }
  const pair={i,j,kind,n:x.length};
  if(kind==='numeric'){
   const get=async(a,b,caption)=>{
    const fit=await pearsonCorrelation(a,b,checkpoint);
    const entry={r:fit.value,p:pearsonPValue(fit.value,a.length),q:null,n:a.length,label:caption};
    if(entry.p!==null)tested.push(entry);
    return entry;
   };
   pair.correlation=[await get(x,y,'Pooled')];
   if(group)for(let g=0;g<groupCount;g++)pair.correlation.push(await get(xs[g],ys[g],groups.labels[g]));
   pair.fits={};
   pair.distributions={};
   for(const [side,a,b,cell] of [['upper',y,x,override(i,j)],['lower',x,y,override(j,i)]]){
    const type=cell?.type??o[side],fitScope=cell?.fitScope??o.fitScope,bands=cell?.intervals??o.intervals;
    const level=(cell?.confidenceLevel??o.confidenceLevel)/100;
    if(type==='fit'){
     pair.fits[side]=[];
     if(fitScope!=='group'||!group)pair.fits[side].push(...await fitScatterLines({x:a,y:b},null,checkpoint,bands==='none'?null:bands,undefined,level));
     if(group&&fitScope!=='pooled')pair.fits[side].push(...await fitScatterLines({x:a,y:b},{labels:groupLabels,membership:gs},checkpoint,bands==='none'?null:bands,undefined,level));
    }
    if(cell)pair.distributions[side]=[];
    if(cell)for(const marginal of gpmDiagonalTypes(type).filter(candidate=>member(GPM_MARGINALS,candidate))){
     pair.distributions[side].push({type:marginal,plot:await summary(cell.variable==='y'?b:a,gs,groupLabels,marginal,checkpoint,cell.bins??o.bins,details(cell))});
    }
   }
   pair.samples=[];
   const sampleGroups=emptyGroups(groupCount);
   for(let k=0;k<ids.length;k++)sampleGroups[gs[k]].push(k);
   const slots=Math.max(1,sampleGroups.filter(points=>points.length).length);
   for(let g=0;g<sampleGroups.length;g++){
    const set=sampleGroups[g],count=Math.min(set.length,Math.max(1,Math.floor(o.pointLimit/slots)));
    const sampled=Array.from({length:count},(_,k)=>{
     const at=set[scatterSampleIndex(k,count,set.length)];
     if(hover.length&&!hoverRows.has(ids[at]))hoverRows.set(ids[at],hover.map(({index,column})=>label(reader.value(ids[at]-1,index),column)));
     return [x[at],y[at],ids[at]];
    });
    pair.samples.push(sampled);
   }
   if((override(i,j)?.type??o.upper)==='density'||(override(j,i)?.type??o.lower)==='density'){
    const bounds=series=>series.reduce(([min,max],v)=>[Math.min(min,v),Math.max(max,v)],[Infinity,-Infinity]);
    const [xmin,xmax]=bounds(x),[ymin,ymax]=bounds(y);
    const bins=12,tiles=Array.from({length:bins},()=>Array(bins).fill(0));
    const place=(value,min,max)=>min===max?0:Math.min(bins-1,Math.floor(bins*((value/2-min/2)/(max/2-min/2))));
    for(let k=0;k<x.length;k++){if(k%2048===0)await checkpoint();tiles[place(y[k],ymin,ymax)][place(x[k],xmin,xmax)]++;}
    const centers=(min,max)=>min===Infinity?[]:Array.from({length:bins},(_,i)=>min*(1-(i+.5)/bins)+max*((i+.5)/bins));
    pair.density={tiles,x:centers(xmin,xmax),y:centers(ymin,ymax)};
   }
  }else if(kind==='mixed'){
   pair.categories=categoryFirst?i:j;pair.plots={};
   const [min,max]=(categoryFirst?y:x).reduce(([lo,hi],value)=>[Math.min(lo,value),Math.max(hi,value)],[Infinity,-Infinity]);
   for(const [side,cell] of [['upper',override(i,j)],['lower',override(j,i)]]){
    pair.plots[side]=[];
    const picked=cell?.type??(side==='upper'?o.mixedUpper:o.mixedLower);
    for(const type of gpmDiagonalTypes(picked).filter(value=>member(GPM_MARGINALS,value)&&value!=='none')){
     const plots=[],style=details(cell);
     const options=isHistogramMarginal(type)&&min<max?{...style,range:{start:min,end:max}}:style;
     for(let level=0;level<levelCount;level++)plots.push(await summary(byLevel[level],levelGroups[level],
      type==='histogram'?null:groupLabels,type,checkpoint,cell?.bins??o.bins,options));
     pair.plots[side].push({type,plots});
    }
   }
  }else pair.table=table;
  pairs.push(pair);work++;await checkpoint();
 }
 assignCorrelationQValues(tested);
 onProgress?.(total,total);
 return {request,result:{variables:variableList,groups:groups.labels,sourceRows:shown,eligibleRows:used,diagonal,rails,pairs,
  hoverLabels:hover.map(({column})=>column.name),hoverRows}};
}
