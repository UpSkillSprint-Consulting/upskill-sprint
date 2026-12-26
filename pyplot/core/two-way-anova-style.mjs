import {defineTTestStyle,withSeparateCharts} from './t-test-style.mjs';
import {MAX_TWO_WAY_LEVELS} from './two-way-anova.mjs';

export const TWO_WAY_COLORS=Object.freeze(Array.from({length:MAX_TWO_WAY_LEVELS},(_,index)=>'color'+(index+1)));
const name='Two-Way ANOVA',residuals=['probability','residuals','fits','order'],terms=['first','second','interaction'];
const keys=['interaction','effects',...terms.map(term=>'differences-'+term),'values',...residuals];
const {normalize,createOptions}=defineTTestStyle({
 name,id:'two-way-anova',
 numbers:{lineWidth:[.5,8],meanSize:[2,20],pointSize:[1,20],pointOpacity:[.05,1],pointSpread:[0,1],boxWidth:[.1,1],boxOpacity:[0,1],decimals:[0,8]},
 colors:[...TWO_WAY_COLORS,'meanColor','significantColor','differenceColor'],
 flags:['showIntervals','showCentre','showMeans','showMeanLabels','showSampleSize','showResult'],
 sections:[
  ['Lines and means',[...TWO_WAY_COLORS.map((key,index)=>[key,'Color '+(index+1)]),['lineWidth','Line width'],['meanSize','Mean marker size'],['showIntervals','Show confidence intervals of the means'],
   ['showCentre','Show the overall mean line'],['showResult','Show the test result above the chart'],['decimals','Decimal places'],['significantColor','Significant difference color'],['differenceColor','Other difference color']]],
  ['Points and boxes',[['pointSize','Point size'],['pointOpacity','Point opacity'],['pointSpread','Point spread (0 to 1)'],['boxWidth','Box width (fraction)'],['boxOpacity','Box fill opacity'],
   ['showMeans','Show means'],['showMeanLabels','Show mean values'],['meanColor','Mean and interval color'],['showSampleSize','Show sample sizes']]],
 ],
});
/** The factor whose levels set the colors, and draw the lines of the interaction plot. */
export const lineFactor=options=>options.lines==='first'?0:1;
/** The charts a result draws, in order. Values and boxes share one. */
export const twoWayCharts=({request:{options:{graphs}},result:{comparisons}})=>keys.filter(key=>key==='values'?graphs.includes('points')||graphs.includes('box'):
 key.startsWith('differences-')?graphs.includes('differences')&&comparisons.some(({term})=>'differences-'+term===key):graphs.includes(key));
const charts=withSeparateCharts({name,keys,normalize,createOptions:(document,field,form)=>createOptions(document,field,form,{
 visible(key,data,inputs){
  if(!data)return false;
  const {graphs,comparison}=data.request.options,color=TWO_WAY_COLORS.indexOf(key),some=(...names)=>names.some(graph=>graphs.includes(graph));
  if(color>=0)return color<data.result.factors[lineFactor(data.request.options)].levels.length&&some('interaction','points','box','probability','fits','order');
  if(key==='meanColor')return some('effects','points','box','probability','fits','order');
  if(['lineWidth','meanSize','showIntervals'].includes(key))return some('interaction','effects');
  if(key==='showCentre')return some('effects');
  if(['significantColor','differenceColor'].includes(key))return comparison!=='none'&&some('differences');
  if(['pointSize','pointOpacity'].includes(key))return some('points','box','probability','fits','order');
  if(key==='pointSpread')return some('points');
  if(['boxWidth','boxOpacity'].includes(key))return some('box');
  if(['showMeans','showSampleSize'].includes(key))return some('points','box');
  return key!=='showMeanLabels'||some('points','box')&&inputs.showMeans.checked;
 },
 rename:data=>data.result.factors[lineFactor(data.request.options)].levels.map((level,index)=>[TWO_WAY_COLORS[index],level.label]),
})});
export const normalizeTwoWayAnovaStyle=charts.normalize,createTwoWayAnovaOptions=charts.createOptions;
