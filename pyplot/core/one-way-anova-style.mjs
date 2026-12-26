import {ANOVA_RESIDUAL_GRAPHS,MAX_ANOVA_LEVELS} from './one-way-anova.mjs';
import {defineTTestStyle,withSeparateCharts} from './t-test-style.mjs';

export const ANOVA_COLORS=Object.freeze(Array.from({length:MAX_ANOVA_LEVELS},(_,index)=>'color'+(index+1)));
const {normalize,createOptions}=defineTTestStyle({
 name:'One-Way ANOVA',id:'one-way-anova',
 numbers:{pointSize:[1,20],pointOpacity:[.05,1],pointSpread:[0,1],boxWidth:[.1,1],boxOpacity:[0,1],decimals:[0,8]},
 colors:[...ANOVA_COLORS,'meanColor','significantColor','differenceColor'],
 flags:['showMeans','showMeanLabels','showSampleSize','showLetters','showResult'],
 sections:[
  ['Points and boxes',[...ANOVA_COLORS.map((key,index)=>[key,'Color '+(index+1)]),['pointSize','Point size'],['pointOpacity','Point opacity'],['pointSpread','Point spread (0 to 1)'],
   ['boxWidth','Box width (fraction)'],['boxOpacity','Box fill opacity'],['showSampleSize','Show sample sizes']]],
  ['Means and comparisons',[['showMeans','Show means'],['showMeanLabels','Show mean values'],['decimals','Decimal places'],['meanColor','Mean and interval color'],
   ['showLetters','Show grouping letters'],['showResult','Show the test result above the chart'],['significantColor','Significant difference color'],['differenceColor','Other difference color']]],
 ],
});
const main=graphs=>['points','box','interval'].some(graph=>graphs.includes(graph)),keys=['main','differences',...ANOVA_RESIDUAL_GRAPHS];
/** The charts a result draws. Values, boxes and means share the first one. */
export const anovaCharts=({request:{options:{graphs}},result:{comparisons}})=>keys.filter(key=>key==='main'?main(graphs):graphs.includes(key)&&(key!=='differences'||comparisons));
const createLook=(document,field,form)=>createOptions(document,field,form,{
 visible(key,data,inputs){
  if(!data)return false;
  const {graphs}=data.request.options,color=ANOVA_COLORS.indexOf(key),{comparisons}=data.result;
  if(color>=0)return color<data.result.samples.length&&graphs.some(graph=>!['differences','residuals'].includes(graph));
  if(['pointSize','pointOpacity'].includes(key))return graphs.some(graph=>['points','box','probability','fits','order'].includes(graph));
  if(key==='pointSpread')return graphs.includes('points');
  if(['boxWidth','boxOpacity'].includes(key))return graphs.includes('box');
  if(['significantColor','differenceColor'].includes(key))return Boolean(comparisons)&&graphs.includes('differences');
  if(key==='showLetters')return Boolean(comparisons?.letters)&&main(graphs)&&data.request.options.comparison!=='dunnett';
  if(['showMeans','showSampleSize','meanColor'].includes(key))return main(graphs);
  return key!=='showMeanLabels'||main(graphs)&&inputs.showMeans.checked;
 },
 rename:data=>data.result.samples.map((sample,index)=>[ANOVA_COLORS[index],sample.label]),
});
const charts=withSeparateCharts({name:'One-Way ANOVA',keys,normalize,createOptions:createLook});
export const normalizeOneWayAnovaStyle=charts.normalize,createOneWayAnovaOptions=charts.createOptions;
