import {RUN_CHART} from './run-chart.mjs';
import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {normalizeChartSize} from './chart-sizing.mjs';
import {imrRowRanges} from './imr.mjs';
import {isBinomialChart,isSizedDefectChart} from './c-chart.mjs';
import {P_DIAGNOSTIC_PLOT_METHODS} from './u-chart-diagnostic.mjs';

export const IMR_ZOOM_AXES=['xaxis','xaxis2','yaxis','yaxis2'];
export const IMR_SAVED_ZOOM_LIMIT=64;
const validRange=range=>Array.isArray(range)&&range.length===2&&range.every(Number.isFinite)&&range[0]<range[1];
const uLimitStyles=['lower','upper'].flatMap(side=>['Color','Dash','Width'].map(property=>side+'Limit'+property));

export function imrZoomChanges(event){
 const changes={};
 for(const axis of IMR_ZOOM_AXES){
  const range=event[axis+'.range']??[event[axis+'.range[0]'],event[axis+'.range[1]']];
  if(event[axis+'.autorange']===true)changes[axis]=null;
  else if(validRange(range))changes[axis]=range;
 }
 return changes;
}

export const IMR_STYLE_DEFAULTS=Object.freeze({
 layout:'stacked',stream:0,sharedY:false,connect:true,markers:true,limits:true,center:true,stages:true,labels:true,
 shade:false,alert:false,individualColor:'',rangeColor:'',signalColor:'',centerColor:'',limitColor:'',stageColor:'',
 limitDash:'dash',centerDash:'solid',stageDash:'dot',guideWidth:1,markerSize:5,lineWidth:1.5,opacity:1,
 rangeLabel:'',subtitle:'',footnote:'',target:null,lsl:null,usl:null,event:null,eventLabel:'',
});

export const NP_DIAGNOSTIC_BASELINES=[
 ['chart','Chart baseline'],['all','All eligible subgroups in this stage'],
 ['include','Use only these worksheet rows'],['omit','Omit these worksheet rows'],
];
export function normalizeNpDiagnosticBaseline(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,['mode','rows'],code);
 const {mode,rows=''}=input;
 if(!NP_DIAGNOSTIC_BASELINES.some(([key])=>key===mode))
  throw new DataError(code,'Choose an NP Chart diagnostic baseline.');
 if(mode==='chart'||mode==='all')return {mode,rows:''};
 if(!imrRowRanges(rows).length)
  throw new DataError(code,'Enter worksheet row numbers or ranges, such as 3 12:15.');
 return {mode,rows:rows.trim()};
}

export function normalizeImrStyle(input){
 const code='INVALID_RESULT_CONFIGURATION';
 checkFields(input,[...Object.keys(IMR_STYLE_DEFAULTS),...uLimitStyles,'meanSize','rangeSize','referenceXs','referenceYs','split','splitCount','splitPage','zoom',
  'proportionScale','diagnosticOpen','diagnosticStageRow','diagnosticPlotMethod','diagnosticBaseline'],code);
 const style={...IMR_STYLE_DEFAULTS,...input};
 const fail=()=>{throw new DataError(code,'Enter valid I-MR chart formatting.');};
 if(!['stacked','side','separate','individual','range'].includes(style.layout)||!Number.isInteger(style.stream)||style.stream<0||style.stream>=1200)fail();
 for(const [key,initial] of Object.entries(IMR_STYLE_DEFAULTS)){
  const value=style[key];
  if(typeof initial==='boolean'&&typeof value!=='boolean')fail();
  if(key.endsWith('Color')&&value!==''&&!/^#[0-9a-f]{6}$/i.test(value))fail();
  if(key.endsWith('Dash')&&!GUIDE_DASHES.includes(value))fail();
  if(['rangeLabel','subtitle','footnote','eventLabel'].includes(key)&&(typeof value!=='string'||value.length>120||/[<>]/.test(value)))fail();
  if(initial===null&&value!==null&&!Number.isFinite(value))fail();
 }
 for(const [key,min,max] of [['guideWidth',.25,10],['lineWidth',.25,10],['markerSize',1,28],['opacity',.05,1]])
  if(!Number.isFinite(style[key])||style[key]<min||style[key]>max)fail();
 for(const key of uLimitStyles){
  const value=style[key];
  if(value===undefined)continue;
  if(key.endsWith('Color')&&value!==''&&(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value)))fail();
  if(key.endsWith('Dash')&&value!==''&&!GUIDE_DASHES.includes(value))fail();
  if(key.endsWith('Width')&&value!==null&&(!Number.isFinite(value)||value<.25||value>10))fail();
 }
 if(style.lsl!==null&&style.usl!==null&&style.lsl>=style.usl)fail();
 for(const key of ['meanSize','rangeSize'])if(Object.hasOwn(style,key))
  style[key]=style[key]===null?null:normalizeChartSize(style[key]);
 for(const key of ['referenceXs','referenceYs'])if(Object.hasOwn(style,key)){
  const values=style[key];
  if(!Array.isArray(values)||values.length>50||!values.every(Number.isFinite))fail();
  style[key]=[...new Set(values)];
 }
 if(style.split!==undefined&&!['off','stage','count'].includes(style.split))fail();
 if(style.proportionScale!==undefined&&!['percent','proportion'].includes(style.proportionScale))fail();
 if(style.diagnosticOpen!==undefined&&typeof style.diagnosticOpen!=='boolean')fail();
 if(style.diagnosticStageRow!==undefined&&(!Number.isSafeInteger(style.diagnosticStageRow)||style.diagnosticStageRow<1))fail();
 if(style.diagnosticBaseline!==undefined)style.diagnosticBaseline=normalizeNpDiagnosticBaseline(style.diagnosticBaseline);
 if(style.diagnosticPlotMethod!==undefined&&!P_DIAGNOSTIC_PLOT_METHODS.some(([key])=>key===style.diagnosticPlotMethod))fail();
 for(const [key,min,max] of [['splitCount',1,500000],['splitPage',0,499999]]){
  if(style[key]!==undefined&&(!Number.isInteger(style[key])||style[key]<min||style[key]>max))fail();
 }
 if(style.zoom!==undefined){
  if(!Array.isArray(style.zoom)||style.zoom.length>IMR_SAVED_ZOOM_LIMIT)fail();
  const ids=new Set();
  style.zoom=style.zoom.map(entry=>{
   checkFields(entry,['id','axes'],code);
   if(typeof entry.id!=='string'||!/^\d+\/(stacked|side|separate|individual|range)\/(off|stage|count)\/\d+\/\d+\/(pair|i|mr)$/.test(entry.id)||ids.has(entry.id))fail();
   ids.add(entry.id);
   checkFields(entry.axes,IMR_ZOOM_AXES,code);
   const axes=Object.entries(entry.axes).map(([axis,range])=>{
    if(!validRange(range))fail();
    return [axis,[...range]];
   });
   if(!axes.length)fail();
   return {id:entry.id,axes:Object.fromEntries(axes)};
  });
 }
 return style;
}

export function createImrOptions(document,field,parent,{prefix='I-MR',slug='imr',mean='Individuals',range='Moving Range',single=false}={}){
 const runChart=slug===RUN_CHART;
 const root=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent=prefix+' panels and guides';root.append(summary);parent.append(root);
 const controls={};
 let sizes={};
 const add=(key,label,type,choices)=>{
  controls[key]=field(prefix+' '+label,slug+'-'+key,type,choices,root);
  return controls[key];
 };
 if(!single)add('layout','Panel layout','select',[['stacked','Stacked'],['side','Side by side'],['separate','Separate plots'],['individual',mean+' only'],['range',range+' only']]);
 const stream=add('stream','Measurement and stream','select',[]);
 for(const [key,label] of Object.entries({sharedY:'Match Y-scales across comparable streams',connect:'Connect observations',
  markers:'Show observation markers',limits:'Show control limits',center:'Show center lines',stages:'Show stage separators',
  labels:runChart?'Show median labels':'Show limit labels',shade:'Shade between control limits',alert:'Highlight latest signal'}))
  if(!runChart||!['limits','shade','alert'].includes(key))add(key,label,'checkbox');
 for(const [key,label] of Object.entries({individualColor:mean+' color',rangeColor:runChart?'Individual measurements color':range+' color',signalColor:'Flagged point color',
  centerColor:'Center line color',limitColor:'Control limit color',stageColor:'Stage separator color'})){
  if(single&&!runChart&&key==='rangeColor'||runChart&&['signalColor','limitColor'].includes(key))continue;
  const color=add(key,label+' (hex, blank for theme)','text');
  color.placeholder='Auto';
 }
 for(const [key,label] of Object.entries({limitDash:'Control limit pattern',centerDash:'Center line pattern',stageDash:'Stage separator pattern'}))
  if(!runChart||key!=='limitDash')add(key,label,'select',GUIDE_DASHES.map(dash=>[dash,dash]));
 if(slug==='p-chart')add('proportionScale','Defective scale','select',[['percent','Percent'],['proportion','Proportion']]);
 if(isSizedDefectChart(slug))for(const [side,label] of [['lower','Lower limit'],['upper','Upper limit']]){
  add(side+'LimitColor',label+' color (hex, blank for shared style)','text');
  add(side+'LimitDash',label+' pattern','select',[['','Shared style'],...GUIDE_DASHES.map(dash=>[dash,dash])]);
  add(side+'LimitWidth',label+' width (blank for shared style)','number').step='any';
 }
 for(const [key,label] of Object.entries({guideWidth:'Guide width',lineWidth:'Observation line width',markerSize:'Marker size',opacity:'Observation opacity',
  target:'Target reference',lsl:'Lower specification reference',usl:'Upper specification reference',event:'Event observation index'})){
  const control=add(key,label,'number');control.step='any';
 }
 for(const [key,label] of Object.entries({rangeLabel:range+' Y-axis label',subtitle:'Chart subtitle',footnote:'Chart footnote',eventLabel:'Event label'}))
  if(!single||key!=='rangeLabel')add(key,label,'text');
 if(slug==='xbar-s'||slug==='median-r'||single){
  add('split','Split chart','select',[['off','All subgroups together'],['stage',runChart?'Separate stage plots':'By stage'],['count','By subgroup count']]);
  const splitCount=add('splitCount','Subgroups per page','number');
  Object.assign(splitCount,{min:1,max:500000,step:1});
  controls.split.addEventListener('change',()=>{splitCount.disabled=controls.split.value!=='count';});
  add('referenceXs',(single?'Sample':'Subgroup')+' index reference lines (space-separated)','text');
  add('referenceYs',(single?mean:slug==='median-r'?'Median Y':'Xbar Y')+' reference lines (space-separated)','text');
 }
 return {
  load(visible,value,panels=[]){
   root.hidden=!visible;
   if(!visible)return;
   stream.replaceChildren(...panels.map((panel,index)=>new document.defaultView.Option(
    panel.measurement+(panel.group?' · '+panel.group:''),index)));
   const style=normalizeImrStyle(value??{});
   const {meanSize,rangeSize}=style;
   sizes={...(meanSize!==undefined?{meanSize}:{}),...(rangeSize!==undefined?{rangeSize}:{})};
   for(const [key,control] of Object.entries(controls)){
    if(control.type==='checkbox')control.checked=style[key];
    else control.value=key==='stream'?Math.min(style.stream,Math.max(0,panels.length-1)):
     Array.isArray(style[key])?style[key].join(' '):style[key]??({split:'off',splitCount:25,proportionScale:'percent'}[key]??'');
   }
   if(controls.split)controls.splitCount.disabled=controls.split.value!=='count';
  },
  capture(current){
   const diagnostic=isBinomialChart(slug)&&current?Object.fromEntries(['diagnosticOpen','diagnosticStageRow','diagnosticPlotMethod','diagnosticBaseline']
    .filter(key=>Object.hasOwn(current,key)).map(key=>[key,current[key]])):{};
   return normalizeImrStyle({...sizes,...diagnostic,...Object.fromEntries(Object.entries(controls).map(([key,control])=>[key,
    control.type==='checkbox'?control.checked:control.type==='number'?(control.value===''?(key==='splitCount'?25:null):control.valueAsNumber):
    key==='stream'?Number(control.value):key==='referenceXs'||key==='referenceYs'?
     control.value.trim().split(/\s+/).filter(Boolean).map(Number):control.value]))});
  },
 };
}
