import {defineTTestStyle} from './t-test-style.mjs';

export const PAIRED_COLORS=Object.freeze(['color1','color2','color3','color4','color5','color6']);
const {normalize,createOptions}=defineTTestStyle({
 name:'Paired t',id:'paired-t',
 numbers:{pointSize:[1,20],pointOpacity:[.05,1],lineWidth:[.5,8],lineOpacity:[.05,1],cloudOpacity:[0,1],cloudWidth:[.05,.75],boxOpacity:[0,1],decimals:[0,8]},
 colors:[...PAIRED_COLORS,'lineColor','meanColor','hypothesisColor'],
 flags:['showClouds','showBoxes','showPoints','showLines','showSampleSize','showMeans','showResult','showHypothesis'],
 sections:[
  ['Paired raincloud',[...PAIRED_COLORS.map((key,index)=>[key,'Color '+(index+1)]),['showClouds','Show clouds'],['cloudOpacity','Cloud opacity'],['cloudWidth','Cloud width'],
   ['showBoxes','Show boxes'],['boxOpacity','Box fill opacity'],['showPoints','Show points'],['pointSize','Point size'],['pointOpacity','Point opacity'],
   ['showLines','Show a line for each pair'],['lineWidth','Pair line width'],['lineOpacity','Pair line opacity'],['lineColor','Pair line color'],['showSampleSize','Show number of pairs']]],
  ['Differences and result',[['showMeans','Show means'],['decimals','Decimal places'],['meanColor','Mean and interval color'],['showResult','Show the test result above the chart'],
   ['showHypothesis','Show the hypothesized difference'],['hypothesisColor','Hypothesized difference color']]],
 ],
});
export const normalizePairedTStyle=normalize;
const names=data=>data.result.pairGroups?.map(group=>group.label)??data.result.names;
export const createPairedTOptions=(document,field,form)=>createOptions(document,field,form,{
 visible(key,data,inputs){
  if(!data)return false;
  const graphs=data.request.options.graphs,cloud=graphs.includes('raincloud'),drawn=cloud||graphs.includes('points')||graphs.includes('box');
  const color=PAIRED_COLORS.indexOf(key);
  if(color>=0)return data.request.options.layout!=='summary'&&color<names(data).length;
  if(['showClouds','showBoxes','showPoints','showLines','showSampleSize'].includes(key))return cloud;
  if(['cloudOpacity','cloudWidth'].includes(key))return cloud&&inputs.showClouds.checked;
  if(['lineWidth','lineOpacity','lineColor'].includes(key))return cloud&&inputs.showLines.checked;
  if(['pointSize','pointOpacity'].includes(key))return drawn;
  if(key==='boxOpacity')return cloud||graphs.includes('box');
  return true;
 },
 rename:data=>data.request.options.layout==='summary'?[]:names(data).map((label,index)=>[PAIRED_COLORS[index],label]),
});
