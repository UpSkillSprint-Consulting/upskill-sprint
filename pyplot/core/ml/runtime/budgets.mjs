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
 /** Python's reserved memory never shrinks. Above this, the worker is replaced before the next run. The highest ML02 value was 413 MB. */
 recycleBytes:500*MB,
 /** Largest table a job may need, before it starts. Chosen: it leaves room for copies inside `recycleBytes`. */
 tableBytes:64*MB,
 /** Jobs that may wait. Each one holds its own copy of the data. */
 queued:3,
 /** An unused worker is ended after this long, unless it holds a trained model. It takes 500 MB or more while it waits. */
 idleMs:10*60*1000,
 /** Trained models kept for a final test. */
 models:5
});
/** After one of these failures the worker is never used again. */
export const FATAL=Object.freeze(['RUNTIME_UNAVAILABLE','ASSET_INVALID','OUT_OF_MEMORY','INTERNAL']);
/** The most columns the model could see, counting every category value and one more for blanks. */
export function mostColumns(config,projection){
 const columns=new Map(projection.columns.map(column=>[column.columnId,column]));
 return config.roles.predictors.reduce((sum,{columnId,as})=>sum+(as==='category'?columns.get(columnId).levels.length+1:1),0);
}
/** Bytes of the largest full table this job could make. Real tables are usually smaller. */
export const tableBytes=(config,projection)=>projection.rowCount*mostColumns(config,projection)*8;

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
