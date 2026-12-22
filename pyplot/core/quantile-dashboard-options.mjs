import {DataError} from './data-error.mjs';
import {checkFields} from './validation-policy.mjs';
import {normalizeQuantileAppearance} from './quantile-dashboard-appearance.mjs';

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

export function normalizeQuantileDashboard(input={}){
 const code='INVALID_QUANTILE_DASHBOARD';
 checkFields(input,['open','panels','columns','sample','termIndex','quantile','scenarioId','predictor','stratum','bins','minimum','coverage','ols',
  'precision','reportOpen','reportRow','reportStatus','reportSort','appearance'],code);
 const {open=false,panels=QUANTILE_PRESETS.Fit,columns=0,sample='fitted',termIndex,quantile,scenarioId,predictor,stratum,
  bins=6,minimum=3,coverage=.8,ols=false,precision=2,reportOpen=false,reportRow='',reportStatus='all',reportSort='source'}=input;
 const key=value=>value===undefined||typeof value==='string'&&value.length>0&&value.length<=128;
 const bounded=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
 if(typeof open!=='boolean'||typeof ols!=='boolean'||!['fitted','test'].includes(sample)||!bounded(columns,0,4)||
    !Array.isArray(panels)||panels.length>15||new Set(panels).size!==panels.length||
    Array.from(panels).some(id=>typeof id!=='string'||!Object.hasOwn(QUANTILE_PANELS,id))||
    termIndex!==undefined&&!bounded(termIndex,0,15)||quantile!==undefined&&(!Number.isFinite(quantile)||quantile<=0||quantile>=1)||
    ![scenarioId,predictor,stratum].every(key)||!bounded(bins,2,20)||!bounded(minimum,1,2000)||
    !Number.isFinite(coverage)||coverage<=0||coverage>=1||!bounded(precision,0,8)||
    typeof reportOpen!=='boolean'||typeof reportRow!=='string'||!/^[0-9]{0,12}$/.test(reportRow)||
    !['all','scored','unavailable'].includes(reportStatus)||!['source','error'].includes(reportSort))
  throw new DataError(code,'Choose a supported dashboard layout and panel settings.');
 const appearance=normalizeQuantileAppearance(input.appearance);
 return {open,panels:[...panels],columns,sample,bins,minimum,coverage,ols,precision,reportOpen,reportRow,reportStatus,reportSort,
  ...(appearance?{appearance}:{}),
  ...(termIndex===undefined?{}:{termIndex}),...(quantile===undefined?{}:{quantile}),
  ...(scenarioId===undefined?{}:{scenarioId}),...(predictor===undefined?{}:{predictor}),...(stratum===undefined?{}:{stratum})};
}
