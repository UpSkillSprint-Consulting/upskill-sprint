// Changes only the point where the verified executable module enters the runtime.
// All other production initializer code, including closeNetwork and limitMemory, is kept verbatim.
export function deriveCandidate(source) {
  const oldCall = " const createPyodideModule=await loadMain(base,CORE.find(item=>item.file==='pyodide.asm.mjs'),{fetchFile,load});";
  const newCall = " const mainItem=CORE.find(item=>item.file==='pyodide.asm.mjs');\n const createPyodideModule=await importCheckedMain(files.get(base+mainItem.file),mainItem,load);";
  const start = source.indexOf('/** Pyodide\'s main file is one function');
  const stop = source.indexOf('/**\n * `sources` are this project\'s own Python files',start);
  if (start < 0 || stop <= start || source.split(oldCall).length !== 2) {
    throw new Error('Pinned production initializer shape changed; refuse to guess at replacement');
  }
  const candidateMain = `/** Experimental: execute the exact immutable bytes that were verified, never fetch executable code again. */
async function importCheckedMain(data,item,load) {
 const blob=new Blob([data],{type:'text/javascript'});
 if(blob.size!==item.bytes||await digest(await blob.arrayBuffer())!==item.sha256)
  throw new RuntimeFault('ASSET_INVALID','Verified executable bytes do not match the pinned manifest');
 const objectURL=URL.createObjectURL(blob);
 try {
  let loaded;
  try {loaded=await load(objectURL);}
  catch(error){throw new RuntimeFault('RUNTIME_UNAVAILABLE','Verified Blob module import failed: '+String(error?.message??error));}
  if(Object.keys(loaded).join()!=='default'||typeof loaded.default!=='function')
   throw new RuntimeFault('ASSET_INVALID','Unexpected verified module exports');
  return loaded.default;
 } finally {URL.revokeObjectURL(objectURL);}
}
`;
  return (source.slice(0,start)+candidateMain+source.slice(stop))
    .replace(oldCall,newCall);
}
