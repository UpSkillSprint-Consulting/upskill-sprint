import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {checkFields} from './validation-policy.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {createSha256} from './sha256.mjs';
import {formatHoverValue,hoverColumnLabel} from './scatter-hover.mjs';

export const SCATTER_MODES=['markers','lines','lines+markers'];
export const SCATTER_SYMBOLS=['circle','square','diamond','cross','x','triangle-up','triangle-down'];
export const MARGINAL_TYPES=['histogram','box','normal'];
export const SCATTER_SVG_LIMIT=10_000;
export const SCATTER_DUAL_AXIS_LIMIT=SCATTER_SVG_LIMIT/2;
export const scatterSampleIndex=(index,count,length)=>count===length?index:Math.floor(index*(length-1)/(count-1));
export const defaultScatterStyle=()=>({mode:'markers',symbol:'circle',markerColor:null,opacity:1,lineColor:null,lineWidth:null,
 dash:'solid',connectGaps:false,fillToZero:false,equalScale:false,seriesOrder:null,selection:null});
export const defaultSelectionStyle=()=>({
 selected:{color:null,size:null,opacity:1},unselected:{color:null,size:null,opacity:.25},
});
export const isScatterCategory=column=>['text','boolean'].includes(column.type)||
  column.roles.some(role=>['nominal','ordinal','group','subgroup'].includes(role));
export const isScatterMeasurement=column=>['number','integer'].includes(column.type)&&
  !column.roles.some(role=>['identifier','nominal','ordinal'].includes(role));
export const isScatterDate=column=>['date','datetime'].includes(column.type)&&
  !column.roles.some(role=>['identifier','nominal','ordinal'].includes(role));

export async function projectScatterErrors(dataset,configuration,indices,checkpoint){
 const reader=datasetReader(dataset),result={};
 for(const axis of ['x','y']){
  const selected=configuration[axis];
  if(!selected)continue;
  const lookup=id=>dataset.columns.findIndex(column=>column.id===id&&isScatterMeasurement(column));
  const positive=lookup(selected.plus),negative=selected.minus===null?positive:lookup(selected.minus);
  if(positive<0||negative<0)throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose numeric error columns from this worksheet.');
  const plus=new Float64Array(indices.length),minus=positive===negative?plus:new Float64Array(indices.length);
  let missing=0;
  for(let index=0;index<indices.length;index++){
   const row=indices[index],above=reader.value(row,positive),below=positive===negative?above:reader.value(row,negative);
   if(typeof above==='number'&&above>=0&&typeof below==='number'&&below>=0){
    plus[index]=above;minus[index]=below;
   }else{
    plus[index]=NaN;minus[index]=NaN;missing++;
   }
   if(index%2048===2047)await checkpoint('scan');
  }
  result[axis]={plus,minus,symmetric:positive===negative,missing};
 }
 return result;
}

export async function projectScatterHover(dataset,columnIds,indices,checkpoint,limit=SCATTER_SVG_LIMIT){
 const reader=datasetReader(dataset),count=Math.min(indices.length,limit),fields=[];
 for(const id of columnIds){
  const column=dataset.columns.findIndex(column=>column.id===id);
  if(column<0)throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose tooltip columns from this worksheet.');
  const metadata=dataset.columns[column],values=[],tableValues=[];
  const display=row=>formatHoverValue(reader.value(row,column),metadata);
  for(let index=0;index<count;index++){
   values.push(display(indices[scatterSampleIndex(index,count,indices.length)]));
   if(index%2048===2047)await checkpoint('scan');
  }
  for(let index=0;index<Math.min(25,indices.length);index++)tableValues.push(display(indices[index]));
  fields.push({id,name:hoverColumnLabel(metadata).slice(0,120),values,tableValues});
 }
 return fields;
}

export function normalizeScatterStyle(style){
 const defaults=defaultScatterStyle();
 checkFields(style,Object.keys(defaults),'INVALID_RESULT_CONFIGURATION');
 const full={...defaults,...style};
 const {mode,symbol,markerColor,opacity,lineColor,lineWidth,dash,connectGaps,fillToZero,equalScale,seriesOrder,selection}=full;
 const color=value=>value===null||typeof value==='string'&&/^#[a-f\d]{6}$/i.test(value);
 if(!SCATTER_MODES.includes(mode)||!SCATTER_SYMBOLS.includes(symbol)||!Number.isFinite(opacity)||opacity<.05||opacity>1||
    !color(markerColor)||!color(lineColor)||lineWidth!==null&&(!Number.isFinite(lineWidth)||lineWidth<.5||lineWidth>12)||
    !GUIDE_DASHES.includes(dash)||![connectGaps,fillToZero,equalScale].every(value=>typeof value==='boolean')){
  throw new DataError('INVALID_RESULT_CONFIGURATION','Enter valid scatterplot line and marker settings.');
 }
 if(seriesOrder!==null&&(!Array.isArray(seriesOrder)||seriesOrder.length>24||
    new Set(seriesOrder).size!==seriesOrder.length||[...seriesOrder].some(key=>typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)))){
  throw new DataError('INVALID_RESULT_CONFIGURATION','Choose a valid category layer order.');
 }
 if(selection!==null){
  const code='INVALID_RESULT_CONFIGURATION';
  checkFields(selection,['selected','unselected'],code);
  const styles={};
  for(const key of ['selected','unselected']){
   const marker=selection[key];
   checkFields(marker,['color','size','opacity'],code);
   if(!color(marker.color)||marker.size!==null&&(!Number.isFinite(marker.size)||marker.size<2||marker.size>32)||
      !Number.isFinite(marker.opacity)||marker.opacity<0||marker.opacity>1){
    throw new DataError(code,'Use a hexadecimal point color, a size from 2 to 32, and an opacity from 0 to 1.');
   }
   styles[key]={color:marker.color,size:marker.size,opacity:marker.opacity};
  }
  full.selection=styles;
 }
 full.seriesOrder=seriesOrder?.length?[...seriesOrder]:null;
 return Object.keys(defaults).some(key=>full[key]!==defaults[key])?full:null;
}

export function scatterSeriesOrder(keys,order){
 const known=new Set(keys),preferred=(order??[]).filter(key=>known.has(key)),seen=new Set(preferred);
 return [...preferred,...keys.filter(key=>!seen.has(key))];
}

export function mergeScatterCategories(primary,secondary){
 if(!secondary)return primary;
 const labelsByKey=new Map(primary?.keys.map((key,index)=>[key,primary.labels[index]]));
 secondary.keys.forEach((key,index)=>{if(!labelsByKey.has(key))labelsByKey.set(key,secondary.labels[index]);});
 return {keys:[...labelsByKey.keys()],labels:[...labelsByKey.values()]};
}

export async function groupScatterRows(dataset,columnId,indices,checkpoint){
 const column=dataset.columns.findIndex(column=>column.id===columnId&&isScatterCategory(column));
 if(column<0)throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose a category column from this worksheet.');
 const reader=datasetReader(dataset),values=new Map(),labels=[],keys=[],membership=new Uint8Array(indices.length);
 for(let index=0;index<indices.length;index++){
  const raw=reader.value(indices[index],column),key=raw===''?null:raw;
  if(!values.has(key)){
   if(labels.length===12)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Choose a column with at most 12 categories among eligible pairs.');
   values.set(key,labels.length);
   labels.push(key===null?'(Missing category)':String(key).slice(0,120));
   const digest=createSha256();
   digest.update(new TextEncoder().encode(JSON.stringify([columnId,key])));
   keys.push(digest.hex());
  }
  membership[index]=values.get(key);
  if(index%2048===2047)await checkpoint('scan');
 }
 return {labels,keys,membership};
}
