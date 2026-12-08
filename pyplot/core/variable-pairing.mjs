import {DataError} from './data-error.mjs';
export const MAX_PAIRS=256;
const MODES=['none','one-to-one','one-to-many','many-to-one','all-combinations','corresponding','custom','symmetric'];
export const PAIR_PRESENTATIONS=Object.freeze(['separate','overlay-x','overlay-y','panel-per-x','panel-per-y','matrix']);
const fail=(message,code='INVALID_PAIRING')=>{throw new DataError(code,message);};

export function buildPairing(roles,pairing={},options={}){
 const {previewLimit=MAX_PAIRS,maxPairs=MAX_PAIRS}=options;
 const {x=[],y=[],measurement=[]}=roles;
 const mode=pairing.mode??'none',presentation=pairing.presentation??'separate';
 const triangle=pairing.triangle??'upper',diagonal=pairing.diagonal??false;
 if(!MODES.includes(mode)||!PAIR_PRESENTATIONS.includes(presentation))fail('Choose a supported pairing and presentation');
 if(mode==='symmetric'&&!['separate','matrix'].includes(presentation))fail('Choose a matrix presentation for symmetric roles');
 if(!Number.isSafeInteger(maxPairs)||maxPairs<1||maxPairs>MAX_PAIRS||!Number.isSafeInteger(previewLimit)||previewLimit<0||previewLimit>MAX_PAIRS)
  fail('Invalid pairing budget');
 if(mode!=='custom'&&pairing.pairs!==undefined)fail('Custom pair references require custom pairing');
 if(mode!=='symmetric'&&(pairing.triangle!==undefined||pairing.diagonal!==undefined)||
    !['upper','lower','both'].includes(triangle)||typeof diagonal!=='boolean')fail('Only symmetric pairing accepts matrix triangle settings');
 if([x,y,measurement].some(values=>new Set(values).size!==values.length))fail('Pair roles must contain distinct variables','DUPLICATE_ASSIGNMENT');
 if(mode!=='symmetric'&&x.some(id=>y.includes(id)))fail('A variable cannot pair with itself','ROLE_CONFLICT');
 if(mode==='symmetric'&&(x.length||y.length||measurement.length<2))fail('Select at least two correlation measurements');
 if(mode==='none'){
  if(x.length&&y.length)fail('Choose how to pair X and Y');
  if(presentation!=='separate')fail('Presentation requires a pairing plan');
  return {mode,presentation,pairCount:0,panelCount:0,xCount:x.length,yCount:y.length,pairs:[],truncated:false};
 }
 if(mode!=='symmetric'&&(!x.length||!y.length))fail('Select X and Y variables');
 if(mode==='one-to-one'&&(x.length!==1||y.length!==1)||mode==='one-to-many'&&(x.length!==1||y.length<2)||
    mode==='many-to-one'&&(x.length<2||y.length!==1)||mode==='corresponding'&&x.length!==y.length)
  fail('Selected role counts do not match the pairing mode','PAIRING_CARDINALITY');
 if(presentation==='overlay-y'&&x.length!==1||presentation==='overlay-x'&&y.length!==1)
  fail('Choose a single shared axis for overlaid variables','INVALID_PRESENTATION');
 const explicit=pairing.pairs;
 if(mode==='custom'&&(!Array.isArray(explicit)||!explicit.length))fail('Add at least one custom pair');
 const pairCount=mode==='symmetric'?measurement.length*(measurement.length-1)/(triangle==='both'?1:2)+(diagonal?measurement.length:0):
  mode==='corresponding'?x.length:mode==='custom'?explicit.length:x.length*y.length;
 if(!Number.isSafeInteger(pairCount)||pairCount>maxPairs)fail('The selection creates '+pairCount+' pairs. The limit is '+maxPairs+'.','PAIRING_LIMIT');
 const pairs=[],panelRole=presentation.startsWith('panel-per-')?presentation.at(-1):null,panels=new Set();
 const add=(left,right)=>{if(pairs.length<previewLimit)pairs.push({x:left,y:right});};
 if(mode==='custom'){
  const left=new Set(x),right=new Set(y),seen=new Set();
  for(const item of explicit){
   if(!item||!left.has(item.x)||!right.has(item.y))fail('Each custom pair must reference the assigned X and Y roles','INVALID_CUSTOM_PAIR');
   const key=JSON.stringify([item.x,item.y]);
   if(seen.has(key))fail('Duplicate custom pairs are not supported','DUPLICATE_PAIR');
   seen.add(key);add(item.x,item.y);
   if(panelRole)panels.add(item[panelRole]);
  }
 }else if(mode==='symmetric'){
  for(let i=0;i<measurement.length;i++)for(let j=0;j<measurement.length;j++){
   if(i===j?diagonal:i<j?triangle!=='lower':triangle!=='upper')add(measurement[i],measurement[j]);
  }
 }else if(mode==='corresponding'){
  for(let i=0;i<x.length;i++)add(x[i],y[i]);
 }else{
  for(const left of x)for(const right of y)add(left,right);
 }
 const panelCount=panelRole?(mode==='custom'?panels.size:panelRole==='x'?x.length:y.length):
  presentation.startsWith('overlay')?1:pairCount;
 return {mode,presentation,pairCount,panelCount,...(panelRole?{panelRole,seriesRole:panelRole==='x'?'y':'x'}:{}),
  xCount:mode==='symmetric'?measurement.length:x.length,yCount:mode==='symmetric'?measurement.length:y.length,
  pairs,truncated:pairs.length<pairCount};
}
