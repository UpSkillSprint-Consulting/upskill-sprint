import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {densityRug,prepareGaussianDensity} from './density-kernel.mjs';
import {assignCorrelationQValues,correlationColumns,normalizeCorrelationOptions,pearsonPValue} from './correlation-heatmap.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {pearsonCorrelation} from './profile-paired.mjs';
import {numericProfile} from './profile-numeric.mjs';
import {groupScatterRows,isScatterCategory} from './scatter-design.mjs';
import {formatHoverValue,hoverColumnLabel} from './scatter-hover.mjs';
import {fitScatterLines} from './scatter-linear-fit.mjs';
import {summarizeSortedBox} from './scatter-marginal-statistics.mjs';
import {empiricalMarginal} from './scatter-marginal-distributions.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const SCATTER_MATRIX='scatter-matrix';
export const MAX_SCATTER_MATRIX_VARIABLES=12;
export const MATRIX_HISTOGRAM_BINS=64;
export const MATRIX_DENSITY_CELLS=12;
export const MATRIX_POINT_LIMIT=600;
export const MATRIX_HOVER_LIMIT=4;
export const MATRIX_ECDF_LIMIT=160;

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

function matrixSample(limit,seed){
  const reservoir=[],tiles=new Map();
  let seen=0,state=seed;
  const random=()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/2**32;
  };
  return {
    add(x,y,row,tile){
      const slot=Math.floor(random()*++seen),priority=random(),representative=tiles.get(tile);
      const selected=reservoir.length<limit||slot<limit;
      const coversTile=!representative||priority<representative.priority;
      if(!selected&&!coversTile)return;
      const point=[x,y,row];
      if(selected)reservoir[reservoir.length<limit?reservoir.length:slot]=point;
      if(coversTile)tiles.set(tile,{point,priority});
    },
    points(){
      if(seen<=limit)return reservoir;
      const points=new Set([...tiles.values()].sort((a,b)=>a.priority-b.priority).slice(0,limit).map(({point})=>point));
      for(const point of reservoir){
        if(points.size===limit)break;
        points.add(point);
      }
      return [...points].sort((a,b)=>a[2]-b[2]);
    },
  };
}

async function correlation(x,y,checkpoint){
  const {value:r,reason}=await pearsonCorrelation(x,y,checkpoint);
  return {r,p:pearsonPValue(r,x.length),q:null,n:x.length,reason};
}

export async function computeScatterMatrix(dataset,request,{signal,onProgress}={}){
  const columns=scatterMatrixColumns(dataset,request),reader=datasetReader(dataset);
  const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
  const rowCount=reader.shownCount(start,end),size=columns.length;
  const validators=columns.map(({column,index})=>createObservationValidator(
    column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
  const values=columns.map(()=>new Float64Array(rowCount));
  const rows=new Uint32Array(rowCount);
  const low=Array(size).fill(Infinity),high=Array(size).fill(-Infinity);
  const total=2+size+size*(size-1)/2;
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
    if(reader.hidden(row))continue;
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

  const density=[],normalFits=[],boxes=[],ecdf=[],rugs=[];
  for(let i=0;i<size;i++){
    const series=histogram[i].map(bins=>new Float64Array(bins.reduce((sum,count)=>sum+count,0)));
    const write=groups.map(()=>0);
    for(let row=0;row<eligible;row++){
      if(row%2048===0)await checkpoint();
      const value=values[i][row],group=categories?.membership[row]??0;
      if(Number.isFinite(value))series[group][write[group]++]=value;
    }
    const models=[],fits=[],summaries=[];
    for(const group of series){
      group.sort();
      models.push(await prepareGaussianDensity(group,.25,checkpoint,2048));
      const {metrics}=await numericProfile(group,{detail:'summary'},checkpoint);
      const mean=metrics.mean.value,deviation=metrics.sampleStdDev.value;
      fits.push(Number.isFinite(mean)&&Number.isFinite(deviation)&&deviation>0?{mean,deviation}:null);
      summaries.push(group.length?await summarizeSortedBox(group,{showOutliers:true,outlierLimit:40},checkpoint):null);
    }
    density.push(models);normalFits.push(fits);boxes.push(summaries);
    ecdf.push(series.map(group=>group.length?empiricalMarginal(group,MATRIX_ECDF_LIMIT):[]));
    rugs.push(series.map(densityRug));
    progress++;
    await checkpoint();
  }
  const x=new Float64Array(eligible),y=new Float64Array(eligible),index=new Uint32Array(eligible),membership=new Uint8Array(eligible),tileIndex=new Uint8Array(eligible);
  const groupX=categories?new Float64Array(eligible):null,groupY=categories?new Float64Array(eligible):null;
  const pairs=Array.from({length:size},()=>Array(size).fill(null)),tested=[],groupTests=[];
  for(let i=0;i<size;i++)for(let j=0;j<i;j++){
    const counts=groups.map(()=>0),tiles=new Uint32Array(MATRIX_DENSITY_CELLS**2);
    let n=0;
    for(let row=0;row<eligible;row++){
      if(row%2048===0)await checkpoint();
      const a=values[j][row],b=values[i][row];
      if(!Number.isFinite(a)||!Number.isFinite(b))continue;
      const group=categories?.membership[row]??0;
      const tile=bin(b,domains[i],MATRIX_DENSITY_CELLS)*MATRIX_DENSITY_CELLS+bin(a,domains[j],MATRIX_DENSITY_CELLS);
      x[n]=a;y[n]=b;index[n]=rows[row];tileIndex[n]=tile;membership[n++]=group;counts[group]++;tiles[tile]++;
    }
    const populated=counts.filter(Boolean).length||1;
    const samplers=counts.map((count,group)=>matrixSample(Math.min(count,Math.floor(MATRIX_POINT_LIMIT/populated)),i*127+j*17+group+1));
    let offset=0;
    const start=counts.map(count=>{const next=offset;offset+=count;return next;}),write=[...start];
    for(let k=0;k<n;k++){
      if(k%2048===0)await checkpoint();
      const group=membership[k];
      samplers[group].add(x[k],y[k],index[k]+1,tileIndex[k]);
      if(categories){const at=write[group]++;groupX[at]=x[k];groupY[at]=y[k];}
    }
    const samples=samplers.map(sampler=>sampler.points());
    const a=x.subarray(0,n),b=y.subarray(0,n);
    const pooled=await correlation(a,b,checkpoint),withinGroups=[];
    if(categories)for(let group=0;group<groups.length;group++){
      const stat=await correlation(groupX.subarray(start[group],write[group]),groupY.subarray(start[group],write[group]),checkpoint);
      withinGroups.push(stat);
      if(stat.p!==null)groupTests.push(stat);
    }
    const fitGroups=categories?{labels,membership:membership.subarray(0,n)}:null;
    const fit=async(x,y)=>({
      all:await fitScatterLines({x,y},null,checkpoint,'both'),
      groups:fitGroups?await fitScatterLines({x,y},fitGroups,checkpoint,'both'):null,
    });
    const pair={...pooled,withinGroups,counts,samples,tiles,forward:await fit(a,b),reverse:await fit(b,a)};
    pairs[i][j]=pair;
    if(pair.p!==null)tested.push(pair);
    progress++;
  }
  assignCorrelationQValues(tested);
  assignCorrelationQValues(groupTests);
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
    sourceRows:rowCount,eligibleRows:eligible,groups,domains,histogram,density,normalFits,boxes,ecdf,rugs,
    pairs,testedPairs:tested.length,groupTestedPairs:groupTests.length,hoverLabels,hoverRows}};
}
