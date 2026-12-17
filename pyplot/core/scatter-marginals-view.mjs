import {isBoxMarginal,isHistogramMarginal,MARGINAL_CHOICES,MARGINAL_DISTRIBUTIONS,MAX_MARGINAL_BINS} from './scatter-marginal-options.mjs';

const types=[['','None'],...MARGINAL_CHOICES];
const quartiles=[['linear','Linear interpolation (Type 7)'],['inclusive','Median of halves, include the median'],
 ['exclusive','Median of halves, exclude the median']];

export function createScatterMarginalsView(document,field,category){
 const panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Marginal plots';panel.append(summary);
 const sides={};
 for(const [side,label,axis] of [['top','Top','X'],['right','Right','Y']]){
  const input=(title,key,type,options)=>field(label+' '+title,side+key,type,options,panel);
  const choice=input('marginal ('+axis+')','Marginal','',types);
  const grouping=input('marginal grouping','Grouping','',[['pooled','All eligible pairs'],['grouped','By scatter category']]);
  const distribution=input('fitted distribution','Distribution','',MARGINAL_DISTRIBUTIONS);
  const bins=input('histogram bins','Bins','number');
  Object.assign(bins,{min:1,max:MAX_MARGINAL_BINS,step:1,placeholder:'Automatic'});
  const start=input('bin start','BinStart','number'),end=input('bin end','BinEnd','number'),width=input('bin width','BinWidth','number');
  for(const control of [start,end,width])control.step='any';
  start.placeholder=end.placeholder='Use data range';
  width.placeholder='Optional with start and end';
  const scale=input('histogram scale','Scale','',[['count','Count'],['density','Density']]);
  const cumulative=input('cumulative histogram','Cumulative','checkbox');
  const method=input('box quartile method','Quartiles','',quartiles);
  const showOutliers=input('show outliers','Outliers','checkbox'),
    showPoints=input('show observations','Points','checkbox'),showMean=input('show mean','Mean','checkbox');
  function enabled(control,value){control.disabled=control.parentElement.hidden=!value;}
  const sync=()=>{
   const histogram=isHistogramMarginal(choice.value);
   grouping.options[1].disabled=!category.value;
   if(!category.value)grouping.value='pooled';
   enabled(grouping,Boolean(choice.value));
   enabled(distribution,choice.value==='distribution');
   for(const control of [start,end,width,scale,cumulative])enabled(control,histogram);
   enabled(bins,histogram&&width.value==='');
   for(const control of [method,showOutliers,showMean])enabled(control,isBoxMarginal(choice.value));
   enabled(showPoints,choice.value==='box');
  };
  choice.addEventListener('change',sync);
  category.addEventListener('change',sync);
  width.addEventListener('input',sync);
  sides[side]={choice,grouping,distribution,bins,start,end,width,scale,cumulative,method,showOutliers,showPoints,showMean,sync};
 }
 return {
  panel,
  load(scatter,options={}){
   panel.hidden=!scatter;
   for(const [side,{choice,grouping,distribution,bins,start,end,width,scale,cumulative,method,showOutliers,showPoints,showMean,sync}] of Object.entries(sides)){
    const details=options.marginalDetails?.[side];
    choice.value=options.marginals?.[side]?options.marginalTypes?.[side]??'histogram':'';
    grouping.value=details?.grouped?'grouped':'pooled';
    distribution.value=details?.distribution??'logistic';
    bins.value=options.marginalBins?.[side]??'';
    start.value=details?.range?.start??'';end.value=details?.range?.end??'';width.value=details?.range?.width??'';
    scale.value=details?.scale??'count';cumulative.checked=details?.cumulative??false;
    method.value=details?.quartiles??'linear';
    showOutliers.checked=details?.showOutliers??false;showPoints.checked=details?.showPoints??false;
    showMean.checked=details?.showMean??false;
    sync();
   }
  },
  capture(){
   const marginals={},marginalTypes={},marginalBins={},marginalDetails={};
   for(const [side,{choice,grouping,distribution,bins,start,end,width,scale,cumulative,method,showOutliers,showPoints,showMean}] of Object.entries(sides)){
    const type=choice.value;
    marginals[side]=Boolean(type);
    if(!type)continue;
    marginalTypes[side]=type;
    const shared=grouping.value==='grouped'&&category.value?{grouped:true}:{};
    if(isBoxMarginal(type)){
     marginalDetails[side]={...shared,quartiles:method.value,showOutliers:showOutliers.checked,showPoints:showPoints.checked,showMean:showMean.checked};
    }else if(isHistogramMarginal(type)){
     if(!bins.disabled&&bins.value!=='')marginalBins[side]=bins.valueAsNumber;
     const hasRange=[start,end,width].some(control=>control.value!=='');
     marginalDetails[side]={...shared,...(type==='distribution'?{distribution:distribution.value}:{}),scale:scale.value,cumulative:cumulative.checked,
      ...(hasRange?{range:{start:start.valueAsNumber,end:end.valueAsNumber,
       ...(width.value===''?{}:{width:width.valueAsNumber})}}:{})};
    }else if(shared.grouped)marginalDetails[side]=shared;
   }
   return {marginals,marginalTypes,marginalBins,marginalDetails};
  },
 };
}
