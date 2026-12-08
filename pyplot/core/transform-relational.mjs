import {array,bounded,choices,compare,compatible,fields,key,numberType,requireRule,signature,validator} from './transform-contract.mjs';
import {derivedColumn,fieldColumn,numericValues,readValid,scanRows,selectColumns,single,sorted,typedKey} from './transform-rows.mjs';
import {domain} from './transform-expression.mjs';
import {numericProfile} from './profile-numeric.mjs';

const MAX_KEYS=100000,MAX_KEY_TEXT=4000000,NO_ROW=0xffffffff;
const sameType=(a,b)=>a.type===b.type||numberType(a.type)&&numberType(b.type);
function checkMapBudget(ctx,map,keyText,size){
 requireRule(map.size<=MAX_KEYS&&keyText<=MAX_KEY_TEXT,'Too many distinct keys for the bounded transformation','DATASET_LIMIT');
 ctx.temporary(size*8+map.size*80+keyText*4);
}
const optionalSelection=(ctx,ids,slot)=>ids===undefined?ctx.inputs[slot].fields:
 array(ids,0,2000,'Invalid output column selection').map(id=>ctx.field(id,slot));
function uniqueNames(columns){
 const used=new Set();
 return columns.map(col=>{
  const base=col.column.name;
  let name=base,serial=2;
  while(used.has(name)){const suffix=' ('+serial+++')';name=base.slice(0,4096-suffix.length)+suffix;}
  used.add(name);
  return name===base?col:{...col,column:{...col.column,name}};
 });
}
function keys(ctx,pins,slot){
 const list=array(pins,1,8,'Select one to eight distinct key columns');
 requireRule(new Set(list).size===list.length,'Select distinct key columns');
 return list.map(id=>ctx.field(id,slot));
}
async function indexKeys(ctx,fields,slot,missingMatch){
 const groups=new Map();
 let keyText=0;
 const encoded=row=>{
  const values=[];
  for(const field of fields){
   const value=readValid(field,row);
   if(value===null&&(!missingMatch||field.state(row)!=='missing'))return null;
   values.push(value);
  }
  return key(values);
 };
 await scanRows(ctx,row=>{
  const item=encoded(row);
  if(item===null)return;
  let bucket=groups.get(item);
  if(!bucket){groups.set(item,bucket=[]);keyText+=item.length;checkMapBudget(ctx,groups,keyText,ctx.inputs[slot].dataset.rowCount);}
  bucket.push(row);
 },slot);
 return {groups,encoded,keyText};
}
export async function join(ctx,p){
 fields(p,['leftKeys','rightKeys','kind','leftColumns','rightColumns','missingMatch','retainRightKeys']);
 const kind=choices(p.kind??'inner',['inner','left','right','full','semi','anti'],'Choose a join type');
 const left=keys(ctx,p.leftKeys,0),right=keys(ctx,p.rightKeys,1);
 requireRule(left.length===right.length&&left.every((f,i)=>sameType(f,right[i])),'Corresponding keys must have compatible types');
 requireRule(p.missingMatch===undefined||typeof p.missingMatch==='boolean','Choose whether missing keys match');
 requireRule(p.retainRightKeys===undefined||typeof p.retainRightKeys==='boolean','Choose whether to retain right keys');
 const [li,ri]=ctx.inputs.map(input=>input.dataset.rowCount);
 const a=await indexKeys(ctx,left,0,p.missingMatch),b=await indexKeys(ctx,right,1,p.missingMatch);
 ctx.temporary((li+ri)*8+(a.groups.size+b.groups.size)*80+(a.keyText+b.keyText)*4);
 const leftOut=optionalSelection(ctx,p.leftColumns,0);
 const rightOut=['semi','anti'].includes(kind)?[]:optionalSelection(ctx,p.rightColumns,1)
  .filter(field=>p.retainRightKeys!==false||!right.includes(field));
 const columns=uniqueNames([...leftOut,...rightOut].map(f=>fieldColumn(f)));
 let matchRows=0,matchedKeys=0,matchedLeft=0,matchedRight=0,duplicateLeft=0,duplicateRight=0;
 let expandingLeft=false,expandingRight=false,done=0;
 for(const [k,group] of a.groups){
  if(group.length>1)duplicateLeft++;
  const other=b.groups.get(k);
  if(other){
   matchedKeys++;matchedLeft+=group.length;matchedRight+=other.length;matchRows+=group.length*other.length;
   expandingLeft||=group.length>1;expandingRight||=other.length>1;
  }
  if(++done%1024===0)await ctx.check(0);
 }
 for(const group of b.groups.values()){if(group.length>1)duplicateRight++;if(++done%1024===0)await ctx.check(0);}
 const unmatchedLeft=li-matchedLeft,unmatchedRight=ri-matchedRight;
 const sizes={inner:matchRows,left:matchRows+unmatchedLeft,right:matchRows+unmatchedRight,
  full:matchRows+unmatchedLeft+unmatchedRight,semi:matchedLeft,anti:unmatchedLeft};
 const rows=sizes[kind];
 ctx.budget(rows,columns.length,{lineageUnits:2*rows});
 if(expandingLeft&&expandingRight&&!['semi','anti'].includes(kind))ctx.warn('MANY_TO_MANY');
 if(p.missingMatch)ctx.warn('MISSING_KEYS_MATCH');
 const x=new Uint32Array(rows),y=new Uint32Array(rows);
 let offset=0;
 const append=(l,r)=>{x[offset]=l;y[offset++]=r;};
 const primary=kind==='right'?b:a,secondary=kind==='right'?a:b;
 for(let i=0;i<(kind==='right'?ri:li);i++){
  const k=primary.encoded(i),matches=k===null?null:secondary.groups.get(k);
  if(kind==='semi'||kind==='anti'){
   if(Boolean(matches)===(kind==='semi'))append(i,NO_ROW);
  }else if(matches){
   for(const j of matches){
    if(kind==='right')append(j,i);else append(i,j);
    if(offset%4096===0)await ctx.check(0);
   }
  }else if(kind!=='inner'){
   if(kind==='right')append(NO_ROW,i);else append(i,NO_ROW);
  }
  if((i+1)%1024===0)await ctx.check(0);
 }
 if(kind==='full')for(let i=0;i<ri;i++){
  const k=b.encoded(i);
  if(k===null||!a.groups.has(k))append(NO_ROW,i);
  if((i+1)%1024===0)await ctx.check(0);
 }
 requireRule(offset===rows,'Join preflight and execution cardinality differ');
 const source=(row,slot)=>{const i=(slot===0?x:y)[row];return i===NO_ROW?null:i;};
 return {rows,columns,source,retainedBytes:rows*8,value(row,col){
  const origin=columns[col].origins[0],index=source(row,origin.sourceSlot);
  return index===null?null:columns[col].read(index);
 },details:{leftRows:li,rightRows:ri,matchedKeys,duplicateLeft,duplicateRight,unmatchedLeft,unmatchedRight,matchedRows:matchRows,
  cardinality:expandingLeft&&expandingRight?'many-to-many':expandingLeft?'many-to-one':expandingRight?'one-to-many':'one-to-one',
  expansion:Math.max(li,ri)?rows/Math.max(li,ri):null}};
}

export function append(ctx,p){
 fields(p,['mapping','by','sourceName']);
 const [left,right]=ctx.inputs.map(x=>x.fields);
 const by=choices(p.by??'position',['position','name','mapping'],'Choose a schema alignment policy');
 let pairs;
 if(by==='mapping'){
  pairs=array(p.mapping,1,2000,'Choose explicit output mappings').map(item=>{
   fields(item,['left','right','name']);
   return {a:item.left===null?null:ctx.field(item.left),b:item.right===null?null:ctx.field(item.right,1),name:item.name};
  });
 }else{
  requireRule(left.length===right.length,'Input schema widths differ');
  if(by==='name')requireRule(new Set(right.map(f=>f.column.name)).size===right.length&&new Set(left.map(f=>f.column.name)).size===left.length,
   'Duplicate column names require explicit mapping');
  pairs=left.map((a,i)=>({a,b:by==='position'?right[i]:right.find(field=>field.column.name===a.column.name)}));
  requireRule(pairs.every(pair=>pair.b),'An input does not contain a mapped column');
 }
 const columns=pairs.map(({a,b,name})=>{
  requireRule(a||b,'A mapped column requires at least one source');
  if(a&&b){
   requireRule(sameType(a,b)&&(a.storedType===b.storedType||numberType(a.storedType)&&numberType(b.storedType))&&
    a.column.unit===b.column.unit&&signature(a.column.temporal)===signature(b.column.temporal)&&signature(a.policy)===signature(b.policy),
    'Append schema is incompatible. Convert or align the inputs explicitly.');
   if(a.column.type!==b.column.type){
    const col=fieldColumn(a,a.read,{type:'number'});
    return {...col,origins:[a.origin,b.origin],preserve:true};
   }
  }
  const source=a??b,col=fieldColumn(source,source.read,name===undefined?{}:{name});
  return {...col,origins:[a?.origin,b?.origin].filter(Boolean),preserve:true};
 });
 const a=ctx.inputs[0].dataset,b=ctx.inputs[1].dataset;
 if(p.sourceName!==undefined)columns.push(derivedColumn(p.sourceName,'text',()=>null));
 return {rows:a.rowCount+b.rowCount,columns,value(row,col){
  if(col===pairs.length)return row<a.rowCount?a.name:b.name;
  const pair=pairs[col];
  return row<a.rowCount?pair.a?.read(row)??null:pair.b?.read(row-a.rowCount)??null;
 },source:(row,slot)=>slot===0?(row<a.rowCount?row:null):(row<a.rowCount?null:row-a.rowCount)};
}
export function combine(ctx,p){
 fields(p,['confirmAlignment','leftColumns','rightColumns']);
 const [a,b]=ctx.inputs.map(input=>input.dataset.rowCount);
 requireRule(p.confirmAlignment===true,'Confirm row-position alignment');
 requireRule(a===b,'The two sources must have equal row counts');
 const columns=uniqueNames([...optionalSelection(ctx,p.leftColumns,0),...optionalSelection(ctx,p.rightColumns,1)].map(field=>fieldColumn(field)));
 ctx.warn('ROW_POSITION_ALIGNMENT');
 return {rows:a,columns,value:(row,col)=>columns[col].read(row),source:row=>row};
}

export function stack(ctx,p){
 fields(p,['valueIds','idIds','valueName','labelName','type','order']);
 const ids=selectColumns(ctx,p.idIds??[],0,2000),values=selectColumns(ctx,p.valueIds);
 requireRule(ids.every(id=>!values.includes(id)),'Retained and stacked variables must be distinct');
 const type=choices(p.type??values[0].type,[values[0].type,'mixed'],'Choose the shared type or mixed output');
 requireRule(type==='mixed'||values.every(f=>sameType(f,values[0])&&(f.storedType===values[0].storedType||
  numberType(f.storedType)&&numberType(values[0].storedType))&&f.column.unit===values[0].column.unit&&
  signature(f.column.temporal)===signature(values[0].column.temporal)&&signature(f.policy)===signature(values[0].policy)),
  'Stack compatible columns or choose mixed output');
 const sequence=choices(p.order??'row',['row','column'],'Choose row-major or column-major ordering');
 const n=ctx.inputs[0].dataset.rowCount,source=row=>sequence==='row'?Math.floor(row/values.length):row%n;
 const from=row=>sequence==='row'?row%values.length:Math.floor(row/n);
 const common=values.some(f=>f.type==='number')&&type==='integer'?'number':type;
 const valueCol=common==='mixed'?derivedColumn(p.valueName,common,()=>null,values.map(f=>f.origin)):
  {...fieldColumn(values[0],values[0].read,{type:common,name:p.valueName}),origins:values.map(f=>f.origin),preserve:true};
 const labels=uniqueNames(values.map(f=>fieldColumn(f))).map(f=>f.column.name);
 const columns=[...ids.map(f=>fieldColumn(f)),derivedColumn(p.labelName,'text',()=>null,values.map(f=>f.origin)),valueCol];
 return {rows:n*values.length,columns,source,sourceColumn:row=>values[from(row)].index,lineageUnits:2*n*values.length,
  value(row,col){if(col<ids.length)return ids[col].read(source(row));return col===ids.length?labels[from(row)]:values[from(row)].read(source(row));}};
}

async function groupsFor(ctx,columns,includeMissing){
 const map=new Map();let units=0,count=0;
 await scanRows(ctx,row=>{
  const values=[];
  for(const f of columns){
   const value=readValid(f,row);
   if(value===null&&(f.state(row)!=='missing'||!includeMissing))return;
   values.push(value);
  }
  const k=key(values);
  let bucket=map.get(k);
  if(!bucket){map.set(k,bucket={rows:[],values});units+=k.length;checkMapBudget(ctx,map,units,ctx.inputs[0].dataset.rowCount);}
  count++;bucket.rows.push(row);
 });
 if(!map.size&&!columns.length)map.set('[]',{rows:[],values:[]});
 return {groups:[...map.values()],count};
}
const metrics=new Map([
 ['sum','sum'],['mean','mean'],['median','median'],['min','min'],['max','max'],['range','range'],
 ['sampleSD','sampleStdDev'],['populationSD','populationStdDev'],['sampleVariance','sampleVariance'],
 ['populationVariance','populationVariance'],['standardError','standardError'],['iqr','iqr'],['percentile','quantiles']
]);
async function summarize(ctx,field,rows,method,probability){
 if(method==='count')return rows.length;
 let missing=0,invalid=0,valid=0,first=null,last=null;
 const distinct=method==='distinct'?new Set():null;
 let units=0;
 for(let i=0;i<rows.length;i++){
  const row=rows[i],status=field.state(row),value=readValid(field,row);
  missing+=Number(status==='missing');
  invalid+=Number(status==='invalid'||status==='unresolved');
  if(value!==null){
   if(!valid)first=value;
   last=value;valid++;
   if(distinct){
    const k=key([value]);if(!distinct.has(k)){units+=k.length;distinct.add(k);}
    requireRule(distinct.size<=MAX_KEYS&&units<=MAX_KEY_TEXT,'Too many unique values for exact distinct counts','DATASET_LIMIT');
   }
  }
  if((i+1)%2048===0)await ctx.check(0);
 }
 const simple={valid,missing,invalid,distinct:distinct?.size,first,last};
 if(Object.hasOwn(simple,method))return simple[method];
 if(!valid)return null;
 requireRule(numberType(field.type),'The selected statistic requires a numeric measurement');
 const numeric=await numericValues(ctx,field,rows);
 const profile=await numericProfile(numeric,{detail:['median','percentile','iqr'].includes(method)?'distribution':'summary',
  percentiles:method==='percentile'?[probability]:[]},()=>ctx.check(0,true));
 const metric=method==='percentile'?profile.quantiles[0]:profile.metrics[metrics.get(method)];
 if(metric?.value==null&&metric?.reason)ctx.warn(metric.reason);
 return metric?.value??null;
}
const statisticalMethods=['count','valid','missing','invalid','distinct','first','last',...metrics.keys()];
export async function aggregate(ctx,p){
 fields(p,['groupIds','metrics','includeMissing','order']);
 const groups=selectColumns(ctx,p.groupIds??[],0,8);
 const fieldsFor=array(p.metrics,1,32,'Choose one to 32 summary statistics').map(item=>{
  fields(item,['columnId','method','name','probability']);
  const method=choices(item.method,statisticalMethods,'Choose an available statistic');
  const field=method==='count'?null:ctx.field(item.columnId);
  if(metrics.has(method))requireRule(numberType(field.type),'Choose a numeric measurement for this statistic');
  if(method==='percentile')requireRule(typeof item.probability==='number'&&item.probability>=0&&item.probability<=1,'Choose a percentile probability');
  let type=metrics.has(method)?'number':'integer';
  if(method==='first'||method==='last')type=field.type;
  const unit=field&&(['mean','median','min','max','first','last','range','iqr','sampleSD','populationSD','standardError','percentile','sum'].includes(method))?field.column.unit:undefined;
  return {method,field,probability:item.probability,output:derivedColumn(item.name,type,()=>null,field?[field.origin]:[],unit)};
 });
 requireRule(p.includeMissing===undefined||typeof p.includeMissing==='boolean','Choose missing group semantics');
 const {groups:buckets,count}=await groupsFor(ctx,groups,p.includeMissing===true);
 if(p.order==='key')buckets.sort((a,b)=>{for(let i=0;i<a.values.length;i++){const n=compare(a.values[i],b.values[i]);if(n)return n;}return 0;});
 else choices(p.order??'first',['first'],'Choose group order');
 const columns=[...groups.map(f=>fieldColumn(f)),...fieldsFor.map(item=>item.output)];
 ctx.budget(buckets.length,columns.length,{lineageUnits:buckets.length+count+1});
 const retainedBytes=buckets.length*(columns.length*8+80)+count*8;
 ctx.temporary(retainedBytes);
 const results=[];
 for(const group of buckets){
  const values=[];
  for(const field of fieldsFor)values.push(await summarize(ctx,field.field,group.rows,field.method,field.probability));
  results.push([...group.values,...values]);
  if(results.length%256===0)await ctx.check(0);
 }
 return {rows:results.length,columns,memberCount:count,lineageUnits:results.length+count+1,retainedBytes,members:row=>buckets[row].rows,
  value:(row,col)=>results[row][col],details:{groups:results.length,excludedRows:ctx.inputs[0].dataset.rowCount-count}};
}

export async function pivot(ctx,p){
 fields(p,['idIds','keyId','valueId','policy','levels','prefix','includeMissing']);
 const ids=selectColumns(ctx,p.idIds??[],0,8),keyField=ctx.field(p.keyId),valueField=ctx.field(p.valueId);
 requireRule(keyField!==valueField&&ids.every(f=>f!==keyField&&f!==valueField),'Choose separate grouping, category and value variables');
 const method=choices(p.policy??'reject',['reject','first','last','sum','mean','median','count','min','max'],'Choose a pivot duplicate policy');
 if(metrics.has(method))requireRule(numberType(valueField.type),'Choose a numeric pivot value for this statistic');
 const groups=new Map(),categories=new Map();
 let groupText=0,categoriesText=0,members=0,duplicates=0;
 const explicit=p.levels!==undefined;
 if(explicit)for(const value of array(p.levels,1,256,'Choose up to 256 pivot levels')){
  requireRule(value!==null&&compatible(keyField.type,value),'Pivot levels must match the variable type');
  const k=key([value]);requireRule(!categories.has(k),'Pivot levels must be distinct');categories.set(k,value);
 }
 await scanRows(ctx,row=>{
  const value=readValid(keyField,row);
  if(value===null)return;
  const k=key([value]);
  if(!categories.has(k)){
   if(explicit){ctx.warn('PIVOT_LEVEL_EXCLUDED');return;}
   categories.set(k,value);categoriesText+=k.length;
   requireRule(categories.size<=256&&categoriesText<=MAX_KEY_TEXT,'Too many pivot categories','DATASET_LIMIT');
  }
  const groupValues=ids.map(f=>readValid(f,row));
  if(groupValues.some((v,i)=>v===null&&(p.includeMissing!==true||ids[i].state(row)!=='missing')))return;
  const groupKey=key(groupValues);
  let group=groups.get(groupKey);
  if(!group){groups.set(groupKey,group={values:groupValues,cells:new Map(),rows:[]});groupText+=groupKey.length;
   checkMapBudget(ctx,groups,groupText,ctx.inputs[0].dataset.rowCount);}
  let bucket=group.cells.get(k);
  if(!bucket)group.cells.set(k,bucket=[]);
  else{duplicates++;if(method==='reject')domain('Pivot contains multiple observations for one output cell');}
  members++;bucket.push(row);group.rows.push(row);
 });
 requireRule(categories.size>0||ids.length>0,'No output columns remain for this pivot');
 const columns=uniqueNames([...ids.map(f=>fieldColumn(f)),...[...categories.values()].map(value=>{
  const name=((p.prefix??'')+String(value)).slice(0,230);
  return derivedColumn(name.trim()||'Blank',method==='count'?'integer':metrics.has(method)?'number':valueField.type,
   ()=>null,[keyField.origin,valueField.origin],method==='count'?undefined:valueField.column.unit);
 })]);
 const buckets=[...groups.values()];
 ctx.budget(buckets.length,columns.length,{lineageUnits:members+buckets.length+1});
 const retainedBytes=buckets.length*(columns.length*8+128)+members*32;
 ctx.temporary(retainedBytes);
 const values=[];
 for(const group of buckets){
  const row=[...group.values];
  for(const k of categories.keys()){
   const bucket=group.cells.get(k);
   row.push(bucket?await summarize(ctx,valueField,bucket,method==='reject'?'first':method):method==='count'?0:null);
  }
  values.push(row);
  if(values.length%256===0)await ctx.check(0);
 }
 return {rows:values.length,columns,value:(row,col)=>values[row][col],members:row=>buckets[row].rows,memberCount:members,
  lineageUnits:members+buckets.length+1,retainedBytes,details:{duplicateCells:duplicates,pivotLevels:categories.size}};
}

async function imputationEstimate(ctx,f,rows,method){
 if(method==='mode'){
  const counts=new Map();let winner=null,size=0;
  for(let i=0;i<rows.length;i++){
   const value=readValid(f,rows[i]);
   if(value!==null){
    const k=key([value]),count=(counts.get(k)??0)+1;counts.set(k,count);
    if(count>size){winner=value;size=count;}
   }
   if((i+1)%2048===0)await ctx.check(0);
  }
  if(winner!==null)for(let i=0;i<rows.length;i++){
   const value=readValid(f,rows[i]);if(value!==null&&counts.get(key([value]))===size)return value;
   if((i+1)%2048===0)await ctx.check(0);
  }
  return winner;
 }
 return summarize(ctx,f,rows,method);
}
export async function impute(ctx,p){
 fields(p,['columnId','outputName','indicator','method','value','groupIds','keys','sourceOrder','coordinateId','maxGap']);
 const f=ctx.field(p.columnId),method=choices(p.method,['constant','mean','median','mode','forward','backward','linear'],'Choose a missing-value treatment');
 const isOrdered=['forward','backward','linear'].includes(method);
 requireRule(!isOrdered||p.sourceOrder===true||p.keys?.length,'Confirm source order or specify an order');
 if(['mean','median','linear'].includes(method))requireRule(numberType(f.type),'Choose a numeric variable for this imputation method');
 if(method==='constant')requireRule(p.value!==null&&compatible(f.type,p.value)&&f.validate(p.value).state==='valid','Enter a valid and compatible replacement constant');
 const groups=selectColumns(ctx,p.groupIds??[],0,8),{groups:buckets}=await groupsFor(ctx,groups,true);
 const n=ctx.inputs[0].dataset.rowCount,values=new Array(n),type=['mean','median','linear'].includes(method)?'number':f.type;
 const order=p.keys?.length?(await sorted(ctx,p.keys)).order:null;
 const sequence=order?new Uint32Array(n):null;
 if(order)for(let i=0;i<order.length;i++){sequence[order[i]]=i;if((i+1)%2048===0)await ctx.check(0);}
 const coordinate=p.coordinateId===undefined?null:ctx.field(p.coordinateId);
 if(coordinate)requireRule(['number','integer','datetime','duration','date','time'].includes(coordinate.type),'Choose a numeric or temporal coordinate');
 const maxGap=p.maxGap??n;
 requireRule(bounded(maxGap,0,n),'Choose a valid maximum fill gap');
 let missing=0,imputed=0,estimatedGroups=0;
 const estimates=[];
 const validate=validator({...f.column,type},f.policy,type===f.type?f.storedType:type);
 function fill(row,value){
  if(compatible(type,value)&&validate(value).state==='valid'){values[row]=value;imputed++;}
  else ctx.warn('IMPUTATION_POLICY_CONFLICT');
 }
 await scanRows(ctx,row=>{if(f.state(row)==='missing')missing++;});
 for(const bucket of buckets){
  const rows=bucket.rows;
  if(sequence)rows.sort((a,b)=>sequence[a]-sequence[b]);
  if(!isOrdered){
   const estimate=method==='constant'?p.value:await imputationEstimate(ctx,f,rows,method);
   estimatedGroups++;
   if(estimates.length<12){
    const truncated=typeof estimate==='string'&&estimate.length>128;
    const end=truncated&&estimate.charCodeAt(127)>=55296&&estimate.charCodeAt(127)<=56319?127:128;
    estimates.push({group:estimatedGroups,value:truncated?estimate.slice(0,end):estimate,truncated});
   }
   for(let i=0;i<rows.length;i++){
    const row=rows[i];
    if(estimate!==null&&f.state(row)==='missing')fill(row,estimate);
    if((i+1)%2048===0)await ctx.check(0);
   }
   continue;
  }
  if(method==='forward'||method==='backward'){
   let last=null,distance=0;
   for(let i=0;i<rows.length;i++){
    const row=rows[method==='forward'?i:rows.length-1-i],state=f.state(row),value=readValid(f,row);
    if(value!==null){last=value;distance=0;}
    else if(state!=='missing'){last=null;distance=0;}
    else if(last!==null&&++distance<=maxGap)fill(row,last);
    if((i+1)%2048===0)await ctx.check(0);
   }
   continue;
  }
  const axis=i=>coordinate?readValid(coordinate,rows[i]):i;
  let last=-1;
  for(let i=0;i<rows.length;i++){
   const current=axis(i),status=f.state(rows[i]),value=readValid(f,rows[i]);
   if(current===null||i&&current<=axis(i-1))domain('Interpolation coordinates must strictly increase within each group');
   if(value!==null){
    if(last>=0&&i-last-1<=maxGap){
     const lo=axis(last),start=f.read(rows[last]),scale=Math.max(Math.abs(current),Math.abs(lo),1);
     for(let j=last+1;j<i;j++){
      const fraction=(axis(j)/scale-lo/scale)/(current/scale-lo/scale);
      fill(rows[j],start*(1-fraction)+value*fraction);
      if(j%2048===0)await ctx.check(0);
     }
    }
    last=i;
   }else if(status!=='missing')last=-1;
   if((i+1)%2048===0)await ctx.check(0);
  }
 }
 ctx.warn('IMPUTATION_CHANGES_DISTRIBUTION');
 const output={...fieldColumn(f,row=>values[row]===undefined?f.read(row):values[row],{name:p.outputName,type}),
  storedType:type===f.type?f.storedType:type,preserve:true};
 const columns=[...ctx.columns(),output];
 if(p.indicator!==undefined)columns.push(derivedColumn(p.indicator,'boolean',row=>values[row]!==undefined,[f.origin]));
 return {...single(ctx,columns),retainedBytes:n*8,details:{method,missing,imputed,remainingMissing:missing-imputed,
  groupingVariables:groups.map(group=>group.column.id),estimates,estimatedGroups}};
}
export const transformations={join,append,combine,stack,unpivot:stack,pivot,unstack:pivot,aggregate,impute};
