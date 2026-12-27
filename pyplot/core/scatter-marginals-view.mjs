import {isBoxMarginal,isHistogramMarginal,MARGINAL_CHOICES,MARGINAL_DISTRIBUTIONS,MAX_MARGINAL_BINS} from './scatter-marginal-options.mjs';

const types=[['','None'],...MARGINAL_CHOICES];
const quartiles=[['linear','Linear interpolation (Type 7)'],['inclusive','Median of halves, include the median'],
 ['exclusive','Median of halves, exclude the median']];

export function createScatterMarginalsView(document,field,category,{title='Marginal plots',prefix='',labelPrefix=''}={}){
 const panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent=title;panel.append(summary);
 const sides={};
 for(const [side,label,axis] of [['top','Top','X'],['right','Right','Y']]){
  const group=document.createElement('fieldset'),legend=document.createElement('legend');
  group.className='pp-marginal-axis-settings';
  legend.textContent=label+' ('+axis+')';
  group.append(legend);panel.append(group);
  const input=(title,key,type,options)=>field(labelPrefix+label+' '+title,prefix+side+key,type,options,group);
  const choice=input('marginal ('+axis+')','Marginal','',types);
  const grouping=input('marginal grouping','Grouping','',[['pooled','All usable pairs'],['grouped','By scatter category']]);
  const distribution=input('fitted distribution','Distribution','',MARGINAL_DISTRIBUTIONS);
  const bins=input('histogram bins','Bins','number');
  Object.assign(bins,{min:1,max:MAX_MARGINAL_BINS,step:1,placeholder:'Automatic'});
  const start=input('bin start','BinStart','number'),end=input('bin end','BinEnd','number'),width=input('bin width','BinWidth','number');
  for(const control of [start,end,width])control.step='any';
  start.placeholder=end.placeholder='Use data range';
  width.placeholder='Optional with start and end';
  const smoothing=input('bandwidth multiplier','Smoothing','number');
  Object.assign(smoothing,{min:.25,max:4,step:'any',placeholder:'Auto'});
  const scale=input('histogram scale','Scale','',[['count','Count'],['density','Density']]);
  const cumulative=input('cumulative histogram','Cumulative','checkbox');
  const method=input('box quartile method','Quartiles','',quartiles);
  const showOutliers=input('show outliers','Outliers','checkbox'),
    showPoints=input('show observations','Points','checkbox');
  function enabled(control,value){control.disabled=control.parentElement.hidden=!value;}
  const sync=()=>{
   const histogram=isHistogramMarginal(choice.value);
   grouping.options[1].disabled=!category.value;
   if(!category.value)grouping.value='pooled';
   enabled(grouping,Boolean(choice.value));
   enabled(distribution,choice.value==='distribution');
   enabled(smoothing,['kde','violin','raincloud','histogram-kde'].includes(choice.value));
   for(const control of [start,end,width,scale,cumulative])enabled(control,histogram);
   enabled(bins,histogram&&width.value==='');
   for(const control of [method,showOutliers])enabled(control,isBoxMarginal(choice.value));
   enabled(showPoints,choice.value==='box');
  };
  choice.addEventListener('change',sync);
  category.addEventListener('change',sync);
  width.addEventListener('input',sync);
  sides[side]={choice,grouping,distribution,bins,start,end,width,smoothing,scale,cumulative,method,showOutliers,showPoints,sync};
 }
 return {
  panel,
  load(scatter,options={}){
   panel.hidden=!scatter;
   for(const [side,{choice,grouping,distribution,bins,start,end,width,smoothing,scale,cumulative,method,showOutliers,showPoints,sync}] of Object.entries(sides)){
    const details=options.marginalDetails?.[side];
    choice.value=options.marginals?.[side]?options.marginalTypes?.[side]??'histogram':'';
    grouping.value=details?.grouped?'grouped':'pooled';
    distribution.value=details?.distribution??'logistic';
    bins.value=options.marginalBins?.[side]??'';
    start.value=details?.range?.start??'';end.value=details?.range?.end??'';width.value=details?.range?.width??'';
    smoothing.value=details?.smoothing??'';
    scale.value=details?.scale??'count';cumulative.checked=details?.cumulative??false;
    method.value=details?.quartiles??'linear';
    showOutliers.checked=details?.showOutliers??false;showPoints.checked=details?.showPoints??false;
    sync();
   }
  },
  capture(){
   const marginals={},marginalTypes={},marginalBins={},marginalDetails={};
   for(const [side,{choice,grouping,distribution,bins,start,end,width,smoothing,scale,cumulative,method,showOutliers,showPoints}] of Object.entries(sides)){
    const type=choice.value;
    marginals[side]=Boolean(type);
    if(!type)continue;
    marginalTypes[side]=type;
    const shared=grouping.value==='grouped'&&category.value?{grouped:true}:{};
    if(!smoothing.disabled&&smoothing.value!=='')shared.smoothing=smoothing.valueAsNumber;
    if(isBoxMarginal(type)){
     marginalDetails[side]={...shared,quartiles:method.value,showOutliers:showOutliers.checked,showPoints:showPoints.checked};
    }else if(isHistogramMarginal(type)){
     if(!bins.disabled&&bins.value!=='')marginalBins[side]=bins.valueAsNumber;
     const hasRange=[start,end,width].some(control=>control.value!=='');
     marginalDetails[side]={...shared,...(type==='distribution'?{distribution:distribution.value}:{}),scale:scale.value,cumulative:cumulative.checked,
      ...(hasRange?{range:{start:start.valueAsNumber,end:end.valueAsNumber,
       ...(width.value===''?{}:{width:width.valueAsNumber})}}:{})};
    }else if(Object.keys(shared).length)marginalDetails[side]=shared;
   }
   return {marginals,marginalTypes,marginalBins,marginalDetails};
  },
 };
}
