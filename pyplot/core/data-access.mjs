import {DataError,selectAnalysisData,classifyCell} from './dataset.mjs';

export const DATA_ACCESS_VERSION=1;
const fail=(code,message)=>{throw new DataError(code,message);};
const MAX_CELLS=100000;
function resolve(registry,request){
 if(!request||typeof request!=='object'||Array.isArray(request))fail('INVALID_RECORD','Expected a data access request');
 if(!Number.isSafeInteger(request.version)||request.version<1)fail('INVALID_VERSION','Pin a dataset version');
 return registry.get(request.datasetId,request.version);
}
function selected(d,ids){
 if(!Array.isArray(ids)||!ids.length)fail('INVALID_SELECTION','Select at least one column');
 if(new Set(ids).size!==ids.length)fail('DUPLICATE_ID','Selected columns must be unique');
 const index=new Map(d.columns.map((c,i)=>[c.id,i]));
 return Array.from(ids,id=>{if(!index.has(id))fail('UNKNOWN_COLUMN','Selected column not found');return index.get(id);});
}
// The consumer contract never exposes registry storage. These methods alone
// know how the current row store is represented. Output arrays are new copies.
export function createDataAccess(registry){
 return Object.freeze({
  metadata(request){
   const {rows,...metadata}=resolve(registry,request);
   return Object.freeze(metadata);
  },
  provenance(request){
   const d=resolve(registry,request);
   return registry.provenance(d.id,d.version,request.offset,request.limit);
  },
  range(request){
   const d=resolve(registry,request);
   const indices=selected(d,request.columnIds??d.columns.map(c=>c.id));
   const offset=request.offset??0,limit=request.limit??Math.min(100,Math.floor(MAX_CELLS/indices.length));
   if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000||limit*indices.length>MAX_CELLS)fail('INVALID_PAGE','Requested range exceeds bounded preview limits');
   const rows=d.rows.slice(offset,offset+limit);
   return {accessVersion:DATA_ACCESS_VERSION,datasetId:d.id,version:d.version,offset,total:d.rowCount,rowIds:rows.map(r=>r.id),columns:indices.map(i=>({column:d.columns[i],values:rows.map(r=>r.values[i])}))};
  },
  projectNumeric(request){
   const d=resolve(registry,request);
   const indices=selected(d,request.columnIds);
   if(indices.some(i=>!['number','integer'].includes(d.columns[i].type)))fail('INVALID_ANALYSIS_TYPE','Numeric projection requires declared numeric columns');
   if(d.rowCount*indices.length>MAX_CELLS)fail('OUTPUT_LIMIT','Numeric projection exceeds current response budget');
   if(['missingPolicy','blankPolicy','invalidPolicy'].some(k=>request[k]==='preserve'))fail('INVALID_POLICY','Numeric projection cannot preserve nonnumeric values');
   const r=selectAnalysisData(registry,request);
   const columns=r.columns.map((column,i)=>{
    const values=Float64Array.from(r.rows,row=>row.values[i]);
    // Validate original scalar before coercion; typed output alone is not proof.
    if(r.rows.some(row=>classifyCell(row.values[i],column.type)!=='valid'))fail('INVALID_ANALYSIS_VALUE','Numeric projection contains nonnumeric values');
    return {column,values};
   });
   return {accessVersion:DATA_ACCESS_VERSION,datasetId:r.datasetId,version:r.version,rowIds:r.rows.map(row=>row.id),columns,counts:r.counts,exclusions:r.exclusions};
  }
 });
}
