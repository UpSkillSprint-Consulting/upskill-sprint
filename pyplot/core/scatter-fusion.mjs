import {getPalette} from './theme-catalog.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {datasetReader} from './dataset.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';

export const FUSION_NAME='Scatter & Bubble Fusion';
export const FUSION_TYPE='scatter-bubble-fusion';
export const FUSION_VIEWS=[['scatter','Scatter'],['bubble','Bubble'],['hexbin','Hexbin'],['density','2D density']];
const code='INVALID_STATISTICAL_REQUEST';
const invalid=message=>{throw new DataError(code,message);};
const inRange=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const integer=(n,min,max)=>Number.isInteger(n)&&inRange(n,min,max);

export function normalizeFusion(input){
 checkFields(input,['mode','sizeColumnId','minSize','maxSize','bins','metric','minCount','bandwidth','densityScale','densityRange','levels','contours','overlay','opacity','palette','marginalAppearance'],code);
 const {mode='scatter',sizeColumnId,minSize=5,maxSize=28,bins=null,metric='count',minCount=1,
  bandwidth=null,densityScale='group',densityRange='auto',levels=7,contours='filled',overlay='none',opacity=.8,palette='',marginalAppearance}=input;
 if(!FUSION_VIEWS.some(([id])=>id===mode)||!['none','scatter','bubble'].includes(overlay)||
    sizeColumnId!==undefined&&(typeof sizeColumnId!=='string'||!sizeColumnId.trim()||sizeColumnId.length>4096)||
    !sizeColumnId&&(mode==='bubble'||overlay==='bubble'))invalid('Choose a numeric bubble-size column.');
 if(!inRange(minSize,2,60)||!inRange(maxSize,minSize,100))
  invalid('Enter a minimum bubble diameter of 2–60 px and a maximum no larger than 100 px.');
 if(bins!==null&&!integer(bins,6,44)||!['count','percent'].includes(metric)||!integer(minCount,1,1_000_000)||
    bandwidth!==null&&!inRange(bandwidth,.25,4)||!integer(levels,3,12)||!['filled','lines'].includes(contours)||!inRange(opacity,.05,1)||typeof palette!=='string'||palette&&getPalette(palette)?.kind!=='sequential')
  invalid('Choose valid hexbin or density settings.');
 if(!['group','shared'].includes(densityScale)||!['auto','full'].includes(densityRange))invalid('Choose a valid density scale and range.');
 const appearance={};
 if(marginalAppearance!==undefined){
  checkFields(marginalAppearance,['top','right','outerTop','outerRight'],code);
  for(const [key,entry] of Object.entries(marginalAppearance)){
   checkFields(entry,['color','opacity','width'],code);
   if(entry.color!==undefined&&(typeof entry.color!=='string'||!/^#[0-9a-f]{6}$/i.test(entry.color))||
      entry.opacity!==undefined&&!inRange(entry.opacity,.05,1)||entry.width!==undefined&&!inRange(entry.width,.5,8))
    invalid('Choose a hex color, opacity from 0.05 to 1, and line width from 0.5 to 8 for each marginal.');
   if(Object.keys(entry).length)appearance[key]={...entry};
  }
 }
 return {mode,...(sizeColumnId?{sizeColumnId}:{}),minSize,maxSize,bins,metric,minCount,
  bandwidth,...(densityScale==='shared'?{densityScale}:{}),...(densityRange==='full'?{densityRange}:{}),levels,contours,overlay,opacity,...(palette?{palette}:{}),...(Object.keys(appearance).length?{marginalAppearance:appearance}:{})};
}

export const fusionAggregate=fusion=>['hexbin','density'].includes(fusion?.mode);
export const fusionHasObservations=fusion=>!fusionAggregate(fusion)||fusion.overlay!=='none';
export const fusionHasBubbles=fusion=>fusion?.mode==='bubble'||fusionAggregate(fusion)&&fusion.overlay==='bubble';

export async function fusionSizes(dataset,columnId,alignment,checkpoint){
 const index=dataset.columns.findIndex(column=>column.id===columnId&&isScatterMeasurement(column));
 if(index<0)invalid('Choose a numeric bubble-size column from this worksheet revision.');
 const reader=datasetReader(dataset),column=dataset.columns[index];
 const validate=createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
 const values=new Float64Array(alignment.x.length);
 let max=0,excluded=0;
 for(let i=0;i<values.length;i++){
  if(i%2048===0)await checkpoint('scan');
  const raw=reader.value(alignment.sourceIndices[i],index);
  if(!Number.isFinite(raw)||raw<0||validate(raw).state!=='valid'){values[i]=NaN;excluded++;continue;}
  values[i]=raw;max=Math.max(max,raw);
 }
 return {values,max,excluded,label:column.name+(column.unit?' ('+column.unit+')':'')};
}

export function bubbleDiameter(value,sizes,{minSize,maxSize}){
 return Math.sqrt(minSize**2+(maxSize**2-minSize**2)*(sizes.max?value/sizes.max:0));
}
