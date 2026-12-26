import {normalizeChartSize} from './chart-sizing.mjs';
import {DataError} from './data-error.mjs';
import {normalizeScatterGuides} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

/** Chart settings shared by the t-tests: number limits, colors and switches that start on. */
export function defineTTestStyle({name,id,numbers,colors,flags,sections}){
 const code='INVALID_RESULT_CONFIGURATION';
 const invalid=()=>{throw new DataError(code,'Choose valid '+name+' colors, labels, and sizes.');};
 /** Keeps only the settings that differ from the automatic look. */
 function normalize(input){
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
 /** `visible` decides which settings apply to the open result, and `rename` labels colors with the names in the data. */
 function createOptions(document,field,form,{visible,rename}){
  const mount=document.createElement('div'),panel=document.createElement('details'),summary=document.createElement('summary'),inputs={};
  summary.textContent=name+' appearance';panel.append(summary);form.append(mount);
  for(const [title,settings] of sections){
   const group=document.createElement('details'),heading=document.createElement('summary');
   heading.textContent=title;group.append(heading);panel.append(group);
   for(const [key,label] of settings){
    const input=inputs[key]=field(label,id+'-'+key,numbers[key]?'number':colors.includes(key)?'text':'checkbox',null,group);
    if(numbers[key])Object.assign(input,{min:numbers[key][0],max:numbers[key][1],step:key==='decimals'?1:'any',placeholder:'Automatic'});
    if(colors.includes(key))Object.assign(input,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
   }
  }
  let shown=null;
  const sync=()=>{for(const [key,input] of Object.entries(inputs))input.parentElement.hidden=!visible(key,shown,inputs);};
  panel.addEventListener('change',sync);
  return {
   load(active,style,data){
    mount.hidden=!active;
    if(!active){panel.remove();return;}
    if(!panel.isConnected)mount.append(panel);
    shown=data;
    for(const [key,input] of Object.entries(inputs)){
     if(input.type==='checkbox')input.checked=style?.[key]??true;
     else input.value=style?.[key]??'';
    }
    if(data)for(const [key,label] of rename(data))inputs[key].parentElement.firstElementChild.textContent=label+' color';
    sync();
   },
   capture(guides=[]){
    return normalize({guides,...Object.fromEntries(Object.entries(inputs).flatMap(([key,input])=>
     input.type==='checkbox'?[[key,input.checked]]:input.value===''&&!input.validity.badInput?[]:
      [[key,input.type==='number'?input.valueAsNumber:input.value.trim()]]))});
   },
  };
 }
 return {normalize,createOptions};
}

/** For reports with several charts: `combined` puts them all in one figure, and `sizes` keeps the size of each separate chart. */
export function withSeparateCharts({name,keys,normalize:normalizeLook,createOptions:createLook}){
 function normalize({combined,sizes,...input}){
  const style=normalizeLook(input),wrong=()=>{throw new DataError('INVALID_RESULT_CONFIGURATION','Choose a valid '+name+' chart layout.');};
  if(combined!==undefined&&typeof combined!=='boolean')wrong();
  if(sizes!==undefined&&(!sizes||typeof sizes!=='object'||Array.isArray(sizes)||Object.keys(sizes).some(key=>!keys.includes(key))))wrong();
  const kept=keys.filter(key=>sizes?.[key]).map(key=>[key,normalizeChartSize(sizes[key])]);
  return {...style,...(combined?{combined:true}:{}),...(kept.length?{sizes:Object.fromEntries(kept)}:{})};
 }
 function createOptions(document,field,form){
  const options=createLook(document,field,form);
  let layout={};
  return {
   load(active,style,data){layout={combined:style?.combined,sizes:style?.sizes};options.load(active,style,data);},
   // The charts themselves change the layout, so the form only carries it along.
   capture:guides=>normalize({...options.capture(guides),...layout}),
  };
 }
 return {normalize,createOptions};
}
