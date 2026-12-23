import {DataError} from './data-error.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';
import {createResidual360Options,normalizeResidual360Options} from './residual360-options.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const limits={lineWidth:[.5,12],confidenceOpacity:[0,1],predictionOpacity:[0,1],bins:[1,80]};

export function normalizeRegressionStyle(input){
 checkFields(input,['lineColor','lineDash','standardized','residualProbabilityView','residualProbabilityBand','dashboard',...Object.keys(limits)],code);
 const validNumber=([name,[min,max]])=>input[name]===undefined||
  Number.isFinite(input[name])&&input[name]>=min&&input[name]<=max&&(name!=='bins'||Number.isInteger(input[name]));
 if(!Object.entries(limits).every(validNumber)||
    input.lineColor!==undefined&&(typeof input.lineColor!=='string'||!/^#[a-fA-F0-9]{6}$/.test(input.lineColor))||
    input.lineDash!==undefined&&!GUIDE_DASHES.includes(input.lineDash)||
    input.standardized!==undefined&&typeof input.standardized!=='boolean'||
    input.residualProbabilityView!==undefined&&!['probability','qq','pp'].includes(input.residualProbabilityView)||
    input.residualProbabilityBand!==undefined&&!['auto','fitted','reference','none'].includes(input.residualProbabilityBand))
  throw new DataError(code,'Enter valid fit line, interval opacity, and residual histogram settings.');
 return Object.keys(input).length?{...input,...(Object.hasOwn(input,'dashboard')?
  {dashboard:normalizeResidual360Options(input.dashboard)}:{})}:null;
}

export function createRegressionOptions(document,field,form){
 const panel=document.createElement('details'),title=document.createElement('summary');
 title.textContent='Regression and residual styling';panel.append(title);form.append(panel);
 const add=(label,name,type='number',options=null)=>field(label,'ols-'+name,type,options,panel);
 const lineColor=add('Fitted line color','lineColor','text');
 Object.assign(lineColor,{pattern:'#[A-Fa-f0-9]{6}',maxLength:7,placeholder:'Use series color'});
 const lineDash=add('Fitted line dash','lineDash','',[['','Use default'],...GUIDE_DASHES.map(dash=>[dash,dash])]);
 const numbers={
  lineWidth:add('Fitted line width','lineWidth'),
  confidenceOpacity:add('Confidence band opacity','confidenceOpacity'),
  predictionOpacity:add('Prediction band opacity','predictionOpacity'),
  bins:add('Residual histogram bins','bins'),
 };
 for(const [name,input] of Object.entries(numbers)){
  const [min,max]=limits[name];
  Object.assign(input,{min,max,step:name==='bins'?1:'any',placeholder:'Automatic'});
 }
 const standardized=add('Plot standardized residuals','standardized','checkbox');
 const probabilityView=add('Residual probability view','probability-view','',[
  ['probability','Normal probability plot'],['qq','Q–Q plot'],['pp','P–P plot'],
 ]);
 const probabilityBand=add('Residual probability 95% band','probability-band','',[
  ['auto','Auto'],['fitted','Fitted normal percentiles'],['reference','Reference for residual points'],['none','Hide band'],
 ]);
 const dashboard=createResidual360Options(document,field,form);
 return {
  setDashboardColumns:dashboard.setColumns,
  load(visible,style,showDashboard){
   dashboard.load(Boolean(visible&&showDashboard),style?.dashboard);
   probabilityView.value=style?.residualProbabilityView??'probability';probabilityView.disabled=!visible;
   probabilityBand.value=style?.residualProbabilityBand??'auto';probabilityBand.disabled=!visible;
   panel.hidden=!visible;
   for(const [name,input] of Object.entries({...numbers,lineColor,lineDash})){
    const fitBand=name==='confidenceOpacity'||name==='predictionOpacity';
    if(fitBand)input.parentElement.hidden=Boolean(showDashboard);
    input.disabled=!visible||fitBand&&showDashboard;input.value=style?.[name]??'';
   }
   standardized.disabled=!visible;standardized.checked=style?.standardized??false;
  },
  capture(){
   if(panel.hidden)return null;
   const values=Object.fromEntries(Object.entries(numbers).filter(([,input])=>input.value!==''||input.validity.badInput)
    .map(([name,input])=>[name,input.valueAsNumber]));
   const panels=dashboard.capture();
   return normalizeRegressionStyle({...values,...(panels?{dashboard:panels}:{}),...(lineColor.value?{lineColor:lineColor.value}:{}),
    ...(lineDash.value?{lineDash:lineDash.value}:{}),...(standardized.checked?{standardized:true}:{}),
    ...(probabilityView.value!=='probability'?{residualProbabilityView:probabilityView.value}:{}),
    ...(probabilityBand.value!=='auto'?{residualProbabilityBand:probabilityBand.value}:{})});
  },
 };
}
