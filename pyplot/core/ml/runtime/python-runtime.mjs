// Starts Python inside the ML worker, from checked files only, and then closes the network.
import {ASSET_FOLDER,BUNDLE,CORE,PACKAGES} from './asset-list.mjs';
import {BUDGETS} from './budgets.mjs';
import {loadPyodide} from './pyodide-loader.mjs';

export class RuntimeFault extends Error{
 constructor(code,message){super(message);this.name='RuntimeFault';this.code=code;}
}
const hex=buffer=>[...new Uint8Array(buffer)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
/** Read now, before any other file runs. */
const sourceOf=Function.prototype.toString,digest=async data=>hex(await crypto.subtle.digest('SHA-256',data));
/** Fetches one file and checks its size and hash. A damaged copy in the browser's cache is fetched once more. */
async function checkedFile(fetchFile,url,{file,bytes,sha256}){
 for(const cache of ['default','reload']){
  let response;
  try{response=await fetchFile(url,{cache,credentials:'same-origin',redirect:'error'});}catch{response=null;}
  if(!response?.ok)throw new RuntimeFault('RUNTIME_UNAVAILABLE',`A runtime file could not be loaded: ${file}`);
  const data=await response.arrayBuffer();
  if((bytes===undefined||data.byteLength===bytes)&&await digest(data)===sha256)return data;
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
 * The browser allows Python 4 GB. This lowers it: past `limit`, growing fails, and Python reports that it is out of memory.
 * Python grows its memory only through this one browser function.
 */
export function limitMemory(limit,Memory=WebAssembly.Memory){
 const grow=Memory.prototype.grow;
 Object.defineProperty(Memory.prototype,'grow',{writable:false,configurable:false,value(pages){
  if(this.buffer.byteLength+pages*65536>limit)throw new RangeError('The memory limit for ML jobs was reached');
  return Reflect.apply(grow,this,[pages]);
 }});
}
/** Pyodide's main file is one function and this line, so the text of the loaded function shows what will run. */
const EXPORT_LINE='export default _createPyodideModule;\n';
/**
 * Loads Pyodide's main file. A browser can only run it from its address, not from the checked copy, so three things guard it:
 * the file may be cached for good, so the browser uses the copy it checked; the text of the loaded function is checked before
 * it is called; and the address is read once more. Code outside that function, sent only for the middle read, would not be noticed.
 */
export async function loadMain(base,item,{fetchFile,load}){
 const loaded=await load(base+item.file),wrong=()=>{throw new RuntimeFault('ASSET_INVALID',`A runtime file changed while it was loading: ${item.file}`);};
 const text=typeof loaded.default==='function'?Reflect.apply(sourceOf,loaded.default,[])+EXPORT_LINE:'';
 if(Object.keys(loaded).join()!=='default'||await digest(new TextEncoder().encode(text))!==item.sha256)wrong();
 const again=await fetchFile(base+item.file,{credentials:'same-origin',redirect:'error'}).then(response=>response.ok?response.arrayBuffer():null,()=>null);
 if(!again||await digest(again)!==item.sha256)wrong();
 return loaded.default;
}
/**
 * `sources` are this project's own Python files, each with its pinned hash. `onFile(done,total)` reports loading.
 * WebAssembly, the standard library and the packages are used straight from the checked copies.
 */
export async function startPython({sources=[],folder=ASSET_FOLDER,scope=globalThis,heapBytes=BUDGETS.heapBytes,onFile=()=>{},load=url=>import(url)}){
 const base=new URL(folder,scope.location.href).href,files=new Map(),total=CORE.length+sources.length+2,fetchFile=scope.fetch.bind(scope);
 let done=0;const loaded=()=>onFile(++done,total);
 const read=async(url,item)=>{const data=await checkedFile(fetchFile,url,item);loaded();return data;};
 const [bundle,own]=await Promise.all([
  read(base+BUNDLE.file,BUNDLE),
  Promise.all(sources.map(item=>read(new URL(item.url,scope.location.href).href,item))),
  ...CORE.map(async item=>{files.set(base+item.file,await read(base+item.file,item));})
 ]);
 const createPyodideModule=await loadMain(base,CORE.find(item=>item.file==='pyodide.asm.mjs'),{fetchFile,load});
 closeNetwork(scope,files);limitMemory(heapBytes);
 let python;
 try{
  python=await loadPyodide({indexURL:base,createPyodideModule,env:{PYTHONHASHSEED:'0',HOME:'/home/pyodide'}});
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
