import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {checkAll,checkBeforeMerge,checkClaim,checkPull,holds,matches,readClaim,reportAll,statusFor} from '../scripts/pyplot-ml-runtime-claims.mjs';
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
 assert.deepEqual(checkClaim({pull:{number:5,body:null,files:['index.html','pyplot/core/session.mjs']},others:[pull({number:4})],governance:governance(),now}),[],'Work outside ML Studio needs no claim');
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
const SESSION='pyplot/core/session.mjs',other=(number,files,text='')=>({number,body:text,files}),ask=(mine,rest,at=now)=>checkClaim({pull:mine,others:rest,governance:governance(),now:at});
test('ML04-06: a shared file is protected in both opening orders, and exactly one of the two waits',()=>{
 for(const [ml,plain] of [[pull({number:9,files:[SESSION]}),other(11,[SESSION])],[pull({number:11,files:[SESSION]}),other(9,[SESSION])]]){
  const [first,later]=[ml,plain].sort((a,b)=>a.number-b.number);
  one(ask(later,[first]),new RegExp(`#9 was opened first and also (claims|changes) ${SESSION.replaceAll('.','\\.')}`));assert.deepEqual(ask(first,[later]),[]);
 }
 // Two ML pull requests, and two that have nothing to do with ML Studio.
 one(ask(pull({number:11}),[pull({number:9})]),/#9 was opened first and also claims/);assert.deepEqual(ask(other(11,['a.js']),[other(9,['a.js'])]),[]);
 assert.deepEqual(ask(other(11,['a.js']),[pull({number:9})]),[]);
});
test('ML04-06: either one can be merged, and the other is then checked again',()=>{
 const ml=pull({number:9,files:[SESSION,FILE]}),plain=other(11,[SESSION,'a.js']);
 assert.equal(ask(plain,[ml]).length,1);
 // The first one is merged or closed: the later one is free.
 assert.deepEqual(ask(plain,[]),[]);
 // The later one gives the file up instead, and is merged first.
 assert.deepEqual(ask({...plain,files:['a.js']},[ml]),[]);assert.deepEqual(ask(ml,[]),[]);
 // The later one adds a shared file after it had passed.
 const small=other(12,['b.js']);assert.deepEqual(ask(small,[ml]),[]);one(ask({...small,files:['b.js',SESSION]},[ml]),/#9 was opened first/);
 // The first one adds a file that the later one already has. The later one, which had passed, now waits.
 assert.deepEqual(ask(small,[ml]),[]);one(ask(small,[{...ml,files:[...ml.files,'b.js']}]),/#9 was opened first/);
});
test('ML04-06: files can be reserved before they are changed, and an ended claim keeps nothing',()=>{
 const early=pull({number:9,body:body()+'- **Reserves:** `netlify.toml`, `pyplot/access.js`\n'});assert.deepEqual(ask(early,[]),[]);
 assert.deepEqual([...holds(early,now).files],[FILE,'netlify.toml','pyplot/access.js']);one(ask(other(11,['netlify.toml']),[early]),/also claims netlify\.toml/);
 one(ask({...early,body:body()+'- **Reserves:** `index.html`\n'},[]),/index\.html is not one of ML04's files/);
 const later=pull({number:11,body:body()+'- **Reserves:** `package.json`\n'});one(ask(later,[other(9,['package.json'])]),/#9 was opened first and also changes package\.json/);
 const ended=Date.parse('2027-01-02T00:00:00Z');assert.deepEqual(ask(other(11,['netlify.toml']),[early],ended),[]);one(ask(early,[],ended),/claim ended/);
 assert.deepEqual([...holds(pull({body:'- **Package:** ML04'}),now).files],[]);assert.deepEqual([...holds(other(3,['a.js'],'- **Lease expires:** 2020-01-01T00:00Z'),now).files],['a.js']);
});
test('file patterns stay inside their folder unless they say otherwise',()=>{
 for(const [pattern,path,expected] of [['a/**','a/b/c.js',true],['a/**','ab/c.js',false],['a/*.js','a/b.js',true],['a/*.js','a/b/c.js',false],['a.js','aXjs',false],['tests/x*.test.js','tests/x-1.test.js',true],['.github/workflows/**','.github/workflows/a.yml',true],['netlify.toml','x/netlify.toml',false]])assert.equal(matches(pattern,path),expected,pattern+' '+path);
 assert.deepEqual(readClaim('- **Package:** ML01. **Holder:** x\n* **Lease expires:** 2027-01-01T05:00:00Z'),{packages:['ML01'],leases:['2027-01-01T05:00:00Z'],reserves:[]});
});
test('if GitHub cannot be read, the claim is refused',()=>{
 const both={GITHUB_TOKEN:'x',GITHUB_REPOSITORY:'x/y'};
 for(const [args,env,why] of [[['--pr','1'],{GITHUB_TOKEN:'x'},/Use --pr/],[['--pr','1'],{GITHUB_REPOSITORY:'x/y'},/Use --pr/],[['1'],both,/Use --pr/],[['--pr','x'],both,/Use --pr/]]){const {status,stderr}=spawnSync(process.execPath,['scripts/pyplot-ml-runtime-claims.mjs',...args],{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH,...env}});assert.equal(status,2);assert.match(stderr,/could not be checked, so it is refused/);assert.match(stderr,why);}
});
/** GitHub in miniature. `change` replaces the answer for one path. */
function github(pages,change={}){
 const asked=[];
 return {asked,get:async path=>{
  asked.push(path);const name=path.split('?')[0],page=Number(/[?&]page=(\d+)/.exec(path)?.[1]??1),given=change[name];if(given)return typeof given==='function'?given(asked.filter(item=>item===path).length):given;
  const [,number,list]=/^pulls\/(\d+)(\/files)?$/.exec(name)??[];
  if(name==='pulls')return {ok:true,status:200,data:Object.keys(pages).map(key=>({number:Number(key),head:{sha:pages[key].head??'sha'+key}})).slice((page-1)*100,page*100)};
  if(name==='commits/main')return {ok:true,status:200,data:{sha:'main-1'}};
  if(name.startsWith('compare/'))return {ok:true,status:200,data:{behind_by:0}};
  return {ok:true,status:200,data:list?pages[number].files.slice((page-1)*100,page*100):{state:'open',head:{sha:pages[number].head??'sha'+number},changed_files:pages[number].files.length,body:pages[number].body}};
 }};
}
const many=Array.from({length:150},(_,index)=>({filename:`pyplot/core/ml/runtime/f${index}.mjs`,...(index===149?{previous_filename:'pyplot/core/dataset.mjs'}:{})}));
const options=()=>({governance:governance(),now});
test('the file lists come from GitHub in full, with old names, or not at all',async()=>{
 const pages={10:{body:body(),files:many},9:{body:'',files:[{filename:'other.js'}]}},{pull:found,others,problems}=await checkPull(10,{...options(),...github(pages)});
 assert.equal(found.files.length,151);assert.deepEqual(others.map(item=>[item.number,item.files]),[[9,['other.js']]]);one(problems,/dataset\.mjs is not one of/);
 const base={state:'open',head:{sha:'sha9'},body:'',changed_files:1};
 for(const [path,answer,why] of [['pulls/10',{ok:false,status:404,data:{...base,changed_files:150}},/GitHub answered 404/],['pulls/9/files',{ok:false,status:500,data:[]},/GitHub answered 500/],['pulls',{ok:true,status:200,data:{message:'rate limit'}},/GitHub answered/],['pulls/9',{ok:true,status:200,data:{...base,changed_files:2}},/not complete/],
  ['pulls/9',count=>({ok:true,status:200,data:{...base,head:{sha:'sha'+count}}}),/changed while it was being read/],['pulls/9',count=>({ok:true,status:200,data:{...base,body:'text '+count}}),/changed while it was being read/]])await assert.rejects(checkPull(10,{...options(),...github(pages,{[path]:answer})}),why,path);
 await assert.rejects(checkPull(8,{...options(),...github(pages)}),/not an open pull request/);
});
test('ML04-06: every open pull request is checked again when any of them changes',async()=>{
 const pages={9:{body:body(),files:[{filename:SESSION}]},11:{body:'',files:[{filename:SESSION}]},12:{body:'',files:[{filename:'a.js'}]}},results=await checkAll({...options(),...github(pages)});
 assert.deepEqual(results.map(item=>[item.pull.number,item.problems.length]),[[9,0],[11,1],[12,0]]);
 const [good,bad]=results.map(statusFor);assert.deepEqual([good.path,good.body.context,good.body.state],['statuses/sha9','ML Studio claim','success']);assert.equal(bad.body.state,'failure');assert.ok(bad.body.description.length<=140);
 // One that was closed while the list was read no longer counts.
 const closed=await checkAll({...options(),...github(pages,{'pulls/9':{ok:true,status:200,data:{state:'closed',head:{sha:'sha9'},body:body(),changed_files:1}}})});assert.deepEqual(closed.map(item=>[item.pull.number,item.problems.length]),[[11,0],[12,0]]);
});
test('ML04-06: just before a merge, the branch must contain the newest main',async()=>{
 const pages={9:{body:body(),files:[{filename:FILE}]}};assert.deepEqual((await checkBeforeMerge(9,{...options(),...github(pages)})).problems,[]);
 one((await checkBeforeMerge(9,{...options(),...github(pages,{'compare/main...sha9':{ok:true,status:200,data:{behind_by:2}}})})).problems,/2 commits behind main/);
 for(const answer of [{ok:false,status:404,data:{behind_by:0}},{ok:true,status:200,data:{}}])await assert.rejects(checkBeforeMerge(9,{...options(),...github(pages,{'compare/main...sha9':answer})}),/comparing with main/);
});
/** Runs one report. Returns the last answer of each commit, as GitHub would show it, and the error. `answers` is what GitHub shows before. */
async function report(server,{answers={},main='main-1',refuse=()=>false,...rest}={}){
 const posts=[];let error=null;
 try{await reportAll({...options(),now:()=>now,main,get:server.get,post:async(path,{state})=>{if(refuse(path))return {ok:false,status:403};posts.push([path,state]);answers[path]=state;return {ok:true,status:201};},...rest});}catch(caught){error=caught;}
 return {answers,posts,error};
}
const clean=()=>({9:{body:body(),files:[{filename:SESSION}]},12:{body:'',files:[{filename:'a.js'}]}});
test('ML04-06: an older check never puts "free" over a newer problem on the same commit',async()=>{
 // While the older check is still reading, #9 loses its claim: it ends its lease, or #5 turns out to use the same file. The commit stays the same.
 for(const change of [pages=>{pages[9].body=body('ML04','2026-12-30T11:00:00Z');},pages=>{pages[5]={body:body(),files:[{filename:SESSION}]};}]){
  const pages=clean(),server=github(pages);let reads=0,changed=false;
  const get=async path=>{const answer=structuredClone(await server.get(path));if(path==='pulls/12'&&++reads===2&&!changed){changed=true;change(pages);}return answer;};
  const {posts,error}=await report({get});assert.equal(error,null);assert.deepEqual(posts.filter(([path])=>path==='statuses/sha9'),[['statuses/sha9','failure']]);
 }
 // A lease that ends between the two readings counts as well.
 let clock=now;const {answers}=await report(github(clean()),{now:()=>{const time=clock;clock=Date.parse('2027-01-01T00:00:00Z');return time;}});assert.equal(answers['statuses/sha9'],'failure');
});
test('ML04-06: rules from an older main, or pull requests that keep changing, give nobody clearance',async()=>{
 const before=()=>({'statuses/sha9':'success','statuses/sha12':'success'}),blocked={'statuses/sha9':'error','statuses/sha12':'error'};
 const stale=await report(github(clean()),{answers:before(),main:'main-0'});assert.deepEqual(stale.answers,blocked);assert.match(stale.error.message,/main moved/);
 const pages=clean(),server=github(pages);let count=0;const moving=await report({get:async path=>{if(path.startsWith('pulls?'))pages[12].body='text '+ ++count;return server.get(path);}},{answers:before()});
 assert.deepEqual(moving.answers,blocked);assert.match(moving.error.message,/keep changing/);
});
test('ML04-06: if GitHub cannot be read, earlier clearance is taken back',async()=>{
 const down={ok:false,status:502,data:{}};
 for(const path of ['pulls/9','pulls/12/files','commits/main']){const {answers,error}=await report(github(clean(),{[path]:down}),{answers:{'statuses/sha9':'success','statuses/sha12':'success'}});assert.match(error.message,/GitHub answered 502/,path);assert.deepEqual(answers,{'statuses/sha9':'error','statuses/sha12':'error'},path);}
 // One short fault is read again. One answer that cannot be sent does not stop the others, and the run fails.
 const short=await report(github(clean(),{'pulls/9':count=>count===1?down:{ok:true,status:200,data:{state:'open',head:{sha:'sha9'},changed_files:1,body:body()}}}));assert.equal(short.error,null);assert.deepEqual(short.answers,{'statuses/sha9':'success','statuses/sha12':'success'});
 const part=await report(github(clean()),{refuse:path=>path.endsWith('sha9')});assert.match(part.error.message,/403 for statuses\/sha9/);assert.deepEqual(part.answers,{'statuses/sha12':'success'});
});
test('ML04-06: two pull requests with the same commit get one answer, and a problem in either decides',async()=>{
 for(const [first,second] of [[9,11],[11,9]]){const pages={[first]:{head:'same',body:body(),files:[{filename:SESSION}]},[second]:{head:'same',body:body(),files:[{filename:SESSION}]}},{posts}=await report(github(pages));assert.deepEqual(posts,[['statuses/same','failure']]);}
});
test('the workflow uses only main, posts only a status, and checks again when anything relevant changes',async()=>{
 const workflow=await readFile(root+'.github/workflows/pyplot-ml-claims.yml','utf8'),[,every,first]=workflow.split(/^  (?:every-pull-request|first-time):$/m);
 assert.match(workflow,/pull_request_target:\n    types: \[opened, reopened, synchronize, edited, closed\]/);assert.match(workflow,/push:\n    branches: \[main\]/);assert.match(workflow,/schedule:/);assert.doesNotMatch(workflow,/^\s+paths:|continue-on-error/m);
 // The job that may write never touches anything from a pull request.
 assert.match(every,/if: github\.event_name != 'pull_request'/);assert.match(every,/ref: main/);assert.doesNotMatch(every,/github\.event\.pull_request|git (?:fetch|show)|npm /);assert.deepEqual(every.match(/\S+: write/g),['statuses: write']);
 // Every event shares one queue for reporting, and a run that has begun is never cut off.
 assert.doesNotMatch(workflow.split(/^jobs:$/m)[0],/concurrency/);assert.match(every,/concurrency:\n      group: ml-claims-report\n      cancel-in-progress: false\n/);
 assert.match(first,/if: github\.event_name == 'pull_request'/);assert.doesNotMatch(first,/: write/);assert.match(first,/then echo .*; exit 0; fi/);
});
test('the command answers with its exit code, and with --all reports on each pull request',t=>{
 const main=spawnSync('git',['rev-parse','origin/main'],{cwd:root,encoding:'utf8'}).stdout.trim();
 // GitHub in miniature again, loaded into the command itself.
 const stub=`globalThis.fetch=async(url,options)=>{if(process.env.F==='down')return new Response('{}',{status:500});const path=String(url).split('/repos/x/y/')[1];
  if(path.startsWith('statuses/')){console.log('POST '+path+' '+JSON.parse(options.body).state);return new Response('{}',{status:Number(process.env.S??201)});}
  return Response.json(path.startsWith('pulls?')?[{number:5}]:path.includes('/files')?[{filename:process.env.F}]:path==='commits/main'?{sha:process.env.M}:path.startsWith('compare')?{behind_by:Number(process.env.B??0)}:{changed_files:1,state:'open',head:{sha:'abc'},body:'- **Package:** ML00\\n- **Lease expires:** 2099-12-31T06:00:00Z'});};`;
 const command=(args,env)=>spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(stub),'scripts/pyplot-ml-runtime-claims.mjs',...args],{cwd:root,encoding:'utf8',env:{PATH:process.env.PATH,GITHUB_TOKEN:'x',GITHUB_REPOSITORY:'x/y',M:main,...env}});
 // ML00 is always open, so this holds whatever main records.
 const own='docs/upskillsprint-plotly/DEPENDENCY_MATRIX.json',one=['--pr','5'];
 if(command(one,{F:own}).stderr.includes('origin/main'))return t.skip('The command needs origin/main in this checkout');
 const outcomes=[[one,{F:own}],[one,{F:'index.html'}],[one,{F:'down'}],[[...one,'--before-merge'],{F:own,B:'2'}],[[...one,'--before-merge'],{F:own}],[['--all'],{F:'index.html'}],[['--all','--report'],{F:own,S:'403'}]].map(([args,env])=>command(args,env).status);
 assert.deepEqual(outcomes,[0,1,2,1,0,0,2]);
 for(const [F,state] of [[own,'success'],['index.html','failure']])assert.match(command(['--all','--report'],{F}).stdout,new RegExp(`POST statuses/abc ${state}`));
 // Rules from a main that has moved on give no clearance.
 const old=command(['--all','--report'],{F:own,M:'newer'});assert.equal(old.status,2);assert.match(old.stdout,/POST statuses\/abc error/);assert.doesNotMatch(old.stdout,/success/);
 assert.doesNotMatch(command(['--all'],{F:own}).stdout,/POST/);
});
