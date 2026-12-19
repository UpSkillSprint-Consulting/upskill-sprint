import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeScatterGuides} from './scatter-guides.mjs';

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
const groupKey=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const validRange=range=>Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<range[1];
export const BAR_HOVER_FIELDS=[
 ['category','Category path'],['value','Aggregated value'],['count','Valid observations'],['rows','Source rows'],
 ['excluded','Excluded observations'],['error','Error interval'],['share','Share of category'],['baseline','Baseline comparison'],
];
const defaultHover=['category','value','count','error','share','baseline'];
export function normalizeBarStyle(input){
 checkFields(input,['orientation','layout','labels','shared','series','selected','color','borderColor','range','reference',
  'showTotals','showAxisTitles','showGroupLabels','labelContent','labelDecimals','labelGrouping','guides','hoverFields',
  'baseline','comparison',...Object.keys(metrics)],code);
 const {orientation='vertical',layout='group',labels='auto',shared=true,series=[],selected=null,color,borderColor,range,reference}=input;
 if(!['vertical','horizontal'].includes(orientation)||!BAR_LAYOUTS.some(([key])=>key===layout)||
    !['auto','none','inside','outside'].includes(labels)||typeof shared!=='boolean'||
    selected!==null&&(typeof selected!=='string'||!/^[0-9a-f]{64}$/.test(selected))||
    !Array.isArray(series)||series.length>maxSavedOverrides||color!==undefined&&!hex(color)||borderColor!==undefined&&!hex(borderColor)||
    range!==undefined&&!validRange(range)||
    reference!==undefined&&!Number.isFinite(reference))invalid();
 const {baseline,comparison,hoverFields}=input;
 if(baseline!==undefined&&!groupKey(baseline)||comparison!==undefined&&!['none','difference','percent'].includes(comparison)||
    comparison&&comparison!=='none'&&!baseline||
    hoverFields!==undefined&&(!Array.isArray(hoverFields)||new Set(hoverFields).size!==hoverFields.length||
     !hoverFields.every(value=>BAR_HOVER_FIELDS.some(([key])=>key===value))))invalid();
 const guides=input.guides===undefined?undefined:normalizeScatterGuides(input.guides);
 if(guides?.some(guide=>guide.axis!=='y'))invalid();
 for(const key of ['showTotals','showAxisTitles','showGroupLabels','labelGrouping'])
  if(Object.hasOwn(input,key)&&typeof input[key]!=='boolean')invalid();
 if(input.labelContent!==undefined&&!labelContents.some(([value])=>value===input.labelContent)||
    input.labelDecimals!==undefined&&(!Number.isInteger(input.labelDecimals)||!between(input.labelDecimals,0,8)))invalid();
 for(const [name,[min,max]] of Object.entries(metrics))
  if(Object.hasOwn(input,name)&&(!between(input[name],min,max)||name==='columns'&&!Number.isInteger(input[name])))invalid();
 const seen=new Set();
 const styles=Array.from(series,style=>{
  checkFields(style,['key','color','opacity','borderColor','borderWidth','labels','range','title'],code);
  const {key,color,opacity,borderColor,borderWidth,labels,range,title}=style;
  if(!groupKey(key)||seen.has(key)||color!==undefined&&!hex(color)||opacity!==undefined&&!between(opacity,.05,1)||
     borderColor!==undefined&&!hex(borderColor)||borderWidth!==undefined&&!between(borderWidth,0,8)||
     labels!==undefined&&!['none','inside','outside'].includes(labels)||range!==undefined&&!validRange(range)||
     title!==undefined&&(typeof title!=='string'||title.length>80||/[<>\u0000-\u001f]/.test(title)))invalid();
  seen.add(key);return {...style};
 });
 return {...input,orientation,layout,labels,shared,selected,series:styles,...(guides?{guides}:{})};
}

export function createBarOptions(document,field,form){
 const mount=document.createElement('div'),panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Bar layout and appearance';panel.append(summary);form.append(mount);
 const add=(label,key,type,options=null)=>field(label,'bar-'+key,type,options,panel);
 const orientation=add('Bar orientation','orientation','',[['vertical','Vertical'],['horizontal','Horizontal']]);
 const layout=add('Bar layout','layout','',BAR_LAYOUTS);
 const labels=add('Data labels','labels','',[['auto','Auto'],['none','Hide'],['inside','Inside bars'],['outside','At bar ends']]);
 const labelContent=add('Data label content','labelContent','',labelContents);
 const labelDecimals=add('Data label decimal places','labelDecimals','number');
 Object.assign(labelDecimals,{min:0,max:8,step:1,placeholder:'Automatic'});
 const labelGrouping=add('Thousands separators','labelGrouping','checkbox');
 const showTotals=add('Show stack totals','showTotals','checkbox');
 const showAxisTitles=add('Show axis titles','showAxisTitles','checkbox');
 const showGroupLabels=add('Show nested group labels','showGroupLabels','checkbox');
 const selected=add('Selected group','selected','',[]);
 const scope=add('Apply to','scope','',[['all','All groups'],['selected','Selected group']]);
 const baseline=add('Baseline series','baseline','',[]);
 const comparison=add('Baseline display','comparison','',[['none','Original values'],['difference','Difference from baseline'],['percent','Percent change from baseline']]);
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
 for(const input of [rangeMin,rangeMax])input.step='any';
 for(const input of [color,borderColor])Object.assign(input,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
 const groupPanel=document.createElement('div');panel.append(groupPanel);
 const hover=document.createElement('fieldset'),hoverTitle=document.createElement('legend');
 hoverTitle.textContent='Tooltip fields';hover.append(hoverTitle);panel.append(hover);
 let rows=[],retained=[],nested=false,requestedBaseline,hoverEntries=[];
 function drawHover(focus){
  let nextFocus;
  hover.replaceChildren(hoverTitle,...hoverEntries.map((entry,index)=>{
   const row=document.createElement('div'),label=document.createElement('label'),check=document.createElement('input');
   check.type='checkbox';check.checked=entry.checked;
   check.addEventListener('change',()=>{entry.checked=check.checked;});
   label.append(check,document.createTextNode(' '+entry.label));row.append(label);
   for(const [step,caption] of [[-1,'up'],[1,'down']]){
    const button=document.createElement('button');button.type='button';button.textContent='Move '+caption;
    button.setAttribute('aria-label','Move tooltip '+entry.label+' '+caption);button.disabled=!hoverEntries[index+step];
    if(entry===focus?.entry&&!button.disabled&&(!nextFocus||step===focus.step))nextFocus=button;
    button.addEventListener('click',()=>{
     [hoverEntries[index],hoverEntries[index+step]]=[hoverEntries[index+step],entry];
     drawHover({entry,step});
    });
    row.append(button);
   }
   return row;
  }));
  nextFocus?.focus();
 }
 function sync(){
  const panels=['grid','single'].includes(layout.value);
  const selectedOnly=scope.value==='selected';
  selected.parentElement.hidden=!(panels||selectedOnly);
  shared.parentElement.hidden=!panels;
  floats.columns.parentElement.hidden=layout.value!=='grid';
  const stack=['stack','percent'].includes(layout.value);
  showTotals.parentElement.hidden=!stack;
  showGroupLabels.parentElement.hidden=!nested;
  for(const input of [labels,color,borderColor,floats.opacity,floats.borderWidth,rangeMin,rangeMax])input.parentElement.hidden=selectedOnly;
  labelContent.parentElement.hidden=selectedOnly||labels.value==='none'&&!rows.some(row=>['inside','outside'].includes(row.groupLabels.value));
  labelDecimals.parentElement.hidden=labelGrouping.parentElement.hidden=labelContent.parentElement.hidden&&!(stack&&showTotals.checked);
  for(const row of rows){
   row.group.hidden=selectedOnly&&(selected.value||rows[0]?.key)!==row.key;
   for(const input of row.range)input.parentElement.hidden=!panels||shared.checked;
  }
  comparison.parentElement.hidden=!baseline.value;
 }
 layout.addEventListener('change',sync);
 labels.addEventListener('change',sync);showTotals.addEventListener('change',sync);
 selected.addEventListener('change',sync);shared.addEventListener('change',sync);scope.addEventListener('change',sync);
 baseline.addEventListener('change',()=>{requestedBaseline=baseline.value||undefined;sync();});
 return {
  load(active,style,data){
   mount.hidden=!active;
   if(!active){panel.remove();return;}
   if(!panel.isConnected)mount.append(panel);
   const saved=style??{};
   orientation.value=saved.orientation??'vertical';layout.value=saved.layout??'group';labels.value=saved.labels??'auto';
   labelContent.value=saved.labelContent??'auto';labelDecimals.value=saved.labelDecimals??'';
   labelGrouping.checked=saved.labelGrouping??false;showTotals.checked=saved.showTotals??false;
   showAxisTitles.checked=saved.showAxisTitles??true;showGroupLabels.checked=saved.showGroupLabels??true;
   nested=data?.result.nested??false;
   shared.checked=saved.shared??true;
   color.value=saved.color??'';borderColor.value=saved.borderColor??'';
   rangeMin.value=saved.range?.[0]??'';rangeMax.value=saved.range?.[1]??'';
   for(const [key,input] of Object.entries(floats))input.value=saved[key]??'';
   const groups=data?.result.series??[],Option=document.defaultView.Option;
   selected.replaceChildren(new Option('First group',''),...groups.map(({key,label})=>new Option(label,key)));
   selected.value=groups.some(group=>group.key===saved.selected)?saved.selected:'';
   baseline.replaceChildren(new Option('None',''),...groups.map(({key,label})=>new Option(label,key)));
   if(saved.baseline&&!groups.some(group=>group.key===saved.baseline))baseline.append(new Option('Filtered baseline',saved.baseline));
   requestedBaseline=saved.baseline;baseline.value=requestedBaseline??'';comparison.value=saved.comparison??'none';
   const enabled=saved.hoverFields??defaultHover,hoverLabels=new Map(BAR_HOVER_FIELDS);
   hoverEntries=[...enabled,...BAR_HOVER_FIELDS.map(([key])=>key).filter(key=>!enabled.includes(key))]
    .map(key=>({key,label:hoverLabels.get(key),checked:enabled.includes(key)}));
   drawHover();
   groupPanel.replaceChildren();
   rows=groups.filter(({label})=>groups.length>1||label!=='Values').map(({key,label})=>{
    const group=document.createElement('fieldset'),legend=document.createElement('legend');
    legend.textContent=label;group.append(legend);groupPanel.append(group);
    const override=saved.series?.find(item=>item.key===key);
    const fill=field('Group fill color','bar-fill-'+key,'text',null,group);
    const opacity=field('Group opacity','bar-opacity-'+key,'number',null,group);
    const border=field('Group border color','bar-border-'+key,'text',null,group);
    const width=field('Group border width','bar-border-width-'+key,'number',null,group);
    const groupLabels=field('Group labels','bar-labels-'+key,'',[['','Use all-group setting'],['none','Hide'],['inside','Inside bars'],['outside','At bar ends']],group);
    const title=field('Group title','bar-title-'+key,'text',null,group);
    const range=['minimum','maximum'].map((name,index)=>{
     const input=field('Group value axis '+name,'bar-group-'+name+'-'+key,'number',null,group);
     Object.assign(input,{step:'any',value:override?.range?.[index]??''});return input;
    });
    Object.assign(fill,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,value:override?.color??''});
    Object.assign(opacity,{min:.05,max:1,step:'any',value:override?.opacity??''});
    Object.assign(border,{pattern:fill.pattern,maxLength:7,value:override?.borderColor??''});
    Object.assign(width,{min:0,max:8,step:'any',value:override?.borderWidth??''});
    Object.assign(title,{maxLength:80,value:override?.title??''});groupLabels.value=override?.labels??'';
    const reset=document.createElement('button');reset.type='button';reset.textContent='Reset group style';
    reset.addEventListener('click',()=>{for(const input of [fill,opacity,border,width,groupLabels,title,...range])input.value='';});
    groupLabels.addEventListener('change',sync);
    group.append(reset);
    return {key,group,fill,opacity,border,width,groupLabels,title,range};
   });
   const editable=new Set(rows.map(row=>row.key));
   retained=(saved.series??[]).filter(item=>!editable.has(item.key));
   sync();
  },
  capture(guides=[]){
   const entered=input=>input.value!==''||input.validity.badInput;
   const numeric=Object.fromEntries(Object.entries(floats).filter(([,input])=>entered(input))
    .map(([key,input])=>[key,input.valueAsNumber]));
   return normalizeBarStyle({orientation:orientation.value,layout:layout.value,labels:labels.value,shared:shared.checked,
    labelContent:labelContent.value,labelGrouping:labelGrouping.checked,showTotals:showTotals.checked,
    showAxisTitles:showAxisTitles.checked,showGroupLabels:showGroupLabels.checked,
    ...(entered(labelDecimals)?{labelDecimals:labelDecimals.valueAsNumber}:{}),
    selected:selected.value||null,...numeric,...(color.value?{color:color.value}:{}),...(borderColor.value?{borderColor:borderColor.value}:{}),
    ...(entered(rangeMin)||entered(rangeMax)?{range:[rangeMin.valueAsNumber,rangeMax.valueAsNumber]}:{}),
    guides,hoverFields:hoverEntries.filter(entry=>entry.checked).map(entry=>entry.key),
    ...(requestedBaseline?{baseline:requestedBaseline,comparison:comparison.value}:{}),
    series:[...retained,...rows.flatMap(({key,fill,opacity,border,width,groupLabels,title,range})=>{
     const patch={...(fill.value?{color:fill.value}:{}),...(entered(opacity)?{opacity:opacity.valueAsNumber}:{}),
      ...(border.value?{borderColor:border.value}:{}),...(entered(width)?{borderWidth:width.valueAsNumber}:{}),
      ...(groupLabels.value?{labels:groupLabels.value}:{}),...(title.value.trim()?{title:title.value.trim()}:{}),
      ...(range.some(entered)?{range:range.map(input=>input.valueAsNumber)}:{})};
     return Object.keys(patch).length?[{key,...patch}]:[];
    })]});
  },
 };
}
