import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {DISTRIBUTIONS,distributionDefinition,fitDistribution,fitPreparedDistribution,fitProbabilityGammaThreshold,modelCdf,modelQuantile,modelSurvival,prepareDistributionSample,probabilityFitModel} from './distribution-fit.mjs';
import {describeCandidate} from './distribution-fit-candidates.mjs';
import {probabilityPercentileEnvelope} from './capability-percentile-envelope.mjs';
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
export const CAPABILITY_ANALYSIS_DEFAULTS=Object.freeze({sigmaMultiple:6,confidenceLevel:95,confidenceSide:'two-sided'});
export const CAPABILITY_STAGES=Object.freeze({
  performance:'Process performance',capability:'Process capability',machine:'Machine performance',
});
export const CAPABILITY_PARAMETER_LABELS=Object.freeze({location:'Location',shape:'Shape',scale:'Scale',threshold:'Threshold'});
export const CAPABILITY_INDEX_INTERVAL_METHOD='Percentile bootstrap';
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

function parameterValues(input,definition,complete){
  checkFields(input,definition.parameters,code);
  const entries=Object.entries(input);
  if(!entries.length||complete&&entries.length!==definition.parameters.length||
    entries.some(([key,value])=>!Number.isFinite(value)||['shape','scale'].includes(key)&&value<=0))
    fail(complete?'Enter all finite historical parameters. Shape and scale must be positive.':
      'Enter at least one finite fixed parameter. Shape and scale must be positive.');
  return Object.fromEntries(entries);
}

function normalizeFitParameters(input,mode,distribution){
  if(input==null)return null;
  const definition=distributionDefinition(distribution);
  if(mode!=='nonnormal'||!definition)fail('Choose a specific nonnormal distribution before entering fit parameters.');
  checkFields(input,['source','values','columnId'],code);
  if(input.source==='column'){
    if(input.values!==undefined||typeof input.columnId!=='string'||!input.columnId.trim()||input.columnId.length>4096)
      fail('Choose a numeric historical parameter column.');
    return {source:'column',columnId:input.columnId};
  }
  if(!['manual','historical'].includes(input.source)||input.columnId!==undefined||!input.values)
    fail('Choose a valid fit parameter source.');
  return {source:input.source,values:parameterValues(input.values,definition,input.source==='historical')};
}

export function normalizeCapabilityOptions(input,columnId){
  checkFields(input,['mode','specifications','scenario','subgroupColumnId','subgroupSize','periodColumnId',
    'prior','current','distribution','indexMethod','diagnostics','additionalMeasurementIds','sigmaMultiple',
    'confidenceLevel','confidenceSide','fittedIndexIntervals','fitParameters','indexNaming','processStage'],code);
  const {mode='normal',scenario=null,subgroupColumnId=null,subgroupSize=null,periodColumnId=null,
    prior=null,current=null,distribution='auto',indexMethod='z',diagnostics=false,additionalMeasurementIds=[],
    sigmaMultiple=CAPABILITY_ANALYSIS_DEFAULTS.sigmaMultiple,confidenceLevel=CAPABILITY_ANALYSIS_DEFAULTS.confidenceLevel,
    confidenceSide=CAPABILITY_ANALYSIS_DEFAULTS.confidenceSide,fittedIndexIntervals=false,indexNaming='six-sigma',processStage='performance'}=input;
  if(!Array.isArray(additionalMeasurementIds))fail('Choose numeric worksheet columns for subgroups across columns.');
  const wide=additionalMeasurementIds.length>0;
  const ids=[...additionalMeasurementIds,...[subgroupColumnId,periodColumnId].filter(id=>id!==null)];
  const periodValue=value=>typeof value==='boolean'||Number.isFinite(value)||typeof value==='string'&&value.length>0&&value.length<=4096;
  if(!['normal','nonnormal','between-within'].includes(mode)||!['z','iso'].includes(indexMethod)||typeof diagnostics!=='boolean'||
    typeof fittedIndexIntervals!=='boolean'||fittedIndexIntervals&&mode!=='nonnormal'||
    distribution!=='auto'&&!DISTRIBUTIONS.some(model=>model.id===distribution)||
    ids.some(id=>typeof id!=='string'||!id.trim()||id.length>4096||id===columnId)||new Set(ids).size!==ids.length||
    subgroupSize!==null&&(!Number.isInteger(subgroupSize)||subgroupSize<2||subgroupSize>10000)||
    subgroupColumnId!==null&&subgroupSize!==null||wide&&(subgroupColumnId!==null||subgroupSize!==null)||
    mode==='between-within'&&!wide&&subgroupSize===null&&subgroupColumnId===null||
    (periodColumnId===null?prior!==null||current!==null:!periodValue(prior)||!periodValue(current)||prior===current))
    fail('Choose valid analysis options, distinct comparison periods, and a subgroup definition for Between/Within.');
  if(!Number.isFinite(sigmaMultiple)||sigmaMultiple<.1||sigmaMultiple>16)
    fail('Enter a sigma multiple from 0.1 to 16.');
  if(!Number.isFinite(confidenceLevel)||confidenceLevel<50||confidenceLevel>99.99||
    !['two-sided','lower','upper'].includes(confidenceSide))
    fail('Choose a confidence level from 50% to 99.99% and an interval direction.');
  if(!['six-sigma','aiag-vda'].includes(indexNaming)||!Object.hasOwn(CAPABILITY_STAGES,processStage)||
    indexNaming==='aiag-vda'&&mode!=='nonnormal')fail('Choose a valid nonnormal capability naming convention and process stage.');
  const fitParameters=normalizeFitParameters(input.fitParameters,mode,distribution);
  if(fitParameters?.source==='column'&&[columnId,...ids].includes(fitParameters.columnId))
    fail('Use a separate worksheet column for historical fit parameters.');
  return {mode,specifications:specifications(input.specifications??{}),scenario:scenario===null?null:specifications(scenario),
    subgroupColumnId,subgroupSize,periodColumnId,prior,current,distribution,indexMethod,diagnostics,
    additionalMeasurementIds:[...additionalMeasurementIds],sigmaMultiple,confidenceLevel,confidenceSide,
    ...(fittedIndexIntervals?{fittedIndexIntervals}:{}),
    ...(fitParameters?{fitParameters}:{}),...(indexNaming==='aiag-vda'?{indexNaming,processStage}:{})};
}

export function capabilityColumns(dataset,request){
  const positions=new Map(dataset.columns.map(({id},index)=>[id,index]));
  const role=(id,accept)=>{
    if(id===null)return null;
    const index=positions.get(id),column=dataset.columns[index];
    if(!column||!accept(column))fail('Capability columns must be compatible with the saved worksheet revision.');
    return {index,column};
  };
  if(dataset.schemaVersion!==request.source.datasetSchemaVersion||request.selection?.end>dataset.rowCount)
    fail('Capability Analysis requires the saved worksheet revision.');
  const measurements=[request.source.columnId,...(request.options.additionalMeasurementIds??[])].map(id=>role(id,isScatterMeasurement));
  if(new Set(measurements.map(({column})=>column.unit).filter(Boolean)).size>1)
    fail('Subgroup measurement columns must use the same units.');
  return {measurements,
    historical:role(request.options.fitParameters?.columnId??null,isScatterMeasurement),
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

function normalSpreadInterval(index,df,level,side){
  if(index===null||!Number.isFinite(index)||df<1)return null;
  function factor(probability){
    let low=0,high=2*df+128;
    for(let i=0;i<60;i++){
      const middle=(low+high)/2;
      if(gammaCdf(df/2,middle/2)<probability)low=middle;else high=middle;
    }
    return Math.sqrt((low+high)/2/df);
  }
  const tail=(1-level)/(side==='two-sided'?2:1);
  return [side==='upper'?null:finite(index*factor(tail)),side==='lower'?null:finite(index*factor(1-tail))];
}
function expected(model,lsl,usl){
  if(!model)return null;
  const below=lsl===null?null:finite(modelCdf(model,lsl));
  const above=usl===null?null:finite(modelSurvival(model,usl));
  if(lsl!==null&&below===null||usl!==null&&above===null)return null;
  return {below,above,total:(below??0)+(above??0)};
}

function indices(model,spec,method,k){
  if(!model)return null;
  const {lsl,usl,target}=spec;
  const tails=expected(model,lsl,usl);
  const normal=method==='normal';
  const center=normal?model.parameters.location:modelQuantile(model,.5);
  const halfSpread=normal?k/2*model.parameters.scale:null;
  const isoTail=method==='iso'?(k===6?.00135:gammaCdf(.5,k*k/8,true)/2):null;
  const low=isoTail===null?null:modelQuantile(model,isoTail);
  const high=isoTail===null?null:modelQuantile(model,1-isoTail);
  const side=(limit,tail,distance,spread)=>limit===null?null:finite(method==='z'?
    tail===null?NaN:-zQuantile(tail)/(k/2):distance/spread);
  const lower=side(lsl,tails?.below??null,center-lsl,halfSpread??center-low);
  const upper=side(usl,tails?.above??null,usl-center,halfSpread??high-center);
  const both=lsl!==null&&usl!==null;
  const potential=both?(method==='z'?
    finite(tails?(-zQuantile(tails.below)-zQuantile(tails.above))/k:NaN):
    finite((usl-lsl)/(normal?2*halfSpread:high-low))):null;
  const centered=both?lower===null||upper===null?null:Math.min(lower,upper):lower??upper;
  return {potential,centered,lower,upper,expected:tails,
    zBench:tails?finite(-zQuantile(tails.total)):null,
    zLower:tails?.below==null?null:finite(-zQuantile(tails.below)),
    zUpper:tails?.above==null?null:finite(-zQuantile(tails.above)),
    cpm:normal&&both&&target!==null?finite((usl-lsl)/(k*Math.hypot(model.parameters.scale,center-target))):null};
}

function evaluateSpec(spec,values,models,method,{sigmaMultiple,confidenceLevel,confidenceSide}){
  let below=0,above=0;
  for(const value of values){
    if(spec.lsl!==null&&value<spec.lsl)below++;
    if(spec.usl!==null&&value>spec.usl)above++;
  }
  return {spec,observed:{below:spec.lsl===null?null:below,above:spec.usl===null?null:above,total:below+above,
    interval:values.length?empiricalConfidenceInterval(below+above,values.length,confidenceLevel/100,confidenceSide):null},
    overall:indices(models.overall,spec,method,sigmaMultiple),potential:indices(models.potential,spec,'normal',sigmaMultiple)};
}

// Resample whole source rows so replicate measurements from a subgroup stay together.
async function fittedCapabilityIntervals(values,rows,model,evaluations,opts,checkpoint){
  if(!model)return {reason:'A valid distribution fit is required.'};
  if(model.historical)return {reason:'All fit parameters are fixed. No sampling uncertainty was estimated for them.'};
  const starts=[0];
  for(let i=1;i<rows.length;i++)if(rows[i]!==rows[i-1])starts.push(i);
  const rowCount=starts.length;
  if(rowCount<8)return {reason:'At least eight independent source rows are required.'};
  starts.push(rows.length);
  let maxRowSize=1;
  for(let row=0;row<rowCount;row++)maxRowSize=Math.max(maxRowSize,starts[row+1]-starts[row]);
  const capacity=rowCount*maxRowSize;
  const replicates=Math.min(1999,Math.floor(2_000_000/capacity));
  const tail=(1-opts.confidenceLevel/100)/(opts.confidenceSide==='two-sided'?2:1);
  if(replicates<399||replicates*tail<8)
    return {reason:'The resampling budget cannot resolve this confidence level for the sample size.'};

  const keys=['potential','centered','lower','upper','zBench','zLower','zUpper'];
  const targets=evaluations.map(entry=>Object.fromEntries(keys.filter(key=>Number.isFinite(entry.overall?.[key])).map(key=>[key,[]])));
  const sample=new Float64Array(capacity);
  let seed=0x791fa932,usable=0;
  for(let replicate=0;replicate<replicates;replicate++){
    await checkpoint();
    let length=0;
    for(let row=0;row<rowCount;row++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const chosen=Math.floor(seed/4294967296*rowCount);
      for(let i=starts[chosen];i<starts[chosen+1];i++)sample[length++]=values[i];
    }
    const sorted=sample.subarray(0,length).sort();
    const fit=await fitDistribution(sorted,model.id,checkpoint,model.fixed);
    if(fit.reason)continue;
    usable++;
    for(const [i,entry] of evaluations.entries()){
      const estimates=indices(fit,entry.spec,opts.indexMethod,opts.sigmaMultiple);
      for(const [key,draws] of Object.entries(targets[i])){
        if(Number.isFinite(estimates[key]))draws.push(estimates[key]);
      }
    }
  }

  if(usable<.9*replicates)return {reason:'Too few resamples produced a valid distribution fit.',replicates,usable};
  for(const [i,target] of targets.entries()){
    const intervals={};
    for(const [key,draws] of Object.entries(target)){
      // Omit poorly resolved tails and indices that are frequently undefined in the resamples.
      if(draws.length*tail<8||usable-draws.length>usable*tail/2)continue;
      draws.sort((a,b)=>a-b);
      const quantile=p=>{
        const offset=p*(draws.length-1),lo=Math.floor(offset),weight=offset-lo;
        return draws[lo]*(1-weight)+draws[Math.ceil(offset)]*weight;
      };
      intervals[key]=[opts.confidenceSide==='upper'?null:quantile(tail),
        opts.confidenceSide==='lower'?null:quantile(1-tail)];
    }
    evaluations[i].fittedIntervals=intervals;
  }
  const partial=targets.some((target,i)=>Object.keys(target).length!==Object.keys(evaluations[i].fittedIntervals).length);
  const any=evaluations.some(entry=>Object.keys(entry.fittedIntervals).length);
  return {replicates,usable,...(partial||!any?{reason:any?'Some fitted indices had too few finite bootstrap estimates.':
    'No fitted index had enough finite bootstrap estimates.'}:{})};
}

export async function computeCapability(dataset,request,{signal,onProgress}={}){
  const {measurements,subgroup,period,historical}=capabilityColumns(dataset,request),reader=datasetReader(dataset);
  const wide=measurements.length>1;
  const opts=request.options,start=request.selection?.start??0,end=request.selection?.end??reader.rowCount;
  const periods=period?[['prior',opts.prior],['current',opts.current]]:[['all',null]];
  const strata=new Map(periods.map(([key,label])=>[key,{key,label,values:[],rows:[],measurementIndices:[],groups:new Map()}]));
  const validate=({column,index})=>createObservationValidator(column,column.validationPolicy??dataset.validationPolicy,reader.storedType(index));
  const validMeasurements=measurements.map(validate),validPeriod=period?validate(period):null,validSubgroup=subgroup?validate(subgroup):null;
  let fixed=opts.fitParameters?.values;
  if(historical){
    const definition=distributionDefinition(opts.distribution),valid=validate(historical);
    const keys=definition.parameters;
    if(reader.rowCount<keys.length)fail('The historical column must contain all required fit parameters.');
    const entries=keys.map((key,index)=>{
      const value=reader.value(index,historical.index);
      if(!Number.isFinite(value)||valid(value).state!=='valid')
        fail('Enter a valid '+key+' in source row '+(index+1)+' of the historical parameter column.');
      return [key,value];
    });
    fixed=parameterValues(Object.fromEntries(entries),definition,true);
  }
  // Rows are counted as shown, so a filter closes the gaps between rows and fills fixed-size subgroups.
  const places=new Map();
  let excluded=0,otherPeriod=0,place=-1,last=-Infinity;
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
    if(reader.hidden(row))continue;
    place++;
    const periodValue=period?reader.value(row,period.index):null;
    const groupValue=wide?row:subgroup?reader.value(row,subgroup.index):opts.subgroupSize?Math.floor(place/opts.subgroupSize):null;
    if(period&&(missing(periodValue)||validPeriod(periodValue).state!=='valid')||
       subgroup&&(missing(groupValue)||validSubgroup(groupValue).state!=='valid')){
      excluded+=measurements.length;continue;
    }
    const stratum=strata.get(period?periodValue===opts.prior?'prior':periodValue===opts.current?'current':'other':'all');
    for(const [i,measurement] of measurements.entries()){
      const value=reader.value(row,measurement.index);
      if(!Number.isFinite(value)||validMeasurements[i](value).state!=='valid'){excluded++;continue;}
      if(!stratum){otherPeriod++;continue;}
      stratum.values.push(value);stratum.rows.push(row+1);places.set(row+1,place);
      if(wide)stratum.measurementIndices.push(i);
      if(groupValue!==null&&opts.mode!=='nonnormal'){
        if(!stratum.groups.has(groupValue))stratum.groups.set(groupValue,[]);
        stratum.groups.get(groupValue).push(value);
      }
    }
  }
  const results=[];
  for(const {key,label,values,rows,groups,measurementIndices} of strata.values()){
    const {n,mean,m2}=moments(values,0);
    const overall=n>1&&m2!==null?finite(Math.sqrt(m2/(n-1))):null;
    const variation=groups.size&&opts.mode!=='nonnormal'?subgroupSigma(groups,n,mean):
      {within:null,between:null,combined:null,subgroups:groups.size};
    if(!groups.size&&opts.mode==='normal'){
      let sum=0,count=0;
      for(let i=1;i<n;i++)if(places.get(rows[i])===places.get(rows[i-1])+1){sum+=Math.abs(values[i]-values[i-1]);count++;}
      if(count)variation.within=finite(sum/count/1.1283791670955126);
    }
    const models={overall:overallModel(mean,overall),
      potential:opts.mode==='nonnormal'?null:overallModel(mean,opts.mode==='between-within'?variation.combined:variation.within)};
    const warnings=[],rankings=[];
    let diagnostics=null,prepared;
    if(opts.mode==='nonnormal'){
      const sorted=Float64Array.from(values).sort();
      prepared=await prepareDistributionSample(sorted,checkpoint);
      const ids=opts.distribution==='auto'?DISTRIBUTIONS.map(({id})=>id):[opts.distribution];
      for(const id of ids){
        await checkpoint();
        rankings.push(await describeCandidate(sorted,await fitPreparedDistribution(prepared,id,checkpoint,fixed),checkpoint));
      }
      rankings.sort((a,b)=>(a.aicc??Infinity)-(b.aicc??Infinity));
      models.overall=rankings.find(model=>!model.reason&&(model.historical||Number.isFinite(model.aicc)))??null;
      if(!models.overall)warnings.push(opts.fitParameters&&rankings[0]?.reason?
        rankings[0].reason:'No eligible distribution could be fitted.');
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
    const approved=evaluateSpec(opts.specifications,values,models,method,opts);
    const scenario=opts.scenario?evaluateSpec(opts.scenario,values,models,method,opts):null;
    const fittedIntervalStatus=opts.fittedIndexIntervals?await fittedCapabilityIntervals(values,rows,models.overall,
      scenario?[approved,scenario]:[approved],opts,checkpoint):null;
    let probabilityModel=probabilityFitModel(opts.mode==='nonnormal'?models.overall:
      overallModel(mean,overall*Math.sqrt((n-1)/n)),n);
    if(probabilityModel?.id==='gamma-3')probabilityModel=await fitProbabilityGammaThreshold(probabilityModel,prepared,checkpoint);
    const diagnosticGroups=opts.mode!=='nonnormal'&&groups.size?[...groups.values()]:null;
    const diagnosticValues=diagnosticGroups?.flat()??values;
    const diagnosticRows=diagnosticGroups?.flatMap((group,index)=>group.map(()=>index))??rows;
    const percentileEnvelope=probabilityModel&&probabilityModel.id!=='weibull'?
      await probabilityPercentileEnvelope(probabilityModel,diagnosticValues,diagnosticRows,checkpoint):null;
    const diagnosticGroupSquares=diagnosticGroups?.reduce((sum,group)=>sum+group.length**2,0);
    const level=opts.confidenceLevel/100;
    const spreadIntervals=opts.mode==='nonnormal'?null:{
      pp:normalSpreadInterval(approved.overall?.potential,n-1,level,opts.confidenceSide),
      cp:opts.mode==='normal'&&groups.size?normalSpreadInterval(approved.potential?.potential,n-groups.size,level,opts.confidenceSide):null,
    };
    results.push({key,label,n,mean,overall,variation,models,rankings,diagnostics,warnings,targetTest,spreadIntervals,
      values:Float64Array.from(values),rows:Uint32Array.from(rows),
      ...(wide?{measurementIndices:Uint32Array.from(measurementIndices)}:{}),
      approved,scenario,probabilityModel,diagnosticGroupSquares,
      ...(fittedIntervalStatus?{fittedIntervalStatus}:{}),...(percentileEnvelope?{percentileEnvelope}:{})});
  }
  onProgress?.(end-start,end-start);
  const primary=measurements[0].column;
  return {schemaVersion:1,request,result:{measurement:wide?'Subgroup measurements':primary.name,
    unit:measurements.every(({column})=>column.unit===primary.unit)?primary.unit??null:null,
    ...(wide?{measurementColumns:measurements.map(({column:{id,name}})=>({id,name}))}:{}),
    periodColumn:period?.column.name??null,excluded,otherPeriod,periods:results}};
}
