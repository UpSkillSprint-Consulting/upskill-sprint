// The record of every use of held-back rows. Entries are only ever added, and each one carries the hash of the one before,
// so a changed, removed or reordered entry is noticed. It proves the order of events here; it cannot prove rows were never seen elsewhere.
import {contract,fingerprint,hash,header,id,instant,list,nullable,oneOf,record,refuse} from './base.mjs';
import {readSource} from './config.mjs';
import {LIMITS} from './limits.mjs';

/** opened: about to be used, written before scoring. scored: finished. abandoned: opened, but no score was produced. */
const entryShape={event:oneOf(['opened','scored','abandoned']),at:instant,source:readSource,config:hash,split:hash,
 /** Hash of the held-back row labels. It shows when the same rows are used again under another split. */
 testRows:hash,modelId:id,result:nullable(hash),previous:nullable(hash)};
const readEntry=record({...entryShape,hash});
const sealed=entry=>Object.freeze({...entry,hash:fingerprint(entry)});
const same=(a,b)=>a.config===b.config&&a.split===b.split;
export const readMLLedger=contract('ml-ledger',{1:(value,at)=>{
 const ledger=record({...header('ml-ledger',1),entries:list(readEntry,{max:LIMITS.ledgerEntries})})(value,at),used=[];
 let previous=null,open=null;
 for(const entry of ledger.entries){
  const {hash:stored,...rest}=entry;
  if(entry.previous!==previous||fingerprint(rest)!==stored)refuse('invalid','The final test record has been changed');
  if(entry.event==='opened'){
   if(open||used.some(item=>same(item,entry)))refuse('invalid','A final test was opened twice');
   open=entry;used.push(entry);
  }else{
   if(!open||!same(open,entry)||open.modelId!==entry.modelId||open.testRows!==entry.testRows)refuse('invalid','A final test ended without being opened');
   open=null;
  }
  if((entry.event==='scored')!==(entry.result!==null))refuse('invalid','A final test score needs its result');
  previous=stored;
 }
 return ledger;
}});
export const emptyLedger=()=>readMLLedger({kind:'ml-ledger',schemaVersion:1,entries:[]});
export const testRowsHash=(projection,split)=>fingerprint({source:projection.source,rows:Array.from(split.holdout.test,row=>projection.rowIds[row]).sort()});

/**
 * unused: nothing on this worksheet has used a final test. used: this exact experiment has.
 * same-rows: another experiment used these rows. maybe-seen: another experiment used other rows of this dataset, and some may overlap.
 */
export function finalTestStatus(ledger,{source,config,split,testRows}){
 const opened=ledger.entries.filter(entry=>entry.event==='opened'&&entry.source.datasetId===source.datasetId);
 const own=opened.find(entry=>same(entry,{config,split}));
 if(own)return {status:'used',entry:own};
 const rows=opened.find(entry=>entry.testRows===testRows);
 if(rows)return {status:'same-rows',entry:rows};
 return opened.length?{status:'maybe-seen',entry:opened.at(-1)}:{status:'unused',entry:null};
}
function append(ledger,entry){return readMLLedger({...ledger,entries:[...ledger.entries,sealed({...entry,previous:ledger.entries.at(-1)?.hash??null})]});}
/** Call this, and save it, before scoring. If the run then fails, the rows still count as used. */
export function openFinalTest(ledger,{at,source,config,split,testRows,modelId}){
 if(finalTestStatus(ledger,{source,config,split,testRows}).status==='used')refuse('state','This experiment has already used its final test');
 if(ledger.entries.at(-1)?.event==='opened')refuse('state','Another final test is still open');
 return append(ledger,{event:'opened',at,source,config,split,testRows,modelId,result:null});
}
/** `result` is the hash of the finished result, or null if no score was produced. */
export function closeFinalTest(ledger,{at,result}){
 const open=ledger.entries.at(-1);
 if(open?.event!=='opened')refuse('state','No final test is open');
 const {hash:_,previous:__,...rest}=open;
 return append(ledger,{...rest,event:result===null?'abandoned':'scored',at,result});
}
