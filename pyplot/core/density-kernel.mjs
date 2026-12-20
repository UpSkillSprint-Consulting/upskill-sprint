import {percentile} from './profile-numeric.mjs';

const NORMALIZER=Math.sqrt(2*Math.PI);
const TAIL=5;
const POINT_BUDGET=4096;
export const DENSITY_RUG_LIMIT=160;

// Each occupied band is at most 1/16 of the effective bandwidth wide. Its
// center is the mean of its observations, and all of them contribute weight.
// Using bandwidth rather than dataset span keeps a remote outlier from moving
// a tight cluster or imposing a minimum smoothing width.
function normalize(value,{origin,scale}){
  const centered=value-origin;
  return Number.isFinite(centered)?centered/scale:value/scale-origin/scale;
}

function denormalize(value,{origin,scale}){
  const x=value*scale+origin;
  return Number.isFinite(x)?x:scale*(value+origin/scale);
}

export async function prepareGaussianDensity(values,minimumSmoothing,checkpoint,bandLimit=Infinity,manualBandwidth){
  const n=values.length,low=values[0],high=values[n-1];
  if(n<2||low===high)return null;
  const origin=values[Math.floor(n/2)],scale=Math.max(Math.abs(low),Math.abs(high));
  const model={origin,scale,n};
  let mean=0,m2=0;
  for(let index=0;index<n;index++){
    const value=normalize(values[index],model),gap=value-mean;
    mean+=gap/(index+1);
    m2+=gap*(value-mean);
    if(index%2048===2047)await checkpoint();
  }
  // A positive interquartile spread limits the impact of an isolated extreme
  // value on bandwidth. With tied quartiles, fall back to the sample deviation.
  const deviation=Math.sqrt(m2/(n-1));
  const quartileSpread=(normalize(percentile(values,.75),model)-normalize(percentile(values,.25),model))/1.349;
  const spread=quartileSpread>0?Math.min(deviation,quartileSpread):deviation;
  const base=manualBandwidth===undefined?1.06*spread*n**(-.2):manualBandwidth/scale/minimumSmoothing;
  const h=base*minimumSmoothing;
  const bandwidth=h*scale;
  if(!(bandwidth>0)||!Number.isFinite(bandwidth)||!Number.isFinite(1/(bandwidth*NORMALIZER)))return null;
  const bands=[];
  let band;
  for(let index=0;index<n;index++){
    const value=normalize(values[index],model);
    if(!band||value-band.start>h/16){
      band={start:value,center:value,weight:1};bands.push(band);
    }else band.center+=(value-band.center)/++band.weight;
    if(index%2048===2047)await checkpoint();
  }

  // Preserve dense regions when a matrix contains many sparsely occupied bands.
  // Coarsen by observation weight only when the transferable model exceeds its budget.
  if(bands.length>bandLimit){
    const compact=[];
    let count=0;
    for(const {center,weight} of bands){
      const slot=Math.min(bandLimit-1,Math.floor(count/n*bandLimit));
      const previous=compact.at(-1);
      if(previous?.slot===slot)previous.center+=(center-previous.center)*weight/(previous.weight+=weight);
      else compact.push({slot,center,weight});
      count+=weight;
    }
    return {...model,base,bands:compact};
  }
  return {...model,base,bands};
}

export function* gaussianDensityPoints(model,smoothing,{range,pointBudget=POINT_BUDGET}={}){
  if(!model)return;
  const {scale,n,bands}=model,h=model.base*smoothing,bandwidth=h*scale;
  if(!(bandwidth>0)||!Number.isFinite(bandwidth)||!Number.isFinite(1/(bandwidth*NORMALIZER)))return;
  const low=range?normalize(range[0],model):-Infinity,high=range?normalize(range[1],model):Infinity;
  // Build support around occupied bands and intersect with the visible X range.
  const supports=[];
  for(const {center} of bands){
    const start=Math.max(low,center-TAIL*h),end=Math.min(high,center+TAIL*h),last=supports.at(-1);
    if(end<=start)continue;
    if(last&&start<=last.end)last.end=end;
    else supports.push({start,end});
  }
  const idealSteps=supports.reduce((sum,{start,end})=>sum+Math.ceil((end-start)/h*8),0);
  const stepScale=Math.min(1,Math.max(1,pointBudget-2*supports.length)/idealSteps);
  let first=0,last=0,previousX=-Infinity;
  for(const {start,end} of supports){
    const steps=Math.max(2,Math.floor(Math.ceil((end-start)/h*8)*stepScale));
    for(let index=0;index<=steps;index++){
      const t=index/steps,z=start*(1-t)+end*t,x=denormalize(z,model);
      if(!Number.isFinite(x)||x<=previousX)continue;
      previousX=x;
      while(first<bands.length&&bands[first].center<z-TAIL*h)first++;
      last=Math.max(first,last);
      while(last<bands.length&&bands[last].center<=z+TAIL*h)last++;
      let weight=0;
      for(let k=first;k<last;k++)weight+=bands[k].weight*Math.exp(-.5*((z-bands[k].center)/h)**2);
      const y=weight/n/NORMALIZER/bandwidth;
      if(!Number.isFinite(y))break;
      yield [x,(index===0&&start!==low||index===steps&&end!==high)?0:y];
    }
  }
}

export async function gaussianDensity(values,smoothing,checkpoint,{bandwidth:manualBandwidth,pointBudget,bandLimit,range}={}){
  const model=await prepareGaussianDensity(values,smoothing,checkpoint,bandLimit,manualBandwidth);
  if(!model)return {bandwidth:null,curve:null};
  const bandwidth=model.base*smoothing*model.scale,curve=[];
  for(const point of gaussianDensityPoints(model,smoothing,{pointBudget,range})){
    curve.push(point);
    if(curve.length%512===0)await checkpoint();
  }
  return {bandwidth,curve:curve.length>1&&curve.some(([,y])=>y>0)?curve:null};
}

export function densityRug(values){
  const count=Math.min(DENSITY_RUG_LIMIT,values.length);
  return Array.from({length:count},(_,i)=>values[count===1?0:Math.round(i*(values.length-1)/(count-1))]);
}
