import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {assignCorrelationQValues,correlationColumns,normalizeCorrelationOptions,pearsonPValue} from './correlation-heatmap.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {pearsonCorrelation} from './profile-paired.mjs';
import {groupScatterRows,isScatterCategory,scatterSampleIndex} from './scatter-design.mjs';
import {formatHoverValue,hoverColumnLabel} from './scatter-hover.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const SCATTER_MATRIX='scatter-matrix';
export const MAX_SCATTER_MATRIX_VARIABLES=12;
export const MATRIX_HISTOGRAM_BINS=64;
export const MATRIX_DENSITY_CELLS=12;
export const MATRIX_POINT_LIMIT=600;
export const MATRIX_HOVER_LIMIT=4;

export function normalizeScatterMatrixOptions(input,firstColumn){
  const {categoryColumnId=null,hoverColumnIds=[],...correlation}=input;
  const options=normalizeCorrelationOptions(correlation,firstColumn);
  if(options.columnIds.length>MAX_SCATTER_MATRIX_VARIABLES||
     categoryColumnId!==null&&(typeof categoryColumnId!=='string'||!categoryColumnId.trim()||categoryColumnId.length>4096||
       options.columnIds.includes(categoryColumnId))){
    throw new DataError('INVALID_STATISTICAL_REQUEST','Choose 2 to 12 numeric variables and an optional separate category column.');
  }
  if(!Array.isArray(hoverColumnIds)||hoverColumnIds.length>MATRIX_HOVER_LIMIT||
     new Set(hoverColumnIds).size!==hoverColumnIds.length||Array.from(hoverColumnIds).some(id=>typeof id!=='string'||!id.trim()||id.length>4096)){
    throw new DataError('INVALID_STATISTICAL_REQUEST','Choose up to four distinct worksheet columns for point tooltips.');
  }
  return {...options,...(categoryColumnId?{categoryColumnId}:{}),...(hoverColumnIds.length?{hoverColumnIds:[...hoverColumnIds]}:{})};
}

export function scatterMatrixColumns(dataset,request){
  const columns=correlationColumns(dataset,request);
  const category=request.options.categoryColumnId;
  if(category&&!dataset.columns.some(column=>column.id===category&&isScatterCategory(column))){
    throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose a category column from the saved worksheet revision.');
  }
  if(request.options.hoverColumnIds?.some(id=>!dataset.columns.some(column=>column.id===id))){
    throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose tooltip columns from the saved worksheet revision.');
  }
  return columns;
}

export function matrixDomain(low,high){
  if(low===Infinity)return {scale:1,min:0,max:1};
  const magnitude=Math.max(Math.abs(low),Math.abs(high));
  const scale=magnitude?2**Math.min(1023,Math.floor(Math.log2(magnitude))):1;
  const min=low/scale,max=high/scale;
  return min===max?{scale,min:min-.08,max:max+.08}:{scale,min,max};
}

export function matrixPosition(value,{scale,min,max}){
  // Keep off-screen geometry finite even when a narrow manual range excludes extreme observations.
  return Math.max(-1e4,Math.min(1e4,(value/scale-min)/(max-min)));
}

export function matrixValue(position,{scale,min,max}){
  const value=(min*(1-position)+max*position)*scale;
  return Number.isFinite(value)?value:Math.sign(value)*Number.MAX_VALUE;
}

const bin=(value,domain,bins)=>Math.max(0,Math.min(bins-1,Math.floor(matrixPosition(value,domain)*bins)));

function sampleInGroup(seen,size,limit,taken){
  if(taken>=limit)return false;
  if(limit===1)return seen===Math.floor(size/2);
  return seen===scatterSampleIndex(taken,limit,size);
}

export async function computeScatterMatrix(dataset,request,{signal,onProgress}={}){
  const columns=scatterMatrixColumns(dataset,request),reader=datasetReader(dataset);
  const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
  const rowCount=end-start,size=columns.length;
  const validators=columns.map(({column,index})=>createObservationValidator(
    column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
  const values=columns.map(()=>new Float64Array(rowCount));
  const rows=new Uint32Array(rowCount);
  const low=Array(size).fill(Infinity),high=Array(size).fill(-Infinity);
  const total=2+size*(size-1)/2;
  let eligible=0,progress=0,last=-Infinity;
  async function checkpoint(){
    if(signal?.aborted)throw new DataError('ABORTED','Scatter Matrix cancelled.');
    if(performance.now()-last>=8){
      last=performance.now();onProgress?.(progress,total);
      await yieldToEventLoop();
      if(signal?.aborted)throw new DataError('ABORTED','Scatter Matrix cancelled.');
    }
  }

  for(let row=start;row<end;row++){
    if((row-start)%1024===0)await checkpoint();
    const at=columns.map(({index},i)=>{
      const value=reader.value(row,index);
      return Number.isFinite(value)&&validators[i](value).state==='valid'?value:NaN;
    });
    if(request.options.missing==='listwise'?!at.every(Number.isFinite):!at.some(Number.isFinite))continue;
    rows[eligible]=row;
    for(let i=0;i<size;i++){
      const value=at[i];values[i][eligible]=value;
      if(Number.isFinite(value)){low[i]=Math.min(low[i],value);high[i]=Math.max(high[i],value);}
    }
    eligible++;
  }
  progress++;
  const categories=request.options.categoryColumnId&&eligible?
    await groupScatterRows(dataset,request.options.categoryColumnId,rows.subarray(0,eligible),checkpoint):null;
  const labels=categories?.labels??['All observations'];
  const groups=labels.map((label,i)=>({label,key:categories?.keys[i]??'all'}));
  const domains=low.map((minimum,i)=>matrixDomain(minimum,high[i]));
  const histogram=columns.map(()=>groups.map(()=>new Uint32Array(MATRIX_HISTOGRAM_BINS)));
  for(let row=0;row<eligible;row++){
    if(row%1024===0)await checkpoint();
    const group=categories?.membership[row]??0;
    for(let i=0;i<size;i++){
      const value=values[i][row];
      if(Number.isFinite(value))histogram[i][group][bin(value,domains[i],MATRIX_HISTOGRAM_BINS)]++;
    }
  }
  progress++;

  const x=new Float64Array(eligible),y=new Float64Array(eligible),index=new Uint32Array(eligible),membership=new Uint8Array(eligible);
  const pairs=Array.from({length:size},()=>Array(size).fill(null)),tested=[];
  for(let i=0;i<size;i++)for(let j=0;j<i;j++){
    const counts=groups.map(()=>0),tiles=new Uint32Array(MATRIX_DENSITY_CELLS**2);
    let n=0;
    for(let row=0;row<eligible;row++){
      if(row%2048===0)await checkpoint();
      const a=values[j][row],b=values[i][row];
      if(!Number.isFinite(a)||!Number.isFinite(b))continue;
      const group=categories?.membership[row]??0;
      x[n]=a;y[n]=b;index[n]=rows[row];membership[n++]=group;counts[group]++;
      tiles[bin(b,domains[i],MATRIX_DENSITY_CELLS)*MATRIX_DENSITY_CELLS+bin(a,domains[j],MATRIX_DENSITY_CELLS)]++;
    }
    const samples=groups.map(()=>[]),seen=groups.map(()=>0);
    const populated=counts.filter(Boolean).length||1;
    const limits=counts.map(count=>Math.min(count,Math.floor(MATRIX_POINT_LIMIT/populated)));
    for(let k=0;k<n;k++){
      if(k%2048===0)await checkpoint();
      const group=membership[k],ordinal=seen[group]++;
      if(sampleInGroup(ordinal,counts[group],limits[group],samples[group].length))samples[group].push([x[k],y[k],index[k]+1]);
    }
    const a=x.subarray(0,n),b=y.subarray(0,n);
    const {value:r,reason}=await pearsonCorrelation(a,b,checkpoint),p=pearsonPValue(r,n);
    const fitGroups=categories?{labels,membership:membership.subarray(0,n)}:null;
    const fit=async(x,y)=>({
      all:await fitScatterLines({x,y},null,checkpoint,'both'),
      groups:fitGroups?await fitScatterLines({x,y},fitGroups,checkpoint,'both'):null,
    });
    const pair={r,p,q:null,n,reason,counts,samples,tiles,forward:await fit(a,b),reverse:await fit(b,a)};
    pairs[i][j]=pair;
    if(p!==null)tested.push(pair);
    progress++;
  }
  assignCorrelationQValues(tested);
  const hoverColumns=(request.options.hoverColumnIds??[]).map(id=>dataset.columns.findIndex(column=>column.id===id));
  const hoverLabels=hoverColumns.map(index=>hoverColumnLabel(dataset.columns[index]));
  const hoverRows=new Map();
  if(hoverColumns.length){
    for(const pair of pairs.flat().filter(Boolean))for(const sample of pair.samples){
      for(const [,,sourceRow] of sample){
        if(!hoverRows.has(sourceRow))hoverRows.set(sourceRow,hoverColumns.map(index=>
          formatHoverValue(reader.value(sourceRow-1,index),dataset.columns[index])));
      }
      await checkpoint();
    }
  }
  await checkpoint();onProgress?.(total,total);
  return {request,result:{variables:columns.map(({column})=>({id:column.id,label:column.name})),
    sourceRows:rowCount,eligibleRows:eligible,groups,domains,histogram,pairs,testedPairs:tested.length,hoverLabels,hoverRows}};
}
