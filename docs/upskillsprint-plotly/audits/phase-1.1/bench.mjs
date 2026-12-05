// Independent PyPlot core benchmark. Default production limits are used unchanged.
import {performance} from 'node:perf_hooks';
const {DatasetRegistry,selectAnalysisData}=await import('../../../../pyplot/core/dataset.mjs');
const gc=()=>{global.gc();global.gc();};
const heap=()=>{gc();return process.memoryUsage().heapUsed;};
const median=a=>{const s=[...a].sort((x,y)=>x-y);return s[Math.floor(s.length/2)];};
const sizes=[[1000,10],[10000,20],[50000,30],[100000,50],[250000,20],[500000,10]];
const words=['alpha','bravo','charlie','delta','echo','foxtrot','golf','hotel','india','juliet'];
const profiles={
  integer:(i,j)=>(i+j)%97===0?null:(i*17+j)%1000,                       // small ints (V8 Smi best case)
  double:(i,j)=>(i+j)%97===0?null:Math.sin(i*31+j)*1000.123,            // realistic measurements
  mixed:(i,j)=>{const k=j%4;if((i+j)%97===0)return null;return k===0?Math.sin(i+j)*100:k===1?words[(i+j)%10]+'-'+(i%100):k===2?(i+j)%2===0:(i*7+j)%500;},
  text:(i,j)=>(i+j)%97===0?null:words[(i*3+j)%10]+'_'+((i*j)%1000)      // ~9-12 UTF-16 units
};
const trials=Number(process.env.TRIALS??3);const out=[];
for(const [profile,gen] of Object.entries(profiles)) for(const [rows,cols] of sizes){
  const t={reg:[],proj:[],prev:[],clonePrev:[],cloneAna:[],cloneInput:[]};let status='ok',err;
  for(let k=0;k<trials;k++){
    const b0=heap();
    let input={name:'bench',source:{kind:'sample'},columns:Array.from({length:cols},(_,j)=>({name:'C'+j,type:profile==='text'?'text':profile==='mixed'?'mixed':'number'})),rows:Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>gen(i,j)))};
    let s=performance.now();structuredClone(input);t.cloneInput.push(performance.now()-s);   // main->worker 'register' payload
    const reg=new DatasetRegistry();let d;
    s=performance.now();
    try{d=reg.register(input);}catch(e){status='rejected: '+e.code;err=e.message;input=null;break;}
    t.reg.push(performance.now()-s);
    input=null;
    s=performance.now();const r=selectAnalysisData(reg,{datasetId:d.id,version:1,columnIds:d.columns.slice(0,2).map(c=>c.id),missingPolicy:'listwise'});t.proj.push(performance.now()-s);
    if(r.counts.included+r.counts.excluded!==rows) throw Error('invariant');
    const limit=Math.min(1000,Math.floor(100000/cols));
    s=performance.now();const page={rows:d.rows.slice(0,limit)};t.prev.push(performance.now()-s);
    s=performance.now();structuredClone(page);t.clonePrev.push(performance.now()-s);
    const anaRows=Math.min(rows,50000);const ana={rows:r.rows.slice(0,anaRows)};
    s=performance.now();structuredClone(ana);t.cloneAna.push(performance.now()-s);
    reg.clear();
  }
  const m=k=>t[k].length?+median(t[k]).toFixed(1):null;
  out.push({profile,rows,cols,cells:rows*cols,status,registerMs:m('reg'),projectMs:m('proj'),previewSliceMs:m('prev'),clonePreviewMs:m('clonePrev'),clone50kx2Ms:m('cloneAna'),cloneInputMs:m('cloneInput')});
  console.error(JSON.stringify(out.at(-1)));
}
// Columnar comparison for the double profile at the largest numeric sizes
const col=[];
for(const [rows,cols] of [[100000,50],[500000,10]]){
  const b0=heap();const s=performance.now();
  const data=Array.from({length:cols},(_,j)=>{const v=new Float64Array(rows),m=new Uint8Array(rows);for(let i=0;i<rows;i++){const x=profiles.double(i,j);if(x===null)m[i]=1;else v[i]=x;}return {v,m};});
  const build=performance.now()-s;const ids=new Int32Array(rows).map((_,i)=>i);
  const after=process.memoryUsage();gc();const ext=process.memoryUsage().arrayBuffers;
  const p0=performance.now();const keep=[];for(let i=0;i<rows;i++)if(!data[0].m[i]&&!data[1].m[i])keep.push(i);
  const x=Float64Array.from(keep,i=>data[0].v[i]),y=Float64Array.from(keep,i=>data[1].v[i]);const proj=performance.now()-p0;
  const c0=performance.now();structuredClone({x,y});const clone=performance.now()-c0;
  const c1=performance.now();structuredClone({x,y},{transfer:[x.buffer,y.buffer]});const transfer=performance.now()-c1;
  col.push({rows,cols,buildMs:+build.toFixed(1),approxMB:+((rows*cols*9+rows*4)/1e6).toFixed(1),bytesPerCell:9,projectMs:+proj.toFixed(1),cloneProjectionMs:+clone.toFixed(2),transferProjectionMs:+transfer.toFixed(2),projectedRows:keep.length});
}
// UUID cost
let s=performance.now();for(let i=0;i<500000;i++)crypto.randomUUID();const uuidMs=performance.now()-s;
console.log(JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,cpus:(await import('node:os')).cpus().length,trials,results:out,columnar:col,uuid500kMs:+uuidMs.toFixed(1)},null,1));
