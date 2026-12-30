// Downloads the pinned ML runtime, checks every file, packs the Python packages and writes one folder that never changes.
// Nothing is committed. The site build runs this only when PYPLOT_ML_RUNTIME_BUILD_ENABLED is "true"; otherwise it does nothing.
//   node scripts/build-pyplot-ml-runtime.mjs --out DIR    builds into another site folder, for tests
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {loadPyodide} from '../pyplot/core/ml/runtime/pyodide-loader.mjs';
import {ASSET_FOLDER,BUNDLE,CORE,UPSTREAM,WHEELS} from '../pyplot/core/ml/runtime/asset-list.mjs';

const ROOT=fileURLToPath(new URL('..',import.meta.url));
export function checkFile(item,data){
 if(data.length!==item.bytes)throw Error(`${item.file}: expected ${item.bytes} bytes, received ${data.length}`);
 if(createHash('sha256').update(data).digest('hex')!==item.sha256)throw Error(`${item.file}: the hash does not match the pinned value`);
 return data;
}
/** `source` is a folder that may hold the same files, to save a download. Every file is checked either way. */
async function getFile(item,source){
 const local=source?await readFile(join(source,item.file)).catch(()=>null):null;
 if(local)return checkFile(item,local);
 const response=await fetch(UPSTREAM+item.file);
 if(!response.ok)throw Error(`${item.file}: download failed with status ${response.status}`);
 return checkFile(item,Buffer.from(await response.arrayBuffer()));
}
// Compiled Python saves about 5 seconds on every start and costs 7.6 MB more on the first download.
// Same input, same output: sorted names, one fixed date, and compiled files that Python does not check again.
const PACK=`
import compileall, os, py_compile, shutil, zipfile
def pack(archives, output):
    root = '/tmp/bundle'
    shutil.rmtree(root, ignore_errors=True)
    os.makedirs(root)
    for name in archives:
        zipfile.ZipFile(name).extractall(root)
    for folder, names, files in os.walk(root, topdown=False):
        for name in list(names):
            if name in ('tests', '__pycache__'):
                shutil.rmtree(os.path.join(folder, name), ignore_errors=True)
    compileall.compile_dir(root, quiet=2, stripdir=root, prependdir='/ml', invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)
    entries = sorted(os.path.relpath(os.path.join(f, n), root) for f, _, ns in os.walk(root) for n in ns)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as target:
        for name in entries:
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(os.path.join(root, name), 'rb') as source:
                target.writestr(info, source.read())
    return entries
`;
/** Every pinned file, checked. */
export async function readSources(source){const files=new Map();for(const item of [...CORE,...WHEELS])files.set(item.file,await getFile(item,source));return files;}
/** Python from the pinned files, running in Node. */
export async function startBuildPython(files){
 const folder=await mkdtemp(join(tmpdir(),'pyplot-ml-python-'));
 try{for(const {file} of CORE)await writeFile(join(folder,file),files.get(file));return await loadPyodide({indexURL:folder+'/',env:{PYTHONHASHSEED:'0'}});}finally{await rm(folder,{recursive:true,force:true});}
}
async function packWheels(files){
 const python=await startBuildPython(files),wheels=WHEELS.map(item=>item.file);
 for(const [file,data] of files)if(wheels.includes(file))python.FS.writeFile('/tmp/'+file,new Uint8Array(data));
 python.runPython(PACK);
 const names=python.globals.get('pack')(python.toPy(wheels.map(file=>'/tmp/'+file)),'/tmp/out.zip').toJs();
 return {data:Buffer.from(python.FS.readFile('/tmp/out.zip')),names};
}
/** Builds into a temporary folder first, so a failed build leaves nothing behind. */
export async function buildRuntime({site,source=process.env.PYPLOT_ML_ASSET_SOURCE}={}){
 const target=join(site,ASSET_FOLDER);
 try{for(const item of [...CORE,BUNDLE])checkFile(item,await readFile(join(target,item.file)));return {target,built:false};}catch{/* Not built yet, or damaged. */}
 const work=await mkdtemp(join(tmpdir(),'pyplot-ml-runtime-'));
 try{
  const files=await readSources(source);for(const {file} of CORE)await writeFile(join(work,file),files.get(file));
  const {data,names}=await packWheels(files);
  await writeFile(join(work,BUNDLE.file),checkFile(BUNDLE,data));
  await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
  for(const item of [...CORE,BUNDLE]){await writeFile(join(target,item.file+'.part'),await readFile(join(work,item.file)));await rename(join(target,item.file+'.part'),join(target,item.file));}
  return {target,built:true,licences:names.filter(name=>/\.dist-info\/.*(?:licen[cs]e|copying|notice)/i.test(name))};
 }finally{await rm(work,{recursive:true,force:true});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const at=process.argv.indexOf('--out'),site=at>0?process.argv[at+1]:null;
 if(!site&&process.env.PYPLOT_ML_RUNTIME_BUILD_ENABLED!=='true')console.log('ML runtime: switched off, nothing built.');
 else{
  const {target,built,licences}=await buildRuntime({site:site??join(ROOT,'public-site')});
  console.log(`ML runtime: ${built?'built and checked':'already built'} in ${target}`);
  if(licences)console.log('Licence files inside the bundle:\n '+licences.join('\n '));
 }
}
