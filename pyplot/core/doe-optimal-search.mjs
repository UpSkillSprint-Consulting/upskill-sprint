import {DataError} from './data-error.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {leastSquares} from './two-way-anova-model.mjs';

const norm=vector=>Math.hypot(...vector);
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const TOLERANCE=1e-10;
const EXCHANGE_BUDGET=250000;
const cancelled=signal=>{if(signal?.aborted)throw new DataError('ABORTED','Optimal design search cancelled.');};

export function shuffleOptimal(items,seed){
 const result=[...items];
 for(let i=result.length-1;i>0;i--){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const j=Math.floor(seed/0x100000000*(i+1));
  [result[i],result[j]]=[result[j],result[i]];
 }
 return result;
}

/** Modified Gram–Schmidt with reorthogonalization for the small coded design matrix. */
export function designBasis(vectors){
 const unit=[],dependent=[];
 const residual=vector=>{
  let out=[...vector];
  for(let pass=0;pass<2;pass++)for(const base of unit){
   const part=dot(out,base);
   out=out.map((value,i)=>value-part*base[i]);
  }
  return out;
 };
 vectors.forEach((vector,i)=>{
  const rest=residual(vector),length=norm(rest);
  if(length>TOLERANCE*norm(vector))unit.push(rest.map(value=>value/length));
  else dependent.push(i);
 });
 return {rank:unit.length,residual,dependent};
}

function cholesky(rows,width,ridge=0){
 const matrix=Array.from({length:width},()=>Array(width).fill(0));
 for(const row of rows)for(let i=0;i<width;i++)for(let j=0;j<=i;j++)matrix[i][j]+=row[i]*row[j];
 for(let i=0;i<width;i++){
  matrix[i][i]+=ridge;
  for(let j=0;j<=i;j++){
   let value=matrix[i][j];
   for(let k=0;k<j;k++)value-=matrix[i][k]*matrix[j][k];
   if(i===j){
    if(!(value>1e-14))return null;
    matrix[i][j]=Math.sqrt(value);
   }else matrix[i][j]=value/matrix[j][j];
  }
 }
 return matrix;
}

function whiten(matrix,vector){
 const out=[];
 for(let i=0;i<vector.length;i++){
  let value=vector[i];
  for(let j=0;j<i;j++)value-=matrix[i][j]*out[j];
  out[i]=value/matrix[i][i];
 }
 return out;
}

function dScore(indices,model){
 const selected=indices.map(index=>model[index]);
 const fit=selected.length>=model[0].length?leastSquares(selected,selected.map(()=>0)):null;
 return fit?[fit.logDetInformation]:[-Infinity];
}

const dCompare=(a,b)=>{
 if(a[0]===b[0])return 0;
 if(!Number.isFinite(a[0])||!Number.isFinite(b[0]))return a[0]>b[0]?1:-1;
 return Math.abs(a[0]-b[0])>TOLERANCE?(a[0]>b[0]?1:-1):0;
};
export const squaredDistance=(a,b)=>a.reduce((sum,value,i)=>sum+(value-b[i])**2,0);
export function distanceTable(vectors){
 return vectors.map((vector,i)=>Float64Array.from(vectors,(other,j)=>i===j?0:squaredDistance(vector,other)));
}
function spacing(indices,distances){
 let min=Infinity,max=0,sum=0,count=0;
 for(let i=0;i<indices.length;i++)for(let j=0;j<i;j++){
  const d=distances[indices[i]][indices[j]];
  min=Math.min(min,d);max=Math.max(max,d);sum+=d;count++;
 }
 return {min,max,sum,count};
}
const spacingScore=({min,sum,count})=>[count?min:0,count?sum/count:0];
const compareSpacing=(a,b)=>{
 for(let i=0;i<a.length;i++)if(Math.abs(a[i]-b[i])>TOLERANCE)return a[i]>b[i]?1:-1;
 return 0;
};
const uniquePoints=(points,keys)=>points.filter((index,i)=>points.findIndex(other=>keys[other]===keys[index])===i);

async function exactSearch(free,locked,need,score,compare,signal){
 let best=null,bestScore=null,evaluations=0;
 const stack=Array.from({length:need},(_,i)=>i);
 while(true){
  if((evaluations++&127)===0){await yieldToEventLoop();cancelled(signal);}
  const indices=[...locked,...stack.map(index=>free[index])],value=score(indices);
  if(!best||compare(value,bestScore)>0){best=indices;bestScore=value;}
  let i=stack.length-1;
  for(;i>=0&&stack[i]===free.length-stack.length+i;i--){}
  if(i<0)break;
  stack[i]++;
  for(let j=i+1;j<stack.length;j++)stack[j]=stack[j-1]+1;
 }
 return {indices:best,score:bestScore,evaluations,starts:1,reason:'Exhaustive search',proven:true};
}

function combinations(n,k,limit){
 k=Math.min(k,n-k);
 let product=1;
 for(let i=1;i<=k;i++){
  product=product*(n-k+i)/i;
  if(product>limit)return Infinity;
 }
 return Math.round(product);
}

function greedyD({locked,model,size},start,preferred){
 let selected=[...locked,...preferred];
 const p=model[0].length,order=start.order;
 let repaired=false;
 // Seeded starts may include a few alternative rows. A subsequent rank-building
 // pass ensures that enough independent columns remain before filling the budget.
 if(start.number>0&&selected.length<size){
  const initialRank=designBasis(selected.map(index=>model[index])).rank;
  if(size-selected.length>p-initialRank){
   const available=order.find(index=>!selected.includes(index));
   if(available!==undefined)selected.push(available);
  }
 }
 if(selected.length===size&&designBasis(selected.map(index=>model[index])).rank<p)selected=[...locked];
 while(selected.length<size){
  const taken=new Set(selected),rows=selected.map(index=>model[index]),basis=designBasis(rows);
  const factor=basis.rank===p?cholesky(rows,p,1e-12):null;
  if(basis.rank<p&&size-selected.length<p-basis.rank){
   // An incoming historical seed can be singular. Release only movable rows.
   if(repaired||selected.length===locked.length)break;
   selected=[...locked];repaired=true;continue;
  }
  let best=-1,value=-Infinity;
  for(const i of order){
   if(taken.has(i))continue;
   const row=model[i],rest=factor?whiten(factor,row):basis.residual(row),merit=dot(rest,rest);
   if(merit>value){best=i;value=merit;}
  }
  if(best<0)break;
  selected.push(best);
 }
 return selected;
}

function greedyDistance({locked,distances,keys,size},start,preferred,vectors){
 const selected=[...locked,...preferred],taken=new Set(selected.map(index=>keys[index])),order=start.order;
 const width=vectors[0].length,centre=Array.from({length:width},(_,j)=>vectors.reduce((sum,row)=>sum+row[j],0)/vectors.length);
 // update nearest-neighbour distance once per selected point, not once per pair at every step
 const nearest=Float64Array.from(vectors,()=>Infinity);
 const add=index=>{for(const i of order)nearest[i]=Math.min(nearest[i],distances[index][i]);};
 selected.forEach(add);
 while(selected.length<size){
  let best=-1,score=-Infinity;
  for(const i of order){
   if(taken.has(keys[i]))continue;
   const merit=selected.length?nearest[i]:start.number===0?squaredDistance(vectors[i],centre):Number(best<0);
   if(merit>score+TOLERANCE){best=i;score=merit;}
  }
  if(best<0)break;
  selected.push(best);taken.add(keys[best]);add(best);
 }
 return selected;
}

function bestDSwap(selected,locked,order,model){
 const p=model[0].length,matrix=cholesky(selected.map(index=>model[index]),p);
 if(!matrix)return {swap:null,count:0,numerical:true};
 const white=model.map(row=>whiten(matrix,row)),leverages=white.map(row=>dot(row,row));
 const taken=new Set(selected);
 let best=1+TOLERANCE,swap=null,count=0;
 for(const out of selected){
  if(locked.has(out))continue;
  for(const into of order){
   if(taken.has(into))continue;
   const cross=dot(white[out],white[into]),ratio=(1-leverages[out])*(1+leverages[into])+cross**2;
   if(ratio>best+TOLERANCE){best=ratio;swap=[out,into];}
   count++;
  }
 }
 return {swap,count};
}

function bestDistanceSwap(selected,locked,order,distances,keys){
 const taken=new Set(selected.map(index=>keys[index]));
 let best=spacingScore(spacing(uniquePoints(selected,keys),distances)),swap=null,count=0;
 for(const out of selected){
  if(locked.has(out))continue;
  const rest=uniquePoints(selected.filter(index=>index!==out),keys),remaining=spacing(rest,distances);
  for(const into of order){
   if(taken.has(keys[into]))continue;
   let min=remaining.min,sum=remaining.sum;
   for(const index of rest){const d=distances[index][into];min=Math.min(min,d);sum+=d;}
   const score=spacingScore({min,sum,count:remaining.count+rest.length});
   if(compareSpacing(score,best)>0){best=score;swap=[out,into];}
   count++;
  }
 }
 return {swap,count};
}

export async function searchOptimal({criterion,task,size,locked,initial,free,model,vectors,keys,seed,starts,passes,signal,onProgress}){
 const d=criterion==='d-optimal',distances=d?null:distanceTable(vectors),fixed=new Set(locked);
 const score=d?indices=>dScore(indices,model):indices=>spacingScore(spacing(uniquePoints(indices,keys),distances));
 const compare=d?dCompare:compareSpacing;
 const searchPool=d?free:uniquePoints(free.filter(i=>!locked.some(j=>keys[j]===keys[i])),keys);
 const need=size-locked.length;
 const work=d?Math.max(1,model[0].length**2*size):size**2;
 const exactLimit=Math.min(6000,Math.floor(12000000/work));
 if(combinations(searchPool.length,need,exactLimit)<=exactLimit){
  const exact=await exactSearch(searchPool,locked,need,score,compare,signal);
  return {...exact,initialScore:initial.length?score(initial):null};
 }
 let best=null,bestScore=null,firstScore=null,evaluations=0,reason='No improving single exchange',attempted=0;
 for(let number=0;number<starts;number++){
  await yieldToEventLoop();cancelled(signal);onProgress?.(number,starts);
  const order=number===0?searchPool:shuffleOptimal(searchPool,(seed+Math.imul(number,2654435761))>>>0);
  const preferred=task==='exchange'&&number===0?initial.filter(index=>!fixed.has(index)):[];
  const start={number,order};
  let selected=d?greedyD({locked,model,size},start,preferred):
   greedyDistance({locked,distances,keys,size},start,preferred,vectors);
  if(selected.length!==size)continue;
  const before=score(selected);
  if(number===0)firstScore=before;
  attempted++;
  let runReason=passes?'Exchange pass limit':'Sequential design';
  for(let pass=0;pass<passes;pass++){
   await yieldToEventLoop();cancelled(signal);
   const estimate=(selected.length-fixed.size)*(order.length-selected.length+fixed.size);
   if(evaluations+estimate>EXCHANGE_BUDGET){runReason='Exchange evaluation budget';break;}
   const check=d?bestDSwap(selected,fixed,order,model):bestDistanceSwap(selected,fixed,order,distances,keys);
   evaluations+=check.count;
   if(!check.swap){runReason=check.numerical?'Numerical exchange limit':'No improving single exchange';break;}
   const [out,into]=check.swap;
   const next=selected.map(index=>index===out?into:index);
   if(compare(score(next),score(selected))<=0){runReason='Numerical exchange limit';break;}
   selected=next;
  }
  const value=score(selected);
  if(!best||compare(value,bestScore)>0){best=selected;bestScore=value;reason=runReason;}
  if(evaluations>=EXCHANGE_BUDGET)break;
 }
 if(!best)throw new DataError('STATISTICAL_NUMERIC_FAILURE','A complete estimable design could not be built from the eligible settings.');
 return {indices:best,score:bestScore,initialScore:initial.length?score(initial):firstScore,evaluations,starts:attempted,reason,proven:false};
}

export function auditSpacing(indices,keys,vectors){
 const distinct=uniquePoints(indices,keys),distances=distanceTable(distinct.map(index=>vectors[index]));
 const {min,max,count}=spacing(distinct.map((_,i)=>i),distances);
 const nearest=distinct.map((_,i)=>distances[i].reduce((best,d,j)=>i!==j?Math.min(best,d):best,Infinity));
 return {distinct:distinct.length,min:count?Math.sqrt(min):null,max:count?Math.sqrt(max):null,
  meanNearest:count?nearest.reduce((sum,d)=>sum+Math.sqrt(d),0)/nearest.length:null};
}
