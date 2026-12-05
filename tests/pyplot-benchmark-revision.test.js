const {test}=require('node:test');
const assert=require('node:assert/strict');
const modulePromise=import('../scripts/pyplot-benchmark-revision.mjs');
const HEAD='a'.repeat(40),MERGE='b'.repeat(40),BASE='c'.repeat(40);
const git=({head=MERGE,status=''}={})=>args=>{if(args[0]==='rev-parse')return head;if(args[0]==='status')return status;throw Error('unexpected git '+args.join(' '));};

test('B11.6 benchmark records the measured checkout and the pull request head separately',async()=>{
 const {benchmarkRevision}=await modulePromise;
 assert.deepEqual(benchmarkRevision({env:{GITHUB_SHA:MERGE,PYPLOT_PR_HEAD_SHA:HEAD,PYPLOT_PR_BASE_SHA:BASE},git:git()}),{commit:MERGE,pullRequestHead:HEAD,pullRequestBase:BASE,dirty:false});
});
test('B11.6 local benchmark runs are traceable without CI variables and report modified trees',async()=>{
 const {benchmarkRevision}=await modulePromise;
 assert.deepEqual(benchmarkRevision({env:{},git:git({head:HEAD,status:' M pyplot/core/dataset.mjs'})}),{commit:HEAD,pullRequestHead:null,pullRequestBase:null,dirty:true});
});
test('B11.6 malformed or unavailable revision data is recorded as unknown, never invented',async()=>{
 const {benchmarkRevision}=await modulePromise;
 const fail=()=>{throw Error('not a repository');};
 assert.deepEqual(benchmarkRevision({env:{GITHUB_SHA:'main',PYPLOT_PR_HEAD_SHA:'123'},git:fail}),{commit:null,pullRequestHead:null,pullRequestBase:null,dirty:null});
 assert.equal(benchmarkRevision({env:{GITHUB_SHA:MERGE},git:fail}).commit,MERGE);
});
test('B11.6 benchmark scripts use the shared revision record instead of GITHUB_SHA alone',()=>{
 const fs=require('node:fs'),path=require('node:path');
 for(const f of ['benchmark-pyplot-core.mjs','benchmark-pyplot-browser.mjs']){
  const s=fs.readFileSync(path.join(__dirname,'../scripts',f),'utf8');
  assert.match(s,/\.\.\.benchmarkRevision\(\)/);assert.doesNotMatch(s,/commit:process\.env\.GITHUB_SHA/);
 }
});
