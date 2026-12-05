// Compare terminal test outcomes and failure causes as multisets, not totals.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

function normalize(value){
 return String(value??'').replace(/\\/g,'/').replace(/(?:file:\/\/)?\/[^\s"'<>]*?\/(tests|scripts|pyplot|netlify|node_modules)\//g,'$1/');
}
function fingerprint(error){
 // Retain the message, error type, code and first application stack frame.
 // Strip only checkout prefixes and source line/column offsets from frames.
 // Raw errors remain in the NDJSON evidence for manual review.
 const chain=[];let e=error;
 for(let depth=0;e&&depth<8;depth++,e=e.cause){
  const frame=normalize(e.stack).split('\n').find(s=>/^\s*at\s/.test(s)&&!s.includes('node:internal')&&!s.includes('node:async_hooks'));
  chain.push({type:e.failureType??'',name:e.name??'',code:e.code??'',message:normalize(e.message),frame:frame?.replace(/:\d+:\d+(?=\)?$)/,'')??''});
 }
 const detail=JSON.stringify(chain);
 return {fingerprint:createHash('sha256').update(detail).digest('hex'),detail:chain};
}
function readEvents(events){
 const tests=new Map();let summary=false;
 for(const event of events){
  const d=event.data??{};
  if(event.type==='test:summary'&&d.file===undefined){summary=true;continue;}
  if(!['test:pass','test:fail'].includes(event.type))continue;
  if(d.details?.error?.failureType==='subtestsFailed')continue;
  if(typeof d.name!=='string')throw Error('Missing terminal test name');
  const key=JSON.stringify([normalize(d.file),d.name,d.nesting??0]);
  const list=tests.get(key)??[];
  if(d.skip||d.todo||d.details?.skip||d.details?.todo)list.push({status:'skipped'});
  else if(event.type==='test:fail')list.push({status:'failed',...fingerprint(d.details?.error)});
  else list.push({status:'passed'});
  tests.set(key,list);
 }
 if(!summary||!tests.size)throw Error('Incomplete or empty test event stream');
 return tests;
}
const count=(m,status)=>[...m.values()].flat().filter(x=>x.status===status).length;
export function compareEvents(baseline,candidate){
 const base=readEvents(baseline),next=readEvents(candidate);
 const added=[],resolved=[],changed=[],missing=[],skipped=[],existing=[];
 for(const key of new Set([...base.keys(),...next.keys()])){
  const b=[...(base.get(key)??[])],c=[...(next.get(key)??[])],test=JSON.parse(key);
  // Match identical outcomes first; retain multiplicity for duplicate names.
  for(let i=b.length-1;i>=0;i--){
   const j=c.findIndex(x=>x.status===b[i].status&&x.fingerprint===b[i].fingerprint);
   if(j<0)continue;
   if(b[i].status==='failed')existing.push({test,...b[i]});
   b.splice(i,1);c.splice(j,1);
  }
  const pair=(from,to,output)=>{
   for(let i=b.length-1;i>=0;i--){
    if(!from.includes(b[i].status))continue;
    const j=c.findIndex(x=>to.includes(x.status));if(j<0)continue;
    output.push({test,baseline:b[i],candidate:c[j]});b.splice(i,1);c.splice(j,1);
   }
  };
  pair(['failed'],['failed'],changed);
  pair(['passed','skipped'],['failed'],added);
  pair(['failed'],['passed'],resolved);
  pair(['passed','failed'],['skipped'],skipped);
  pair(['skipped'],['passed'],[]);
  for(const x of b)missing.push({test,baseline:x});
  for(const x of c)if(x.status==='failed')added.push({test,candidate:x});
 }
 return {baselineFailures:count(base,'failed'),candidateFailures:count(next,'failed'),baselineTests:[...base.values()].flat().length,candidateTests:[...next.values()].flat().length,added,resolved,changed,missing,skipped,existing,accepted:!added.length&&!changed.length&&!missing.length&&!skipped.length};
}
function read(path){return readFileSync(path,'utf8').split('\n').filter(Boolean).map(JSON.parse);}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [base,candidate,out]=process.argv.slice(2);assert.ok(base&&candidate&&out,'Provide baseline, candidate, output paths');
 const result=compareEvents(read(base),read(candidate));
 writeFileSync(out,JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({...result,existingCount:result.existing.length,existing:undefined},null,2));
 if(!result.accepted)process.exitCode=1;
}
