// Checks that ML Studio pull requests change only files that their package owns, and that two open pull requests never change the same one.
// The rules come from `main`, never from the pull request: its text can name a package, but cannot give it permission.
//   node scripts/pyplot-ml-runtime-claims.mjs --pr 632                  checks one pull request
//   node scripts/pyplot-ml-runtime-claims.mjs --pr 632 --before-merge   also checks that it contains the current main
//   node scripts/pyplot-ml-runtime-claims.mjs --all [--report]          checks every open one, and can post each answer on GitHub
// It needs GITHUB_TOKEN and GITHUB_REPOSITORY. If GitHub cannot be read, the check fails. It never assumes that a file is free.
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {eligibility,loadGovernance} from './pyplot-ml-eligibility.mjs';

/** Package that only keeps records. It stays open after it is done, so that finished work can be recorded. */
const RECORDS='ML00';
/** `*` matches inside one folder, and `**` matches any depth. */
export function matches(pattern,path){
 const source=pattern.split(/(\*\*|\*)/).map(part=>part==='**'?'.*':part==='*'?'[^/]*':part.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('');
 return new RegExp(`^${source}$`).test(path);
}
const inAny=(patterns,path)=>patterns.some(pattern=>matches(pattern,path));
/** Reads the claim lines "- **Package:** ML04", "- **Lease expires:** 2027-01-01T06:00:00Z" and, if there is one, "- **Reserves:** `a.mjs`, `b.mjs`". */
export function readClaim(body){
 const all=(body??'').replace(/<!--[\s\S]*?-->|```[\s\S]*?```/g,''),lines=name=>[...all.matchAll(new RegExp(`^\\s*[-*]\\s*\\*\\*${name}:\\*\\*\\s*(.+)$`,'gm'))].map(item=>item[1].trim()),first=text=>text.split(/\s/)[0].replace(/[.,;]+$/,'');
 return {packages:[...new Set(lines('Package').map(first))],leases:[...new Set(lines('Lease expires').map(first))],reserves:[...new Set(lines('Reserves').flatMap(text=>text.split(',')).map(text=>text.replace(/[`\s]/g,'')).filter(Boolean))]};
}
const leaseEnd=leases=>leases.length===1&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(leases[0])?Date.parse(leases[0]):NaN;
/**
 * The files that a pull request keeps others away from: everything it changes, and what it reserves in its text.
 * An ML claim whose lease has ended keeps nothing. Work outside ML Studio has no lease, so it always counts.
 */
export function holds(pull,now=Date.now()){
 const {packages,leases,reserves}=readClaim(pull.body),ml=packages.some(name=>name.startsWith('ML'));
 return {ml,files:new Set(ml&&!(leaseEnd(leases)>now)?[]:[...pull.files,...(ml?reserves:[])])};
}
/** Files that belong to ML Studio alone. Changing one needs a claim. Shared files need a claim only from ML work. */
export function mlOnly(governance){
 const nodes=governance.matrix.nodes.filter(node=>node.workstream==='ml-studio');
 const shared=new Set(nodes.flatMap(node=>node.id===RECORDS?[]:node.sharedWriteReservations??[]));
 return [...new Set(['pyplot/core/ml/**','scripts/pyplot-ml-*','scripts/pyplot-ml-*/**','scripts/build-pyplot-ml-*','.github/workflows/pyplot-ml-*','tests/pyplot-ml-*','tests/fixtures/pyplot-reference/ml/**',...nodes.flatMap(node=>node.writeGlobs??[]).filter(glob=>!shared.has(glob)&&/ml/i.test(glob.split('/').at(-1)))])];
}
/**
 * First come, first served, whichever of the two is ML work: the pull request that was opened later waits. Only one of a pair is ever
 * stopped, so two can never block each other. Two pull requests that both have nothing to do with ML Studio are left alone.
 */
function overlaps(pull,others,now){
 const {packages,reserves}=readClaim(pull.body),ml=packages.some(name=>name.startsWith('ML')),mine=[...new Set([...pull.files,...(ml?reserves:[])])],problems=[];
 for(const other of others){
  if(other.number>=pull.number)continue;
  const theirs=holds(other,now);if(!ml&&!theirs.ml)continue;
  const both=mine.filter(path=>theirs.files.has(path));
  if(both.length)problems.push(`#${other.number} was opened first and also ${theirs.ml?'claims':'changes'} ${both.slice(0,5).join(', ')}. Wait until it is merged or closed, or agree with its owner to leave the file out`);
 }
 return problems;
}
/**
 * `pull` is {number, body, files}. `others` are the other open pull requests, in the same form. `files` holds every changed
 * path, and the old path too when a file was renamed. Returns the problems, or an empty list.
 */
export function checkClaim({pull,others,governance,now=Date.now()}){
 const problems=[],add=text=>problems.push(text),own=mlOnly(governance),{packages,leases,reserves}=readClaim(pull.body);
 if(!packages.some(name=>name.startsWith('ML'))){
  const touched=pull.files.filter(path=>inAny(own,path));
  if(touched.length)add(`These files belong to ML Studio, and this pull request claims no package: ${touched.slice(0,5).join(', ')}. Add a line such as "- **Package:** ML04"`);
  return [...problems,...overlaps(pull,others,now)];
 }
 if(packages.length!==1){add(`One pull request can claim one package. This one names ${packages.join(', ')}`);return problems;}
 const [name]=packages,node=governance.matrix.nodes.find(item=>item.id===name&&item.workstream==='ml-studio');
 if(!node){add(`${name} is not an ML Studio package`);return problems;}
 const {state,blockers}=eligibility(name,governance);
 if(state==='blocked')add(`${name} may not start yet: ${blockers.slice(0,3).map(item=>`${item.id} ${item.why}`).join('; ')}`);
 if(state==='done'&&name!==RECORDS)add(`${name} is already recorded as finished. To change it, first record it as "proposed" again in an ${RECORDS} pull request`);
 const end=leaseEnd(leases);
 if(Number.isNaN(end))add('The claim needs one end time, such as "- **Lease expires:** 2027-01-01T06:00:00Z"');
 else if(end<=now)add(`The claim ended at ${leases[0]}. Renew it in the pull request text`);
 for(const path of new Set([...pull.files,...reserves]))if(!inAny(node.writeGlobs,path))add(`${path} is not one of ${name}'s files`);
 return [...problems,...overlaps(pull,others,now)];
}
/** `get(path)` returns {ok, status, data} for one page of the GitHub API. */
async function all(path,get){
 const items=[];
 for(let page=1;;page++){
  const {ok,status,data}=await get(`${path}${path.includes('?')?'&':'?'}per_page=100&page=${page}`);
  if(!ok||!Array.isArray(data))throw Error(`GitHub answered ${status} for ${path}`);
  items.push(...data);if(data.length<100)return items;
 }
}
async function readPull(number,get){
 const one=async()=>{const {ok,status,data}=await get(`pulls/${number}`);if(!ok)throw Error(`GitHub answered ${status} for #${number}`);return data;};
 const pull=await one(),files=await all(`pulls/${number}/files`,get),after=await one();
 // GitHub lists at most 3,000 files, so a larger pull request cannot be checked in full.
 if(pull.changed_files!==files.length)throw Error(`The file list of #${number} is not complete`);
 if(pull.head.sha!==after.head.sha||pull.body!==after.body)throw Error(`#${number} changed while it was being read. Run the check again`);
 return {number,body:pull.body,head:pull.head.sha,state:after.state,files:[...new Set(files.flatMap(file=>[file.filename,file.previous_filename].filter(Boolean)))]};
}
/** Reads every open pull request once, then checks each one against the others. */
export async function checkAll({get,governance,now}){
 const pulls=[];for(const {number} of await all('pulls?state=open',get)){const pull=await readPull(number,get);if(pull.state==='open')pulls.push(pull);}
 return pulls.map(pull=>({pull,others:pulls.filter(other=>other!==pull),problems:checkClaim({pull,others:pulls.filter(other=>other!==pull),governance,now})}));
}
export async function checkPull(number,options){
 const found=(await checkAll(options)).find(item=>item.pull.number===number);
 if(!found)throw Error(`#${number} is not an open pull request`);
 return found;
}
/** Just before a merge: the claim holds now, and the branch contains the newest `main`, so its other checks were made with everything merged so far. */
export async function checkBeforeMerge(number,options){
 const found=await checkPull(number,options),{ok,status,data}=await options.get(`compare/main...${found.pull.head}`);
 if(!ok||!Number.isSafeInteger(data?.behind_by))throw Error(`GitHub answered ${status} when comparing with main`);
 return {...found,problems:[...found.problems,...(data.behind_by?[`The branch is ${data.behind_by} commits behind main. Update it and wait for its checks before merging`]:[])]};
}
export const STATUS='ML Studio claim';
/** The answer as GitHub shows it on the newest commit of a pull request. The text there is limited to 140 characters. */
export const statusFor=({pull,problems})=>({path:`statuses/${pull.head}`,body:{context:STATUS,state:problems.length?'failure':'success',description:(problems[0]??'The files are free').slice(0,140)}});
/** What GitHub shows while a pull request has no confirmed answer. It blocks a merge like a failure does. */
const unknownFor=(head,why)=>({path:`statuses/${head}`,body:{context:STATUS,state:'error',description:('Not confirmed, so not free: '+why).slice(0,140)}});
/** Everything that an answer depends on, to see whether any of it moved. */
const seen=results=>JSON.stringify(results.map(({pull})=>[pull.number,pull.head,pull.body,pull.files]));
/**
 * Checks every open pull request and reports each answer with `post(path, body)`. "Free" is reported only if a second reading, made just
 * before, finds the same heads, claims and files, leases that still run, and a `main` that is still at `main`, the commit whose rules were
 * used. If anything cannot be read or keeps moving, every head that is known gets an answer that blocks, in place of an older "free".
 */
export async function reportAll({get,post,governance,main,now=()=>Date.now()}){
 const heads=new Set(),refused=[];
 const send=async({path,body})=>{const answer=await post(path,body).catch(()=>null);if(!answer?.ok)refused.push(`GitHub answered ${answer?.status??'nothing'} for ${path}`);};
 const list=async()=>{const pulls=await all('pulls?state=open',get);for(const {head} of pulls)if(head?.sha)heads.add(head.sha);};
 const read=async()=>{
  await list();const results=await checkAll({get,governance,now:now()});for(const {pull} of results)heads.add(pull.head);
  const {ok,status,data}=await get('commits/main');if(!ok||!data?.sha)throw Error(`GitHub answered ${status} for main`);
  if(data.sha!==main)throw Error('main moved while the claims were checked');
  return results;
 };
 let results=null,before=null,why=null;
 for(let tries=0;tries<4&&!results;tries++){
  try{const next=await read();if(before&&seen(next)===seen(before))results=next;before=next;why=Error('the pull requests keep changing');}
  catch(error){before=null;why=error;}
 }
 if(!results){for(const head of heads)await send(unknownFor(head,why.message));throw why;}
 // Two pull requests can have the same newest commit, and a commit has one answer. A problem in either one decides.
 const byHead=new Map();for(const result of results)if(!byHead.get(result.pull.head)?.problems.length)byHead.set(result.pull.head,result);
 for(const result of byHead.values())await send(statusFor(result));
 if(refused.length)throw Error(refused.join('; '));
 return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const mainCommit=()=>execFileSync('git',['rev-parse','origin/main'],{encoding:'utf8'}).trim();
 try{
  const has=name=>process.argv.includes('--'+name),number=Number(process.argv[process.argv.indexOf('--pr')+1]),{GITHUB_TOKEN:token,GITHUB_REPOSITORY:repository}=process.env;
  if(!has('all')&&!Number.isSafeInteger(number)||!token||!repository)throw Error('Use --pr NUMBER or --all, with GITHUB_TOKEN and GITHUB_REPOSITORY set');
  const call=async(path,body)=>{
   const response=await fetch(`https://api.github.com/repos/${repository}/${path}`,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'}});
   return {ok:response.ok,status:response.status,data:await response.json()};
  };
  const options={get:path=>call(path),governance:loadGovernance({ref:'origin/main'})},results=has('all')&&has('report')?await reportAll({...options,post:call,main:mainCommit()}):has('all')?await checkAll(options):[await (has('before-merge')?checkBeforeMerge:checkPull)(number,options)];
  for(const result of results){
   const {pull,others,problems}=result;
   if(problems.length)console.error(`#${pull.number}:\n- `+problems.join('\n- '));
   else console.log(`#${pull.number}: ${readClaim(pull.body).packages.join()||'no ML Studio files, so no claim is needed'}. ${pull.files.length} files checked against ${others.length} other open pull requests.`);
  }
  // With --all, each pull request gets its own answer. One that fails does not make the others fail.
  if(!has('all'))process.exitCode=results[0].problems.length?1:0;
 }catch(error){console.error('The claim could not be checked, so it is refused: '+error.message);process.exitCode=2;}
}
