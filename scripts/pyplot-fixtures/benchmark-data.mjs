export const SIZES=Object.freeze([[1000,10],[10000,10],[50000,20],[100000,20],[250000,20],[500000,10]].map(Object.freeze));
export function makeInput(rows,columns){return {name:'Synthetic benchmark',source:{kind:'sample'},columns:Array.from({length:columns},(_,i)=>({name:'C'+i,type:'number'})),rows:Array.from({length:rows},(_,i)=>Array.from({length:columns},(_,j)=>(i+j)%97===0?null:(i*17+j)%1000))};}
export function projectionWidth(rows,columns){return Math.min(2,columns,Math.floor(100000/rows));}
export function stats(values){const s=[...values].sort((a,b)=>a-b);return {min:s[0],median:s[Math.floor((s.length-1)/2)],max:s.at(-1),samples:s};}
