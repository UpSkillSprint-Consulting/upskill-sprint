import {DataError,selectionReason,datasetReader} from './dataset.mjs';
import {createObservationValidator} from './validation-values.mjs';
export const DATA_ACCESS_VERSION=1;
const fail=(code,message)=>{throw new DataError(code,message);};
const MAX_CELLS=100000;
// Internal read-store protocol. A replacement store implements open and returns
// metadata, rowId(index), value(row,column); consumers never see physical rows.
export function rowStore(registry){
 return {open(id,version){
  const d=registry.get(id,version),{rows,...metadata}=d,reader=datasetReader(d);
  return {metadata,rowId:reader.rowId,value:(i,j)=>reader.value(i,j),storedType:reader.storedType,hidden:reader.hidden,shownCount:reader.shownCount};
 },provenance:(...args)=>registry.provenance(...args)};
}
function resolve(store,request){
 if(!request||typeof request!=='object'||Array.isArray(request))fail('INVALID_RECORD','Expected a data access request');
 if(!Number.isSafeInteger(request.version)||request.version<1)fail('INVALID_VERSION','Pin a dataset version');
 return store.open(request.datasetId,request.version);
}
function selected(d,ids){
 if(!Array.isArray(ids)||!ids.length)fail('INVALID_SELECTION','Select at least one column');
 if(new Set(ids).size!==ids.length)fail('DUPLICATE_ID','Selected columns must be unique');
 const index=new Map(d.columns.map((c,i)=>[c.id,i]));
 return Array.from(ids,id=>{if(!index.has(id))fail('UNKNOWN_COLUMN','Selected column not found');return index.get(id);});
}
export function createDataAccess(registry){return createDataAccessFromStore(rowStore(registry));}
export function createDataAccessFromStore(store){
 return Object.freeze({
  metadata(request){return Object.freeze({...resolve(store,request).metadata});},
  provenance(request){
   const {metadata:d}=resolve(store,request);
   return store.provenance(d.id,d.version,request.offset,request.limit);
  },
  range(request){
   const reader=resolve(store,request),d=reader.metadata;
   const indices=selected(d,request.columnIds??d.columns.map(c=>c.id));
   const offset=request.offset??0,limit=request.limit??Math.min(100,Math.floor(MAX_CELLS/indices.length));
   if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000||limit*indices.length>MAX_CELLS)fail('INVALID_PAGE','Requested range exceeds bounded preview limits');
   const n=Math.max(0,Math.min(limit,d.rowCount-offset));
   return {accessVersion:DATA_ACCESS_VERSION,datasetId:d.id,version:d.version,offset,total:d.rowCount,rowIds:Array.from({length:n},(_,i)=>reader.rowId(offset+i)),columns:indices.map(j=>({column:d.columns[j],values:Array.from({length:n},(_,i)=>reader.value(offset+i,j))}))};
  },
  projectNumeric(request){
   const reader=resolve(store,request),d=reader.metadata;
   const indices=selected(d,request.columnIds);
   if(indices.some(i=>!['number','integer'].includes(d.columns[i].type)||d.columns[i].roles.includes('identifier')))
    fail('INVALID_ANALYSIS_TYPE','Numeric projection requires declared numeric measurement columns');
   if(d.rowCount*indices.length>MAX_CELLS)fail('OUTPUT_LIMIT','Numeric projection exceeds current response budget');
   const missing=request.missingPolicy??'listwise',blank=request.blankPolicy??'error',invalid=request.invalidPolicy??'error';
   if(missing!=='listwise'||!['error','exclude'].includes(blank)||!['error','exclude'].includes(invalid))fail('INVALID_POLICY','Numeric projection requires safe exclusion or error policies');
   const buffers=indices.map(()=>new Float64Array(d.rowCount)),rowIds=[],sourceIndices=new Int32Array(d.rowCount);
   const exclusions={missingRowIds:[],invalidRowIds:[],blankRowIds:[]};
   const types=indices.map(i=>d.columns[i].type);
   const policies=indices.map(i=>d.columns[i].validationPolicy??d.validationPolicy);
   const validators=indices.map((i,k)=>createObservationValidator(d.columns[i],policies[k],reader.storedType?.(i)??d.columns[i].type));
   let n=0;
   for(let i=0;i<d.rowCount;i++){
    if(reader.hidden?.(i))continue;
    const values=indices.map(j=>reader.value(i,j));
    const id=reader.rowId(i);
    const classifications=values.map((value,index)=>{
     if(value==='')return null;
     const result=validators[index](value);
     return result.state==='unresolved'&&!policies[index]?'invalid':result.state;
    });
    const classifiedValues=values.map((value,index)=>{
     const state=classifications[index];
     if(['missing','censored','unresolved'].includes(state))return null;
     return state==='invalid'&&typeof value==='number'?false:value;
    });
    const reason=selectionReason(classifiedValues,types,{missing,blank,invalid});
    if(classifications.includes('censored'))(exclusions.censoredRowIds??=[]).push(id);
    else if(classifications.includes('unresolved'))(exclusions.unresolvedRowIds??=[]).push(id);
    else if(reason==='missing')exclusions.missingRowIds.push(id);
    else if(reason==='invalid')exclusions.invalidRowIds.push(id);
    else if(reason==='blank')exclusions.blankRowIds.push(id);
    else{
     for(let j=0;j<values.length;j++)buffers[j][n]=values[j];
     sourceIndices[n]=i;rowIds.push(id);n++;
    }
   }
   return {accessVersion:DATA_ACCESS_VERSION,datasetId:d.id,version:d.version,rowIds,sourceIndices:sourceIndices.slice(0,n),columns:indices.map((j,k)=>({column:d.columns[j],values:buffers[k].slice(0,n)})),counts:{original:d.rowCount,included:n,excluded:d.rowCount-n},exclusions};
  }
 });
}
