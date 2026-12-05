import {DatasetRegistry,createDataset,selectAnalysisData,DataError} from './dataset.mjs';
import {createDataAccess} from './data-access.mjs';
// A worker owns its registry. Responses contain metadata or explicitly requested bounded pages.
const summary=d=>({id:d.id,name:d.name,version:d.version,rowCount:d.rowCount,columnCount:d.columnCount,columns:d.columns,source:d.source,schemaVersion:d.schemaVersion});
// Compare normalized registration content, excluding generated IDs and timestamps.
function sameRegistration(a,b){
 if(a.name!==b.name||a.rowCount!==b.rowCount||a.columnCount!==b.columnCount)return false;
 const equal=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
 if(!equal(a.source,b.source))return false;
 for(let j=0;j<a.columnCount;j++){
  const {id:aid,...ac}=a.columns[j],{id:bid,...bc}=b.columns[j];
  if(!equal(ac,bc))return false;
 }
 for(let i=0;i<a.rowCount;i++)for(let j=0;j<a.columnCount;j++)
  if(!Object.is(a.rows[i].values[j],b.rows[i].values[j]))return false;
 return true;
}
export function createWorkerService(options={}) {
 const registry=new DatasetRegistry(options);
 const access=createDataAccess(registry);
 const registrations=new Map();
 const maxRegistrationKeys=1024;
 function register(args){
  const key=args.registrationKey;
  if(key===undefined)return summary(registry.register(args.input));
  if(typeof key!=='string'||!/^[A-Za-z0-9_-]{16,128}$/.test(key))throw new DataError('INVALID_REGISTRATION_KEY','Invalid registration key');
  const previous=registrations.get(key);
  if(previous){
   let original;
   try{original=registry.get(previous,1);}catch(e){if(e.code==='UNKNOWN_DATASET')throw new DataError('REGISTRATION_DELETED','Previously registered dataset was deleted');throw e;}
   // Compare against immutable version 1, not the latest edited metadata.
   // Normalize via the same validation path without retaining a second copy.
   const candidate=createDataset(args.input,options);
   if(!sameRegistration(original,candidate))throw new DataError('REGISTRATION_CONFLICT','Registration key already used for different data');
   return summary(original);
  }
  if(registrations.size>=maxRegistrationKeys)throw new DataError('REGISTRATION_LIMIT','Registration retry ledger is full; start a new session');
  const d=registry.register(args.input);
  registrations.set(key,d.id);
  return summary(d);
 }
 return function dispatch(operation,args={}) {
  switch(operation) {
   case 'register': return register(args);
   case 'list': return {datasets:registry.list().map(summary),activeId:registry.activeId,usage:registry.usage};
   case 'revise': return summary(registry.revise(args.id,args.version,args.patch));
   case 'delete': registry.delete(args.id,{expectedVersion:args.version});return null;
   case 'duplicate': return summary(registry.duplicate(args.id,args.name));
   case 'activate': registry.setActive(args.id);return null;
   case 'metadata': return access.metadata(args);
   case 'range': return access.range(args);
   case 'provenance': return access.provenance(args);
   case 'projectNumeric': return access.projectNumeric(args);
   case 'preview': {
    const d=registry.get(args.id,args.version);
    const offset=args.offset??0,limit=args.limit??100;
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>1000||limit*d.columnCount>100000)
     throw new DataError('INVALID_PAGE','Preview must be bounded to 1000 rows and 100000 cells');
    return {datasetId:d.id,version:d.version,total:d.rowCount,offset,rows:d.rows.slice(offset,offset+limit)};
   }
   case 'analysis': {
    // Initial consumer contract: bounded output until streaming projections are available.
    const d=registry.get(args.datasetId,args.version);
    if(!Array.isArray(args.columnIds)||d.rowCount*args.columnIds.length>100000)
     throw new DataError('OUTPUT_LIMIT','Analysis projection exceeds current worker response budget');
    return selectAnalysisData(registry,args);
   }
   default: throw new DataError('UNKNOWN_OPERATION','Unsupported worker operation');
  }
 };
}
export function handleMessage(dispatch,message) {
 const id=message?.id;
 if(!Number.isSafeInteger(id)||id<1||message?.protocol!==1)
  return {protocol:1,id,ok:false,error:{code:'INVALID_MESSAGE',message:'Invalid worker request'}};
 try {return {protocol:1,id,ok:true,value:dispatch(message.operation,message.args)};}
 catch(e){return {protocol:1,id,ok:false,error:{code:e instanceof DataError?e.code:'WORKER_FAILURE',message:e instanceof DataError?e.message:'Worker operation failed'}};}
}
