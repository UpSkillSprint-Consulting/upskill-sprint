import {DISTRIBUTION_CATALOG} from './probability-distributions.mjs';
import {adaptiveChoices} from './adaptive-chart-format.mjs';
import {listThemes} from './theme-catalog.mjs';
import {checkFields} from './validation-policy.mjs';
import {validateOverrides} from './saved-themes.mjs';
import {DataError} from './data-error.mjs';
import {normalizeChartSize} from './chart-sizing.mjs';

export const PROBABILITY_DISTRIBUTIONS='probability-distributions';
export const PROBABILITY_WORKSPACE_VERSION=37;
export const MAX_PROBABILITY_DISPLAY_DECIMALS=2;
const code='INVALID_RESULT_CONFIGURATION';
const fail=()=>{throw new DataError(code,'Saved Probability Distributions settings are invalid.');};
const fields=(value,keys)=>checkFields(value,keys,code);
const catalog=new Map(DISTRIBUTION_CATALOG.map(item=>[item.id,item]));
const choices={
 mode:['single','vary','compare','region','empirical','observed','shadow'],
 operation:['cdf','pdf','quantile','left','right','between','outside'],
 curve:['auto','cdf','pdf'],query:['constant','column'],confidence:['off','90','95','99'],
 theme:listThemes().map(item=>item.id),groupLayout:['overlay','grid','single'],
 sharedAxes:adaptiveChoices.panelAxes.map(([id])=>id),legendMode:adaptiveChoices.legend.map(([id])=>id),
 legendPosition:adaptiveChoices.legendPosition.map(([id])=>id),legendOrder:adaptiveChoices.legendOrder.map(([id])=>id),
 ratio:['auto','1','1.5','1.7777777778'],exportScale:['auto','2','3'],
 exportBackground:adaptiveChoices.exportBackground.map(([id])=>id),
 exportLegend:adaptiveChoices.exportLegend.map(([id])=>id),exportSummary:adaptiveChoices.exportSummary.map(([id])=>id),
};
const numbers={
 upper:[-Infinity,Infinity],xMin:[-Infinity,Infinity],xMax:[-Infinity,Infinity],
 yMin:[-Infinity,Infinity],yMax:[-Infinity,Infinity],specLower:[-Infinity,Infinity],specUpper:[-Infinity,Infinity],
 width:[300,2800],height:[260,1800],xStep:[0,Infinity],yStep:[0,Infinity],decimals:[0,8],
 observedWidth:[1,8],modelWidth:[1,8],shading:[0,1],probe:[-Infinity,Infinity],
 exportWidth:[240,4800],exportHeight:[240,4800],sampleSize:[1,10000],seed:[0,4294967295],
};
const strings={argumentsInput:500000,label:120,measure:128,group:128,activeGroup:4};
// Distribution Shadowing. Charts saved before it existed get these values.
export const SHADOW_DEFAULTS=Object.freeze({shadowTail:'lower',shadowTarget:'5',shadowSolution:'nearest',shadowStyle:'dash',shadowColor:'#c26a00',
 shadowRejectedColor:'#c0362c',shadowWidth:'',shadowOpacity:'',shadowBins:'',showShadow:true,showOriginalFit:true,showHistogram:true});
const shadowChoices={shadowTail:['lower','upper','combined'],shadowSolution:['nearest','1','2','3','4','5','6'],shadowStyle:['solid','dash','dot','dashdot']};
const shadowNumbers={shadowTarget:[0,100],shadowWidth:[1,8],shadowOpacity:[0,1],shadowBins:[1,200]};
export const PROBABILITY_AREA_COLORS=Object.freeze({lowerAreaColor:'#2459bb',middleAreaColor:'#16745e',upperAreaColor:'#ad4828'});
const areaDefaults={showAreas:true,showAreaLabels:false,showAllAreas:false};
export const probabilityAnalysisKeys=Object.freeze(['mode','operation','curve','query','argumentsInput','upper','fit','measure','group','specLower','specUpper','confidence']);
export const probabilityFormattingKeys=Object.freeze([...Object.keys(choices),...Object.keys(numbers),...Object.keys(strings),...Object.keys(areaDefaults),...Object.keys(PROBABILITY_AREA_COLORS),...Object.keys(SHADOW_DEFAULTS)]
 .filter(key=>!probabilityAnalysisKeys.includes(key)));
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);
const validText=(value,max)=>typeof value==='string'&&value.length<=max&&!value.includes('\u0000');
function model(input){
 fields(input,['family','parameters','origin','custom','values','weights','color']);
 const definition=catalog.get(input.family);
 if(!definition||!Array.isArray(input.parameters)||input.parameters.length!==definition.parameters.length||
    !input.parameters.every(value=>typeof value==='string'&&(value===''||Number.isFinite(Number(value))))||
    !['manual','worksheet'].includes(input.origin)||!validText(input.custom,500000)||
    !validText(input.values,128)||!validText(input.weights,128)||!color(input.color))fail();
 return structuredClone(input);
}
/** The name a result gets when the user gives the chart no title. */
export const SHADOW_TITLE='Distribution Shadowing';
export const probabilityTitle=({settings},column)=>settings.label.trim()||(settings.mode==='shadow'?[SHADOW_TITLE,column].filter(Boolean).join(' · ').slice(0,120):'Probability Distributions');
export function normalizeProbabilityResult(input){
 fields(input,['source','settings','models','groupColors','showSummary','formattingOpen','canvasWidth','customTheme','chartSize']);
 const {source,settings,models,groupColors,showSummary,formattingOpen,canvasWidth,customTheme,chartSize}=input;
 if(source!==null){
  fields(source,['datasetId','version']);
  if(typeof source.datasetId!=='string'||!source.datasetId||source.datasetId.length>128||
     !Number.isSafeInteger(source.version)||source.version<1)fail();
 }
 const keys=[...Object.keys(choices),...Object.keys(numbers),...Object.keys(strings),...Object.keys(areaDefaults),...Object.keys(PROBABILITY_AREA_COLORS),...Object.keys(SHADOW_DEFAULTS),'fit'];
 fields(settings,keys);
 const areas={...areaDefaults};
 for(const key of Object.keys(areas)){
  if(!Object.hasOwn(settings,key))continue;
  if(typeof settings[key]!=='boolean')fail();
  areas[key]=settings[key];
 }
 for(const [key,fallback] of Object.entries(PROBABILITY_AREA_COLORS)){
  if(Object.hasOwn(settings,key)&&!color(settings[key]))fail();
  areas[key]=settings[key]??fallback;
 }
 const shadow={};
 for(const [key,fallback] of Object.entries(SHADOW_DEFAULTS)){
  const value=shadow[key]=Object.hasOwn(settings,key)?settings[key]:fallback;
  if(typeof value!==typeof fallback||shadowChoices[key]&&!shadowChoices[key].includes(value)||fallback[0]==='#'&&!color(value))fail();
  const [min,max]=shadowNumbers[key]??[],n=Number(value);
  if(min!==undefined&&value!==''&&!(n>=min&&n<=max)||key==='shadowBins'&&value!==''&&!Number.isInteger(n))fail();
 }
 // Fitting a column in these modes came with Distribution Shadowing. Before that the box was hidden and had no effect.
 const fit=settings.fit&&(Object.hasOwn(settings,'shadowTail')||settings.query!=='column'||!['single','vary','compare'].includes(settings.mode));
 if(settings.mode==='shadow'&&(!(Number(shadow.shadowTarget)>0&&Number(shadow.shadowTarget)<100)||settings.specLower===''&&settings.specUpper===''))fail();
 for(const [key,options] of Object.entries(choices))if(!options.includes(settings[key]))fail();
 for(const [key,[min,max]] of Object.entries(numbers)){
  const value=settings[key],n=Number(value);
  if(typeof value!=='string'||(value!==''&&(!Number.isFinite(n)||n<min||n>max)))fail();
 }
 for(const [key,max] of Object.entries(strings))if(!validText(settings[key],max))fail();
 for(const [low,high] of [['xMin','xMax'],['yMin','yMax']]){
  if(settings[low]!==''&&settings[high]!==''&&Number(settings[low])>=Number(settings[high]))fail();
 }
 for(const key of ['width','height','decimals','exportWidth','exportHeight','sampleSize','seed'])
  if(settings[key]!==''&&!Number.isInteger(Number(settings[key])))fail();
 if(typeof settings.fit!=='boolean'||!Array.isArray(models)||models.length!==2||
    !Array.isArray(groupColors)||groupColors.length>101||typeof showSummary!=='boolean'||typeof formattingOpen!=='boolean'||
    typeof canvasWidth!=='string'||canvasWidth.length>32||(canvasWidth!==''&&!/^\d+(?:\.\d+)?px$/.test(canvasWidth))||
    (settings.activeGroup!==''&&!/^\d{1,3}$/.test(settings.activeGroup)))fail();
 const normalizedModels=models.map(model);
 const useGroup=['empirical','observed','shadow'].includes(settings.mode);
 const useColumn=!useGroup&&settings.mode!=='region'&&settings.query==='column';
 const activeModels=settings.mode==='empirical'?[]:normalizedModels.slice(0,['compare','vary'].includes(settings.mode)?2:1);
 if((useGroup||useColumn)&&!settings.measure)fail();
 if(activeModels.some(item=>item.family==='custom-discrete'&&item.origin==='worksheet'&&(!item.values||!item.weights)))fail();
 if(!source&&(useGroup||useColumn||settings.measure||settings.group||normalizedModels.some(item=>item.values||item.weights)))fail();
 const seen=new Set();
 for(const entry of groupColors){
  if(!Array.isArray(entry)||entry.length!==2||!validText(entry[0],4096)||!color(entry[1])||seen.has(entry[0]))fail();
  seen.add(entry[0]);
 }
 let theme;
 if(customTheme!=null){
  fields(customTheme,['name','presetId','overrides']);
  const {name,presetId,overrides}=customTheme;
  if(!validText(name,64)||!name.trim()||/[\u0000-\u001f\u007f]/u.test(name)||presetId!==settings.theme)fail();
  fields(overrides,['plotColor','textColor','fontSize','lineWidth','markerSize','paletteId']);
  const validated=validateOverrides(overrides);
  if(Object.keys(validated).length!==Object.keys(overrides).length)fail();
  theme={name,presetId,overrides:validated};
 }
 // Older saved charts can request more than two decimals. Restore them with the current display limit.
 const decimals=settings.decimals===''?'':String(Math.min(Number(settings.decimals),MAX_PROBABILITY_DISPLAY_DECIMALS));
 return {source:source?{...source}:null,settings:{...settings,...areas,...shadow,fit,decimals},models:normalizedModels,groupColors:structuredClone(groupColors),showSummary,formattingOpen,canvasWidth,
  ...(theme?{customTheme:theme}:{}),...(chartSize==null?{}:{chartSize:normalizeChartSize(chartSize)})};
}
export function validateProbabilityResultSource(request,dataset){
 if(!request.source)return;
 if(!dataset||dataset.id!==request.source.datasetId||dataset.version!==request.source.version)fail();
 const numeric=id=>!id||dataset.columns.some(column=>column.id===id&&['number','integer'].includes(column.type));
 if(!numeric(request.settings.measure)||
    request.settings.group&&!dataset.columns.some(column=>column.id===request.settings.group)||
    request.models.some(model=>!numeric(model.values)||!numeric(model.weights)))fail();
}
