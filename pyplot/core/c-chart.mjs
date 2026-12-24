import {datasetReader} from './dataset.mjs';
import {DataError} from './data-error.mjs';
import {collectOrderedControlData,imrColumns,imrSignals,normalizeImrOptions,stageOverride} from './imr.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';

export const C_CHART='c-chart';
export const C_CHART_NAME='C Chart';
const code='INVALID_C_CHART_OPTIONS';
const fail=message=>{throw new DataError(code,message);};
const commonFields=['measurements','groupColumnId','stageColumnId','stageStart','stageValues','stampColumnIds',
 'rowMode','rows','leaveGaps','condition','estimateMode','estimateRows','historical','stageHistorical',
 'individualRules','sigmaGuides','individualBounds','last','allStageLabels','testReport'];
export const C_RULE_INTERVALS=[[1,6],[7,11],[5,8],[12,14]];
const countLimit={center:null,scale:null,lower:null,upper:null};

export function normalizeCChartOptions(input,columnId){
 checkFields(input,[...commonFields,'exposureColumnId','historicalMeanColumnId'],code);
 const {exposureColumnId=null,historicalMeanColumnId=null,...common}=input;
 if(common.historical)checkFields(common.historical,['mean'],code);
 for(const item of Array.isArray(common.stageHistorical)?common.stageHistorical:[])
  checkFields(item,['stage','startRow','mean'],code);
 const base=normalizeImrOptions(common,columnId);
 if(!base.measurements.length)fail('Choose at least one defect count column.');
 for(const id of [exposureColumnId,historicalMeanColumnId])
  if(id!==null&&(typeof id!=='string'||!id.trim()||id.length>4096||base.measurements.includes(id)))
   fail('Choose a separate numeric column for exposure or historical means.');
 if(base.stageHistorical.length&&!base.stageColumnId)fail('Choose a stage column before setting stage means.');
 if(historicalMeanColumnId!==null&&(base.historical.mean!==null||base.stageHistorical.length))
  fail('Choose worksheet historical means or enter the historical means manually.');
 if([base.historical,...base.stageHistorical].some(item=>item.mean!==null&&item.mean<0))
  fail('Historical defect means must be zero or positive.');
 for(const {id,k} of base.individualRules){
  const interval=C_RULE_INTERVALS[id-1];
  if(!interval||k<interval[0]||k>interval[1])
   fail(interval?'Enter K from '+interval.join(' to ')+' for C Chart Test '+id+'.':'C Chart supports Tests 1 through 4.');
 }
 if(base.individualBounds.lower<0||base.individualBounds.upper!==null&&base.individualBounds.upper<=0)
  fail('Display bounds for defect counts must be nonnegative, with a positive upper bound.');
 const options=Object.fromEntries(commonFields.map(key=>[key,base[key]]));
 options.historical={mean:base.historical.mean};
 options.stageHistorical=base.stageHistorical.map(({sigma,...item})=>item);
 return {...options,exposureColumnId,historicalMeanColumnId};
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

export async function computeCChart(dataset,request,context){
 const {exposure,history}=cChartColumns(dataset,request);
 const reader=datasetReader(dataset),exposures=new WeakMap(),options=request.options;
 const {panels,stageOptions,stampLabels}=await collectOrderedControlData(dataset,request,context,(count,row,_column,stream)=>{
  if(!Number.isSafeInteger(count)||count<0)
   fail('Defect counts must be nonnegative whole numbers. Check worksheet row '+(row+1)+'.');
  if(exposure===null)return;
  const amount=reader.value(row,exposure);
  if(!Number.isFinite(amount)||amount<=0)fail('Enter positive inspection exposure at worksheet row '+(row+1)+'.');
  if(exposures.has(stream)&&amount!==exposures.get(stream))
   fail('Inspection exposure differs at worksheet row '+(row+1)+'. Use a U Chart for unequal exposure.');
  exposures.set(stream,amount);
 });
 const k=options.individualRules.find(test=>test.id===1)?.k??3;
 let included=0;
 const warnings=new Set();
 for(const panel of panels){
  panel.stages=panel.stages.map((phase,index)=>{
   const {points}=phase;
   let estimationCount=0,average=0;
   for(const point of points){
    if(point.raw===null)continue;
    included++;
    if(point.estimate)average+=(point.raw-average)/++estimationCount;
   }
   const stored=history===null?null:index<reader.rowCount?reader.value(index,history):null;
   if(history!==null&&(!Number.isFinite(stored)||stored<0))
    fail('Enter a nonnegative historical mean in worksheet row '+(index+1)+' for stage '+phase.label+'.');
   const historical=stageOverride(stageOptions.stageHistorical,phase)?.mean??options.historical.mean??stored;
   const center=historical??(estimationCount?average:null);
   const scale=center===null?null:Math.sqrt(center);
   const i=center===null?countLimit:{center,scale,lower:Math.max(0,center-k*scale),upper:center+k*scale};
   const flags=imrSignals(points.map(point=>point.raw),i,options.individualRules,{countRuns:true});
   if(historical===null&&estimationCount<20)warnings.add('C_CHART_PRELIMINARY_BASELINE');
   if(center!==null&&center<.5)warnings.add('C_CHART_LOW_MEAN');
   if(center===null)warnings.add('C_CHART_LIMITS_UNAVAILABLE');
   return {...phase,i,estimationCount,historicalMean:historical!==null,
    points:points.map((point,index)=>({...point,value:point.raw,iSignals:flags[index],mrSignals:[]}))};
  });
 }
 if(!included)warnings.add('NO_ELIGIBLE_OBSERVATIONS');
 return {schemaVersion:1,request,result:{panels,stampLabels},observations:{included},warnings:[...warnings]};
}
