import {DataError} from './data-error.mjs';

// HiGHS runs synchronously inside its own worker. Termination cancels a running
// native solve and drops all of the solver's memory without closing the worksheet.
export function runMultivariableQuantiles(input,{signal,onProgress,inference}={}){
 if(signal?.aborted)return Promise.reject(new DataError('ABORTED','Quantile regression cancelled.'));
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./quantile-multivariable.worker.mjs',import.meta.url),{type:'module'});
  let settled=false;
  const finish=(error,result)=>{
   if(settled)return;
   settled=true;
   clearTimeout(timer);
   signal?.removeEventListener('abort',cancel);
   worker.terminate();
   if(error)reject(error);else resolve(result);
  };
  const cancel=()=>finish(new DataError('ABORTED','Quantile regression cancelled.'));
  const timer=setTimeout(()=>finish(new DataError('STATISTICAL_RESOURCE_LIMIT','The multivariable fit exceeded its time budget.')),inference?60000:20000);
  signal?.addEventListener('abort',cancel,{once:true});
  worker.addEventListener('message',({data})=>{
   if(data?.progress){
    try{onProgress?.(data.progress.completed,data.progress.total);}catch{}
   }else if(data?.running){
    if(!inference)try{onProgress?.();}catch{}
   }else if(data?.error)finish(new DataError(data.error.code,data.error.message));
   else if(data?.result)finish(null,data.result);
   else finish(new DataError('QUANTILE_SOLVER_ERROR','The solver returned an invalid response.'));
  });
  worker.addEventListener('error',()=>finish(new DataError('QUANTILE_RUNTIME_UNAVAILABLE','The local quantile worker could not load.')),{once:true});
  worker.addEventListener('messageerror',()=>finish(new DataError('QUANTILE_SOLVER_ERROR','The solver result could not be copied.')),{once:true});
  try{worker.postMessage(inference?{input,inference}:input);}
  catch{finish(new DataError('INVALID_STATISTICAL_REQUEST','The quantile design could not be copied to its worker.'));}
 });
}
