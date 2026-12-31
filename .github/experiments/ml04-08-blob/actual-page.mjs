// No inline or evaluated scripts: the worker gets the CSP sent with its own file.
const params=new URL(location.href).searchParams;
const root=document.getElementById('result');
const worker=new Worker('/pyplot/core/ml/runtime/poc-worker.mjs?'+params.toString(),{type:'module'});
worker.onmessage=({data})=>{
 if(data?.note==='progress')document.getElementById('progress').textContent=JSON.stringify(data);
 if(data?.final){
  root.textContent=JSON.stringify(data);
  worker.terminate();
 }
};
worker.onerror=e=>{
 root.textContent=JSON.stringify({final:true,status:'WORKER_ERROR',detail:e.message});
 worker.terminate();
};
worker.postMessage('start');
