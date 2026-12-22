import {betaQuantile} from './probability-distributions.mjs';
import {candidateQuantile} from './distribution-fit-candidates.mjs';
import {fittedPercentileEnvelope} from './capability-percentile-envelope.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

const cached=new WeakMap();
export function referencePercentiles(model,n){
  const count=Math.min(65,n),points=[];
  for(let i=0;i<count;i++){
    const rank=Math.round(i*(n-1)/Math.max(1,count-1));
    const probability=(rank+.5)/n;
    const lo=candidateQuantile(model,betaQuantile(rank+1,n-rank,.025));
    const hi=candidateQuantile(model,betaQuantile(rank+1,n-rank,.975));
    if(Number.isFinite(lo)&&Number.isFinite(hi))points.push({probability,lo,hi});
  }
  return points;
}

export function createPercentileBandQueue(data,onUpdate){
  let results=cached.get(data);
  if(!results){results=new Map();cached.set(data,results);}
  const pending=new Map(),waiters=[];
  const settle=()=>{for(const resolve of waiters.splice(0))resolve();};
  let running=false,disposed=false;
  async function work(){
    if(running||disposed)return;
    running=true;
    let last=performance.now();
    const checkpoint=async()=>{
      if(performance.now()-last>12){await yieldToEventLoop();last=performance.now();}
      if(disposed)throw new DOMException('Closed probability plot','AbortError');
    };
    while(!disposed&&pending.size){
      const [key,{group,model}]=pending.entries().next().value;
      try{
        // Rebuild full values only when display points account for every observation.
        const values=group.exportValues??Float64Array.from(group.points.flatMap(([x,,n])=>Array(n).fill(x)));
        const output=values.length===group.n?
          await fittedPercentileEnvelope(model,values,values.map((_,i)=>i+1),checkpoint):
          {reason:'Full observations are required for fitted percentile intervals.'};
        if(!disposed)results.set(key,output);
      }catch(error){
        if(error.name!=='AbortError'&&!disposed)results.set(key,{reason:'The percentile confidence band could not be calculated.'});
      }
      pending.delete(key);
      if(!disposed)onUpdate();
    }
    running=false;
    settle();
  }
  return {
    beginDraw(){pending.clear();},
    get(group,model){
      if(model.historical)return {reason:'All fit parameters are fixed.'};
      if(group.n>Math.floor(2_000_000/399))return {reason:'The sample exceeds the fitted-percentile resampling budget.'};
      const key=JSON.stringify([group.key,model.id]);
      if(results.has(key))return results.get(key);
      pending.set(key,{group,model});
      queueMicrotask(work);
      return null;
    },
    whenIdle(){return running||pending.size?new Promise(resolve=>waiters.push(resolve)):Promise.resolve();},
    dispose(){disposed=true;pending.clear();settle();},
  };
}
