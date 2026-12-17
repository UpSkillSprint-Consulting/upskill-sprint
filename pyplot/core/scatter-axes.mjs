import {DataError} from './data-error.mjs';
import {DAY_MS,isTemporalValue,parseIsoDate,parseIsoDatetime} from './temporal.mjs';
import {checkFields} from './validation-policy.mjs';

const code='INVALID_RESULT_CONFIGURATION';
export const MAX_DATE_BREAKS=40;
const invalid=message=>{throw new DataError(code,message);};
export const defaultTimeAxis=()=>({weekends:false,offHours:null,dates:[],slider:false,range:null});

export function normalizeTimeAxis(input){
 checkFields(input,['weekends','offHours','dates','slider','range'],code);
 const {weekends,offHours,dates,slider,range}={...defaultTimeAxis(),...input};
 if(typeof weekends!=='boolean'||typeof slider!=='boolean'||!Array.isArray(dates)||dates.length>MAX_DATE_BREAKS){
  invalid('Choose valid time-axis controls and at most 40 dates to hide.');
 }
 const normalizedDates=[...dates];
 try{for(const date of normalizedDates)parseIsoDate(date);}
 catch{invalid('Enter dates to hide as YYYY-MM-DD.');}
 if(offHours!==null&&(!Array.isArray(offHours)||offHours.length!==2||
    ![...offHours].every(hour=>Number.isFinite(hour)&&hour>=0&&hour<24)||offHours[0]===offHours[1])){
  invalid('Enter different start and end times for the hidden UTC hours.');
 }
 if(range!==null&&(!Array.isArray(range)||range.length!==2||
    ![...range].every(value=>isTemporalValue(value,'datetime'))||range[0]>=range[1])){
  invalid('Enter a visible date range with a start earlier than its end.');
 }
 return weekends||offHours||normalizedDates.length||slider||range?
  {weekends,offHours:offHours&&[...offHours],dates:[...new Set(normalizedDates)].sort(),slider,range:range&&[...range]}:null;
}

export function parseScatterTimeBound(value){
 try{return value.includes('T')?parseIsoDatetime(value):parseIsoDate(value)*DAY_MS;}
 catch{return invalid('Enter visible bounds as YYYY-MM-DD or ISO date and time with a UTC offset.');}
}

export function formatScatterX(value,type){
 if(!['date','datetime'].includes(type))return Object.is(value,-0)?'-0':String(value);
 const date=new Date(value).toISOString();
 return type==='date'?date.split('T')[0]:date;
}

export function scatterTimeLayout(settings,dateType){
 const {weekends,offHours,dates,range,slider}=settings??defaultTimeAxis(),rangebreaks=[];
 if(weekends)rangebreaks.push({pattern:'day of week',bounds:[6,1]});
 if(offHours&&dateType==='datetime')rangebreaks.push({pattern:'hour',bounds:offHours});
 if(dates.length)rangebreaks.push({values:dates,dvalue:DAY_MS});
 return {type:'date',fixedrange:!slider,rangebreaks,...(range?{range:range.map(value=>formatScatterX(value,'datetime'))}:{}),
  ...(slider?{rangeslider:{visible:true,thickness:.16}}:{})};
}
