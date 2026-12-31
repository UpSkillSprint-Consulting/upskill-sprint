// The test worker with faults that a test can ask for by the name of the analysis. It shows what happens when things go wrong.
import {serveRuntime} from '/pyplot/core/ml/runtime/worker-host.mjs';
import {ridgeEngine} from './ridge-engine.mjs';

const note=(step,values)=>({...step,warnings:Object.entries(values).map(([code,message])=>({code,message:String(message)}))});
const faults={
 /** One fit that never ends, after the first combination is finished. */
 async *stall(steps,python){for await(const step of steps){yield step;if(step.stage==='folds'&&step.done===4)python.runPython('while True: pass');}},
 /** Never gets as far as the first message about its work. */
 async *early(steps,python){python.runPython('while True: pass');yield* steps;},
 /** One long fit in compiled code that does end, like a large support vector machine. */
 async *long(steps,python){for await(const step of steps){yield step;if(step.stage==='folds'&&step.done===4)python.runPython('import numpy as np\nnp.linalg.svd(np.random.default_rng(1).normal(size=(1400, 1400)))');}},
 /** Every fit takes 400 ms longer. */
 async *slow(steps){for await(const step of steps){const end=performance.now()+400;while(performance.now()<end);yield step;}},
 /** Really uses up the memory that the browser gives Python. */
 async *memory(steps,python){
  for await(const step of steps){
   if(step.stage!=='folds'||step.done!==5){yield step;continue;}
   const megabytes=python.runPython('import numpy as np\nheld = []\ntry:\n    while True: held.append(np.ones(4 * 1024 * 1024))\nexcept MemoryError: pass\nlen(held) * 32');
   yield note(step,{megabytes});python.runPython('while True: held.append(np.ones(4 * 1024 * 1024))');
  }
 },
 async *crash(steps){for await(const step of steps){yield step;if(step.stage==='folds'&&step.done===4){setTimeout(()=>{throw Error('A fault outside any job');},0);await new Promise(resolve=>setTimeout(resolve,5000));}}},
 /** What Python can still reach once the runtime has started. */
 async *network(steps,python){
  const outside=new URL('/__outside',location.href).href,answers={};
  const attempt=async(name,action)=>{try{await action();answers[name]='reached';}catch(error){answers[name]='blocked: '+String(error.message).trim().split('\n').at(-1).slice(0,120);}};
  await attempt('javascript-fetch',()=>fetch(outside));
  await attempt('python-fetch',()=>python.runPythonAsync(`from js import fetch\nawait fetch(${JSON.stringify(outside)})`));
  await attempt('python-pyodide-http',()=>python.runPythonAsync(`from pyodide.http import pyfetch\nawait pyfetch(${JSON.stringify(outside)})`));
  await attempt('python-urllib',()=>python.runPythonAsync(`import urllib.request\nurllib.request.urlopen(${JSON.stringify(outside)}, timeout=2)`));
  await attempt('python-install',()=>python.loadPackage('six').then(()=>{if(!python.loadedPackages.six)throw Error('not loaded');}));
  await attempt('xml-http-request',()=>new XMLHttpRequest());await attempt('web-socket',()=>new WebSocket('ws://127.0.0.1:1'));
  await attempt('new-worker',()=>new Worker(outside));await attempt('stored-data',()=>indexedDB.open('x'));
  let first=true;for await(const step of steps){yield first?note(step,answers):step;first=false;}
 }
};
/** Many equal steps, for a job of more than ten minutes. */
async function *steady(steps,ms){for await(const step of steps){const end=performance.now()+ms;while(performance.now()<end);yield step;}}
const openRun=shared=>{
 const job=ridgeEngine.openRun(shared),fault=shared.request.config.analysisId,steps=job.steps.bind(job),finish=job.finish.bind(job);
 if(fault.startsWith('steady-'))job.steps=()=>steady(steps(),Number(fault.slice(7)));
 if(fault==='slow-finish')job.finish=()=>{const end=performance.now()+800;while(performance.now()<end);return finish();};
 if(Object.hasOwn(faults,fault))job.steps=()=>faults[fault](steps(),shared.runtime.python);
 if(fault==='wrong-values')job.finish=()=>{const result=finish();result.predictions[0].actual[0]+=1;return result;};
 if(fault==='wrong-winner')job.finish=()=>({...finish(),selected:'trial-4'});
 return job;
};
serveRuntime({engine:{...ridgeEngine,openRun}});
