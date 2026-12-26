import {DataError} from './data-error.mjs';
import {normalizeScatterGuides} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const invalid=()=>{throw new DataError(code,'Choose valid 2-Sample t colors, labels, and sizes.');};
const numbers={pointSize:[1,20],pointOpacity:[.05,1],pointSpread:[0,1],boxWidth:[.1,1],boxOpacity:[0,1],decimals:[0,8]};
const colors=['firstColor','secondColor','meanColor','hypothesisColor'];
// Every switch starts on.
const flags=['showMeans','showMeanInterval','showMeanLabels','showSampleSize','showResult','showHypothesis'];

/** Keeps only the settings that differ from the automatic look. */
export function normalizeTwoSampleTStyle(input){
 checkFields(input,[...Object.keys(numbers),...colors,...flags,'guides'],code);
 const style={};
 for(const [key,[min,max]] of Object.entries(numbers)){
  const value=input[key];
  if(value===undefined)continue;
  if(!Number.isFinite(value)||value<min||value>max||key==='decimals'&&!Number.isInteger(value))invalid();
  style[key]=value;
 }
 for(const key of colors){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(input[key]))invalid();
  style[key]=input[key];
 }
 for(const key of flags){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='boolean')invalid();
  if(!input[key])style[key]=false;
 }
 if(input.guides!==undefined){
  const guides=normalizeScatterGuides(input.guides);
  if(guides.some(guide=>guide.axis!=='y'))invalid();
  if(guides.length)style.guides=guides;
 }
 return style;
}

export function createTwoSampleTOptions(document,field,form){
 const mount=document.createElement('div'),panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='2-Sample t appearance';panel.append(summary);form.append(mount);
 const section=title=>{
  const group=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;group.append(heading);panel.append(group);return group;
 };
 const inputs={};
 const add=(parent,key,label)=>{
  const input=inputs[key]=field(label,'two-sample-t-'+key,numbers[key]?'number':colors.includes(key)?'text':'checkbox',null,parent);
  if(numbers[key])Object.assign(input,{min:numbers[key][0],max:numbers[key][1],step:key==='decimals'?1:'any',placeholder:'Automatic'});
  if(colors.includes(key))Object.assign(input,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
  return input;
 };
 const samples=section('Points and boxes'),means=section('Means and result');
 add(samples,'firstColor','First sample color');add(samples,'secondColor','Second sample color');
 add(samples,'pointSize','Point size');add(samples,'pointOpacity','Point opacity');add(samples,'pointSpread','Point spread (0 to 1)');
 add(samples,'boxWidth','Box width (fraction)');add(samples,'boxOpacity','Box fill opacity');
 add(samples,'showSampleSize','Show sample sizes');
 add(means,'showMeans','Show means');add(means,'showMeanInterval','Show confidence interval of each mean');add(means,'showMeanLabels','Show mean values');
 add(means,'decimals','Decimal places');add(means,'meanColor','Mean and interval color');
 add(means,'showResult','Show the test result above the chart');
 add(means,'showHypothesis','Show the hypothesized difference');add(means,'hypothesisColor','Hypothesized difference color');
 let graphs=[],hasPoints=false;
 function sync(){
  const hide=(key,hidden)=>{inputs[key].parentElement.hidden=hidden;};
  for(const key of ['pointSize','pointOpacity','pointSpread'])hide(key,!hasPoints);
  for(const key of ['boxWidth','boxOpacity'])hide(key,!graphs.includes('box'));
  for(const key of ['showHypothesis','hypothesisColor'])hide(key,!graphs.includes('difference'));
  for(const key of ['showMeanInterval','showMeanLabels'])hide(key,!inputs.showMeans.checked);
 }
 inputs.showMeans.addEventListener('change',sync);
 return {
  load(active,style,data){
   mount.hidden=!active;
   if(!active){panel.remove();return;}
   if(!panel.isConnected)mount.append(panel);
   graphs=data?.request.options.graphs??[];hasPoints=data?.request.options.layout!=='summary';
   for(const [key,input] of Object.entries(inputs)){
    if(input.type==='checkbox')input.checked=style?.[key]??true;
    else input.value=style?.[key]??'';
   }
   data?.result.samples.forEach((group,index)=>{
    inputs[['firstColor','secondColor'][index]].parentElement.firstElementChild.textContent=group.label+' color';
   });
   sync();
  },
  capture(guides=[]){
   return normalizeTwoSampleTStyle({guides,...Object.fromEntries(Object.entries(inputs).flatMap(([key,input])=>
    input.type==='checkbox'?[[key,input.checked]]:input.value===''&&!input.validity.badInput?[]:
     [[key,input.type==='number'?input.valueAsNumber:input.value.trim()]]))});
  },
 };
}
