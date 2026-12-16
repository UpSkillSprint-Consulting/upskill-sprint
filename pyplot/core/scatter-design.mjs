import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {checkFields} from './validation-policy.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

export const SCATTER_MODES=['markers','lines','lines+markers'];
export const SCATTER_SYMBOLS=['circle','square','diamond','cross','x','triangle-up','triangle-down'];
export const MARGINAL_TYPES=['histogram','box','normal'];
export const defaultScatterStyle=()=>({mode:'markers',symbol:'circle',markerColor:null,opacity:1,lineColor:null,lineWidth:null,dash:'solid'});
export const isScatterCategory=column=>['text','boolean'].includes(column.type)||
  column.roles.some(role=>['nominal','ordinal','group','subgroup'].includes(role));

export function normalizeScatterStyle(style){
 const defaults=defaultScatterStyle();
 checkFields(style,Object.keys(defaults),'INVALID_RESULT_CONFIGURATION');
 const {mode,symbol,markerColor,opacity,lineColor,lineWidth,dash}=style;
 const color=value=>value===null||typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value);
 if(!SCATTER_MODES.includes(mode)||!SCATTER_SYMBOLS.includes(symbol)||!Number.isFinite(opacity)||opacity<.05||opacity>1||
    !color(markerColor)||!color(lineColor)||lineWidth!==null&&(!Number.isFinite(lineWidth)||lineWidth<.5||lineWidth>12)||
    !GUIDE_DASHES.includes(dash)){
  throw new DataError('INVALID_RESULT_CONFIGURATION','Enter valid scatterplot line and marker settings.');
 }
 return Object.keys(defaults).some(key=>style[key]!==defaults[key])?{...style}:null;
}

export async function groupScatterRows(dataset,columnId,indices,checkpoint){
 const column=dataset.columns.findIndex(column=>column.id===columnId&&isScatterCategory(column));
 if(column<0)throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose a category column from this worksheet.');
 const reader=datasetReader(dataset),values=new Map(),labels=[],membership=new Uint8Array(indices.length);
 for(let index=0;index<indices.length;index++){
  const raw=reader.value(indices[index],column),key=raw===''?null:raw;
  if(!values.has(key)){
   if(labels.length===12)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Choose a column with at most 12 categories among eligible pairs.');
   values.set(key,labels.length);
   labels.push(key===null?'(Missing category)':String(key).slice(0,120));
  }
  membership[index]=values.get(key);
  if(index%2048===2047)await checkpoint('scan');
 }
 return {labels,membership};
}
