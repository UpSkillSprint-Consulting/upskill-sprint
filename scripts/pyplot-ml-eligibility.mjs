// Answers one question for ML Studio: may this package start, and if not, what is in the way?
// The dependency matrix holds packages, gates and status. The ML00 ledger holds the owner's decisions.
// This file holds the only copy of the rules. Anything missing, unknown or out of date counts as a blocker.
//
// Usage: node scripts/pyplot-ml-eligibility.mjs ML01 [--ref origin/main | --working-tree]
//        node scripts/pyplot-ml-eligibility.mjs --all
//        node scripts/pyplot-ml-eligibility.mjs ML05 --alongside ML06    may ML05 start while ML06 is still being worked on?
// It reads origin/main unless told otherwise, so approvals in an unmerged pull request do not count. Run git fetch first.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=fileURLToPath(new URL('..',import.meta.url)),FOLDER='docs/upskillsprint-plotly/';
const FILES={matrix:'DEPENDENCY_MATRIX.json',ledger:'ML00_BLOCKER_LEDGER.json',requirements:'MASTER_REQUIREMENTS.json'};
export const STATUSES=['proposed','implemented','verified','externally-blocked','activated'];
/** Where first-release obligations are kept, and where the ML01 to ML10 exception ends. */
export const ACTIVATION_GATE='ML-GATE-R5-ACTIVATION';
/** The owner lists here which packages may be built after ML10. No list means none. */
export const DEVELOPMENT_GATE='ML-GATE-R6-DEVELOPMENT';

/** Two packages may be worked on at once only after GitHub itself enforces claims. This requirement tracks that. */
export const CLAIM_ENFORCEMENT='ML-CLAIM-ENFORCEMENT';
/** Package that only keeps records. It is never counted as a second package. */
const RECORDS='ML00';

/** `ref` is a git revision. Leave it out to read the files on disk. */
export function loadGovernance({ref,root=ROOT}={}){
 const read=file=>ref?execFileSync('git',['show',`${ref}:${FOLDER}${file}`],{cwd:root,encoding:'utf8',maxBuffer:1e8,stdio:['ignore','pipe','pipe']}):readFileSync(root+'/'+FOLDER+file,'utf8');
 return {...Object.fromEntries(Object.entries(FILES).map(([key,file])=>[key,JSON.parse(read(file))])),mergedPullRequests:ref?mergedPullRequests(ref,root):'preview'};
}
/** Pull requests in the history of `ref`. Files on disk use 'preview' instead, which treats every recorded pull request as merged. */
function mergedPullRequests(ref,cwd){
 const log=execFileSync('git',['log','--format=%s',ref],{cwd,encoding:'utf8',maxBuffer:1e8,stdio:['ignore','pipe','pipe']});
 return log.split('\n').flatMap(line=>{const number=/^Merge pull request #(\d+) /.exec(line)??/ \(#(\d+)\)$/.exec(line);return number?[Number(number[1])]:[];});
}
const finished=status=>['implemented','verified','activated'].includes(status);
const proven=status=>['verified','activated'].includes(status);

/**
 * What each type of owner decision can cover. A decision counts only for its own type, and only for the names it lists.
 * `optional` lists may be left out. Permission to build, permission to activate, and settling an obligation are separate types.
 */
export const DECISION_TYPES={
 'gate-approval':{required:['gates'],optional:['packages']},
 'activation-approval':{required:['gates'],optional:[]},
 'record-acceptance':{required:['accepts'],optional:['carries']},
 'phase-exit-exception':{required:['packages','phaseExits'],optional:[],ends:true},
 'obligation-disposition':{required:['obligations'],optional:[]},
 'release-scope':{required:[],optional:[]},
 // The owner knows of a risk and lets building on top of it go on. It opens no gate, and it never settles an obligation.
 'risk-acceptance':{required:['risks'],optional:[]}
};
/**
 * Why a decision does not permit one particular use, or null when it does.
 * `use` states the type needed, the names that must all be listed, and for an exception the gate where it ends.
 * The scope text is for people. It must be present, but it never grants anything.
 */
export function decisionProblem(id,use,{matrix,ledger,requirements,mergedPullRequests:merged}){
 const records=ledger.decisionRecords,record=id&&Object.hasOwn(records??{},id)?records[id]:null;
 if(!record)return 'has no recorded owner decision';
 if(record.supersededBy)return `relies on ${id}, which was replaced by ${record.supersededBy}`;
 if(record.state!=='approved')return `relies on ${id}, which is ${record.state??'not decided'}`;
 const incomplete=what=>`relies on ${id}, which is incomplete: ${what}`;
 for(const field of ['by','source','scope'])if(typeof record[field]!=='string'||!record[field].trim())return incomplete('no '+field);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(record.date??'')||Number.isNaN(Date.parse(record.date)))return incomplete('no valid date');
 const number=/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/([1-9]\d*)$/.exec(record.reference??'')?.[1];
 if(!number)return incomplete('no valid reference');
 if(record.effective?.condition!=='pull-request-merged'||record.effective.pullRequest!==Number(number))return incomplete('no valid effective condition');
 if(merged!=='preview'&&!(Array.isArray(merged)&&merged.includes(Number(number))))return `relies on ${id}, which takes effect only when #${number} is merged`;

 const type=typeof record.type==='string'&&Object.hasOwn(DECISION_TYPES,record.type)?DECISION_TYPES[record.type]:null,covers=record.authorizes;
 if(!type)return incomplete('no known type');
 if(!covers||typeof covers!=='object'||Array.isArray(covers))return incomplete('no list of what it covers');
 const known=new Set([...matrix.nodes,...requirements.gates].map(item=>item.id));
 for(const [key,list] of Object.entries(covers)){
  if(![...type.required,...type.optional].includes(key))return incomplete(`a ${record.type} cannot cover ${key}`);
  if(!Array.isArray(list)||!list.length||new Set(list).size!==list.length||!list.every(name=>known.has(name)))return incomplete(`its ${key} list is empty, repeated or unknown`);
 }
 if(type.required.some(key=>!Object.hasOwn(covers,key)))return incomplete('no list of what it covers');
 if(type.ends?!known.has(record.endsAt):record.endsAt!==undefined)return incomplete('no valid end');

 if(record.type!==use.type)return `relies on ${id}, whose type is ${record.type}, not ${use.type}`;
 for(const [key,names] of Object.entries(use.names)){
  const missing=names.filter(name=>!covers[key]?.includes(name));
  if(missing.length)return `relies on ${id}, which does not cover ${missing.join(', ')}`;
 }
 if(type.ends&&record.endsAt!==use.endsAt)return `relies on ${id}, which ends at ${record.endsAt} and not at ${use.endsAt}`;
 return null;
}
/** Problems with the graph itself. Any one of them blocks everything. */
export function graphProblems(matrix){
 const problems=[],nodes=new Map();
 for(const node of matrix.nodes){
  if(nodes.has(node.id))problems.push({id:node.id,why:'is listed twice'});
  if(!STATUSES.includes(node.status))problems.push({id:node.id,why:'has an unknown status: '+node.status});
  nodes.set(node.id,node);
 }
 const state=new Map();
 const visit=id=>{
  if(state.get(id)==='done')return;
  if(state.get(id)==='open'){problems.push({id,why:'depends on itself'});return;}
  state.set(id,'open');
  for(const parent of nodes.get(id).requires??[])if(nodes.has(parent))visit(parent);else problems.push({id:parent,why:'is required by '+id+' but does not exist'});
  state.set(id,'done');
 };
 for(const id of nodes.keys())visit(id);
 return problems;
}
/**
 * Everything that stops `id` from starting. For an activation gate this includes the obligations due there.
 * Every lookup uses the documents passed in, never the ones on disk.
 */
export function blockers(id,governance){
 const {matrix,ledger,requirements}=governance;
 const broken=graphProblems(matrix);if(broken.length)return broken;
 const nodes=new Map(matrix.nodes.map(node=>[node.id,node])),target=nodes.get(id);
 if(target?.workstream!=='ml-studio')return [{id,why:'is not an ML Studio package'}];
 const rows=new Map(ledger.rows.map(row=>[row.id,row])),gates=new Map(requirements.gates.map(gate=>[gate.id,gate]));
 const refusal=(record,type,names,endsAt)=>decisionProblem(record,{type,names,endsAt},governance);
 // Turning a feature on needs its own type of decision. Permission to build is never enough.
 const gateRefusal=gate=>refusal(gate.authorization,gate.id===ACTIVATION_GATE?'activation-approval':'gate-approval',
  {gates:[gate.id],...(gate.authorizedPackages?.length?{packages:gate.authorizedPackages}:{})});
 const activation=nodes.get(ACTIVATION_GATE),obligations=new Map((activation?.activationObligations??[]).map(item=>[item.id,item]));
 const found=new Map(),block=(name,why)=>{if(!found.has(name))found.set(name,{id:name,why});};

 // Everything the target stands on, directly or through other packages.
 const standsOn=name=>{
  const all=new Set(),queue=[...nodes.get(name).requires];
  while(queue.length){const next=queue.pop();if(!all.has(next)){all.add(next);queue.push(...nodes.get(next).requires);}}
  return all;
 };
 const needed=standsOn(id);

 // Phase exits waived for this package only. A gate counts as covered when a listed package has to pass through it.
 const covers=packages=>packages.includes(id)||id.startsWith('ML-GATE-')&&packages.some(name=>nodes.has(name)&&standsOn(name).has(id));
 const waived=new Set(),refused=[];
 for(const gate of [target,...[...needed].map(name=>nodes.get(name))]){
  const exception=gate.phaseExitException;if(!exception)continue;
  const end=nodes.get(exception.endsAt),packages=exception.packages??[],phases=exception.exempts??[];
  // The matrix may use less than the owner allowed, never more: every package, every phase and the end must match.
  const problem=packages.length&&phases.length?refusal(exception.record,'phase-exit-exception',{packages,phaseExits:phases},exception.endsAt):'is empty';
  if(!covers(packages))refused.push(`the exception on ${gate.id} does not cover ${id}`);
  else if(problem)refused.push(`the exception on ${gate.id} ${problem}`);
  else if(!end||finished(end.status))refused.push(`the exception on ${gate.id} has ended`);
  else for(const phase of phases)waived.add(phase);
 }

 if(target.status==='externally-blocked')block(id,'is marked externally-blocked');
 for(const name of needed){
  const node=nodes.get(name);
  if(node.status==='externally-blocked'){block(name,'is marked externally-blocked');continue;}
  if(node.workstream==='ml-studio'){
   if(!finished(node.status))block(name,'is '+node.status);
   // Work owned by the independent reviewer counts only once it is verified.
   else if(node.ownerRole==='Q'&&!proven(node.status))block(name,'needs independent verification and is only '+node.status);
   if(node.ownerRole==='Owner'){
    const problem=gateRefusal(node);
    if(problem)block(name,problem);
    // An approval rests on the packages in front of the gate. If one of them is reopened, the approval waits for it.
    else if(finished(node.status)&&node.requires.some(item=>nodes.get(item).workstream==='ml-studio'&&!finished(nodes.get(item).status)))block(name,'was approved, but waits until '+node.requires.filter(item=>nodes.get(item).workstream==='ml-studio'&&!finished(nodes.get(item).status)).join(', ')+' is finished again');
    else if((node.authorizedPackages||name===DEVELOPMENT_GATE)&&!covers(node.authorizedPackages??[]))block(name,`does not authorize ${id}`);
   }
   continue;
  }
  if(proven(node.status))continue;
  const decision=rows.get(name)?.ownerDecision;
  if(!decision){block(name,'has no recorded owner decision');continue;}
  const use={accepted:['record-acceptance',{accepts:[name]}],carried:['record-acceptance',{carries:[name]}],exception:['phase-exit-exception',{phaseExits:[name]},ledger.decisionRecords?.[decision.record]?.endsAt]};
  if(!Object.hasOwn(use,decision.decision)){block(name,'was '+(decision.decision??'not decided')+' by the owner');continue;}
  if(decision.decision==='exception'&&!/^phase-/.test(name)){block(name,'is not a phase exit, so it cannot be waived');continue;}
  const problem=refusal(decision.record,...use[decision.decision]);
  if(problem){block(name,problem);continue;}
  if(decision.decision==='exception'){
   if(!waived.has(name))block(name,'is not complete'+(refused.length?', and '+refused.join('; '):''));
  }
  // Unfinished work may be passed only while something still tracks it.
  else if(node.status!=='implemented'&&!obligations.has(name))block(name,'is unfinished and nobody is tracking it');
 }
 // Every open requirement gate needs a stated treatment. A new or reworded blocker stops work until someone gives it one.
 for(const [name,gate] of gates){
  if(proven(gate.status))continue;
  if(!obligations.has(name)&&!activation?.openRequirements?.some(item=>item.id===name&&item.effect))block(name,'is open and has no stated effect on ML Studio');
 }
 // An open risk in a finished package holds up everything built on that package, unless the owner accepts it. The package itself can be repaired.
 for(const item of obligations.values()){
  if(item.riskOf===undefined||proven((nodes.get(item.id)??gates.get(item.id))?.status))continue;
  if(!nodes.has(item.riskOf)){block(item.id,'is a risk of an unknown package');continue;}
  const problem=needed.has(item.riskOf)?refusal(item.acceptedBy,'risk-acceptance',{risks:[item.id]}):null;
  if(problem)block(item.id,`is an open risk in ${item.riskOf}, and its acceptance ${problem}`);
 }
 for(const item of obligations.values())if(item.blocks!=='activation')block(item.id,'must be finished before development');

 if(target.id===ACTIVATION_GATE)for(const item of obligations.values()){
  const status=(nodes.get(item.id)??gates.get(item.id))?.status;
  if(proven(status))continue;
  // Independent review cannot be settled by a decision, whoever makes it.
  const problem=item.disposition===undefined?null:item.ownerMaySettle!==true?'cannot replace independent review':refusal(item.disposition,'obligation-disposition',{obligations:[item.id]});
  if(item.disposition===undefined||problem)block(item.id,'is due at activation: '+item.remaining+(problem?` The disposition was refused: it ${problem}`:''));
 }
 // An activation gate opens nothing by itself. It also needs the owner's own decision for exactly that gate.
 if(target.ownerRole==='Owner'){
  const problem=gateRefusal(target);
  if(problem)block(id,problem);
 }
 return [...found.values()];
}
/** Why two packages may not be worked on at once, or null when they may. Every condition needs evidence, and the requirement itself must be verified. */
export function parallelProblem({matrix,requirements}){
 const status=requirements.gates.find(gate=>gate.id===CLAIM_ENFORCEMENT)?.status;
 const conditions=matrix.nodes.find(node=>node.id===ACTIVATION_GATE)?.openRequirements?.find(item=>item.id===CLAIM_ENFORCEMENT)?.conditions;
 if(!Array.isArray(conditions)||!conditions.length)return 'has no list of conditions';
 const open=conditions.filter(item=>typeof item.evidence!=='string'||!item.evidence.trim()).map(item=>item.id);
 if(open.length)return 'has no evidence yet for '+open.join(', ');
 return proven(status)?null:'is '+(status??'missing')+', not verified';
}
/** `alongside` names the packages that are being worked on now. */
export function eligibility(id,governance,{alongside=[]}={}){
 const list=blockers(id,governance),others=alongside.filter(name=>name!==id&&name!==RECORDS),problem=id!==RECORDS&&others.length?parallelProblem(governance):null;
 if(problem)list.push({id:CLAIM_ENFORCEMENT,why:`${problem}, so ${id} may not start while ${others.join(', ')} is in progress`});
 const status=governance.matrix.nodes.find(node=>node.id===id)?.status;
 return {id,status,state:list.length?'blocked':finished(status)?'done':'eligible',blockers:list};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2),at=args.indexOf('--ref'),local=args.includes('--working-tree'),ref=local?undefined:at>=0?args.splice(at,2)[1]:'origin/main';
 const beside=args.indexOf('--alongside'),alongside=beside>=0?(args.splice(beside,2)[1]??'').split(',').filter(Boolean):[];
 const names=args.filter(arg=>!arg.startsWith('--'));
 try{
  if(!names.length&&!args.includes('--all'))throw Error('Name a package, such as ML01, or use --all.');
  const governance=loadGovernance({ref});
  if(beside>=0&&!(alongside.length&&alongside.every(name=>governance.matrix.nodes.some(node=>node.id===name&&node.workstream==='ml-studio'))))throw Error('Name the packages in progress, such as --alongside ML06.');
  console.log('Source: '+(ref?`${ref} at ${execFileSync('git',['rev-parse',ref],{cwd:ROOT,encoding:'utf8'}).trim()}`:'files on disk. These do not authorize a claim until they are merged.'));
  const list=names.length?names:governance.matrix.nodes.filter(node=>node.workstream==='ml-studio').map(node=>node.id);
  let blocked=false;
  for(const name of list){
   const result=eligibility(name,governance,{alongside});blocked||=result.state!=='eligible';
   console.log(`${result.id}: ${result.state}`);
   for(const item of names.length?result.blockers:result.blockers.slice(0,2))console.log(`  - ${item.id} ${item.why}`);
   if(!names.length&&result.blockers.length>2)console.log(`  - and ${result.blockers.length-2} more`);
  }
  const parallel=parallelProblem(governance);
  if(parallel)console.log(`One package at a time: ${CLAIM_ENFORCEMENT} ${parallel}. Check the claim by hand just before each merge.`);
  if(names.length&&blocked)process.exitCode=1;
 }catch(error){console.error(error.message);process.exitCode=2;}
}
