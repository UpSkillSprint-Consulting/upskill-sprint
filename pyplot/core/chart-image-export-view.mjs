import {adaptiveChoices,adaptiveNumbers,normalizeAdaptiveFormat} from './adaptive-chart-format.mjs';

export function createImageExportView(document,onApply){
 const node=(tag,text='')=>{const element=document.createElement(tag);element.textContent=text;return element;};
 const panel=node('details'),form=node('form'),status=node('output');
 panel.className='pp-image-export-options';
 status.setAttribute('role','status');
 panel.append(node('summary','Image export options'),form);
 const inputs={};
 for(const [key,label] of [
  ['exportWidth','Export width (px)'],['exportHeight','Export height (px)'],['exportScale','Raster resolution multiplier'],
  ['exportBackground','Export background'],['exportLegend','Export legend'],['exportSummary','Export summary'],
 ]){
  const wrapper=node('label',label+' '),choices=adaptiveChoices[key];
  const input=node(choices?'select':'input');
  input.setAttribute('aria-label',label);
  if(choices)for(const [value,title] of choices){
   const option=node('option',title);option.value=value;input.append(option);
  }else{
   const [min,max]=adaptiveNumbers[key];
   Object.assign(input,{type:'number',min,max,step:1,placeholder:'Auto'});
  }
  inputs[key]=input;wrapper.append(input);form.append(wrapper);
 }
 const apply=node('button','Apply image export options');apply.type='submit';form.append(apply,status);
 let resultId,saved;
 form.addEventListener('submit',event=>{
  event.preventDefault();
  try{
   const settings=normalizeAdaptiveFormat(Object.fromEntries(Object.entries(inputs).filter(([,input])=>input.value!=='')
    .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value])));
   if(resultId){onApply(resultId,settings);status.textContent='Image export options applied.';}
  }catch(error){status.textContent=error.message;}
 });
 return {panel,load(id,settings={}){
  const values=JSON.stringify(Object.fromEntries(Object.entries(settings).filter(([key])=>key.startsWith('export'))));
  if(id===resultId&&values===saved)return;
  if(id!==resultId){panel.open=false;status.textContent='';}
  resultId=id;saved=values;
  for(const [key,input] of Object.entries(inputs))input.value=settings[key]??(input.type==='number'?'':'auto');
 }};
}
