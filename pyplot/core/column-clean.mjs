// Clean a column: fill in what is missing, or limit extreme values. Everything here is plain calculation, so the preview
// and the change itself always agree.
import {DataError} from './data-error.mjs';
import {MAX_COLUMN_MARKS} from './column-marks.mjs';
import {TYPED_NUMBER} from './sheet-size.mjs';

export const CLEAN_FILLS=Object.freeze([['mean','Mean'],['median','Median'],['mode','Mode'],['previous','Previous value'],['next','Next value'],['custom','Custom number'],['blank','Blank']]);
export const MAX_OTHER_TEXTS=20;
const NA_TEXT=/^(?:#?n\/a|na|nan)$/i;
const fail=message=>{throw new DataError('INVALID_CLEAN_REQUEST',message);};
const plain=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key));

/** Checks a request and fills in what it leaves out. */
export function cleanOptions(request){
 if(!plain(request,['method','blank','na','other','fill','custom','by','lower','upper']))fail('Choose how to clean the column.');
 const {method}=request;
 if(method==='missing'){
  if(!plain(request,['method','blank','na','other','fill','custom']))fail('Choose what to replace.');
  const {blank=true,na=true,other=[],fill='mean',custom}=request;
  if(typeof blank!=='boolean'||typeof na!=='boolean')fail('Choose what counts as missing.');
  if(!Array.isArray(other)||other.length>MAX_OTHER_TEXTS||other.some(text=>typeof text!=='string'||text.length>64))
   fail('List up to '+MAX_OTHER_TEXTS+' other texts, each up to 64 characters.');
  const texts=[...new Set(other.map(text=>text.trim().toLowerCase()).filter(Boolean))];
  if(!blank&&!na&&!texts.length)fail('Choose at least one kind of missing value.');
  if(!CLEAN_FILLS.some(([id])=>id===fill))fail('Choose what to replace missing values with.');
  if(fill==='custom'&&!Number.isFinite(custom))fail('Enter the number to use.');
  return Object.freeze({method,blank,na,other:Object.freeze(texts),fill,...(fill==='custom'?{custom}:{})});
 }
 if(method!=='winsorize'&&method!=='truncate')fail('Choose how to clean the column.');
 if(!plain(request,['method','by','lower','upper']))fail('Choose the limits.');
 const {by='percentile'}=request,none=request.lower===undefined&&request.upper===undefined&&!Object.hasOwn(request,'lower')&&!Object.hasOwn(request,'upper');
 if(by!=='percentile'&&by!=='value')fail('Choose percentiles or values for the limits.');
 const lower=none&&by==='percentile'?5:request.lower??null,upper=none&&by==='percentile'?95:request.upper??null;
 for(const limit of [lower,upper])if(limit!==null&&!Number.isFinite(limit))fail('Enter the limits as numbers.');
 if(lower===null&&upper===null)fail('Enter a lower limit, an upper limit, or both.');
 if(by==='percentile'&&[lower,upper].some(limit=>limit!==null&&(limit<0||limit>100)))fail('Enter percentiles from 0 to 100.');
 if(lower!==null&&upper!==null&&lower>=upper)fail('The lower limit must be below the upper limit.');
 return Object.freeze({method,by,lower,upper});
}

/** Excel's PERCENTILE.INC. `sorted` runs from smallest to largest and `percent` from 0 to 100. */
export function percentileInc(sorted,percent){
 const at=percent/100*(sorted.length-1),low=Math.floor(at),high=Math.min(low+1,sorted.length-1);
 return sorted[low]+(at-low)*(sorted[high]-sorted[low]);
}
// Adds with a correction for rounding, so a mean does not pick up stray last digits.
function mean(numbers){
 let sum=0,lost=0;
 for(const value of numbers){
  const next=sum+value;
  lost+=Math.abs(sum)>=Math.abs(value)?(sum-next)+value:(value-next)+sum;
  sum=next;
 }
 return (sum+lost)/numbers.length;
}
function mode(sorted){
 let value,count=0,ties=0;
 for(let start=0;start<sorted.length;){
  let end=start+1;
  while(end<sorted.length&&sorted[end]===sorted[start])end++;
  if(end-start>count){value=sorted[start];count=end-start;ties=1;}else if(end-start===count)ties++;
  start=end;
 }
 return {value,count,ties};
}

/**
 * Works out the changes. `cells` are the rows shown, in worksheet order, as {row,id,value}. `skip` marks a number the
 * column's own rules leave out of analyses.
 */
export function planClean(cells,options){
 const settings=cleanOptions(options),others=new Set(settings.other);
 const numbers=[],kinds=[],found={blank:0,na:0,other:0};let texts=0;
 for(const [at,{value,skip}] of cells.entries()){
  const text=typeof value==='string'?value.trim():value;
  let kind='text',number;
  if(text===null||text==='')kind='blank';
  else if(others.has(String(text).toLowerCase()))kind='other';
  else if(typeof text==='string'&&NA_TEXT.test(text))kind='na';
  else if(skip)kind='text';
  else if(typeof text==='number'&&Number.isFinite(text))number=text;
  else if(typeof text==='string'&&TYPED_NUMBER.test(text)&&Number.isFinite(Number(text)))number=Number(text);
  if(number!==undefined){kind='number';numbers.push(number);}
  else if(kind==='text')texts++;
  else found[kind]++;
  kinds[at]={kind,number};
 }
 const sorted=()=>Float64Array.from(numbers).sort();
 const changes=[],change=(at,to,kind)=>{const {row,id,value}=cells[at];changes.push({row,id,from:value,to,kind});};
 if(settings.method==='missing'){
  const {fill}=settings,gaps=kinds.flatMap(({kind},at)=>kind==='blank'&&settings.blank||kind==='na'&&settings.na||kind==='other'?[at]:[]);
  const summary={method:'missing',fill,numbers:numbers.length,texts,found:{...(settings.blank?{blank:found.blank}:{}),...(settings.na?{na:found.na}:{}),...(others.size?{other:found.other}:{})},kept:0,keptRows:[]};
  if(!gaps.length)return {changes,summary};
  if(fill==='blank'){
   for(const at of gaps)if(kinds[at].kind!=='blank')change(at,null,'emptied');
   return {changes,summary};
  }
  if(fill==='previous'||fill==='next'){
   const near=new Array(cells.length);let last;
   for(let i=0;i<cells.length;i++){
    const at=fill==='previous'?i:cells.length-1-i;
    if(kinds[at].number!==undefined)last=kinds[at].number;else near[at]=last;
   }
   for(const at of gaps){
    if(near[at]!==undefined){change(at,near[at],'filled');continue;}
    summary.kept++;
    if(summary.keptRows.length<3)summary.keptRows.push({row:cells[at].row,text:kinds[at].kind==='blank'?null:String(cells[at].value).trim()});
   }
   return {changes,summary};
  }
  if(fill==='custom')summary.value=settings.custom;
  else{
   if(!numbers.length)fail('This column has no numbers, so there is no '+fill+'.');
   if(fill==='mean')summary.value=mean(numbers);
   else if(fill==='median')summary.value=percentileInc(sorted(),50);
   else{
    const {value,count,ties}=mode(sorted());
    if(count<2)fail('No value repeats in this column, so there is no mode.');
    Object.assign(summary,{value,count,ties});
   }
  }
  for(const at of gaps)change(at,summary.value,'filled');
  return {changes,summary};
 }
 const {method,by}=settings;
 if(!numbers.length)fail('This column has no numbers to limit.');
 const order=by==='percentile'?sorted():null,limit=value=>value===null?null:order?percentileInc(order,value):value;
 const lower=limit(settings.lower),upper=limit(settings.upper);
 for(const [at,{number}] of kinds.entries()){
  const to=number===undefined?undefined:lower!==null&&number<lower?lower:upper!==null&&number>upper?upper:undefined;
  if(to!==undefined)change(at,method==='winsorize'?to:null,method==='winsorize'?'limit':'removed');
 }
 return {changes,summary:{method,by,numbers:numbers.length,texts,lower,upper,...(by==='percentile'?{lowerPercent:settings.lower,upperPercent:settings.upper}:{})}};
}

export const cleanNumber=value=>String(Number(value.toPrecision(10)));
const whole=value=>value.toLocaleString('en');
const some=(count,one,many=one+'s')=>(count?whole(count):'no')+' '+(count===1?one:many);
const list=items=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1);
const ordinal=value=>{const tens=value%100,end=Number.isInteger(value)&&(tens<11||tens>13)?{1:'st',2:'nd',3:'rd'}[value%10]:undefined;return cleanNumber(value)+(end??'th');};
const before=value=>value===null||typeof value==='string'&&!value.trim()?'(blank)':typeof value==='number'?cleanNumber(value):String(value).trim().slice(0,40);

/** The preview in words. `examples` are the first few changes, `changed` counts all and `hidden` the filtered rows. */
export function describeClean({summary,changed,examples,hidden=0}){
 const words=[],s=summary;
 if(s.method==='missing'){
  const {blank,na,other}=s.found;
  words.push('Found '+list([...(blank===undefined?[]:[some(blank,'blank cell')]),...(na===undefined?[]:[some(na,'NA text')]),...(other===undefined?[]:[some(other,'other listed text')])])+'.');
  if(s.value!==undefined&&s.fill!=='custom')words.push('The '+s.fill+' of '+some(s.numbers,'number')+' is '+cleanNumber(s.value)+(s.fill==='mode'?' (appears '+s.count+' times)':'')+'.');
  if(s.ties>1)words.push(whole(s.ties)+' values are equally common, so the smallest is used.');
  if(s.kept){
   const side=s.fill==='previous'?'above':'below',[first]=s.keptRows;
   words.push(s.kept===1?'Row '+(first.row+1)+(first.text===null?' stays empty':' keeps '+first.text)+', because there is no number '+side+' it.':
    whole(s.kept)+' cells have no number '+side+' them and stay as they are, starting with row '+(first.row+1)+'.');
  }
 }else{
  const side=(value,percent,name)=>value===null?[]:[percent===undefined?'the '+name+' limit is '+cleanNumber(value):'the '+ordinal(percent)+' percentile is '+cleanNumber(value)];
  const limits=list([...side(s.lower,s.lowerPercent,'lower'),...side(s.upper,s.upperPercent,'upper')]);
  words.push((s.by==='percentile'?'Of '+some(s.numbers,'number')+', ':'')+limits+'.');
  words[0]=words[0][0].toUpperCase()+words[0].slice(1);
 }
 if(!changed)words.push('No cells will change.');
 else{
  const shown=examples.map(({row,from,to})=>'row '+(row+1)+' '+before(from)+' → '+(to===null?'blank':cleanNumber(Number(to))));
  words.push((changed===1?'1 cell':whole(changed)+' cells')+' will change: '+shown.join(', ')+(changed>examples.length?', and '+whole(changed-examples.length)+' more':'')+'.');
  if(s.method==='truncate')words.push('n goes from '+whole(s.numbers)+' to '+whole(s.numbers-changed)+'.');
 }
 if(s.texts)words.push(s.texts===1?'1 other cell is not a usable number and is left alone.':whole(s.texts)+' other cells are not usable numbers and are left alone.');
 if(hidden)words.push(some(hidden,'row')+' hidden by a filter '+(hidden===1?'is':'are')+' left alone.');
 return words.join(' ');
}

/** The status line after a Clean. */
export function cleanMessage({summary:s,changed,column,created,colour,coloured}){
 const fill=s.method==='missing';
 if(!changed)return fill?(s.kept?'Nothing to fill with: there is no number '+(s.fill==='previous'?'above':'below')+' the missing cells.':s.fill==='blank'?'Nothing to empty. No cells changed.':'Nothing to fill. No cells changed.'):'Nothing is outside the limits. No cells changed.';
 const cells=changed===1?'1 cell':whole(changed)+' cells',where=(created?' in the new column ':' in ')+column;
 return (fill?(s.fill==='blank'?'Emptied ':'Filled ')+cells+where:s.method==='winsorize'?'Pulled '+cells+' to a limit'+where:
  'Removed '+cells+', leaving '+(changed===1?'it':'them')+' blank,'+where)+'. Undo takes this back.'+
  (s.kept?' '+(s.kept===1?'1 cell had':whole(s.kept)+' cells had')+' no number to use.':'')+
  (colour&&!coloured?changed>MAX_COLUMN_MARKS?' More than '+whole(MAX_COLUMN_MARKS)+' cells changed, so they are not coloured.':' There is no room for more coloured cells in this column or project, so these are not coloured.':'');
}
