// Shows the error type escaping readZipEntry (native DecompressionStream route) on corrupt deflate data.
// Usage: node native_error_probe.mjs <checkout> <zip>
import {readFileSync} from 'node:fs';import {pathToFileURL} from 'node:url';
const [,,co,zp]=process.argv;const Z=await import(pathToFileURL(co+'/pyplot/core/zip-container.mjs'));
const a=await Z.inspectBoundedZip(new Blob([readFileSync(zp)]),{});
try{await Z.readZipEntry(a,a.entries[0],{onChunk(){}});console.log('completed');}catch(e){console.log(JSON.stringify({ctor:e?.constructor?.name,name:e?.name,code:e?.code,message:e?.message}));}
try{await Z.readZipEntry(a,a.entries[1]??a.entries[0],{onChunk(){}});}catch(e){console.log('after failure:',e.code,e.message);}
