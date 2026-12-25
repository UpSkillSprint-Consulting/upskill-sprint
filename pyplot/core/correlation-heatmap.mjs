import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {logGamma} from './histogram-distribution-fit.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {pearsonCorrelation} from './profile-paired.mjs';
import {histogramCategoryKey,isHistogramCategory} from './histogram-groups.mjs';
import {scatterSampleIndex,isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';

export const CORRELATION_HEATMAP='correlation-heatmap';
export const CORRELATION_BUBBLE_MATRIX='correlation-bubble-matrix';
export const isCorrelationMatrix=kind=>kind===CORRELATION_HEATMAP||kind===CORRELATION_BUBBLE_MATRIX;
export const MAX_CORRELATION_VARIABLES=30;
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};

export function normalizeCorrelationOptions(input,columnId,bubble=false){
  const fields=['columnIds','missing'];
  if(bubble)fields.push('categoryColumnId','comparison','inspectPair');
  checkFields(input,fields,'INVALID_STATISTICAL_REQUEST');
  const {columnIds,missing='pairwise'}=input;
  if(!Array.isArray(columnIds)||columnIds.length<2||columnIds.length>MAX_CORRELATION_VARIABLES||
     columnIds[0]!==columnId||new Set(columnIds).size!==columnIds.length||
     Array.from(columnIds).some(id=>typeof id!=='string'||!id.trim()||id.length>4096)||
     !['pairwise','listwise'].includes(missing))invalid('Choose 2 to 30 distinct numeric variables and a missing-data policy.');
  const options={columnIds:[...columnIds],missing};
  const {categoryColumnId,comparison,inspectPair}=input;
  const validCategory=id=>typeof id==='string'&&id.trim()&&id.length<=4096&&!columnIds.includes(id);
  if(categoryColumnId!==undefined){
    if(!validCategory(categoryColumnId))invalid('Choose a separate group column.');
    options.categoryColumnId=categoryColumnId;
  }
  if(comparison!==undefined){
    checkFields(comparison,['columnId','current','prior'],'INVALID_STATISTICAL_REQUEST');
    const {columnId:period,current,prior}=comparison;
    if(!validCategory(period)||[current,prior].some(value=>typeof value!=='string'||!value.trim()||value.length>160)||
       current.trim()===prior.trim())invalid('Choose a period column and two different worksheet values.');
    options.comparison={columnId:period,current:current.trim(),prior:prior.trim()};
  }
  if(inspectPair!==undefined){
    checkFields(inspectPair,['i','j','cohort'],'INVALID_STATISTICAL_REQUEST');
    const {i,j,cohort}=inspectPair;
    const validIndex=index=>Number.isInteger(index)&&index>=0&&index<columnIds.length;
    if(!validIndex(i)||!validIndex(j)||i===j||typeof cohort!=='string'||
       !(cohort==='pooled'||comparison&&['current','prior'].includes(cohort)||categoryColumnId&&/^[a-f0-9]{64}$/.test(cohort)))
      invalid('Choose a pair and cohort from this matrix.');
    options.inspectPair={i,j,cohort};
  }
  return options;
}

export function correlationColumns(dataset,request){
  const indices=new Map(dataset.columns.map((column,index)=>[column.id,index]));
  const columns=request.options.columnIds.map(id=>({index:indices.get(id),column:dataset.columns[indices.get(id)]}));
  if(dataset.schemaVersion!==request.source.datasetSchemaVersion||request.selection?.end>dataset.rowCount||
     columns.some(({column})=>!column||!isScatterMeasurement(column)))
    throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose numeric measurement columns from the saved worksheet revision.');
  for(const id of [request.options.categoryColumnId,request.options.comparison?.columnId]){
    if(id&&!dataset.columns.some(column=>column.id===id&&isHistogramCategory(column)))
      throw new DataError('INVALID_STATISTICAL_MEASUREMENT','Choose group and period columns from the saved worksheet revision.');
  }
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
  const {categoryColumnId,comparison,inspectPair}=request.options;
  const start=request.selection?.start??0,end=request.selection?.end??dataset.rowCount;
  const rows=end-start,size=columns.length;
  const values=columns.map((_,index)=>!inspectPair||index===inspectPair.i||index===inspectPair.j?new Float64Array(rows):null);
  const validator=({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
  const validators=columns.map(validator);
  const complete=request.options.missing==='listwise'?new Uint8Array(rows):null;
  const categoryColumn=id=>{
    if(!id)return null;
    const index=dataset.columns.findIndex(column=>column.id===id);
    return {index,validate:validator({index,column:dataset.columns[index]})};
  };
  const category=categoryColumn(categoryColumnId),period=categoryColumn(comparison?.columnId);
  const level=(descriptor,row)=>{
    const raw=reader.value(start+row,descriptor.index);
    const reading=descriptor.validate(raw);
    return reading.state==='valid'&&raw!==''?reading.interpreted??raw:null;
  };
  const groups=new Map(),periods=comparison?[
    {key:'current',label:comparison.current,indices:[]},{key:'prior',label:comparison.prior,indices:[]},
  ]:[];
  const pairs=size*(size+1)/2;
  let total=rows+(1+periods.length+(category?12:0))*pairs;
  let progress=0,last=-Infinity;
  async function checkpoint(){
    if(signal?.aborted)throw new DataError('ABORTED','Correlation calculation cancelled.');
    if(performance.now()-last>=8){
      last=performance.now();onProgress?.(progress,total);await yieldToEventLoop();
      if(signal?.aborted)throw new DataError('ABORTED','Correlation calculation cancelled.');
    }
  }
  for(let row=0;row<rows;row++){
    if(row%1024===0)await checkpoint();
    if(reader.hidden(start+row)){
      for(const column of values)if(column)column[row]=NaN;
      progress++;continue;
    }
    let eligible=true,validCount=0;
    for(let i=0;i<size;i++){
      const value=reader.value(start+row,columns[i].index);
      const keep=Number.isFinite(value)&&validators[i](value).state==='valid';
      if(values[i])values[i][row]=keep?value:NaN;
      eligible&&=keep;validCount+=Number(keep);
    }
    if(complete)complete[row]=Number(eligible);
    if(category&&(complete?eligible:validCount>=1)){
      const value=level(category,row);
      if(!groups.has(value)){
        if(groups.size===12)throw new DataError('STATISTICAL_RESOURCE_LIMIT','Choose a group column with up to 12 eligible categories.');
        groups.set(value,{key:histogramCategoryKey(categoryColumnId,value),label:value===null?'(Missing category)':String(value),indices:[]});
      }
      groups.get(value).indices.push(row);
    }
    if(period){
      const value=level(period,row);
      if(value!==null)periods.find(item=>item.label===String(value).trim())?.indices.push(row);
    }
    progress++;
  }
  const cohorts=[...groups.values(),...periods];
  const variables=columns.map(({column})=>({id:column.id,label:column.name}));
  total=rows+(1+cohorts.length)*pairs;
  const eligiblePair=(row,i,j)=>(!complete||complete[row])&&Number.isFinite(values[i][row])&&Number.isFinite(values[j][row]);
  if(inspectPair){
    const {i,j,cohort}=inspectPair;
    const scope=cohorts.find(item=>item.key===cohort);
    if(cohort!=='pooled'&&!scope)invalid('This group is unavailable in the pinned worksheet revision.');
    const indices=scope?.indices,eligible=[];
    for(let offset=0;offset<(indices?.length??rows);offset++){
      if(offset%2048===0)await checkpoint();
      const row=indices?.[offset]??offset;
      if(eligiblePair(row,i,j))eligible.push(row);
    }
    const count=Math.min(1200,eligible.length);
    const points=Array.from({length:count},(_,index)=>{
      const row=eligible[scatterSampleIndex(index,count,eligible.length)];
      return {x:values[j][row],y:values[i][row],row:start+row+1};
    });
    return {request,result:{points,n:eligible.length,xLabel:variables[j].label,yLabel:variables[i].label,cohort:scope?.label??'Pooled'}};
  }
  const x=new Float64Array(rows),y=new Float64Array(rows);
  async function matrixFor(indices){
    const matrix=Array.from({length:size},()=>Array(size)),tested=[];
    for(let i=0;i<size;i++)for(let j=0;j<=i;j++){
      let n=0;
      for(let offset=0;offset<(indices?.length??rows);offset++){
        if(offset%2048===0)await checkpoint();
        const row=indices?.[offset]??offset;
        if(!eligiblePair(row,i,j))continue;
        x[n]=values[i][row];y[n++]=values[j][row];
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
    return {matrix,testedPairs:tested.length};
  }
  const pooled=await matrixFor();
  const compared=[];
  for(const {key,label,indices} of cohorts)
    compared.push({key,label,sourceRows:indices.length,...await matrixFor(indices)});
  await checkpoint();
  onProgress?.(total,total);
  return {request,result:{variables,...pooled,sourceRows:reader.shownCount(start,end),...(compared.length?{cohorts:compared}:{})}};
}
