import {DataError} from './data-error.mjs';
import {normalizeStatisticalRequest} from './statistical-computation.mjs';
import {isScatterCategory,isScatterMeasurement,scatterSampleIndex} from './scatter-design.mjs';
import {marginalMeasure} from './scatter-marginal-options.mjs';
import {trendlineName} from './scatter-smooth-fit.mjs';
export {SCATTER_SVG_LIMIT} from './scatter-design.mjs';

export const SCATTERPLOT='scatterplot';
export const SCATTER_POINT_LIMIT=100_000;
export const usesScatterDesign=request=>Boolean(request.options.categoryColumnId||request.options.marginalTypes||
 request.options.marginalBins||request.options.marginalDetails||request.options.linearFit||request.options.smoothFit||
 request.options.errors||request.options.hover);

export function measurementColumns(dataset){
 return dataset.columns.filter(isScatterMeasurement);
}

export function normalizeScatterRequest(input){
 const request=normalizeStatisticalRequest(input);
 if(request.method!=='paired-alignment')throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot requires a paired measurement request.');
 return request;
}

export function scatterRequest(dataset,xColumnId,yColumnId){
 return normalizeScatterRequest({schemaVersion:1,method:'paired-alignment',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,xColumnId,yColumnId}});
}

export function validateScatterSource(request,dataset){
 const {datasetId,version,datasetSchemaVersion,xColumnId,yColumnId}=request.source;
 const columns=measurementColumns(dataset);
 const errorIds=Object.values(request.options.errors??{}).flatMap(({plus,minus})=>minus===null?[plus]:[plus,minus]);
 if(dataset.id!==datasetId||dataset.version!==version||dataset.schemaVersion!==datasetSchemaVersion||
    (request.selection&&request.selection.end>dataset.rowCount)||
    ![xColumnId,yColumnId,...errorIds].every(id=>columns.some(column=>column.id===id))||
    request.options.hover?.columnId&&!dataset.columns.some(column=>column.id===request.options.hover.columnId)||
    request.options.categoryColumnId&&!dataset.columns.some(column=>column.id===request.options.categoryColumnId&&isScatterCategory(column))){
  throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot measurements are unavailable on this source revision.');
 }
 return columns;
}

export async function computeScatter(api,request,options){
 const {datasetId,version}=request.source;
 const dataset=await api.metadata({datasetId,version});
 const columns=validateScatterSource(request,dataset);
 const result=await api.statisticalComputation(request,options);
 if(JSON.stringify(result.request)!==JSON.stringify(request))
  throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot returned a different measurement request.');
 const {xColumnId,yColumnId}=request.source;
 return {...result,columns,worksheetColumns:dataset.columns,categoryColumns:dataset.columns.filter(isScatterCategory),
  xColumn:columns.find(column=>column.id===xColumnId),yColumn:columns.find(column=>column.id===yColumnId)};
}

export const scatterLabel=column=>column.name+(column.unit?' ('+column.unit+')':'');

export function sampleScatter(x,y,limit){
 if(x.length<=limit)return {x,y};
 const xs=new Float64Array(limit),ys=new Float64Array(limit);
 for(let index=0;index<limit;index++){
  const source=scatterSampleIndex(index,limit,x.length);
  xs[index]=x[source];ys[index]=y[source];
 }
 return {x:xs,y:ys};
}

export function fillScatterColumns(document,select,columns,value){
 const Option=document.defaultView.Option;
 select.replaceChildren(new Option('Choose a measurement',''),...columns.map(column=>new Option(scatterLabel(column),column.id)));
 if(value&&columns.some(column=>column.id===value))select.value=value;
}

export function renderScatterDetails(document,data,host){
 const {total,included,excluded}=data.observations;
 const {sourceIndices,x,y}=data.result.alignment;
 const append=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 append(host,'p',included.toLocaleString()+' eligible pairs of '+total.toLocaleString()+' source rows.');
 const reasons=[['Missing','missing'],['Invalid','invalid'],['Censored','censored'],['Unresolved','unresolved'],['Compatible text','compatibleText']];
 const exclusions=append(host,'table','');
 append(exclusions,'caption','Excluded observations');
 const body=append(exclusions,'tbody','');
 for(const [label,key] of reasons){
  const row=append(body,'tr','');
  append(row,'th',label).scope='row';
  append(row,'td',String(excluded[key]));
 }
 if(data.result.categories?.labels.length){
  const counts=new Uint32Array(data.result.categories.labels.length);
  for(const group of data.result.categories.membership)counts[group]++;
  const list=append(host,'ul','');list.setAttribute('aria-label','Scatterplot categories');
  data.result.categories.labels.forEach((label,index)=>append(list,'li',label+': '+counts[index]+' eligible pairs'));
 }
 if(data.result.fits?.length){
  const list=append(host,'ul','');list.setAttribute('aria-label',data.result.fits[0].method?'Smoothed trendlines':'Linear fits');
  const number=value=>Number(value.toPrecision(6)).toString();
  for(const fit of data.result.fits){
   let description=fit.reason;
   if(fit.ok){
    if(fit.method){
     const setting=fit.method==='lowess'?' with a '+number(fit.span*100)+'% span':' with a '+fit.window+'-pair window';
     description=trendlineName(fit.method)+setting+'. '+fit.x.length+' curve points shown'+(fit.sampled?' at sampled X positions.':'.');
    }else{
     description='y = '+number(fit.slope)+' × x '+(fit.intercept<0?'− ':'+ ')+number(Math.abs(fit.intercept))+
      '. R² '+(fit.rSquared===null?'undefined':number(fit.rSquared))+'.';
    }
   }
   append(list,'li',fit.label+': '+description+' '+fit.n+' pairs.');
  }
 }
 for(const [axis,errors] of Object.entries(data.result.errors??{})){
  append(host,'p',axis.toUpperCase()+' error bars: '+(included-errors.missing)+' pairs with '+
   (errors.symmetric?'symmetric':'asymmetric')+' errors. '+errors.missing+' missing or negative errors omitted.');
 }
 for(const [side,axis] of [['top','X'],['right','Y']]){
  const histogram=data.result.marginals?.[side];
  if(!histogram)continue;
  const position=side==='top'?'Top':'Right';
  if(histogram.box){
   const {q1,median,q3,lowerWhisker,upperWhisker,below,above,quartiles,outliers,points,mean}=histogram.box;
   append(host,'p',position+' box plot ('+axis+'): median '+median+', quartiles '+q1+' and '+q3+
    ', whiskers '+lowerWhisker+' and '+upperWhisker+', '+(below+above)+' outliers.');
   if(quartiles)append(host,'p',position+' box quartile method: '+quartiles+' median of halves.');
   if(outliers)append(host,'p',position+' box outlier marks: '+outliers.length+' of '+(below+above)+'.');
   if(points)append(host,'p',position+' box observation marks: '+points.length+' of '+included+'.');
   if(mean!==undefined)append(host,'p',position+' box mean: '+(mean??'unavailable')+'.');
   continue;
  }
  const label=position+(histogram.type==='box'?' box plot':histogram.type==='normal'?' histogram with normal fit':' histogram')+' ('+axis+')';
  if(histogram.scope)append(host,'p',position+' histogram range: '+histogram.scope.included+' pairs inside, '+
    histogram.scope.excluded+' outside.');
  if(!histogram.bins.length){
   append(host,'p',label+(histogram.scope?': no eligible pairs in this range.':': no eligible pairs.'));continue;
  }
  if(histogram.unavailable)append(host,'p',position+' density is unavailable for '+histogram.unavailable+
   ' bins with zero width or an unrepresentable density.');
  if(histogram.type==='normal'){
   const fit=histogram.fit;
   append(host,'p',fit?'Normal fit on '+axis+': mean '+fit.mean+', sample standard deviation '+fit.deviation+'.':
    'Normal fit unavailable on '+axis+'. A finite, nonzero sample standard deviation and bin width are required.');
  }
  const table=append(host,'table','');
  append(table,'caption',label);
  const heading=append(append(table,'thead',''),'tr','');
  const columns=['Lower bound','Upper bound','Count'];
  if(histogram.mode)columns.push(marginalMeasure(histogram.mode));
  for(const name of columns)append(heading,'th',name).scope='col';
  const rows=append(table,'tbody','');
  for(const {lower,upper,count,height} of histogram.bins){
   const row=append(rows,'tr','');
   for(const value of [lower,upper,count])append(row,'td',String(value));
   if(histogram.mode)append(row,'td',height===null?'Unavailable':String(height));
  }
 }
 if(!included)return;
 const pairs=append(host,'table','');
 append(pairs,'caption',included>25?'First 25 eligible pairs':'Eligible pairs');
 const headings=append(append(pairs,'thead',''),'tr','');
 const hover=data.result.hover;
 for(const label of ['Source row',scatterLabel(data.xColumn),scatterLabel(data.yColumn),...(hover?.name?[hover.name]:[])])
  append(headings,'th',label).scope='col';
 const rows=append(pairs,'tbody','');
 for(let i=0;i<Math.min(25,included);i++){
  const row=append(rows,'tr','');
  for(const value of [sourceIndices[i]+1,x[i],y[i]])append(row,'td',String(value));
  if(hover?.name)append(row,'td',hover.tableValues[i]);
 }
}
