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

export function normalizeGroupView(input,{groups,scatter=false}={}){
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
  checkFields(entry,['key','title','color','opacity',...(scatter?['symbol']:[])],code);
  const {key,title,color,opacity,symbol}=entry;
  if(!validKey(key)||keys&&!keys.has(key)||seen.has(key)||typeof title!=='string'||title.length>120||/[<>]/.test(title)||
     color!==null&&(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))||
     opacity!==null&&(!Number.isFinite(opacity)||opacity<.05||opacity>1)||symbol!==undefined&&!SCATTER_SYMBOLS.includes(symbol))invalid();
  seen.add(key);
  return {key,title:title.trim(),color,opacity,...(symbol?{symbol}:{})};
 });
 return {mode,columns,sharedAxis,selected,styles:appearances};
}

export function currentHistogramView(view,groups,display='side-by-side'){
 const keys=new Set(groups.map(group=>group.key)),styles=view?.styles??EMPTY_STYLES;
 return {mode:view?.mode??display,columns:view?.columns??2,sharedAxis:view?.sharedAxis??true,
  selected:keys.has(view?.selected)?view.selected:groups[0]?.key??null,
  styles:styles.some(style=>!keys.has(style.key))?styles.filter(style=>keys.has(style.key)):styles};
}
