import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {checkClaim,checkPull,matches,readClaim} from '../scripts/pyplot-ml-runtime-claims.mjs';
import {loadGovernance} from '../scripts/pyplot-ml-eligibility.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),now=Date.parse('2026-12-30T12:00:00Z');
/** Governance as it is on disk, with ML04 ready to start and ML01 finished, whatever is recorded later. */
const governance=(change=()=>{})=>{const value=structuredClone(loadGovernance()),set=(id,status)=>{value.matrix.nodes.find(node=>node.id===id).status=status;};set('ML00','implemented');set('ML01','implemented');set('ML04','proposed');change(set,value);return value;};
const body=(name='ML04',lease='2026-12-31T06:00:00Z')=>`Text\n\n## Claim\n- **Package:** ${name}. **Holder:** someone\n- **Lease expires:** ${lease}\n`;
const FILE='pyplot/core/ml/runtime/job-lane.mjs',pull=(rest={})=>({number:10,body:body(),files:[FILE],...rest});
const check=(rest,others=[],change)=>checkClaim({pull:pull(rest),others,governance:governance(change),now});
const one=(problems,pattern)=>{assert.equal(problems.length,1,problems.join('\n'));assert.match(problems[0],pattern);};

test('a pull request inside its own package passes',()=>{
 assert.deepEqual(check(),[]);assert.deepEqual(check({files:[FILE,'netlify.toml','.github/workflows/new.yml','tests/pyplot-ml-runtime-lane.test.js']}),[]);
 assert.deepEqual(checkClaim({pull:{number:5,body:null,files:['index.html','pyplot/core/session.mjs']},others:[pull({number:4,files:['index.html']})],governance:governance(),now}),[],'Work outside ML Studio needs no claim');
});
test('ML Studio files need a claim, whoever changes them',()=>{
 for(const file of [FILE,'pyplot/core/ml/contracts/base.mjs','scripts/pyplot-ml-eligibility.mjs','scripts/build-pyplot-ml-runtime.mjs','tests/pyplot-ml-contracts.test.js','tests/fixtures/pyplot-reference/ml/contracts/generate.py','.github/workflows/pyplot-ml-claims.yml','docs/upskillsprint-plotly/ML_STUDIO_OWNER_DECISIONS.md'])one(check({body:'No claim here',files:['index.html',file]}),/claims no package/);
 // Text in a comment or a code block is an example, not a claim.
 for(const text of ['<!--\n'+body()+'-->','```\n'+body()+'```','Package: ML04',''])one(check({body:text}),/claims no package/);
});
test('the matrix on main decides, not the pull request text',()=>{
 one(check({files:[FILE,'pyplot/core/dataset.mjs']}),/dataset\.mjs is not one of ML04's files/);
 one(check({body:body('ML99')}),/not an ML Studio package/);one(check({body:body()+'\n- **Package:** ML06\n'}),/one package/);
 assert.match(check({body:body('ML06')}).join(),/ML06 may not start yet: .*ML-GATE-P9/);
 assert.match(check({body:body('ML01')}).join(),/already recorded as finished/);
 one(check({},[],set=>set('ML01','proposed')),/ML04 may not start yet: ML01/);
});
test('finished work can still be recorded, and only in the record files',()=>{
 assert.deepEqual(check({body:body('ML00'),files:['docs/upskillsprint-plotly/DEPENDENCY_MATRIX.json']}),[]);
 one(check({body:body('ML00'),files:[FILE]}),/not one of ML00's files/);
});
test('a claim needs one end time that has not passed',()=>{
 for(const lease of ['soon','2026-12-31','2026-99-99T00:00Z'])one(check({body:body('ML04',lease)}),/needs one end time/);
 one(check({body:'- **Package:** ML04'}),/needs one end time/);one(check({body:body()+'- **Lease expires:** 2027-01-31T06:00:00Z\n'}),/needs one end time/);
 one(check({body:body('ML04','2026-12-30T12:00:00Z')}),/claim ended/);
});
test('two open pull requests cannot change the same file, and the first one keeps it',()=>{
 const first=pull({number:9,files:['x.js',FILE]}),later=pull({number:11});
 one(check({},[first]),/#9 was opened first and also changes pyplot\/core\/ml\/runtime\/job-lane\.mjs/);
 // Never both ways round, so neither blocks the other for good.
 assert.deepEqual(check({},[later]),[]);assert.deepEqual(check({},[pull({number:9,files:['other.js']})]),[]);
 // Work outside ML Studio reserves its files too.
 one(check({files:['netlify.toml']},[{number:3,body:'',files:['netlify.toml']}]),/#3 was opened first/);
});
test('file patterns stay inside their folder unless they say otherwise',()=>{
 for(const [pattern,path,expected] of [['a/**','a/b/c.js',true],['a/**','ab/c.js',false],['a/*.js','a/b.js',true],['a/*.js','a/b/c.js',false],['a.js','aXjs',false],['tests/x*.test.js','tests/x-1.test.js',true],['.github/workflows/**','.github/workflows/a.yml',true],['netlify.toml','x/netlify.toml',false]])assert.equal(matches(pattern,path),expected,pattern+' '+path);
 assert.deepEqual(readClaim('- **Package:** ML01. **Holder:** x\n* **Lease expires:** 2027-01-01T05:00:00Z'),{packages:['ML01'],leases:['2027-01-01T05:00:00Z']});
});
test('if GitHub cannot be read, the claim is refused',()=>{
 const both={GITHUB_TOKEN:'x',GITHUB_REPOSITORY:'x/y'};
 for(const [args,env,why] of [[['--pr','1'],{GITHUB_TOKEN:'x'},/Use --pr/],[['--pr','1'],{GITHUB_REPOSITORY:'x/y'},/Use --pr/],[['1'],both,/Use --pr/],[['--pr','x'],both,/Use --pr/]]){const {status,stderr}=spawnSync(process.execPath,['scripts/pyplot-ml-runtime-claims.mjs',...args],{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH,...env}});assert.equal(status,2);assert.match(stderr,/could not be checked, so it is refused/);assert.match(stderr,why);}
});
test('the file lists come from GitHub in full, or not at all',async()=>{
 const files=Array.from({length:150},(_,index)=>({filename:`pyplot/core/ml/runtime/f${index}.mjs`,...(index===149?{previous_filename:'pyplot/core/dataset.mjs'}:{})}));
 const pages={10:{changed_files:150,body:body(),files},9:{changed_files:1,body:'',files:[{filename:'other.js'}]}};
 const get=(change={})=>async path=>{const [,number,list]=/^pulls\/(\d+)(\/files)?/.exec(path)??[],page=Number(/[?&]page=(\d+)/.exec(path)?.[1]??1);if(change[path.split('?')[0]])return change[path.split('?')[0]];
  if(!number)return {ok:true,status:200,data:[{number:9},{number:10}]};return {ok:true,status:200,data:list?pages[number].files.slice((page-1)*100,page*100):pages[number]};};
 const options={governance:governance(),now},{pull:found,others,problems}=await checkPull(10,{...options,get:get()});
 assert.equal(found.files.length,151);assert.deepEqual(others.map(item=>[item.number,item.files]),[[9,['other.js']]]);
 one(problems,/dataset\.mjs is not one of/);
 for(const [path,answer] of [['pulls/10',{ok:false,status:404,data:{changed_files:150,body:body()}}],['pulls/9/files',{ok:false,status:500,data:[]}],['pulls',{ok:true,status:200,data:{message:'rate limit'}}],['pulls/9',{ok:true,status:200,data:{changed_files:2,body:''}}]])await assert.rejects(checkPull(10,{...options,get:get({[path]:answer})}),path==='pulls/9'?/not complete/:/GitHub answered/,path);
});
test('the workflow takes its rules from main and can only read',async()=>{
 const workflow=await readFile(root+'.github/workflows/pyplot-ml-claims.yml','utf8');
 assert.match(workflow,/ref: main/);assert.doesNotMatch(workflow,/pull_request_target|: write|continue-on-error/);assert.match(workflow,/types: \[opened, reopened, synchronize, edited\]/);assert.doesNotMatch(workflow,/^\s+paths:/m);
});
