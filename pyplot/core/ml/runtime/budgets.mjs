// How much time and memory ML work may use, and how long it is likely to take. Each number says where it came from.

const MB=1024*1024;
export const BUDGETS=Object.freeze({
 /** Downloading and starting Python. ML02 measured 9 to 14 seconds from local files; the rest allows for a slow network. */
 startSeconds:180,
 /** How long a worker may take to stop by itself before it is ended. */
 stopGraceMs:1500,
 /**
  * How long a new worker waits for the old one to be gone. Chromium ends a stopped worker after about 2 seconds. WebKit cannot
  * interrupt one long piece of compiled code: the worker ends when that piece does, and never if it is an endless loop.
  */
 replaceMs:60000,
 /** In WebKit the page itself first waits this long before it makes the next worker, so that one never starts while another is being taken down. */
 leaveMs:20000,
 /** In WebKit, the time between a worker saying that it is idle and the page ending it, so that nothing is still running in it. */
 settleMs:300,
 /**
  * The most memory Python may reserve. The worker refuses to grow past it, so one job cannot take the 4 GB a browser would allow.
  * It does not cover JavaScript objects or compiled code. ML02 measured 413 MB at most.
  */
 heapBytes:1024*MB,
 /** Reserved memory never shrinks. Above this, the worker is replaced before the next run. With `jobBytes` it stays inside `heapBytes`. */
 recycleBytes:500*MB,
 /** The most memory one job may expect to need at its highest point, from the engine's own estimate. */
 jobBytes:512*MB,
 /** Largest table a job may need, before it starts. */
 tableBytes:64*MB,
 /** All trained models kept in the worker, from the engine's own estimate. */
 modelBytes:64*MB,
 /** All data held by waiting and running jobs on the page. */
 heldBytes:24*MB,
 /** Longest single piece of work, from the engine's own estimate. WebKit cannot interrupt one, so a longer one is not allowed at all. */
 stepSeconds:60,
 /** Jobs that may wait. Each one holds its own copy of the data. */
 queued:3,
 /** An unused worker is ended after this long, unless it holds a trained model. It takes 500 MB or more while it waits. */
 idleMs:10*60*1000,
 /** Trained models kept for a final test. */
 models:5
});
/**
 * Every worker of this site shares one lock, whatever tab, project or person it belongs to. A browser frees it only when the worker
 * is really gone, so there is never more than one Python runtime, even after signing out and in again.
 */
export const RUNTIME_LOCK='pyplot-ml-runtime';
/** After one of these failures the worker is never used again. */
export const FATAL=Object.freeze(['RUNTIME_UNAVAILABLE','ASSET_INVALID','OUT_OF_MEMORY','INTERNAL']);
/** The most columns the model could see, counting every category value and one more for blanks. */
export function mostColumns(config,projection){
 const columns=new Map(projection.columns.map(column=>[column.columnId,column]));
 return config.roles.predictors.reduce((sum,{columnId,as})=>sum+(as==='category'?columns.get(columnId).levels.length+1:1),0);
}
/** Bytes of the largest full table this job could make. Real tables are usually smaller. */
export const tableBytes=(config,projection)=>projection.rowCount*mostColumns(config,projection)*8;

/**
 * Checks an engine's estimate for one job: {peakBytes, modelBytes, stepSeconds}. Returns {cost} or {code, message}.
 * An engine without a usable estimate is not allowed to run. An estimate below the table itself cannot be right.
 */
export function checkCost(value,{config,projection},budgets=BUDGETS){
 const table=tableBytes(config,projection),size=bytes=>`${Math.ceil(bytes/MB)} MB`;
 if(table>budgets.tableBytes)return {code:'ML_TOO_LARGE',message:`This job could need a table of ${size(table)}. The limit is ${size(budgets.tableBytes)}. Use fewer rows, or leave out columns with many different values`};
 const amount=key=>typeof value?.[key]==='number'&&Number.isFinite(value[key])&&value[key]>0;
 if(!amount('peakBytes')||!amount('modelBytes')||!amount('stepSeconds')||value.peakBytes<table)return {code:'ML_COST_UNKNOWN',message:'This model gives no reliable estimate of the memory and time it needs, so it cannot run'};
 const {peakBytes,modelBytes,stepSeconds}=value;
 if(peakBytes>budgets.jobBytes||modelBytes>budgets.modelBytes)return {code:'ML_TOO_LARGE',message:`This job could need ${size(peakBytes)} of memory and keep a model of ${size(modelBytes)}. The limits are ${size(budgets.jobBytes)} and ${size(budgets.modelBytes)}. Use fewer rows or a smaller model`};
 if(stepSeconds>budgets.stepSeconds)return {code:'ML_TOO_SLOW',message:`One fit could take ${Math.ceil(stepSeconds)} seconds. The limit is ${budgets.stepSeconds}, because some browsers cannot stop a fit once it has started. Use fewer rows or a smaller model`};
 return {cost:Object.freeze({peakBytes,modelBytes,stepSeconds})};
}
/** How many fits a run needs: every combination in every fold, then the final fit. */
export const fitsNeeded=config=>config.search.candidates*config.split.folds+1;
/**
 * Time left, as a range in seconds, from the fits finished so far. ML02 showed that one exact number is not honest.
 * Returns null before the first fit. The range narrows as more fits finish. Below 2 seconds, say "a few seconds".
 */
export function timeLeft(fitMs,remaining){
 if(!fitMs.length||remaining<0)return null;
 const sorted=[...fitMs].sort((a,b)=>a-b),middle=(sorted[(sorted.length-1)>>1]+sorted[sorted.length>>1])/2;
 const spread=fitMs.length<3?2:fitMs.length<8?1.5:1.25,seconds=middle*remaining/1000;
 return Object.freeze({low:seconds/spread,high:seconds*spread,brief:seconds*spread<2});
}
