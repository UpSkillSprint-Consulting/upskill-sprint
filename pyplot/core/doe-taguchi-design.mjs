import {DataError} from './data-error.mjs';

export const TAGUCHI='doe-taguchi',TAGUCHI_NAME='Taguchi Analysis',TAGUCHI_DRAFT='doe-taguchi-design';
export const TAGUCHI_RUN_CAP=4096;
export const TAGUCHI_HEADERS=['Run ID','Run order','Standard order','Control run','Noise run','Replicate'];
export const TAGUCHI_VERSION=10;

const sequence=n=>Array.from({length:n},(_,i)=>i);
const mod=(n,p)=>(n%p+p)%p;
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const digits=(n,p,m)=>sequence(m).map(i=>Math.floor(n/p**(m-i-1))%p);
const parity=n=>{let bit=0;for(;n;n>>=1)bit^=n&1;return bit;};
const binary=m=>sequence(2**m).map(row=>sequence(2**m-1).map(i=>parity(row&(i+1))));
function regularPrime(p,m){
 const vectors=sequence(p**m).slice(1).map(n=>digits(n,p,m)).filter(v=>v.find(x=>x!==0)===1).reverse();
 return sequence(p**m).map(n=>vectors.map(v=>mod(dot(v,digits(n,p,m)),p)));
}
function mixedBinary(m,merge){
 return binary(m).map(row=>[dot(sequence(merge).map(i=>row[(1<<i)-1]),sequence(merge).map(i=>1<<i)),...row.slice((1<<merge)-1)]);
}
function paley12(){
 const squares=new Set(sequence(5).map(i=>(i+1)**2%11));
 return [sequence(11).fill(0),...sequence(11).map(i=>sequence(11).map(j=>Number(i===j||!squares.has(mod(i-j,11)))))];
}
// L18 cross section: columns 3–8 are translates of these offsets on the third coordinate.
function mixed18(){
 const first=[[0,0,0,0,0],[0,1,1,2,2],[1,0,2,1,2],[2,2,1,1,0],[1,2,0,2,1],[2,1,2,0,1]];
 return sequence(18).map(i=>{
  const block=Math.floor(i/3),a=Math.floor(block/3),b=block%3,c=i%3;
  // The eight columns in standard order include the two global coordinates.
  return [a,b,c,...first[block].map(shift=>mod(c+shift,3))];
 });
}
const arrays=new Map([
 ['L4',binary(2)],['L8',binary(3)],['L9',regularPrime(3,2)],['L12',paley12()],
 ['L16',binary(4)],['L18',mixed18()],['L25',regularPrime(5,2)],['L27',regularPrime(3,3)],['L32',binary(5)],
 ['L8-4',mixedBinary(3,2)],['L16-4',mixedBinary(4,2)],['L16-8',mixedBinary(4,3)],
]);
export const TAGUCHI_ARRAYS=Object.freeze(Object.fromEntries([...arrays].map(([id,rows])=>{
 const levels=rows[0].map((_,column)=>Math.max(...rows.map(row=>row[column]))+1);
 return [id,Object.freeze({id,runs:rows.length,levels:Object.freeze(levels),rows:Object.freeze(rows.map(Object.freeze))})];
})));
const refuse=message=>{throw new DataError('INVALID_DOE_DESIGN',message);};
const label=value=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=80;
const real=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const level=value=>label(value)||real(value);
const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;

export const taguchiPairs=count=>sequence(count).flatMap(a=>sequence(count-a-1).map(k=>[a,a+k+1]));
export const taguchiContrast=(index,count)=>sequence(count-1).map(i=>index===count-1?-1:Number(index===i));
const cross=(a,b)=>a.flatMap(x=>b.map(y=>x*y));
export function taguchiTerms(indices,counts,pairs){
 const main=counts.map((count,i)=>taguchiContrast(indices[i],count));
 return [[1],...main,...pairs.map(([a,b])=>cross(main[a],main[b]))];
}
export function normalizeTaguchiPairs(input,count){
 if(!Array.isArray(input)||input.length>12)refuse('Choose up to 12 two-factor interactions.');
 const pairs=input.map(pair=>{
  if(!Array.isArray(pair)||pair.length!==2||!integer(pair[0],0,count-1)||!integer(pair[1],0,count-1)||pair[0]===pair[1])
   refuse('Choose valid, distinct factors for each interaction.');
  return [...pair].sort((a,b)=>a-b);
 });
 if(new Set(pairs.map(String)).size!==pairs.length)refuse('Choose each interaction once.');
 return pairs;
}

export function checkTaguchiAssignments(array,factors,pairs){
 const counts=factors.map(factor=>factor.levels.length);
 const terms=array.rows.map(row=>taguchiTerms(factors.map(factor=>row[factor.column-1]),counts,pairs));
 const names=['Intercept',...factors.map(item=>item.name),...pairs.map(([a,b])=>factors[a].name+' × '+factors[b].name)];
 for(let i=1+factors.length;i<names.length;i++){
  for(let j=0;j<i;j++){
   for(let a=0;a<terms[0][i].length;a++)for(let b=0;b<terms[0][j].length;b++){
    if(terms.reduce((sum,row)=>sum+row[i][a]*row[j][b],0)!==0)
     refuse(names[i]+' is confounded with '+names[j]+'. Choose different array columns or omit this interaction.');
   }
  }
 }
}

function normalizeFactors(input,array,max){
 if(!Array.isArray(input)||input.length<1||input.length>max)refuse('Choose between 1 and '+max+' factors.');
 const factors=input.map(item=>{
  if(!label(item?.name)||!integer(item.column,1,array.levels.length))refuse('Factor names and array columns are required.');
  if(!Array.isArray(item.levels)||item.levels.length!==array.levels[item.column-1])refuse(item.name+' needs '+array.levels[item.column-1]+' levels for that array column.');
  const values=item.levels.map(value=>typeof value==='string'?value.trim():value);
  if(values.some(value=>!level(value)||typeof value!==typeof values[0])||new Set(values).size!==values.length)
   refuse('Use unique values of the same type for '+item.name+'.');
  return {name:item.name.trim(),column:item.column,levels:values};
 });
 if(new Set(factors.map(factor=>factor.column)).size!==factors.length)refuse('Assign each factor to a different array column.');
 return factors;
}

export function normalizeTaguchiDesign(input){
 const array=TAGUCHI_ARRAYS[input?.array];
 if(input?.version!==TAGUCHI_VERSION||!Object.hasOwn(TAGUCHI_ARRAYS,input.array)||!label(input.name)||!label(input.response))
  refuse('Choose a supported Taguchi array and name the experiment and response.');
 const factors=normalizeFactors(input.factors,array,8);
 const pairs=normalizeTaguchiPairs(input.pairs??[],factors.length);
 checkTaguchiAssignments(array,factors,pairs);
 const outer=input.outer;
 if(outer!=null&&!Object.hasOwn(TAGUCHI_ARRAYS,outer))refuse('Choose a supported outer array.');
 const noise=outer?normalizeFactors(input.noise,TAGUCHI_ARRAYS[outer],4):[];
 const signal=input.signal==null?null:input.signal;
 if(signal&&(!label(signal.name)||!Array.isArray(signal.levels)||signal.levels.length<2||signal.levels.length>12||
    signal.levels.some(value=>!real(value))||new Set(signal.levels).size!==signal.levels.length||
    (signal.reference!=null&&!signal.levels.includes(signal.reference))))
  refuse('Use 2 to 12 distinct numeric signal levels and an optional reference signal from those levels.');
 if(!integer(input.replicates,1,12)||!integer(input.seed,0,0xffffffff)||typeof input.randomize!=='boolean')refuse('Enter a valid replicate count and random seed.');
 const names=[...TAGUCHI_HEADERS,...factors.map(factor=>factor.name),...noise.map(factor=>factor.name),...(signal?[signal.name.trim()]:[]),input.response.trim()];
 if(new Set(names.map(name=>name.toLowerCase())).size!==names.length)refuse('Factor, signal and response names must be distinct from each other and from run columns.');
 if(array.runs*(outer?TAGUCHI_ARRAYS[outer].runs:1)*(signal?.levels.length??1)*input.replicates>TAGUCHI_RUN_CAP)
  refuse('This design exceeds '+TAGUCHI_RUN_CAP+' measurement rows. Reduce the array sizes, signal levels or replicates.');
 return {version:TAGUCHI_VERSION,array:array.id,name:input.name.trim(),response:input.response.trim(),factors,pairs,
  outer:outer??null,noise,signal:signal?{name:signal.name.trim(),levels:[...signal.levels],reference:signal.reference??null}:null,
  replicates:input.replicates,seed:input.seed,randomize:input.randomize};
}

export function taguchiSchedule(input){
 const design=normalizeTaguchiDesign(input),array=TAGUCHI_ARRAYS[design.array];
 const outer=design.outer?TAGUCHI_ARRAYS[design.outer].rows:[[]];
 const signals=design.signal?.levels??[null],runs=[];
 for(let replicate=1;replicate<=design.replicates;replicate++)array.rows.forEach((control,i)=>outer.forEach((noise,j)=>{
  for(const signal of signals)runs.push({standard:runs.length+1,control:i+1,noise:j+1,replicate,
   factors:design.factors.map(item=>item.levels[control[item.column-1]]),
   noiseLevels:design.noise.map(item=>item.levels[noise[item.column-1]]),signal});
 }));
 if(design.randomize){
  let seed=design.seed;
  for(let i=runs.length-1;i>0;i--){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const j=Math.floor(seed/0x100000000*(i+1));
   [runs[i],runs[j]]=[runs[j],runs[i]];
  }
 }
 return {design,runs:runs.map((run,i)=>({...run,id:'T'+String(run.standard).padStart(4,'0'),order:i+1}))};
}

export function taguchiWorksheet(input){
 const {design,runs}=taguchiSchedule(input);
 const names=[...TAGUCHI_HEADERS,...design.factors.map(item=>item.name),...design.noise.map(item=>item.name),
  ...(design.signal?[design.signal.name]:[]),design.response];
 const types=['text',...TAGUCHI_HEADERS.slice(1).map(()=> 'integer'),
  ...[...design.factors,...design.noise].map(item=>typeof item.levels[0]==='number'?'number':'text'),
  ...(design.signal?['number']:[]),'number'];
 return {name:design.name,columns:names.map((name,i)=>({name,type:types[i]})),rows:runs.map(run=>
  [run.id,run.order,run.standard,run.control,run.noise,run.replicate,...run.factors,...run.noiseLevels,...(design.signal?[run.signal]:[]),null]),
 source:{kind:'manual',doe:design}};
}
