import {defineTTestStyle} from './t-test-style.mjs';

const {normalize,createOptions}=defineTTestStyle({
 name:'2-Sample t',id:'two-sample-t',
 numbers:{pointSize:[1,20],pointOpacity:[.05,1],pointSpread:[0,1],boxWidth:[.1,1],boxOpacity:[0,1],decimals:[0,8]},
 colors:['firstColor','secondColor','meanColor','hypothesisColor'],
 flags:['showMeans','showMeanInterval','showMeanLabels','showSampleSize','showResult','showHypothesis'],
 sections:[
  ['Points and boxes',[['firstColor','First sample color'],['secondColor','Second sample color'],['pointSize','Point size'],['pointOpacity','Point opacity'],
   ['pointSpread','Point spread (0 to 1)'],['boxWidth','Box width (fraction)'],['boxOpacity','Box fill opacity'],['showSampleSize','Show sample sizes']]],
  ['Means and result',[['showMeans','Show means'],['showMeanInterval','Show confidence interval of each mean'],['showMeanLabels','Show mean values'],
   ['decimals','Decimal places'],['meanColor','Mean and interval color'],['showResult','Show the test result above the chart'],
   ['showHypothesis','Show the hypothesized difference'],['hypothesisColor','Hypothesized difference color']]],
 ],
});
export const normalizeTwoSampleTStyle=normalize;
export const createTwoSampleTOptions=(document,field,form)=>createOptions(document,field,form,{
 visible(key,data,inputs){
  const graphs=data?.request.options.graphs??[];
  if(['pointSize','pointOpacity','pointSpread'].includes(key))return Boolean(data)&&data.request.options.layout!=='summary';
  if(['boxWidth','boxOpacity'].includes(key))return graphs.includes('box');
  if(['showHypothesis','hypothesisColor'].includes(key))return graphs.includes('difference');
  return !['showMeanInterval','showMeanLabels'].includes(key)||inputs.showMeans.checked;
 },
 rename:data=>data.result.samples.map((sample,index)=>[['firstColor','secondColor'][index],sample.label]),
});
