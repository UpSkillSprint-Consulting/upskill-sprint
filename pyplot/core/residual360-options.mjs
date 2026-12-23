import {DataError} from './data-error.mjs';
import {RESIDUAL_PANELS} from './residual360.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeChartBounds} from './chart-axis-bounds.mjs';
import {normalizeChartSize} from './chart-sizing.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const ids=RESIDUAL_PANELS.map(([id])=>id);
export const RESIDUAL360_COLUMNS=Object.freeze([1,2,3,4]);
const columnRange=[RESIDUAL360_COLUMNS[0],RESIDUAL360_COLUMNS.at(-1)];
const numbers={columns:columnRange,separateColumns:columnRange,lags:[1,80],cookLimit:[Number.MIN_VALUE,1000000],barOpacity:[0,1]};
const integerFields=new Set(['columns','separateColumns','lags']);
const toggles={guides:'Show diagnostic guides',histogramFit:'Show histogram normal fit',
 smooth:'Show scale–location trend',connect:'Connect residuals in worksheet order'};
const invalid=()=>{throw new DataError(code,'Check the Residual360 panel selection, axis ranges and display settings.');};

export function normalizeResidual360Options(input){
 checkFields(input,['panels','axes','guideColor','custom','view','panelSizes',...Object.keys(numbers),...Object.keys(toggles)],code);
 const result={...input};
 const {panels,axes,guideColor}=input;
 if(panels!==undefined&&(!Array.isArray(panels)||!panels.length||new Set(panels).size!==panels.length||
   panels.some(id=>!ids.includes(id))))invalid();
 if(input.custom!==undefined&&typeof input.custom!=='boolean')invalid();
 if(input.view!==undefined&&!['matrix','separate'].includes(input.view))invalid();
 if(input.panelSizes!==undefined){
  checkFields(input.panelSizes,ids,code);
  result.panelSizes=Object.fromEntries(Object.entries(input.panelSizes).map(([id,size])=>[id,normalizeChartSize(size)]));
 }
 if(guideColor!==undefined&&(typeof guideColor!=='string'||!/^#[0-9a-f]{6}$/i.test(guideColor)))invalid();
 for(const [key,[min,max]] of Object.entries(numbers)){
  const v=input[key];
  if(v!==undefined&&(!Number.isFinite(v)||v<min||v>max||integerFields.has(key)&&!Number.isInteger(v)))invalid();
 }
 for(const key of Object.keys(toggles))if(input[key]!==undefined&&typeof input[key]!=='boolean')invalid();
 if(axes!==undefined){
  checkFields(axes,ids,code);
  result.axes=Object.fromEntries(Object.entries(axes).map(([id,config])=>{
   checkFields(config,['title','xTitle','yTitle','x','y','xGuide','yGuide'],code);
   const {x,y,xGuide,yGuide,...labels}=config;
   if(Object.values(labels).some(label=>typeof label!=='string'||label.length>100))invalid();
   if([xGuide,yGuide].some(value=>value!==undefined&&!Number.isFinite(value)))invalid();
   return [id,{...labels,...normalizeChartBounds({...(Object.hasOwn(config,'x')?{x}:{}),...(Object.hasOwn(config,'y')?{y}:{})}),
    ...(xGuide!==undefined?{xGuide}:{}),...(yGuide!==undefined?{yGuide}:{})}];
  }));
 }
 return result;
}

export function createResidual360Options(document,field,form){
 const el=(tag,label)=>{const node=document.createElement(tag);if(label)node.textContent=label;return node;};
 const root=el('details');
 root.append(el('summary','Residual360 panels and axes'));
 root.hidden=true;
 const add=(label,key,type,items,parent=root)=>field(label,'residual360-'+key,type,items,parent);
 const preset=add('Dashboard layout','layout','',[
  ['4','Residual360 Classic · Four-in-one'],['6','Residual360 Pro · Six panels'],
  ['9','Residual360 Pro · Nine panels'],['10','Residual360 Pro · All 10 panels'],['','Residual360 Custom'],
 ]);
 const choices=el('fieldset');choices.append(el('legend','Visible panels'));root.append(choices);
 const checks=RESIDUAL_PANELS.map(([id,title])=>[id,add(title,id,'checkbox',null,choices)]);
 const labels={columns:'Matrix plots per row',separateColumns:'Separate plots per row',lags:'Maximum autocorrelation lag',
  cookLimit:'Cook’s distance guide',barOpacity:'Histogram bar opacity'};
 const fields=Object.fromEntries(Object.entries(numbers).map(([key,[min,max]])=>{
  const input=add(labels[key],key,'number');
  Object.assign(input,{min,max,step:integerFields.has(key)?'1':'any',placeholder:numbers[key]===columnRange?'1':'Auto'});
  return [key,input];
 }));
 const color=add('Diagnostic guide color','guide-color','text');
 Object.assign(color,{pattern:'#[A-Fa-f0-9]{6}',placeholder:'Use series color',maxLength:7});
 const flags=Object.fromEntries(Object.entries(toggles).map(([key,label])=>[key,add(label,key,'checkbox')]));
 const axes=RESIDUAL_PANELS.map(([id,title])=>{
  const details=el('details');details.append(el('summary',title+' axes'));root.append(details);
  const input=(label,key,type)=>add(label,id+'-'+key,type,null,details);
  const labels=Object.fromEntries([['title','Panel title'],['xTitle','Horizontal axis title'],['yTitle','Vertical axis title']]
   .map(([key,label])=>[key,input(label,key,'text')]));
  for(const item of Object.values(labels))item.maxLength=100;
  const bounds=['x','y'].map((axis,i)=>['minimum','maximum'].map(bound=>{
   const box=input((i===0?'Horizontal':'Vertical')+' '+bound,axis+'-'+bound,'number');
   box.step='any';box.placeholder='Auto';return box;
  }));
  const guides=Object.fromEntries([['xGuide','Vertical reference at X'],['yGuide','Horizontal reference at Y']]
   .map(([key,label])=>[key,input(label,key,'number')]));
  for(const box of Object.values(guides)){box.step='any';box.placeholder='None';}
  if(id==='probability')details.append(el('p','Enter probability-axis limits and reference values as percentages. Q–Q axes use residual units.'));
  return {id,labels,bounds,guides,details};
 });
 const presets={4:ids.slice(0,4),6:ids.slice(0,6),9:ids.slice(0,9),10:ids};
 const selected=()=>checks.filter(([,input])=>input.checked).map(([id])=>id);
 let custom=false;
 const update=()=>{
  const matching=Object.keys(presets).find(key=>presets[key].join()===selected().join());
  preset.value=custom?'':matching??'';
  for(const panel of axes)panel.details.hidden=!selected().includes(panel.id);
 };
 preset.addEventListener('change',()=>{
  custom=!presets[preset.value];
  if(custom)return;
  for(const [id,input] of checks)input.checked=presets[preset.value].includes(id);
  update();
 });
 for(const [,input] of checks)input.addEventListener('change',()=>{custom=true;update();});
 return {
  setColumns(key,columns){fields[key].value=columns;},
  load(visible,style={}){
   root.hidden=!visible;
   if(visible&&!root.parentNode)form.append(root);
   if(!visible)root.remove();
   custom=style.custom??false;
   for(const input of root.querySelectorAll('input,select'))input.disabled=!visible;
   for(const [id,input] of checks)input.checked=(style.panels??ids).includes(id);
   for(const [key,input] of Object.entries(fields))input.value=style[key]??'';
   for(const [key,input] of Object.entries(flags))input.checked=style[key]??true;
   color.value=style.guideColor??'';
   for(const {id,labels,bounds,guides} of axes){
    for(const [key,input] of Object.entries(labels))input.value=style.axes?.[id]?.[key]??'';
    for(const [key,input] of Object.entries(guides))input.value=style.axes?.[id]?.[key]??'';
    bounds.forEach((group,i)=>group.forEach((input,j)=>{input.value=style.axes?.[id]?.[['x','y'][i]]?.[j]??'';}));
   }
   update();
  },
  capture(){
   if(root.hidden)return null;
   const config={panels:selected(),...(custom?{custom}: {})};
   for(const [key,input] of Object.entries(fields))if(input.value||input.validity.badInput)config[key]=input.valueAsNumber;
   for(const [key,input] of Object.entries(flags))if(!input.checked)config[key]=false;
   if(color.value)config.guideColor=color.value;
   const styles=axes.map(({id,labels,bounds,guides})=>{
    const settings=Object.fromEntries(Object.entries(labels).filter(([,input])=>input.value).map(([key,input])=>[key,input.value]));
    for(const [key,input] of Object.entries(guides))if(input.value||input.validity.badInput)settings[key]=input.valueAsNumber;
    bounds.forEach((pair,i)=>{
     if(pair.some(input=>input.value!==''||input.validity.badInput))settings[['x','y'][i]]=pair
      .map(input=>input.value===''&&!input.validity.badInput?null:input.valueAsNumber);
    });
    return [id,settings];
   }).filter(([,style])=>Object.keys(style).length);
   if(styles.length)config.axes=Object.fromEntries(styles);
   return normalizeResidual360Options(config);
  },
 };
}
