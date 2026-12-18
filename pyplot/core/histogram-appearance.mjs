import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

const layers=[['both','Bars and fit'],['fit','Fit only'],['bars','Bars only']];
const fitStyles=['Solid','Dashed','Dotted','Dash-dot'];
const hex=/^#[0-9a-f]{6}$/i;
const colorFields=['barColor','barBorderColor','fitColor'];
const numericFields={
 barOpacity:{min:.05,max:1},
 barBorderWidth:{min:0,max:8},
 barSpacing:{min:0,max:50},
 fitWidth:{min:.5,max:12},
};

export function normalizeHistogramAppearance(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,['layers','fitDash',...colorFields,...Object.keys(numericFields)],code);
 const {layers:visible,fitDash}=input;
 if(visible!==undefined&&!layers.some(([value])=>value===visible)||
    fitDash!==undefined&&!GUIDE_DASHES.includes(fitDash)||
    colorFields.some(key=>input[key]!==undefined&&(typeof input[key]!=='string'||!hex.test(input[key])))||
    Object.entries(numericFields).some(([key,{min,max}])=>{
     const value=input[key];
     return value!==undefined&&(!Number.isFinite(value)||value<min||value>max);
    }))
  throw new DataError(code,'Choose valid histogram bar and fit styles.');
 return Object.keys(input).length?{...input}:null;
}

export function createHistogramAppearanceFields(document,{field,group=false}){
 const root=document.createElement('fieldset'),title=document.createElement('legend');
 title.textContent='Bars and fit';root.append(title);
 const prefix=group?'Group ':'',inherit=group?'Use chart default':'Use automatic style';
 const visible=field(group?'Group histogram display':'Histogram display','',group?[['',inherit],...layers]:layers,root);
 const fields={};
 function addColor(key,label){
  fields[key]=field(prefix+label,'text',null,root);
  Object.assign(fields[key],{maxLength:7,pattern:'#[A-Fa-f0-9]{6}',placeholder:inherit});
 }
 function addNumber(key,label){
  fields[key]=field(prefix+label,'number',null,root);
  Object.assign(fields[key],{...numericFields[key],step:'any',placeholder:inherit});
 }
 if(!group){
  addColor('barColor','Bar color');
  addNumber('barOpacity','Bar opacity');
 }
 addColor('barBorderColor','Bar outline color');
 addNumber('barBorderWidth','Bar outline width');
 addNumber('barSpacing','Bar spacing (%)');
 addColor('fitColor','Fit line color');
 addNumber('fitWidth','Fit line width');
 fields.fitDash=field(prefix+'Fit line style','',[['',group?inherit:'Automatic (solid)'],
  ...GUIDE_DASHES.map((value,index)=>[value,fitStyles[index]])],root);
 return {
  root,
  load(style){
   visible.value=style?.layers??(group?'':'both');
   for(const [key,input] of Object.entries(fields))input.value=style?.[key]??'';
  },
  capture(){
   const style=visible.value&&(group||visible.value!=='both')?{layers:visible.value}:{};
   for(const [key,input] of Object.entries(fields))if(input.value)
    style[key]=input.type==='number'?input.valueAsNumber:input.value;
   return normalizeHistogramAppearance(style);
  }
 };
}

export const histogramAppearanceFor=(group,graph)=>({...graph.formatting?.histogramAppearance,...group.histogramAppearance});
