import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

const layers=[['both','Bars and fit'],['fit','Fit only'],['bars','Bars only']];
const hex=/^#[0-9a-f]{6}$/i;

export function normalizeHistogramAppearance(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,['layers','barColor','fitColor','fitWidth'],code);
 const {layers:visible,barColor,fitColor,fitWidth}=input;
 if(visible!==undefined&&!layers.some(([value])=>value===visible)||
    [barColor,fitColor].some(color=>color!==undefined&&(typeof color!=='string'||!hex.test(color)))||
    fitWidth!==undefined&&(!Number.isFinite(fitWidth)||fitWidth<.5||fitWidth>12))
  throw new DataError(code,'Choose valid histogram colors, layers and fit width.');
 return Object.keys(input).length?{...input}:null;
}

export function createHistogramAppearanceFields(document,{field,group=false}){
 const root=document.createElement('fieldset'),title=document.createElement('legend');
 title.textContent='Bars and fit';root.append(title);
 const prefix=group?'Group ':'';
 const visible=field(group?'Group histogram display':'Histogram display','',group?[['','Use chart default'],...layers]:layers,root);
 const barColor=group?null:field('Bar color','text',null,root);
 const fitColor=field(prefix+'Fit line color','text',null,root);
 const fitWidth=field(prefix+'Fit line width','number',null,root);
 for(const input of [barColor,fitColor].filter(Boolean))
  Object.assign(input,{maxLength:7,pattern:'#[A-Fa-f0-9]{6}',placeholder:'Use automatic color'});
 Object.assign(fitWidth,{min:.5,max:12,step:'any',placeholder:'Use automatic width'});
 return {
  root,
  load(style){
   visible.value=style?.layers??(group?'':'both');
   if(barColor)barColor.value=style?.barColor??'';
   fitColor.value=style?.fitColor??'';fitWidth.value=style?.fitWidth??'';
  },
  capture(){
   return normalizeHistogramAppearance({
    ...(visible.value&&(group||visible.value!=='both')?{layers:visible.value}:{}),
    ...(barColor?.value?{barColor:barColor.value}:{}),
    ...(fitColor.value?{fitColor:fitColor.value}:{}),
    ...(fitWidth.value?{fitWidth:fitWidth.valueAsNumber}:{})
   });
  }
 };
}

export const histogramAppearanceFor=(group,graph)=>({...graph.formatting?.histogramAppearance,...group.histogramAppearance});
