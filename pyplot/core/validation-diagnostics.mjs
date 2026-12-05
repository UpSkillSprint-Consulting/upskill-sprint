import {DataError} from './dataset.mjs';
export const DIAGNOSTIC_LIMITS=Object.freeze({entries:200,textUnits:100000,message:1000,occurrences:5000000});
const severities=['error','warning','info'];
const fail=message=>{throw new DataError('INVALID_DIAGNOSTICS',message);};
const freeze=Object.freeze;
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
function text(v,max){if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))fail('Invalid diagnostic text');return v;}
function code(v){if(typeof v!=='string'||!/^[A-Z][A-Z0-9_]{0,63}$/.test(v))fail('Invalid diagnostic code');return v;}
function record(v){if(!v||typeof v!=='object'||Array.isArray(v))fail('Expected diagnostic object');return v;}
// Counts are occurrence totals, not number of displayed entries. Overflow
// counts are explicit; a truncated report cannot hide blocking errors.
export function normalizeDiagnostics(report,{locationId=null,rowCount,columnCount}={}){
 const r=record(report);
 if(r.version!==1||!['demo','preview','full'].includes(r.scope)||r.locationId!==locationId||typeof r.complete!=='boolean'||!Array.isArray(r.entries)||r.entries.length>DIAGNOSTIC_LIMITS.entries)fail('Invalid diagnostic report');
 if(!integer(rowCount,0,500000)||!integer(columnCount,1,2000))fail('Invalid diagnostic dimensions');
 const counts={errors:0,warnings:0,information:0},omitted=record(r.omitted),ids=new Set();
 let units=0;
 const entries=Array.from(r.entries,item=>{
  const d=record(item);
  if(typeof d.id!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(d.id)||ids.has(d.id)||!severities.includes(d.severity)||!integer(d.occurrences,1,DIAGNOSTIC_LIMITS.occurrences))fail('Invalid diagnostic entry');
  ids.add(d.id);
  const n={id:d.id,code:code(d.code),severity:d.severity,message:text(d.message,DIAGNOSTIC_LIMITS.message),occurrences:d.occurrences};
  if(d.rowIndex!==undefined){if(!integer(d.rowIndex,0,rowCount-1))fail('Diagnostic row outside dataset');n.rowIndex=d.rowIndex;}
  if(d.columnIndex!==undefined){if(!integer(d.columnIndex,0,columnCount-1))fail('Diagnostic column outside dataset');n.columnIndex=d.columnIndex;}
  for(const k of ['columnId','sourceAddress','expectedType','detectedType','suggestion'])if(d[k]!==undefined)n[k]=text(d[k],k==='suggestion'?1000:256);
  const key=d.severity==='error'?'errors':d.severity==='warning'?'warnings':'information';
  counts[key]+=d.occurrences;
  units+=JSON.stringify(n).length;
  if(units>DIAGNOSTIC_LIMITS.textUnits)fail('Diagnostic text budget exceeded');
  return freeze(n);
 });
 const overflow={};
 for(const k of Object.keys(counts)){
  if(!integer(omitted[k],0,DIAGNOSTIC_LIMITS.occurrences))fail('Invalid omitted diagnostic count');
  overflow[k]=omitted[k];counts[k]+=omitted[k];
  if(counts[k]>DIAGNOSTIC_LIMITS.occurrences)fail('Diagnostic occurrence budget exceeded');
 }
 return freeze({version:1,scope:r.scope,locationId,complete:r.complete,entries:freeze(entries),omitted:freeze(overflow),...counts,warningsAcknowledged:false});
}
// Demo compatibility is explicit and cannot masquerade as full validation.
export function demoDiagnostics(value,context){
 if(!integer(value?.errors,0,DIAGNOSTIC_LIMITS.occurrences)||!integer(value?.warnings,0,DIAGNOSTIC_LIMITS.occurrences))fail('Invalid demonstration counts');
 return normalizeDiagnostics({version:1,scope:'demo',locationId:context.locationId,complete:true,entries:[],omitted:{errors:value.errors,warnings:value.warnings,information:0}},context);
}
export function validationReady(report){return !!report&&report.complete&&report.scope!=='preview'&&report.errors===0&&(report.warnings===0||report.warningsAcknowledged===true);}
