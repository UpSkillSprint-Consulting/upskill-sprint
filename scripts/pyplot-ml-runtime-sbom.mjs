// Writes the software inventory (SBOM, CycloneDX 1.6) of the ML runtime, from the pinned files themselves.
//   node scripts/pyplot-ml-runtime-sbom.mjs [--out FILE]     set PYPLOT_ML_ASSET_SOURCE to a folder with the files to skip the download
// It lists a part only if there is evidence for it in a file: package details, a licence text, a folder of copied code or a text inside
// compiled code. The packages do not name everything that was compiled into them, so the inventory says it is incomplete.
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {ASSETS_HASH,CORE,LOADER,PACKAGES,RUNTIME_VERSION,UPSTREAM,WHEELS} from '../pyplot/core/ml/runtime/asset-list.mjs';
import {readSources,startBuildPython} from './build-pyplot-ml-runtime.mjs';

/** Parts to look for: name, licence, where, and the text that proves it is there. */
const MARKS=[
 ['zlib','Zlib','pyodide.asm.wasm','deflate 1\\.[0-9.]+ Copyright'],['SQLite','blessing','pyodide.asm.wasm','sqlite3_|SQLite format 3'],['bzip2','bzip2-1.0.6','pyodide.asm.wasm','bzip2/libbzip2'],
 ['HACL*','Apache-2.0 OR MIT','pyodide.asm.wasm','_hacl/Hacl_'],['compiler-rt','Apache-2.0 WITH LLVM-exception OR MIT','pyodide.asm.wasm','lib/compiler-rt/'],['libc++abi','Apache-2.0 WITH LLVM-exception OR MIT','pyodide.asm.wasm','lib/libcxxabi/'],
 ['Expat','MIT','pyodide.asm.wasm','XML_ERROR_|not well-formed \\(invalid token\\)'],['liblzma','0BSD','pyodide.asm.wasm','lzma_|LZMA'],
 ['OpenBLAS','BSD-3-Clause','scipy-*','OpenBLAS'],['LAPACK','BSD-3-Clause','scipy-*','DGESV|dgesv_'],['ARPACK-NG','BSD-3-Clause','scipy-*','dsaupd|dnaupd'],['SuperLU','BSD-3-Clause','scipy-*','SuperLU|superlu'],['HiGHS','MIT','scipy-*','HiGHS'],['Qhull','Qhull','scipy-*','qhull|QH[0-9]{4}'],['Boost.Math','BSL-1.0','scipy-*','boost::math'],['PROPACK','BSD-3-Clause','scipy-*','propack'],
 ['LIBSVM','BSD-3-Clause','scikit_learn-*','libsvm'],['LIBLINEAR','BSD-3-Clause','scikit_learn-*','liblinear']
];
const READ=`
import fnmatch, hashlib, json, re, zipfile
from email.parser import Parser
def look(paths, marks):
    found = {}
    for path in paths:
        name = path.rsplit('/', 1)[-1]
        whole = open(path, 'rb').read()
        item = {'licences': [], 'copied': [], 'parts': []}
        blobs = {name: whole}
        if name.endswith('.whl'):
            archive = zipfile.ZipFile(path)
            blobs = {n: archive.read(n) for n in archive.namelist() if n.endswith(('.so', '.py'))}
            info = Parser().parsestr(archive.read(next(n for n in archive.namelist() if n.endswith('.dist-info/METADATA'))).decode())
            item['licence'] = info['License-Expression'] or ''
            for n in sorted(archive.namelist()):
                if re.search(r'\\.dist-info/.*(licen[cs]e|copying|notice)', n, re.I) and not n.endswith('/'):
                    item['licences'].append({'file': n, 'sha256': hashlib.sha256(archive.read(n)).hexdigest()})
            item['copied'] = sorted({m[1] for n in archive.namelist() if (m := re.search(r'/(?:externals|_vendored|vendored|extern)/([A-Za-z][\\w-]*)/', n))})
        for title, licence, where, mark in marks:
            if fnmatch.fnmatch(name, where):
                hits = sorted(n for n, data in blobs.items() if re.search(mark.encode(), data) and (n.endswith(('.so', '.wasm'))))
                if hits:
                    item['parts'].append({'name': title, 'licence': licence, 'file': hits[0]})
        found[name] = item
    return json.dumps(found)
`;
export async function makeInventory({source=process.env.PYPLOT_ML_ASSET_SOURCE}={}){
 const files=await readSources(source),python=await startBuildPython(files);
 for(const [file,data] of files)python.FS.writeFile('/tmp/'+file,new Uint8Array(data));
 python.runPython(READ);
 const found=JSON.parse(python.globals.get('look')(python.toPy([...files.keys()].map(file=>'/tmp/'+file)),python.toPy(MARKS)));
 const hashes=item=>[{alg:'SHA-256',content:item.sha256}],licence=text=>[/ (?:AND|OR|WITH) /.test(text)?{expression:text}:{license:text==='Qhull'?{name:text}:{id:text}}];
 const inside=(file,parent)=>[...found[file].parts.map(({name,licence:own,file:where})=>({type:'library','bom-ref':`${parent}/${name}`,name,licenses:licence(own),evidence:{occurrences:[{location:where}]}})),
  ...found[file].copied.map(name=>({type:'library','bom-ref':`${parent}/copied/${name}`,name,description:'Copied source code. Its licence is in the parent package or in its own files.'}))];
 const parts=WHEELS.map(item=>{
  const [,name,version]=/^(.+?)-([^-]+)-/.exec(item.file),title=name==='scikit_learn'?'scikit-learn':name,own=found[item.file];
  if(PACKAGES[title]!==version)throw Error(`${title} is not the listed version`);
  return {type:'library','bom-ref':title,name:title,version,purl:`pkg:pypi/${title}@${version}`,hashes:hashes(item),licenses:licence(own.licence||item.license),externalReferences:[{type:'distribution',url:UPSTREAM+item.file}],
   properties:own.licences.map(text=>({name:'licence-file',value:`${text.file} sha256:${text.sha256}`})),components:inside(item.file,title)};
 });
 const main=CORE.find(item=>item.file==='pyodide.asm.wasm');
 const pyodide={type:'framework','bom-ref':'pyodide',name:'Pyodide',version:RUNTIME_VERSION,purl:`pkg:npm/pyodide@${RUNTIME_VERSION}`,licenses:licence('MPL-2.0'),externalReferences:[{type:'source-distribution',url:'https://github.com/pyodide/pyodide'}],
  properties:[LOADER,...CORE].map(item=>({name:'file',value:`${item.file} sha256:${item.sha256}`})),components:[{type:'platform','bom-ref':'pyodide/cpython',name:'CPython',version:PACKAGES.python,licenses:licence('PSF-2.0')},...inside(main.file,'pyodide')]};
 const components=[pyodide,...parts];
 return {bomFormat:'CycloneDX',specVersion:'1.6',version:1,metadata:{component:{type:'application','bom-ref':'pyplot-ml-runtime',name:'pyplot-ml-runtime',version:`${RUNTIME_VERSION}-${ASSETS_HASH.slice(0,16)}`}},components,
  dependencies:[{ref:'pyplot-ml-runtime',dependsOn:components.map(item=>item['bom-ref'])}],compositions:[{aggregate:'incomplete',assemblies:components.map(item=>item['bom-ref'])}]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const at=process.argv.indexOf('--out'),text=JSON.stringify(await makeInventory(),null,1)+'\n';
 if(at>0)await writeFile(process.argv[at+1],text);else process.stdout.write(text);
}
