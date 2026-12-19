import {percentile} from './profile-numeric.mjs';

const NORMALIZER=Math.sqrt(2*Math.PI);
const TAIL=5;
const POINT_BUDGET=4096;
export const DENSITY_RUG_LIMIT=160;

// Each occupied band is at most 1/16 of the effective bandwidth wide. Its
// center is the mean of its observations, and all of them contribute weight.
// Using bandwidth rather than dataset span keeps a remote outlier from moving
// a tight cluster or imposing a minimum smoothing width.
export async function gaussianDensity(values,smoothing,checkpoint){
  const n=values.length,low=values[0],high=values[n-1];
  if(n<2||low===high)return {bandwidth:null,curve:null};
  const origin=values[Math.floor(n/2)],scale=Math.max(Math.abs(low),Math.abs(high));
  const normalize=value=>{
    const centered=value-origin;
    return Number.isFinite(centered)?centered/scale:value/scale-origin/scale;
  };
  const denormalize=value=>{
    const x=value*scale+origin;
    return Number.isFinite(x)?x:scale*(value+origin/scale);
  };
  let mean=0,m2=0;
  for(let index=0;index<n;index++){
    const value=normalize(values[index]),gap=value-mean;
    mean+=gap/(index+1);
    m2+=gap*(value-mean);
    if(index%2048===2047)await checkpoint();
  }
  // A positive interquartile spread limits the impact of an isolated extreme
  // value on bandwidth. With tied quartiles, fall back to the sample deviation.
  const deviation=Math.sqrt(m2/(n-1));
  const quartileSpread=(normalize(percentile(values,.75))-normalize(percentile(values,.25)))/1.349;
  const spread=quartileSpread>0?Math.min(deviation,quartileSpread):deviation;
  const h=1.06*spread*n**(-.2)*smoothing;
  const bandwidth=h*scale;
  if(!(bandwidth>0)||!Number.isFinite(bandwidth)||!Number.isFinite(1/(bandwidth*NORMALIZER)))
    return {bandwidth:null,curve:null};
  const bands=[];
  let band;
  for(let index=0;index<n;index++){
    const value=normalize(values[index]);
    if(!band||value-band.start>h/16){
      band={start:value,center:value,weight:1};bands.push(band);
    }else band.center+=(value-band.center)/++band.weight;
    if(index%2048===2047)await checkpoint();
  }

  // Sample the occupied support intervals separately instead of interpolating
  // on a grid that spans all empty gaps between the observations.
  const supports=[];
  for(const {center} of bands){
    const start=center-TAIL*h,end=center+TAIL*h,last=supports.at(-1);
    if(last&&start<=last.end)last.end=end;
    else supports.push({start,end});
  }
  const idealSteps=supports.reduce((sum,{start,end})=>sum+Math.ceil((end-start)/h*8),0);
  const stepScale=Math.min(1,Math.max(1,POINT_BUDGET-2*supports.length)/idealSteps);
  const curve=[];
  let first=0,last=0;
  for(const {start,end} of supports){
    const steps=Math.max(2,Math.floor(Math.ceil((end-start)/h*8)*stepScale));
    for(let index=0;index<=steps;index++){
      const t=index/steps,z=start*(1-t)+end*t,x=denormalize(z);
      if(!Number.isFinite(x)||curve.length&&x<=curve.at(-1)[0])continue;
      while(first<bands.length&&bands[first].center<z-TAIL*h)first++;
      last=Math.max(first,last);
      while(last<bands.length&&bands[last].center<=z+TAIL*h)last++;
      let weight=0;
      for(let k=first;k<last;k++)weight+=bands[k].weight*Math.exp(-.5*((z-bands[k].center)/h)**2);
      const y=weight/n/NORMALIZER/bandwidth;
      if(!Number.isFinite(y))return {bandwidth,curve:null};
      curve.push([x,index===0||index===steps?0:y]);
      if(curve.length%512===0)await checkpoint();
    }
  }
  return {bandwidth,curve:curve.length>1&&curve.some(([,y])=>y>0)?curve:null};
}

export function densityRug(values){
  const count=Math.min(DENSITY_RUG_LIMIT,values.length);
  return Array.from({length:count},(_,i)=>values[count===1?0:Math.round(i*(values.length-1)/(count-1))]);
}
