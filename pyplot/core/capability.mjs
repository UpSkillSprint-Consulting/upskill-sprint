import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {DISTRIBUTIONS,fitPreparedDistribution,modelCdf,modelQuantile,modelSurvival,prepareDistributionSample} from './distribution-fit.mjs';
import {describeCandidate} from './distribution-fit-candidates.mjs';
import {distributionDiagnostics} from './distribution-diagnostics.mjs';
import {empiricalConfidenceInterval} from './probability-distributions.mjs';
import {normalCdf} from './scatter-marginal-distributions.mjs';
import {gammaCdf} from './histogram-distribution-fit.mjs';
import {isScatterCategory,isScatterMeasurement} from './scatter-design.mjs';
import {studentTail} from './scatter-fit-intervals.mjs';
import {checkFields} from './validation-policy.mjs';
import {createObservationValidator} from './validation-values.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

export const CAPABILITY='capability';
export const CAPABILITY_NAME='Capability Analysis';
const code='INVALID_STATISTICAL_REQUEST';
const fail=message=>{throw new DataError(code,message);};
const finite=value=>Number.isFinite(value)?value:null;
const missing=value=>value===null||value===undefined||value==='';
const overallModel=(mean,scale)=>scale>0?{id:'normal',family:'normal',parameters:{location:mean,scale}}:null;

function specifications(input){
  checkFields(input,['lsl','usl','target'],code);
  const {lsl=null,usl=null,target=null}=input;
  if([lsl,usl,target].some(x=>x!==null&&!Number.isFinite(x))||lsl===null&&usl===null||
     lsl!==null&&usl!==null&&lsl>=usl||
     target!==null&&(lsl!==null&&target<lsl||usl!==null&&target>usl))
    fail('Enter at least one specification limit, increasing limits, and a target within the limits if provided.');
  return {lsl,usl,target};
}

export function normalizeCapabilityOptions(input,columnId){
  checkFields(input,['mode','specifications','scenario','subgroupColumnId','subgroupSize','periodColumnId',
    'prior','current','distribution','indexMethod','diagnostics'],code);
  const {mode='normal',scenario=null,subgroupColumnId=null,subgroupSize=null,periodColumnId=null,
    prior=null,current=null,distribution='auto',indexMethod='z',diagnostics=false}=input;
  const ids=[subgroupColumnId,periodColumnId].filter(id=>id!==null);
  const periodValue=value=>typeof value==='boolean'||Number.isFinite(value)||typeof value==='string'&&value.length>0&&value.length<=4096;
  if(!['normal','nonnormal','between-within'].includes(mode)||!['z','iso'].includes(indexMethod)||typeof diagnostics!=='boolean'||
    distribution!=='auto'&&!DISTRIBUTIONS.some(model=>model.id===distribution)||
    ids.some(id=>typeof id!=='string'||!id.trim()||id.length>4096||id===columnId)||new Set(ids).size!==ids.length||
    subgroupSize!==null&&(!Number.isInteger(subgroupSize)||subgroupSize<2||subgroupSize>10000)||
    subgroupColumnId!==null&&subgroupSize!==null||mode==='between-within'&&subgroupSize===null&&subgroupColumnId===null||
    (periodColumnId===null?prior!==null||current!==null:!periodValue(prior)||!periodValue(current)||prior===current))
    fail('Choose valid analysis options, distinct comparison periods, and a subgroup definition for Between/Within.');
  return {mode,specifications:specifications(input.specifications??{}),scenario:scenario===null?null:specifications(scenario),
    subgroupColumnId,subgroupSize,periodColumnId,prior,current,distribution,indexMethod,diagnostics};
}

export function capabilityColumns(dataset,request){
  const role=(id,accept)=>{
    if(id===null)return null;
    const index=dataset.columns.findIndex(column=>column.id===id),column=dataset.columns[index];
    if(!column||!accept(column))fail('Capability columns must be compatible with the saved worksheet revision.');
    return {index,column};
  };
  if(dataset.schemaVersion!==request.source.datasetSchemaVersion||request.selection?.end>dataset.rowCount)
    fail('Capability Analysis requires the saved worksheet revision.');
  return {measurement:role(request.source.columnId,isScatterMeasurement),
    subgroup:role(request.options.subgroupColumnId,isScatterCategory),period:role(request.options.periodColumnId,isScatterCategory)};
}

function moments(values,overallMean){
  let n=0,mean=0,m2=0;
  for(const value of values){
    const delta=value-mean;
    mean+=delta/++n;
    m2+=delta*(value-mean);
  }
  return {n,mean:n?finite(mean):null,m2:finite(m2),between:n*(mean-overallMean)**2};
}

// One-way random-effects method of moments. n0 accounts for unequal subgroup sizes.
function subgroupSigma(groups,n,mean){
  const k=groups.size;
  const results=[...groups.values()].map(values=>moments(values,mean));
  const withinSS=results.reduce((sum,g)=>sum+(g.m2??NaN),0);
  const withinVariance=n>k?withinSS/(n-k):null;
  const within=withinVariance===null?null:finite(Math.sqrt(withinVariance));
  const n0=k>1?(n-results.reduce((sum,g)=>sum+g.n**2,0)/n)/(k-1):0;
  const betweenMS=results.reduce((sum,g)=>sum+g.between,0)/(k-1);
  const between=withinVariance!==null&&n0>0?finite(Math.sqrt(Math.max(0,(betweenMS-withinVariance)/n0))):null;
  return {within,between,combined:between===null||within===null?null:finite(Math.hypot(within,between)),subgroups:k};
}

function zQuantile(p){
  if(!(p>0&&p<1))return p===0?-Infinity:p===1?Infinity:NaN;
  const tail=Math.min(p,1-p);
  let low=0,high=40;
  for(let i=0;i<52;i++){
    const middle=(low+high)/2;
    if(normalCdf(-middle)>tail)low=middle;else high=middle;
  }
  return (p<.5?-1:1)*(low+high)/2;
}

function normalSpreadInterval(index,df){
  if(index===null||!Number.isFinite(index)||df<1)return null;
  function factor(probability){
    let low=0,high=2*df+128;
    for(let i=0;i<60;i++){
      const middle=(low+high)/2;
      if(gammaCdf(df/2,middle/2)<probability)low=middle;else high=middle;
    }
    return Math.sqrt((low+high)/2/df);
  }
  return [finite(index*factor(.025)),finite(index*factor(.975))];
}
function expected(model,lsl,usl){
  if(!model)return null;
  const below=lsl===null?null:finite(modelCdf(model,lsl));
  const above=usl===null?null:finite(modelSurvival(model,usl));
  if(lsl!==null&&below===null||usl!==null&&above===null)return null;
  return {below,above,total:(below??0)+(above??0)};
}

function indices(model,spec,method){
  if(!model)return null;
  const {lsl,usl,target}=spec;
  const tails=expected(model,lsl,usl);
  const normal=method==='normal';
  const center=normal?model.parameters.location:modelQuantile(model,.5);
  const halfSpread=normal?3*model.parameters.scale:null;
  const low=normal?center-3*model.parameters.scale:modelQuantile(model,.00135);
  const high=normal?center+3*model.parameters.scale:modelQuantile(model,.99865);
  const side=(limit,tail,distance,spread)=>limit===null?null:finite(method==='z'?
    tail===null?NaN:-zQuantile(tail)/3:distance/spread);
  const lower=side(lsl,tails?.below??null,center-lsl,halfSpread??center-low);
  const upper=side(usl,tails?.above??null,usl-center,halfSpread??high-center);
  const both=lsl!==null&&usl!==null;
  const potential=both?(method==='z'?
    finite(tails?(-zQuantile(tails.below)-zQuantile(tails.above))/6:NaN):
    finite((usl-lsl)/(normal?2*halfSpread:high-low))):null;
  const centered=both?lower===null||upper===null?null:Math.min(lower,upper):lower??upper;
  return {potential,centered,lower,upper,expected:tails,
    zBench:tails?finite(-zQuantile(tails.total)):null,
    cpm:normal&&both&&target!==null?finite((usl-lsl)/(6*Math.hypot(model.parameters.scale,center-target))):null};
}

function evaluateSpec(spec,values,models,method){
  let below=0,above=0;
  for(const value of values){
    if(spec.lsl!==null&&value<spec.lsl)below++;
    if(spec.usl!==null&&value>spec.usl)above++;
  }
  return {spec,observed:{below:spec.lsl===null?null:below,above:spec.usl===null?null:above,total:below+above,
    interval:values.length?empiricalConfidenceInterval(below+above,values.length):null},
    overall:indices(models.overall,spec,method),potential:indices(models.potential,spec,'normal')};
}

export async function computeCapability(dataset,request,{signal,onProgress}={}){
  const {measurement,subgroup,period}=capabilityColumns(dataset,request),reader=datasetReader(dataset);
  const opts=request.options,start=request.selection?.start??0,end=request.selection?.end??reader.rowCount;
  const periods=period?[['prior',opts.prior],['current',opts.current]]:[['all',null]];
  const strata=new Map(periods.map(([key,label])=>[key,{key,label,values:[],rows:[],groups:new Map()}]));
  const validate=({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
  const validMeasurement=validate(measurement),validPeriod=period?validate(period):null,validSubgroup=subgroup?validate(subgroup):null;
  let excluded=0,otherPeriod=0,last=-Infinity;
  async function checkpoint(){
    if(signal?.aborted)throw new DataError('ABORTED','Capability Analysis cancelled.');
    if(performance.now()-last>12){
      last=performance.now();
      await yieldToEventLoop();
      if(signal?.aborted)throw new DataError('ABORTED','Capability Analysis cancelled.');
    }
  }
  for(let row=start;row<end;row++){
    if((row-start)%1024===0){onProgress?.(row-start,end-start);await checkpoint();}
    const value=reader.value(row,measurement.index);
    const periodValue=period?reader.value(row,period.index):null;
    const groupValue=subgroup?reader.value(row,subgroup.index):opts.subgroupSize?Math.floor((row-start)/opts.subgroupSize):null;
    if(!Number.isFinite(value)||validMeasurement(value).state!=='valid'||
       period&&(missing(periodValue)||validPeriod(periodValue).state!=='valid')||
       subgroup&&(missing(groupValue)||validSubgroup(groupValue).state!=='valid')){excluded++;continue;}
    const stratum=strata.get(period?periodValue===opts.prior?'prior':periodValue===opts.current?'current':'other':'all');
    if(!stratum){otherPeriod++;continue;}
    stratum.values.push(value);stratum.rows.push(row+1);
    if(groupValue!==null){
      if(!stratum.groups.has(groupValue))stratum.groups.set(groupValue,[]);
      stratum.groups.get(groupValue).push(value);
    }
  }
  const results=[];
  for(const {key,label,values,rows,groups} of strata.values()){
    const {n,mean,m2}=moments(values,0);
    const overall=n>1&&m2!==null?finite(Math.sqrt(m2/(n-1))):null;
    const variation=groups.size?subgroupSigma(groups,n,mean):{within:null,between:null,combined:null,subgroups:0};
    if(!groups.size&&opts.mode==='normal'){
      let sum=0,count=0;
      for(let i=1;i<n;i++)if(rows[i]===rows[i-1]+1){sum+=Math.abs(values[i]-values[i-1]);count++;}
      if(count)variation.within=finite(sum/count/1.1283791670955126);
    }
    const models={overall:overallModel(mean,overall),
      potential:opts.mode==='nonnormal'?null:overallModel(mean,opts.mode==='between-within'?variation.combined:variation.within)};
    const warnings=[],rankings=[];
    let diagnostics=null;
    if(opts.mode==='nonnormal'){
      const sorted=Float64Array.from(values).sort();
      const prepared=await prepareDistributionSample(sorted,checkpoint);
      const ids=opts.distribution==='auto'?DISTRIBUTIONS.map(({id})=>id):[opts.distribution];
      for(const id of ids){
        await checkpoint();
        rankings.push(await describeCandidate(sorted,await fitPreparedDistribution(prepared,id,checkpoint),checkpoint));
      }
      rankings.sort((a,b)=>(a.aicc??Infinity)-(b.aicc??Infinity));
      models.overall=rankings.find(model=>Number.isFinite(model.aicc))??null;
      if(!models.overall)warnings.push('No eligible distribution could be fitted.');
      else if(opts.diagnostics)diagnostics=await distributionDiagnostics(sorted,models.overall,models.overall.ad??null,
        {level:.95,test:'ad'},checkpoint);
    }
    if(!n)warnings.push('No eligible measurements for this period.');
    else if(opts.mode!=='nonnormal'&&!models.overall)warnings.push('Overall capability requires nonzero variation and at least two measurements.');
    if(opts.mode!=='nonnormal'&&!models.potential)warnings.push('The requested potential capability estimate could not be calculated.');
    const target=opts.specifications.target;
    const targetTest=target!==null&&mean!==null?{
      difference:finite(mean-target),
      p:opts.mode==='normal'&&!groups.size&&overall>0?studentTail((mean-target)/(overall/Math.sqrt(n)),n-1):null,
    }:null;
    const method=opts.mode==='nonnormal'?opts.indexMethod:'normal';
    const approved=evaluateSpec(opts.specifications,values,models,method);
    const spreadIntervals=opts.mode==='nonnormal'?null:{
      pp:normalSpreadInterval(approved.overall?.potential,n-1),
      cp:opts.mode==='normal'&&groups.size?normalSpreadInterval(approved.potential?.potential,n-groups.size):null,
    };
    results.push({key,label,n,mean,overall,variation,models,rankings,diagnostics,warnings,targetTest,spreadIntervals,
      values:Float64Array.from(values),rows:Uint32Array.from(rows),
      approved,
      scenario:opts.scenario?evaluateSpec(opts.scenario,values,models,method):null});
  }
  onProgress?.(end-start,end-start);
  return {schemaVersion:1,request,result:{measurement:measurement.column.name,unit:measurement.column.unit??null,
    periodColumn:period?.column.name??null,excluded,otherPeriod,periods:results}};
}
