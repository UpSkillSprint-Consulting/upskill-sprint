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
 checkFields(input,['mode','sizeColumnId','minSize','maxSize','bins','metric','minCount','bandwidth','densityScale','densityRange','levels','contours','overlay','opacity','palette','marginalAppearance',
  'sizeKey','outline','bubbleOpacity','frame','minorGrid'],code);
 const {mode='scatter',sizeColumnId,minSize=5,maxSize=28,bins=null,metric='count',minCount=1,
  bandwidth=null,densityScale='group',densityRange='auto',levels=7,contours='filled',overlay='none',opacity=.8,palette='',marginalAppearance,
  sizeKey,outline='theme',bubbleOpacity=null,frame=false,minorGrid=false}=input;
 if(!FUSION_VIEWS.some(([id])=>id===mode)||!['none','scatter','bubble'].includes(overlay)||
    sizeColumnId!==undefined&&(typeof sizeColumnId!=='string'||!sizeColumnId.trim()||sizeColumnId.length>4096)||
    !sizeColumnId&&(mode==='bubble'||overlay==='bubble'))invalid('Choose a numeric bubble-size column.');
 if(!inRange(minSize,2,60)||!inRange(maxSize,minSize,100))
  invalid('Enter a minimum bubble diameter of 2–60 px and a maximum no larger than 100 px.');
 if(bins!==null&&!integer(bins,6,44)||!['count','percent'].includes(metric)||!integer(minCount,1,1_000_000)||
    bandwidth!==null&&!inRange(bandwidth,.25,4)||!integer(levels,3,12)||!['filled','lines'].includes(contours)||!inRange(opacity,.05,1)||typeof palette!=='string'||palette&&getPalette(palette)?.kind!=='sequential')
  invalid('Choose valid hexbin or density settings.');
 if(!['group','shared'].includes(densityScale)||!['auto','full'].includes(densityRange))invalid('Choose a valid density scale and range.');
 if(!['theme','match','none'].includes(outline)||bubbleOpacity!==null&&!inRange(bubbleOpacity,.05,1)||
    typeof frame!=='boolean'||typeof minorGrid!=='boolean')invalid('Choose a bubble opacity from 0.05 to 1 and a valid outline.');
 const key=normalizeSizeKey(sizeKey);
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
  bandwidth,...(densityScale==='shared'?{densityScale}:{}),...(densityRange==='full'?{densityRange}:{}),levels,contours,overlay,opacity,...(palette?{palette}:{}),...(Object.keys(appearance).length?{marginalAppearance:appearance}:{}),
  ...(key?{sizeKey:key}:{}),...(outline==='theme'?{}:{outline}),...(bubbleOpacity===null?{}:{bubbleOpacity}),
  ...(frame?{frame}:{}),...(minorGrid?{minorGrid}:{})};
}

export const MAX_SIZE_KEY_VALUES=10;
const sizeKeyText=(value,length)=>typeof value==='string'&&value.length<=length&&!/[\u0000-\u001f]/u.test(value);

/** Keeps only the settings that differ from the automatic key, so older projects stay unchanged. */
function normalizeSizeKey(input){
 if(input===undefined)return null;
 checkFields(input,['visible','title','count','values','prefix','suffix','compact','position'],code);
 const {visible=true,title='',count=null,values=null,prefix='',suffix='',compact=false,position='auto'}=input;
 if(typeof visible!=='boolean'||typeof compact!=='boolean'||!['auto','right','top'].includes(position)||
    !sizeKeyText(title,80)||!sizeKeyText(prefix,8)||!sizeKeyText(suffix,8))
  invalid('Use up to 80 characters for the size key title and 8 for a prefix or suffix.');
 if(values!==null&&(!Array.isArray(values)||!values.length||values.length>MAX_SIZE_KEY_VALUES||
    values.some(value=>!Number.isFinite(value)||value<0)))
  invalid('Enter 1 to '+MAX_SIZE_KEY_VALUES+' size key values of zero or more.');
 if(count!==null&&!integer(count,1,MAX_SIZE_KEY_VALUES))invalid('Enter 1 to '+MAX_SIZE_KEY_VALUES+' size categories.');
 const key={...(visible?{}:{visible}),...(title.trim()?{title:title.trim()}:{}),
  ...(count===null?{}:{count}),...(values?{values:[...new Set(values)].sort((a,b)=>a-b)}:{}),...(prefix?{prefix}:{}),...(suffix?{suffix}:{}),
  ...(compact?{compact}:{}),...(position==='auto'?{}:{position})};
 return Object.keys(key).length?key:null;
}

/** Reads "50k, 100k, $150,": numbers separated by commas, semicolons or spaces, with k, M or B. */
export function parseSizeValues(input){
 const parts=input.split(/[,;\s]+/u).filter(Boolean);
 if(!parts.length)return null;
 return parts.map(part=>{
  const match=/^[^\d.+-]*(\d+\.?\d*|\.\d+)([kmb])?[^\da-z.]*$/iu.exec(part);
  // "50,000" splits into 50 and 000.
  if(!match||/^0\d+$/.test(match[1]))
   invalid('Enter size key values such as 50k, 100k, 150k. Write 50000 without a thousands separator.');
  return Number(match[1])*({k:1e3,m:1e6,b:1e9}[match[2]?.toLowerCase()]??1);
 });
}

export function formatBubbleSize(value,{prefix='',suffix='',compact=false}={}){
 const [unit,letter]=compact?[[1e9,'B'],[1e6,'M'],[1e3,'k']].find(([size])=>value>=size)??[1,'']:[1,''];
 const scaled=Number((value/unit).toPrecision(6));
 const digits=scaled&&(scaled<1e-3||scaled>=1e15)?String(scaled):scaled.toLocaleString('en-US',{maximumFractionDigits:6});
 return prefix+digits+letter+suffix;
}

const STEPS=[1,1.2,1.5,1.75,2,2.5,3,3.5,4,4.5,5,6,7,7.5,8,9];

/** Evenly spaced round values up to the largest measurement: 50, 100, 150 and so on. `requested` sets how many. */
export function niceSizeValues(max,requested=null){
 if(!max)return [0];
 const rough=max/(requested??4),power=10**Math.floor(Math.log10(rough));
 const step=(requested?STEPS.findLast(size=>size*power<=rough*(1+1e-9))??1:
  [1,2,2.5,5,10].find(size=>size*power>=rough*(1-1e-9)))*power;
 const count=requested??Math.floor(max/step*(1+1e-9));
 return Array.from({length:count},(_,index)=>Number(((index+1)*step).toPrecision(12)));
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
