import {DataError} from './data-error.mjs';
import {normalizeStatisticalRequest} from './statistical-computation.mjs';
import {isScatterCategory,isScatterDate,isScatterMeasurement,scatterSampleIndex} from './scatter-design.mjs';
import {MARGINAL_CHOICES,marginalMeasure} from './scatter-marginal-options.mjs';
import {trendlineName} from './scatter-smooth-fit.mjs';
import {formatScatterX} from './scatter-axes.mjs';
import {hoverColumnIds} from './scatter-hover.mjs';
export {SCATTER_SVG_LIMIT} from './scatter-design.mjs';

import {FUSION_NAME} from './scatter-fusion.mjs';

export const SCATTERPLOT='scatterplot';
export const scatterPlotName=options=>options?.fusion?FUSION_NAME:options?.quantileRegression?'Quantile Regression Plot':options?.regression?.dashboard==='residual360'?'Residual360':options?.regression?'Simple Linear Regression':options?.scatterTrio?'ScatterPlot Trio':options?.marginalPlot?'Marginal Plot':'Scatterplot';
export const hasMarginalLayers=options=>Boolean(options?.marginalPlot||options?.scatterTrio||options?.fusion);
export const SCATTER_POINT_LIMIT=100_000;
export const usesScatterDesign=request=>Boolean(request.options.fusion||request.options.categoryColumnId||request.options.marginalTypes||
 request.options.marginalBins||request.options.marginalDetails||request.options.linearFit||request.options.smoothFit||
 request.options.errors||request.options.hover||request.options.dateX||request.options.secondaryYColumnId||request.options.animation);

export function measurementColumns(dataset){
 return dataset.columns.filter(isScatterMeasurement);
}

export function horizontalMeasurements(dataset){
 return dataset.columns.filter(column=>isScatterMeasurement(column)||isScatterDate(column));
}

export function normalizeScatterRequest(input){
 const request=normalizeStatisticalRequest(input);
 if(request.method!=='paired-alignment')throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot requires a paired measurement request.');
 return request;
}

export function scatterRequest(dataset,xColumnId,yColumnId,categoryColumnId){
 const dateX=dataset.columns.some(column=>column.id===xColumnId&&isScatterDate(column));
 return normalizeScatterRequest({schemaVersion:1,method:'paired-alignment',methodVersion:1,
  source:{datasetId:dataset.id,version:dataset.version,datasetSchemaVersion:dataset.schemaVersion,xColumnId,yColumnId},
  options:{...(dateX?{dateX:true}:{}),...(categoryColumnId?{categoryColumnId}:{})}});
}

export function validateScatterSource(request,dataset){
 const {datasetId,version,datasetSchemaVersion,xColumnId,yColumnId}=request.source;
 const columns=measurementColumns(dataset);
 const xColumn=dataset.columns.find(column=>column.id===xColumnId);
 const errorIds=Object.values(request.options.errors??{}).flatMap(({plus,minus})=>minus===null?[plus]:[plus,minus]);
 const required=[yColumnId,...errorIds];
 if(request.options.fusion?.sizeColumnId)required.push(request.options.fusion.sizeColumnId);
 if(request.options.secondaryYColumnId)required.push(request.options.secondaryYColumnId);
 if(dataset.id!==datasetId||dataset.version!==version||dataset.schemaVersion!==datasetSchemaVersion||
    (request.selection&&request.selection.end>dataset.rowCount)||
    !xColumn||(request.options.dateX?!isScatterDate(xColumn):!isScatterMeasurement(xColumn))||
    !required.every(id=>columns.some(column=>column.id===id))||
    request.options.animation&&!dataset.columns.some(column=>column.id===request.options.animation.columnId&&isScatterDate(column))||
    hoverColumnIds(request.options.hover).some(id=>!dataset.columns.some(column=>column.id===id))||
    request.options.categoryColumnId&&!dataset.columns.some(column=>column.id===request.options.categoryColumnId&&isScatterCategory(column))){
  throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot measurements are unavailable on this source revision.');
 }
 return columns;
}

export async function computeScatter(api,request,{groupPanels=false,groupFits=[],...options}={}){
 const {datasetId,version}=request.source;
 const dataset=await api.metadata({datasetId,version});
 const columns=validateScatterSource(request,dataset);
 const computation=(groupPanels||['hexbin','density'].includes(request.options.fusion?.mode))&&request.options.categoryColumnId?
  normalizeScatterRequest({...request,options:{...request.options,groupPanels:true,...(groupFits.length?{groupFits}:{})}}):request;
 const result=await api.statisticalComputation(computation,options);
 if(JSON.stringify(result.request)!==JSON.stringify(computation))
  throw new DataError('INVALID_RESULT_CONFIGURATION','The scatterplot returned a different measurement request.');
 const models=result.result.quantileRegression?.models;
 if(models&&!models.some(model=>!model.reason))
  throw new DataError('INVALID_RESULT_CONFIGURATION',models[0].reason);
 const {xColumnId,yColumnId}=request.source;
 return {...result,columns,xColumns:horizontalMeasurements(dataset),worksheetColumns:dataset.columns,
  categoryColumns:dataset.columns.filter(isScatterCategory),xColumn:dataset.columns.find(column=>column.id===xColumnId),
  yColumn:columns.find(column=>column.id===yColumnId),secondaryColumn:columns.find(column=>column.id===request.options.secondaryYColumnId)};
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
 const dateType=data.request?.options?.dateX?data.xColumn.type:null;
 const horizontal=value=>formatScatterX(value,dateType);
 append(host,'p',included.toLocaleString()+' eligible pairs of '+total.toLocaleString()+' source rows.');
 if(data.result.fusion?.sizes){
  const {label,excluded}=data.result.fusion.sizes;
  append(host,'p',label+' sets bubble size. '+excluded+' pairs have missing, invalid, or negative size values. Those pairs still contribute to statistics and marginals.');
 }
 if(data.result.fusion?.aggregate)append(host,'p',data.result.fusion.aggregate.pooled.n.toLocaleString()+' pairs contributed to the full-data aggregate.');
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
 if(data.result.frames){
  const {times,name,primary,secondary}=data.result.frames;
  append(host,'p','Animation using '+name+': '+times.length+' time frames. '+(primary.missing+(secondary?.missing??0))+
   ' eligible pairs have no usable animation time.');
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
 function renderMarginal(histogram,side,axis,section,pairCount){
  const format=side==='top'?horizontal:String;
  const position=side==='top'?'Top':'Right';
  if(histogram.box){
   const {q1,median,q3,lowerWhisker,upperWhisker,below,above,quartiles,outliers,points,mean}=histogram.box;
   append(section,'p',position+' '+(histogram.type==='raincloud'?'raincloud box':'box plot')+' ('+axis+'): median '+format(median)+', quartiles '+format(q1)+' and '+format(q3)+
    ', whiskers '+format(lowerWhisker)+' and '+format(upperWhisker)+', '+(below+above)+' outliers.');
   if(quartiles)append(section,'p',position+' box quartile method: '+quartiles+' median of halves.');
   if(outliers)append(section,'p',position+' box outlier marks: '+outliers.length+' of '+(below+above)+'.');
   if(points)append(section,'p',position+' box observation marks: '+points.length+' of '+pairCount+'.');
   if(mean!==undefined)append(section,'p',position+' box mean: '+(mean===null?'unavailable':format(mean))+'.');
   if(histogram.type==='raincloud')append(section,'p','Raincloud observation marks: '+histogram.marks.length+' of '+pairCount+'.');
   return;
  }
  const typeLabel=MARGINAL_CHOICES.find(([type])=>type===(histogram.type??'histogram'))?.[1]??'Histogram';
  const label=position+' '+typeLabel[0].toLowerCase()+typeLabel.slice(1)+' ('+axis+')';
  if(!histogram.bins){
   const detail=histogram.marks?' · '+histogram.marks.length+' of '+pairCount+' observations shown':
    histogram.curve?' · '+pairCount+' eligible pairs':' · a density curve requires distinct values';
   append(section,'p',label+detail+'.');return;
  }
  if(histogram.scope)append(section,'p',position+' histogram range: '+histogram.scope.included+' pairs inside, '+
    histogram.scope.excluded+' outside.');
  if(!histogram.bins.length){
   append(section,'p',label+(histogram.scope?': no eligible pairs in this range.':': no eligible pairs.'));return;
  }
  if(histogram.unavailable)append(section,'p',position+' density is unavailable for '+histogram.unavailable+
   ' bins with zero width or an unrepresentable density.');
  if(histogram.type==='normal'){
   const fit=histogram.fit;
   append(section,'p',fit?'Normal fit on '+axis+': mean '+format(fit.mean)+', sample standard deviation '+fit.deviation+
    (side==='top'&&dateType?' ms.':'.'):
    'Normal fit unavailable on '+axis+'. A finite, nonzero sample standard deviation and bin width are required.');
  }
  if(['histogram-kde','distribution'].includes(histogram.type))append(section,'p',histogram.fit?
   (histogram.fit.distribution==='kde'?'Kernel density overlay.':'Fitted '+histogram.fit.distribution+' distribution.'):
   'The fitted curve is unavailable for this selection.');
  const table=append(section,'table','');
  append(table,'caption',label);
  const heading=append(append(table,'thead',''),'tr','');
  const columns=['Lower bound','Upper bound','Count'];
  if(histogram.mode)columns.push(marginalMeasure(histogram.mode));
  for(const name of columns)append(heading,'th',name).scope='col';
  const rows=append(table,'tbody','');
  for(const {lower,upper,count,height} of histogram.bins){
   const row=append(rows,'tr','');
   for(const value of [format(lower),format(upper),count])append(row,'td',String(value));
   if(histogram.mode)append(row,'td',height===null?'Unavailable':String(height));
  }
 }
 for(const [index,plots] of [data.result.marginals,data.result.outerMarginals].entries()){
  if(!plots)continue;
  const detailHost=hasMarginalLayers(data.request?.options)?append(host,'section',''):host;
  if(detailHost!==host)append(detailHost,'h4','Marginal layer '+(index+1));
  for(const [side,axis] of [['top','X'],['right','Y']]){
   const marginal=plots[side];
   if(!marginal)continue;
   if(!marginal.groups)renderMarginal(marginal,side,axis,detailHost,included);
   else for(const group of marginal.groups){
    const section=append(detailHost,'section','');
    append(section,'h4',(side==='top'?'Top':'Right')+' marginal · '+group.label+' · '+group.count+' eligible pairs');
    renderMarginal(group.plot,side,axis,section,group.count);
   }
  }
 }
 const secondary=data.result.secondary;
 if(secondary){
  const {alignment,observations}=secondary;
  append(host,'p','Secondary Y ('+scatterLabel(data.secondaryColumn)+'): '+observations.included.toLocaleString()+
   ' eligible pairs of '+observations.total.toLocaleString()+' source rows.');
  if(observations.included){
   const table=append(host,'table','');
   if(observations.included>25)table.dataset.ppCopy='skip';
   append(table,'caption',observations.included>25?'First 25 secondary Y pairs':'Secondary Y pairs');
   const headers=append(append(table,'thead',''),'tr','');
   for(const label of ['Source row',scatterLabel(data.xColumn),scatterLabel(data.secondaryColumn)])append(headers,'th',label).scope='col';
   const rows=append(table,'tbody','');
   for(let index=0;index<Math.min(25,observations.included);index++){
    const row=append(rows,'tr','');
    for(const value of [alignment.sourceIndices[index]+1,horizontal(alignment.x[index]),alignment.y[index]])append(row,'td',String(value));
   }
  }
 }
 if(!included)return;
 const pairs=append(host,'table','');
 // A cut-off list of raw rows does not belong in a copied report.
 if(included>25)pairs.dataset.ppCopy='skip';
 append(pairs,'caption',included>25?'First 25 eligible pairs':'Eligible pairs');
 const headings=append(append(pairs,'thead',''),'tr','');
 const hoverFields=data.result.hover?.fields??[];
 for(const label of ['Source row',scatterLabel(data.xColumn),scatterLabel(data.yColumn),...hoverFields.map(field=>field.name)])
  append(headings,'th',label).scope='col';
 const rows=append(pairs,'tbody','');
 for(let i=0;i<Math.min(25,included);i++){
  const row=append(rows,'tr','');
  for(const value of [sourceIndices[i]+1,horizontal(x[i]),y[i]])append(row,'td',String(value));
  for(const field of hoverFields)append(row,'td',field.tableValues[i]);
 }
}
