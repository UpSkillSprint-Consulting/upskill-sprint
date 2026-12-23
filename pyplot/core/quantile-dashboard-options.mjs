import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeQuantileAppearance} from './quantile-dashboard-appearance.mjs';
import {normalizeChartSize} from './chart-sizing.mjs';

export const QUANTILE_PANELS=Object.freeze({
 fan:'Conditional quantile fan',
 'coefficient-profile':'Coefficient profile',
 'intercept-profile':'Intercept profile',
 'coefficient-forest':'Coefficient forest',
 'scenario-profile':'Scenario conditional quantiles',
 calibration:'Test coverage by quantile',
 'pinball-loss':'Test pinball loss by quantile',
 'conditional-calibration':'Conditional calibration',
 'prediction-intervals':'Prediction ranges and observations',
 'residuals-fitted':'Quantile residuals versus fitted',
 'interval-width':'Prediction range width',
 'actual-predicted':'Actual versus predicted',
 'residual-distribution':'Quantile residual distribution',
 'observation-ranges':'Observation-level quantile ranges',
 'interval-coverage':'Prediction range coverage',
});
export const QUANTILE_PRESETS=Object.freeze({
 Fit:['fan'],
 Coefficients:['coefficient-profile','intercept-profile','coefficient-forest','scenario-profile'],
 Validation:['calibration','pinball-loss','conditional-calibration','prediction-intervals','residuals-fitted','interval-width'],
 Prediction:['actual-predicted','residual-distribution','observation-ranges','interval-coverage'],
 Overview:['fan','coefficient-profile','coefficient-forest','scenario-profile','calibration','pinball-loss','prediction-intervals','actual-predicted','interval-coverage'],
 All:Object.keys(QUANTILE_PANELS),
});

export function hasQuantileDashboardSettings(view){
 return Boolean(view&&(view.panelSizes||view.fanCrossing||view.appearance?.customTheme||
  Object.values(view.panelStyles??{}).some(style=>style?.customTheme)));
}

export function normalizeQuantileDashboard(input={}){
 const code='INVALID_QUANTILE_DASHBOARD';
 checkFields(input,['open','panels','columns','sample','termIndex','quantile','scenarioId','predictor','stratum','bins','minimum','coverage','ols',
  'precision','reportOpen','reportRow','reportStatus','reportSort','appearance','panelStyles','panelSizes','fanCrossing','linkedRows','linkedZoom','selectedRowId','zoomRange'],code);
 const {open=false,panels=QUANTILE_PRESETS.Fit,columns=0,sample='fitted',termIndex,quantile,scenarioId,predictor,stratum,
  bins=6,minimum=3,coverage=.8,ols=false,precision=2,reportOpen=false,reportRow='',reportStatus='all',reportSort='source',
  fanCrossing='original',linkedRows,linkedZoom,selectedRowId,zoomRange}=input;
 const key=value=>value===undefined||typeof value==='string'&&value.length>0&&value.length<=128;
 const bounded=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
 if(typeof open!=='boolean'||typeof ols!=='boolean'||!['fitted','test'].includes(sample)||!bounded(columns,0,4)||
    !Array.isArray(panels)||panels.length>15||new Set(panels).size!==panels.length||
    Array.from(panels).some(id=>typeof id!=='string'||!Object.hasOwn(QUANTILE_PANELS,id))||
    termIndex!==undefined&&!bounded(termIndex,0,15)||quantile!==undefined&&(!Number.isFinite(quantile)||quantile<=0||quantile>=1)||
    ![scenarioId,predictor,stratum].every(key)||!bounded(bins,2,20)||!bounded(minimum,1,2000)||
    !Number.isFinite(coverage)||coverage<=0||coverage>=1||!bounded(precision,0,8)||
    typeof reportOpen!=='boolean'||typeof reportRow!=='string'||!/^[0-9]{0,12}$/.test(reportRow)||
    !['all','scored','unavailable'].includes(reportStatus)||!['source','error'].includes(reportSort)||
    !['original','rearranged'].includes(fanCrossing)||
    [linkedRows,linkedZoom].some(value=>value!==undefined&&typeof value!=='boolean')||!key(selectedRowId)||
    zoomRange!==undefined&&(!Array.isArray(zoomRange)||zoomRange.length!==2||
     !Array.from(zoomRange).every(Number.isFinite)||zoomRange[0]>=zoomRange[1]))
  throw new DataError(code,'Choose a supported dashboard layout and panel settings.');
 const appearance=normalizeQuantileAppearance(input.appearance);
 const panelStyles=input.panelStyles;
 if(panelStyles!==undefined)checkFields(panelStyles,Object.keys(QUANTILE_PANELS),code);
 const normalizedPanels=Object.fromEntries(Object.entries(panelStyles??{}).map(([id,style])=>
  [id,normalizeQuantileAppearance(style,{panel:true})]).filter(([,style])=>style));
 const panelSizes=input.panelSizes;
 if(panelSizes!==undefined)checkFields(panelSizes,Object.keys(QUANTILE_PANELS),code);
 const normalizedSizes=Object.fromEntries(Object.entries(panelSizes??{}).map(([id,size])=>[id,normalizeChartSize(size)]));
 return {open,panels:[...panels],columns,sample,bins,minimum,coverage,ols,precision,reportOpen,reportRow,reportStatus,reportSort,
  ...(appearance?{appearance}:{}),
  ...(Object.keys(normalizedPanels).length?{panelStyles:normalizedPanels}:{}),
  ...(Object.keys(normalizedSizes).length?{panelSizes:normalizedSizes}:{}),
  ...(fanCrossing==='rearranged'?{fanCrossing}:{}),
  ...(linkedRows===undefined?{}:{linkedRows}),...(linkedZoom===undefined?{}:{linkedZoom}),
  ...(selectedRowId===undefined?{}:{selectedRowId}),...(zoomRange===undefined?{}:{zoomRange:[...zoomRange]}),
  ...(termIndex===undefined?{}:{termIndex}),...(quantile===undefined?{}:{quantile}),
  ...(scenarioId===undefined?{}:{scenarioId}),...(predictor===undefined?{}:{predictor}),...(stratum===undefined?{}:{stratum})};
}

export function normalizeQuantileTemplates(input){
 const code='INVALID_QUANTILE_TEMPLATE';
 if(!Array.isArray(input)||input.length>16)throw new DataError(code,'A workspace can hold up to 16 dashboard templates.');
 const seen=new Set();
 return Array.from(input,entry=>{
  checkFields(entry,['name','view'],code);
  checkFields(entry.view,['panels','columns','appearance','panelStyles','panelSizes','fanCrossing','linkedRows','linkedZoom','precision'],code);
  if(typeof entry.name!=='string'||!entry.name.trim()||entry.name.length>60||/[\u0000-\u001f\u007f]/u.test(entry.name)||
     seen.has(entry.name.trim().toLowerCase()))
   throw new DataError(code,'Enter a unique template name of 1 to 60 characters.');
  const name=entry.name.trim();
  seen.add(name.toLowerCase());
  const {panels,columns,appearance,panelStyles,panelSizes,fanCrossing,linkedRows,linkedZoom,precision}=normalizeQuantileDashboard(entry.view);
  return {name,view:{panels,columns,precision,...(appearance?{appearance}:{}),...(panelStyles?{panelStyles}:{}),
   ...(panelSizes?{panelSizes}:{}),
   ...(fanCrossing?{fanCrossing}:{}),
   ...(linkedRows===undefined?{}:{linkedRows}),...(linkedZoom===undefined?{}:{linkedZoom})}};
 });
}
