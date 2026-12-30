// Packs the pinned wheels into one archive per group with precompiled bytecode, so the browser skips compiling Python.
// The archive is reproducible: sorted names, fixed times, hash-based bytecode that Python does not recheck.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {ASSETS,fetchAssets,readLock,sha256} from './fetch-assets.mjs';

const PACK=`
import compileall, io, os, py_compile, shutil, sys, zipfile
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
    ok = compileall.compile_dir(root, quiet=2, stripdir=root, prependdir='/ml', invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH)
    entries = sorted(os.path.relpath(os.path.join(f, n), root) for f, _, ns in os.walk(root) for n in ns)
    with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as target:
        for name in entries:
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            with open(os.path.join(root, name), 'rb') as source:
                target.writestr(info, source.read())
    return len(entries)
`;
export async function buildBundles(target=ASSETS){
 await fetchAssets({target});
 const {assets,version}=await readLock();
 const {loadPyodide}=await import(pathToFileURL(join(target,'pyodide.mjs')).href);
 const manifest={version,bundles:{}};
 for(const group of ['ml','explain']){
  const py=await loadPyodide({indexURL:target,env:{PYTHONHASHSEED:'0'}});
  const files=assets.filter(asset=>asset.group===group).map(asset=>asset.file);
  for(const file of files)py.FS.writeFile('/tmp/'+file,new Uint8Array(await readFile(join(target,file))));
  py.runPython(PACK);
  const entries=py.runPython(`pack(${JSON.stringify(files.map(file=>'/tmp/'+file))}, '/tmp/out.zip')`);
  const bytes=py.FS.readFile('/tmp/out.zip');
  const file=group+'-'+sha256(bytes).slice(0,16)+'.zip';
  await writeFile(join(target,file),bytes);
  manifest.bundles[group]={file,bytes:bytes.length,sha256:sha256(bytes),entries};
 }
 await writeFile(join(target,'bundles.json'),JSON.stringify(manifest,null,1)+'\n');
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(JSON.stringify(await buildBundles(),null,1));
