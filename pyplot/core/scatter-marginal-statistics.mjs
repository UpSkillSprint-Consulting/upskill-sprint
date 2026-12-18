import {histogramCounts,numericHistogram,numericProfile,percentile} from './profile-numeric.mjs';
import {isHistogramMarginal,marginalEdges} from './scatter-marginal-options.mjs';

import {distributionCurve,empiricalMarginal,marginalDistribution,marginalMarks,normalCdf} from './scatter-marginal-distributions.mjs';

const MARK_LIMIT=250;
const normalConstant=Math.sqrt(2*Math.PI);

const sample=(values,offset,length)=>{
 const count=Math.min(length,MARK_LIMIT);
 return Array.from({length:count},(_,index)=>values[offset+(count===length?index:Math.floor(index*(length-1)/(count-1)))]);
};

export async function boxPlot(values,{quartiles='linear',showOutliers,showPoints,whiskers='iqr',factor=1.5,percentiles=[5,95]},checkpoint){
 await checkpoint('sort');
 values.sort();
 await checkpoint('sort');
 const n=values.length,median=percentile(values,.5);
 let q1=percentile(values,.25),q3=percentile(values,.75);
 if(quartiles!=='linear'&&n>1){
  const inclusive=quartiles==='inclusive';
  q1=percentile(values.subarray(0,inclusive?Math.ceil(n/2):Math.floor(n/2)),.5);
  q3=percentile(values.subarray(inclusive?Math.floor(n/2):Math.ceil(n/2)),.5);
 }
 const span=q3-q1;
 const lower=whiskers==='range'?values[0]:whiskers==='percentile'?percentile(values,percentiles[0]/100):q1-(factor===0?0:factor*span);
 const upper=whiskers==='range'?values[n-1]:whiskers==='percentile'?percentile(values,percentiles[1]/100):q3+(factor===0?0:factor*span);
 let below=0,above=0;
 while(below<n&&values[below]<lower){below++;if(below%2048===0)await checkpoint('scan');}
 while(above<n-below&&values[n-1-above]>upper){above++;if(above%2048===0)await checkpoint('scan');}
 const box={q1,median,q3,lowerWhisker:whiskers==='percentile'?lower:Math.min(q1,values[below]??q1),
  upperWhisker:whiskers==='percentile'?upper:Math.max(q3,values[n-1-above]??q3),below,above};
 if(quartiles!=='linear')box.quartiles=quartiles;
 if(showOutliers)box.outliers=[...sample(values,0,below),...sample(values,n-above,above)];
 if(showPoints)box.points=sample(values,0,n);
 box.mean=(await numericProfile(values,{detail:'summary'},checkpoint)).metrics.mean.value;
 return {type:'box',box};
}

async function histogramOnRange(values,range,count,checkpoint,sharedEdges){
 const {start,end,width}=range;
 let size=0;
 for(let index=0;index<values.length;index++){
  const value=values[index];
  if(value>=start&&value<=end)values[size++]=value;
  if(index%2048===2047)await checkpoint('scan');
 }
 const selected=values.subarray(0,size);
 const scope={included:size,excluded:values.length-size};
 if(!size)return {values:selected,histogram:{method:null,bins:[],reason:'NO_OBSERVATIONS_IN_RANGE',scope}};
 await checkpoint('sort');
 selected.sort();
 await checkpoint('sort');
 const edges=sharedEdges??marginalEdges(start,end,width,count??Math.ceil(1+Math.log2(size)));
 const bins=await histogramCounts(selected,edges,checkpoint);
 return {values:selected,histogram:{method:width===undefined?'fixed-range':'fixed-width',bins,scope}};
}

function scaleHistogram(histogram,n,scale,cumulative){
 if(scale==='count'&&!cumulative)return histogram;
 const mode=cumulative?(scale==='density'?'cumulative-proportion':'cumulative-count'):'density';
 let running=0,available=0;
 const bins=histogram.bins.map(bin=>{
  running+=bin.count;
  const width=bin.upper-bin.lower,mass=bin.count/n;
  const height=cumulative?(scale==='count'?running:running/n):
   width===0?NaN:Number.isFinite(width)?mass/width:(mass/2)/(bin.upper/2-bin.lower/2);
  if(Number.isFinite(height))available++;
  return {...bin,height:Number.isFinite(height)?height:null};
 });
 return {...histogram,mode,bins,...(bins.length&&available<bins.length?{unavailable:bins.length-available}:{})};
}

async function normalFit(histogram,values,checkpoint){
 if(!histogram.bins.length)return null;
 const {metrics}=await numericProfile(values,{detail:'summary'},checkpoint);
 const mean=metrics.mean.value,deviation=metrics.sampleStdDev.value;
 const {lower:min,upper:firstUpper}=histogram.bins[0],max=histogram.bins.at(-1).upper;
 if(!Number.isFinite(mean)||!Number.isFinite(deviation)||deviation<=0||firstUpper===min)return null;
 const scale=Math.max(Math.abs(min),Math.abs(max),Math.abs(mean),deviation),relativeDeviation=deviation/scale;
 const getZ=value=>(value/scale-mean/scale)/relativeDeviation;
 if(!relativeDeviation)return null;
 const mode=histogram.mode??'count',cumulative=mode.startsWith('cumulative');
 const first=normalCdf(getZ(min)),last=normalCdf(getZ(max)),mass=last-first;
 if(cumulative&&!(mass>0))return null;
 let binIndex=0;
 const curve=Array.from({length:81},(_,index)=>{
  const fraction=index/80,value=min*(1-fraction)+max*fraction,z=getZ(value);
  if(cumulative){
   const proportion=(normalCdf(z)-first)/mass;
   return [value,Math.min(1,Math.max(0,proportion))*(mode==='cumulative-count'?values.length:1)];
  }
  const densityTerm=Math.exp(-.5*z*z)/normalConstant;
  if(mode==='density')return [value,densityTerm/deviation];
  while(binIndex<histogram.bins.length-1&&value>=histogram.bins[binIndex].upper)binIndex++;
  const {lower,upper}=histogram.bins[binIndex];
  return [value,densityTerm*values.length*((upper/scale-lower/scale)/relativeDeviation)];
 });
 if(curve.some(([value,height])=>!Number.isFinite(value)||!Number.isFinite(height)))return null;
 return {mean,deviation,curve};
}

export async function computeScatterMarginal(values,type,checkpoint,bins=null,details={},sharedEdges){
 if(!values.length)return {method:null,bins:[],reason:'NO_ELIGIBLE_OBSERVATIONS',...(type==='histogram'?{}:{type})};
 if(type==='box')return boxPlot(values,details,checkpoint);
 if(!isHistogramMarginal(type)){
  await checkpoint('sort');values.sort();await checkpoint('sort');
  const count=values.length;
  if(type==='ecdf')return {type,count,curve:empiricalMarginal(values)};
  if(['kde','violin','raincloud'].includes(type)){
   const curve=distributionCurve(await marginalDistribution(values,'kde',checkpoint),values[0],values.at(-1));
   if(type!=='raincloud')return {type,count,curve,...(type==='violin'&&!curve&&values[0]===values.at(-1)?{marks:[[values[0],0]]}:{})};
   const {box}=await boxPlot(values,details,checkpoint);
   return {type,count,curve,box,marks:marginalMarks(sample(values,0,count),'strip')};
  }
  return {type,count,marks:marginalMarks(sample(values,0,count),type)};
 }

 let histogram;
 if(details.range)({values,histogram}=await histogramOnRange(values,details.range,bins,checkpoint,sharedEdges));
 else if(sharedEdges){
  await checkpoint('sort');values.sort();await checkpoint('sort');
  histogram={method:'shared-edges',bins:await histogramCounts(values,sharedEdges,checkpoint)};
 }else ({histogram}=await numericHistogram(values,bins,checkpoint));
 histogram=scaleHistogram(histogram,values.length,details.scale??'count',details.cumulative??false);
 if(type==='histogram')return histogram;
 if(type==='normal')return {...histogram,type,fit:await normalFit(histogram,values,checkpoint)};
 const distribution=type==='histogram-kde'?'kde':details.distribution??'logistic';
 const curve=histogram.bins.length&&distributionCurve(await marginalDistribution(values,distribution,checkpoint),
  histogram.bins[0].lower,histogram.bins.at(-1).upper,histogram,values.length);
 return {...histogram,type,fit:curve?{distribution,curve}:null};
}

export async function computeGroupedScatterMarginal(values,categories,type,checkpoint,bins,details){
 const {labels,keys,membership}=categories;
 const sizes=new Uint32Array(labels.length);
 for(let i=0;i<membership.length;i++){
  sizes[membership[i]]++;
  if(i%2048===2047)await checkpoint('scan');
 }
 const byGroup=Array.from(sizes,size=>new Float64Array(size));
 sizes.fill(0);
 for(let i=0;i<values.length;i++){
  const group=membership[i];byGroup[group][sizes[group]++]=values[i];
  if(i%2048===2047)await checkpoint('scan');
 }
 let edges;
 if(values.length&&isHistogramMarginal(type)){
  const pooled=details.range?(await histogramOnRange(values.slice(),details.range,bins,checkpoint)).histogram:
   (await numericHistogram(values.slice(),bins,checkpoint)).histogram;
  if(pooled.bins.length)edges=[pooled.bins[0].lower,...pooled.bins.map(bin=>bin.upper)];
 }
 const groups=[];
 for(const [index,group] of byGroup.entries()){
  const plot=await computeScatterMarginal(group,type,checkpoint,bins,details,edges);
  groups.push({key:keys[index],label:labels[index],count:group.length,plot});
 }
 return {type,groups};
}
