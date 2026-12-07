import {array,choices,compatible,compare,fail,fields,key,numberType,requireRule,scalar,temporalType} from './transform-contract.mjs';

const statusOps=new Map([
 ['missing',state=>state==='missing'],['notMissing',state=>state!=='missing'],
 ['invalid',state=>state==='invalid'||state==='unresolved'],['valid',state=>state==='valid'],
 ['censored',state=>state==='censored'],['notCensored',state=>state!=='censored']
]);
const membership=['in','notIn'],relations=['gt','gte','lt','lte','between','outside'];
const textOps=['contains','notContains','startsWith','endsWith','exact','empty','whitespace'];
export const predicateOperators=['eq','ne',...relations,...membership,...textOps,...statusOps.keys()];

function logic(values,kind){
 let unknown=false;
 for(const evaluate of values){
  const result=evaluate();
  if(result===null)unknown=true;
  else if(result===(kind==='or'))return result;
 }
 return unknown?null:kind==='and';
}

export function compilePredicate(node,field){
 let nodes=0;
 function walk(item,depth){
  requireRule(++nodes<=128&&depth<=12,'Filter expression exceeds its node or depth limit');
  fields(item,['type','children','child','columnId','operator','value','values','lower','upper','otherColumnId','ignoreCase']);
  if(item.type==='and'||item.type==='or'){
   const children=array(item.children,1,24,'Choose one to 24 conditions').map(child=>walk(child,depth+1));
   return row=>logic(children.map(child=>()=>child(row)),item.type);
  }
  if(item.type==='not'){
   const child=walk(item.child,depth+1);
   return row=>{const result=child(row);return result===null?null:!result;};
  }
  requireRule(item.type==='comparison','Choose a supported condition');
  const a=field(item.columnId),op=choices(item.operator,predicateOperators,'Choose a supported comparison');
  if(statusOps.has(op))return row=>statusOps.get(op)(a.state(row));
  const b=item.otherColumnId===undefined?null:field(item.otherColumnId);
  if(b)requireRule(['eq','ne','lt','lte','gt','gte'].includes(op)&&
   (a.type===b.type||numberType(a.type)&&numberType(b.type)),'Choose compatible variables for the comparison');
  let set;
  if(membership.includes(op)){
   const values=array(item.values,1,128,'Choose up to 128 comparison values');
   requireRule(values.every(value=>value!==null&&compatible(a.type,value)),'Comparison values must match the variable type');
   set=new Set(values.map(value=>key([value])));
  }else if(relations.includes(op)){
   requireRule(numberType(a.type)||temporalType(a.type),'Ordered comparisons require numerical or temporal measurements');
   if(['between','outside'].includes(op))requireRule(item.lower!==null&&item.upper!==null&&
    compatible(a.type,item.lower)&&compatible(a.type,item.upper)&&item.lower<=item.upper,'A compatible ordered range is required');
   else if(!b)requireRule(item.value!==null&&compatible(a.type,item.value),'Enter a compatible bound');
  }else if(textOps.includes(op)){
   requireRule(['text','mixed','unknown'].includes(a.type),'Text conditions require a text-compatible variable');
   requireRule(item.ignoreCase===undefined||typeof item.ignoreCase==='boolean','Choose case-sensitive or case-insensitive matching');
   if(!['empty','whitespace'].includes(op))requireRule(typeof item.value==='string','Enter a text comparison value');
  }else if(!b)requireRule(item.value!==null&&compatible(a.type,item.value),'Enter a compatible comparison value');
  const normalize=item.ignoreCase?value=>value.toLowerCase():value=>value;
  return row=>{
   const x=a.read(row);
   if(textOps.includes(op)){
    if(typeof x!=='string')return null;
    if(op==='empty')return x==='';
    if(op==='whitespace')return x!==''&&x.trim()==='';
    if(a.state(row)!=='valid')return null;
    const left=normalize(x),right=normalize(item.value);
    if(op==='contains'||op==='notContains')return left.includes(right)===(op==='contains');
    if(op==='startsWith')return left.startsWith(right);
    if(op==='endsWith')return left.endsWith(right);
    return left===right;
   }
   if(a.state(row)!=='valid'||!compatible(a.type,x))return null;
   if(membership.includes(op))return set.has(key([x]))===(op==='in');
   if(op==='between'||op==='outside')return (x>=item.lower&&x<=item.upper)===(op==='between');
   const y=b?b.read(row):item.value;
   if(b&&(b.state(row)!=='valid'||!compatible(b.type,y)))return null;
   if(op==='eq'||op==='ne')return Object.is(x,y)===(op==='eq');
   const order=compare(x,y);
   return op==='lt'?order<0:op==='lte'?order<=0:op==='gt'?order>0:order>=0;
  };
 }
 return walk(node,0);
}

export const domain=message=>fail(message,'TRANSFORMATION_DOMAIN');
const number=value=>{if(typeof value!=='number'||!Number.isFinite(value))domain('The expression requires finite numeric observations');return value;};
const integer=value=>{if(!Number.isSafeInteger(value)||value<0||value>32768)domain('A bounded nonnegative integer is required');return value;};
const string=value=>{if(typeof value!=='string')domain('The expression requires text');return value;};
const bool=value=>{if(typeof value!=='boolean')domain('The expression requires a Boolean value');return value;};

const math=new Map([
 ['add',[2,(a,b)=>a+b]],['subtract',[2,(a,b)=>a-b]],['multiply',[2,(a,b)=>a*b]],
 ['divide',[2,(a,b)=>a/b]],['power',[2,(a,b)=>a**b]],['negate',[1,a=>-a]],['mod',[2,(a,b)=>a%b]],
 ['abs',[1,Math.abs]],['sqrt',[1,Math.sqrt]],['exp',[1,Math.exp]],['ln',[1,Math.log]],['log10',[1,Math.log10]],
 ['round',[1,Math.round]],['floor',[1,Math.floor]],['ceiling',[1,Math.ceil]],['min',[2,Math.min]],['max',[2,Math.max]]
]);
const texts=new Map([
 ['concat',[2,(a,b)=>string(a)+string(b)]],['trim',[1,a=>string(a).trim()]],
 ['upper',[1,a=>string(a).toUpperCase()]],['lower',[1,a=>string(a).toLowerCase()]],
 ['length',[1,a=>string(a).length]],['left',[2,(a,b)=>string(a).slice(0,integer(b))]],
 ['right',[2,(a,b)=>integer(b)?string(a).slice(-b):'']],
 ['substring',[3,(a,b,c)=>string(a).slice(integer(b),integer(b)+integer(c))]],
 ['replace',[3,(a,b,c)=>{const value=string(a),old=string(b);if(!old)domain('Replace requires a nonempty search term');
  return value.replace(old,()=>string(c));}]]
]);
const dateOps=['year','month','day','hour','minute','dateDifference'];
export const expressionFunctions=[...math.keys(),...texts.keys(),...dateOps,'if','and','or','not','isMissing','isValid','coalesce','eq','ne','gt','gte','lt','lte'];
export function mathValue(name,values){
 const fn=math.get(name)?.[1];
 requireRule(fn,'Unsupported mathematical function');
 const result=fn(...values.map(number));
 if(!Number.isFinite(result))domain('The expression is outside its numerical domain or exceeds the finite range');
 return result;
}

export function compileExpression(tree,field){
 let nodes=0;
 function walk(node,depth){
  requireRule(++nodes<=128&&depth<=12,'Expression exceeds its complexity limit');
  fields(node,['type','columnId','value','name','args']);
  if(node.type==='literal'){requireRule(scalar(node.value),'Expression literals must be finite scalars');return ()=>node.value;}
  if(node.type==='column'){
   const column=field(node.columnId);
   return row=>{const value=column.read(row);return column.state(row)==='valid'&&compatible(column.type,value)?value:null;};
  }
  requireRule(node.type==='call','Use a structured expression');
  const name=choices(node.name,expressionFunctions,'Function is unavailable');
  const args=array(node.args,1,24,'Expression has an invalid argument count');
  const expected=math.get(name)?.[0]??texts.get(name)?.[0]??(name==='if'?3:
   ['not','isMissing','isValid','year','month','day','hour','minute'].includes(name)?1:
   ['eq','ne','gt','gte','lt','lte','dateDifference'].includes(name)?2:null);
  requireRule(expected===null||args.length===expected,'Wrong number of function arguments');
  if(name==='isMissing'||name==='isValid'){
   fields(args[0],['type','columnId']);
   requireRule(args[0].type==='column','Observation status requires a variable');
   const column=field(args[0].columnId);
   return row=>column.state(row)===(name==='isMissing'?'missing':'valid');
  }
  let dateFields;
  if(dateOps.includes(name)){
   requireRule(args.every(arg=>arg.type==='column'),'Temporal functions require canonical variables');
   dateFields=args.map(arg=>field(arg.columnId));
   requireRule(dateFields.every(f=>temporalType(f.type)&&f.type!=='duration')&&
    (name!=='dateDifference'||dateFields[0].type===dateFields[1].type)&&
    (!['year','month','day'].includes(name)||dateFields[0].type!=='time')&&
    (!['hour','minute'].includes(name)||dateFields[0].type!=='date'),'Incompatible temporal variables');
  }
  const compiled=args.map(arg=>walk(arg,depth+1));
  return row=>{
   const first=()=>compiled[0](row);
   if(name==='if'){const condition=first();return condition===null?null:compiled[bool(condition)?1:2](row);}
   if(name==='and'||name==='or')return logic(compiled.map(read=>()=>{const v=read(row);return v===null?null:bool(v);}),name);
   if(name==='coalesce'){for(const read of compiled){const v=read(row);if(v!==null)return v;}return null;}
   if(name==='not'){const v=first();return v===null?null:!bool(v);}
   const values=compiled.map(read=>read(row));
   if(values.includes(null))return null;
   if(math.has(name))return mathValue(name,values);
   if(texts.has(name)){
    const result=texts.get(name)[1](...values);
    if(typeof result==='string'&&result.length>32768)domain('Expression result exceeds the text limit');
    return result;
   }
   if(dateOps.includes(name)){
    if(name==='dateDifference')return values[0]-values[1];
    const value=dateFields[0].type==='date'?values[0]*86400000:values[0];
    const date=new Date(value);
    switch(name){
     case 'year':return date.getUTCFullYear();
     case 'month':return date.getUTCMonth()+1;
     case 'day':return date.getUTCDate();
     case 'hour':return date.getUTCHours();
     case 'minute':return date.getUTCMinutes();
    }
   }
   const [a,b]=values;
   if(name==='eq'||name==='ne')return Object.is(a,b)===(name==='eq');
   if(typeof a!==typeof b)domain('Ordered expression operands require matching types');
   const order=compare(a,b);
   return name==='gt'?order>0:name==='gte'?order>=0:name==='lt'?order<0:order<=0;
  };
 }
 return walk(tree,0);
}
