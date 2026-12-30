// Answers one question for ML Studio: may this package start, and if not, what is in the way?
// The dependency matrix holds packages, gates and status. The ML00 ledger holds the owner's decisions.
// This file holds the only copy of the rules. Anything missing, unknown or out of date counts as a blocker.
//
// Usage: node scripts/pyplot-ml-eligibility.mjs ML01 [--ref origin/main | --working-tree]
//        node scripts/pyplot-ml-eligibility.mjs --all
// It reads origin/main unless told otherwise, so approvals in an unmerged pull request do not count. Run git fetch first.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT=fileURLToPath(new URL('..',import.meta.url)),FOLDER='docs/upskillsprint-plotly/';
const FILES={matrix:'DEPENDENCY_MATRIX.json',ledger:'ML00_BLOCKER_LEDGER.json',requirements:'MASTER_REQUIREMENTS.json'};
export const STATUSES=['proposed','implemented','verified','externally-blocked','activated'];
/** Where first-release obligations are kept, and where the ML01 to ML10 exception ends. */
export const ACTIVATION_GATE='ML-GATE-R5-ACTIVATION';

/** `ref` is a git revision. Leave it out to read the files on disk. */
export function loadGovernance({ref,root=ROOT}={}){
 const read=file=>ref?execFileSync('git',['show',`${ref}:${FOLDER}${file}`],{cwd:root,encoding:'utf8',maxBuffer:1e8,stdio:['ignore','pipe','pipe']}):readFileSync(root+'/'+FOLDER+file,'utf8');
 return Object.fromEntries(Object.entries(FILES).map(([key,file])=>[key,JSON.parse(read(file))]));
}
const finished=status=>['implemented','verified','activated'].includes(status);
const proven=status=>['verified','activated'].includes(status);

/** Why an owner decision cannot be relied on, or null when it can. */
export function decisionProblem(records,id){
 const record=id&&Object.hasOwn(records??{},id)?records[id]:null;
 if(!record)return 'has no recorded owner decision';
 if(record.supersededBy)return `relies on ${id}, which was replaced by ${record.supersededBy}`;
 if(record.state!=='approved')return `relies on ${id}, which is ${record.state??'not decided'}`;
 const dated=/^\d{4}-\d{2}-\d{2}$/.test(record.date??'')&&!Number.isNaN(Date.parse(record.date));
 if(!record.by||!record.source||!dated||!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(record.reference??''))return `relies on ${id}, which is incomplete`;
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
export function blockers(id,{matrix,ledger,requirements}){
 const broken=graphProblems(matrix);if(broken.length)return broken;
 const nodes=new Map(matrix.nodes.map(node=>[node.id,node])),target=nodes.get(id);
 if(target?.workstream!=='ml-studio')return [{id,why:'is not an ML Studio package'}];
 const rows=new Map(ledger.rows.map(row=>[row.id,row])),gates=new Map(requirements.gates.map(gate=>[gate.id,gate])),records=ledger.decisionRecords;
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
  const end=nodes.get(exception.endsAt),problem=decisionProblem(records,exception.record);
  if(!covers(exception.packages??[]))refused.push(`the exception on ${gate.id} does not cover ${id}`);
  else if(problem)refused.push(`the exception on ${gate.id} ${problem}`);
  else if(!end||finished(end.status))refused.push(`the exception on ${gate.id} has ended`);
  else for(const phase of exception.exempts??[])waived.add(phase);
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
    const problem=decisionProblem(records,node.authorization);
    if(problem)block(name,problem);
    else if(!records[node.authorization].gates?.includes(name))block(name,`relies on ${node.authorization}, which does not cover this gate`);
    else if(node.authorizedPackages&&!node.authorizedPackages.includes(id))block(name,`does not authorize ${id}`);
   }
   continue;
  }
  if(proven(node.status))continue;
  const decision=rows.get(name)?.ownerDecision,problem=decisionProblem(records,decision?.record);
  if(!decision||problem){block(name,problem??'has no recorded owner decision');continue;}
  if(decision.decision==='exception'){
   if(!/^phase-/.test(name))block(name,'is not a phase exit, so it cannot be waived');
   else if(!waived.has(name))block(name,'is not complete'+(refused.length?', and '+refused.join('; '):''));
  }
  else if(!['accepted','carried'].includes(decision.decision))block(name,'was '+(decision.decision??'not decided')+' by the owner');
  // Unfinished work may be passed only while something still tracks it.
  else if(node.status!=='implemented'&&!obligations.has(name))block(name,'is unfinished and nobody is tracking it');
 }
 // Every open requirement gate needs a stated treatment. A new or reworded blocker stops work until someone gives it one.
 for(const [name,gate] of gates){
  if(proven(gate.status))continue;
  if(!obligations.has(name)&&!activation?.openRequirements?.some(item=>item.id===name&&item.effect))block(name,'is open and has no stated effect on ML Studio');
 }
 for(const item of obligations.values())if(item.blocks!=='activation')block(item.id,'must be finished before development');

 if(target.id===ACTIVATION_GATE)for(const item of obligations.values()){
  const status=(nodes.get(item.id)??gates.get(item.id))?.status;
  if(!proven(status)&&decisionProblem(records,item.disposition))block(item.id,'is due at activation: '+item.remaining);
 }
 // An activation gate opens nothing by itself. It also needs the owner's own decision for exactly that gate.
 if(target.ownerRole==='Owner'){
  const problem=decisionProblem(records,target.authorization);
  if(problem)block(id,problem);
  else if(!records[target.authorization].gates?.includes(id))block(id,`relies on ${target.authorization}, which does not cover this gate`);
 }
 return [...found.values()];
}
export function eligibility(id,governance){
 const list=blockers(id,governance),status=governance.matrix.nodes.find(node=>node.id===id)?.status;
 return {id,status,state:list.length?'blocked':finished(status)?'done':'eligible',blockers:list};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const args=process.argv.slice(2),at=args.indexOf('--ref'),local=args.includes('--working-tree'),ref=local?undefined:at>=0?args.splice(at,2)[1]:'origin/main';
 const names=args.filter(arg=>!arg.startsWith('--'));
 try{
  if(!names.length&&!args.includes('--all'))throw Error('Name a package, such as ML01, or use --all.');
  const governance=loadGovernance({ref});
  console.log('Source: '+(ref?`${ref} at ${execFileSync('git',['rev-parse',ref],{cwd:ROOT,encoding:'utf8'}).trim()}`:'files on disk. These do not authorize a claim until they are merged.'));
  const list=names.length?names:governance.matrix.nodes.filter(node=>node.workstream==='ml-studio').map(node=>node.id);
  let blocked=false;
  for(const name of list){
   const result=eligibility(name,governance);blocked||=result.state!=='eligible';
   console.log(`${result.id}: ${result.state}`);
   for(const item of names.length?result.blockers:result.blockers.slice(0,2))console.log(`  - ${item.id} ${item.why}`);
   if(!names.length&&result.blockers.length>2)console.log(`  - and ${result.blockers.length-2} more`);
  }
  if(names.length&&blocked)process.exitCode=1;
 }catch(error){console.error(error.message);process.exitCode=2;}
}
