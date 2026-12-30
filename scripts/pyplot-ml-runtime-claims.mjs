// Checks that an ML Studio pull request only changes files that its package owns, and that no other open pull request is changing them.
// The rules come from `main`, never from the pull request: its text can name a package, but cannot give it permission.
//   node scripts/pyplot-ml-runtime-claims.mjs --pr 632     needs GITHUB_TOKEN and GITHUB_REPOSITORY
// If GitHub cannot be read, the check fails. It never assumes that a file is free.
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
/** Reads "- **Package:** ML04" and "- **Lease expires:** 2027-01-01T06:00:00Z" from the pull request text. */
export function readClaim(body){
 const all=(body??'').replace(/<!--[\s\S]*?-->|```[\s\S]*?```/g,''),find=name=>[...all.matchAll(new RegExp(`^\\s*[-*]\\s*\\*\\*${name}:\\*\\*\\s*(\\S+)`,'gm'))].map(item=>item[1].replace(/[.,;]+$/,''));
 return {packages:[...new Set(find('Package'))],leases:[...new Set(find('Lease expires'))]};
}
/** Files that belong to ML Studio alone. Changing one needs a claim. Shared files need a claim only from ML work. */
export function mlOnly(governance){
 const nodes=governance.matrix.nodes.filter(node=>node.workstream==='ml-studio');
 const shared=new Set(nodes.flatMap(node=>node.id===RECORDS?[]:node.sharedWriteReservations??[]));
 return [...new Set(['pyplot/core/ml/**','scripts/pyplot-ml-*','scripts/pyplot-ml-*/**','scripts/build-pyplot-ml-*','.github/workflows/pyplot-ml-*','tests/pyplot-ml-*','tests/fixtures/pyplot-reference/ml/**',...nodes.flatMap(node=>node.writeGlobs??[]).filter(glob=>!shared.has(glob)&&/ml/i.test(glob.split('/').at(-1)))])];
}
/**
 * `pull` is {number, body, files}. `others` are the other open pull requests, in the same form. `files` holds every changed
 * path, and the old path too when a file was renamed. Returns the problems, or an empty list.
 */
export function checkClaim({pull,others,governance,now=Date.now()}){
 const problems=[],add=text=>problems.push(text),own=mlOnly(governance),{packages,leases}=readClaim(pull.body);
 if(!packages.some(name=>name.startsWith('ML'))){
  const touched=pull.files.filter(path=>inAny(own,path));
  if(touched.length)add(`These files belong to ML Studio, and this pull request claims no package: ${touched.slice(0,5).join(', ')}. Add a line such as "- **Package:** ML04"`);
  return problems;
 }
 if(packages.length!==1){add(`One pull request can claim one package. This one names ${packages.join(', ')}`);return problems;}
 const [name]=packages,node=governance.matrix.nodes.find(item=>item.id===name&&item.workstream==='ml-studio');
 if(!node){add(`${name} is not an ML Studio package`);return problems;}
 const {state,blockers}=eligibility(name,governance);
 if(state==='blocked')add(`${name} may not start yet: ${blockers.slice(0,3).map(item=>`${item.id} ${item.why}`).join('; ')}`);
 if(state==='done'&&name!==RECORDS)add(`${name} is already recorded as finished. To change it, first record it as "proposed" again in an ${RECORDS} pull request`);
 if(leases.length!==1||!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(leases[0])||Number.isNaN(Date.parse(leases[0])))add('The claim needs one end time, such as "- **Lease expires:** 2027-01-01T06:00:00Z"');
 else if(Date.parse(leases[0])<=now)add(`The claim ended at ${leases[0]}. Renew it in the pull request text`);
 for(const path of pull.files)if(!inAny(node.writeGlobs,path))add(`${path} is not one of ${name}'s files`);
 // First come, first served. The later pull request waits, so two can never block each other.
 for(const other of others){
  if(other.number>pull.number)continue;
  const files=new Set(other.files),both=pull.files.filter(path=>files.has(path));
  if(both.length)add(`#${other.number} was opened first and also changes ${both.slice(0,5).join(', ')}. Wait until it is merged or closed, then run this check again`);
 }
 return problems;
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
 const {ok,status,data:pull}=await get(`pulls/${number}`);if(!ok)throw Error(`GitHub answered ${status} for #${number}`);
 const files=await all(`pulls/${number}/files`,get);
 // GitHub lists at most 3,000 files, so a larger pull request cannot be checked in full.
 if(pull.changed_files!==files.length)throw Error(`The file list of #${number} is not complete`);
 return {number,body:pull.body,files:[...new Set(files.flatMap(file=>[file.filename,file.previous_filename].filter(Boolean)))]};
}
/** Reads one pull request and every other open one, then checks the claim. */
export async function checkPull(number,{get,governance,now}){
 const pull=await readPull(number,get),others=[];
 for(const item of await all('pulls?state=open',get))if(item.number!==number)others.push(await readPull(item.number,get));
 return {pull,others,problems:checkClaim({pull,others,governance,now})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const at=process.argv.indexOf('--pr'),number=Number(process.argv[at+1]),{GITHUB_TOKEN:token,GITHUB_REPOSITORY:repository}=process.env;
  if(!Number.isSafeInteger(number)||!token||!repository)throw Error('Use --pr NUMBER, with GITHUB_TOKEN and GITHUB_REPOSITORY set');
  const get=async path=>{
   const response=await fetch(`https://api.github.com/repos/${repository}/${path}`,{headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${token}`,'X-GitHub-Api-Version':'2022-11-28'}});
   return {ok:response.ok,status:response.status,data:await response.json()};
  };
  const {pull,others,problems}=await checkPull(number,{get,governance:loadGovernance({ref:'origin/main'})});
  for(const problem of problems)console.error('- '+problem);
  if(problems.length)process.exitCode=1;
  else console.log(`#${number}: ${readClaim(pull.body).packages.join()||'no ML Studio files, so no claim is needed'}. ${pull.files.length} files checked against ${others.length} other open pull requests.`);
 }catch(error){console.error('The claim could not be checked, so it is refused: '+error.message);process.exitCode=2;}
}
