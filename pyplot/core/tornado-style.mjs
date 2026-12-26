import {DataError} from './data-error.mjs';
import {normalizeScatterGuides} from './scatter-guides.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
const invalid=()=>{throw new DataError(code,'Choose valid Tornado Chart colors, labels, and sizes.');};
const choices={
 colorBy:[['auto','Auto'],['sides','Left and right sides'],['single','One color']],
 labels:[['auto','Auto'],['outside','At bar ends'],['inside','Inside bars'],['none','Hide']],
 labelContent:[['value','Value'],['change','Change from baseline'],['percent','Percent change from baseline']],
 labelColor:[['theme','Use theme'],['match','Match bar color']],
 categoryPosition:[['left','Left'],['center','Between the sides'],['right','Right']],
};
const numbers={opacity:[.05,1],spacing:[0,.85],borderWidth:[0,8],highlight:[1,120],labelDecimals:[0,8]};
const whole=new Set(['highlight','labelDecimals']);
const colors=['leftColor','rightColor','borderColor','baselineColor'];
const texts={leftTitle:80,rightTitle:80,baselineLabel:80,prefix:8,suffix:8};
const flags=['rowLines','grouping','compact','headings','showBaseline'];

export const sideNames=baseline=>baseline===0?['Negative','Positive']:['Below baseline','Above baseline'];

/** Keeps only the settings that differ from the automatic look. */
export function normalizeTornadoStyle(input){
 checkFields(input,[...Object.keys(choices),...Object.keys(numbers),...colors,...Object.keys(texts),...flags,'guides'],code);
 const style={};
 for(const [key,options] of Object.entries(choices)){
  if(input[key]===undefined)continue;
  if(!options.some(([value])=>value===input[key]))invalid();
  if(input[key]!==options[0][0])style[key]=input[key];
 }
 for(const [key,[min,max]] of Object.entries(numbers)){
  const value=input[key];
  if(value===undefined)continue;
  if(!Number.isFinite(value)||value<min||value>max||whole.has(key)&&!Number.isInteger(value))invalid();
  style[key]=value;
 }
 for(const key of colors){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='string'||!/^#[0-9a-f]{6}$/i.test(input[key]))invalid();
  style[key]=input[key];
 }
 for(const [key,length] of Object.entries(texts)){
  const value=input[key];
  if(value===undefined||value==='')continue;
  if(typeof value!=='string'||value.length>length||/[<>\u0000-\u001f]/u.test(value))invalid();
  style[key]=value;
 }
 for(const key of flags){
  if(input[key]===undefined)continue;
  if(typeof input[key]!=='boolean')invalid();
  if(input[key]!==(key==='showBaseline'))style[key]=input[key];
 }
 if(input.guides!==undefined){
  const guides=normalizeScatterGuides(input.guides);
  if(guides.some(guide=>guide.axis!=='y'))invalid();
  if(guides.length)style.guides=guides;
 }
 return style;
}

export function createTornadoOptions(document,field,form){
 const mount=document.createElement('div'),panel=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent='Tornado layout and appearance';panel.append(summary);form.append(mount);
 const section=title=>{
  const group=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;group.append(heading);panel.append(group);return group;
 };
 const inputs={};
 const add=(parent,key,label,type='')=>{
  const input=inputs[key]=field(label,'tornado-'+key,type,choices[key]??null,parent);
  if(numbers[key])Object.assign(input,{min:numbers[key][0],max:numbers[key][1],step:whole.has(key)?1:'any',placeholder:'Automatic'});
  if(colors.includes(key))Object.assign(input,{pattern:'#[a-fA-F0-9]{6}',maxLength:7,placeholder:'Use theme'});
  if(texts[key])input.maxLength=texts[key];
  return input;
 };
 const bars=section('Bars and colors'),labels=section('Value labels'),layout=section('Sides and baseline');
 add(bars,'colorBy','Color bars by');add(bars,'leftColor','Left bar color','text');add(bars,'rightColor','Right bar color','text');
 add(bars,'opacity','Bar opacity','number');add(bars,'spacing','Bar spacing (fraction)','number');
 add(bars,'borderColor','Bar border color','text');add(bars,'borderWidth','Bar border width','number');
 add(bars,'highlight','Highlight the largest bars (number)','number').placeholder='All bars';
 add(labels,'labels','Value labels');add(labels,'labelContent','Value label content');add(labels,'labelColor','Value label color');
 add(labels,'labelDecimals','Value label decimal places','number');
 add(labels,'prefix','Text before each value','text').placeholder='For example $';
 add(labels,'suffix','Text after each value','text').placeholder='For example %';
 add(labels,'grouping','Thousands separators in labels','checkbox');add(labels,'compact','Shorten large values (50,000 as 50k)','checkbox');
 add(layout,'categoryPosition','Category labels');add(layout,'rowLines','Show lines between rows','checkbox');add(layout,'headings','Show side names above the chart','checkbox');
 add(layout,'leftTitle','Left side name','text');add(layout,'rightTitle','Right side name','text');
 add(layout,'showBaseline','Show baseline line','checkbox');add(layout,'baselineLabel','Baseline label','text');
 add(layout,'baselineColor','Baseline color','text');
 const hide=(key,hidden)=>{inputs[key].parentElement.hidden=hidden;};
 let mirror=false,oneSided=false;
 function sync(){
  const none=inputs.labels.value==='none';
  for(const key of ['labelContent','labelColor','labelDecimals','grouping','compact'])hide(key,none);
  if(mirror)hide('labelContent',true);
  hide('categoryPosition',false);
  inputs.categoryPosition.querySelector('[value="center"]').disabled=!mirror;
  // One-sided charts use a single color until the sides are colored separately.
  const single=inputs.colorBy.value==='single'||inputs.colorBy.value==='auto'&&oneSided;
  hide('leftColor',false);hide('rightColor',single);
  inputs.leftColor.parentElement.firstElementChild.textContent=single?'Bar color':'Left bar color';
  hide('baselineLabel',!inputs.showBaseline.checked);hide('baselineColor',!inputs.showBaseline.checked);
 }
 for(const key of ['labels','colorBy','showBaseline'])inputs[key].addEventListener('change',sync);
 return {
  load(active,style,data){
   mount.hidden=!active;
   if(!active){panel.remove();return;}
   if(!panel.isConnected)mount.append(panel);
   mirror=Boolean(data?.result.mirror);oneSided=data?.result.twoSided===false;
   const saved=style??{};
   for(const [key,input] of Object.entries(inputs)){
    if(input.type==='checkbox')input.checked=saved[key]??key==='showBaseline';
    else input.value=saved[key]??choices[key]?.[0][0]??'';
   }
   for(const [index,key] of ['leftTitle','rightTitle'].entries())
    inputs[key].placeholder=(oneSided?sideNames(data.result.baseline):data?.result.series.map(({label})=>label)??[])[index]??'';
   sync();
  },
  capture(guides=[]){
   return normalizeTornadoStyle({guides,...Object.fromEntries(Object.entries(inputs).flatMap(([key,input])=>
    input.type==='checkbox'?[[key,input.checked]]:input.value===''&&!input.validity.badInput?[]:
     [[key,input.type==='number'?input.valueAsNumber:colors.includes(key)?input.value.trim():input.value]]))});
  },
 };
}
