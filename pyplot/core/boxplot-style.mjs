import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {SCATTER_SYMBOLS} from './scatter-design.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';

const color='color',opacity={min:0,max:1},width={min:.5,max:12},size={min:2,max:24};
const symbols=SCATTER_SYMBOLS.map(value=>[value,value.replaceAll('-',' ')]);
const dashes=GUIDE_DASHES.map((value,index)=>[value,['Solid','Dashed','Dotted','Dash-dot'][index]]);
const boxSections=[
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
const violinSections=[
 ['Violin style',[
  ['fillColor','Violin fill color',color],['fillOpacity','Violin fill opacity',opacity],
  ['outlineColor','Violin outline color',color],['outlineWidth','Violin outline width',width],
  ['outlineDash','Violin outline style',dashes],['bodyWidth','Violin width (%)',{min:10,max:100}],
 ]],
 ['Observation point style',[
  ['pointColor','Observation point color',color],['pointSize','Observation point size',size],
  ['pointOpacity','Observation point opacity',opacity],['pointSymbol','Observation point shape',symbols],
 ]],
 ['Quartile style',[
  ['quartileColor','Quartile line color',color],['quartileWidth','Quartile line width',width],
  ['medianSize','Median marker size',size],['medianSymbol','Median marker shape',symbols],
 ]],
];

export function normalizeBoxPlotStyle(input,violin=false){
 const settings=[['panelTitle','Panel title','label'],...(violin?violinSections:boxSections).flatMap(([,controls])=>controls)];
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,settings.map(([key])=>key),code);
 for(const [key,label,rule] of settings){
  if(!Object.hasOwn(input,key))continue;
  const value=input[key];
  const valid=rule==='label'?typeof value==='string'&&value.length<=80&&!/[<>\u0000-\u001f]/.test(value):
   rule===color?typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value):
   Array.isArray(rule)?rule.some(([choice])=>choice===value):
    Number.isFinite(value)&&value>=rule.min&&value<=rule.max;
  if(!valid)throw new DataError(code,'Choose a valid value for '+label.toLowerCase()+'.');
 }
 return Object.keys(input).length?{...input}:null;
}

export function createBoxPlotStyleFields(document,field,violin=false){
 const sections=violin?violinSections:boxSections,kind=violin?'violin':'box';
 const panel=document.createElement('fieldset'),inputs={};
 const legend=document.createElement('legend');
 legend.textContent=violin?'Violin panel':'Box panel';panel.append(legend);
 const reset=document.createElement('button');
 reset.type='button';reset.textContent=violin?'Reset violin styling':'Reset box styling';
 reset.addEventListener('click',()=>{
  for(const [key,input] of Object.entries(inputs))if(key!=='panelTitle')input.value='';
 });
 const panelTitle=field(violin?'Violin panel title':'Box panel title',kind+'-panelTitle','text',null,panel);
 panelTitle.maxLength=80;inputs.panelTitle=panelTitle;
 for(const [title,controls] of sections){
  const section=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;
  section.append(heading);panel.append(section);
  for(const [key,label,rule] of controls){
   const choices=Array.isArray(rule)?[['','Use default'],...rule]:null;
   const input=field(label,kind+'-'+key,rule===color?'text':'number',choices,section);
   if(rule===color)Object.assign(input,{maxLength:7,pattern:'#[a-fA-F0-9]{6}',placeholder:'Use palette'});
   else if(!choices)Object.assign(input,{...rule,step:'any',placeholder:'Use default'});
   inputs[key]=input;
  }
 }
 panel.append(reset);
 return {
  panel,
  load(style,combined=false){
   panelTitle.parentElement.hidden=!combined;panelTitle.disabled=!combined;
   legend.hidden=reset.hidden=!combined;panel.classList.toggle('pp-comparison-style',combined);
   for(const [key,input] of Object.entries(inputs))input.value=style?.[key]??'';
  },
  capture(){
   return normalizeBoxPlotStyle(Object.fromEntries(Object.entries(inputs).filter(([,input])=>!input.disabled&&input.value!=='')
    .map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value])),violin);
  },
 };
}
