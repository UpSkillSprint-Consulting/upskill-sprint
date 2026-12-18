import {DataError} from './data-error.mjs';
import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {distributionCurve,marginalDistribution} from './scatter-marginal-distributions.mjs';

export const VIOLIN_PLOT='violin';
const invalid=message=>{throw new DataError('INVALID_STATISTICAL_REQUEST',message);};

export function normalizeViolinOptions(input,firstColumn){
 if(!input||typeof input!=='object'||Array.isArray(input))invalid('Choose valid Violin Plot settings.');
 const {arrangement='side-by-side',smoothing=1,showQuartiles=true,splitLeft,...grouping}=input;
 const options=normalizeBoxPlotOptions({points:'hidden',...grouping},firstColumn);
 if(options.summaryMode||options.groupedAxis||options.connectMeans||options.groupingColumnIds)
  invalid('Choose valid Violin Plot settings.');
 return {...options,...normalizeViolinPresentation({arrangement,smoothing,showQuartiles,splitLeft},options)};
}

export function normalizeViolinPresentation({arrangement='side-by-side',smoothing=1,showQuartiles=true,splitLeft},options){
 if(!['side-by-side','split'].includes(arrangement)||!Number.isFinite(smoothing)||smoothing<.25||smoothing>4||
    typeof showQuartiles!=='boolean')invalid('Choose valid Violin Plot settings.');
 if(arrangement==='split'&&!options.listGroups&&!options.groupingColumnIds){
  const keys=splitViolinKeys(options);
  if(keys.length!==2)invalid('Split violins require exactly two measurements, categories, or subgroup levels.');
  if(splitLeft!==undefined&&!keys.includes(splitLeft))invalid('Choose which selected group goes on the left.');
 }
 return {arrangement,smoothing,showQuartiles,...(arrangement==='split'&&splitLeft!==undefined?{splitLeft}:{})};
}

export const splitViolinKeys=options=>options.subgroupColumnId?(options.subgroupKeys??[]):
 options.layout==='columns'?options.columnIds:options.groupKeys;

export async function computeViolinPlot(dataset,request,control){
 const output=await computeBoxPlot(dataset,request,control,violinDensity);
 if(!request.options.listGroups&&request.options.arrangement==='split'){
  const two=new Set(output.result.boxes.map(item=>item.secondary?.key??item.primary.key));
  if(two.size!==2||request.options.splitLeft!==undefined&&!two.has(request.options.splitLeft))invalid('Split violins require eligible measurements in both selected groups.');
 }
 return output;
}

async function violinDensity(values,options,checkpoint){
 const model=await marginalDistribution(values,'kde',checkpoint,options.smoothing);
 if(!model)return null;
 // Violin widths use relative density. Keep the scaled density finite even at subnormal magnitudes.
 return distributionCurve({...model,scale:1,pdf:value=>model.pdf(value/model.scale)},values[0],values.at(-1));
}
