// Turns one exact worksheet version into the typed columns that the ML worker takes. Every row that is left out is counted with its reason.
// Too much data is refused with the counts. Rows are never sampled, and no value is ever filled in here.
import {fingerprint} from '../contracts/base.mjs';
import {LIMITS} from '../contracts/limits.mjs';
import {CELL,matchRowRules,readMLProjection} from '../contracts/projection.mjs';
import {columnReader,refuseData} from './cells.mjs';
import {findRepeats} from './repeats.mjs';

/** Order matters: a row that fails twice is counted once, under the first reason. */
export const REASONS=Object.freeze(['filtered','missing-target','invalid-target','missing-group','missing-time','missing-weight','invalid-weight','censored','duplicate']);
const plural=(count,word)=>`${count.toLocaleString('en')} ${word}${count===1?'':'s'}`;
const known=state=>state!==CELL.missing&&state!==CELL.invalid;

/** Checks sizes that are known before reading anything. */
function checkWidth(config){
 const {roles}=config,columns=1+roles.predictors.length+['group','time','weight'].filter(name=>roles[name]!==null).length;
 return {columns,rows:Math.min(LIMITS.rows,Math.floor(LIMITS.cells/columns))};
}
/**
 * Reads every row once and decides which can be used. Returns the worksheet rows to use and the reason for each one that is left out.
 * It says nothing about the values in a column, because no split exists yet and some of these rows will be held back. Throws when a policy says "reject" and there is something to reject.
 */
export async function chooseRows({dataset,reader,config,rules,checkpoint,onProgress}){
 // Before any row is read: the target may not decide which rows are kept.
 matchRowRules(rules,config);
 const {roles,policies,task}=config,source={dataset,reader},total=dataset.rowCount,reasons=new Uint8Array(total),rows=[];
 const open=(columnId,as)=>columnId===null?null:columnReader({...source,columnId,as});
 const target=open(roles.target,task==='regression'?'number':'category'),group=open(roles.group,'group'),time=open(roles.time,'time'),weight=open(roles.weight,'number');
 const predictors=roles.predictors.map(item=>({...open(item.columnId,item.as==='numeric'?'number':'category'),as:item.as}));
 const problems=new Map(),reject=(key,row,say)=>{const item=problems.get(key);if(item)item.count++;else problems.set(key,{count:1,row,say});return 0;};
 const name=item=>`"${item.column.name}"`;
 /**
  * The worksheet can say that empty text or spaces are real text. A category needs a name that a person can see, so this is refused here.
  * It is never counted as missing, because the worksheet says that it is not.
  */
 const unnamed=(item,cell,row)=>{
  if(cell.state!==CELL.value||typeof cell.value!=='string'||cell.value.trim())return false;
  const empty=cell.value==='',setting=empty?'Empty text is missing':'Whitespace-only text is missing';
  reject((empty?'empty-':'spaces-')+item.column.id,row,count=>`${name(item)} is used as a category and has ${plural(count,'value')} of ${empty?'empty text':'only spaces'}. The validation settings of the worksheet count ${count===1?'it':'them'} as real text, but a category needs a visible name. Turn on "${setting}" there, or enter a name`);
  return true;
 };
 /** The reason number for one row, or 0 when it can be used. A rejected row also counts as 0, because the whole read will be refused. */
 const judge=row=>{
  if(reader.hidden(row))return 1;
  const aim=target.read(row).state;
  if(aim===CELL.below||aim===CELL.above)return policies.censored==='exclude-row'?8:reject('target-limit',row,count=>`${name(target)} is the target and has ${plural(count,'value')} below or above a detection limit. A target must be measured. Choose to leave those rows out`);
  if(aim!==CELL.value)return policies.missingTarget==='exclude'?aim===CELL.missing?2:3:reject('target',row,count=>`${name(target)} is the target and has ${plural(count,'row')} without a usable value`);
  if(task==='classification'&&unnamed(target,target.read(row),row))return 0;
  for(const [item,reason] of [[group,4],[time,5],[weight,6]]){
   if(!item)continue;
   const {state,value}=item.read(row),bad=item===weight&&(state!==CELL.missing&&(state!==CELL.value||value<0));
   if(state!==CELL.value||bad)return policies.missingRole==='exclude'?bad?7:reason:reject('role-'+reason,row,count=>`${name(item)} has ${plural(count,'row')} without a usable value`);
  }
  let limits=false;
  for(const item of predictors){
   const cell=item.read(row),{state}=cell;
   if(item.as==='category')unnamed(item,cell,row);
   if(state===CELL.below||state===CELL.above){
    if(policies.censored==='exclude-row')limits=true;
    // "Use the limit" is about amounts. A category has no place for one, so this is refused here and not found out later.
    else if(item.as==='category')reject('limit-'+item.column.id,row,count=>`${name(item)} is used as a category and has ${plural(count,'value')} below or above a detection limit, such as "<5". A category cannot hold a limit. ${['number','integer'].includes(item.column.type)?'Leave those rows out, or use the column as a number':'Leave those rows out. If these are names of categories, list them as the levels of the column in the worksheet'}`);
    else if(policies.censored==='reject')reject('limit-'+item.column.id,row,count=>`${name(item)} has ${plural(count,'value')} below or above a detection limit. Choose how to treat them`);
    else if(state===CELL.above&&policies.censored==='use-half-limit')reject('above-'+item.column.id,row,count=>`${name(item)} has ${plural(count,'value')} above a limit. Half the limit makes sense only below one`);
   }
   if(state===CELL.invalid&&policies.invalidPredictor==='reject')reject('invalid-'+item.column.id,row,count=>`${name(item)} has ${plural(count,'value')} that cannot be read. Correct them, or choose to treat them as blank`);
  }
  return limits?8:0;
 };
 for(let row=0;row<total;row++){
  if((row&511)===0){await checkpoint();if(row)onProgress?.(row,total);}
  const reason=judge(row);reasons[row]=reason;if(!reason)rows.push(row);
 }
 onProgress?.(total,total);
 const first=[...problems.values()][0];
 if(first)refuseData('ML_DATA_REJECTED',`${first.say(first.count)}. The first is in row ${(first.row+1).toLocaleString('en')}`);
 const rule=rules.duplicates;let repeats=null;
 if(rule){
  repeats=await findRepeats({source,rule,rows,timeOf:row=>time.read(row).value,checkpoint});
  for(const row of repeats.removed)reasons[row]=9;
 }
 const kept=repeats?.removed.length?rows.filter(row=>!reasons[row]):rows;
 if(!kept.length)refuseData('ML_DATA_EMPTY','No row can be used. Check the filter, the target and the rules for leaving rows out');
 const most=checkWidth(config);
 if(kept.length>most.rows)refuseData('ML_DATA_TOO_LARGE',`${plural(kept.length,'row')} can be used, and this browser version takes ${most.rows.toLocaleString('en')} with ${plural(most.columns,'column')}. Filter the worksheet or choose fewer columns. Rows are never dropped without asking`);
 const counts=new Uint32Array(REASONS.length+1);for(const reason of reasons)counts[reason]++;
 return {rows:Uint32Array.from(kept),reasons,repeats,excluded:REASONS.flatMap((reason,index)=>counts[index+1]?[{reason,count:counts[index+1]}]:[])};
}

const numbers=(read,rows,missing=NaN)=>{
 const values=new Float64Array(rows.length),flags=new Uint8Array(rows.length);
 rows.forEach((row,index)=>{const {state,value}=read(row);flags[index]=state;values[index]=known(state)?value:missing;});
 return {values,flags};
};
/** Category names in a fixed order: the worksheet's own order if it has one, then numbers by size, then text. */
function categories({column,read},rows){
 const names=new Map(),flags=new Uint8Array(rows.length),found=Array.from(rows,(row,index)=>{
  const {state,value}=read(row);flags[index]=state;
  if(!known(state))return null;
  if(value.length>LIMITS.levelCharacters)refuseData('ML_DATA_TOO_LARGE',`"${column.name}" has a value longer than ${LIMITS.levelCharacters} characters`);
  names.set(value,0);
  if(names.size>LIMITS.levels)refuseData('ML_DATA_TOO_LARGE',`"${column.name}" has more than ${LIMITS.levels.toLocaleString('en')} different values. It may be an identifier, not a category`);
  return value;
 });
 const order=new Map((column.levels??[]).map((level,index)=>[String(level),index])),place=value=>order.get(value)??Infinity,amount=['number','integer'].includes(column.type);
 const levels=[...names.keys()].sort((a,b)=>place(a)!==place(b)?place(a)-place(b):amount?Number(a)-Number(b):a<b?-1:a>b?1:0);
 levels.forEach((level,index)=>names.set(level,index+1));
 return {codes:Uint32Array.from(found,value=>value===null?0:names.get(value)),flags,levels};
}
/** Groups are only numbered. The worker needs to know which rows belong together, not what the group is called. */
function groupNumbers({column,read},rows){
 if(['number','integer'].includes(column.type))return numbers(read,rows);
 const seen=new Map();
 return {values:Float64Array.from(rows,row=>{const {value}=read(row);if(!seen.has(value))seen.set(value,seen.size+1);return seen.get(value);}),flags:new Uint8Array(rows.length)};
}
/** Which repeated rows belong together, numbered from 1 in the order of their first row. */
function linksOf(rows,{sets}){
 const place=new Map();sets.forEach((set,index)=>set.forEach(row=>place.set(row,index+1)));
 return Uint32Array.from(rows,row=>place.get(row)??0);
}
/** Builds the checked data for one run. The contract reads it again, so a mistake here is refused and not trained on. */
export async function projectRows({dataset,reader,config,rules,chosen,checkpoint}){
 const {roles,task}=config,{rows,repeats,excluded}=chosen,columns=[];
 const add=async(columnId,as,type,make)=>{await checkpoint(true);const item=columnReader({dataset,reader,columnId,as});columns.push({columnId,type,...make(item)});};
 const number=item=>numbers(item.read,rows),category=item=>categories(item,rows);
 await add(roles.target,task==='regression'?'number':'category',task==='regression'?'number':'category',task==='regression'?number:category);
 for(const {columnId,as} of roles.predictors)await add(columnId,as==='numeric'?'number':'category',as==='numeric'?'number':'category',as==='numeric'?number:category);
 if(roles.group!==null)await add(roles.group,'group','number',item=>groupNumbers(item,rows));
 if(roles.time!==null)await add(roles.time,'time','time',number);
 if(roles.weight!==null)await add(roles.weight,'number','number',number);
 return readMLProjection({kind:'ml-projection',schemaVersion:2,source:{datasetId:dataset.id,version:dataset.version},rowCount:rows.length,sourceRowCount:dataset.rowCount,
  rowIds:Array.from(rows,row=>reader.rowId(row)),filter:excluded.some(item=>item.reason==='filtered')?fingerprint(dataset.rowFilter):null,excluded,columns,
  rules,repeats:repeats&&repeats.counts,links:rules.duplicates?.mode==='keep-together'?linksOf(rows,repeats):null});
}
