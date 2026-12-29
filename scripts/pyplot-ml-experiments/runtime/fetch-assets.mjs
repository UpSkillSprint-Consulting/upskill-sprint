// Fetches the pinned runtime files into .assets/ and checks every hash. Nothing here is published.
import {createHash} from 'node:crypto';
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const ASSETS=fileURLToPath(new URL('./.assets/',import.meta.url));
export const readLock=async()=>JSON.parse(await readFile(new URL('./assets.lock.json',import.meta.url),'utf8'));
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

export function verifyAsset(asset,bytes){
 if(bytes.length!==asset.bytes)throw Error(asset.file+': expected '+asset.bytes+' bytes, received '+bytes.length);
 if(sha256(bytes)!==asset.sha256)throw Error(asset.file+': hash does not match the lock file');
 return bytes;
}
async function download(asset){
 const response=await fetch(asset.url);
 if(!response.ok)throw Error(asset.file+': download failed with status '+response.status);
 return Buffer.from(await response.arrayBuffer());
}
/** `source` reads files from a local copy of the same release instead of the network. Hashes are checked either way. */
export async function fetchAssets({target=ASSETS,source=process.env.PYPLOT_ML_ASSET_SOURCE,lock}={}){
 const {assets}=lock??await readLock();
 await mkdir(target,{recursive:true});
 for(const asset of assets){
  const path=join(target,asset.file);
  try{verifyAsset(asset,await readFile(path));continue;}catch{}
  const local=source?await readFile(join(source,asset.file)).catch(()=>null):null;
  const bytes=verifyAsset(asset,local??await download(asset));
  await writeFile(path+'.part',bytes);
  await rename(path+'.part',path);
 }
 return target;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 await fetchAssets();
 console.log('Runtime assets verified in '+ASSETS);
}
