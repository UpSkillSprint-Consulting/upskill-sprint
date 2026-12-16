import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const MAX_MARGINAL_BINS=80;
export const marginalMeasure=mode=>({
 density:'Density','cumulative-count':'Cumulative count','cumulative-proportion':'Cumulative proportion',
})[mode]??'Count';
const code='INVALID_STATISTICAL_REQUEST';
const invalid=message=>{throw new DataError(code,message);};

export function marginalEdges(start,end,width,count){
 const edges=[start];
 if(width!==undefined){
  const span=end-start;
  const ratio=Number.isFinite(span)?span/width:end/width-start/width;
  const rounded=Math.round(ratio);
  const exactCount=Number.isFinite(ratio)&&rounded>0&&Math.abs(ratio-rounded)<=4*Number.EPSILON*ratio?rounded:Infinity;
  for(let index=1;index<=MAX_MARGINAL_BINS;index++){
   if(index===exactCount)break;
   const offset=index*width;
   // Add on a shared scale if offset overflows before cancellation by start.
   const next=Number.isFinite(offset)?start+offset:(start/index+width)*index;
   if(next>=end)break;
   if(next<=edges.at(-1))invalid('Bin width is too small for this histogram range.');
   if(index===MAX_MARGINAL_BINS)invalid('Choose a bin width that makes at most 80 bins.');
   edges.push(next);
  }
 }else{
  for(let index=1;index<count;index++){
   const fraction=index/count;
   const next=start<0&&end>0?start*(1-fraction)+end*fraction:start+(end-start)*fraction;
   if(next>edges.at(-1)&&next<end)edges.push(next);
  }
 }
 return [...edges,end];
}

export function normalizeMarginalDetails(input,marginals,types,bins){
 checkFields(input,['top','right'],code);
 const result={};
 for(const side of ['top','right']){
  if(!Object.hasOwn(input,side))continue;
  if(!marginals[side])invalid('Enable a marginal plot before setting its options.');
  const value=input[side],details={};
  if(types[side]==='box'){
   checkFields(value,['quartiles','showOutliers','showPoints','showMean'],code);
   const {quartiles='linear'}=value;
   if(!['linear','inclusive','exclusive'].includes(quartiles))invalid('Choose a supported box-plot quartile method.');
   if(quartiles!=='linear')details.quartiles=quartiles;
   for(const key of ['showOutliers','showPoints','showMean']){
    if(Object.hasOwn(value,key)&&typeof value[key]!=='boolean')invalid('Choose which box-plot marks to show.');
    if(value[key])details[key]=true;
   }
  }else{
   checkFields(value,['range','scale','cumulative'],code);
   const {scale='count',cumulative=false}=value;
   if(!['count','density'].includes(scale)||typeof cumulative!=='boolean')invalid('Choose a supported histogram display.');
   if(scale!=='count')details.scale=scale;
   if(cumulative)details.cumulative=true;
   if(Object.hasOwn(value,'range')){
    const range=value.range;
    checkFields(range,['start','end','width'],code);
    const {start,end,width}=range;
    if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)invalid('Enter a histogram bin start below its bin end.');
    if(Object.hasOwn(range,'width')){
     if(!Number.isFinite(width)||width<=0||Object.hasOwn(bins,side))invalid('Use a positive bin width or a fixed bin count.');
     marginalEdges(start,end,width);
    }
    details.range={start,end,...(width===undefined?{}:{width})};
   }
  }
  if(Object.keys(details).length)result[side]=details;
 }
 return result;
}
