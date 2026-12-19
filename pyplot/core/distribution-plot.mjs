import {computeBoxPlot,MAX_BOX_GROUPS,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {DISTRIBUTIONS,distributionDefinition,fitPreparedDistribution,prepareDistributionSample,inDistributionSupport,modelCdf,modelQuantile} from './distribution-fit.mjs';
import {checkFields} from './validation-policy.mjs';
import {distributionDiagnostics,FIT_TESTS} from './distribution-diagnostics.mjs';

export {DISTRIBUTION_PLOTS,isDistributionPlot} from './distribution-plot-kinds.mjs';

const INVALID='INVALID_STATISTICAL_REQUEST';
const DISPLAY_LIMIT=1600;
const allCandidates=DISTRIBUTIONS.map(({id})=>id);
export const distributionRankPosition=(start,end,n)=>((start+1+end)/2-.3)/(n+.4);
const invalid=message=>{throw new DataError(INVALID,message);};

export function normalizeDistributionOptions(input,firstColumn,method){
  checkFields(input,['layout','columnIds','categoryColumnId','groupKeys','listGroups','distribution','historical',
    'ecdfFit','probabilityFit','confidence','percent','percentile','lookup','comparisonCandidates','specLimits','diagnostics'],INVALID);
  const {distribution=method==='ecdf'?'none':'normal',historical,comparisonCandidates,
    ecdfFit=true,probabilityFit=true,confidence=0,percent=true,percentile=null,lookup=null,specLimits,diagnostics,...group}=input;
  const options=normalizeBoxPlotOptions(group,firstColumn);
  const model=distributionDefinition(distribution);
  if(!model&&distribution!=='auto'&&(distribution!=='none'||method!=='ecdf'))
    invalid('Choose a distribution or an available fit mode.');
  if([ecdfFit,probabilityFit,percent].some(value=>typeof value!=='boolean')||
     !Number.isFinite(confidence)||confidence!==0&&(confidence<.8||confidence>.999)||
     percentile!==null&&(!Number.isFinite(percentile)||percentile<=0||percentile>=100)||
     lookup!==null&&!Number.isFinite(lookup))invalid('Enter valid display, confidence, and percentile settings.');
  if(comparisonCandidates!==undefined&&(distribution!=='auto'||!Array.isArray(comparisonCandidates)||
     !comparisonCandidates.length||comparisonCandidates.length>allCandidates.length||
     new Set(comparisonCandidates).size!==comparisonCandidates.length||
     Array.from(comparisonCandidates).some(id=>!distributionDefinition(id))))
    invalid('Choose at least one distinct distribution to compare.');
  if(historical!==undefined){
    if(!model)invalid('Select one distribution before entering known parameters.');
    checkFields(historical,model.parameters,INVALID);
    if(model.parameters.some(key=>!Number.isFinite(historical[key]))||
       historical.scale<=0||historical.shape!==undefined&&historical.shape<=0)
      invalid('Enter finite parameters. Scale and shape must be positive.');
  }
  if(specLimits!==undefined){
    checkFields(specLimits,['lower','upper'],INVALID);
    const {lower,upper}=specLimits;
    if((lower===undefined&&upper===undefined)||Object.values(specLimits).some(value=>!Number.isFinite(value))||
       (lower!==undefined&&upper!==undefined&&lower>=upper))invalid('Enter valid specification limits in increasing order.');
  }
  if(diagnostics!==undefined){
    checkFields(diagnostics,['level','test'],INVALID);
    if(!model||!Number.isFinite(diagnostics.level)||diagnostics.level<.8||diagnostics.level>.95)
      invalid('For fitted diagnostics, choose one distribution and an interval confidence level from 80% to 95%.');
    if(diagnostics.test!==undefined&&(typeof diagnostics.test!=='string'||!Object.hasOwn(FIT_TESTS,diagnostics.test)))
      invalid('Choose a supported goodness-of-fit test.');
  }
  const {layout,columnIds,categoryColumnId,groupKeys,listGroups}=options;
  return {layout,columnIds,...(layout==='category'?{categoryColumnId,groupKeys}:{}),distribution,
    ...(historical?{historical:Object.fromEntries(model.parameters.map(key=>[key,historical[key]]))}:{}),
    ...(comparisonCandidates?{comparisonCandidates:allCandidates.filter(id=>comparisonCandidates.includes(id))}:{}),
    ecdfFit,probabilityFit,confidence,percent,percentile,lookup,...(specLimits?{specLimits:{...specLimits}}:{}),
    ...(diagnostics?{diagnostics:{level:diagnostics.level,test:diagnostics.test??'ad'}}:{}),...(listGroups?{listGroups:true}:{})};
}

export function distributionGroupingRequest(request){
  const {layout,columnIds,categoryColumnId,groupKeys,listGroups}=request.options;
  return {...request,options:normalizeBoxPlotOptions({layout,columnIds,
    ...(layout==='category'?{categoryColumnId,groupKeys}:{}),points:'hidden',listGroups:listGroups??false},request.source.columnId)};
}

async function fitGroup(values,options,checkpoint,candidateComplete){
  const {distribution,historical}=options;
  if(distribution==='none')return {model:null,ranking:[]};
  if(historical){
    const definition=distributionDefinition(distribution);
    return {model:{id:distribution,family:definition.family,parameters:historical,historical:true},ranking:[]};
  }
  const ids=distribution==='auto'?(options.comparisonCandidates??allCandidates):[distribution];
  const prepared=await prepareDistributionSample(values,checkpoint),fits=[];
  for(const id of ids){
    await checkpoint();
    fits.push(await fitPreparedDistribution(prepared,id,checkpoint));
    candidateComplete();
  }
  fits.sort((a,b)=>(a.aicc??Infinity)-(b.aicc??Infinity));
  return {model:fits.find(fit=>!fit.reason)??null,
    ranking:fits};
}

export async function distributionSeries(values,options,checkpoint,candidateComplete=()=>{}){
  // Box Plot evaluation supplies the sorted, eligible measurements for this group.
  const n=values.length,min=values[0],max=values[n-1];
  const {model,ranking}=await fitGroup(values,options,checkpoint,candidateComplete);
  const ecdf=[],points=[];
  const stride=Math.max(1,Math.ceil(n/DISPLAY_LIMIT));
  const limits=options.specLimits;
  let anderson=0,support=0,numericFailure=false,lookupCount=0,below=0,atOrBelowUpper=0,next=0,represented=0;
  for(let start=0;start<n;){
    const x=values[start];
    let end=start+1;
    while(end<n&&values[end]===x){
      if(end%2048===2047)await checkpoint();
      end++;
    }
    if(start===0||end===n||end>next){
      ecdf.push([x,end/n]);
      // Average rank for ties. Position (rank - 0.3)/(n + 0.4) avoids 0 and 1.
      points.push([x,distributionRankPosition(start,end,n),end-start]);
      represented+=end-start;
      next=end+stride-1;
    }
    if(options.lookup!==null&&x<=options.lookup)lookupCount=end;
    if(limits?.lower!==undefined&&x<limits.lower)below=end;
    if(limits?.upper!==undefined&&x<=limits.upper)atOrBelowUpper=end;
    if(model){
      const f=modelCdf(model,x),p=Math.min(1-1e-15,Math.max(1e-15,f));
      if(!inDistributionSupport(model,x))support+=end-start;
      if(!Number.isFinite(f))numericFailure=true;
      // Sum (2i-1) log F(x_i) and the reflected survival term over each tie.
      const count=end-start,weight=(end+start)*count;
      anderson+=weight*Math.log(p)+(2*n*count-weight)*Math.log1p(-p);
    }
    if(Math.floor(start/2048)!==Math.floor(end/2048))await checkpoint();
    start=end;
  }
  const p=options.percentile===null?null:options.percentile/100;
  const inverse=p===null?null:values[Math.max(0,Math.ceil(p*n)-1)];
  const fitted=p===null||!model?null:modelQuantile(model,p);
  const ad=model&&!support&&!numericFailure?Math.max(0,-n-anderson/n):null;
  const diagnostics=options.diagnostics?
    await distributionDiagnostics(values,model,ad,{...options.diagnostics,percentile:options.percentile},checkpoint):null;
  return {min,max,ecdf,points,model,ranking,support,
    ...(represented===n?{}:{exportValues:values}),
    ad,...(diagnostics?{diagnostics}:{}),...(limits?{spec:{below,above:limits.upper===undefined?0:n-atOrBelowUpper}}:{}),
    percentile:p===null?null:{empirical:inverse,fitted:Number.isFinite(fitted)?fitted:null},
    lookup:options.lookup===null?null:{empirical:lookupCount/n,fitted:model?modelCdf(model,options.lookup):null}};
}

export async function computeDistributionPlot(dataset,request,control){
  const grouping=distributionGroupingRequest(request);
  const comparing=request.options.distribution==='auto'&&!request.options.listGroups;
  const candidates=request.options.comparisonCandidates?.length??allCandidates.length;
  const expectedGroups=request.options.layout==='category'?request.options.groupKeys.length||MAX_BOX_GROUPS:request.options.columnIds.length;
  const total=1+candidates*expectedGroups;
  let completed=0,started=false;
  const progress=control?.onProgress;
  const output=await computeBoxPlot(dataset,grouping,comparing?{...control,onProgress(){
    if(!started)progress?.(0,total);
  }}:control,async(values,_,checkpoint)=>{
    if(comparing&&!started){started=true;completed=1;progress?.(completed,total);}
    return distributionSeries(values,request.options,checkpoint,()=>{
      if(comparing)progress?.(++completed,total);
    });
  });
  if(comparing)progress?.(total,total);
  if(request.options.listGroups)return {...output,request};
  const {boxes,unit,measurementLabel}=output.result;
  const groups=boxes.map(({primary,n,curve})=>({key:primary.key,label:primary.label,n,...curve}));
  return {...output,request,result:{groups,unit,measurementLabel}};
}

