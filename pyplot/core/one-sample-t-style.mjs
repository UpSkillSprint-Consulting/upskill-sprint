import {defineTTestStyle} from './t-test-style.mjs';

export const ONE_SAMPLE_COLORS=Object.freeze(Array.from({length:10},(_,index)=>'color'+(index+1)));
const {normalize,createOptions}=defineTTestStyle({
 name:'1-Sample t',id:'one-sample-t',
 numbers:{pointSize:[1,20],pointOpacity:[.05,1],pointSpread:[0,1],boxWidth:[.1,1],boxOpacity:[0,1],decimals:[0,8]},
 colors:[...ONE_SAMPLE_COLORS,'meanColor','hypothesisColor'],
 flags:['showMeans','showMeanLabels','showSampleSize','showResult','showHypothesis'],
 sections:[
  ['Points and boxes',[...ONE_SAMPLE_COLORS.map((key,index)=>[key,'Color '+(index+1)]),['pointSize','Point size'],['pointOpacity','Point opacity'],['pointSpread','Point spread (0 to 1)'],
   ['boxWidth','Box width (fraction)'],['boxOpacity','Box fill opacity'],['showSampleSize','Show sample sizes']]],
  ['Mean and result',[['showMeans','Show means'],['showMeanLabels','Show mean values'],['decimals','Decimal places'],['meanColor','Mean and interval color'],
   ['showResult','Show the test result above the chart'],['showHypothesis','Show the hypothesized mean'],['hypothesisColor','Hypothesized mean color']]],
 ],
});
export const normalizeOneSampleTStyle=normalize;
export const createOneSampleTOptions=(document,field,form)=>createOptions(document,field,form,{
 visible(key,data,inputs){
  if(!data)return false;
  const {graphs,test,layout}=data.request.options,color=ONE_SAMPLE_COLORS.indexOf(key);
  if(color>=0)return layout!=='summary'&&color<data.result.samples.length;
  if(['pointSize','pointOpacity'].includes(key))return graphs.includes('points')||graphs.includes('box');
  if(key==='pointSpread')return graphs.includes('points');
  if(['boxWidth','boxOpacity'].includes(key))return graphs.includes('box');
  if(['showHypothesis','hypothesisColor'].includes(key))return test;
  if(key==='showResult')return data.result.samples.length===1;
  return key!=='showMeanLabels'||inputs.showMeans.checked;
 },
 rename:data=>data.result.samples.map((sample,index)=>[ONE_SAMPLE_COLORS[index],sample.label]),
});
