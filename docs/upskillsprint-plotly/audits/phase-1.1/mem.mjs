const {DatasetRegistry}=await import('../../../../pyplot/core/dataset.mjs');
const heap=()=>{global.gc();global.gc();return process.memoryUsage().heapUsed};
const words=['alpha','bravo','charlie','delta','echo','foxtrot','golf','hotel','india','juliet'];
const gens={integer:(i,j)=>(i+j)%97===0?null:(i*17+j)%1000,double:(i,j)=>(i+j)%97===0?null:Math.sin(i*31+j)*1000.123,
 mixed:(i,j)=>{const k=j%4;if((i+j)%97===0)return null;return k===0?Math.sin(i+j)*100:k===1?words[(i+j)%10]+'-'+(i%100):k===2?(i+j)%2===0:(i*7+j)%500;},
 text:(i,j)=>(i+j)%97===0?null:words[(i*3+j)%10]+'_'+((i*j)%1000)};
const [profile,rows,cols]=[process.argv[2],+process.argv[3],+process.argv[4]];
const b0=heap();
let input={name:'b',source:{kind:'sample'},columns:Array.from({length:cols},(_,j)=>({name:'C'+j})),rows:Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>gens[profile](i,j)))};
const b1=heap();
const reg=new DatasetRegistry();const d=reg.register(input);
const b2=heap();input=null;const b3=heap();
console.log(JSON.stringify({profile,rows,cols,inputMB:+((b1-b0)/1e6).toFixed(1),registryMB:+((b3-b0)/1e6).toFixed(1),bytesPerCell:+((b3-b0)/(rows*cols)).toFixed(1),rowCount:d.rowCount}));
