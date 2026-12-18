import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {SCATTER_SYMBOLS} from './scatter-design.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

const color='color',opacity={min:0,max:1},width={min:.5,max:12},size={min:2,max:24};
const symbols=SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')]);
const dashes=GUIDE_DASHES.map((value,index)=>[value,['Solid','Dashed','Dotted','Dash-dot'][index]]);
const sections=[
 ['Box and whisker style',[
  ['fillColor','Box fill color',color],['fillOpacity','Box fill opacity',opacity],
  ['outlineColor','Box outline color',color],['outlineWidth','Box outline width',width],
  ['whiskerColor','Whisker color',color],['whiskerWidth','Whisker width',width],
  ['medianColor','Median line color',color],['medianWidth','Median line width',width],
 ]],
 ['Observation point style',[
  ['pointColor','Observation point color',color],['pointSize','Observation point size',size],
  ['pointOpacity','Observation point opacity',opacity],['pointSymbol','Observation point shape',symbols],
 ]],
 ['Mean style',[
  ['meanColor','Mean marker color',color],['meanSize','Mean marker size',size],['meanSymbol','Mean marker shape',symbols],
  ['connectorColor','Mean connector color',color],['connectorWidth','Mean connector width',width],
  ['connectorDash','Mean connector style',dashes],
 ]],
];
const settings=sections.flatMap(([,controls])=>controls);

export function normalizeBoxPlotStyle(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,settings.map(([key])=>key),code);
 for(const [key,label,rule] of settings){
  if(!Object.hasOwn(input,key))continue;
  const value=input[key];
  const valid=rule===color?typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value):
   Array.isArray(rule)?rule.some(([choice])=>choice===value):
    Number.isFinite(value)&&value>=rule.min&&value<=rule.max;
  if(!valid)throw new DataError(code,'Choose a valid value for '+label.toLowerCase()+'.');
 }
 return Object.keys(input).length?{...input}:null;
}

export function createBoxPlotStyleFields(document,field){
 const panel=document.createElement('div'),inputs={};
 for(const [title,controls] of sections){
  const section=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;
  section.append(heading);panel.append(section);
  for(const [key,label,rule] of controls){
   const choices=Array.isArray(rule)?[['','Use default'],...rule]:null;
   const input=field(label,'box-'+key,rule===color?'text':'number',choices,section);
   if(rule===color)Object.assign(input,{maxLength:7,pattern:'#[a-fA-F0-9]{6}',placeholder:'Use palette'});
   else if(!choices)Object.assign(input,{...rule,step:'any',placeholder:'Use default'});
   inputs[key]=input;
  }
 }
 return {
  panel,
  load(box,style){
   panel.hidden=!box;
   for(const [key,input] of Object.entries(inputs))input.value=style?.[key]??'';
  },
  capture(){
   return normalizeBoxPlotStyle(Object.fromEntries(Object.entries(inputs).filter(([,input])=>input.value!=='')
    .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value])));
  },
 };
}
