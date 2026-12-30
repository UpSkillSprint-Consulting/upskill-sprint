// The record of every use of held-back rows. Entries are only ever added, and each one carries the hash of the one before,
// so a changed, removed or reordered entry is noticed. It records what happened in this project. It does not prove that rows
// were never seen elsewhere, and it cannot stop someone who can rebuild the whole project.
import {contract,fingerprint,hash,header,id,instant,list,nullable,oneOf,record,refuse} from './base.mjs';
import {readSource} from './config.mjs';
import {LIMITS} from './limits.mjs';

/**
 * What was known about the held-back rows when they were opened.
 * unused: no final test on this dataset yet. same-rows: another experiment used exactly these rows.
 * maybe-seen: another experiment used other rows of this dataset, and some may be the same.
 */
export const REUSE=Object.freeze(['unused','same-rows','maybe-seen']);
/** opened: about to be used, written before scoring. scored: finished. abandoned: opened, but no score was produced. */
const entryShape={event:oneOf(['opened','scored','abandoned']),at:instant,source:readSource,config:hash,split:hash,
 /** Hash of the held-back row labels. It shows when the same rows are used again under another split or worksheet version. */
 testRows:hash,modelId:id,reuse:oneOf(REUSE),result:nullable(hash),previous:nullable(hash)};
const readEntry=record({...entryShape,hash});
const same=(a,b)=>a.config===b.config&&a.split===b.split;
/** Earlier openings decide the status. An abandoned test counts, because its rows may have been seen. */
function statusOf(opened,{source,config,split,testRows}){
 const earlier=opened.filter(entry=>entry.source.datasetId===source.datasetId),own=earlier.find(entry=>same(entry,{config,split}));
 if(own)return {status:'used',entry:own};
 const rows=earlier.find(entry=>entry.testRows===testRows);
 if(rows)return {status:'same-rows',entry:rows};
 return earlier.length?{status:'maybe-seen',entry:earlier.at(-1)}:{status:'unused',entry:null};
}
export const readMLLedger=contract('ml-ledger',{1:(value,at)=>{
 const ledger=record({...header('ml-ledger',1),entries:list(readEntry,{max:LIMITS.ledgerEntries})})(value,at),used=[];
 let previous=null,open=null,time=-Infinity;
 for(const entry of ledger.entries){
  const {hash:stored,...rest}=entry;
  if(entry.previous!==previous||fingerprint(rest)!==stored)refuse('invalid','The final test record has been changed');
  if(Date.parse(entry.at)<time)refuse('invalid','The final test record is not in time order');
  if(entry.event==='opened'){
   if(open||used.some(item=>same(item,entry)))refuse('invalid','A final test was opened twice');
   if(statusOf(used,entry).status!==entry.reuse)refuse('invalid','A final test hides that its rows were used before');
   open=entry;used.push(entry);
  }else{
   if(!open||['config','split','modelId','testRows','reuse'].some(key=>open[key]!==entry[key])||open.source.datasetId!==entry.source.datasetId||open.source.version!==entry.source.version)refuse('invalid','A final test ended without being opened');
   open=null;
  }
  if((entry.event==='scored')!==(entry.result!==null))refuse('invalid','A final test score needs its result');
  previous=stored;time=Date.parse(entry.at);
 }
 return ledger;
}});
export const emptyLedger=()=>readMLLedger({kind:'ml-ledger',schemaVersion:1,entries:[]});
/** Row labels stay the same between worksheet versions, so the version is left out on purpose. */
export const testRowsHash=(projection,split)=>fingerprint({datasetId:projection.source.datasetId,rows:Array.from(split.holdout.test,row=>projection.rowIds[row]).sort()});
/** Whether an experiment may still use its final test. Besides the REUSE values, "used" means this exact experiment has. */
export const finalTestStatus=(ledger,experiment)=>statusOf(readMLLedger(ledger).entries.filter(entry=>entry.event==='opened'),experiment);
/** The test that is open now, or null. The whole ledger is checked first. */
export function openEntry(ledger){const last=readMLLedger(ledger).entries.at(-1);return last?.event==='opened'?last:null;}

function append(ledger,entry){
 const next={...entry,previous:ledger.entries.at(-1)?.hash??null};
 return readMLLedger({...ledger,entries:[...ledger.entries,{...next,hash:fingerprint(next)}]});
}
/**
 * Call this, and save the new ledger, before scoring. If the run then fails, the rows still count as used.
 * `confirmed` is the status the person was shown and agreed to. If it is not the true status, nothing is opened,
 * so rows that were used before can never be reused without the person being told.
 */
export function openFinalTest(ledger,{at,source,config,split,testRows,modelId,confirmed}){
 const {status}=finalTestStatus(ledger,{source,config,split,testRows});
 if(status==='used')refuse('state','This experiment has already used its final test');
 if(openEntry(ledger))refuse('state','Another final test is still open');
 if(confirmed!==status)refuse('state',status==='unused'?'Confirm the final test first':'These held-back rows may have been used before. Confirm that first');
 return append(ledger,{event:'opened',at,source,config,split,testRows,modelId,reuse:status,result:null});
}
/** Ends the open test. `result` is the hash of the finished result, or null if no score was produced. */
export function closeFinalTest(ledger,{at,result}){
 const open=openEntry(ledger);
 if(!open)refuse('state','No final test is open');
 const {hash:_,previous:__,...rest}=open;
 return append(ledger,{...rest,event:result===null?'abandoned':'scored',at,result});
}
/** Whether the ledger holds exactly this evaluated result. Use it when a project is opened again. */
export const isRecorded=(ledger,result)=>readMLLedger(ledger).entries.some(entry=>entry.event==='scored'&&entry.result===fingerprint(result));
