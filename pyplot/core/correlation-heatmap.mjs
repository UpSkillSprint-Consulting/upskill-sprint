import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {logGamma} from './histogram-distribution-fit.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {pearsonCorrelation} from './profile-paired.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const CORRELATION_HEATMAP='correlation-heatmap';
export const CORRELATION_BUBBLE_MATRIX='correlation-bubble-matrix';
export const isCorrelationMatrix=kind=>kind===CORRELATION_HEATMAP||kind===CORRELATION_BUBBLE_MATRIX;
export const MAX_CORRELATION_VARIABLES=30;
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};

export function normalizeCorrelationOptions(input,columnId){
  checkFields(input,['columnIds','missing'], 'INVALID_STATISTICAL_REQUEST');
  const {columnIds,missing='pairwise'}=input;
  if(!Array.isArray(columnIds)||columnIds.length<2||columnIds.length>MAX_CORRELATION_VARIABLES||
     columnIds[0]!==columnId||new Set(columnIds).size!==columnIds.length||
     Array.from(columnIds).some(id=>typeof id!=='string'||!id.trim()||id.length>4096)||
     !['pairwise','listwise'].includes(missing))invalid('Choose 2 to 30 distinct numeric variables and a missing-data policy.');
  return {columnIds:[...columnIds],missing};
}

export function correlationColumns(dataset,request){
  const indices=new Map(dataset.columns.map((column,index)=>[column.id,index]));
  const columns=request.options.columnIds.map(id=>({index:indices.get(id),column:dataset.columns[indices.get(id)]}));
  if(dataset.schemaVersion!==request.source.datasetSchemaVersion||request.selection?.end>dataset.rowCount||
     columns.some(({column})=>!column||!isScatterMeasurement(column)))
    throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose numeric measurement columns from the saved worksheet revision.');
  return columns;
}

// Modified Lentz continued fraction for the regularized beta function.
function betaFraction(a,b,x){
  const nonzero=value=>Math.abs(value)<1e-300?Math.sign(value||1)*1e-300:value;
  let c=1,d=1/nonzero(1-(a+b)*x/(a+1)),fraction=d;
  for(let m=1;m<=256;m++){
    const even=2*m;
    let term=m*(b-m)*x/((a-1+even)*(a+even));
    d=1/nonzero(1+term*d);c=nonzero(1+term/c);fraction*=c*d;
    term=-(a+m)*(a+b+m)*x/((a+even)*(a+1+even));
    d=1/nonzero(1+term*d);c=nonzero(1+term/c);
    const delta=c*d;fraction*=delta;
    if(Math.abs(delta-1)<3e-14)return fraction;
  }
  return null;
}

export function pearsonPValue(r,n){
  if(r===null||n<3)return null;
  const absolute=Math.abs(r);
  if(absolute===1)return 0;
  if(!absolute)return 1;
  // Two-sided Student t tail, using df/(df+t²) = 1-r².
  const a=(n-2)/2,b=.5,y=absolute*absolute,x=(1-absolute)*(1+absolute);
  if(y===0)return 1;
  const logFactor=logGamma(a+b)-logGamma(a)-logGamma(b)+a*(y<.5?Math.log1p(-y):Math.log(x))+b*Math.log(y);
  const reflect=y<(b+1)/(a+b+2);
  const fraction=reflect?betaFraction(b,a,y):betaFraction(a,b,x);
  if(fraction===null)return null;
  const tail=Math.exp(logFactor+Math.log(fraction)-Math.log(reflect?b:a));
  return Math.min(1,Math.max(0,reflect?1-tail:tail));
}

export function assignCorrelationQValues(tested){
  tested.sort((a,b)=>a.p-b.p);
  let q=1;
  for(let i=tested.length-1;i>=0;i--){
    q=Math.min(q,tested[i].p*tested.length/(i+1));
    tested[i].q=q;
  }
}

export async function computeCorrelationHeatmap(dataset,request,{signal,onProgress}={}){
  const columns=correlationColumns(dataset,request),reader=datasetReader(dataset);
  const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
  const rows=end-start,size=columns.length;
  const values=columns.map(()=>new Float64Array(rows));
  const validators=columns.map(({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index)));
  const complete=request.options.missing==='listwise'?new Uint8Array(rows):null;
  const total=rows+size*(size+1)/2;
  let progress=0,last=-Infinity;
  async function checkpoint(){
    if(signal?.aborted)throw new DataError('ABORTED','Correlation Heatmap cancelled.');
    if(performance.now()-last>=8){
      last=performance.now();onProgress?.(progress,total);await yieldToEventLoop();
      if(signal?.aborted)throw new DataError('ABORTED','Correlation calculation cancelled.');
    }
  }
  for(let row=0;row<rows;row++){
    if(row%1024===0)await checkpoint();
    let eligible=true;
    for(let i=0;i<size;i++){
      const value=reader.value(start+row,columns[i].index);
      const keep=Number.isFinite(value)&&validators[i](value).state==='valid';
      values[i][row]=keep?value:NaN;eligible&&=keep;
    }
    if(complete)complete[row]=Number(eligible);
    progress++;
  }
  const matrix=Array.from({length:size},()=>Array(size)),tested=[];
  const x=new Float64Array(rows),y=new Float64Array(rows);
  for(let i=0;i<size;i++)for(let j=0;j<=i;j++){
    let n=0;
    for(let row=0;row<rows;row++){
      if(row%2048===0)await checkpoint();
      const a=values[i][row],b=values[j][row];
      if(complete&&!complete[row]||!Number.isFinite(a)||!Number.isFinite(b))continue;
      x[n]=a;y[n++]=b;
    }
    const {value,reason}=await pearsonCorrelation(x.subarray(0,n),y.subarray(0,n),checkpoint);
    const r=i===j&&value!==null?1:value;
    const p=i===j?null:pearsonPValue(r,n);
    const cell={r,p,q:null,n,...(reason?{reason}:{})};
    matrix[i][j]=matrix[j][i]=cell;
    if(p!==null)tested.push(cell);
    progress++;
  }
  assignCorrelationQValues(tested);
  await checkpoint();
  onProgress?.(total,total);
  return {request,result:{variables:columns.map(({column})=>({id:column.id,label:column.name})),matrix,sourceRows:rows,testedPairs:tested.length}};
}
