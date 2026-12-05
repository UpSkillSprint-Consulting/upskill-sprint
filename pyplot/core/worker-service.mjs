import {DatasetRegistry,selectAnalysisData,DataError} from './dataset.mjs';
import {createDataAccess} from './data-access.mjs';
// A worker owns its registry. Responses contain metadata or explicitly requested bounded pages.
const summary=d=>({id:d.id,name:d.name,version:d.version,rowCount:d.rowCount,columnCount:d.columnCount,columns:d.columns,source:d.source,schemaVersion:d.schemaVersion});
export function createWorkerService(options={}) {
 const registry=new DatasetRegistry(options);
 const access=createDataAccess(registry);
 return function dispatch(operation,args={}) {
  switch(operation) {
   case 'register': return summary(registry.register(args.input));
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
