// Runs Python in its own worker. It never shares the dataset worker, so stopping it cannot harm a worksheet.
import {probePolicy} from './policy-probes.mjs';
let python=null;
const hex=buffer=>[...new Uint8Array(buffer)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
const fail=(code,message)=>Object.assign(Error(message),{code});

async function asset(base,file,expected){
 const response=await fetch(base+file).catch(()=>null);
 if(!response?.ok)throw fail('ML_ASSET_MISSING','A runtime file could not be loaded: '+file);
 const bytes=await response.arrayBuffer();
 if(hex(await crypto.subtle.digest('SHA-256',bytes))!==expected)throw fail('ML_ASSET_CORRUPT','A runtime file failed its check: '+file);
 return bytes;
}
async function mount(bytes){
 python.unpackArchive(new Uint8Array(bytes),'zip',{extractDir:'/ml'});
}
const heap=()=>python._module.HEAPU8.length;
const actions={
 probe:probePolicy,
 ping:async()=>'pong',
 async init({base,core,bundles}){
  const marks={},start=performance.now(),mark=name=>{marks[name]=Math.round(performance.now()-start);};
  await Promise.all(core.map(item=>asset(base,item.file,item.sha256)));mark('coreVerified');
  const {loadPyodide}=await import(base+'pyodide.mjs');
  python=await loadPyodide({indexURL:base,env:{PYTHONHASHSEED:'0',HOME:'/home/pyodide'}});mark('pythonReady');
  await mount(await asset(base,bundles.ml.file,bundles.ml.sha256));mark('packagesUnpacked');
  python.runPython("import sys; sys.path.insert(0, '/ml')");
  python.FS.writeFile('/ml/spike.py',new Uint8Array(await (await fetch('./spike.py')).arrayBuffer()));
  python.runPython('import spike');mark('ready');
  return {marks,heapBytes:heap(),versions:JSON.parse(python.runPython("import json,sys,numpy,scipy,sklearn\njson.dumps({'python':sys.version.split()[0],'numpy':numpy.__version__,'scipy':scipy.__version__,'sklearn':sklearn.__version__})"))};
 },
 async addExplain({base,bundles}){
  const start=performance.now();
  await mount(await asset(base,bundles.explain.file,bundles.explain.sha256));
  python.runPython('import importlib,shap; importlib.invalidate_caches()');
  return {ms:Math.round(performance.now()-start),heapBytes:heap(),shap:python.runPython('shap.__version__')};
 },
 async call({name,args}){
  python.globals.set('request',JSON.stringify(args));
  const result=JSON.parse(python.runPython(`import json,spike\njson.dumps(spike.${name}(**json.loads(request)))`));
  return {...result,heapBytes:heap()};
 },
 async receive({values,rows,columns}){
  const start=performance.now();
  python.globals.set('incoming',values);
  const result=JSON.parse(python.runPython(`import json,spike\njson.dumps(spike.receive(incoming.to_bytes(), ${rows}, ${columns}))`));
  return {...result,copyMs:performance.now()-start};
 }
};
onmessage=async({data:{id,epoch,action,payload}})=>{
 const reply=(message)=>postMessage({id,epoch,...message});
 reply({started:true});
 try{
  if(!Object.hasOwn(actions,action))throw fail('ML_UNKNOWN_ACTION','Unknown action');
  reply({ok:true,value:await actions[action](payload)});
 }
 catch(error){reply({ok:false,code:error.code??'ML_RUNTIME_ERROR',message:String(error.message).slice(-600)});}
};
