import {matrixDomain,matrixPosition,matrixValue} from './scatter-matrix.mjs';

import {percentile} from './profile-numeric.mjs';

const GRID=44;
const root3=Math.sqrt(3);
const bound=(value,lo,hi)=>Math.max(lo,Math.min(hi,value));

function hexRound(q,r){
 let x=Math.round(q),z=Math.round(r);
 const y=Math.round(-q-r),dx=Math.abs(x-q),dz=Math.abs(z-r);
 if(dx>Math.abs(y+q+r)&&dx>dz)x=-y-z;
 else if(dz>Math.abs(y+q+r))z=-x-y;
 return [x,z];
}

function gaussianWeights(sigma){
 const radius=Math.ceil(sigma*4);
 const kernel=Array.from({length:2*radius+1},(_,i)=>Math.exp(-.5*((i-radius)/sigma)**2));
 const total=kernel.reduce((a,b)=>a+b,0);
 return {radius,weights:kernel.map(value=>value/total)};
}

// Separable Gaussian smoothing of the full observation grid. The input grid uses bilinear binning.
function smoothGrid(source,sigma){
 const {radius,weights}=gaussianWeights(sigma),intermediate=new Float64Array(source.length),result=new Float64Array(source.length);
 for(let y=0;y<GRID;y++)for(let x=0;x<GRID;x++){
  for(let i=Math.max(-radius,-x);i<=Math.min(radius,GRID-1-x);i++)
   intermediate[y*GRID+x]+=source[y*GRID+x+i]*weights[i+radius];
 }
 for(let y=0;y<GRID;y++)for(let x=0;x<GRID;x++){
  for(let i=Math.max(-radius,-y);i<=Math.min(radius,GRID-1-y);i++)
   result[y*GRID+x]+=intermediate[(y+i)*GRID+x]*weights[i+radius];
 }
 return result;
}

async function densityDomain(values,min,max,checkpoint){
 // A bounded working copy keeps sorting independent of worksheet alignment.
 await checkpoint('sort');
 const sorted=values.slice().sort();
 await checkpoint('sort');
 const scale=Math.max(Math.abs(min),Math.abs(max))||1;
 const q1=percentile(sorted,.25)/scale,q3=percentile(sorted,.75)/scale;
 const span=q3-q1;
 if(span){
  const low=Math.max(min,(q1-3*span)*scale),high=Math.min(max,(q3+3*span)*scale);
  return matrixDomain(low,high);
 }
 // With a zero IQR, use an interior range or center the grid on the repeated value.
 return matrixDomain(percentile(sorted,.05),percentile(sorted,.95));
}

export async function computeFusionAggregate(alignment,categories,settings,checkpoint){
 const {x,y}=alignment;
 if(!x.length)return null;
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(let i=0;i<x.length;i++){
  if(i%2048===0)await checkpoint('scan');
  minX=Math.min(minX,x[i]);maxX=Math.max(maxX,x[i]);minY=Math.min(minY,y[i]);maxY=Math.max(maxY,y[i]);
 }
 const hex=settings.mode==='hexbin';
 const domains=hex||settings.densityRange==='full'?[matrixDomain(minX,maxX),matrixDomain(minY,maxY)]:
  [await densityDomain(x,minX,maxX,checkpoint),await densityDomain(y,minY,maxY,checkpoint)];
 const binCount=settings.bins??bound(Math.round(Math.cbrt(x.length)*1.7),10,32);
 const radius=1/(root3*binCount),side=GRID-1;
 const bucket=()=>({n:0,outside:0,counts:hex?new Map():new Float64Array(GRID**2)});
 const pooled=bucket(),groups=(categories?.keys??[]).map(bucket);
 const pointBins=hex?new Uint32Array(x.length):null;
 const geometry=[],locationIds=new Map();
 function add(scope,cell,u,v){
  if(!scope)return;
  scope.n++;
  if(hex){scope.counts.set(cell,(scope.counts.get(cell)??0)+1);return;}
  if(u<0||u>side||v<0||v>side){scope.outside++;return;}
  const i=Math.floor(u),j=Math.floor(v),dx=u-i,dy=v-j;
  scope.counts[j*GRID+i]+=(1-dx)*(1-dy);
  if(i<side)scope.counts[j*GRID+i+1]+=dx*(1-dy);
  if(j<side)scope.counts[(j+1)*GRID+i]+=(1-dx)*dy;
  if(i<side&&j<side)scope.counts[(j+1)*GRID+i+1]+=dx*dy;
 }
 for(let i=0;i<x.length;i++){
  if(i%2048===0)await checkpoint('scan');
  const nx=matrixPosition(x[i],domains[0]),ny=matrixPosition(y[i],domains[1]);
  let id,u,v;
  if(hex){
   const [q,r]=hexRound((nx/root3-ny/3)/radius,2*ny/(3*radius)),key=q+':'+r;
   if(!locationIds.has(key)){
    locationIds.set(key,geometry.length);
    geometry.push([radius*root3*(q+r/2),radius*1.5*r]);
   }
   id=locationIds.get(key);pointBins[i]=id;
  }else{u=(.10+.80*nx)*side;v=(.10+.80*ny)*side;}
  add(pooled,id,u,v);
  add(groups[categories?.membership[i]],id,u,v);
 }
 const convert=(nx,ny)=>[matrixValue(nx,domains[0]),matrixValue(ny,domains[1])];
 const bins=geometry.map(([nx,ny])=>({
  center:convert(nx,ny),
  vertices:Array.from({length:6},(_,i)=>{
   const angle=Math.PI/6+i*Math.PI/3;
   return convert(nx+radius*Math.cos(angle),ny+radius*Math.sin(angle));
  }),
 }));
 const coords=Array.from({length:GRID},(_,i)=>(i/side-.10)/.80);
 const grid=hex?null:{x:coords.map(value=>matrixValue(value,domains[0])),y:coords.map(value=>matrixValue(value,domains[1]))};
 const sigma=bound(x.length**(-1/6)*8,1.15,5)*(settings.bandwidth??1);
 const finish=scope=>{
  if(hex){
   const cells=[...scope.counts].map(([id,count])=>({id,count,value:settings.metric==='percent'?100*count/scope.n:count}));
   return {n:scope.n,cells,max:cells.reduce((peak,cell)=>Math.max(peak,cell.value),0)};
  }
  const values=smoothGrid(scope.counts,sigma);
  if(scope.n)for(let i=0;i<values.length;i++)values[i]/=scope.n;
  return {n:scope.n,outside:scope.outside,values,max:values.reduce((peak,value)=>Math.max(peak,value),0)};
 };
 const series=groups.map((group,i)=>({key:categories.keys[i],label:categories.labels[i],...finish(group)}));
 const overall=finish(pooled);
 return {mode:settings.mode,pooled:overall,groups:series,groupMax:Math.max(0,...series.map(series=>series.max)),
  ...(hex?{bins,pointBins,sourceIndices:alignment.sourceIndices,membership:categories?.membership}:{grid,sigma})};
}

export function fusionHexCsv(aggregate){
 const quote=text=>'"'+(/^[\t\r\n]|^\s*[=+@-]/.test(text)?"'"+text:text).replaceAll('"','""')+'"';
 const output=['scope,center_x,center_y,count,percent\r\n'];
 for(const scope of [{label:'Pooled',...aggregate.pooled},...aggregate.groups])for(const {id,count} of scope.cells){
  const [x,y]=aggregate.bins[id].center;
  output.push([quote(scope.label),x,y,count,100*count/scope.n].join(',')+'\r\n');
 }
 return output;
}
