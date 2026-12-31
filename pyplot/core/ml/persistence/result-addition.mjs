// What PyPlot's project files need to know about ML results: how to read them, and how the record of final tests continues.
import {datasetReader} from '../../dataset.mjs';
import {checkFields} from '../../validation-policy.mjs';
import {ML_RESULTS_WORKSPACE_VERSION} from '../../result-workspace-contract.mjs';
import {fingerprint,refuse,storedBytes} from '../contracts/base.mjs';
import {emptyLedger,readMLLedger,testRowsHash} from '../contracts/ledger.mjs';
import {readMLChartView} from './chart-view.mjs';
import {readSavedExperiment,rowIdsHash,splitOf,usedRows} from './saved-experiment.mjs';

export const ML_EXPERIMENT='ml-experiment';
/** All ML results of one project together. A project file holds its settings and results in at most 24 MB. */
export const ML_RESULTS_BYTES=12*1024*1024;
const DEFAULT_LAYOUT=Object.freeze({navigator:17,results:62,navigatorCollapsed:false,worksheetCollapsed:false});
/** Whether `ledger` holds everything in `earlier`, in the same order. Each entry carries the hash of the one before, so one comparison is enough. */
export const continues=(ledger,earlier)=>!earlier.entries.length||ledger.entries[earlier.entries.length-1]?.hash===earlier.entries.at(-1).hash;
/**
 * The entry that opened the final test of this result. The result names it by its hash, and the score must follow it directly.
 * Every shared detail is compared, so a genuine score cannot be placed under the opening of another model, recipe, split or worksheet.
 */
export function openingOf(ledger,result){
 const place=ledger.entries.findIndex(entry=>entry.event==='opened'&&entry.hash===result.finalTest.ledgerEntry),opened=ledger.entries[place],scored=ledger.entries[place+1];
 if(!opened||scored?.event!=='scored'||scored.result!==fingerprint(result))refuse('state','A final test score is not in the record of final tests');
 for(const entry of [opened,scored])if(entry.config!==result.config||entry.split!==result.split||entry.modelId!==result.modelId||entry.reuse!==result.finalTest.reuse||
  entry.source.datasetId!==result.source.datasetId||entry.source.version!==result.source.version)refuse('mismatch','The record of final tests names another model, recipe, split or worksheet for this score');
 if(scored.at!==result.finishedAt)refuse('mismatch','The record of final tests names another time for this score');
 return opened;
}

export const ML_RESULTS=Object.freeze({
 kind:ML_EXPERIMENT,
 /** Takes one result slot, however many combinations were tried. */
 readDocument(document){
  const {request,policy,experiment,chartView}=document;
  checkFields(request,['source'],'INVALID_RESULT_CONFIGURATION');checkFields(request.source,['datasetId','version'],'INVALID_RESULT_CONFIGURATION');
  if(policy!=='frozen')refuse('invalid','An ML result is always frozen');
  const saved=readSavedExperiment(experiment),{source}=saved.config;
  if(request.source.datasetId!==source.datasetId||request.source.version!==source.version)refuse('mismatch','An ML result points to another worksheet version');
  return {id:document.id,title:document.title,kind:ML_EXPERIMENT,request:{source:{...source}},policy,graph:document.graph,experiment:saved,...(chartView===undefined?{}:{chartView:readMLChartView(chartView)})};
 },
 /** Reads the record of final tests: `ledger`, and `ledgerIncomplete` when a part of it is known to be lost. */
 readRecord({ledger:value,ledgerIncomplete},documents){
  if(ledgerIncomplete!==undefined&&ledgerIncomplete!==true)refuse('invalid','The record of final tests has no valid state');
  return {ledger:ML_RESULTS.readLedger(value,documents),...(ledgerIncomplete?{ledgerIncomplete}:{})};
 },
 /** The ledger alone, compared with every result that has a final test score. */
 readLedger(value,documents){
  const ledger=readMLLedger(value);let bytes=0;
  for(const {kind,experiment} of documents){
   if(kind!==ML_EXPERIMENT)continue;
   bytes+=storedBytes(experiment);
   if(experiment.result.state==='evaluated')openingOf(ledger,experiment.result);
  }
  if(bytes>ML_RESULTS_BYTES)refuse('limit',`The ML results in this project need ${(bytes/1048576).toFixed(1)} MB, and a project holds ${ML_RESULTS_BYTES/1048576} MB of them. Remove one first`);
  return ledger;
 },
 /** Compares each result with its worksheet: the size, the filter, the labels of the used rows, and which rows the final test used. No value is read. */
 checkSources({documents,ledger},registry){
  for(const {kind,experiment} of documents){
   if(kind!==ML_EXPERIMENT)continue;
   const {config:{source},data,result}=experiment,dataset=registry.get(source.datasetId,source.version);
   if(dataset.rowCount!==data.sourceRowCount)refuse('mismatch','An ML result was made from a worksheet with another number of rows');
   if(data.filter!==null&&(!dataset.rowFilter||fingerprint(dataset.rowFilter)!==data.filter))refuse('mismatch','An ML result was made with another filter');
   const reader=datasetReader(dataset),rowIds=Array.from(usedRows(experiment),row=>reader.rowId(row));
   if(rowIdsHash(source,rowIds)!==data.rowIds)refuse('mismatch','An ML result names other worksheet rows than the ones it was made with');
   if(result.state==='evaluated'&&testRowsHash({source,rowIds},splitOf(experiment))!==openingOf(ledger,result).testRows)refuse('mismatch','The record of final tests names other held-back rows');
  }
 },
 /** What a project says about its final tests. `ml` tells an ML project, also one without any final test, from an ordinary one. */
 recordOf(configuration){
  const results=configuration?.results;
  return {ledger:results?.ledger?readMLLedger(results.ledger):emptyLedger(),incomplete:results?.ledgerIncomplete===true,ml:results?.schemaVersion===ML_RESULTS_WORKSPACE_VERSION};
 },
 /** The record of a page that is about to add ML results. */
 recordFrom:({ledger,ledgerIncomplete})=>({ledger:readMLLedger(ledger),incomplete:ledgerIncomplete===true,ml:true}),
 /** Whether saving `next` loses nothing that `earlier` knew. */
 covers:(next,earlier)=>continues(next.ledger,earlier.ledger)&&(next.incomplete||!earlier.incomplete),
 /**
  * Whether `next` may be saved. `open` is the record that the open project had, `whole` is `next` with everything that the visit knows about
  * its worksheets, and `seen` holds the records of the visit. While a part of the record is lost, no new final test may be opened.
  */
 allows(next,{open,seen,whole}){
  if(open&&!ML_RESULTS.covers(next,open))return false;
  if(whole.ledger.entries.length!==next.ledger.entries.length||whole.incomplete!==next.incomplete)return false;
  if(!next.incomplete)return true;
  const known=new Set([...(open?[open]:[]),...seen].flatMap(item=>item.ledger.entries.map(entry=>entry.hash)));
  return next.ledger.entries.every(entry=>entry.event!=='opened'||known.has(entry.hash));
 },
 /** Two records of the same history as one, or null if they are not of the same history. */
 merge(a,b){
  const longer=continues(a.ledger,b.ledger)?a:continues(b.ledger,a.ledger)?b:null;
  return longer&&{ledger:longer.ledger,incomplete:a.incomplete||b.incomplete,ml:a.ml||b.ml};
 },
 /**
  * The record that an opened project goes on with.
  * - `later` holds the records of newer revisions of the same project, or null for a file, which cannot say whether there are any.
  * - `damaged` means that a newer revision could not be read, so something may be missing whatever else is found.
  * - `seen` holds records from this visit. One that names a worksheet of this project counts, also for an older ML copy with an empty record.
  *   Only an ordinary project that was opened by its name is left alone: its own newest revision says that it has nothing to do with ML.
  * - `gaps` holds the worksheets of projects whose record was found incomplete in this visit. An ML project with one of them is a copy of such a
  *   project, so its record is incomplete too, also when nothing is left that says what was lost.
  * A history that is known but cannot be joined to this one makes the record incomplete. It is never dropped silently.
  */
 continueRecord(own,{later,damaged,seen,gaps,datasetIds}){
  let record={...own,incomplete:own.incomplete||damaged};
  for(const item of later??[]){
   const joined=ML_RESULTS.merge(record,item);
   if(!joined&&!damaged)refuse('state','This revision and the newest one hold different records of final tests');
   record=joined??{...record,incomplete:true};
  }
  if(later!==null&&!record.ml)return record;
  for(const item of seen){
   const related=record.ledger.entries.length>0&&ML_RESULTS.merge(record,item);
   if(!related&&!item.ledger.entries.some(entry=>datasetIds.has(entry.source.datasetId)))continue;
   record=ML_RESULTS.merge(record,item)??{...record,incomplete:true};
  }
  return record.ml&&[...datasetIds].some(id=>gaps.has(id))?{...record,incomplete:true}:record;
 },
 withRecord({ledgerIncomplete:_,...results}={},{ledger,incomplete}){
  return {documents:[],open:[],active:null,layout:{...DEFAULT_LAYOUT},...results,schemaVersion:ML_RESULTS_WORKSPACE_VERSION,ledger,...(incomplete?{ledgerIncomplete:true}:{})};
 }
});
