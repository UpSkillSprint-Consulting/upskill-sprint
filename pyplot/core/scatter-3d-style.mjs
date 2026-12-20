import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeChartBounds} from './chart-axis-bounds.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const DEFAULT_3D_CAMERA=Object.freeze({
 eye:Object.freeze({x:1.45,y:1.45,z:1.15}),center:Object.freeze({x:0,y:0,z:0}),up:Object.freeze({x:0,y:0,z:1}),
});
const dims=['x','y','z'];
const symbols=['circle','circle-open','square','square-open','diamond','diamond-open','cross','x'];
const dashes=['solid','dash','dot','dashdot'];
const choices={
 fitDash:dashes.map(value=>[value,value]),fitVisible:[['true','Show fit'],['false','Hide fit']],
 fitBands:[['line','Line only'],['confidence','Confidence interval'],['prediction','Prediction interval'],['both','Both intervals']],
 view:[['3d','3D'],['xy','XY'],['xz','XZ'],['yz','YZ'],['linked','Linked views']],
 projection:[['perspective','Perspective'],['orthographic','Orthographic']],
 aspect:[['auto','Auto'],['cube','Equal visual lengths'],['data','Proportional to data range'],['manual','Manual proportions']],
 scaleX:[['linear','Linear'],['log','Logarithmic']],scaleY:[['linear','Linear'],['log','Logarithmic']],scaleZ:[['linear','Linear'],['log','Logarithmic']],
 symbol:[['auto','Auto by group'],...symbols.map(value=>[value,value])],
 sizeScale:[['area','Area proportional to value'],['diameter','Diameter proportional to value'],['sqrt','Compressed area scale']],
 palette:['Viridis','Cividis','Portland','Bluered','Greys','Turbo'].map(value=>[value,value]),
 groupMode:[['all','Combined'],['grid','Group grid'],['single','Single group']],
 fitScope:[['all','Across all rows'],['group','Per group']],
};
const defaults={view:'3d',projection:'perspective',aspect:'auto',scaleX:'linear',scaleY:'linear',scaleZ:'linear',
 xRatio:1,yRatio:1,zRatio:1,zTitle:'',symbol:'auto',sizeScale:'area',palette:'Viridis',pointSize:7,minSize:4,maxSize:28,
 opacity:.78,outline:0,fill:'',edge:'',wallColor:'',wallOpacity:.28,wallXY:false,wallXZ:false,wallYZ:false,
 sceneWalls:true,zGrid:true,reverseColor:false,groupMode:'all',group:'',fitScope:'all',equation:false,rSquared:false,guideX:null,guideY:null,guideZ:null,
 guideColor:'',guideOpacity:.16,guides:[],camera:null,groups:[],linkedZoom:true,probe:true,
 fitColor:'',fitWidth:null,fitDash:'solid',bandColor:'',bandOpacity:.22,colorMin:null,colorMax:null};
const range={xRatio:[.1,20],yRatio:[.1,20],zRatio:[.1,20],pointSize:[1,32],minSize:[1,48],maxSize:[1,100],
 opacity:[.05,1],outline:[0,6],wallOpacity:[.05,1],guideOpacity:[.05,.8],fitWidth:[.5,12],bandOpacity:[.02,.9],bubbleScale:[.25,3]};
const colors=['fill','edge','wallColor','guideColor','fitColor','bandColor'];
const toggles=['wallXY','wallXZ','wallYZ','sceneWalls','zGrid','reverseColor','equation','rSquared','linkedZoom','probe'];
const guideKeys=['guideX','guideY','guideZ'];
const groupKeys=['fill','symbol','opacity','pointSize','edge','outline','bubbleScale','fitVisible','fitBands','fitColor','fitWidth','fitDash','bandColor','bandOpacity'];
const sharedOnly=new Set(['bubbleScale','fitVisible','fitBands']);
const fitStyling=['fitColor','fitWidth','fitDash','bandColor','bandOpacity'];
const validGroup=key=>typeof key==='string'&&/^[a-f0-9]{64}$/.test(key);
const plain=value=>typeof value==='string'&&value.length<=120&&!/[<>\u0000-\u001f]/u.test(value);
const color=value=>value===''||typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
const invalid=()=>{throw new DataError(code,'Choose valid Scatter & Bubble styling, camera values, and bubble sizes.');};

export function normalizeScatter3dCamera(input){
 checkFields(input,['eye','center','up'],code);
 const camera={};
 for(const key of ['eye','center','up']){
  const vector=input[key]??DEFAULT_3D_CAMERA[key];checkFields(vector,dims,code);
  if(!dims.every(axis=>Number.isFinite(vector[axis])&&Math.abs(vector[axis])<=10000))invalid();
  camera[key]={x:vector.x,y:vector.y,z:vector.z};
 }
 if(Math.hypot(...Object.values(camera.eye))<.001||Math.hypot(...Object.values(camera.up))<.001)invalid();
 return camera;
}
function valid(key,value){
 if(key==='fitVisible')return typeof value==='boolean';
 if(['fitWidth','colorMin','colorMax'].includes(key)&&value===null)return true;
 if(['colorMin','colorMax'].includes(key))return Number.isFinite(value);
 if(choices[key])return choices[key].some(([id])=>id===value);
 if(range[key])return Number.isFinite(value)&&value>=range[key][0]&&value<=range[key][1];
 if(colors.includes(key))return color(value);
 if(toggles.includes(key))return typeof value==='boolean';
 if(guideKeys.includes(key))return value===null||Number.isFinite(value);
 return true;
}
export function normalizeScatter3dStyle(input){
 checkFields(input,Object.keys(defaults),code);
 const options={...defaults,...input};
 if(!Object.entries(options).every(([key,value])=>valid(key,value))||options.minSize>options.maxSize||
    !plain(options.zTitle)||options.group!==''&&!validGroup(options.group)||!Array.isArray(options.groups)||options.groups.length>96)invalid();
 if(options.colorMin!==null&&options.colorMax!==null&&options.colorMin>=options.colorMax)invalid();
 if(!Array.isArray(options.guides)||options.guides.length>24)invalid();
 options.guides=options.guides.map(guide=>{
  checkFields(guide,['axis','value','label','color','width','dash','opacity'],code);
  const next={label:'',color:'',width:1.5,dash:'dot',opacity:.16,...guide};
  if(!dims.includes(next.axis)||!Number.isFinite(next.value)||!plain(next.label)||!color(next.color)||
    !Number.isFinite(next.width)||next.width<.5||next.width>12||!dashes.includes(next.dash)||!valid('guideOpacity',next.opacity))invalid();
  return next;
 });
 options.camera=options.camera===null?null:normalizeScatter3dCamera(options.camera);
 const seen=new Set();
 options.groups=options.groups.map(item=>{
  checkFields(item,['key','title','bounds',...groupKeys],code);
  if(!validGroup(item.key)||seen.has(item.key)||groupKeys.some(key=>Object.hasOwn(item,key)&&!valid(key,item[key]))||
     item.title!==undefined&&!plain(item.title))invalid();
  if(item.bounds)checkFields(item.bounds,dims,code);
  seen.add(item.key);return {...item,...(item.bounds?{bounds:normalizeChartBounds(item.bounds)}:{})};
 });
 return options;
}

export function createScatter3dStyleView(document,field,parent){
 const node=(tag,text)=>{const item=document.createElement(tag);if(text)item.textContent=text;return item;};
 const root=node('details'),controls=node('div'),shared=node('div'),groupHost=node('div');
 root.append(node('summary','Scatter & Bubble customization'),controls,shared,groupHost);
 const labels={view:'Initial view',projection:'3D camera projection',aspect:'3D axis proportions',xRatio:'X proportion',yRatio:'Y proportion',
  zRatio:'Z proportion',scaleX:'X axis scale',scaleY:'Y axis scale',scaleZ:'Z axis scale',zTitle:'Z axis title',symbol:'Marker shape',
  pointSize:'Point diameter (px)',minSize:'Minimum bubble diameter (px)',maxSize:'Maximum bubble diameter (px)',sizeScale:'Bubble scale',
  palette:'Continuous color scale',reverseColor:'Reverse color scale',opacity:'Point opacity',outline:'Marker outline width',fill:'Marker fill color',
  edge:'Marker outline color',wallColor:'Wall color',wallOpacity:'Projection opacity',wallXY:'Project onto XY wall',wallXZ:'Project onto XZ wall',
  wallYZ:'Project onto YZ wall',sceneWalls:'Show scene walls',zGrid:'Show Z grid lines',groupMode:'Group layout',group:'Displayed group',
  fitScope:'Fit scope',equation:'Show fit equation',rSquared:'Show fit R²',guideX:'Reference plane X value',guideY:'Reference plane Y value',
  guideZ:'Reference plane Z value',guideColor:'Reference plane color',guideOpacity:'Reference plane opacity',
  linkedZoom:'Link zoom across flat views',probe:'Show linked coordinate probe',colorMin:'Color scale minimum',colorMax:'Color scale maximum',
  fitColor:'Fit line color',fitWidth:'Fit line width',fitDash:'Fit line style',bandColor:'Interval fill color',bandOpacity:'Interval opacity',
  fitVisible:'Group fit',fitBands:'Group fit intervals',bubbleScale:'Group bubble size multiplier'};
 const inputs={},optionalNumbers=['fitWidth','colorMin','colorMax'];
 function configure(input,key){
  if(range[key])Object.assign(input,{min:range[key][0],max:range[key][1],step:'any'});
  if(guideKeys.includes(key)||optionalNumbers.includes(key))Object.assign(input,{step:'any',placeholder:optionalNumbers.includes(key)?'Auto':'Off'});
  if(colors.includes(key))Object.assign(input,{pattern:'#[0-9a-fA-F]{6}',maxLength:7,placeholder:'Use theme'});
 }
 for(const [key,label] of Object.entries(labels)){
  if(sharedOnly.has(key))continue;
  const list=choices[key]??(key==='group'?[]:null);
  const type=list?'':toggles.includes(key)?'checkbox':range[key]||guideKeys.includes(key)||optionalNumbers.includes(key)?'number':'text';
  inputs[key]=field(label,'spatial-'+key,type,list,groupKeys.includes(key)?shared:controls);
  configure(inputs[key],key);
 }
 const scope=field('Apply Scatter & Bubble styling to','spatial-scope','',[['all','All groups'],['selected','Selected group']],controls);
 const guideHost=node('div'),guideList=node('div'),addGuide=node('button','Add reference line or plane');
 addGuide.type='button';guideHost.append(guideList,addGuide);controls.append(guideHost);
 let groups=[],saved=new Map(),camera=null,settings={},guideRows=[],retainedGuides=[];
 function addReference(guide={}){
  const entry=node('fieldset'),remove=node('button','Remove reference line or plane');
  entry.append(node('legend','Reference line or plane'));
  const values={axis:guide.axis??'x',value:guide.value??'',label:guide.label??'',color:guide.color??'',width:guide.width??1.5,dash:guide.dash??'dot',opacity:guide.opacity??.16};
  const entries=Object.entries(values).map(([key,value])=>{
   const label=node('label',({axis:'Reference axis',value:'Reference value',label:'Reference label',color:'Reference color',width:'Reference line width',dash:'Reference line style',opacity:'Reference plane opacity'})[key]+' ');
   const choices=key==='axis'?(settings.is3d?dims:dims.slice(0,2)):key==='dash'?dashes:null;
   const input=node(choices?'select':'input');
   if(choices)input.append(...choices.map(item=>new document.defaultView.Option(item,item)));
   else if(typeof value==='number'||key==='value')Object.assign(input,{type:'number',step:'any'});
   if(key==='opacity')label.hidden=!settings.is3d;
   input.value=value;label.append(input);entry.append(label);
   return [key,input];
  });
  remove.type='button';remove.addEventListener('click',()=>{
   guideRows=guideRows.filter(item=>item!==entries);entry.remove();addGuide.disabled=false;
   root.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));
  });
  entry.append(remove);guideList.append(entry);guideRows.push(entries);addGuide.disabled=guideRows.length+retainedGuides.length>=24;
 }
 addGuide.addEventListener('click',()=>addReference());
 function sync(){
  const single=scope.value==='selected'&&groups.length>1;
  inputs.group.parentElement.hidden=groups.length<2||!single&&inputs.groupMode.value!=='single';
  shared.hidden=single;
  for(const entry of groups)entry.root.hidden=!single||inputs.group.value!==entry.key;
  for(const key of ['xRatio','yRatio','zRatio'])inputs[key].parentElement.hidden=!settings.is3d||inputs.aspect.value!=='manual';
 }
 for(const input of [scope,inputs.group,inputs.groupMode,inputs.aspect])input.addEventListener('change',sync);
 function groupControls(list){
  groupHost.replaceChildren();
  groups=list.map(({key,label})=>{
   const set=node('fieldset');set.append(node('legend',label));groupHost.append(set);
   const entries=['title',...groupKeys].map(name=>{
    const wrap=node('label',(name==='title'?'Group title':labels[name])+' '),list=choices[name];
    const input=node(list?'select':'input');wrap.append(input);set.append(wrap);
    if(list)input.replaceChildren(new document.defaultView.Option('Use shared setting',''),
     ...list.map(([value,label])=>new document.defaultView.Option(label,value)));
    else input.type=range[name]?'number':'text';
    input.value=saved.get(key)?.[name]??'';configure(input,name);
    wrap.hidden=(settings.bubble&&name==='pointSize')||(!settings.bubble&&name==='bubbleScale')||
     (settings.continuous&&name==='fill')||(!settings.fit&&[...fitStyling,'fitVisible','fitBands'].includes(name));
    return [name,input];
   });
   const bounds=(settings.is3d?dims:dims.slice(0,2)).map(axis=>[axis,['Minimum','Maximum'].map((endpoint,index)=>{
    const label=node('label','Group '+axis.toUpperCase()+' '+endpoint.toLowerCase()+' '),input=node('input');
    Object.assign(input,{type:'number',step:'any',placeholder:'Shared',value:saved.get(key)?.bounds?.[axis]?.[index]??''});
    label.append(input);set.append(label);return input;
   })]);
   const reset=node('button','Reset group style');reset.type='button';
   reset.addEventListener('click',()=>{for(const input of [...entries.map(([,input])=>input),...bounds.flatMap(([,inputs])=>inputs)])input.value='';root.dispatchEvent(new document.defaultView.Event('input',{bubbles:true}));});
   set.append(reset);
   return {key,root:set,entries,bounds};
  });
 }
 return {
  load(data,style){
   if(!data){root.remove();return;}
   if(root.parentElement!==parent)parent.append(root);
   const options=normalizeScatter3dStyle(style??{}),is3d=data.request.options.mode==='3d';
   settings={is3d,bubble:Boolean(data.request.options.size),continuous:Boolean(data.request.options.color),fit:data.request.options.fit!=='none'};camera=options.camera;
   guideList.replaceChildren();guideRows=[];addGuide.disabled=false;
   retainedGuides=is3d?[]:options.guides.filter(guide=>guide.axis==='z');
   for(const guide of options.guides)if(is3d||guide.axis!=='z')addReference(guide);
   addGuide.disabled=guideRows.length+retainedGuides.length>=24;
   const visibleGroups=data.result.groups;
   inputs.group.replaceChildren(...visibleGroups.map(({key,label})=>new document.defaultView.Option(label,key)));
   inputs.view.replaceChildren(...choices.view.filter(([value])=>is3d||value==='xy')
    .map(([value,label])=>new document.defaultView.Option(label,value)));
   saved=new Map(options.groups.map(item=>[item.key,item]));groupControls(visibleGroups);
   for(const [key,input] of Object.entries(inputs)){
    if(input.type==='checkbox')input.checked=options[key];else input.value=options[key]??'';
   }
   if(!inputs.group.value)inputs.group.value=visibleGroups[0]?.key??'';
   if(!is3d)inputs.view.value='xy';
   for(const key of ['view','projection','aspect','scaleZ','zTitle','wallColor','wallOpacity','wallXY','wallXZ','wallYZ','sceneWalls','zGrid','guideZ']){
    inputs[key].parentElement.hidden=!is3d;
   }
   for(const key of ['minSize','maxSize','sizeScale'])inputs[key].parentElement.hidden=!data.request.options.size;
   inputs.pointSize.parentElement.hidden=settings.bubble;
   inputs.fill.parentElement.hidden=settings.continuous;
   inputs.pointSize.disabled=settings.bubble;inputs.fill.disabled=settings.continuous;
   inputs.linkedZoom.parentElement.hidden=!is3d;
   for(const key of ['palette','reverseColor','colorMin','colorMax'])inputs[key].parentElement.hidden=!data.request.options.color;
   for(const key of ['fitScope','equation','rSquared',...fitStyling])inputs[key].parentElement.hidden=data.request.options.fit==='none';
   inputs.groupMode.parentElement.hidden=scope.parentElement.hidden=groups.length<2;
   scope.value='all';sync();
  },
  updateView(patch){
   if(patch.view&&[...inputs.view.options].some(option=>option.value===patch.view))inputs.view.value=patch.view;
   if(patch.group!==undefined)inputs.group.value=patch.group;
   if(patch.groupMode)inputs.groupMode.value=patch.groupMode;
   if(patch.editGroup){
    for(let section=root;section;section=section.parentElement?.closest('details'))section.open=true;
    scope.value='selected';
   }
   if(Object.hasOwn(patch,'linkedZoom'))inputs.linkedZoom.checked=patch.linkedZoom;
   if(Object.hasOwn(patch,'probe'))inputs.probe.checked=patch.probe;
   if(patch.projection)inputs.projection.value=patch.projection;
   if(Object.hasOwn(patch,'camera'))camera=patch.camera;
   sync();
  },
  capture(previousCamera=camera){
   const out={camera:previousCamera};
   for(const [key,input] of Object.entries(inputs))out[key]=input.type==='checkbox'?input.checked:input.type==='number'?
    ((guideKeys.includes(key)||optionalNumbers.includes(key))&&!input.value&&!input.validity.badInput?null:input.valueAsNumber):input.value;
   const overrides=new Map(saved);
   for(const {key,entries,bounds} of groups){
    const value=Object.fromEntries(entries.filter(([,input])=>input.value||input.validity.badInput)
     .map(([name,input])=>[name,input.type==='number'?input.valueAsNumber:name==='fitVisible'?input.value==='true':input.value]));
    const ranges=Object.fromEntries(bounds.map(([axis,inputs])=>[axis,inputs.map(input=>input.value||input.validity.badInput?input.valueAsNumber:null)]));
    if(Object.values(ranges).some(range=>range.some(endpoint=>endpoint!==null)))value.bounds=ranges;
    if(Object.keys(value).length)overrides.set(key,{key,...value});else overrides.delete(key);
   }
   const guides=guideRows.filter(entries=>entries.find(([key])=>key==='value')[1].value.trim()!=='')
    .map(entries=>Object.fromEntries(entries.map(([key,input])=>[key,input.type==='number'?input.valueAsNumber:input.value])));
   return normalizeScatter3dStyle({...out,guides:[...guides,...retainedGuides],groups:[...overrides.values()]});
  },
 };
}
export const scatter3dSymbols=symbols;
