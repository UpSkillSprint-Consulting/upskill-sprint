import {normalizeHistogramAppearance} from './histogram-appearance.mjs';
import {normalizeGroupFit} from './result-group-fits.mjs';
import {GUIDE_DASHES} from './scatter-guides.mjs';
import {isTemporalValue} from './temporal.mjs';
import {DataError} from './data-error.mjs';
import {MAX_HISTOGRAM_GROUPS,histogramCategoryKey} from './histogram-groups.mjs';
import {mergeScatterCategories,SCATTER_SYMBOLS} from './scatter-design.mjs';
import {checkFields} from './validation-policy.mjs';

export const HISTOGRAM_VIEWS=[
 ['side-by-side','Side by side'],
 ['overlay','Overlay'],
 ['grid','Panel grid'],
 ['single','Single group'],
];

export const SCATTER_GROUP_VIEWS=HISTOGRAM_VIEWS.filter(([value])=>value!=='side-by-side').map(([value,label])=>
 [value,value==='overlay'?'Combined scatter':label]);

export const usesGroupPanels=mode=>mode==='grid'||mode==='single';

const EMPTY_STYLES=[];
const code='INVALID_RESULT_CONFIGURATION';
const validKey=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);

export function histogramGroups(data){
 const groups=data?.result?.groups;
 if(!groups)return [];
 const {grouping}=data.request.options;
 return groups.map((group,index)=>({...group,key:group.key??(grouping.kind==='columns'?
  histogramCategoryKey('column',grouping.columnIds[index]):histogramCategoryKey(grouping.columnId,
   groups.some((other,i)=>i!==index&&other.label===group.label)?[group.label,index]:group.label))}));
}

export function scatterGroups(data){
 const categories=mergeScatterCategories(data?.result?.categories,data?.result?.secondary?.categories);
 return categories?.keys.map((key,index)=>({key,label:categories.labels[index]}))??[];
}

export function normalizeHistogramView(input,groups){
 return normalizeGroupView(input,{groups});
}

export const hasHistogramGroupAppearance=view=>view?.styles.some(style=>style.histogramAppearance);

export function normalizeGroupView(input,{groups,scatter=false,dateX=false}={}){
 const views=scatter?SCATTER_GROUP_VIEWS:HISTOGRAM_VIEWS;
 checkFields(input,['mode','columns','sharedAxis','selected','styles'],code);
 const {mode,columns,sharedAxis,selected,styles}=input;
 const invalid=()=>{throw new DataError(code,'Choose a valid layout and group appearance.');};
 const keys=groups?new Set(groups.map(group=>group.key)):null;
 if(!views.some(([key])=>key===mode)||!Number.isInteger(columns)||columns<1||columns>4||
    typeof sharedAxis!=='boolean'||selected!==null&&(!validKey(selected)||keys&&!keys.has(selected))||
    !Array.isArray(styles)||styles.length>MAX_HISTOGRAM_GROUPS)invalid();
 const seen=new Set();
 const appearances=Array.from(styles,entry=>{
  checkFields(entry,['key','title','color','opacity','ranges','fit',...(scatter?['symbol','markerColor','markerSize','lineColor','lineWidth','dash','draw']:['histogramAppearance'])],code);
  const {key,title,color,opacity,symbol}=entry;
  if(!validKey(key)||keys&&!keys.has(key)||seen.has(key)||typeof title!=='string'||title.length>120||/[<>]/.test(title)||
     color!==null&&(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))||
     opacity!==null&&(!Number.isFinite(opacity)||opacity<.05||opacity>1)||symbol!==undefined&&!SCATTER_SYMBOLS.includes(symbol))invalid();
  seen.add(key);
  const style={key,title:title.trim(),color,opacity,...(symbol?{symbol}:{})};
  if(Object.hasOwn(entry,'ranges')){
   checkFields(entry.ranges,['x','y',...(scatter?['secondary']:[])],code);
   const ranges={};
   for(const [axis,range] of Object.entries(entry.ranges)){
    if(!Array.isArray(range)||range.length!==2||
       !Array.from(range).every(value=>axis==='x'&&dateX?isTemporalValue(value,'datetime'):Number.isFinite(value))||
       range[0]>=range[1])invalid();
    ranges[axis]=[...range];
   }
   if(Object.keys(ranges).length)style.ranges=ranges;
  }
  if(Object.hasOwn(entry,'fit'))style.fit=normalizeGroupFit(entry.fit,scatter);
  if(Object.hasOwn(entry,'histogramAppearance')){
   const appearance=normalizeHistogramAppearance(entry.histogramAppearance);
   if(appearance)style.histogramAppearance=appearance;
  }
  for(const field of ['markerColor','lineColor'])if(Object.hasOwn(entry,field)){
   if(typeof entry[field]!=='string'||!/^#[0-9a-f]{6}$/i.test(entry[field]))invalid();
   style[field]=entry[field];
  }
  for(const [field,min,max] of [['markerSize',2,32],['lineWidth',.5,12]])if(Object.hasOwn(entry,field)){
   if(!Number.isFinite(entry[field])||entry[field]<min||entry[field]>max)invalid();
   style[field]=entry[field];
  }
  for(const [field,choices] of [['dash',GUIDE_DASHES],['draw',['markers','lines','lines+markers']]])if(Object.hasOwn(entry,field)){
   if(!choices.includes(entry[field]))invalid();
   style[field]=entry[field];
  }
  return style;
 });
 return {mode,columns,sharedAxis,selected,styles:appearances};
}

export const hasAdvancedGroupSettings=view=>view?.styles.some(style=>
 Boolean(style.ranges||style.fit||style.markerColor||style.markerSize||style.lineColor||style.lineWidth||style.dash||style.draw));

export function currentHistogramView(view,groups,display='side-by-side'){
 const keys=new Set(groups.map(group=>group.key)),styles=view?.styles??EMPTY_STYLES;
 return {mode:view?.mode??display,columns:view?.columns??2,sharedAxis:view?.sharedAxis??true,
  selected:keys.has(view?.selected)?view.selected:groups[0]?.key??null,
  styles:styles.some(style=>!keys.has(style.key))?styles.filter(style=>keys.has(style.key)):styles};
}
