// Compare failing test identities, not just aggregate counts. Run in CI after
// installing each tree's own lockfile. No production credentials required.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
function read(path){
 const text=readFileSync(path,'utf8'),tests=new Map();
 // Node spec reporter emits hierarchical failures. TAP reports nested tests
 // with repeated names, so retain file-level location and failure multiplicity.
 // JSON event stream emitted by the custom reporter is authoritative.
 for(const line of text.split('\n').filter(Boolean)){
  const event=JSON.parse(line);
  if(event.type!=='test:fail')continue;
  const d=event.data;
  if(d.details?.error?.failureType==='subtestsFailed')continue;
  const key=JSON.stringify([d.file?.replace(/^.*?\/tests\//,'tests/')??'',d.name]);
  tests.set(key,(tests.get(key)??0)+1);
 }
 return tests;
}
const [baseFile,candidateFile,outFile]=process.argv.slice(2);
assert.ok(baseFile&&candidateFile&&outFile,'Provide baseline, candidate, output paths');
const base=read(baseFile),candidate=read(candidateFile);
const added=[],resolved=[];
for(const [key,n] of candidate){const delta=n-(base.get(key)??0);if(delta>0)added.push({test:JSON.parse(key),count:delta});}
for(const [key,n] of base){const delta=n-(candidate.get(key)??0);if(delta>0)resolved.push({test:JSON.parse(key),count:delta});}
const report={baselineFailures:[...base.values()].reduce((a,b)=>a+b,0),candidateFailures:[...candidate.values()].reduce((a,b)=>a+b,0),added,resolved};
writeFileSync(outFile,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
if(added.length)process.exitCode=1;
