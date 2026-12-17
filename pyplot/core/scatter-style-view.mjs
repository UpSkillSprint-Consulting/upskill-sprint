import {defaultSelectionStyle,scatterSeriesOrder} from './scatter-design.mjs';

export function createScatterStyleView(document,field,category){
 const element=(tag,text='')=>{const node=document.createElement(tag);node.textContent=text;return node;};
 function details(title){
  const panel=element('details');panel.append(element('summary',title));return panel;
 }
 const layers=details('Series layers'),selection=details('Point selection styles');
 const hint=element('p'),orderList=element('ol');
 orderList.setAttribute('aria-label','Series from back to front');
 layers.append(hint,orderList);
 const enabled=field('Enable point selection','enableSelection','checkbox',null,selection);
 const inputs={};
 for(const [key,label] of [['selected','Selected'],['unselected','Unselected']]){
  const color=field(label+' point color',key+'PointColor','text',null,selection);
  Object.assign(color,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use series color'});
  const size=field(label+' point size',key+'PointSize','number',null,selection);
  Object.assign(size,{min:2,max:32,step:'any',placeholder:'Use marker size'});
  const opacity=field(label+' point opacity',key+'PointOpacity','number',null,selection);
  Object.assign(opacity,{min:0,max:1,step:'any',required:true});
  inputs[key]={color,size,opacity};
 }
 let series=null,draftOrder=[],columnId;
 function renderLayers(focusKey,focusDirection){
  const applicable=series?.keys.length&&category.value===columnId;
  hint.textContent=applicable?'Series are drawn from back to front.':
   category.value?'Apply this grouping column to reorder its series.':'Choose a grouping column to reorder series.';
  orderList.hidden=!applicable;orderList.replaceChildren();
  if(!applicable)return;
  let focused;
  for(const [index,key] of draftOrder.entries()){
   const originalIndex=series.keys.indexOf(key),originalLabel=series.labels[originalIndex];
   const name=series.labels.filter(label=>label===originalLabel).length>1?
    originalLabel+' (series '+(originalIndex+1)+')':originalLabel;
   const row=element('li'),label=element('span',name);
   for(const [direction,step] of [['back',-1],['front',1]]){
    const button=element('button',direction==='back'?'Toward back':'Toward front');
    button.type='button';button.setAttribute('aria-label','Move '+name+' toward '+direction);
    const next=index+step;
    button.disabled=next<0||next>=draftOrder.length;
    button.addEventListener('click',()=>{
     [draftOrder[index],draftOrder[next]]=[draftOrder[next],draftOrder[index]];
     renderLayers(key,direction);
    });
    if(key===focusKey&&!button.disabled&&(!focused||direction===focusDirection))focused=button;
    row.append(button);
   }
   row.prepend(label);orderList.append(row);
  }
  focused?.focus();
 }
 function updateSelection(){
  for(const group of Object.values(inputs))for(const input of Object.values(group)){
   input.parentElement.hidden=input.disabled=selection.hidden||!enabled.checked;
  }
 }
 category.addEventListener('change',()=>renderLayers());
 enabled.addEventListener('change',updateSelection);
 return {
  layers,selection,
  load(scatter,style,categories,currentColumn){
   layers.hidden=selection.hidden=!scatter;
   columnId=currentColumn;series=categories??null;
   draftOrder=scatterSeriesOrder(series?.keys??[],style.seriesOrder);
   enabled.checked=Boolean(style.selection);
   const saved=style.selection??defaultSelectionStyle();
   for(const [key,group] of Object.entries(inputs)){
    for(const [field,input] of Object.entries(group))input.value=saved[key][field]??'';
   }
   renderLayers();updateSelection();
  },
  capture(){
   const edited=category.value===columnId&&draftOrder.some((key,index)=>key!==series.keys[index]);
   return {seriesOrder:edited?draftOrder:null,selection:enabled.checked?Object.fromEntries(Object.entries(inputs).map(([key,group])=>[key,{
    color:group.color.value||null,size:group.size.value===''?null:group.size.valueAsNumber,opacity:group.opacity.valueAsNumber,
   }])):null};
  },
 };
}
