const params=new URL(location.href).searchParams;
const token=params.get('token'), mode=params.get('mode');
const experimental=mode!=='baseline';
let stage='module', progress=[], runtime;
const report=(message)=>postMessage(message);
self.onmessage=async ({data})=>{
 if(data!=='start')return;
 try {
  const {startPython}=await import(experimental?'/pyplot/core/ml/runtime/poc-verified-runtime.mjs':'/pyplot/core/ml/runtime/python-runtime.mjs');
  stage='startup';
  const t0=performance.now();
  runtime=await startPython({folder:'/assets/'+token+'/',onFile:(done,total)=>{
   progress.push({done,total});report({note:'progress',done,total});
  }});
  const startupMs=performance.now()-t0;
  stage='fit';
  const t1=performance.now();
  // Two deterministic fits using real scikit-learn in the exact pinned runtime.
  const fit = (slope,intercept)=>JSON.parse(runtime.python.runPython(`
import json, sys, numpy as np, scipy, sklearn, joblib, threadpoolctl
from sklearn.linear_model import LinearRegression
from sklearn.metrics import r2_score
x = np.arange(6, dtype=float).reshape(-1, 1)
y = ${slope} * x.ravel() + ${intercept}
model = LinearRegression().fit(x, y)
predictions = model.predict(np.array([[6.0], [7.0]]))
json.dumps({
 'versions': {'python': sys.version.split()[0], 'numpy': np.__version__, 'scipy': scipy.__version__,
 'scikit-learn': sklearn.__version__, 'joblib': joblib.__version__, 'threadpoolctl': threadpoolctl.__version__},
 'coefficient': float(model.coef_[0]), 'intercept': float(model.intercept_),
 'predictions': predictions.tolist(), 'r2': float(r2_score(y, model.predict(x)))
})
`));
  const fits=[fit(2,3),fit(-4,10)];
  const fitMs=performance.now()-t1;
  stage='network-check';
  let blocked=false;
  try {await fetch('/blocked-probe/'+token);}
  catch(error){blocked=String(error.message).includes('Network access is closed');}
  const globalsBlocked=['XMLHttpRequest','WebSocket','Worker','indexedDB','caches'].every(name=>typeof globalThis[name]==='undefined');
  report({final:true,status:'OK',stage,startupMs,fitMs,fits,heapBytes:runtime.heapBytes,blocked,globalsBlocked,secure:isSecureContext,marker:globalThis.__pocUnverified===true,progress});
 } catch(error) {
  report({final:true,status:'ERROR',stage,code:error?.code??null,detail:String(error?.message??error),name:error?.name??null,marker:globalThis.__pocUnverified===true,secure:isSecureContext,progress});
 }
};
