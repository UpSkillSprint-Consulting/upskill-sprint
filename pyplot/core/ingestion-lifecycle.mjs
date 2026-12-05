import {DataError} from './dataset.mjs';
import {runIngestionTransport} from './ingestion-transport.mjs';
// Internal workspace-owned single-flight controller. No public operation,
// parser, registry mutation, or role assertion is introduced by this module.
export function createIngestionLifecycle({authorize,workerFactory}={}){
 if(typeof authorize!=='function'||typeof workerFactory!=='function')throw new DataError('INVALID_INGESTION_PROTOCOL','Invalid lifecycle configuration');
 let active=null,disposed=false;
 const deny=()=>new DataError('ABORTED','Ingestion lifecycle unavailable');
 return Object.freeze({
  async prepare(options){
   if(disposed||authorize()!==true)throw deny();
   if(active)throw new DataError('WORKER_BUSY','Ingestion already active');
   const controller=new AbortController(),task={controller};active=task;
   const outer=options.signal,abort=()=>controller.abort();outer?.addEventListener('abort',abort,{once:true});if(outer?.aborted)abort();
   const allowed=()=>!disposed&&active===task&&authorize()===true&&!controller.signal.aborted;
   try{const result=await runIngestionTransport({...options,workerFactory,authorize:allowed,signal:controller.signal});if(!allowed())throw deny();return result;}
   finally{outer?.removeEventListener('abort',abort);if(active===task)active=null;}
  },
  cancel(){active?.controller.abort();},
  dispose(){disposed=true;active?.controller.abort();},
  get busy(){return active!==null;}
 });
}
