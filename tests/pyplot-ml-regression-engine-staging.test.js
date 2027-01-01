import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {stagePublicSite} from '../scripts/stage-public-site.mjs';

const SWITCH='PYPLOT_ML_RUNTIME_BUILD_ENABLED',ENGINE='pyplot/core/ml/slices/some-package/engine/';
const FILES=[ENGINE+'some_engine.py',ENGINE+'engine.mjs','pyplot/core/ml/contracts/base.mjs','pyplot/index.html','pyplot/core/other.py','assets/example.py'];
/** Stages a small site of its own with the switch set to `value`, and gives the files that would be published. */
async function published(value){
 const folder=await mkdtemp(join(tmpdir(),'pyplot-ml-staging-')),before=process.env[SWITCH];
 try{
  for(const file of FILES){await mkdir(dirname(join(folder,'source',file)),{recursive:true});await writeFile(join(folder,'source',file),'x');}
  if(value===undefined)delete process.env[SWITCH];else process.env[SWITCH]=value;
  await stagePublicSite(join(folder,'source'),join(folder,'site'));
  const found=await readdir(join(folder,'site'),{recursive:true});return FILES.filter(file=>found.includes(file));
 }finally{
  if(before===undefined)delete process.env[SWITCH];else process.env[SWITCH]=before;
  await rm(folder,{recursive:true,force:true});
 }
}
test('Python of ML Studio is published only together with the ML runtime, and nothing else changes',async()=>{
 const rest=FILES.filter(file=>file!==ENGINE+'some_engine.py');
 for(const value of [undefined,'','false','TRUE','1'])assert.deepEqual(await published(value),rest,String(value));
 assert.deepEqual(await published('true'),FILES);
});
