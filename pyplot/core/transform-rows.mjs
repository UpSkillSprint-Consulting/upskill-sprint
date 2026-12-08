import {array,bounded,choices,compatible,compare,fail,fields,key,newColumn,numberType,requireRule,scalar,temporalType,types,validator} from './transform-contract.mjs';
import {compileExpression,compilePredicate,domain,mathValue} from './transform-expression.mjs';
import {numericProfile} from './profile-numeric.mjs';
import {binaryInteger,roundedBinaryRatio} from './profile-binary.mjs';

const states=['missing','invalid','unresolved','censored'];
const identity=row=>row;
export function fieldColumn(field,read=field.read,overrides={}){
 const {id,...metadata}=field.column;
 return {column:{...metadata,...(field.inheritPolicy?{validationPolicy:field.policy}:{}),...overrides},
  origins:[field.origin],storedType:field.storedType,read};
}
export const derivedColumn=(name,type,read,origins=[],unit)=>({column:newColumn(name,type,unit),origins,read,strict:true});
export function single(ctx,columns,order){
 const source=ctx.inputs[0],at=order?index=>order[index]:identity;
 return {columns,rows:order?.length??source.dataset.rowCount,value:(row,col)=>columns[col].read(at(row)),
  source:(row,slot)=>slot===0?at(row):null,sourceIndex:at};
}
const selectColumns=(ctx,ids,min=1,max=2000)=>{
 const list=array(ids,min,max,'Choose the required number of distinct variables');
 requireRule(new Set(list).size===list.length,'Select distinct variables');
 return list.map(id=>ctx.field(id));
};
const readValid=(field,row)=>{
 const value=field.read(row);
 return field.state(row)==='valid'&&compatible(field.type,value)?value:null;
};
const typedKey=(a,row)=>key(a.map(f=>readValid(f,row)));
export async function scanRows(ctx,fn,slot=0){
 const size=ctx.inputs[slot].dataset.rowCount;
 for(let row=0;row<size;row++){
  fn(row);
  if((row+1)%1024===0)await ctx.check(1024);
 }
 await ctx.check(size%1024);
}

export async function filter(ctx,p){
 fields(p,['predicate']);
 const include=compilePredicate(p.predicate,ctx.field),rows=[];
 let unknown=0;
 await scanRows(ctx,row=>{const result=include(row);if(result===true)rows.push(row);else if(result===null)unknown++;});
 return {...single(ctx,ctx.columns(),Uint32Array.from(rows)),details:{matched:rows.length,unknownRows:unknown,
  retainedFraction:ctx.inputs[0].dataset.rowCount?rows.length/ctx.inputs[0].dataset.rowCount:null,
  excludedFraction:ctx.inputs[0].dataset.rowCount?1-rows.length/ctx.inputs[0].dataset.rowCount:null,
  rejected:ctx.inputs[0].dataset.rowCount-rows.length-unknown}};
}

export async function removeMissing(ctx,p){
 fields(p,['columnIds','mode','threshold']);
 const selected=selectColumns(ctx,p.columnIds),mode=choices(p.mode??'any',['any','all','threshold','complete'],'Choose a supported missing-row rule');
 const threshold=p.threshold??1;
 if(mode==='threshold')requireRule(bounded(threshold,1,selected.length),'Enter a missing count within the selected width');
 const rows=[];
 await scanRows(ctx,row=>{
  const ignored=selected.reduce((n,f)=>n+Number(mode==='complete'?readValid(f,row)===null:f.state(row)==='missing'),0);
  if(ignored<(mode==='all'?selected.length:mode==='threshold'?threshold:1))rows.push(row);
 });
 return single(ctx,ctx.columns(),Uint32Array.from(rows));
}

export async function uniqueRows(ctx,p){
 fields(p,['columnIds','keep']);
 const selected=selectColumns(ctx,p.columnIds,1,8),keep=choices(p.keep??'first',['first','last'],'Choose which duplicate occurrence to keep');
 const seen=new Map(),rows=[];let textUnits=0,repeats=0;
 await scanRows(ctx,row=>{
  const values=selected.map(field=>readValid(field,row));
  if(values.includes(null)){rows.push(row);return;}
  const k=key(values),existing=seen.get(k);
  if(existing!==undefined){repeats++;if(keep==='last')rows[existing]=row;return;}
  textUnits+=k.length;
  requireRule(seen.size<100000&&textUnits<=4000000,'Selected duplicate keys exceed the resource budget','DATASET_LIMIT');
  seen.set(k,rows.length);rows.push(row);
 });
 const order=Uint32Array.from(rows);
 if(keep==='last'){await ctx.check(0,true);order.sort();await ctx.check(0,true);}
 return {...single(ctx,ctx.columns(),order),details:{removedDuplicates:repeats}};
}

function keysForSort(ctx,keys){
 const seen=new Set();
 return array(keys,1,12,'Choose up to 12 sorting variables').map(item=>{
  fields(item,['columnId','direction','missing','ignoreCase']);
  const f=ctx.field(item.columnId);
  requireRule(!seen.has(f.column.id),'Choose distinct sorting variables');
  seen.add(f.column.id);
  const dir=choices(item.direction??'asc',['asc','desc'],'Choose ascending or descending')==='asc'?1:-1;
  const placement=choices(item.missing??'last',['first','last'],'Choose missing placement')==='first'?-1:1;
  requireRule(item.ignoreCase===undefined||typeof item.ignoreCase==='boolean','Invalid case handling');
  const levels=f.column.roles.includes('ordinal')?f.column.levels:null;
  const indices=levels?new Map(levels.map((v,i)=>[key([v]),i])):null;
  return {f,dir,placement,ignoreCase:item.ignoreCase,indices};
 });
}
function compareOrder(a,b,criteria){
 for(const c of criteria){
  const av=c.values[a],bv=c.values[b],as=c.status[a],bs=c.status[b];
  if(as!==bs){if(as===0||bs===0)return as===0?-c.placement:c.placement;return as-bs;}
  if(as)continue;
  const al=c.indices?.get(key([av])),bl=c.indices?.get(key([bv]));
  const cmp=al===undefined&&bl===undefined?compare(av,bv):al===undefined?1:bl===undefined?-1:al-bl;
  if(cmp)return cmp*c.dir;
 }
 return 0;
}
async function sorted(ctx,keys,rows){
 const criteria=keysForSort(ctx,keys),size=ctx.inputs[0].dataset.rowCount;
 ctx.temporary(size*criteria.length*12+size*8);
 for(const c of criteria){
  c.values=new Array(size);c.status=new Uint8Array(size);
  await scanRows(ctx,row=>{
   const v=readValid(c.f,row);
   if(v===null)c.status[row]=Math.max(1,states.indexOf(c.f.state(row))+1);
   else c.values[row]=c.ignoreCase&&typeof v==='string'?v.toLowerCase():v;
  });
 }
 const order=rows??Uint32Array.from({length:size},(_,index)=>index);
 const compareRows=(a,b)=>compareOrder(a,b,criteria);
 // Bound the time in each native sort, then merge sorted runs cooperatively.
 const chunk=4096;
 for(let start=0;start<order.length;start+=chunk){
  order.subarray(start,Math.min(start+chunk,order.length)).sort((a,b)=>compareRows(a,b)||a-b);
  await ctx.check(0,true);
 }
 let from=order,to=new Uint32Array(order.length);
 for(let width=chunk;width<order.length;width*=2){
  for(let start=0;start<order.length;start+=2*width){
   const middle=Math.min(start+width,order.length),end=Math.min(start+2*width,order.length);
   let i=start,j=middle;
   for(let k=start;k<end;k++){
    to[k]=j>=end||i<middle&&compareRows(from[i],from[j])<=0?from[i++]:from[j++];
    if((k+1)%2048===0)await ctx.check(0);
   }
  }
  [from,to]=[to,from];
 }
 return {order:from,compareRows,valid:row=>criteria.every(c=>c.status[row]===0)};
}
export async function sort(ctx,p){
 fields(p,['keys']);
 const {order}=await sorted(ctx,p.keys);
 return single(ctx,ctx.columns(),order);
}
export async function rank(ctx,p){
 fields(p,['keys','mode','groupIds','outputName']);
 const mode=choices(p.mode??'sequence',['sequence','min','max','average','dense','ordinal'],'Choose a rank convention');
 const output=new Float64Array(ctx.inputs[0].dataset.rowCount).fill(NaN);
 const groups=p.groupIds===undefined?[]:selectColumns(ctx,p.groupIds,0,8);
 const selected=p.keys?.length?await sorted(ctx,p.keys):null;
 requireRule(mode==='sequence'||selected,'Specify ranking variables');
 const order=selected?.order??Uint32Array.from({length:output.length},(_,index)=>index);
 const partitions=new Map();
 for(let i=0;i<order.length;i++){
  const row=order[i];
  if(mode==='sequence'||selected.valid(row)){
   const g=typedKey(groups,row);
   if(!partitions.has(g))partitions.set(g,[]);
   partitions.get(g).push(row);
  }
  if((i+1)%2048===0)await ctx.check(0);
 }
 for(const bucket of partitions.values()){
  for(let i=0,dense=1;i<bucket.length;dense++){
   let end=i+1;
   if(!['sequence','ordinal'].includes(mode))while(end<bucket.length&&!selected.compareRows(bucket[i],bucket[end])){
    end++;if(end%2048===0)await ctx.check(0);
   }
   const value=mode==='dense'?dense:mode==='max'?end:mode==='average'?(i+1+end)/2:i+1;
   for(let j=i;j<end;j++){
    output[bucket[j]]=value;if((j+1)%2048===0)await ctx.check(0);
   }
   i=end;
  }
 }
 return single(ctx,[...ctx.columns(),derivedColumn(p.outputName,mode==='average'?'number':'integer',
  row=>Number.isNaN(output[row])?null:output[row])]);
}

export function columns(ctx,p){
 fields(p,['action','columnIds','name','columnId']);
 const action=choices(p.action,['keep','remove','reorder','rename','duplicate'],'Choose a column management operation');
 if(action==='rename'||action==='duplicate'){
  const source=ctx.field(p.columnId),name=newColumn(p.name,source.type).name;
  const result=ctx.columns();
  const column=fieldColumn(source,source.read,{name});
  const indices=ctx.inputs[0].fields.map(f=>f.index);
  if(action==='rename')result[source.index]=column;else{result.push(column);indices.push(source.index);}
  return {...single(ctx,result),shareColumns:indices};
 }
 const selected=selectColumns(ctx,p.columnIds);
 if(action==='reorder')requireRule(selected.length===ctx.inputs[0].fields.length,'Include every column in the requested order');
 const result=action==='remove'?ctx.inputs[0].fields.filter(f=>!selected.includes(f)):selected;
 requireRule(result.length,'Keep at least one column');
 return {...single(ctx,result.map(f=>fieldColumn(f))),shareColumns:result.map(f=>f.index)};
}
export function calculate(ctx,p){
 fields(p,['expression','outputName','type','unit']);
 const type=choices(p.type??'number',types,'Choose an output type');
 if(p.unit!==undefined)requireRule(typeof p.unit==='string'&&p.unit.trim()&&p.unit.length<=240,'Invalid output unit');
 const dependencies=new Set();
 const evaluate=compileExpression(p.expression,id=>{const f=ctx.field(id);dependencies.add(f.origin);return f;});
 return single(ctx,[...ctx.columns(),derivedColumn(p.outputName,type,evaluate,[...dependencies],p.unit)]);
}
export function convert(ctx,p){
 fields(p,['columnId','outputName','type','onFailure','policy']);
 const f=ctx.field(p.columnId),type=choices(p.type,types,'Choose the target type');
 const policy=p.policy??f.policy,validate=validator({type},policy,undefined);
 const onFailure=choices(p.onFailure??'reject',['reject','null'],'Choose a conversion failure policy');
 const details={converted:0,unchanged:0,sourceMissing:0,censored:0,failed:0};
 const converted=(value,result)=>{details[Object.is(value,result)?'unchanged':'converted']++;return result;};
 const failure=(message,warning='CONVERSION_FAILURE')=>{
  details.failed++;
  ctx.warn(warning);
  if(onFailure==='null')return null;
  domain(message);
 };
 return {...single(ctx,[...ctx.columns(),derivedColumn(p.outputName,type,row=>{
  const value=f.read(row),status=f.state(row);
  if(status==='missing'){details.sourceMissing++;return null;}
  if(status==='censored'){details.censored++;ctx.warn('CENSORED_EXCLUDED');return null;}
  if(type==='text')return converted(value,Object.is(value,-0)?'-0':String(value));
  const parsed=validate(value);
  if(f.column.roles.includes('identifier')&&typeof value==='string'&&numberType(type)&&
      (/^[+-]?0[0-9]/.test(value)||/^[-+]?\d{16,}$/.test(value))){
   return failure('Converting this identifier may lose digits or leading zeros','IDENTIFIER_CONVERSION_REJECTED');
  }
  const out=parsed.interpreted??value;
  if(parsed.state==='valid'&&compatible(type,out))return converted(value,out);
  return failure('A value does not match the requested target type');
 },[f.origin])]),details};
}

const mappedValue=(value)=>{requireRule(scalar(value),'Use a finite recoding value');return value;};
export function recode(ctx,p){
 fields(p,['columnId','outputName','type','mappings','ranges','conditions','unmatched','fallback']);
 const f=ctx.field(p.columnId),type=choices(p.type??'mixed',types,'Choose a target type');
 const unmatched=choices(p.unmatched??'keep',['keep','null','default','reject'],'Choose unmatched category behavior');
 const fallback=unmatched==='default'?mappedValue(p.fallback):null;
 const mappings=new Map();
 for(const row of array(p.mappings??[],0,256,'Too many value mappings')){
  fields(row,['from','to']);
  const k=key([mappedValue(row.from)]);
  requireRule(!mappings.has(k),'Duplicate recoding keys');mappings.set(k,mappedValue(row.to));
 }
 const ranges=array(p.ranges??[],0,128,'Too many recoding ranges').map(item=>{
  fields(item,['lower','upper','includeLower','includeUpper','value']);
  const lo=item.lower??-Infinity,hi=item.upper??Infinity;
  requireRule(typeof lo==='number'&&typeof hi==='number'&&lo<=hi&&
   (item.includeLower===undefined||typeof item.includeLower==='boolean')&&(item.includeUpper===undefined||typeof item.includeUpper==='boolean'),
   'Enter compatible recoding boundaries');
  return {lo,hi,il:item.includeLower!==false,iu:item.includeUpper===true,value:mappedValue(item.value)};
 }).sort((a,b)=>a.lo-b.lo||a.hi-b.hi);
 for(let i=1;i<ranges.length;i++){
  const a=ranges[i-1],b=ranges[i];
  requireRule(a.hi<b.lo||a.hi===b.lo&&!(a.iu&&b.il),'Recoding ranges overlap');
 }
 const conditions=array(p.conditions??[],0,24,'Too many recoding conditions').map(item=>{
  fields(item,['predicate','value']);return {match:compilePredicate(item.predicate,ctx.field),value:mappedValue(item.value)};
 });
 requireRule(mappings.size||ranges.length||conditions.length,'Supply a recoding rule');
 const read=row=>{
  const v=readValid(f,row);
  if(v===null)return null;
  const k=key([v]);
  if(mappings.has(k))return mappings.get(k);
  const range=typeof v==='number'&&ranges.find(r=>(v>r.lo||v===r.lo&&r.il)&&(v<r.hi||v===r.hi&&r.iu));
  if(range)return range.value;
  const condition=conditions.find(item=>item.match(row)===true);
  if(condition)return condition.value;
  if(unmatched==='reject')domain('An eligible observation does not match a recoding rule');
  return unmatched==='keep'?v:fallback;
 };
 return single(ctx,[...ctx.columns(),derivedColumn(p.outputName,type,read,[f.origin])]);
}

export async function numericValues(ctx,f,rows){
 const buffer=new Float64Array(rows?.length??ctx.inputs[0].dataset.rowCount);
 let n=0;
 for(let i=0;i<buffer.length;i++){
  const x=readValid(f,rows?rows[i]:i);
  if(typeof x==='number')buffer[n++]=x;
  if((i+1)%2048===0)await ctx.check(0);
 }
 return buffer.subarray(0,n);
}
export async function bin(ctx,p){
 fields(p,['columnId','outputName','method','boundaries','count']);
 const f=ctx.field(p.columnId),method=choices(p.method,['boundaries','width','quantile'],'Choose a binning method');
 requireRule(numberType(f.type),'Binning requires a numerical measurement');
 let edges;
 if(method==='boundaries'){
  edges=array(p.boundaries,2,81,'Choose 2 to 81 boundaries');
  requireRule(edges.every((v,i)=>typeof v==='number'&&(i===0||v>edges[i-1])),'Boundaries must strictly increase');
 }else{
  requireRule(bounded(p.count,1,80),'Choose one to 80 bins');
  const values=await numericValues(ctx,f);
  if(!values.length)edges=[];
  else if(method==='width'){
   const stats=await numericProfile(values,{bins:p.count},()=>ctx.check(0,true));
   edges=[stats.histogram.bins[0].lower,...stats.histogram.bins.map(b=>b.upper)];
  }else{
   const positions=Array.from({length:p.count+1},(_,i)=>i/p.count);
   edges=(await numericProfile(values,{percentiles:positions},()=>ctx.check(0,true))).quantiles.map(q=>q.value);
  }
  edges=[...new Set(edges)];
  if(edges.length<p.count+1)ctx.warn('BIN_BOUNDARIES_COLLAPSED');
 }
 const read=row=>{
  const value=readValid(f,row);
  if(value===null||!edges.length||value<edges[0]||value>edges.at(-1))return null;
  if(edges.length===1)return '['+String(edges[0])+']';
  let i=0;while(i<edges.length-2&&value>=edges[i+1])i++;
  return '['+edges[i]+', '+edges[i+1]+(i===edges.length-2?']':')');
 };
 return {...single(ctx,[...ctx.columns(),derivedColumn(p.outputName,'text',read,[f.origin])]),
  details:{boundaries:edges,requestedBins:method==='boundaries'?edges.length-1:p.count,actualBins:edges.length?Math.max(1,edges.length-1):0}};
}
export function encode(ctx,p){
 fields(p,['columnId','outputName','mode','levels']);
 const f=ctx.field(p.columnId),mode=choices(p.mode,['ordinal','oneHot'],'Choose ordinal or one-hot encoding');
 const levels=array(p.levels,1,80,'Choose 1 to 80 explicit levels');
 requireRule(levels.every(value=>value!==null&&compatible(f.type,value))&&new Set(levels.map(v=>key([v]))).size===levels.length,'Choose distinct compatible levels');
 const index=new Map(levels.map((v,i)=>[key([v]),i]));
 const cols=mode==='ordinal'?[derivedColumn(p.outputName,'integer',row=>{
  const v=readValid(f,row),i=index.get(key([v]));return i===undefined?null:i+1;
 },[f.origin])]:levels.map((v,i)=>derivedColumn(p.outputName+' '+(i+1),'boolean',row=>{
  const value=readValid(f,row);return value===null?null:Object.is(v,value);
 },[f.origin]));
 return single(ctx,[...ctx.columns(),...cols]);
}

export async function mathTransform(ctx,p){
 fields(p,['columnId','outputName','method','amount','lower','upper','constant']);
 const f=ctx.field(p.columnId);
 requireRule(numberType(f.type),'Choose a numeric measurement');
 const method=choices(p.method,['sampleZ','populationZ','minMax','robust','center','ln','log10','sqrt','reciprocal','abs',
  'power','offset','multiply','scale','boxCox','yeoJohnson'],'Choose a mathematical operation');
 const amount=p.amount??1, lower=p.lower??0,upper=p.upper??1;
 requireRule(Number.isFinite(amount)&&Number.isFinite(lower)&&Number.isFinite(upper),'Enter finite transformation parameters');
 if(method==='minMax')requireRule(lower<upper,'Enter an increasing output interval');
 const allowZero=choices(p.constant??'reject',['reject','null','zero'],'Choose a constant-data policy');
 let transform;
 if(['sampleZ','populationZ','minMax','robust','center'].includes(method)){
  const values=await numericValues(ctx,f);
  let scale=0,smallest=Infinity,minimum=Infinity,maximum=-Infinity;
  for(let i=0;i<values.length;i++){
   const x=values[i],absolute=Math.abs(x);
   scale=Math.max(scale,absolute);if(absolute)smallest=Math.min(smallest,absolute);
   minimum=Math.min(minimum,x);maximum=Math.max(maximum,x);
   if((i+1)%2048===0)await ctx.check(0);
  }
  scale=scale?2**Math.min(1023,Math.floor(Math.log2(scale))):1;
  const anchor=values.length?values[0]/scale:0;
  const relative=value=>value/scale-anchor;
  let exactCenter=null;
  const bits=new DataView(new ArrayBuffer(8));
  if(method==='center'&&smallest/scale<Number.EPSILON){
   const n=BigInt(values.length);let sum=0n;
   for(let i=0;i<values.length;i++){sum+=binaryInteger(values[i],bits);if((i+1)%2048===0)await ctx.check(0);}
   exactCenter=x=>roundedBinaryRatio(binaryInteger(x,bits)*n-sum,n,-1074);
  }
  for(let i=0;i<values.length;i++){values[i]=relative(values[i]);if((i+1)%2048===0)await ctx.check(0);}
  const profile=await numericProfile(values,{detail:method==='robust'?'distribution':'summary'},()=>ctx.check(0,true));
  const m=profile.metrics;
  if(!values.length)transform=()=>null;
  else if(method==='center')transform=x=>{
   if(!exactCenter)return (relative(x)-m.mean.value)*scale;
   const result=exactCenter(x);if(result.reason==='NUMERIC_OVERFLOW')domain('Centered value exceeds the finite range');
   if(result.reason)ctx.warn(result.reason);
   return result.value??0;
  };
  else{
   const center=(method==='minMax'?m.min:method==='robust'?m.median:m.mean).value;
   const spread=method==='minMax'?m.max.value-m.min.value:(method==='robust'?m.iqr:method==='sampleZ'?m.sampleStdDev:m.populationStdDev).value;
   const constant=()=>{if(allowZero==='reject')domain('This transform requires nonconstant observations and sufficient sample size');
    ctx.warn('CONSTANT_INPUT');return allowZero==='zero'?0:null;};
   const exactAffine=method==='minMax'&&minimum<maximum&&smallest/scale<Number.EPSILON;
   const minimumI=exactAffine?binaryInteger(minimum,bits):null, widthI=exactAffine?binaryInteger(maximum,bits)-minimumI:null;
   const lowerI=exactAffine?binaryInteger(lower,bits):null, spanI=exactAffine?binaryInteger(upper,bits)-lowerI:null;
   transform=x=>{if(!spread)return constant();
    if(exactAffine){
     const result=roundedBinaryRatio(lowerI*widthI+spanI*(binaryInteger(x,bits)-minimumI),widthI,-1074);
     if(result.reason)ctx.warn(result.reason);
     return result.value??0;
    }
    const scaled=(relative(x)-center)/spread;
    return method==='minMax'?lower*(1-scaled)+upper*scaled:scaled;};
  }
 }else if(method==='boxCox'||method==='yeoJohnson'){
  const power=(value,k)=>Math.abs(k*value)<Number.EPSILON?value:Math.expm1(k*value)/k;
  transform=method==='boxCox'?x=>{if(x<=0)domain('Box-Cox requires strictly positive measurements');return power(Math.log(x),amount);}:
   x=>x>=0?power(Math.log1p(x),amount):-power(Math.log1p(-x),2-amount);
 }else{
  const operation={reciprocal:x=>1/x,offset:x=>x+amount,multiply:x=>x*amount,scale:x=>x/amount,
   power:x=>x**amount}[method];
  transform=operation??(x=>mathValue(method,[x]));
 }
 const read=row=>{const value=readValid(f,row);if(value===null)return null;
  const result=transform(value);if(result!==null&&!Number.isFinite(result))domain('Transformation result exceeds the finite range');
  if(result===0&&(['reciprocal','power'].includes(method)&&value!==0||['multiply','scale'].includes(method)&&value!==0&&amount!==0))
   ctx.warn('NUMERIC_UNDERFLOW');
  return result;};
 return single(ctx,[...ctx.columns(),derivedColumn(p.outputName,'number',read,[f.origin],method==='center'||method==='offset'?f.column.unit:undefined)]);
}

export async function ordered(ctx,p){
 fields(p,['columnId','outputName','method','groupIds','keys','sourceOrder','offset']);
 const f=ctx.field(p.columnId),method=choices(p.method,['lag','lead','difference','percentage','sum','count'],'Choose an ordered operation');
 requireRule(p.sourceOrder===true||p.keys?.length,'Confirm source order or specify ordering variables');
 requireRule(['lag','lead','count'].includes(method)||numberType(f.type),'This operation requires numeric measurements');
 const offset=p.offset??1;
 requireRule(bounded(offset,1,500000),'Use a positive bounded offset');
 const groups=p.groupIds?selectColumns(ctx,p.groupIds,0,8):[];
 const size=ctx.inputs[0].dataset.rowCount,order=p.keys?.length?(await sorted(ctx,p.keys)).order:Uint32Array.from({length:size},(_,i)=>i);
 const buckets=new Map(),values=new Array(size);
 for(let i=0;i<order.length;i++){
  const row=order[i],k=typedKey(groups,row);
  if(!buckets.has(k))buckets.set(k,[]);
  buckets.get(k).push(row);
  if((i+1)%2048===0)await ctx.check(0);
 }
 for(const bucket of buckets.values()){
  let total=0,correction=0,count=0;
  for(let i=0;i<bucket.length;i++){
   const row=bucket[i],x=readValid(f,row),neighbor=bucket[i+(method==='lead'?offset:-offset)];
   const prior=neighbor===undefined?null:readValid(f,neighbor);
   if(x!==null){
    count++;
    if(method==='sum'){
     const next=total+x;
     correction+=Math.abs(total)>=Math.abs(x)?(total-next)+x:(x-next)+total;
     total=next;
    }
   }
   const delta=prior===null||x===null?null:x-prior;
   const percentage=prior===null||prior===0||x===null?null:100*(Number.isFinite(delta)?delta/Math.abs(prior):x/Math.abs(prior)-Math.sign(prior));
   values[row]=method==='lag'||method==='lead'?prior:method==='count'?count:x===null?null:method==='sum'?total+correction:
    method==='difference'?delta:percentage;
   if((i+1)%2048===0)await ctx.check(0);
  }
 }
 const type=['lag','lead'].includes(method)?f.type:method==='count'?'integer':'number';
 const column=['lag','lead'].includes(method)?fieldColumn(f,row=>values[row],{name:newColumn(p.outputName,type).name}):
  derivedColumn(p.outputName,type,row=>{const result=values[row];if(result!==null&&!Number.isFinite(result))domain('Ordered result exceeds finite range');return result;},[f.origin],
   ['difference','sum'].includes(method)?f.column.unit:undefined);
 return single(ctx,[...ctx.columns(),column]);
}
export const transformations={filter,removeMissing,uniqueRows,sort,rank,columns,calculate,convert,recode,bin,encode,math:mathTransform,ordered};
export {readValid,selectColumns,sorted,typedKey};
