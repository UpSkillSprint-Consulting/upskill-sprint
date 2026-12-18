import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {marginalDistribution} from './scatter-marginal-distributions.mjs';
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
  const model=await marginalDistribution(values,'kde',checkpoint,smoothing);
  if(!model)return null;
  const {scale,bandwidth,pdf}=model;
  // Draw the Gaussian tails and express probability density in the worksheet's original units.
  const start=values[0]/scale-4*bandwidth,end=values.at(-1)/scale+4*bandwidth;
  const curve=[];
  const steps=384;
  for(let i=0;i<=steps;i++){
    const fraction=i/steps,z=start*(1-fraction)+end*fraction;
    const x=z*scale,y=pdf(z)/scale;
    if(!Number.isFinite(y))return null;
    if(Number.isFinite(x)&&(!curve.length||x>curve.at(-1)[0]))curve.push([x,y]);
  }
  return curve.length>1&&curve.some(([,y])=>y>0)?curve:null;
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
  const groups=boxes.map(({primary,n,curve})=>({key:primary.key,label:primary.label,n,curve}));
  return {...output,request,result:{groups,unit,measurementLabel}};
}
