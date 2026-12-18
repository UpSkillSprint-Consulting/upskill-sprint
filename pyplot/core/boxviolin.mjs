import {computeBoxPlot,normalizeBoxPlotOptions} from './boxplot.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {computeViolinPlot,normalizeViolinPresentation} from './violin-plot.mjs';

export const BOX_VIOLIN='boxviolin';

export function boxViolinGroups(data){
 const groups=(data?.result.boxes??[]).map(item=>item.secondary??item.primary);
 return [...new Map(groups.map(group=>[group.key,group])).values()];
}

export function normalizeBoxViolinFormat(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,['range','colors'],code);
 const {range,colors=[]}=input;
 const fail=message=>{throw new DataError(code,message);};
 if(range!==undefined&&(!Array.isArray(range)||range.length!==2||!Number.isFinite(range[0])||
    !Number.isFinite(range[1])||range[0]>=range[1]))
  fail('Enter a finite shared measurement minimum and a larger maximum.');
 if(!Array.isArray(colors)||colors.length>500)fail('Choose valid BoxViolin group colors.');
 const seen=new Set();
 const normalized=Array.from(colors,item=>{
  checkFields(item,['key','color'],code);
  const {key,color}=item;
  if(typeof key!=='string'||!key.length||key.length>4096||seen.has(key)||
     typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))fail('Choose valid BoxViolin group colors.');
  seen.add(key);
  return {key,color};
 });
 return range||normalized.length?{...(range?{range:[...range]}:{}),...(normalized.length?{colors:normalized}:{})}:null;
}

export function normalizeBoxViolinOptions(input,firstColumn){
 const code='INVALID_STATISTICAL_REQUEST';
 if(!input||typeof input!=='object'||Array.isArray(input))throw new DataError(code,'Choose valid BoxViolin settings.');
 const {violin={},...box}=input;
 checkFields(violin,['arrangement','smoothing','showQuartiles','splitLeft','points','variableWidth','medianOnly','widthMode'],code);
 const boxOptions=normalizeBoxPlotOptions(box,firstColumn);
 const {points='hidden',variableWidth=false,medianOnly=false,widthMode}=violin;
 if(!['hidden','outliers','inside','outside'].includes(points)||typeof variableWidth!=='boolean'||typeof medianOnly!=='boolean'||
    widthMode!==undefined&&!['maximum','area','sample-size'].includes(widthMode))
  throw new DataError(code,'Choose valid Violin panel point and width settings.');
 return {...boxOptions,violin:{...normalizeViolinPresentation(violin,boxOptions),points,variableWidth,...(medianOnly?{medianOnly}:{}),...(widthMode?{widthMode}:{})}};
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
