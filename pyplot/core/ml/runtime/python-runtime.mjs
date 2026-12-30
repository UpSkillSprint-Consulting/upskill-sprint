// Starts Python inside the ML worker, from checked files only, and then closes the network.
import {ASSET_FOLDER,BUNDLE,CORE,PACKAGES} from './asset-list.mjs';

export class RuntimeFault extends Error{
 constructor(code,message){super(message);this.name='RuntimeFault';this.code=code;}
}
const hex=buffer=>[...new Uint8Array(buffer)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
/** Fetches one file and checks its size and hash. A damaged copy in the browser's cache is fetched once more. */
async function checkedFile(fetchFile,url,{file,bytes,sha256}){
 for(const cache of ['default','reload']){
  let response;
  try{response=await fetchFile(url,{cache,credentials:'omit',redirect:'error'});}catch{response=null;}
  if(!response?.ok)throw new RuntimeFault('RUNTIME_UNAVAILABLE',`A runtime file could not be loaded: ${file}`);
  const data=await response.arrayBuffer();
  if((bytes===undefined||data.byteLength===bytes)&&hex(await crypto.subtle.digest('SHA-256',data))===sha256)return data;
 }
 throw new RuntimeFault('ASSET_INVALID',`A runtime file failed its check: ${file}`);
}
const NETWORK=['XMLHttpRequest','WebSocket','EventSource','WebTransport','importScripts','Worker','indexedDB','caches','BroadcastChannel'];
/**
 * From here on, `fetch` answers only from the checked files, so what Python loads is what was checked.
 * Everything else that could send or store data is removed. The content policy is the second barrier.
 */
function closeNetwork(scope,files){
 const answer=async input=>{
  const url=new URL(typeof input==='string'?input:input.url??input.href,scope.location.href).href,found=files.get(url);
  if(!found)throw new TypeError('Network access is closed in the ML worker');
  return new Response(found,{status:200,headers:{'Content-Type':url.endsWith('.wasm')?'application/wasm':'application/octet-stream'}});
 };
 const fix=(name,value)=>Object.defineProperty(scope,name,{value,writable:false,configurable:false});
 fix('fetch',answer);
 for(const name of NETWORK)if(name in scope)fix(name,undefined);
}
/**
 * `sources` are this project's own Python files, each with its pinned hash. `onFile(done,total)` reports loading.
 * JavaScript files are checked too, but the browser then loads them itself from the same address. The folder name
 * contains the hash of the set, and the files never change, so both reads give the same file unless the server is replaced in between.
 */
export async function startPython({sources=[],folder=ASSET_FOLDER,scope=globalThis,onFile=()=>{}}){
 const base=new URL(folder,scope.location.href).href,files=new Map(),total=CORE.length+sources.length+2,fetchFile=scope.fetch.bind(scope);
 let done=0;const loaded=()=>onFile(++done,total);
 const read=async(url,item)=>{const data=await checkedFile(fetchFile,url,item);loaded();return data;};
 const [bundle,own]=await Promise.all([
  read(base+BUNDLE.file,BUNDLE),
  Promise.all(sources.map(item=>read(new URL(item.url,scope.location.href).href,item))),
  ...CORE.map(async item=>{files.set(base+item.file,await read(base+item.file,item));})
 ]);
 const {loadPyodide}=await import(base+'pyodide.mjs');
 closeNetwork(scope,files);
 let python;
 try{
  python=await loadPyodide({indexURL:base,env:{PYTHONHASHSEED:'0',HOME:'/home/pyodide'}});
  files.clear();
  python.unpackArchive(new Uint8Array(bundle),'zip',{extractDir:'/ml'});
  python.runPython("import sys; sys.path.insert(0, '/ml')");
  sources.forEach((item,index)=>python.FS.writeFile('/ml/'+item.file,new Uint8Array(own[index])));
  const found=JSON.parse(python.runPython(`import json, sys, joblib, numpy, scipy, sklearn, threadpoolctl
json.dumps({'python': sys.version.split()[0], 'numpy': numpy.__version__, 'scipy': scipy.__version__,
            'scikit-learn': sklearn.__version__, 'joblib': joblib.__version__, 'threadpoolctl': threadpoolctl.__version__})`));
  for(const [name,version] of Object.entries(PACKAGES))if(found[name]!==version)throw new RuntimeFault('ASSET_INVALID',`${name} is version ${found[name]}, not ${version}`);
 }catch(error){
  throw error instanceof RuntimeFault?error:new RuntimeFault('RUNTIME_UNAVAILABLE','Python could not start: '+String(error?.message??error).trim().split('\n').at(-1).slice(0,300));
 }
 loaded();
 return Object.freeze({python,get heapBytes(){return python._module.HEAPU8.length;}});
}
