import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {collectOrderedControlData,imrColumns,imrSignals,normalizeImrOptions,stageOverride} from './imr.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';
import {pChartDiagnostic,uChartDiagnostic} from './u-chart-diagnostic.mjs';

export const C_CHART='c-chart';
export const C_CHART_NAME='C Chart';
export const U_CHART='u-chart';
export const U_CHART_NAME='U Chart';
export const P_CHART='p-chart';
export const P_CHART_NAME='P Chart';
export const NP_CHART='np-chart';
export const NP_CHART_NAME='NP Chart';
export const isBinomialChart=method=>method===P_CHART||method===NP_CHART;
export const isSizedDefectChart=method=>method===U_CHART||isBinomialChart(method);
export const isDefectChart=method=>method===C_CHART||isSizedDefectChart(method);
const code='INVALID_C_CHART_OPTIONS';
const fail=message=>{throw new DataError(code,message);};
const commonFields=['measurements','groupColumnId','stageColumnId','stageStart','stageValues','stampColumnIds',
 'rowMode','rows','leaveGaps','condition','estimateMode','estimateRows','historical','stageHistorical',
 'individualRules','sigmaGuides','individualBounds','last','allStageLabels','testReport'];
export const C_RULE_INTERVALS=[[1,6],[7,11],[5,8],[12,14]];
const countLimit={center:null,scale:null,lower:null,upper:null};

function normalizeDefectChartOptions(input,columnId,method){
 const proportion=isBinomialChart(method),rate=isSizedDefectChart(method);
 const rateFields=rate?['exposureSize','limitsSize']:[];
 checkFields(input,[...commonFields,'exposureColumnId','historicalMeanColumnId',...rateFields],code);
 const {exposureColumnId=null,historicalMeanColumnId=null,exposureSize=null,limitsSize=null,...common}=input;
 if(common.historical)checkFields(common.historical,['mean'],code);
 const overrides=Array.isArray(common.stageHistorical)?common.stageHistorical:[];
 for(const item of overrides){
  checkFields(item,['stage','startRow','mean',...(rate?['estimate']:[])],code);
  if(item.estimate!==undefined&&(item.estimate!==true||item.mean!=null))
   fail('An estimated stage cannot have a historical defect rate.');
 }
 if(rate&&Array.isArray(common.stageHistorical))
  common.stageHistorical=overrides.map(({estimate,...stage})=>stage);
 const base=normalizeImrOptions(common,columnId);
 if(!base.measurements.length)fail(proportion?'Choose at least one defective count column.':'Choose at least one defect count column.');
 for(const id of [exposureColumnId,historicalMeanColumnId])
  if(id!==null&&(typeof id!=='string'||!id.trim()||id.length>4096||base.measurements.includes(id)))
   fail('Choose a separate numeric column for exposure or historical means.');
 if(base.stageHistorical.length&&!base.stageColumnId)fail('Choose a stage column before setting stage means.');
 if(historicalMeanColumnId!==null&&(base.historical.mean!==null||base.stageHistorical.length))
  fail('Choose worksheet historical means or enter the historical means manually.');
 if([base.historical,...base.stageHistorical].some(item=>item.mean!==null&&item.mean<0))
  fail('Historical defect means must be zero or positive.');
 if(proportion&&[base.historical,...base.stageHistorical].some(item=>item.mean>1))
  fail('Historical proportions must be between 0 and 1.');
 for(const {id,k} of base.individualRules){
  const interval=C_RULE_INTERVALS[id-1];
  if(!interval||k<interval[0]||k>interval[1])
   fail(interval?'Enter K from '+interval.join(' to ')+' for Test '+id+'.':
    (method===NP_CHART?NP_CHART_NAME:proportion?P_CHART_NAME:rate?U_CHART_NAME:C_CHART_NAME)+' supports Tests 1 through 4.');
 }
 if(base.individualBounds.lower<0||base.individualBounds.upper!==null&&base.individualBounds.upper<=0)
  fail('Display bounds for defect counts must be nonnegative, with a positive upper bound.');
 if(method===P_CHART&&(base.individualBounds.lower>1||base.individualBounds.upper>1))
  fail('Enter display bounds as proportions between 0 and 1.');
 const options=Object.fromEntries(commonFields.map(key=>[key,base[key]]));
 options.historical={mean:base.historical.mean};
 options.stageHistorical=base.stageHistorical.map(({sigma,...item},index)=>
  rate&&overrides[index].estimate?{...item,estimate:true}:item);
 if(rate){
  if((exposureColumnId===null)===(exposureSize===null))fail('Choose an exposure column or enter a constant subgroup size.');
  for(const size of [exposureSize,limitsSize])
   if(size!==null&&(!Number.isFinite(size)||size<=0||proportion&&!Number.isSafeInteger(size)))
    fail(proportion?'Enter a positive whole-number subgroup size.':'Enter a positive subgroup size.');
 }
 return {...options,exposureColumnId,historicalMeanColumnId,...(rate?{exposureSize,limitsSize}:{})};
}
export const normalizeCChartOptions=(input,columnId)=>normalizeDefectChartOptions(input,columnId,C_CHART);
export const normalizeUChartOptions=(input,columnId)=>normalizeDefectChartOptions(input,columnId,U_CHART);
export const normalizePChartOptions=(input,columnId)=>normalizeDefectChartOptions(input,columnId,P_CHART);
export const normalizeNpChartOptions=(input,columnId)=>normalizeDefectChartOptions(input,columnId,NP_CHART);

export function pChartDisplayBoundError(stage,bounds,countScale=false){
 if(bounds.lower===null&&bounds.upper===null)return null;
 const points=countScale?stage.points:[stage];
 if(points.some(({i})=>i.center!==null&&bounds.lower!==null&&bounds.lower>i.center))
  return 'The lower display bound exceeds the center line';
 if(points.some(({i})=>i.center!==null&&bounds.upper!==null&&bounds.upper<i.center))
  return 'The upper display bound is below the center line';
 return null;
}

export function cChartColumns(dataset,request){
 const shared=imrColumns(dataset,request);
 const numericIndex=id=>{
  if(id===null)return null;
  const index=dataset.columns.findIndex(column=>column.id===id&&isScatterMeasurement(column));
  if(index<0)fail('Choose an available numeric column for exposure or historical means.');
  return index;
 };
 return {...shared,exposure:numericIndex(request.options.exposureColumnId),
  history:numericIndex(request.options.historicalMeanColumnId)};
}

export async function computeDefectChart(dataset,request,context){
 const {exposure,history}=cChartColumns(dataset,request);
 const {method,options}=request;
 const reader=datasetReader(dataset),exposures=new WeakMap(),rate=isSizedDefectChart(method);
 const proportion=isBinomialChart(method),countScale=method===NP_CHART;
 const warningPrefix=method.replace('-','_').toUpperCase()+'_';
 const exposureAt=row=>exposure===null?options.exposureSize:reader.value(row,exposure);
 const {panels,stageOptions,stampLabels}=await collectOrderedControlData(dataset,request,context,(count,row,_column,stream)=>{
  if(!Number.isSafeInteger(count)||count<0)
   fail('Defect counts must be nonnegative whole numbers. Check worksheet row '+(row+1)+'.');
  if(exposure===null&&!proportion)return;
  const amount=exposureAt(row);
  if(rate&&amount===null)return;
  if(!Number.isFinite(amount)||amount<=0)fail('Enter positive inspection exposure at worksheet row '+(row+1)+'.');
  if(proportion&&!Number.isSafeInteger(amount))fail('Subgroup sizes must be positive whole numbers. Check worksheet row '+(row+1)+'.');
  if(proportion&&count>amount)fail('The defective count exceeds the subgroup size at worksheet row '+(row+1)+'.');
  if(rate)return;
  if(exposures.has(stream)&&amount!==exposures.get(stream))
   fail('Inspection exposure differs at worksheet row '+(row+1)+'. Use a U Chart for unequal exposure.');
  exposures.set(stream,amount);
 });
 const k=options.individualRules.find(test=>test.id===1)?.k??3;
 let included=0;
 const warnings=new Set();
 for(const panel of panels){
  let minExposure=Infinity,maxExposure=0;
  if(rate)panel.unit='';
  panel.stages=panel.stages.map((phase,index)=>{
   const {points}=phase;
   let estimationCount=0,average=0,totalDefects=0,totalExposure=0;
   for(const point of points){
    if(rate){
     const exposure=exposureAt(point.row-1);
     point.exposure=Number.isFinite(exposure)&&exposure>0?exposure:null;
     if(point.raw===null)continue;
     if(point.exposure===null){warnings.add(warningPrefix+'MISSING_EXPOSURE');continue;}
     minExposure=Math.min(minExposure,point.exposure);
     maxExposure=Math.max(maxExposure,point.exposure);
    }
    if(point.raw===null)continue;
    included++;
    if(point.estimate){
     average+=(point.raw-average)/++estimationCount;
     if(rate){totalDefects+=point.raw;totalExposure+=point.exposure;}
    }
   }
   const stored=history===null?null:index<reader.rowCount?reader.value(index,history):null;
   if(history!==null&&!(rate&&stored===null)&&(!Number.isFinite(stored)||stored<0||proportion&&stored>1))
    fail((proportion?'Enter a historical proportion between 0 and 1':'Enter a nonnegative historical mean')+
     ' in worksheet row '+(index+1)+' for stage '+phase.label+'.');
   const override=stageOverride(stageOptions.stageHistorical,phase);
   const historical=override?.estimate?null:override?.mean??options.historical.mean??stored;
   if(rate&&!Number.isFinite(totalExposure))fail('The total baseline exposure exceeds the supported numeric range.');
   const center=historical??(estimationCount?(rate?totalDefects/totalExposure:average):null);
   if(rate){
    if(center!==null&&!Number.isFinite(center))fail('The estimated defect rate exceeds the supported numeric range.');
    const entries=points.map(point=>{
     const size=options.limitsSize??point.exposure;
     const missing=point.raw===null||point.exposure===null;
     const pointCenter=countScale?center===null||size===null?null:center*size:center;
     const variance=proportion?center*(1-center):center;
     const scale=center===null||missing?null:countScale?Math.sqrt(size*variance):Math.sqrt(variance)/Math.sqrt(size);
     const ceiling=countScale?size:proportion?1:Infinity;
     const i=scale===null?{...countLimit,center:pointCenter}:{center:pointCenter,scale,
      lower:Math.max(0,pointCenter-k*scale),upper:Math.min(ceiling,pointCenter+k*scale)};
     const value=missing?null:countScale?point.raw:point.raw/point.exposure;
     if((value!==null&&!Number.isFinite(value))||(i.upper!==null&&!Number.isFinite(i.upper)))
      fail('A defect rate or control limit exceeds the supported numeric range.');
     if(center!==null&&!missing&&(proportion?Math.min(center,1-center):center)*point.exposure<.5)
      warnings.add(warningPrefix+'LOW_EXPECTED_COUNT');
     return {...point,exposure:point.exposure??null,value,i,mrSignals:[]};
    });
    const values=entries.map(point=>point.value);
    // Use defective proportions for binomial trends when subgroup sizes vary.
    const checkDirections=countScale&&options.individualRules.some(rule=>rule.id===3||rule.id===4);
    const directionValues=checkDirections?entries.map(point=>point.value===null?null:point.raw/point.exposure):values;
    const flags=imrSignals(values,entries.map(point=>point.i),options.individualRules,
     {countRuns:true,pointRuns:proportion,directionValues});
    if(historical===null&&estimationCount<20)warnings.add(warningPrefix+'PRELIMINARY_BASELINE');
    if(center===null)warnings.add(warningPrefix+'LIMITS_UNAVAILABLE');
    return {...phase,i:{...countLimit,center},estimationCount,historicalMean:historical!==null,
     totalDefects,totalExposure,diagnostic:proportion?pChartDiagnostic(entries):uChartDiagnostic(entries),
     points:entries.map((point,index)=>({...point,iSignals:flags[index]}))};
   }
   const scale=center===null?null:Math.sqrt(center);
   const i=center===null?countLimit:{center,scale,lower:Math.max(0,center-k*scale),upper:center+k*scale};
   const flags=imrSignals(points.map(point=>point.raw),i,options.individualRules,{countRuns:true});
   if(historical===null&&estimationCount<20)warnings.add('C_CHART_PRELIMINARY_BASELINE');
   if(center!==null&&center<.5)warnings.add('C_CHART_LOW_MEAN');
   if(center===null)warnings.add('C_CHART_LIMITS_UNAVAILABLE');
   return {...phase,i,estimationCount,historicalMean:historical!==null,
    points:points.map((point,index)=>({...point,value:point.raw,iSignals:flags[index],mrSignals:[]}))};
  });
  if(rate&&options.limitsSize!==null&&maxExposure>0&&(maxExposure-minExposure)/maxExposure>.25)
   warnings.add(warningPrefix+'FIXED_SIZE_VARIATION');
 }
 if(!included)warnings.add('NO_ELIGIBLE_OBSERVATIONS');
 return {schemaVersion:1,request,result:{panels,stampLabels},observations:{included},warnings:[...warnings]};
}
