import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const defaults={orientation:'vertical',labels:'auto',measure:'value',view:'grid',group:'',
 line:true,threshold:80,barColor:'',lineColor:'',thresholdColor:'',lineWidth:2.5,barOpacity:1,
 dash:'solid',barBorderWidth:0,spacing:.18,groups:[]};
const choices={
 orientation:[['vertical','Vertical'],['horizontal','Horizontal']],
 labels:[['auto','Auto'],['none','Hide'],['value','Value'],['share','Category share'],['both','Value and share']],
 measure:[['value','Category total'],['share','Category share (%)']],
 view:[['grid','All groups'],['single','Single group']],
 dash:[['solid','Solid'],['dash','Dashed'],['dot','Dotted'],['dashdot','Dash-dot']],
};
const ranges={threshold:[0,100],lineWidth:[.5,10],barOpacity:[.05,1],barBorderWidth:[0,6],spacing:[0,.8]};
const colors=['barColor','lineColor','thresholdColor'];
const groupKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const colorValue=value=>typeof value==='string'&&(value===''||/^#[0-9a-f]{6}$/i.test(value));

export function normalizeParetoStyle(input){
 checkFields(input,Object.keys(defaults),code);
 const options={...defaults,...input};
 if(Object.entries(choices).some(([key,items])=>!items.some(([value])=>value===options[key]))||
    Object.entries(ranges).some(([key,[min,max]])=>(
     !(key==='threshold'&&options[key]===null)&&(!Number.isFinite(options[key])||options[key]<min||options[key]>max)))||
    colors.some(key=>!colorValue(options[key]))||typeof options.line!=='boolean'||
    options.group!==''&&!groupKey(options.group)||!Array.isArray(options.groups)||options.groups.length>120)
  throw new DataError(code,'Enter valid Pareto colors, spacing, line width and a cutoff between 0% and 100%.');
 const seen=new Set();
 options.groups=options.groups.map(item=>{
  checkFields(item,['key','barColor','lineColor'],code);
  if(!groupKey(item.key)||seen.has(item.key)||!['barColor','lineColor'].every(key=>colorValue(item[key]??'')))
   throw new DataError(code,'Choose valid colors for each Pareto group.');
  seen.add(item.key);
  return {...item};
 });
 return options;
}

export function createParetoOptions(document,field,parent){
 const root=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Pareto bars and cumulative line';root.append(summary);parent.append(root);
 const labels={orientation:'Pareto orientation',measure:'Bar measure',view:'Pareto group view',group:'Displayed Pareto group',
  labels:'Pareto bar labels',line:'Show cumulative line',threshold:'Cumulative cutoff (%)',barColor:'Pareto bar color',
  lineColor:'Cumulative line color',thresholdColor:'Cutoff line color',lineWidth:'Cumulative line width',
  barOpacity:'Pareto bar opacity',dash:'Cumulative line style',barBorderWidth:'Pareto bar border width',spacing:'Pareto bar spacing'};
 const fields={};
 for(const [key,label] of Object.entries(labels)){
  const items=choices[key]??(key==='group'?[]:null);
  const type=items?'select':key==='line'?'checkbox':ranges[key]?'number':'text';
  const input=field(label,'pareto-'+key,items?'':type,items,root);
  fields[key]=input;
  if(ranges[key])Object.assign(input,{min:ranges[key][0],max:ranges[key][1],step:'any'});
  if(colors.includes(key)){input.pattern='#[0-9a-fA-F]{6}';input.placeholder='Use theme';}
 }
 const groupStyles=document.createElement('details'),groupHeading=document.createElement('summary'),styleList=document.createElement('div');
 groupHeading.textContent='Pareto group colors';groupStyles.append(groupHeading,styleList);root.append(groupStyles);
 let storedGroups=new Map(),groupInputs=[];
 function groupColors(panels){
  groupStyles.hidden=panels.length<2;
  styleList.replaceChildren();
  groupInputs=panels.length<2?[]:panels.map(({key,label})=>{
   const set=document.createElement('fieldset'),legend=document.createElement('legend');
   legend.textContent=label;set.append(legend);styleList.append(set);
   const inputs=['barColor','lineColor'].map(name=>{
    const box=document.createElement('label'),input=document.createElement('input');
    input.pattern='#[0-9a-fA-F]{6}';input.placeholder='Use shared color';
    input.value=storedGroups.get(key)?.[name]??'';
    box.append(document.createTextNode(labels[name]+' '),input);set.append(box);
    return [name,input];
   });
   return [key,inputs];
  });
 }
 fields.threshold.placeholder='No cutoff';
 fields.view.addEventListener('change',()=>{fields.group.parentElement.hidden=fields.view.value!=='single';});
 return {
  load(enabled,style,panels=[]){
   root.hidden=!enabled;
   const options=normalizeParetoStyle(style??{});
   fields.group.replaceChildren(...panels.map(({label,key})=>new document.defaultView.Option(label||'All categories',key)));
   for(const [key,input] of Object.entries(fields)){
    if(key==='line')input.checked=options[key];
    else input.value=options[key]??'';
   }
   if(!fields.group.value&&panels.length)fields.group.value=panels[0].key;
   storedGroups=new Map(options.groups.map(item=>[item.key,item]));
   groupColors(panels);
   fields.view.parentElement.hidden=panels.length<2;
   fields.group.parentElement.hidden=panels.length<2||options.view!=='single';
  },
  capture(){
   const options=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,key==='line'?input.checked:
    ranges[key]?input.value===''&&key==='threshold'&&!input.validity.badInput?null:input.valueAsNumber:input.value]));
   const overrides=new Map(storedGroups);
   for(const [key,inputs] of groupInputs){
    const group=Object.fromEntries(inputs.filter(([,input])=>input.value).map(([name,input])=>[name,input.value]));
    if(Object.keys(group).length)overrides.set(key,{key,...group});else overrides.delete(key);
   }
   return normalizeParetoStyle({...options,groups:[...overrides.values()]});
  },
 };
}
