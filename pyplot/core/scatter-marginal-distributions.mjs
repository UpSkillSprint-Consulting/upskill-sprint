// The Gaussian KDE uses a bounded grid of bin centers weighted by every row.
const GRID=128;
const STEPS=80;
const GAUSSIAN=Math.sqrt(2*Math.PI);

export async function marginalDistribution(values,kind,checkpoint,smoothing=1){
 const low=values[0],high=values.at(-1);
 const scale=Math.max(Math.abs(low),Math.abs(high));
 if(!(scale>0)||low===high)return null;
 const min=low/scale,max=high/scale,span=max-min;
 if(!(span>0))return null;
 const n=values.length;
 if(kind==='uniform')return marginalModel({kind,scale,min,max});
 const counts=new Uint32Array(GRID);
 let mean=0,m2=0;
 for(let i=0;i<n;i++){
  const value=values[i]/scale,gap=value-mean;
  mean+=gap/(i+1);
  m2+=gap*(value-mean);
  counts[Math.min(GRID-1,Math.floor((value-min)/span*GRID))]++;
  if(i%2048===2047)await checkpoint('scan');
 }
 const deviation=Math.sqrt(m2/Math.max(1,n-1));
 if(kind==='logistic'){
  const spread=deviation*Math.sqrt(3)/Math.PI;
  if(!(spread>0))return null;
  return marginalModel({kind,scale,mean,spread});
 }
 const width=span/GRID,bandwidth=Math.max(width,1.06*deviation*n**-.2*smoothing);
 const centers=Array.from(counts,(weight,i)=>({weight,center:min+(i+.5)*width})).filter(bin=>bin.weight);
 return marginalModel({kind,scale,centers,n,bandwidth});
}

export function marginalModel(parameters){
 const {kind,scale}=parameters;
 if(kind==='uniform'){
  const {min,max}=parameters,span=max-min;
  return {parameters,scale,pdf:value=>value>=min&&value<=max?1/span:0,
   cdf:value=>Math.max(0,Math.min(1,(value-min)/span))};
 }
 if(kind==='normal'){
  const {mean,spread}=parameters;
  const z=value=>(value-mean)/spread;
  return {parameters,scale,pdf:value=>Math.exp(-.5*z(value)**2)/(spread*GAUSSIAN),cdf:value=>normalCdf(z(value))};
 }
 if(kind==='logistic'){
  const {mean,spread}=parameters;
  const cdf=value=>1/(1+Math.exp((mean-value)/spread));
  return {parameters,scale,cdf,pdf(value){const probability=cdf(value);return probability*(1-probability)/spread;}};
 }
 const {centers,n,bandwidth}=parameters;
 return {parameters,scale,pdf:value=>centers.reduce((sum,{center,weight})=>sum+(weight/n)*Math.exp(-.5*((value-center)/bandwidth)**2),0)/(bandwidth*GAUSSIAN),
  cdf:value=>centers.reduce((sum,{center,weight})=>sum+(weight/n)*normalCdf((value-center)/bandwidth),0)};
}

// Normal CDF approximation with absolute error below 8e-8.
export function normalCdf(z){
 const k=1/(1+.2316419*Math.abs(z));
 const tail=Math.exp(-.5*z*z)/GAUSSIAN*k*(.319381530+k*(-.356563782+k*(1.781477937+k*(-1.821255978+k*1.330274429))));
 return z<0?tail:1-tail;
}

export function distributionCurve(model,min,max,histogram=null,n=0){
 if(!model)return null;
 const {scale,pdf,cdf}=model;
 const mode=histogram?.mode??(histogram?'count':'density'),cumulative=mode.startsWith('cumulative');
 const first=cumulative?cdf((histogram.bins[0]?.lower??min)/scale):0;
 const mass=cumulative?cdf((histogram.bins.at(-1)?.upper??max)/scale)-first:1;
 if(!(mass>0))return null;
 let bin=0;
 const sample=(from,to)=>Array.from({length:STEPS+1},(_,i)=>{
  const fraction=i/STEPS;
  return from*(1-fraction)+to*fraction;
 });
 const samples=sample(min,max);
 if(histogram){
  const originalMin=histogram.bins[0].lower,originalMax=histogram.bins.at(-1).upper;
  const visibleMin=Math.max(min,originalMin),visibleMax=Math.min(max,originalMax);
  if((min<originalMin||max>originalMax)&&visibleMin<visibleMax)samples.push(...sample(visibleMin,visibleMax));
 }
 const modeValue=model.parameters?.mean*scale;
 if(modeValue>min&&modeValue<max)samples.push(modeValue);
 const curve=[...new Set(samples)].sort((a,b)=>a-b).map(value=>{
  const z=value/scale;
  if(cumulative){
   const probability=Math.min(1,Math.max(0,(cdf(z)-first)/mass));
   return [value,probability*(mode==='cumulative-count'?n:1)];
  }
  const density=pdf(z);
  if(mode==='density')return [value,density/scale];
  const bins=histogram.bins;
  while(bin<bins.length-1&&value>=bins[bin].upper)bin++;
  return [value,density*((bins[bin].upper/scale-bins[bin].lower/scale)*n)];
 });
 return curve.every(point=>point.every(Number.isFinite))?curve:null;
}

export function empiricalMarginal(values,limit=512){
 const n=values.length,maxPoints=Math.min(limit,n);
 const steps=[[values[0],0]];
 let previous=0;
 for(let i=0;i<maxPoints;i++){
  const value=values[maxPoints===1?0:Math.floor(i*(n-1)/(maxPoints-1))];
  let low=0,high=n;
  while(low<high){
   const middle=(low+high)>>>1;
   if(values[middle]<=value)low=middle+1;else high=middle;
  }
  if(low===previous)continue;
  steps.push([value,previous/n],[value,low/n]);
  previous=low;
 }
 return steps;
}

export function marginalMarks(points,type){
 if(type==='rug')return points.map(value=>[value,0]);
 if(type!=='beeswarm')return points.map((value,index)=>[value,((index*37)%19-9)/32]);
 const magnitude=Math.max(Math.abs(points[0]),Math.abs(points.at(-1)))||1;
 const span=points.at(-1)/magnitude-points[0]/magnitude;
 const spacing=span/50;
 const positions=[0,-.12,.12,-.24,.24,-.36,.36,-.46,.46];
 const last=positions.map(()=>-Infinity),marks=[];
 for(const value of points){
  const scaled=value/magnitude;
  const lane=last.findIndex(previous=>scaled-previous>spacing);
  if(lane<0)continue;
  last[lane]=scaled;
  marks.push([value,positions[lane]]);
 }
 return marks;
}
