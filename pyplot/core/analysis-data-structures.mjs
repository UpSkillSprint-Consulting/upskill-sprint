import {DataError} from './data-error.mjs';
import {orderIndices} from './order-indices.mjs';
import {binaryInteger,roundedBinaryRatio} from './profile-binary.mjs';
import {compare,key} from './transform-contract.mjs';

const SLICE=2048,MAX_PARTITIONS=20000,MAX_KEY_UNITS=262144,MAX_EXAMPLES=4;
const noop=()=>{};
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const fail=(code,message)=>{throw new DataError(code,message);};
const absent=reason=>({value:null,reason});
const present=value=>({value});
const compareTyped=(a,b)=>a===b&&a===0?Number(Object.is(b,-0))-Number(Object.is(a,-0)):compare(a,b);
const indices=values=>Uint32Array.from(values);
const warning=(code,message)=>({code,message});

// Keep direct addressing for dense scopes and bound lookup storage for a
// sparse selection near the end of a large pinned dataset.
async function sourceSlots(rows,checkpoint){
 let span=0;
 for(let index=0;index<rows.length;index++){
  span=Math.max(span,rows[index]+1);
  if((index+1)%SLICE===0)await checkpoint();
 }
 if(span<=rows.length*4)return {size:span,at:row=>row};
 const slots=new Map();
 for(let index=0;index<rows.length;index++){
  slots.set(rows[index],index);
  if((index+1)%SLICE===0)await checkpoint();
 }
 return {size:rows.length,at:row=>slots.get(row)};
}

export function validateRoleValue(check,value){
 switch(check){
  case 'positive':return finite(value)&&value>0;
  case 'nonnegative':return finite(value)&&value>=0;
  case 'positive-integer':return Number.isSafeInteger(value)&&value>0;
  case 'nonnegative-integer':return Number.isSafeInteger(value)&&value>=0;
  default:return true;
 }
}

export function validateCountPair(defectiveCount,sampleSize){
 return validateRoleValue('nonnegative-integer',defectiveCount)&&validateRoleValue('positive-integer',sampleSize)&&defectiveCount<=sampleSize;
}

function declaration(levels){
 return levels?.length?new Map(levels.map((value,index)=>[key([value]),index])):null;
}

function valueOrder(a,b,levels){
 if(a===null||b===null)return Number(a===null)-Number(b===null);
 if(levels){
  const ai=levels.get(key([a]))??Infinity,bi=levels.get(key([b]))??Infinity;
  if(ai!==bi)return ai<bi?-1:1;
 }
 return compareTyped(a,b);
}

export async function orderAnalysisRows(rows,{keys=[],tiePolicy='allow',primaryTimeId,secondaryTimeId}={},get,checkpoint=noop){
 const source=indices(rows),criteria=keys.map(rule=>({...rule,ranks:declaration(rule.levels)}));
 const diagnostics={duplicateKeys:0,unresolvedTies:0,missingKeys:0,invalidKeys:0};
 const warnings=[];
 // Only build dense vectors for sorted columns. This avoids repeatedly applying
 // the source classifier during native comparison and merge sort.
 const needed=new Map(criteria.map(item=>[item.columnId,item]));
 for(const id of [primaryTimeId,secondaryTimeId])if(id&&!needed.has(id))needed.set(id,{columnId:id});
 if(!needed.size||!rows.length)return {rows:source,diagnostics,warnings};
 const slots=await sourceSlots(rows,checkpoint);
 const values=new Map([...needed.keys()].map(id=>[id,new Array(slots.size)]));
 for(let position=0;position<source.length;position++){
  const row=source[position],slot=slots.at(row);
  let missing=false,invalid=false;
  for(const [id,vector] of values){
   const cell=get(row,id);
   vector[slot]=cell.state==='valid'?cell.value:null;
   if(cell.state==='missing')missing=true;
   else if(cell.state!=='valid')invalid=true;
  }
  diagnostics.missingKeys+=Number(missing);
  diagnostics.invalidKeys+=Number(invalid);
  if((position+1)%SLICE===0)await checkpoint();
 }
 const compareOn=(a,b,rule)=>{
  const vector=values.get(rule.columnId),av=vector[slots.at(a)],bv=vector[slots.at(b)];
  const order=valueOrder(av,bv,rule.ranks);
  return av===null||bv===null||rule.direction!=='desc'?order:-order;
 };
 const compareRows=(a,b)=>{
  for(const rule of criteria){
   const order=compareOn(a,b,rule);
   if(order)return order;
  }
  return 0;
 };
 const ordered=criteria.length?await orderIndices(source,compareRows,checkpoint):source;
 if(primaryTimeId){
  const primary=needed.get(primaryTimeId),secondary=needed.get(secondaryTimeId);
  const needsSecondary=tiePolicy==='require-secondary';
  const grouped=criteria[0]?.columnId===primaryTimeId&&
   (!needsSecondary||!secondary||criteria[1]?.columnId===secondaryTimeId);
  const sequence=grouped?ordered:await orderIndices(indices(ordered),
   (a,b)=>compareOn(a,b,primary)||(needsSecondary&&secondary?compareOn(a,b,secondary):0),checkpoint);
  const primaryValues=values.get(primaryTimeId),secondaryValues=values.get(secondaryTimeId);
  let start=0;
  while(start<sequence.length){
   const initial=slots.at(sequence[start]),time=primaryValues[initial];
   if(time===null)break;
   let end=start+1,unresolved=needsSecondary&&(!secondaryValues||secondaryValues[initial]===null);
   while(end<sequence.length&&primaryValues[slots.at(sequence[end])]===time){
    if(needsSecondary&&secondaryValues){
     const current=secondaryValues[slots.at(sequence[end])],previous=secondaryValues[slots.at(sequence[end-1])];
     if(current===null||previous===null||compareTyped(current,previous)===0)unresolved=true;
    }
    end++;
    if(end%SLICE===0)await checkpoint();
   }
   const duplicates=end-start-1;
   diagnostics.duplicateKeys+=duplicates;
   if(duplicates>0&&unresolved)diagnostics.unresolvedTies+=duplicates;
   start=end;
   if(start%SLICE===0)await checkpoint();
  }
  if(diagnostics.duplicateKeys&&tiePolicy==='reject')
   fail('DUPLICATE_TIME','Duplicate time values violate the selected ordering policy');
  if(diagnostics.unresolvedTies)
   fail('UNRESOLVED_TIME_TIES','Tied times require available and distinct secondary order values');
  if(diagnostics.duplicateKeys&&tiePolicy==='warn')
   warnings.push(warning('DUPLICATE_TIME','Some observations have tied time values'));
 }
 if(diagnostics.missingKeys||diagnostics.invalidKeys)warnings.push(warning('INCOMPLETE_ORDER_KEYS','Retained missing or invalid ordering values sort after available keys'));
 return {rows:ordered,diagnostics,warnings};
}

const once=(left=[],right=[])=>[...new Set([...left,...right])];
const summaryLabel=values=>values.map(value=>value===null?'(missing)':typeof value==='string'?JSON.stringify(value):String(value)).join(' / ').slice(0,160);
const budget=()=>({count:0,text:0});

function checkedPartition({values,identity},allocated){
 allocated.count++;
 allocated.text+=identity.length;
 if(allocated.count>MAX_PARTITIONS||allocated.text>MAX_KEY_UNITS)
  fail('ANALYSIS_GROUP_LIMIT','Group and category identities exceed the bounded preparation budget');
 return {key:identity,values,label:summaryLabel(values),sourceCount:0,eligibleCount:0,examples:[]};
}

function table(columns,allocated){
 const lookup=new Map(),entries=[];
 const resolve=(row,get)=>{
  const values=[];
  for(const id of columns){
   const cell=get(row,id);
   if(cell.state!=='valid'&&cell.state!=='missing')return null;
   if(typeof cell.value==='string'&&cell.value.length>MAX_KEY_UNITS)
    fail('ANALYSIS_GROUP_LIMIT','A category identity exceeds the bounded preparation budget');
   values.push(cell.state==='missing'?null:cell.value);
  }
  return {values,identity:key(values)};
 };
 return {
  columns,entries,
  assign(row,get){
   const resolved=resolve(row,get);
   if(!resolved)return null;
   const {identity}=resolved;
   let entry=lookup.get(identity);
   if(!entry){
    entry={id:entries.length+1,...checkedPartition(resolved,allocated)};
    lookup.set(identity,entry);
    entries.push(entry);
   }
   entry.eligibleCount++;
   if(entry.examples.length<MAX_EXAMPLES)entry.examples.push(row);
   return entry;
  },
  countSource(row,get){
   const resolved=resolve(row,get);
   const entry=resolved?lookup.get(resolved.identity):null;
   if(entry)entry.sourceCount++;
   return entry;
  }
 };
}

function partitionOrder(table,order,categoryLevels,sameScope){
 const entries=table.entries;
 if(order!=='first'){
  const levels=table.columns.map(id=>order==='declared'?declaration(categoryLevels?.get(id)):null);
  entries.sort((left,right)=>{
   for(let index=0;index<levels.length;index++){
    const sorted=valueOrder(left.values[index],right.values[index],levels[index]);
    if(sorted)return sorted;
   }
   return left.id-right.id;
  });
 }
 for(const [index,entry] of entries.entries()){
  entry.order=index;
  if(sameScope)entry.sourceCount=entry.eligibleCount;
  entry.excludedCount=entry.sourceCount-entry.eligibleCount;
 }
 return entries;
}

async function collectEligibilityRows(scopeRows,eligibleRows,slots,checkpoint){
 const positions=new Uint32Array(slots.size);
 for(let index=0;index<scopeRows.length;index++){
  positions[slots.at(scopeRows[index])]=index+1;
  if((index+1)%SLICE===0)await checkpoint();
 }
 const sequencePositions=new Uint32Array(eligibleRows.length),sequenceGaps=new Uint32Array(eligibleRows.length);
 let previous=0;
 for(let index=0;index<eligibleRows.length;index++){
  const position=positions[slots.at(eligibleRows[index])];
  sequencePositions[index]=position;
  sequenceGaps[index]=Math.max(0,position-previous-1);
  previous=position;
  if((index+1)%SLICE===0)await checkpoint();
 }
 return {sequencePositions,sequenceGaps};
}

function countRun(entry,row,index,eligible){
 entry.sourceCount++;
 if(!eligible)return;
 entry.eligibleCount++;
 entry.lastEligiblePosition=index;
 if(entry.firstEligiblePosition===undefined)entry.firstEligiblePosition=index;
 if(entry.examples.length<MAX_EXAMPLES)entry.examples.push(row);
}

function endRuns(entries){
 for(const entry of entries){
  entry.excludedCount=entry.sourceCount-entry.eligibleCount;
  entry.empty=entry.eligibleCount===0;
  if(Object.hasOwn(entry,'expectedSize'))
   entry.incomplete=(entry.expectedSize!==null&&entry.expectedSize!==entry.sourceCount)||entry.excludedCount>0;
 }
 return entries;
}

async function temporalPartitions(scopeRows,eligibleRows,stageColumn,subgroupColumn,options,get,allocated,checkpoint){
 const fixed=options.subgroupMode==='fixed',expectedSize=fixed?options.subgroupSize:null;
 const hasSubgroup=Boolean(subgroupColumn||fixed),hasStage=Boolean(stageColumn);
 const subgroupIds=new Uint32Array(hasSubgroup?eligibleRows.length:0),stageIds=new Uint32Array(hasStage?eligibleRows.length:0);
 const subgroups=[],stages=[];
 if(fixed&&(!Number.isSafeInteger(expectedSize)||expectedSize<1))
  fail('INVALID_SUBGROUP_SIZE','Fixed subgroup size must be a positive integer');
 if(fixed&&Math.ceil(scopeRows.length/expectedSize)>MAX_PARTITIONS)
  fail('ANALYSIS_GROUP_LIMIT','The fixed-size subgroup count exceeds the bounded preparation budget');
 const needSequence=Boolean(hasSubgroup||hasStage||options.includeSequence||scopeRows.length!==eligibleRows.length);
 if(!needSequence)return {subgroupIds,stageIds,subgroups,stages,sequencePositions:new Uint32Array(),sequenceGaps:new Uint32Array()};
 const slots=await sourceSlots(scopeRows,checkpoint);
 const eligiblePositions=new Uint32Array(slots.size);
 for(let index=0;index<eligibleRows.length;index++){
  eligiblePositions[slots.at(eligibleRows[index])]=index+1;
  if((index+1)%SLICE===0)await checkpoint();
 }
 const {sequencePositions,sequenceGaps}=await collectEligibilityRows(scopeRows,eligibleRows,slots,checkpoint);
 let stage=null,previousStageKey=null;
 const stageFor=hasStage&&hasSubgroup?new Uint32Array(slots.size):null;
 if(hasStage){
  for(let index=0;index<scopeRows.length;index++){
   const row=scopeRows[index],slot=slots.at(row),cell=get(row,stageColumn);
   if(cell.state!=='valid'&&cell.state!=='missing'){
    stage=null;
    previousStageKey=null;
    if((index+1)%SLICE===0)await checkpoint();
    continue;
   }
   const value=cell.state==='missing'?null:cell.value,typed=key([value]);
   if(!stage||typed!==previousStageKey){
    const id=stages.length+1;
    stage={id,order:id-1,firstSourcePosition:index,...checkedPartition({values:[value],identity:String(id)+':'+typed},allocated)};
    previousStageKey=typed;
    stages.push(stage);
   }
   const position=eligiblePositions[slot];
   countRun(stage,row,position-1,position>0);
   if(position)stageIds[position-1]=stage.id;
   if(stageFor)stageFor[slot]=stage.id;
   if((index+1)%SLICE===0)await checkpoint();
  }
 }
 if(hasSubgroup){
  const subgroupRows=options.subgroupScopeRows??(options.subgroupOrder==='column-order'?scopeRows:
   await orderIndices(indices(scopeRows),(a,b)=>a-b,checkpoint));
  let group=null,lastKey=null,lastStage=null;
  for(let index=0;index<subgroupRows.length;index++){
   const row=subgroupRows[index],slot=slots.at(row),stageId=stageFor?.[slot]??0;
   const observed=fixed?null:get(row,subgroupColumn);
   if(observed&&observed.state!=='valid'){
    group=null;
    if((index+1)%SLICE===0)await checkpoint();
    continue;
   }
   const value=observed?.value??null,typed=key([value]);
   if(!group||stageId!==lastStage||(fixed?group.sourceCount>=expectedSize:typed!==lastKey)){
    const id=subgroups.length+1,values=[fixed?id:value];
    group={id,order:id-1,stageId,expectedSize,
     firstSourcePosition:index,...checkedPartition({values,identity:String(id)+':'+key(values)},allocated)};
    lastKey=typed;
    lastStage=stageId;
    subgroups.push(group);
   }
   const position=eligiblePositions[slot];
   countRun(group,row,position-1,position>0);
   if(position)subgroupIds[position-1]=group.id;
   if((index+1)%SLICE===0)await checkpoint();
  }
 }
 return {subgroupIds,stageIds,subgroups:endRuns(subgroups),stages:endRuns(stages),sequencePositions,sequenceGaps};
}

function amount(type,columnId){
 return columnId?{type,columnId,sourceCount:0,eligibleCount:0,positiveCount:0,zeroCount:0,invalidCount:0,missingCount:0,units:0n}:null;
}

function addAmount(target,observation,bits,eligible){
 if(!target)return;
 target.sourceCount++;
 if(observation?.state==='missing'){target.missingCount++;return;}
 const value=observation?.value,asInteger=target.type==='frequency';
 if(observation?.state!=='valid'||!validateRoleValue(asInteger?'nonnegative-integer':'nonnegative',value)){
  target.invalidCount++;
  return;
 }
 if(!eligible)return;
 target.eligibleCount++;
 if(value===0)target.zeroCount++;
 else target.positiveCount++;
 target.units+=asInteger?BigInt(value):binaryInteger(value,bits);
}

function finishAmount(target){
 if(!target)return null;
 const {units,...result}=target;
 const total=target.type==='frequency'?units>BigInt(Number.MAX_SAFE_INTEGER)?absent('UNSAFE_FREQUENCY_TOTAL'):present(Number(units)):
  roundedBinaryRatio(units,1n,-1074);
 return {...result,total:total.value,...(total.reason?{reason:total.reason}:{})};
}

export async function partitionAnalysisRows(scopeRows,eligibleRows,{roles,options={},groupOrder='first',categoryLevels},get,checkpoint=noop){
 const allocated=budget();
 const grouping=once(roles.group,roles.factor),facetColumns=once(once(roles.facet,roles.facetRow),roles.facetColumn);
 const colourMode=options.colourMode??'categorical',colourColumns=roles.colour??[],symbols=roles.symbol??[];
 const group=table(grouping,allocated),facet=table(facetColumns,allocated);
 const colour=table(colourMode==='continuous'?[]:colourColumns,allocated),symbol=table(symbols,allocated);
 const contexts=[group,facet,colour,symbol].map(view=>({view,ids:new Uint32Array(view.columns.length?eligibleRows.length:0)}));
 const [groupContext,facetContext,colourContext,symbolContext]=contexts;
 const weightColumn=roles.weight?.[0],frequencyColumn=roles.frequency?.[0],weightType=options.weightType??'analytical';
 const weight=amount(weightType,weightColumn),frequency=amount('frequency',frequencyColumn);
 const byGroup=new Map(),bits=new DataView(new ArrayBuffer(8)),sameScope=scopeRows.length===eligibleRows.length;
 let includedScope,isIncluded;
 if(!sameScope&&(weight||frequency)){
  const slots=await sourceSlots(scopeRows,checkpoint);
  includedScope=new Uint8Array(slots.size);
  isIncluded=row=>includedScope[slots.at(row)]===1;
  for(let position=0;position<eligibleRows.length;position++){
   includedScope[slots.at(eligibleRows[position])]=1;
   if((position+1)%SLICE===0)await checkpoint();
  }
 }
 const addAmounts=(row,groupId,eligible)=>{
  const observationWeight=weightColumn?get(row,weightColumn):null,observationFrequency=frequencyColumn?get(row,frequencyColumn):null;
  addAmount(weight,observationWeight,bits,eligible);
  addAmount(frequency,observationFrequency,bits,eligible);
  if(groupId&&(weight||frequency)){
   if(!byGroup.has(groupId))byGroup.set(groupId, {weight:amount(weightType,weightColumn),frequency:amount('frequency',frequencyColumn)});
   const groupAmount=byGroup.get(groupId);
   addAmount(groupAmount.weight,observationWeight,bits,eligible);
   addAmount(groupAmount.frequency,observationFrequency,bits,eligible);
  }
 };
 for(let position=0;position<eligibleRows.length;position++){
  const row=eligibleRows[position];
  for(const {view,ids} of contexts)if(ids.length)ids[position]=view.assign(row,get)?.id??0;
  if(sameScope&&(weight||frequency))addAmounts(row,groupContext.ids[position],true);
  if((position+1)%SLICE===0)await checkpoint();
 }
 if(!sameScope)for(let position=0;position<scopeRows.length;position++){
  const row=scopeRows[position];
  const groupId=grouping.length?group.countSource(row,get)?.id:null;
  for(const {view,ids} of contexts)if(ids.length&&view!==group)view.countSource(row,get);
  if(isIncluded)addAmounts(row,groupId,isIncluded(row));
  if((position+1)%SLICE===0)await checkpoint();
 }
 const warnings=[];
 if(symbol.entries.length>20)warnings.push(warning('HIGH_SYMBOL_CARDINALITY','Symbol cardinality may exceed the future renderer’s marker catalogue'));
 if(facet.entries.length>64)warnings.push(warning('HIGH_FACET_CARDINALITY','The selected facets create many observed panels'));
 const groups=partitionOrder(group,groupOrder,categoryLevels,sameScope);
 for(const entry of groups){
  const totals=byGroup.get(entry.id);
  if(totals){entry.weight=finishAmount(totals.weight);entry.frequency=finishAmount(totals.frequency);}
 }
 const stages=await temporalPartitions(scopeRows,eligibleRows,roles.stage?.[0],roles.subgroup?.[0],options,get,allocated,checkpoint);
 const memberships=[...contexts.map(context=>context.ids),stages.stageIds,stages.subgroupIds,stages.sequencePositions,stages.sequenceGaps];
 return {groups,facets:partitionOrder(facet,groupOrder,categoryLevels,sameScope),groupingColumns:grouping,facetColumns,
  groupIds:groupContext.ids,facetIds:facetContext.ids,colourIds:colourContext.ids,symbolIds:symbolContext.ids,
  ...stages,graphical:{colour:{mode:colourMode,columnIds:colourColumns,
   categories:partitionOrder(colour,colourMode==='ordered'?'declared':groupOrder,categoryLevels,sameScope)},
   symbol:{columnIds:symbols,categories:partitionOrder(symbol,groupOrder,categoryLevels,sameScope)},
   size:roles.size??[],label:roles.label??[],tooltip:roles.tooltip??[]},
  weights:finishAmount(weight),frequencies:finishAmount(frequency),warnings,
  trackedBytes:memberships.reduce((bytes,vector)=>bytes+vector.byteLength,allocated.count*384+allocated.text*6)};
}

const adapters=Object.freeze({
 histogram:Object.freeze(['univariate','grouped']),
 scatter:Object.freeze(['paired-vectors','grouped']),
 'box-plot':Object.freeze(['grouped','univariate']),
 correlation:Object.freeze(['matrix','paired-vectors']),
 regression:Object.freeze(['matrix']),
 sequence:Object.freeze(['ordered','univariate']),
 subgroup:Object.freeze(['subgrouped','ordered']),
 'count-exposure':Object.freeze(['count-exposure','grouped']),
 binomial:Object.freeze(['count-exposure','grouped']),
 'rare-event':Object.freeze(['count-exposure','ordered']),
 'factor-measurement':Object.freeze(['grouped','matrix'])
});

export function analysisOutputKind(schema,kind='auto'){
 const id=typeof schema==='string'?schema:schema.id;
 const kinds=Object.hasOwn(adapters,id)?adapters[id]:[];
 if(!kinds.length||kind!=='auto'&&!kinds.includes(kind))
  fail('INVALID_ANALYSIS_OUTPUT','The selected consumer does not support this output kind');
 return kind==='auto'?kinds[0]:kind;
}

// Binary64 operands are accumulated in integer subnormal units, as in the
// profiler. Weighted products use twice that precision until final rounding.
export async function summarizeAnalysisRows(rows,metrics,get,checkpoint=noop){
 const bits=new DataView(new ArrayBuffer(8));
 const states=metrics.map(metric=>({metric,validCount:0,minimum:Infinity,maximum:-Infinity,total:0n,denominator:0n}));
 for(let index=0;index<rows.length;index++){
  for(const state of states){
   const {operation,columnId,weightColumnId}=state.metric,row=rows[index];
   if(operation==='count'){state.validCount++;continue;}
   const cell=get(row,columnId);
   if(cell.state!=='valid')continue;
   if(operation==='valid-count'){state.validCount++;continue;}
   const value=cell.value;
   if(!finite(value))continue;
   if(operation==='frequency-total'){
    if(!validateRoleValue('nonnegative-integer',value))continue;
    state.total+=BigInt(value);
   }else if(operation==='weighted-mean'||operation==='weighted-sum'){
    const weight=get(row,weightColumnId);
    if(weight.state!=='valid'||!validateRoleValue('nonnegative',weight.value))continue;
    const units=binaryInteger(weight.value,bits);
    state.total+=binaryInteger(value,bits)*units;
    state.denominator+=units;
   }else if(operation==='sum'||operation==='mean'||operation==='weight-total'){
    if(operation==='weight-total'&&!validateRoleValue('nonnegative',value))continue;
    state.total+=binaryInteger(value,bits);
   }else if(operation==='min')state.minimum=Math.min(state.minimum,value);
   else if(operation==='max')state.maximum=Math.max(state.maximum,value);
   state.validCount++;
  }
  if((index+1)%SLICE===0)await checkpoint();
 }
 return states.map(({metric,validCount,minimum,maximum,total,denominator})=>{
  const {operation}=metric;
  let result;
  if(operation==='count'||operation==='valid-count')result=present(validCount);
  else if(!validCount&&['sum','weight-total','frequency-total','weighted-sum'].includes(operation))result=present(0);
  else if(!validCount)result=absent('NO_OBSERVATIONS');
  else if(operation==='min'||operation==='max')result=present(operation==='min'?minimum:maximum);
  else if(operation==='frequency-total')result=total>BigInt(Number.MAX_SAFE_INTEGER)?
   absent('UNSAFE_FREQUENCY_TOTAL'):present(Number(total));
  else if(operation==='weighted-mean')result=denominator?
   roundedBinaryRatio(total,denominator,-1074):absent('ZERO_TOTAL_WEIGHT');
  else if(operation==='weighted-sum')result=roundedBinaryRatio(total,1n,-2148);
  else result=roundedBinaryRatio(total,operation==='mean'?BigInt(validCount):1n,-1074);
  return {...metric,validCount,...result};
 });
}
