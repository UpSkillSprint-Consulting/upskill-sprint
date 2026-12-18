import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {computeViolinPlot,normalizeViolinPresentation} from './violin-plot.mjs';

export const BOX_VIOLIN='boxviolin';

export function normalizeBoxViolinOptions(input,firstColumn){
 const code='INVALID_STATISTICAL_REQUEST';
 if(!input||typeof input!=='object'||Array.isArray(input))throw new DataError(code,'Choose valid BoxViolin settings.');
 const {violin={},...box}=input;
 checkFields(violin,['arrangement','smoothing','showQuartiles','points','variableWidth'],code);
 const boxOptions=normalizeBoxPlotOptions(box,firstColumn);
 const {points='hidden',variableWidth=false}=violin;
 if(!['hidden','outliers','inside','outside'].includes(points)||typeof variableWidth!=='boolean')
  throw new DataError(code,'Choose valid Violin panel point and width settings.');
 return {...boxOptions,violin:{...normalizeViolinPresentation(violin,boxOptions),points,variableWidth}};
}

export function boxViolinDensityRequest(request){
 const {violin,summaryMode,connectMeans,groupedAxis,...shared}=request.options;
 return {...request,options:{...shared,...violin}};
}

export async function computeBoxViolin(dataset,request,control){
 const box=await computeBoxPlot(dataset,request,control);
 if(request.options.listGroups||!box.result.boxes.length)return box;
 const violin=await computeViolinPlot(dataset,boxViolinDensityRequest(request),control);
 return {...box,result:{...box.result,violin:violin.result.boxes}};
}
