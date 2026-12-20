import {RAINCLOUD_PRESETS,RAINCLOUD_GROUP_NUMBERS,raincloudIndividual,raincloudPreset} from './raincloud.mjs';

export function createRaincloudControls({document,form,field,isGrouped,keepSubject=false}){
 const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const select=(label,options,host)=>field(label,'',options,host);
 const preset=select('Raincloud preset',Object.entries(RAINCLOUD_PRESETS),form);
 const controls=new Map();
 function section(label){
  const root=node('details');root.append(node('summary',label));form.append(root);return root;
 }
 function choice(host,key,label,options){
  controls.set(key,select(label,options,host));
 }
 function number(host,key,label,min,max){
  const input=field(label,'number',null,host);
  Object.assign(input,{min,max,step:'any'});controls.set(key,input);
 }
 function toggle(host,key,label){controls.set(key,field(label,'checkbox',null,host));}
 function color(host,key,label){
  const input=field(label,'text',null,host);
  Object.assign(input,{pattern:'#[0-9a-fA-F]{6}',maxLength:7,placeholder:'Use group color'});
  input.dataset.colorPickerManaged='';
  const picker=field(label+' picker','color',null,host);
  const sync=()=>{picker.value=/^#[0-9a-f]{6}$/i.test(input.value)?input.value:'#000000';};
  input.addEventListener('input',sync);
  picker.addEventListener('input',()=>{input.value=picker.value;});
  controls.set(key,input);
  return sync;
 }
 const positioning=section('Orientation and layer placement');
 const sides=[['negative','Left or below'],['positive','Right or above'],['outward','Outside the condition lanes'],
  ['inward','Between the condition lanes']];
 choice(positioning,'orientation','Raincloud orientation',[['vertical','Vertical'],['horizontal','Horizontal']]);
 choice(positioning,'layoutMode','Group view',[['combined','Combined'],['grid','Panel grid'],['single','Single group']]);
 number(positioning,'gap','Layer gap',0,.3);
 number(positioning,'cloudOffset','Cloud offset',-.45,.45);
 number(positioning,'boxOffset','Box offset',-.45,.45);
 number(positioning,'pointOffset','Point offset',-.45,.45);
 const cloud=section('Cloud density and appearance');
 toggle(cloud,'cloud','Show cloud');
 toggle(cloud,'trimDensity','Trim cloud to observed range');
 choice(cloud,'cloudSide','Cloud side',sides);
 choice(cloud,'cloudArrangement','Subgroup cloud placement',[['overlay','Overlay'],['separate','Side by side']]);
 number(cloud,'smoothing','Automatic bandwidth multiplier',.25,4);
 number(cloud,'bandwidth','Manual bandwidth (measurement units)',Number.MIN_VALUE,Number.MAX_VALUE);
 number(cloud,'cloudWidth','Cloud width',.05,.75);
 number(cloud,'cloudOpacity','Cloud fill opacity',0,1);
 number(cloud,'cloudLineWidth','Cloud outline width',0,8);
 choice(cloud,'widthMode','Cloud width scaling',[['maximum','Equal maximum width'],['area','Equal area'],['sample-size','Scale by sample size']]);
 const syncCloud=color(cloud,'cloudColor','Cloud color');
 const box=section('Box and summary marks');
 choice(box,'summary','Summary display',[['box','Box and whiskers'],['median','Median only'],['mean','Mean only'],['hidden','Hidden']]);
 toggle(box,'meanMarker','Show box mean marker');
 number(box,'boxWidth','Box width',.02,.4);
 number(box,'boxOpacity','Box fill opacity',0,1);
 number(box,'boxLineWidth','Box outline width',.5,8);
 const syncBox=color(box,'boxColor','Box color');
 number(box,'whiskerWidth','Whisker width',.5,8);
 const syncWhisker=color(box,'whiskerColor','Whisker color');
 number(box,'medianWidth','Median line width',.5,8);
 const syncMedian=color(box,'medianColor','Median line color');
 number(box,'meanSize','Mean marker size',1,20);
 choice(box,'meanSymbol','Mean marker shape',[['circle','Circle'],['square','Square'],['diamond','Diamond'],['cross','Cross']]);
 const syncMean=color(box,'meanColor','Mean marker color');
 const points=section('Rain points');
 choice(points,'rain','Point display',[['stacked','Stacked dots'],['jitter','Jitter'],['swarm','Beeswarm'],['outliers','Outliers only'],['hidden','Hidden']]);
 choice(points,'pointDensity','Point density',[['auto','Auto'],['light','Fewer points'],['full','More points']]);
 choice(points,'pointSide','Point side',[...sides,['center','Over the box']]);
 number(points,'pointSpread','Point spread',0,.45);
 number(points,'pointSize','Point size',1,20);
 number(points,'pointOpacity','Point opacity',0,1);
 choice(points,'symbol','Point marker',[['circle','Circle'],['square','Square'],['diamond','Diamond'],['cross','Cross']]);
 const syncPoints=color(points,'pointColor','Point color');
 const pairing=section('Paired and repeated measurements');
 choice(pairing,'connector','Connect',[['none','No lines'],['summary','Group summaries'],['individual','Individual observations'],['both','Both']]);
 choice(pairing,'connectorDensity','Connector density',[['auto','Auto'],['light','Fewer subjects'],['full','More subjects']]);
 choice(pairing,'location','Group connector statistic',[['mean','Mean'],['median','Median']]);
 choice(pairing,'scope','Summary observations',[['available','All eligible observations'],['complete','Complete subjects only']]);
 const subject=select('Subject ID column',[['','Choose a column']],pairing);
 let subjectId='';
 const note=node('p');pairing.append(note);
 number(pairing,'connectorWidth','Connector width',.5,8);
 number(pairing,'connectorOpacity','Connector opacity',0,1);
 choice(pairing,'connectorDash','Connector line style',[['solid','Solid'],['dash','Dash'],['dot','Dot'],['dashdot','Dash dot']]);
 const syncConnector=color(pairing,'connectorColor','Connector color');
 const groupStyle=section('Selected group appearance');
 const group=select('Raincloud group',[['','Choose a group']],groupStyle);
 const groupColors=new Map();
 const groupFields=Object.fromEntries([...['cloud','box','point','connector'].map(layer=>[layer+'Color',layer+' color']),
  ...Object.keys(RAINCLOUD_GROUP_NUMBERS).map(key=>[key,key.replace(/[A-Z]/g,letter=>' '+letter.toLowerCase())])].map(([key,label])=>{
  const bounds=RAINCLOUD_GROUP_NUMBERS[key];
  const input=field('Selected group '+label,bounds?'number':'text',null,groupStyle);
  if(bounds)Object.assign(input,{min:bounds[0],max:bounds[1],step:'any',placeholder:'Use chart value'});
  else Object.assign(input,{pattern:'#[0-9a-fA-F]{6}',maxLength:7,placeholder:'Use chart color'});
  input.addEventListener('change',()=>{
   if(!group.value)return;
   const style={...groupColors.get(group.value)};
   if(input.value)style[key]=bounds?input.valueAsNumber:input.value;else delete style[key];
   if(Object.keys(style).length)groupColors.set(group.value,style);else groupColors.delete(group.value);
  });
  return [key,input];
 }));
 const resetGroup=node('button','Reset selected group appearance');
 const axisInputs=['Minimum for selected group','Maximum for selected group'].map(label=>{
  const input=field(label,'number',null,groupStyle);
  input.step='any';input.placeholder='Auto';
  input.addEventListener('change',()=>{
   if(!group.value)return;
   const style={...groupColors.get(group.value)},range=axisInputs.map(field=>field.value===''?null:field.valueAsNumber);
   if(range.some(Number.isFinite))style.range=range;else delete style.range;
   if(Object.keys(style).length)groupColors.set(group.value,style);else groupColors.delete(group.value);
  });
  return input;
 });
 resetGroup.type='button';
 resetGroup.addEventListener('click',()=>{groupColors.delete(group.value);showGroup();});
 groupStyle.append(resetGroup);
 function showGroup(){
  resetGroup.disabled=!group.value;
  for(const [key,input] of Object.entries(groupFields)){
   input.disabled=!group.value;
   input.value=groupColors.get(group.value)?.[key]??'';
  }
  axisInputs.forEach((input,i)=>{
   input.disabled=!group.value;
   input.value=groupColors.get(group.value)?.range?.[i]??'';
  });
 }
 group.addEventListener('change',()=>{selectedGroup=group.value;showGroup();});

 function capture(){
  const result={preset:preset.value};
  for(const [key,input] of controls){
   if(input.type==='checkbox')result[key]=input.checked;
   else if(input.value!=='')result[key]=input.type==='number'?input.valueAsNumber:input.value;
  }
  const id=keepSubject?subjectId:subject.value;
  if(isGrouped()&&id)result.subjectColumnId=id;
  if(selectedGroup)result.selectedGroup=selectedGroup;
  if(groupColors.size)result.groupColors=[...groupColors].map(([key,style])=>({key,...style}));
  return result;
 }
 function update(){
  const settings=capture(),requiresId=isGrouped()&&raincloudIndividual(settings);
  subject.parentElement.hidden=keepSubject||!isGrouped();
  subject.required=!keepSubject&&requiresId;
  note.textContent=keepSubject&&requiresId&&!subjectId?'Choose a Subject ID column in Edit Raincloud Plot settings to apply individual connectors or complete pairs.':
   requiresId?'Use the same Subject ID at each condition. Duplicate subject/condition combinations are rejected.':
   'Separate measurement columns pair observations from the same worksheet row.';
  return requiresId&&!(keepSubject?subjectId:subject.value);
 }
 function load(settings){
  preset.value=settings.preset;
  for(const [key,input] of controls){
   if(input.type==='checkbox')input.checked=settings[key]??true;
   else input.value=settings[key]??'';
  }
  subject.value=settings.subjectColumnId??'';
  subjectId=settings.subjectColumnId??'';
  groupColors.clear();
  for(const {key,...style} of settings.groupColors??[])groupColors.set(key,style);
  selectedGroup=settings.selectedGroup??'';
  if([...group.options].some(option=>option.value===selectedGroup))group.value=selectedGroup;
  showGroup();
  for(const sync of [syncCloud,syncBox,syncWhisker,syncMedian,syncMean,syncPoints,syncConnector])sync();
  update();
 }
 let selectedGroup='';
 preset.addEventListener('change',()=>{
  const {subjectColumnId,selectedGroup,groupColors}=capture();
  load({...raincloudPreset(preset.value),subjectColumnId,selectedGroup,groupColors});
  pairing.open=['means','paired'].includes(preset.value);
 });
 load(raincloudPreset('vertical'));
 return {capture,load,update,groups(entries){
  if(entries.length+1===group.options.length&&entries.every(([id,label],index)=>
   group.options[index+1].value===id&&group.options[index+1].textContent===label))return;
  const current=group.value||selectedGroup;
  group.replaceChildren(...[['','Choose a group'],...entries].map(([id,label])=>new document.defaultView.Option(label,id)));
  group.value=entries.some(([id])=>id===current)?current:'';
  showGroup();
 },adopt(columns,selected=subject.value||subjectId){
  subject.replaceChildren(...[['','Choose a column'],...columns].map(([value,label])=>new document.defaultView.Option(label,value)));
  subject.value=selected;
 }};
}
