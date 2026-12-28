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
  const values=rows.map(row=>row.reduce((product,value,i)=>mask&(1<<i)?product*value:product,1));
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
