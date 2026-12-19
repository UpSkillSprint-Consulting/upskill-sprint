import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {densityRug,gaussianDensity} from './density-kernel.mjs';
import {checkFields} from './validation-policy.mjs';

export const DENSITY_PLOT='density';
const INVALID='INVALID_STATISTICAL_REQUEST';

export function normalizeDensityOptions(input,firstColumn){
  checkFields(input,['layout','columnIds','categoryColumnId','groupKeys','listGroups','smoothing'],INVALID);
  const {smoothing=1,...grouping}=input;
  if(!Number.isFinite(smoothing)||smoothing<.25||smoothing>4)
    throw new DataError(INVALID,'Choose a smoothing multiplier between 0.25 and 4.');
  const {layout,columnIds,categoryColumnId,groupKeys,listGroups}=normalizeBoxPlotOptions(grouping,firstColumn);
  return {layout,columnIds,...(layout==='category'?{categoryColumnId,groupKeys}:{}),smoothing,...(listGroups?{listGroups}: {})};
}

async function densityCurve(values,{smoothing},checkpoint){
  return {...await gaussianDensity(values,smoothing,checkpoint),rug:densityRug(values)};
}

export function densityGroupingRequest(request){
  const {options,source}=request;
  const grouping=normalizeBoxPlotOptions({
    layout:options.layout,columnIds:options.columnIds,
    ...(options.layout==='category'?{categoryColumnId:options.categoryColumnId,groupKeys:options.groupKeys}:{}),
    points:'hidden',listGroups:options.listGroups??false,
  },source.columnId);
  return {...request,options:{...grouping,smoothing:options.smoothing}};
}

export async function computeDensityPlot(dataset,request,control){
  const output=await computeBoxPlot(dataset,densityGroupingRequest(request),control,densityCurve);
  if(request.options.listGroups)return {...output,request};
  const {boxes,unit,measurementLabel}=output.result;
  const groups=boxes.map(({primary,n,curve})=>({key:primary.key,label:primary.label,n,...curve}));
  return {...output,request,result:{groups,unit,measurementLabel}};
}
