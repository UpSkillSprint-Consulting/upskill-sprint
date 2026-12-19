import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';

export const BAR_LAYOUTS=Object.freeze([
 ['group','Side by side'],['stack','Stacked'],['percent','100% stacked'],['grid','Panel grid'],['single','Single group'],
]);
const code='INVALID_RESULT_CONFIGURATION';
const invalid=()=>{throw new DataError(code,'Choose valid Bar Chart layout, colors, and axis settings.');};
const hex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const between=(value,min,max)=>Number.isFinite(value)&&value>=min&&value<=max;
const metrics={opacity:[.05,1],spacing:[0,.85],borderWidth:[0,8],groupGap:[0,2],columns:[1,4]};
const labelContents=[['auto','Value or share from layout'],['value','Value'],['share','Share (%)'],['both','Value and share']];
const maxSavedOverrides=2000;
export function normalizeBarStyle(input){
 checkFields(input,['orientation','layout','labels','shared','series','selected','color','borderColor','range','reference',
  'showTotals','showAxisTitles','showGroupLabels','labelContent','labelDecimals','labelGrouping',...Object.keys(metrics)],code);
 const {orientation='vertical',layout='group',labels='none',shared=true,series=[],selected=null,color,borderColor,range,reference}=input;
 if(!['vertical','horizontal'].includes(orientation)||!BAR_LAYOUTS.some(([key])=>key===layout)||
    !['none','inside','outside'].includes(labels)||typeof shared!=='boolean'||
    selected!==null&&(typeof selected!=='string'||!/^[0-9a-f]{64}$/.test(selected))||
    !Array.isArray(series)||series.length>maxSavedOverrides||color!==undefined&&!hex(color)||borderColor!==undefined&&!hex(borderColor)||
    range!==undefined&&(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]>=range[1])||
    reference!==undefined&&!Number.isFinite(reference))invalid();
 for(const key of ['showTotals','showAxisTitles','showGroupLabels','labelGrouping'])
  if(Object.hasOwn(input,key)&&typeof input[key]!=='boolean')invalid();
 if(input.labelContent!==undefined&&!labelContents.some(([value])=>value===input.labelContent)||
    input.labelDecimals!==undefined&&(!Number.isInteger(input.labelDecimals)||!between(input.labelDecimals,0,8)))invalid();
 for(const [name,[min,max]] of Object.entries(metrics))
  if(Object.hasOwn(input,name)&&(!between(input[name],min,max)||name==='columns'&&!Number.isInteger(input[name])))invalid();
 const seen=new Set();
 const styles=Array.from(series,style=>{
  checkFields(style,['key','color','opacity'],code);
  const {key,color,opacity}=style;
  if(typeof key!=='string'||!/^[0-9a-f]{64}$/.test(key)||seen.has(key)||color!==undefined&&!hex(color)||
     opacity!==undefined&&!between(opacity,.05,1))invalid();
  seen.add(key);return {...style};
 });
 return {...input,orientation,layout,labels,shared,selected,series:styles};
}

export function createBarOptions(document,field,form){
 const mount=document.createElement('div'),panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Bar layout and appearance';panel.append(summary);form.append(mount);
 const add=(label,key,type,options=null)=>field(label,'bar-'+key,type,options,panel);
 const orientation=add('Bar orientation','orientation','',[['vertical','Vertical'],['horizontal','Horizontal']]);
 const layout=add('Bar layout','layout','',BAR_LAYOUTS);
 const labels=add('Data labels','labels','',[['none','Hide'],['inside','Inside bars'],['outside','At bar ends']]);
 const labelContent=add('Data label content','labelContent','',labelContents);
 const labelDecimals=add('Data label decimal places','labelDecimals','number');
 Object.assign(labelDecimals,{min:0,max:8,step:1,placeholder:'Automatic'});
 const labelGrouping=add('Thousands separators','labelGrouping','checkbox');
 const showTotals=add('Show stack totals','showTotals','checkbox');
 const showAxisTitles=add('Show axis titles','showAxisTitles','checkbox');
 const showGroupLabels=add('Show nested group labels','showGroupLabels','checkbox');
 const selected=add('Selected group','selected','',[]);
 const shared=add('Share value axis across panels','shared','checkbox');
 const floats=Object.fromEntries([
  ['opacity','Bar opacity'],['spacing','Bar spacing (fraction)'],['borderWidth','Bar border width'],
  ['groupGap','Gap between nested groups'],['columns','Panels per row'],
 ].map(([key,label])=>{
  const input=add(label,key,'number');
  Object.assign(input,{min:metrics[key][0],max:metrics[key][1],step:key==='columns'?1:'any',placeholder:'Automatic'});
  return [key,input];
 }));
 const color=add('Bar fill color','color','text'),borderColor=add('Bar border color','borderColor','text');
 const rangeMin=add('Value axis minimum','minimum','number'),rangeMax=add('Value axis maximum','maximum','number');
 const reference=add('Value reference line','reference','number');
 for(const input of [rangeMin,rangeMax,reference])input.step='any';
 for(const input of [color,borderColor])Object.assign(input,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
 const groupPanel=document.createElement('div');panel.append(groupPanel);
 let rows=[],retained=[],nested=false;
 function sync(){
  const panels=['grid','single'].includes(layout.value);
  selected.parentElement.hidden=shared.parentElement.hidden=!panels;
  floats.columns.parentElement.hidden=layout.value!=='grid';
  const stack=['stack','percent'].includes(layout.value);
  showTotals.parentElement.hidden=!stack;
  showGroupLabels.parentElement.hidden=!nested;
  labelContent.parentElement.hidden=labels.value==='none';
  labelDecimals.parentElement.hidden=labelGrouping.parentElement.hidden=labels.value==='none'&&!(stack&&showTotals.checked);
 }
 layout.addEventListener('change',sync);
 labels.addEventListener('change',sync);showTotals.addEventListener('change',sync);
 return {
  load(active,style,data){
   mount.hidden=!active;
   if(!active){panel.remove();return;}
   if(!panel.isConnected)mount.append(panel);
   const saved=style??{};
   orientation.value=saved.orientation??'vertical';layout.value=saved.layout??'group';labels.value=saved.labels??'none';
   labelContent.value=saved.labelContent??'auto';labelDecimals.value=saved.labelDecimals??'';
   labelGrouping.checked=saved.labelGrouping??false;showTotals.checked=saved.showTotals??false;
   showAxisTitles.checked=saved.showAxisTitles??true;showGroupLabels.checked=saved.showGroupLabels??true;
   nested=data?.result.nested??false;
   shared.checked=saved.shared??true;
   color.value=saved.color??'';borderColor.value=saved.borderColor??'';
   rangeMin.value=saved.range?.[0]??'';rangeMax.value=saved.range?.[1]??'';reference.value=saved.reference??'';
   for(const [key,input] of Object.entries(floats))input.value=saved[key]??'';
   const groups=data?.result.series??[],Option=document.defaultView.Option;
   selected.replaceChildren(new Option('First group',''),...groups.map(({key,label})=>new Option(label,key)));
   selected.value=groups.some(group=>group.key===saved.selected)?saved.selected:'';
   groupPanel.replaceChildren();
   rows=groups.filter(({label})=>groups.length>1||label!=='Values').map(({key,label})=>{
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=label;group.append(legend);groupPanel.append(group);
    const override=saved.series?.find(item=>item.key===key);
    const fill=field('Group fill color','bar-fill-'+key,'text',null,group);
    const opacity=field('Group opacity','bar-opacity-'+key,'number',null,group);
    Object.assign(fill,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,value:override?.color??''});
    Object.assign(opacity,{min:.05,max:1,step:'any',value:override?.opacity??''});
    return {key,fill,opacity};
   });
   const editable=new Set(rows.map(row=>row.key));
   retained=(saved.series??[]).filter(item=>!editable.has(item.key));
   sync();
  },
  capture(){
   const entered=input=>input.value!==''||input.validity.badInput;
   const numeric=Object.fromEntries(Object.entries(floats).filter(([,input])=>entered(input))
    .map(([key,input])=>[key,input.valueAsNumber]));
   return normalizeBarStyle({orientation:orientation.value,layout:layout.value,labels:labels.value,shared:shared.checked,
    labelContent:labelContent.value,labelGrouping:labelGrouping.checked,showTotals:showTotals.checked,
    showAxisTitles:showAxisTitles.checked,showGroupLabels:showGroupLabels.checked,
    ...(entered(labelDecimals)?{labelDecimals:labelDecimals.valueAsNumber}:{}),
    selected:selected.value||null,...numeric,...(color.value?{color:color.value}:{}),...(borderColor.value?{borderColor:borderColor.value}:{}),
    ...(entered(rangeMin)||entered(rangeMax)?{range:[rangeMin.valueAsNumber,rangeMax.valueAsNumber]}:{}),
    ...(entered(reference)?{reference:reference.valueAsNumber}:{}),
    series:[...retained,...rows.filter(({fill,opacity})=>fill.value||entered(opacity)).map(({key,fill,opacity})=>({key,
     ...(fill.value?{color:fill.value}:{}),...(entered(opacity)?{opacity:opacity.valueAsNumber}:{})}))]});
  },
 };
}
