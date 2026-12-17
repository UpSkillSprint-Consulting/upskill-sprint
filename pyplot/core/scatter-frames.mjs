import {DataError} from './data-error.mjs';
import {datasetReader} from './dataset.mjs';
import {DAY_MS,isTemporalValue} from './temporal.mjs';
import {isScatterDate} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';

export const FRAME_INTERVALS=['exact','day','week','month'];
export const MAX_FRAMES=120;
export const DEFAULT_FRAME_MS=800;

export function normalizePresentation(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,['facetColumns','frameMs'],code);
 const {facetColumns=null,frameMs=null}=input;
 if(facetColumns!==null&&(!Number.isInteger(facetColumns)||facetColumns<1||facetColumns>4)||
    frameMs!==null&&(!Number.isInteger(frameMs)||frameMs<250||frameMs>5000)){
  throw new DataError(code,'Choose 1 to 4 facet panels per row and 250 to 5,000 milliseconds per frame.');
 }
 return facetColumns===null&&frameMs===null?null:{facetColumns,frameMs};
}

function bucket(value,interval){
 const day=Math.floor(value/DAY_MS);
 if(interval==='day')return day*DAY_MS;
 if(interval==='week')return (day-((day+3)%7+7)%7)*DAY_MS;
 if(interval==='month'){
  const date=new Date(value);
  date.setUTCDate(1);date.setUTCHours(0,0,0,0);
  return date.getTime();
 }
 return value;
}

export async function projectScatterFrames(dataset,settings,alignments,checkpoint){
 const index=dataset.columns.findIndex(column=>column.id===settings.columnId&&isScatterDate(column));
 if(index<0)throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose a date or datetime worksheet column for animation.');
 const {name,type}=dataset.columns[index],reader=datasetReader(dataset);
 const frames=new Map(),assignments=[];
 for(const alignment of alignments){
  const rows=alignment.sourceIndices,membership=new Int16Array(rows.length).fill(-1);
  let missing=0;
  for(let position=0;position<rows.length;position++){
   const raw=reader.value(rows[position],index);
   const time=isTemporalValue(raw,type)?bucket(type==='date'?raw*DAY_MS:raw,settings.interval):NaN;
   if(!isTemporalValue(time,'datetime'))missing++;
   else{
    if(!frames.has(time)){
     if(frames.size===MAX_FRAMES)throw new DataError('STATISTICAL_RESOURCE_LIMIT',
      'Animation supports up to 120 time frames. Choose a wider frame interval or a smaller source range.');
     frames.set(time,frames.size);
    }
    membership[position]=frames.get(time);
   }
   if(position%2048===2047)await checkpoint('scan');
  }
  assignments.push({membership,missing});
 }
 const times=[...frames.keys()].sort((a,b)=>a-b);
 const sorted=new Uint8Array(times.length);
 times.forEach((time,index)=>{sorted[frames.get(time)]=index;});
 for(const {membership} of assignments)for(let position=0;position<membership.length;position++){
  if(membership[position]>=0)membership[position]=sorted[membership[position]];
  if(position%2048===2047)await checkpoint('scan');
 }
 return {name,type,interval:settings.interval,times,primary:assignments[0],secondary:assignments[1]??null};
}

export function indexScatterFrames(membership,count){
 const offsets=new Uint32Array(count+1);
 for(const frame of membership)if(frame>=0)offsets[frame+1]++;
 for(let index=1;index<offsets.length;index++)offsets[index]+=offsets[index-1];
 const positions=new Uint32Array(offsets.at(-1)),cursor=offsets.slice();
 membership.forEach((frame,index)=>{if(frame>=0)positions[cursor[frame]++]=index;});
 return Array.from({length:count},(_,frame)=>positions.subarray(offsets[frame],offsets[frame+1]));
}
