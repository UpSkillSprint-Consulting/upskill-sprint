// What PyPlot's project files need to know about ML results: how to read them, and how the record of final tests continues.
import {datasetReader} from '../../dataset.mjs';
import {checkFields} from '../../validation-policy.mjs';
import {ML_RESULTS_WORKSPACE_VERSION} from '../../result-workspace-contract.mjs';
import {fingerprint,refuse,storedBytes} from '../contracts/base.mjs';
import {emptyLedger,readMLLedger,testRowsHash} from '../contracts/ledger.mjs';
import {readSavedExperiment,splitOf,usedRows} from './saved-experiment.mjs';

export const ML_EXPERIMENT='ml-experiment';
/** All ML results of one project together. A project file holds its settings and results in at most 24 MB. */
export const ML_RESULTS_BYTES=12*1024*1024;
const DEFAULT_LAYOUT=Object.freeze({navigator:17,results:62,navigatorCollapsed:false,worksheetCollapsed:false});
/** Whether `ledger` holds everything in `earlier`, in the same order. Each entry carries the hash of the one before, so one comparison is enough. */
export const continues=(ledger,earlier)=>!earlier.entries.length||ledger.entries[earlier.entries.length-1]?.hash===earlier.entries.at(-1).hash;

export const ML_RESULTS=Object.freeze({
 kind:ML_EXPERIMENT,continues,
 ledgerOf:configuration=>configuration?.results?.ledger?readMLLedger(configuration.results.ledger):emptyLedger(),
 /** Takes one result slot, however many combinations were tried. */
 readDocument(document){
  const {request,policy,experiment}=document;
  checkFields(request,['source'],'INVALID_RESULT_CONFIGURATION');checkFields(request.source,['datasetId','version'],'INVALID_RESULT_CONFIGURATION');
  if(policy!=='frozen')refuse('invalid','An ML result is always frozen');
  const saved=readSavedExperiment(experiment),{source}=saved.config;
  if(request.source.datasetId!==source.datasetId||request.source.version!==source.version)refuse('mismatch','An ML result points to another worksheet version');
  return {id:document.id,title:document.title,kind:ML_EXPERIMENT,request:{source:{...source}},policy,graph:document.graph,experiment:saved};
 },
 readLedger(value,documents){
  const ledger=readMLLedger(value),scored=new Map(ledger.entries.filter(entry=>entry.event==='scored').map(entry=>[entry.result,entry]));let bytes=0;
  for(const {kind,experiment} of documents){
   if(kind!==ML_EXPERIMENT)continue;
   bytes+=storedBytes(experiment);
   if(experiment.result.state==='evaluated'&&!scored.has(fingerprint(experiment.result)))refuse('state','A final test score is not in the record of final tests');
  }
  if(bytes>ML_RESULTS_BYTES)refuse('limit',`The ML results in this project need ${(bytes/1048576).toFixed(1)} MB, and a project holds ${ML_RESULTS_BYTES/1048576} MB of them. Remove one first`);
  return ledger;
 },
 /** Compares each result with its worksheet: the size, and which rows the final test used. No value is read. */
 checkSources({documents,ledger},registry){
  for(const {kind,experiment} of documents){
   if(kind!==ML_EXPERIMENT)continue;
   const {config:{source},data,result}=experiment,dataset=registry.get(source.datasetId,source.version);
   if(dataset.rowCount!==data.sourceRowCount)refuse('mismatch','An ML result was made from a worksheet with another number of rows');
   if(result.state!=='evaluated')continue;
   const reader=datasetReader(dataset),rowIds=Array.from(usedRows(experiment),row=>reader.rowId(row)),entry=ledger.entries.find(item=>item.event==='scored'&&item.result===fingerprint(result));
   if(testRowsHash({source,rowIds},splitOf(experiment))!==entry.testRows)refuse('mismatch','The record of final tests names other held-back rows');
  }
 },
 /**
  * The record that an opened project goes on with. `latest` comes from the newest revision of the same project and decides.
  * A longer record that was seen in this worker is used too if it continues this one. An empty record says nothing about where it comes from,
  * so for a file it is enough that both know the worksheet. A project that is opened by name has its newest revision to say so.
  */
 continueLedger(own,{latest,seen,datasetIds}){
  if(latest&&!continues(latest,own)&&!continues(own,latest))refuse('state','This revision and the newest one hold different records of final tests');
  const base=latest&&latest.entries.length>own.entries.length?latest:own;
  return seen.filter(item=>continues(item,base)&&(base.entries.length>0||!latest&&item.entries.some(entry=>datasetIds.has(entry.source.datasetId))))
   .reduce((longest,item)=>item.entries.length>longest.entries.length?item:longest,base);
 },
 withLedger:(results,ledger)=>({documents:[],open:[],active:null,layout:{...DEFAULT_LAYOUT},...results,schemaVersion:ML_RESULTS_WORKSPACE_VERSION,ledger})
});
