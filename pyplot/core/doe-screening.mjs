/** The 12-run Paley construction used by Plackett–Burman screening designs. */
export const PB12_RUNS=12;
export const PB12_MAX_FACTORS=11;
const positiveOffsets=new Set([0,1,3,4,5,9]);

export function plackettBurman12(count){
 if(!Number.isInteger(count)||count<2||count>PB12_MAX_FACTORS)
  throw new RangeError('Choose two to eleven factors for the 12-run Plackett–Burman design.');
 return Array.from({length:PB12_RUNS},(_,row)=>Array.from({length:count},(_,column)=>
  row<PB12_MAX_FACTORS&&positiveOffsets.has((row-column+PB12_MAX_FACTORS)%PB12_MAX_FACTORS)?1:-1));
}

// Centering the term columns also makes this usable when an eligible run is missing.
export function screeningAliasCorrelations(rows,masks){
 const columns=masks.map(mask=>{
  const values=mask<0?rows.map(row=>row[Math.log2(-mask)]**2):
   rows.map(row=>row.reduce((product,value,i)=>mask&(1<<i)?product*value:product,1));
  const mean=values.reduce((sum,value)=>sum+value,0)/values.length;
  const centered=values.map(value=>value-mean);
  const norm=Math.sqrt(centered.reduce((sum,value)=>sum+value*value,0));
  return norm?centered.map(value=>value/norm):null;
 });
 const pairs=[];
 for(let i=0;i<masks.length;i++)for(let j=i+1;j<masks.length;j++){
  const x=columns[i],y=columns[j];
  if(!x||!y){pairs.push({first:masks[i],second:masks[j],correlation:null});continue;}
  const correlation=x.reduce((sum,value,k)=>sum+value*y[k],0);
  pairs.push({first:masks[i],second:masks[j],correlation:Math.abs(correlation)<1e-12?0:Math.max(-1,Math.min(1,correlation))});
 }
 return pairs;
}

export const DSD_MAX_FACTORS=11;

// GF(9) = GF(3)[i], where i² = -1. The other supported fields are prime.
function fieldOperations(q){
 const modulo=(value,base)=>((value%base)+base)%base;
 if(q!==9)return {subtract:(a,b)=>modulo(a-b,q),square:a=>modulo(a*a,q)};
 return {
  subtract(a,b){return modulo(a%3-b%3,3)+3*modulo(Math.floor(a/3)-Math.floor(b/3),3);},
  square(value){
   const a=value%3,b=Math.floor(value/3);
   return modulo(a*a-b*b,3)+3*modulo(2*a*b,3);
  },
 };
}

export function definitiveScreening(factors){
 if(factors.length<2||factors.length>DSD_MAX_FACTORS||!factors.some(factor=>factor.type==='continuous'))
  throw new RangeError('Definitive screening requires two to eleven factors and at least one continuous factor.');
 const q=Math.max(5,factors.length%2?factors.length:factors.length-1);
 const field=fieldOperations(q),squares=new Set(Array.from({length:q-1},(_,i)=>field.square(i+1)));
 const character=value=>value===0?0:squares.has(value)?1:-1;
 const base=Array.from({length:q+1},(_,i)=>factors.map((factor,j)=>{
  const value=i===0?(j===0?0:1):j===0?character(field.subtract(0,1)):character(field.subtract(j-1,i-1));
  return value===0&&factor.type==='categorical'?1:value;
 }));
 const invert=row=>row.map(value=>value===0?0:-value),paired=base.flatMap(row=>[row,invert(row)]);
 const category=factors.flatMap((factor,i)=>factor.type==='categorical'?[i]:[]);
 if(!category.length)return [...paired,Array(factors.length).fill(0)];
 // For multiple categories, choose the opposite pseudo-center pair with the smallest
 // summed squared correlation between categorical main-effect columns.
 const pairs=category.flatMap((column,i)=>category.slice(i+1).map((other,j)=>({
  first:i,second:i+j+1,cross:paired.reduce((sum,row)=>sum+row[column]*row[other],0),
 })));
 let winner=0,best=Infinity;
 for(let candidate=0;candidate<2**(category.length-1);candidate++){
  const sign=i=>i===0||!(candidate&(1<<(i-1)))?1:-1;
  const score=pairs.reduce((sum,{first,second,cross})=>sum+(cross+2*sign(first)*sign(second))**2,0);
  if(score<best){best=score;winner=candidate;}
 }
 const middle=Array(factors.length).fill(0);
 category.forEach((column,i)=>{middle[column]=i===0||!(winner&(1<<(i-1)))?1:-1;});
 return [...paired,middle,invert(middle)];
}

export function screeningMainAlias(rows,factors){
 const count=factors.length,main=Array.from({length:count},(_,i)=>1<<i),terms=[...main];
 for(let i=0;i<count;i++)for(let j=i+1;j<count;j++)terms.push((1<<i)|(1<<j));
 // A negative mask denotes the pure quadratic of its one factor.
 for(let i=0;i<count;i++)if(factors[i].type==='continuous'&&rows.some(row=>row[i]===0))terms.push(-(1<<i));
 const comparisons=screeningAliasCorrelations(rows,terms).filter(({first,second})=>main.includes(first)!==main.includes(second));
 return Math.max(0,...comparisons.map(({correlation})=>Math.abs(correlation??0)));
}
