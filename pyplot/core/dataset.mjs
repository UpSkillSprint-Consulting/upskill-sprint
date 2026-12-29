import {normalizeMarks} from './column-marks.mjs';
import {normalizeMixtureDesign} from './doe-mixture-design.mjs';
import {normalizeTaguchiDesign,TAGUCHI_VERSION} from './doe-taguchi-design.mjs';
import {EXPERIMENT_DESIGN_VERSIONS,normalizeFactorialDesign} from './doe-design.mjs';
import {normalizeExperiment,normalizeFactorialDefinition} from './doe-experiment.mjs';
import {TEMPORAL_TYPES,isTemporalValue} from './temporal.mjs';
import {storeFromRows,storeFromRowsCooperatively,storeFromComputedRows,isColumnStore,columnBytes,columnValue,createRowsView,storeWithCells,storeWithColumnOrder,storeWithColumns,trackedStoreBytes,storeFromColumnSelection,workspaceColumnGraph,restoreWorkspaceColumns} from './column-store.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {normalizeValidationPolicy} from './validation-policy.mjs';
import {DataError} from './data-error.mjs';
import {worksheetAxisEdit} from './worksheet-structure.mjs';
import {hiddenRows,normalizeRowFilter} from './row-filter.mjs';
export {DataError};
/* PyPlot dataset core v1: pure, dependency-free, browser/Node-compatible.
 * No DOM, network, persistence, or rendering dependencies. */
export const SCHEMA_VERSION = 1;
export const MAX_CELL_EDITS = 512;
// Cells typed or pasted beyond the data in one step.
export const MAX_EXTENSION_CELLS = 100_000;
const EXTENSION_TYPES = ['number','text','mixed','unknown'];
export const TYPES = Object.freeze(['unknown','number','integer','text','boolean','date','time','datetime','duration','mixed']);
export const ROLES = Object.freeze(['continuous','discrete','nominal','ordinal','identifier','time','group','weight','frequency','response','predictor','subgroup','label']);
export const OPERATIONS = Object.freeze(['import','duplicate','derived','metadata','replacement']);
export const SOURCES = Object.freeze(['excel','csv','tsv','json','clipboard','manual','sample','derived']);
const fail = (code, message) => { throw new DataError(code, message); };
const requireText = (v, label) => {
  if (typeof v !== 'string' || !v.trim()) fail('INVALID_TEXT', label + ' must be nonempty text');
  if(v.length>4096) fail('DATASET_LIMIT', label + ' exceeds metadata field length limit');
  return v;
};
const unique = (values, label) => {
  if (new Set(values).size !== values.length) fail('DUPLICATE_ID', label + ' must be unique');
};
const record = (v, label) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail('INVALID_RECORD', label + ' must be an object');
  return v;
};
const cell = (v) => {
  if (v === null || typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) return v;
  fail('INVALID_CELL', 'Cells must be null, finite numbers, strings or booleans');
};
const idDefault = () => globalThis.crypto.randomUUID();
export const DEFAULT_LIMITS = Object.freeze({rows:500000,columns:2000,cells:5000000,stringUnits:16000000,metadataUnits:1000000});
export const DEFAULT_WORKSPACE_LIMITS = Object.freeze({datasets:32,cells:10000000,stringUnits:32000000,metadataUnits:4000000,versions:500});
function checkedLimits(limits={}) {
  record(limits,'Limits'); const result={...DEFAULT_LIMITS,...limits};
  for(const key of Object.keys(result)) if(!Object.hasOwn(DEFAULT_LIMITS,key)||!Number.isSafeInteger(result[key])||result[key]<1) fail('INVALID_LIMIT','Invalid dataset limit');
  return result;
}
const snapshots = new WeakSet();
// Snapshot internals (ADR-131-1): immutable column store shared across
// versions, and row identities. The initial namespace/index IDs remain stable
// when an edited version has a different source order.
const internals = new WeakMap();
function newId(factory) { return requireText(factory(), 'Generated ID'); }
function sourceRecord(source) {
  record(source, 'source');
  if (!SOURCES.includes(source.kind)) fail('INVALID_SOURCE', 'Unsupported source kind');
  const out = {kind: source.kind};
  if(source.doe!==undefined){
    out.doe=source.doe?.version===TAGUCHI_VERSION?normalizeTaguchiDesign(source.doe):
      source.doe?.version===9?normalizeMixtureDesign(source.doe,'face-centroids'):normalizeFactorialDesign(source.doe);
    if(['foldover','axial-augmentation','replication'].includes(out.doe.family)?source.kind!=='derived'||source.parentDatasetId===undefined:source.kind!=='manual')
      fail('INVALID_SOURCE','DOE augmentation requires its pinned source worksheet. Other generated experiments use a manual worksheet source.');
  }
  if(source.factorialDefinition!==undefined){
    if(out.doe)fail('INVALID_SOURCE','A generated worksheet already has a factorial definition.');
    out.factorialDefinition=normalizeFactorialDefinition(source.factorialDefinition);
  }
  if(source.experiment!==undefined){
    if(!EXPERIMENT_DESIGN_VERSIONS.includes(out.doe?.version))fail('INVALID_SOURCE','Experiment tracking requires a generated two-level design.');
    out.experiment=normalizeExperiment(source.experiment);
  }
  for (const key of ['filename','sheet','table','range','encoding','delimiter','parentDatasetId']) {
    if (source[key] !== undefined) out[key] = key==='delimiter'&&source[key]==='\t' ? '\t' : requireText(source[key], key);
  }
  if ((source.parentVersion === undefined) !== (source.parentDatasetId === undefined)) fail('INVALID_LINEAGE','Parent dataset and version must be supplied together');
  if (source.parentDatasetId !== undefined && source.kind !== 'derived') fail('INVALID_LINEAGE','Only derived sources may have a parent');
  if (source.parentVersion !== undefined) {
    if (!Number.isSafeInteger(source.parentVersion) || source.parentVersion < 1) fail('INVALID_VERSION','Invalid source version');
    out.parentVersion = source.parentVersion;
  }
  return Object.freeze(out);
}
function columnRecord(c, factory, assigned = false) {
  record(c, 'column');
  const type = c.type ?? 'unknown';
  if (!TYPES.includes(type)) fail('INVALID_TYPE', 'Unsupported column type');
  const roles = c.roles ?? [];
  if (!Array.isArray(roles) || Array.from(roles).some(r => !ROLES.includes(r))) fail('INVALID_ROLE', 'Unsupported analytical role');
  unique(roles, 'Roles');
  const result = {id: assigned ? requireText(c.id,'Column ID') : newId(factory), name: requireText(c.name,'Column name'), type, roles:Object.freeze([...roles])};
  if (c.unit !== undefined) result.unit = requireText(c.unit,'Unit');
  if (c.temporal !== undefined && !TEMPORAL_TYPES.includes(type)) fail('INVALID_TEMPORAL_METADATA','Temporal metadata requires a temporal column');
  if (TEMPORAL_TYPES.includes(type)) {
    const meta=c.temporal??{};
    record(meta,'Temporal metadata');
    if(Object.keys(meta).some(k=>!['encoding','timezone','sourceFormat','precision'].includes(k)))fail('INVALID_TEMPORAL_METADATA','Unknown temporal metadata property');
    const temporal={encoding:{date:'epoch-days',time:'midnight-ms',datetime:'unix-ms',duration:'elapsed-ms'}[type]};
    if(meta.encoding!==undefined&&meta.encoding!==temporal.encoding)fail('INVALID_TEMPORAL_METADATA','Temporal encoding does not match column type');
    if(meta.timezone!==undefined){
      if(type!=='datetime')fail('INVALID_TEMPORAL_METADATA','Time zone applies only to datetime');
      const zone=requireText(meta.timezone,'Time zone');
      try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{fail('INVALID_TEMPORAL_METADATA','Invalid time zone');}
      temporal.timezone=zone;
    }
    if(type==='datetime'&&!temporal.timezone)temporal.timezone='UTC';
    if(meta.sourceFormat!==undefined)temporal.sourceFormat=requireText(meta.sourceFormat,'Source format');
    if(meta.precision!==undefined){
      if(!['day','hour','minute','second','millisecond'].includes(meta.precision)|| (type==='date'&&meta.precision!=='day'))fail('INVALID_TEMPORAL_METADATA','Invalid temporal precision');
      temporal.precision=meta.precision;
    }
    result.temporal=Object.freeze(temporal);
  }
  if (c.validationPolicy !== undefined && c.validationPolicy !== null) {
    result.validationPolicy = normalizeValidationPolicy(c.validationPolicy);
  }
  if (c.levels !== undefined && c.levels !== null) {
    if (!Array.isArray(c.levels)) fail('INVALID_LEVELS','Levels must be an array');
    if(c.levels.length>10000)fail('DATASET_LIMIT','Too many declared category levels');
    for(const level of c.levels)if(typeof level==='string'&&level.length>4096)fail('DATASET_LIMIT','Category level exceeds metadata field length limit');
    const levels = Array.from(c.levels,cell);
    if (levels.includes(null) || levels.includes('')) fail('INVALID_LEVELS','Category levels must be nonempty');
    unique(levels,'Levels'); result.levels = Object.freeze(levels);
  }
  const marks=normalizeMarks(c.marks);
  if(marks)result.marks=marks;
  return Object.freeze(result);
}
function columnsRecord(columns, factory, assigned = false, maxMetadata=DEFAULT_LIMITS.metadataUnits) {
  if (!Array.isArray(columns) || columns.length === 0) fail('INVALID_COLUMNS','At least one column is required');
  let units=1;
  const result = Array.from(columns,c=>{
    // A new dataset has new row identities, so marks from another one do not apply to it.
    const value=columnRecord(assigned||!c?.marks?c:{...c,marks:undefined},factory,assigned);units+=metadataUnits(value);if(units>maxMetadata)fail('DATASET_LIMIT','Column metadata exceeds configured budget');return value;});
  unique(result.map(c=>c.id),'Column IDs');
  return Object.freeze(result);
}
function timestamp(clock) {
  const d = clock();
  if (!(d instanceof Date) || !Number.isFinite(d.getTime())) fail('INVALID_CLOCK','Invalid timestamp');
  return d.toISOString();
}
function snapshot({id,name,source,columns,version,createdAt,updatedAt,parentVersion,operation,validationPolicy,rowFilter:filter},inner) {
  if(!OPERATIONS.includes(operation))fail('INVALID_OPERATION','Unsupported dataset operation');
  const {store,namespace}=inner;
  // A filter goes with its column, so it ends when the column is deleted.
  const kept=filter?.filter(entry=>columns.some(column=>column.id===entry.columnId)),rowFilter=kept?.length?Object.freeze(kept):undefined;
  const rowId=inner.rowId??(i=>namespace+':'+i);
  const result=Object.freeze({schemaVersion:SCHEMA_VERSION,id,name,source,columns,rows:inner.rows??createRowsView(store,rowId),version,createdAt,updatedAt,parentVersion,operation,rowCount:store.rowCount,columnCount:columns.length,...(validationPolicy?{validationPolicy}:{}),...(rowFilter?{rowFilter}:{})});
  internals.set(result,{store,namespace,rowId,rowOrigin:inner.rowOrigin??(i=>i),rows:result.rows,
    storedTypes:inner.storedTypes??columns.map(c=>c.type),edit:inner.edit,structure:inner.structure});snapshots.add(result); return result;
}
// Rows hidden by the filters of a version, worked out once.
const hiddenByVersion=new WeakMap();
function hiddenIn(d){
  if(!d.rowFilter)return null;
  if(!hiddenByVersion.has(d)){
    const {store,storedTypes}=internals.get(d);
    hiddenByVersion.set(d,hiddenRows(d.rowFilter,d.columns,{rowCount:store.rowCount,value:(i,j)=>columnValue(store.columns[j],i),storedType:j=>storedTypes[j]}));
  }
  return hiddenByVersion.get(d);
}
/* Column-oriented read access for internal consumers (data access, analysis,
 * provenance). Never materialises rows. */
export function datasetReader(d){
  const inner=internals.get(d);if(!inner)fail('INVALID_SNAPSHOT','Expected a validated dataset snapshot');
  const cols=inner.store.columns;
  let mask;
  const hidden=()=>mask===undefined?mask=hiddenIn(d):mask;
  return Object.freeze({
   // Analyses skip hidden rows and count only the rows that are left.
   hidden:i=>{const rows=hidden();return rows!==null&&rows[i]===1;},
   shownCount(start=0,end=inner.store.rowCount){const rows=hidden();if(!rows)return end-start;let count=0;for(let i=start;i<end;i++)count+=1-rows[i];return count;},
   rowCount:inner.store.rowCount,rowId:inner.rowId,value:(i,j)=>columnValue(cols[j],i),column:j=>cols[j],
   storedType:j=>inner.storedTypes[j],bytes:inner.store.bytes,project:indices=>storeFromColumnSelection(inner.store,indices)});
}
// Conservative structural units, not bytes: charge every scalar and container.
function metadataUnits(value) {
  if(typeof value==='string')return 1+value.length;
  if(Array.isArray(value))return value.reduce((n,v)=>n+metadataUnits(v),1);
  if(value&&typeof value==='object')return Object.values(value).reduce((n,v)=>n+metadataUnits(v),1);
  return 1;
}
function snapshotMetadataUnits(d){const {rows,...meta}=d;return metadataUnits(meta);}
// Row count of registry input: row arrays or a column store built in-worker.
function inputRowCount(input){
  if(input.columnar!==undefined){if(!isColumnStore(input.columnar))fail('INVALID_DATASET','Columnar input must be built by the column store');if(input.rows!==undefined)fail('INVALID_DATASET','Supply rows or columnar data, not both');return input.columnar.rowCount;}
  if(!Array.isArray(input.rows))fail('INVALID_DATASET','Rows and columns must be arrays');
  return input.rows.length;
}
function prepareDataset(input, {idFactory=idDefault,clock=()=>new Date(),limits={}}={}) {
  record(input,'Dataset');
  const budget=checkedLimits(limits);
  if(!Array.isArray(input.columns)) fail('INVALID_DATASET','Rows and columns must be arrays');
  const rowCount=inputRowCount(input);
  if(rowCount>budget.rows||input.columns.length>budget.columns||rowCount*input.columns.length>budget.cells) fail('DATASET_LIMIT','Dataset exceeds configured row, column or cell budget');
  const name=requireText(input.name,'Dataset name');
  const source=sourceRecord(input.source);
  const columns = columnsRecord(input.columns,idFactory,false,budget.metadataUnits);
  const now=timestamp(clock),id=newId(idFactory),namespace=newId(idFactory);
  const meta={id,name,source,columns,version:1,createdAt:now,updatedAt:now,parentVersion:null,operation:source.kind==='derived'?'derived':'import'};
  if(input.validationPolicy!==undefined)meta.validationPolicy=normalizeValidationPolicy(input.validationPolicy);
  if(metadataUnits(meta)>budget.metadataUnits)fail('DATASET_LIMIT','Dataset metadata exceeds configured budget');
  return {meta,budget,idFactory,namespace};
}
function checkedColumnar(store,width,budget){
  if(store.columns.length!==width)fail('ROW_WIDTH','Columnar data does not match column count');
  if(store.stringUnits>budget.stringUnits)fail('DATASET_LIMIT','Dataset text exceeds configured string budget');
  return store;
}
export function createDataset(input,options={}){
  const {meta,budget,namespace}=prepareDataset(input,options);
  const store=input.columnar!==undefined?checkedColumnar(input.columnar,meta.columns.length,budget):storeFromRows(input.rows,meta.columns.length,{maxStringUnits:budget.stringUnits});
  return snapshot(meta,{store,namespace});
}
const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
const checkAbort=signal=>{if(signal?.aborted)fail('ABORTED','Registration cancelled before commit');};
async function prepareDatasetCooperatively(input,options,signal,onProgress){
  checkAbort(signal);await yieldTask();checkAbort(signal);
  const {meta,budget,namespace}=prepareDataset(input,options);
  const store=input.columnar!==undefined?checkedColumnar(input.columnar,meta.columns.length,budget)
    :await storeFromRowsCooperatively(input.rows,meta.columns.length,{maxStringUnits:budget.stringUnits,signal,onProgress,yieldTask,checkAbort});
  await yieldTask();checkAbort(signal);
  return snapshot(meta,{store,namespace});
}
// Compare a retry to a validated original without allocating rows or generating IDs.
export function matchesRegistration(original,input){
  if(!snapshots.has(original))fail('INVALID_SNAPSHOT','Expected a validated dataset snapshot');
  record(input,'Dataset');
  if(!Array.isArray(input.columns))fail('INVALID_DATASET','Rows and columns must be arrays');
  const rowCount=inputRowCount(input);
  if(requireText(input.name,'Dataset name')!==original.name||rowCount!==original.rowCount||input.columns.length!==original.columnCount)return false;
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const samePolicy=(a,b)=>equal(a,b)&&Object.is(a?.detectionLimit,b?.detectionLimit);
  if(!equal(sourceRecord(input.source),original.source))return false;
  if(!samePolicy(input.validationPolicy===undefined?undefined:normalizeValidationPolicy(input.validationPolicy),original.validationPolicy))return false;
  for(let j=0;j<original.columnCount;j++){
    const c=record(input.columns[j],'column');
    const normalized=columnRecord({...c,id:original.columns[j].id},null,true);
    if(!equal(normalized,original.columns[j])||!Object.is(normalized.validationPolicy?.detectionLimit,
      original.columns[j].validationPolicy?.detectionLimit))return false;
    // JSON does not distinguish signed zero in declared category levels.
    if(normalized.levels?.some((v,k)=>!Object.is(v,original.columns[j].levels[k])))return false;
  }
  const stored=datasetReader(original);
  if(input.columnar!==undefined){
    const cols=input.columnar.columns;if(cols.length!==original.columnCount)fail('ROW_WIDTH','Retry column count does not match original');
    for(let j=0;j<cols.length;j++)for(let i=0;i<rowCount;i++)if(!Object.is(columnValue(cols[j],i),stored.value(i,j)))return false;
    return true;
  }
  for(let i=0;i<original.rowCount;i++){
    const row=input.rows[i];
    if(!Array.isArray(row)||row.length!==original.columnCount)fail('ROW_WIDTH','Retry row width does not match original');
    for(let j=0;j<row.length;j++)if(!Object.is(cell(row[j]),stored.value(i,j)))return false;
  }
  return true;
}
/* Only metadata edits in milestone 1.1. No implicit casts, row deletion or overwrite. */
export function reviseMetadata(previous, patch, {clock=()=>new Date(),limits={},doeSource}={}) {
  const budget=checkedLimits(limits);
  if (!snapshots.has(previous)) fail('INVALID_SNAPSHOT','Expected a validated dataset snapshot');
  record(patch,'Patch');
  if (Object.keys(patch).some(k=>!['name','columns','validationPolicy','rowFilter'].includes(k))) fail('INVALID_PATCH','Only metadata can be revised');
  const changes=patch.columns ?? [];
  if (!Array.isArray(changes)) fail('INVALID_PATCH','Column changes must be an array');
  const byId=new Map();
  for (const change of changes) {
    record(change,'Column patch');
    if (Object.keys(change).some(k=>!['id','name','type','roles','unit','levels','temporal','validationPolicy','marks'].includes(k))) fail('INVALID_PATCH','Unknown column patch property');
    if (byId.has(change.id)) fail('DUPLICATE_ID','Duplicate column patch');
    if (!previous.columns.some(c=>c.id===change.id)) fail('UNKNOWN_COLUMN','Column ID not found');
    byId.set(change.id,change);
  }
  let units=1;
  const charge=c=>{units+=metadataUnits(c);if(units>budget.metadataUnits)fail('DATASET_LIMIT','Column metadata exceeds configured budget');return c;};
  const columns=Object.freeze(previous.columns.map(c=>{
    if(!byId.has(c.id))return charge(c);
    const change=byId.get(c.id),next={...c,...change};
    if(change.type!==undefined&&change.type!==c.type&&!Object.hasOwn(change,'temporal'))delete next.temporal;
    return charge(columnRecord(next,null,true));
  }));
  // Cell storage and row identities are shared with the previous version.
  const validationPolicy=patch.validationPolicy===undefined?previous.validationPolicy:
    patch.validationPolicy===null?undefined:normalizeValidationPolicy(patch.validationPolicy);
  const rowFilter=patch.rowFilter===undefined?previous.rowFilter:normalizeRowFilter(patch.rowFilter,columns);
  return snapshot({...previous,...(doeSource?{source:sourceRecord({...previous.source,...doeSource})}:{}),rowFilter,name:patch.name===undefined?previous.name:requireText(patch.name,'Dataset name'),columns,validationPolicy,version:previous.version+1,parentVersion:previous.version,updatedAt:timestamp(clock),operation:'metadata'},{...internals.get(previous),edit:undefined,structure:undefined});
}
function usage(d) {
  const {store}=internals.get(d);
  return {cells:d.rowCount*d.columnCount,stringUnits:store.stringUnits,bytes:store.bytes};
}
export class DatasetRegistry {
  #datasets=new Map(); #dependencies=new Map(); #options; #active=null; #activePin=null; #epoch=0;
  #workspaceLimits; #usage=new Map(); #lineage=new Map(); #replacements=new Map();
  #trackedWorkspaceBytes=null;
  get epoch() { return this.#epoch; }
  constructor(options={}) {
    const {workspaceLimits={},...datasetOptions}=options;
    record(workspaceLimits,'Workspace limits');
    this.#workspaceLimits={...DEFAULT_WORKSPACE_LIMITS,...workspaceLimits};
    for(const [k,v] of Object.entries(this.#workspaceLimits)) if(!Object.hasOwn(DEFAULT_WORKSPACE_LIMITS,k)||!Number.isSafeInteger(v)||v<1) fail('INVALID_LIMIT','Invalid workspace limit');
    this.#options={...datasetOptions,limits:checkedLimits(datasetOptions.limits)};
  }
  get usage() {
    let cells=0,stringUnits=0,metadataUnits=0,bytes=0;
    for(const u of this.#usage.values()) { cells+=u.cells; stringUnits+=u.stringUnits; metadataUnits+=u.metadataUnits; bytes+=u.bytes; }
    return Object.freeze({datasets:this.#datasets.size,cells,stringUnits,metadataUnits,bytes});
  }
  get limits(){return Object.freeze({...this.#workspaceLimits});}
  get datasetLimits(){return Object.freeze({...this.#options.limits});}
  storage(id){
    const groups=id===undefined?[...this.#datasets.values()]:[this.history(id)];
    const stores=new Set(groups.flatMap(history=>history.map(dataset=>internals.get(dataset).store)));
    const lineage=id===undefined?this.#lineage.values():[this.#lineage.get(id)];
    let bytes=trackedStoreBytes(stores);
    for(const item of lineage)if(item?.kind==='transformation')bytes+=item.bufferBytes;
    return bytes;
  }
  get trackedBytes(){return this.#trackedWorkspaceBytes??=this.storage();}
  resourceUsage(id){
    this.get(id);
    const {cells,stringUnits,metadataUnits}=this.#usage.get(id);
    return {logicalCells:cells,chargedStringUnits:stringUnits,metadataUnits,trackedBytes:this.storage(id)};
  }
  register(input) {return this.#register(input,null);}
  #preflight(input){
    const current=this.usage;
    if(current.datasets>=this.#workspaceLimits.datasets) fail('WORKSPACE_LIMIT','Workspace dataset limit reached');
    const rowCount=Array.isArray(input?.rows)?input.rows.length:isColumnStore(input?.columnar)?input.columnar.rowCount:null;
    if(rowCount!==null&&Array.isArray(input?.columns)&&current.cells+rowCount*input.columns.length>this.#workspaceLimits.cells) fail('WORKSPACE_LIMIT','Workspace cell limit reached');
    const remaining=this.#workspaceLimits.stringUnits-current.stringUnits;
    if(remaining<0)fail('WORKSPACE_LIMIT','Workspace text limit reached');
    const metadataRemaining=this.#workspaceLimits.metadataUnits-current.metadataUnits;
    if(metadataRemaining<1)fail('WORKSPACE_LIMIT','Workspace metadata limit reached');
  }
  #register(input,parent,operation){
    this.#preflight(input);
    return this.#commit(createDataset(input,this.#options),parent,operation);
  }
  async registerCooperatively(input,{signal,onProgress,beforeCommit}={}){
    this.#preflight(input);
    const epoch=this.#epoch;
    const d=await prepareDatasetCooperatively(input,this.#options,signal,onProgress);
    checkAbort(signal);
    if(beforeCommit)await beforeCommit();
    checkAbort(signal);
    if(this.#epoch!==epoch)fail('STALE_SESSION','Workspace changed during registration');
    this.#preflight(input);
    return this.#commit(d,null);
  }
  assertDerivedBudget(rows,width,{strings=0,lineageUnits=0}={}){
    const limit=this.#options.limits,workspace=this.#workspaceLimits,current=this.usage;
    if(!Number.isSafeInteger(rows)||rows<0||rows>limit.rows||!Number.isSafeInteger(width)||width<1||
       width>limit.columns||rows*width>limit.cells||strings>limit.stringUnits||lineageUnits>limit.metadataUnits)
      fail('DATASET_LIMIT','Transformation exceeds the dataset resource budget');
    if(current.datasets>=workspace.datasets||current.cells+rows*width>workspace.cells||
       current.stringUnits+strings>workspace.stringUnits||current.metadataUnits+lineageUnits>=workspace.metadataUnits)
      fail('WORKSPACE_LIMIT','Transformation exceeds the remaining workspace resource budget');
  }
  registerDerived({name,columns,columnar,parents,history,origins,vectors,storedTypes,validationPolicy},{signal,epoch}={}){
    checkAbort(signal);
    if(epoch!==this.#epoch)fail('STALE_SESSION','Workspace changed during transformation');
    if(!isColumnStore(columnar)||!Array.isArray(parents)||!parents.length||parents.length>2||vectors.length!==parents.length||
       origins.length!==columns.length||!Array.isArray(storedTypes)||storedTypes.length!==columns.length||storedTypes.some(type=>!TYPES.includes(type)))
      fail('INVALID_LINEAGE','Transformation requires a complete provenance mapping');
    const pinned=parents.map(pin=>this.get(pin.datasetId,pin.version));
    const maps=vectors.map((vector,slot)=>{
      const {indices,offsets,sourceColumns}=vector;
      if(!(indices instanceof Uint32Array)||indices.some(row=>row!==0xffffffff&&row>=pinned[slot].rowCount)||
        (!offsets&&indices.length!==columnar.rowCount)||offsets&&(!(offsets instanceof Uint32Array)||offsets.length!==columnar.rowCount+1||
          offsets[0]!==0||offsets.at(-1)!==indices.length||offsets.some((n,i)=>i&&n<offsets[i-1]))||
        sourceColumns&&(!(sourceColumns instanceof Uint32Array)||sourceColumns.length!==indices.length||
          sourceColumns.some(column=>column!==0xffffffff&&column>=pinned[slot].columnCount)))
        fail('INVALID_LINEAGE','Invalid transformation source mapping');
      return {indices:indices.slice(),offsets:offsets?.slice(),sourceColumns:sourceColumns?.slice()};
    });
    const record=structuredClone({history,origins,parents});
    const bufferBytes=maps.reduce((n,v)=>n+v.indices.byteLength+(v.offsets?.byteLength??0)+(v.sourceColumns?.byteLength??0),0);
    const units=bufferBytes/4+metadataUnits(record);
    this.assertDerivedBudget(columnar.rowCount,columns.length,{strings:columnar.stringUnits,lineageUnits:units});
    const [primary]=parents;
    const created=createDataset({name,columns,columnar,validationPolicy,source:{kind:'derived',parentDatasetId:primary.datasetId,parentVersion:primary.version}},this.#options);
    const derived=snapshot(created,{...internals.get(created),storedTypes:[...storedTypes]});
    return this.#commit(derived,null,'derived',{kind:'transformation',...record,maps,bufferBytes,units});
  }
  #commit(d,parent,operation='duplicate',transformation){
    const current=this.usage;
    if(parent)d=snapshot({...d,operation},{...internals.get(d),storedTypes:internals.get(parent).storedTypes});
    const u={...usage(d),metadataUnits:snapshotMetadataUnits(d)+(transformation?.units??0)};
    if(transformation&&u.metadataUnits>this.#options.limits.metadataUnits)fail('DATASET_LIMIT','Transformation metadata exceeds configured budget');
    if(current.metadataUnits+u.metadataUnits>this.#workspaceLimits.metadataUnits)fail('WORKSPACE_LIMIT','Workspace metadata limit reached');
    if(current.stringUnits+u.stringUnits>this.#workspaceLimits.stringUnits) fail('WORKSPACE_LIMIT','Workspace text limit reached');
    if(this.#datasets.has(d.id)) fail('DUPLICATE_ID','Dataset ID already registered');
    if(d.source.parentDatasetId !== undefined) this.get(d.source.parentDatasetId,d.source.parentVersion);
    if(d.source.kind==='derived'&&d.source.parentDatasetId===undefined)fail('INVALID_LINEAGE','Derived dataset requires a pinned parent');
    this.#datasets.set(d.id,[d]); this.#usage.set(d.id,u); this.#active=d.id;this.#activePin=null;
    this.#trackedWorkspaceBytes=null;
    if(transformation)this.#lineage.set(d.id,transformation);
    else if(parent)this.#lineage.set(d.id,Object.freeze({kind:'identity',parentDatasetId:parent.id,parentVersion:parent.version}));
    return d;
  }
  get(id,version) {
    const history=this.#datasets.get(id);
    if(!history) fail('UNKNOWN_DATASET','Dataset not found');
    if(version===undefined) return history[history.length-1];
    if(!Number.isSafeInteger(version)||version<1||version>history.length) fail('UNKNOWN_VERSION','Dataset version not found');
    return history[version-1];
  }
  list() { return Object.freeze([...this.#datasets.values()].map(h=>h[h.length-1])); }
  history(id) { this.get(id); return Object.freeze([...this.#datasets.get(id)]); }
  get activeId() { return this.#active; }
  get activeVersion() { return this.#active===null?null:this.#activePin??this.get(this.#active).version; }
  setActive(id,version) {
    const latest=this.get(id),selected=this.get(id,version);
    this.#active=id;
    this.#activePin=selected.version===latest.version?null:selected.version;
    return selected;
  }
  revise(id,expectedVersion,patch) {
    return this.commitMetadata(this.prepareMetadata(id,expectedVersion,patch));
  }
  prepareMetadata(id,expectedVersion,patch,doeSource) {
    const current=this.get(id);
    if(current.version!==expectedVersion) fail('VERSION_CONFLICT','Dataset changed; reload before editing');
    if(current.version>=this.#workspaceLimits.versions) fail('WORKSPACE_LIMIT','Dataset version limit reached');
    if(current.source.experiment&&patch.columns?.some(change=>current.columns.slice(0,6+current.source.doe.factors.length)
      .some(column=>column.id===change.id&&(change.name!==undefined||change.type!==undefined))))
      fail('INVALID_WORKSHEET_EDIT','The active experiment has locked the planned column names and types.');
    return reviseMetadata(current,patch,{...this.#options,doeSource});
  }
  commitMetadata(next) {
    const current=this.get(next.id),id=current.id;
    if(!snapshots.has(next)||next.operation!=='metadata'||next.parentVersion!==current.version||
       next.version!==current.version+1||internals.get(next).rows!==internals.get(current).rows)
      fail('VERSION_CONFLICT','Dataset changed; reload before editing');
    if(current.version>=this.#workspaceLimits.versions) fail('WORKSPACE_LIMIT','Dataset version limit reached');
    const units=snapshotMetadataUnits(next),u=this.#usage.get(id);
    if(units>this.#options.limits.metadataUnits)fail('DATASET_LIMIT','Dataset metadata exceeds configured budget');
    if(this.usage.metadataUnits+units>this.#workspaceLimits.metadataUnits)fail('WORKSPACE_LIMIT','Workspace metadata history limit reached');
    u.metadataUnits+=units;
    this.#datasets.get(id).push(next); return next;
  }
  duplicate(id,name,{version,expectedVersion}={}) {
    const d=this.get(id,version);
    if(expectedVersion!==undefined&&this.get(id).version!==expectedVersion)
      fail('VERSION_CONFLICT','Dataset changed before duplication');
    // Immutable column storage is shared; the copy gets new row identities.
    return this.#register({name,source:{kind:'derived',parentDatasetId:d.id,parentVersion:d.version},columns:d.columns,validationPolicy:d.validationPolicy,columnar:internals.get(d).store},d);
  }
  replacementCandidates(targetPin,sourcePin){
    const target=this.get(targetPin.id),source=this.get(sourcePin.id);
    if(target.version!==targetPin.version||source.version!==sourcePin.version)
      fail('VERSION_CONFLICT','A replacement dataset changed. Review the current versions.');
    if(source.id===target.id)fail('INVALID_REPLACEMENT','Choose a different registered dataset');
    return {target,source};
  }
  replace(targetPin,sourcePin,name){
    const {target,source}=this.replacementCandidates(targetPin,sourcePin);
    const replacement=this.#register({name,source:{kind:'derived',parentDatasetId:source.id,parentVersion:source.version},
      columns:source.columns,validationPolicy:source.validationPolicy,columnar:internals.get(source).store},source,'replacement');
    this.#replacements.set(replacement.id,Object.freeze({id:target.id,version:target.version}));
    return replacement;
  }
  replacementOf(id){this.get(id);return this.#replacements.get(id)??null;}
  sharesParentStorage(id){this.get(id);return this.#lineage.get(id)?.kind==='identity';}
  transformationParents(id){this.get(id);return structuredClone(this.#lineage.get(id)?.parents??[]);}
  transformationHistory(id,version){
    const snapshot=this.get(id,version),item=this.#lineage.get(id);
    if(item?.kind!=='transformation')return null;
    return {...structuredClone(item.history),output:{datasetId:id,version:1},updatedVersion:snapshot.version,createdAt:this.get(id,1).createdAt};
  }
  selectionColumnOrigins(id,version,sourcePin){
    const target=this.get(id,version),relation=this.#lineage.get(id);
    const original=this.get(id,1),available=new Set(target.columns.map(column=>column.id));
    const matches=pin=>pin.datasetId===sourcePin.datasetId&&pin.version===sourcePin.version;
    if(relation?.kind==='identity'&&matches({datasetId:relation.parentDatasetId,version:relation.parentVersion})){
      const source=this.get(sourcePin.datasetId,sourcePin.version);
      return new Map(source.columns.flatMap((column,index)=>{
        const id=original.columns[index].id;
        return available.has(id)?[[column.id,id]]:[];
      }));
    }
    const result=new Map();
    if(relation?.kind==='transformation'&&['columns','filter','removeMissing','sort','uniqueRows'].includes(relation.history.specification.operation))
    for(const [index,origins] of relation.origins.entries()){
      if(origins.length!==1||!matches(relation.parents[origins[0].sourceSlot]))continue;
      const from=origins[0].columnId;
      const id=original.columns[index].id;
      if(available.has(id))result.set(from,result.has(from)?null:id);
    }
    return result;
  }
  transformationLineage(id,version,{row=0,offset=0,limit=50,columnOffset=0}={}){
    const d=this.get(id,version),item=this.#lineage.get(id);
    if(!Number.isSafeInteger(row)||row<0||row>Math.max(0,d.rowCount-1)||!Number.isSafeInteger(offset)||offset<0||
       !Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(columnOffset)||columnOffset<0)
      fail('INVALID_PAGE','Choose a bounded provenance page');
    if(item?.kind!=='transformation')return null;
    const original=this.get(id,1),origin=internals.get(d).rowOrigin(row);
    const columnOrigins=new Map(original.columns.map((column,index)=>[column.id,item.origins[index]]));
    const sources=item.parents.map((pin,slot)=>{
      const parent=this.get(pin.datasetId,pin.version),reader=datasetReader(parent),map=item.maps[slot];
      if(!d.rowCount||origin<0)return {...pin,name:parent.name,total:0,members:[]};
      const start=map.offsets?.[origin]??origin,end=map.offsets?.[origin+1]??Math.min(origin+1,map.indices.length);
      const members=[];
      for(let index=Math.min(end,start+offset);index<Math.min(end,start+offset+limit);index++){
        const source=map.indices[index],sourceColumn=map.sourceColumns?.[index];
        if(source!==0xffffffff)members.push({rowIndex:source,rowId:reader.rowId(source),
         ...(sourceColumn===undefined||sourceColumn===0xffffffff?{}:{columnId:parent.columns[sourceColumn].id})});
      }
      return {...pin,name:parent.name,total:!map.offsets&&map.indices[origin]===0xffffffff?0:end-start,members};
    });
    return {datasetId:id,version,rowIndex:d.rowCount?row:null,rowId:d.rowCount?datasetReader(d).rowId(row):null,sources,
      columns:d.columns.slice(columnOffset,columnOffset+limit).map(column=>
       ({columnId:column.id,origins:structuredClone(columnOrigins.get(column.id)??[])})),columnCount:d.columnCount};
  }
  dependents(id,{transitive=false}={}){
    this.get(id);
    const reached=new Set([id]),result=[],datasets=this.list();
    for(const parent of reached){
      for(const dataset of datasets){
        if(reached.has(dataset.id))continue;
        const source=dataset.source;
        const target=this.#replacements.get(dataset.id);
        const other=this.#lineage.get(dataset.id)?.parents?.find(pin=>pin.datasetId===parent);
        if(source.parentDatasetId!==parent&&target?.id!==parent&&!other)continue;
        reached.add(dataset.id);
        result.push({dataset,via:parent,relation:source.parentDatasetId===parent||other?'source':'replacement',
          parentVersion:source.parentDatasetId===parent?source.parentVersion:other?.version??target.version});
      }
      if(!transitive)break;
    }
    return result;
  }
  reviseCell(id,version,row,column,value,options){
    return this.reviseCells(id,version,[{row,column,value}],options);
  }
  async reviseCells(id,version,edits,{signal}={}){
    const parent=this.get(id);
    if(parent.version!==version)fail('VERSION_CONFLICT','Dataset changed; reload before editing');
    if(!Array.isArray(edits)||edits.length<1||edits.length>MAX_CELL_EDITS)
      fail('INVALID_CELL','Choose one to '+MAX_CELL_EDITS+' cells to edit');
    const keys=new Set();
    const changes=Array.from(edits,entry=>{
      const {row,column,value}=entry??{};
      if(!Number.isSafeInteger(row)||row<0||row>=parent.rowCount||!Number.isSafeInteger(column)||column<0||column>=parent.columnCount)
        fail('INVALID_CELL','Cell is outside the dataset');
      if(parent.source.experiment&&column<6+parent.source.doe.factors.length)
        fail('INVALID_WORKSHEET_EDIT','The active experiment has locked run IDs, order, blocks, and factor settings.');
      const key=row*parent.columnCount+column;
      if(keys.has(key))fail('INVALID_CELL','A cell can only be edited once per revision');
      keys.add(key);cell(value);
      return {row,column,value};
    });
    checkAbort(signal);
    if(parent.version>=this.#workspaceLimits.versions)fail('WORKSPACE_LIMIT','Dataset version limit reached');
    const epoch=this.#epoch,inner=internals.get(parent);
    await yieldToEventLoop();
    if(epoch!==this.#epoch||this.get(id)!==parent)fail('VERSION_CONFLICT','Dataset changed before the edit could commit');
    checkAbort(signal);
    const next=storeWithCells(inner.store,changes),current=this.usage;
    if(next.store.stringUnits>this.#options.limits.stringUnits)fail('DATASET_LIMIT','Dataset text exceeds configured string budget');
    if(current.stringUnits+next.stringUnits>this.#workspaceLimits.stringUnits)fail('WORKSPACE_LIMIT','Workspace text history limit reached');
    const metadata=snapshotMetadataUnits(parent)+next.entries;
    if(current.metadataUnits+metadata>this.#workspaceLimits.metadataUnits)fail('WORKSPACE_LIMIT','Workspace metadata history limit reached');
    const coordinates=changes.map(({row,column})=>({row,column}));
    const edit=coordinates.length===1?coordinates[0]:{cells:coordinates};
    const edited=snapshot({...parent,version:version+1,parentVersion:version,updatedAt:timestamp(this.#options.clock??(()=>new Date())),operation:'derived'},
      {...inner,rows:undefined,store:next.store,edit,structure:undefined});
    const u=this.#usage.get(id);
    u.stringUnits+=next.stringUnits;u.metadataUnits+=metadata;
    u.bytes+=64*next.entries+2*next.stringUnits+8*parent.columnCount;
    this.#datasets.get(id).push(edited);
    this.#trackedWorkspaceBytes=null;
    return edited;
  }
  #structurePlan(parent, change){
    const inner=internals.get(parent);
    const {axis,action,index,to,column}=change;
    if(parent.source.experiment&&((axis==='row'&&action!=='move')||
       axis==='column'&&Math.min(index,to??index)<6+parent.source.doe.factors.length))
      fail('INVALID_WORKSHEET_EDIT','The active experiment has locked its planned rows and columns.');
    if(!['row','column'].includes(axis))fail('INVALID_WORKSHEET_EDIT','Choose rows or columns.');
    const mapping=worksheetAxisEdit(axis==='row'?parent.rowCount:parent.columnCount,{action,index,to});
    const rowCount=axis==='row'?mapping.size:parent.rowCount;
    const columnCount=axis==='column'?mapping.size:parent.columnCount;
    if(!columnCount)fail('INVALID_WORKSHEET_EDIT','Keep at least one worksheet column.');
    const {limits}=this.#options;
    if(rowCount>limits.rows||columnCount>limits.columns||rowCount*columnCount>limits.cells)
      fail('DATASET_LIMIT','Worksheet edit exceeds the dataset size limit.');
    if(axis==='row'){
      const {namespace,rowId,rowOrigin}=inner;
      return {inner:{...inner,
        rowId:position=>{const previous=mapping.previous(position);return previous===-1?namespace+':v'+(parent.version+1):rowId(previous);},
        rowOrigin:position=>{const previous=mapping.previous(position);return previous===-1?-1:rowOrigin(previous);}
      },columns:parent.columns,rowCount,previousRow:mapping.previous,cells:rowCount*columnCount};
    }
    const order=Array.from({length:columnCount},(_,position)=>mapping.previous(position));
    if(action==='insert'&&this.history(parent.id).some(version=>version.columns.some(c=>c.id===column.id)))
      fail('DUPLICATE_ID','The new column needs an unused column ID.');
    const columns=Object.freeze(order.map(position=>position===-1?column:parent.columns[position]));
    return {inner:{...inner,storedTypes:order.map(position=>position===-1?'unknown':inner.storedTypes[position])},columns,rowCount,order,
      cells:action==='insert'?rowCount:0};
  }
  // Checks a change to several rows or columns and gives new columns their identity.
  #bulkChange(parent,change){
    const whole=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max,wrong=()=>fail('INVALID_WORKSHEET_EDIT','Choose rows or columns in this worksheet.');
    const {remove,copy,rewrite}=change??{};
    if(remove){
      const {axis,ranges}=remove,size=axis==='row'?parent.rowCount:axis==='column'?parent.columnCount:0;
      if(!Array.isArray(ranges)||!ranges.length||ranges.length>100_000)wrong();
      let end=-1;
      for(const range of ranges){
        if(!Array.isArray(range)||range.length!==2||!whole(range[0],end+1,size-1)||!whole(range[1],range[0],size-1))wrong();
        end=range[1];
      }
      return {remove:{axis,ranges:ranges.map(([first,last])=>[first,last])}};
    }
    if(copy){
      const {axis,index,count}=copy,size=axis==='row'?parent.rowCount:axis==='column'?parent.columnCount:0;
      if(!whole(index,0,size-1)||!whole(count,1,size-index))wrong();
      if(axis==='row')return {copy:{axis,index,count}};
      const used=new Set(parent.columns.map(column=>column.name.toLowerCase()));
      const columns=copy.columns??parent.columns.slice(index,index+count).map(({id,...column})=>{
        const base=column.name.slice(0,4000)+' (copy';let name=base+')',number=2;
        while(used.has(name.toLowerCase()))name=base+' '+number+++')';
        used.add(name.toLowerCase());
        return columnRecord({...column,name},this.#options.idFactory??idDefault);
      });
      return {copy:{axis,index,count,columns}};
    }
    const columns=rewrite?.columns;
    if(!Array.isArray(columns)||!columns.length||columns.some((column,i)=>!whole(column,i?columns[i-1]+1:0,parent.columnCount-1)))wrong();
    return {rewrite:{columns:[...columns]}};
  }
  #bulkPlan(parent,{remove,copy,rewrite}){
    const inner=internals.get(parent),{limits}=this.#options,{rowCount,columnCount}=parent;
    if(rewrite)return {inner,columns:parent.columns,rowCount,cells:rowCount*rewrite.columns.length};
    const {axis}=remove??copy,size=axis==='row'?rowCount:columnCount;
    const removed=remove?.ranges.reduce((sum,[first,last])=>sum+last-first+1,0)??0,order=new Uint32Array(size-removed+(copy?.count??0));
    if(remove){
      let at=0,from=0;
      for(const [first,last] of [...remove.ranges,[size,size]]){while(from<first)order[at++]=from++;from=last+1;}
    }else for(let at=0;at<order.length;at++)order[at]=at<copy.index+copy.count?at:at-copy.count;
    const fresh=position=>copy&&position>=copy.index+copy.count&&position<copy.index+2*copy.count;
    const rows=axis==='row'?order.length:rowCount,width=axis==='column'?order.length:columnCount;
    if(!width)fail('INVALID_WORKSHEET_EDIT','Keep at least one worksheet column.');
    if(rows>limits.rows||width>limits.columns||rows*width>limits.cells)fail('DATASET_LIMIT','Worksheet edit exceeds the dataset size limit.');
    if(axis==='row'){
      const {namespace,rowId,rowOrigin}=inner;
      return {inner:{...inner,
        rowId:position=>fresh(position)?namespace+':v'+(parent.version+1)+':'+(position-copy.index-copy.count):rowId(order[position]),
        rowOrigin:position=>fresh(position)?-1:rowOrigin(order[position])},
        columns:parent.columns,rowCount:rows,previousRow:position=>order[position],cells:rows*width};
    }
    if(copy){
      const used=new Set(this.history(parent.id).flatMap(version=>version.columns.map(column=>column.id)));
      if(copy.columns.length!==copy.count)fail('INVALID_WORKSHEET_EDIT','Choose rows or columns in this worksheet.');
      for(const {id} of copy.columns){if(used.has(id))fail('DUPLICATE_ID','The new columns need unused column IDs.');used.add(id);}
    }
    const columns=Object.freeze(Array.from(order,(from,position)=>fresh(position)?copy.columns[position-copy.index-copy.count]:parent.columns[from]));
    return {inner:{...inner,storedTypes:Array.from(order,from=>inner.storedTypes[from])},columns,rowCount,order:Array.from(order),cells:copy?rowCount*copy.count:0};
  }
  // New rows go below the data and new columns to its right. Everything already there keeps its place, identity and value.
  #extensionPlan(parent,{rows,columns}){
    const inner=internals.get(parent),{limits}=this.#options;
    const rowCount=parent.rowCount+rows,columnCount=parent.columnCount+columns.length;
    if(rowCount>limits.rows||columnCount>limits.columns||rowCount*columnCount>limits.cells)
      fail('DATASET_LIMIT','The new cells exceed the dataset size limit.');
    const used=new Set(this.history(parent.id).flatMap(version=>version.columns.map(column=>column.id)));
    for(const {id} of columns){if(used.has(id))fail('DUPLICATE_ID','The new columns need unused column IDs.');used.add(id);}
    const {namespace,rowId,rowOrigin}=inner,old=parent.rowCount;
    return {inner:{...inner,storedTypes:[...inner.storedTypes,...columns.map(column=>column.type)],
      rowId:position=>position<old?rowId(position):namespace+':v'+(parent.version+1)+':'+(position-old),
      rowOrigin:position=>position<old?rowOrigin(position):-1},
      columns:Object.freeze([...parent.columns,...columns]),rowCount,cells:rowCount*columnCount};
  }
  async extend(id,version,{rows,columns,cells},{signal,beforeCommit}={}){
    const parent=this.get(id);
    if(parent.version!==version)fail('VERSION_CONFLICT','Dataset changed; reload before editing');
    if(version>=this.#workspaceLimits.versions)fail('WORKSPACE_LIMIT','Dataset version limit reached');
    if(!Number.isSafeInteger(rows)||rows<0||!Array.isArray(columns)||columns.length>this.#options.limits.columns||!rows&&!columns.length||
       !Array.isArray(cells)||cells.length>MAX_EXTENSION_CELLS)fail('INVALID_WORKSHEET_EDIT','Choose rows or columns to add.');
    checkAbort(signal);
    if(rows&&parent.source.experiment)fail('INVALID_WORKSHEET_EDIT','Add runs through a derived experiment stage.');
    if(columns.some(({type})=>!EXTENSION_TYPES.includes(type)))fail('INVALID_TYPE','Unsupported type for a new column');
    const added=columns.map(({name,type})=>columnRecord({name,type},this.#options.idFactory??idDefault));
    const plan=this.#extensionPlan(parent,{rows,columns:added}),values=new Map();
    for(const {row,column,value} of cells){
      if(!Number.isSafeInteger(row)||row<0||row>=plan.rowCount||!Number.isSafeInteger(column)||column<0||column>=plan.columns.length||
         row<parent.rowCount&&column<parent.columnCount)fail('INVALID_CELL','A new cell must be outside the existing data.');
      cell(value);
      if(!values.has(row))values.set(row,new Map());
      values.get(row).set(column,value);
    }
    if(this.usage.cells+plan.cells>this.#workspaceLimits.cells)fail('WORKSPACE_LIMIT','Worksheet edit exceeds the workspace cell history budget.');
    const epoch=this.#epoch,previous=internals.get(parent).store;
    const maxStringUnits=Math.min(this.#options.limits.stringUnits,this.#workspaceLimits.stringUnits-this.usage.stringUnits);
    const store=await storeFromComputedRows(plan.rowCount,plan.columns.length,row=>{
      const next=values.get(row);
      return plan.columns.map((_,column)=>row<parent.rowCount&&column<parent.columnCount?columnValue(previous.columns[column],row):next?.get(column)??null);
    },{maxStringUnits,checkpoint:async()=>{await yieldToEventLoop();checkAbort(signal);}});
    if(beforeCommit)await beforeCommit();
    checkAbort(signal);
    if(epoch!==this.#epoch||this.get(id)!==parent)fail('VERSION_CONFLICT','Dataset changed before the edit could commit');
    const next=snapshot({...parent,columns:plan.columns,version:version+1,parentVersion:version,operation:'derived',
      updatedAt:timestamp(this.#options.clock??(()=>new Date()))},
    {...plan.inner,store,rows:undefined,edit:undefined,structure:{extend:{rows,columns:added}}});
    return this.#chargeStructure(next,plan.cells,store.stringUnits,store.bytes);
  }
  #chargeStructure(next,cells,stringUnits,bytes){
    const units=snapshotMetadataUnits(next)+metadataUnits(internals.get(next).structure);
    const current=this.usage,limits=this.#workspaceLimits;
    if(units>this.#options.limits.metadataUnits)fail('DATASET_LIMIT','Worksheet metadata exceeds the dataset limit.');
    if(current.cells+cells>limits.cells||current.stringUnits+stringUnits>limits.stringUnits||current.metadataUnits+units>limits.metadataUnits)
      fail('WORKSPACE_LIMIT','Worksheet edit exceeds the workspace history budget.');
    const usage=this.#usage.get(next.id);
    usage.cells+=cells;usage.stringUnits+=stringUnits;usage.metadataUnits+=units;usage.bytes+=bytes;
    this.#datasets.get(next.id).push(next);
    this.#trackedWorkspaceBytes=null;
    return next;
  }
  async reviseStructure(id,version,request,{signal,beforeCommit}={}){
    const parent=this.get(id);
    if(parent.version!==version)fail('VERSION_CONFLICT','Dataset changed; reload before editing');
    if(version>=this.#workspaceLimits.versions)fail('WORKSPACE_LIMIT','Dataset version limit reached');
    checkAbort(signal);
    const epoch=this.#epoch,previous=internals.get(parent);
    let plan,store,structure,stringUnits=0,bytes=0;
    if(Object.hasOwn(request,'restore')){
      const source=this.get(id,request.restore);
      if(source.version>=version)fail('INVALID_WORKSHEET_EDIT','Choose an earlier worksheet revision.');
      if(JSON.stringify(source.source.experiment?.order)!==JSON.stringify(parent.source.experiment?.order))
        fail('INVALID_WORKSHEET_EDIT','A worksheet undo cannot replace the released experiment order.');
      plan={inner:internals.get(source),columns:source.columns,rowFilter:source.rowFilter,restored:true,cells:0};
      store=plan.inner.store;
      structure={restore:source.version};
    }else if(request.change){
      // Deletes or copies several rows or columns, or rewrites whole columns, as one step.
      structure=this.#bulkChange(parent,request.change);
      if(parent.source.experiment&&!request.experiment){
        const floor=6+parent.source.doe.factors.length;
        if(structure.remove&&(structure.remove.axis==='row'||structure.remove.ranges.some(([first])=>first<floor))||
           structure.copy&&(structure.copy.axis==='row'||structure.copy.index<floor)||
           structure.rewrite?.columns.some(column=>column<floor))
          fail('INVALID_WORKSHEET_EDIT','The active experiment has locked its planned rows and columns.');
      }
      plan=this.#bulkPlan(parent,structure);
      if(this.usage.cells+plan.cells>this.#workspaceLimits.cells)
        fail('WORKSPACE_LIMIT','Worksheet edit exceeds the workspace cell history budget.');
      const maxStringUnits=Math.min(this.#options.limits.stringUnits,this.#workspaceLimits.stringUnits-this.usage.stringUnits);
      const options={maxStringUnits,checkpoint:async()=>{await yieldToEventLoop();checkAbort(signal);}};
      if(plan.order)store=storeWithColumnOrder(previous.store,plan.order);
      else if(plan.previousRow)store=await storeFromComputedRows(plan.rowCount,plan.columns.length,row=>{
        const from=plan.previousRow(row);
        return previous.store.columns.map(column=>columnValue(column,from));
      },options);
      else{
        const {columns}=structure.rewrite;
        const changed=await storeFromComputedRows(parent.rowCount,columns.length,row=>columns.map(column=>cell(request.read(row,column,columnValue(previous.store.columns[column],row)))),options);
        store=storeWithColumns(previous.store,columns,changed);
        stringUnits=changed.stringUnits;bytes=changed.bytes;
      }
      if(plan.previousRow){stringUnits=store.stringUnits;bytes=store.bytes;}
    }else{
      const {axis,action,index,to,identity,name}=request;
      const item=axis==='row'?previous.rowId(index):parent.columns[index]?.id;
      if(action!=='insert'&&item!==identity)fail('VERSION_CONFLICT','The worksheet row or column changed.');
      structure={axis,action,index,...(to===undefined?{}:{to})};
      if(axis==='column'&&action==='insert'){
        const column=columnRecord({name},this.#options.idFactory??idDefault);
        structure.column=column;
      }
      plan=this.#structurePlan(parent,structure);
      if(this.usage.cells+plan.cells>this.#workspaceLimits.cells)
        fail('WORKSPACE_LIMIT','Worksheet edit exceeds the workspace cell history budget.');
      if(plan.order){
        store=storeWithColumnOrder(previous.store,plan.order);
        if(action==='insert')bytes=columnBytes(store.columns[index]);
      }else{
        const maxStringUnits=Math.min(this.#options.limits.stringUnits,this.#workspaceLimits.stringUnits-this.usage.stringUnits);
        store=await storeFromComputedRows(plan.rowCount,plan.columns.length,row=>{
          const from=plan.previousRow(row);
          return previous.store.columns.map(column=>from===-1?null:columnValue(column,from));
        },{maxStringUnits,checkpoint:async()=>{await yieldToEventLoop();checkAbort(signal);}});
        stringUnits=store.stringUnits;bytes=store.bytes;
      }
    }
    if(beforeCommit)await beforeCommit();
    checkAbort(signal);
    if(epoch!==this.#epoch||this.get(id)!==parent)fail('VERSION_CONFLICT','Dataset changed before the edit could commit');
    const source=request.experiment?sourceRecord({...parent.source,experiment:request.experiment}):parent.source;
    const next=snapshot({...parent,source,columns:plan.columns,...(plan.restored?{rowFilter:plan.rowFilter}:{}),version:version+1,parentVersion:version,operation:'derived',
      updatedAt:timestamp(this.#options.clock??(()=>new Date()))},
    {...plan.inner,store,rows:undefined,edit:undefined,structure});
    return this.#chargeStructure(next,plan.cells,stringUnits,bytes);
  }
  provenance(id,version,offset=0,limit=100){
    const d=this.get(id,version);
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000)fail('INVALID_PAGE','Invalid provenance page');
    const relation=this.#lineage.get(id);
    if(!relation||relation.kind==='transformation')return {datasetId:id,version:d.version,kind:relation?.kind??(d.source.kind==='derived'?'unmapped':'source'),offset,total:d.rowCount};
    const parent=this.get(relation.parentDatasetId,relation.parentVersion);
    const original=this.get(id,1),inner=internals.get(d);
    const parentColumns=new Map(original.columns.map((column,index)=>[column.id,parent.columns[index].id]));
    return {datasetId:id,version:d.version,...relation,offset,total:d.rowCount,
      rows:Array.from({length:Math.max(0,Math.min(limit,d.rowCount-offset))},(_,i)=>{
        const index=offset+i,origin=inner.rowOrigin(index);
        return {rowId:inner.rowId(index),parentRowId:origin<0?null:internals.get(parent).rowId(origin),parentRowIndex:origin<0?null:origin};
      }),
      columns:d.columns.map(c=>({columnId:c.id,parentColumnId:parentColumns.get(c.id)??null}))};
  }
  addDependency(id,analysisId) {
    this.get(id); requireText(analysisId,'Analysis ID');
    if(!this.#dependencies.has(id)) this.#dependencies.set(id,new Set());
    this.#dependencies.get(id).add(analysisId);
  }
  removeDependency(id,analysisId) { this.#dependencies.get(id)?.delete(analysisId); }
  dependencies(id) { this.get(id); return Object.freeze([...(this.#dependencies.get(id)??[])]); }
  delete(id,{expectedVersion}={}) {
    const current=this.get(id);
    if(current.version!==expectedVersion) fail('VERSION_CONFLICT','Confirm current version before deletion');
    if(this.dependencies(id).length) fail('DEPENDENT_ANALYSES','Remove dependent analyses before deleting');
    if(this.dependents(id).length)fail('DEPENDENT_DATASETS','Remove related datasets before deleting their parent');
    this.#datasets.delete(id); this.#usage.delete(id); this.#dependencies.delete(id); this.#lineage.delete(id);
    this.#replacements.delete(id);this.#trackedWorkspaceBytes=null;
    if(this.#active===id){this.#active=this.list()[0]?.id??null;this.#activePin=null;}
  }

  async captureWorkspaceGraph(datasetIds,checkpoint=()=>{}){
    const chosen=new Set();
    const include=id=>{
      if(chosen.has(id))return;
      const first=this.get(id,1),lineage=this.#lineage.get(id),replacement=this.#replacements.get(id);
      chosen.add(id);
      if(first.source.parentDatasetId)include(first.source.parentDatasetId);
      for(const pin of lineage?.parents??[])include(pin.datasetId);
      if(replacement)include(replacement.id);
    };
    for(const id of datasetIds??this.#datasets.keys())include(id);
    const graph=workspaceColumnGraph(),datasets=[];
    for(const [id,snapshots] of this.#datasets){
      if(!chosen.has(id))continue;
      const versions=[];
      for(const item of snapshots){
        const {rows,...meta}=item,inner=internals.get(item);
        versions.push({meta,namespace:inner.namespace,storedTypes:inner.storedTypes,store:graph.addStore(inner.store),
          ...(inner.edit?{edit:inner.edit}:{}),...(inner.structure?{structure:inner.structure}:{})});
        await checkpoint();
      }
      const lineage=this.#lineage.get(id),replacement=this.#replacements.get(id);
      datasets.push({id,versions,...(lineage?{lineage}:{}),...(replacement?{replacement}:{}),dependencies:[...this.dependencies(id)]});
    }
    const active=this.#active&&chosen.has(this.#active)?{datasetId:this.#active,version:this.activeVersion}:null;
    return {datasets,storage:{columns:graph.columns,stores:graph.stores},active};
  }
  async #restoreStructure(meta,version,store,parent,{invalid,fields,checkpoint}){
    let change=version.structure;
    const previous=internals.get(parent);
    if(meta.operation!=='derived'||version.edit!==undefined||meta.name!==parent.name||
       JSON.stringify(meta.validationPolicy)!==JSON.stringify(parent.validationPolicy))invalid();
    fields(change,['axis','action','index','to','column','restore','extend','remove','copy','rewrite']);
    let plan,strings=0,bytes=0;
    if(Object.hasOwn(change,'restore')){
      fields(change,['restore']);
      if(!Number.isSafeInteger(change.restore)||change.restore<1||change.restore>=parent.version)invalid();
      const source=this.get(meta.id,change.restore),inner=internals.get(source);
      if(store!==inner.store)invalid();
      plan={inner,columns:source.columns,rowCount:source.rowCount,rowFilter:source.rowFilter,restored:true,cells:0};
    }else if(['remove','copy','rewrite'].some(key=>Object.hasOwn(change,key))){
      const [kind]=Object.keys(change);
      fields(change,[kind]);
      fields(change[kind],{remove:['axis','ranges'],copy:['axis','index','count','columns'],rewrite:['columns']}[kind]);
      if(kind==='copy'&&(change.copy.axis==='column')!==Array.isArray(change.copy.columns))invalid();
      if(kind==='copy'&&change.copy.columns)change={copy:{...change.copy,columns:change.copy.columns.map(column=>columnRecord(column,idDefault,true))}};
      change=this.#bulkChange(parent,change);
      plan=this.#bulkPlan(parent,change);plan.rewritten=change.rewrite?.columns;
    }else if(Object.hasOwn(change,'extend')){
      fields(change,['extend']);fields(change.extend,['rows','columns']);
      const {rows,columns}=change.extend;
      if(!Number.isSafeInteger(rows)||rows<0||!Array.isArray(columns)||!rows&&!columns.length)invalid();
      for(const column of columns){
        fields(column,['id','name','type','roles']);
        if(!EXTENSION_TYPES.includes(column.type)||!Array.isArray(column.roles)||column.roles.length)invalid();
      }
      change={extend:{rows,columns:columns.map(column=>columnRecord(column,idDefault,true))}};
      plan=this.#extensionPlan(parent,change.extend);plan.extended=true;
    }else{
      if(change.axis==='column'&&change.action==='insert'){
        fields(change.column,['id','name','type','roles']);
        if(change.column.type!=='unknown'||!Array.isArray(change.column.roles)||change.column.roles.length)invalid();
        change={...change,column:columnRecord(change.column,idDefault,true)};
      }else if(Object.hasOwn(change,'column'))invalid();
      plan=this.#structurePlan(parent,change);
    }
    if(meta.rowCount!==plan.rowCount||JSON.stringify(meta.columns)!==JSON.stringify(plan.columns)||
       JSON.stringify(version.storedTypes)!==JSON.stringify(plan.inner.storedTypes))invalid();
    // Except for an undo, a filter stays while its column does.
    const filter=(plan.restored?plan.rowFilter:parent.rowFilter)?.filter(entry=>plan.columns.some(column=>column.id===entry.columnId));
    if(JSON.stringify(meta.rowFilter)!==JSON.stringify(filter?.length?filter:undefined))invalid();
    if(plan.rewritten){
      for(const [index,column] of store.columns.entries()){
        if(plan.rewritten.includes(index)){strings+=column.stringUnits;bytes+=columnBytes(column);}
        else if(column!==previous.store.columns[index])invalid();
      }
    }else if(plan.order){
      for(const [index,from] of plan.order.entries()){
        const column=store.columns[index];
        if(from!==-1){if(column!==previous.store.columns[from])invalid();continue;}
        for(let row=0;row<store.rowCount;row++){
          if(columnValue(column,row)!==null)invalid();
          if((row&8191)===8191)await checkpoint();
        }
        bytes=columnBytes(column);
      }
    }else if(plan.extended){
      let work=0;
      for(let row=0;row<parent.rowCount;row++)for(const [index,column] of previous.store.columns.entries()){
        if(!Object.is(columnValue(store.columns[index],row),columnValue(column,row)))invalid();
        if((++work&8191)===0)await checkpoint();
      }
      strings=store.stringUnits;bytes=store.bytes;
    }else if(plan.previousRow){
      let work=0;
      for(let row=0;row<store.rowCount;row++){
        const from=plan.previousRow(row);
        for(const [index,column] of store.columns.entries()){
          if(!Object.is(columnValue(column,row),from===-1?null:columnValue(previous.store.columns[index],from)))invalid();
          if((++work&8191)===0)await checkpoint();
        }
      }
      strings=store.stringUnits;bytes=store.bytes;
    }
    const next=snapshot(meta,{...plan.inner,store,rows:undefined,edit:undefined,structure:change});
    return this.#chargeStructure(next,plan.cells,strings,bytes);
  }
  async restoreWorkspaceGraph(input,{checkpoint=()=>{}}={}){
    if(this.#datasets.size)fail('INVALID_WORKSPACE_PAYLOAD','Restore requires an empty staging registry');
    const invalid=()=>fail('INVALID_WORKSPACE_PAYLOAD','Invalid persisted dataset history or lineage');
    const fields=(value,allowed)=>{
      if(!value||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!allowed.includes(key)))invalid();
    };
    const size=(value,max)=>Number.isSafeInteger(value)&&value>=0&&value<=max;
    const date=value=>typeof value==='string'&&value.length===24&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
    const caps=this.#options.limits,workspace=this.#workspaceLimits;
    fields(input,['datasets','storage','active']);
    if(!Array.isArray(input.datasets)||input.datasets.length>workspace.datasets)invalid();
    let logicalCells=0;
    for(const item of input.datasets){
      if(!Array.isArray(item?.versions)||!item.versions.length||item.versions.length>workspace.versions)invalid();
      const first=item.versions[0]?.meta;
      if(!size(first?.rowCount,caps.rows)||!size(first?.columnCount,caps.columns)||first.columnCount===0||
         first.rowCount*first.columnCount>caps.cells)invalid();
      logicalCells+=first.rowCount*first.columnCount;
      if(logicalCells>workspace.cells)fail('WORKSPACE_LIMIT','Restored workspace exceeds cell budget');
    }
    const stores=await restoreWorkspaceColumns(input.storage,{limits:caps,checkpoint}),namespaces=new Set();
    const sources=['kind','filename','sheet','table','range','encoding','delimiter','parentDatasetId','parentVersion','doe','factorialDefinition','experiment'];
    const normalized=d=>{
      fields(d,['schemaVersion','id','name','source','columns','version','createdAt','updatedAt','parentVersion',
       'operation','rowCount','columnCount','validationPolicy','rowFilter']);
      fields(d.source,sources);
      if(d.schemaVersion!==SCHEMA_VERSION||!date(d.createdAt)||!date(d.updatedAt)||!Array.isArray(d.columns))invalid();
      for(const column of d.columns)fields(column,['id','name','type','roles','unit','temporal','levels','validationPolicy','marks']);
      const columns=columnsRecord(d.columns,idDefault,true,caps.metadataUnits);
      return {...d,id:requireText(d.id,'Dataset ID'),name:requireText(d.name,'Dataset name'),source:sourceRecord(d.source),
       columns,rowFilter:normalizeRowFilter(d.rowFilter,columns),
       validationPolicy:d.validationPolicy===undefined?undefined:normalizeValidationPolicy(d.validationPolicy)};
    };
    for(const group of input.datasets){
      fields(group,['id','versions','lineage','replacement','dependencies']);
      if(this.#datasets.has(group.id)||!Array.isArray(group.dependencies)||group.dependencies.length>256||
         new Set(group.dependencies).size!==group.dependencies.length)invalid();
      let prior;
      for(const [i,version] of group.versions.entries()){
        fields(version,['meta','namespace','storedTypes','store','edit','structure']);
        const meta=normalized(version.meta),namespace=requireText(version.namespace,'Row namespace');
        const store=stores[version.store];
        if(meta.id!==group.id||meta.version!==i+1||meta.parentVersion!==(i||null)||
           !size(version.store,stores.length-1)||meta.rowCount!==store.rowCount||meta.columnCount!==store.columns.length||
           meta.columns.length!==store.columns.length||!Array.isArray(version.storedTypes)||
           version.storedTypes.length!==meta.columns.length||version.storedTypes.some(t=>!TYPES.includes(t)))invalid();
        if(prior){
          const {experiment,factorialDefinition,...base}=meta.source;
          const {experiment:previousExperiment,factorialDefinition:previousDefinition,...previousBase}=prior.snapshot.source;
          const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
          if(namespace!==prior.namespace||meta.createdAt!==prior.snapshot.createdAt||!same(base,previousBase)||
             !same(factorialDefinition,previousDefinition)&&meta.operation!=='metadata'||
             !same(experiment,previousExperiment)&&meta.operation!=='metadata'&&
              !same(version.structure?.rewrite?.columns,[2]))invalid();
          if(experiment&&(!previousExperiment&&experiment.state!=='In progress'||previousExperiment?.state==='Completed'&&!same(experiment,previousExperiment)))invalid();
          if(experiment&&!same(experiment.order,previousExperiment?.order)){
            if(previousExperiment&&!same(version.structure?.rewrite?.columns,[2]))invalid();
            if(experiment.order.length!==meta.rowCount)invalid();
            for(let row=0;row<meta.rowCount;row++){
              const standard=columnValue(store.columns[1],row);
              if(columnValue(store.columns[2],row)!==experiment.order[standard-1])invalid();
            }
          }
        }
        if(Object.hasOwn(version,'structure')){
          if(!prior)invalid();
          let restored;
          try{restored=await this.#restoreStructure(meta,version,store,prior.snapshot,{invalid,fields,checkpoint});}
          catch(error){if(error?.code==='ABORTED'||error?.code==='WORKSPACE_LIMIT')throw error;invalid();}
          prior={snapshot:restored,store,namespace,storedTypes:version.storedTypes};
          await checkpoint();
          continue;
        }
        if(prior&&(meta.rowCount!==prior.snapshot.rowCount||meta.columnCount!==prior.snapshot.columnCount||
           meta.columns.some((c,j)=>c.id!==prior.snapshot.columns[j].id)||version.storedTypes.some((t,j)=>t!==prior.storedTypes[j])))invalid();
        if(!prior){
          if(namespaces.has(namespace)||version.edit||meta.operation==='metadata'||meta.rowFilter)invalid();
          namespaces.add(namespace);
        }
        const lineage=prior?internals.get(prior.snapshot):{};
        const restored=snapshot(meta,{store,namespace,storedTypes:[...version.storedTypes],edit:version.edit,
          rowId:lineage.rowId,rowOrigin:lineage.rowOrigin});
        if(!prior){
          const relation=group.lineage&&this.#restoreWorkspaceLineage(restored,group.lineage,invalid,fields);
          if(relation&&restored.source.kind!=='derived')invalid();
          if(relation?.kind==='identity'&&restored.operation==='import'||relation?.kind==='transformation'&&restored.operation!=='derived')invalid();
          this.#commit(restored,null,undefined,relation?.kind==='transformation'?relation:undefined);
          if(relation?.kind==='identity')this.#lineage.set(group.id,relation);
          if(group.replacement){
            fields(group.replacement,['id','version']);
            if(restored.operation!=='replacement'||group.id===group.replacement.id||!Number.isSafeInteger(group.replacement.version))invalid();
            this.get(group.replacement.id,group.replacement.version);
            this.#replacements.set(group.id,Object.freeze({...group.replacement}));
          }else if(restored.operation==='replacement')invalid();
        }else if(meta.operation==='metadata'&&store===prior.store&&!version.edit){
          const units=snapshotMetadataUnits(restored);
          if(units>caps.metadataUnits||this.usage.metadataUnits+units>workspace.metadataUnits)invalid();
          this.#usage.get(meta.id).metadataUnits+=units;
          this.#datasets.get(meta.id).push(restored);
        }else if(meta.operation==='derived'&&version.edit){
          if(JSON.stringify(restored.columns)!==JSON.stringify(prior.snapshot.columns)||JSON.stringify(restored.rowFilter)!==JSON.stringify(prior.snapshot.rowFilter)||
             JSON.stringify(restored.validationPolicy)!==JSON.stringify(prior.snapshot.validationPolicy))invalid();
          const batch=Object.hasOwn(version.edit,'cells');
          fields(version.edit,batch?['cells']:['row','column']);
          const edits=batch?version.edit.cells:[version.edit];
          if(!Array.isArray(edits)||edits.length<(batch?2:1)||edits.length>MAX_CELL_EDITS)invalid();
          const byColumn=new Map();
          for(const coordinate of edits){
            fields(coordinate,['row','column']);
            const {row,column}=coordinate;
            if(!size(row,restored.rowCount-1)||!size(column,restored.columnCount-1))invalid();
            if(!byColumn.has(column))byColumn.set(column,new Set());
            const rows=byColumn.get(column);
            if(rows.has(row))invalid();
            rows.add(row);
          }
          let entries=0,stringUnits=0;
          for(const [column,next] of store.columns.entries()){
            const previous=prior.store.columns[column],rows=byColumn.get(column);
            if(!rows){if(next!==previous)invalid();continue;}
            if(!next.overlay||next.base!==(previous.base??previous))invalid();
            let newEntries=0;
            for(const row of rows){
              if(!next.overlay.has(row))invalid();
              if(!previous.overlay?.has(row))newEntries++;
              const value=next.overlay.get(row);
              if(typeof value==='string')stringUnits+=value.length;
            }
            if(next.overlay.size!==(previous.overlay?.size??0)+newEntries)invalid();
            for(const [row,value] of previous.overlay??[])
              if(!rows.has(row)&&(!next.overlay.has(row)||!Object.is(next.overlay.get(row),value)))invalid();
            entries+=next.overlay.size;
          }
          const units=snapshotMetadataUnits(restored)+entries;
          if(this.usage.stringUnits+stringUnits>workspace.stringUnits||this.usage.metadataUnits+units>workspace.metadataUnits)invalid();
          const u=this.#usage.get(meta.id);
          u.stringUnits+=stringUnits;u.metadataUnits+=units;u.bytes+=64*entries+2*stringUnits+8*restored.columnCount;
          this.#datasets.get(meta.id).push(restored);
        }else invalid();
        prior={snapshot:restored,store,namespace,storedTypes:version.storedTypes};await checkpoint();
      }
      for(const dependency of group.dependencies)this.addDependency(group.id,dependency);
    }
    if(input.active!==null){
      fields(input.active,['datasetId','version']);
      if(!Number.isSafeInteger(input.active.version))invalid();
      this.setActive(input.active.datasetId,input.active.version);
    }else{this.#active=null;this.#activePin=null;}
    this.#trackedWorkspaceBytes=null;
    return this;
  }
  #restoreWorkspaceLineage(dataset,lineage,invalid,fields){
    if(lineage.kind==='identity'){
      fields(lineage,['kind','parentDatasetId','parentVersion']);
      const parent=this.get(lineage.parentDatasetId,lineage.parentVersion);
      if(parent.id!==dataset.source.parentDatasetId||parent.version!==dataset.source.parentVersion||
         parent.rowCount!==dataset.rowCount||parent.columnCount!==dataset.columnCount||
         internals.get(parent).store!==internals.get(dataset).store)invalid();
      return Object.freeze({...lineage});
    }
    fields(lineage,['kind','history','origins','parents','maps','bufferBytes','units']);
    if(lineage.kind!=='transformation'||!Array.isArray(lineage.parents)||lineage.parents.length<1||lineage.parents.length>2||
       !Array.isArray(lineage.maps)||lineage.maps.length!==lineage.parents.length||
       !Array.isArray(lineage.origins)||lineage.origins.length!==dataset.columnCount)invalid();
    const parents=lineage.parents.map(pin=>{
      fields(pin,['datasetId','version']);if(!Number.isSafeInteger(pin.version))invalid();return this.get(pin.datasetId,pin.version);
    });
    if(parents[0].id!==dataset.source.parentDatasetId||parents[0].version!==dataset.source.parentVersion)invalid();
    const history=lineage.history;
    if(!history||history.recipeVersion!==1||history.algorithmVersion!==1||
       !history.specification||history.specification.schemaVersion!==1||
       !Array.isArray(history.specification.sourcePins)||history.specification.sourcePins.length!==parents.length||
       history.specification.sourcePins.some((pin,i)=>pin.datasetId!==parents[i].id||pin.version!==parents[i].version))invalid();
    for(const origins of lineage.origins){
      if(!Array.isArray(origins)||origins.length>2000)invalid();
      for(const origin of origins){
        fields(origin,['sourceSlot','columnId']);
        if(!Number.isSafeInteger(origin.sourceSlot)||!parents[origin.sourceSlot]?.columns.some(c=>c.id===origin.columnId))invalid();
      }
    }
    let bufferBytes=0;
    for(const [slot,map] of lineage.maps.entries()){
      fields(map,['indices','offsets','sourceColumns']);
      const {indices,offsets,sourceColumns}=map,parent=parents[slot];
      if(!(indices instanceof Uint32Array)||indices.some(row=>row!==0xffffffff&&row>=parent.rowCount)||
        (!offsets&&indices.length!==dataset.rowCount)||offsets&&(!(offsets instanceof Uint32Array)||offsets.length!==dataset.rowCount+1||
          offsets[0]!==0||offsets.at(-1)!==indices.length||offsets.some((n,i)=>i&&n<offsets[i-1]))||
        sourceColumns&&(!(sourceColumns instanceof Uint32Array)||sourceColumns.length!==indices.length||
          sourceColumns.some(column=>column!==0xffffffff&&column>=parent.columnCount)))invalid();
      bufferBytes+=indices.byteLength+(offsets?.byteLength??0)+(sourceColumns?.byteLength??0);
    }
    const units=bufferBytes/4+metadataUnits({history,origins:lineage.origins,parents:lineage.parents});
    if(bufferBytes!==lineage.bufferBytes||units!==lineage.units)invalid();
    return {...lineage,bufferBytes,units};
  }
  clear() { this.#epoch++; this.#datasets.clear(); this.#usage.clear(); this.#dependencies.clear(); this.#lineage.clear(); this.#replacements.clear();
    this.#active=null;this.#activePin=null;this.#trackedWorkspaceBytes=null; }
}
/* Classification does not cast or infer values. Temporal values use canonical integer encodings. */
export function classifyCell(value,type='unknown') {
  cell(value);
  if(!TYPES.includes(type)) fail('INVALID_TYPE','Unsupported column type');
  if(value===null) return 'missing';
  if(value==='') return 'blank';
  if(type==='number'&&typeof value!=='number') return 'invalid';
  if(type==='integer'&&!Number.isSafeInteger(value)) return 'invalid';
  if(type==='boolean'&&typeof value!=='boolean') return 'invalid';
  if(type==='text'&&typeof value!=='string') return 'invalid';
  if(TEMPORAL_TYPES.includes(type)&&!isTemporalValue(value,type)) return 'invalid';
  return 'valid';
}
// Shared selection precedence for legacy and typed consumers.
export function selectionReason(values,types,{missing,blank,invalid}){
  const states=values.map((v,i)=>classifyCell(v,types[i]));
  if(blank==='error'&&states.includes('blank'))fail('BLANK_ANALYSIS_VALUE','Selected data contains a blank value');
  if(invalid==='error'&&states.includes('invalid'))fail('INVALID_ANALYSIS_VALUE','Selected data contains a value incompatible with its declared type');
  if(missing==='listwise'&&states.includes('missing'))return 'missing';
  if(invalid==='exclude'&&states.includes('invalid'))return 'invalid';
  if(blank==='exclude'&&states.includes('blank'))return 'blank';
  return null;
}
/* Narrow analysis contract: ordered column projection with explicit complete-case policy.
 * No inference, aggregation, imputation or coercion. */
export function selectAnalysisData(registry, request) {
  record(request,'Analysis request');
  if (!Number.isSafeInteger(request.version)||request.version<1) fail('INVALID_VERSION','Pin a dataset version');
  const d=registry.get(request.datasetId,request.version);
  const ids=request.columnIds;
  if (!Array.isArray(ids)||!ids.length) fail('INVALID_SELECTION','Select at least one column');
  unique(ids,'Selected columns');
  const columnIndex=new Map(d.columns.map((c,i)=>[c.id,i]));
  const indices=Array.from(ids,id=>{
    const i=columnIndex.get(id);
    if(i===undefined) fail('UNKNOWN_COLUMN','Selected column not found');
    return i;
  });
  const policy=request.missingPolicy??'listwise';
  if(!['preserve','listwise'].includes(policy)) fail('INVALID_POLICY','Unsupported missing-value policy');
  const rows=[],excluded=[],invalid=[],blank=[];
  const blankPolicy=request.blankPolicy??'error';
  if(!['preserve','exclude','error'].includes(blankPolicy)) fail('INVALID_POLICY','Unsupported blank-value policy');
  const invalidPolicy=request.invalidPolicy??'error';
  if(!['preserve','exclude','error'].includes(invalidPolicy)) fail('INVALID_POLICY','Unsupported invalid-value policy');
  const types=indices.map(i=>d.columns[i].type);
  const reader=datasetReader(d);
  for(let r=0;r<d.rowCount;r++) {
    const values=indices.map(i=>reader.value(r,i)),id=reader.rowId(r);
    const reason=selectionReason(values,types,{missing:policy,blank:blankPolicy,invalid:invalidPolicy});
    if(reason==='missing')excluded.push(id);
    else if(reason==='invalid')invalid.push(id);
    else if(reason==='blank')blank.push(id);
    else rows.push(Object.freeze({id,values:Object.freeze(values)}));
  }
  return Object.freeze({schemaVersion:SCHEMA_VERSION,datasetId:d.id,version:d.version,columns:Object.freeze(indices.map(i=>d.columns[i])),rows:Object.freeze(rows),counts:Object.freeze({original:d.rowCount,included:rows.length,excluded:excluded.length+invalid.length+blank.length}),exclusions:Object.freeze({missingRowIds:Object.freeze(excluded),invalidRowIds:Object.freeze(invalid),blankRowIds:Object.freeze(blank)})});
}
/* Adapter boundary: parsers deliver normalized input; registry validates at commit. */
export async function importFromAdapter(registry,adapter,input,{signal}={}) {
  if(!adapter||typeof adapter.parse!=='function') fail('INVALID_ADAPTER','Adapter must implement parse');
  if(signal?.aborted) fail('ABORTED','Import cancelled');
  const epoch=registry.epoch;
  const normalized=await adapter.parse(input,{signal});
  if(registry.epoch!==epoch) fail('STALE_SESSION','Workspace was cleared during import');
  if(signal?.aborted) fail('ABORTED','Import cancelled');
  return registry.register(normalized);
}
