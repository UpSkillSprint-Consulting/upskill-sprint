/** Counts on round, shared edges, so several samples can be compared bar by bar. */
export function histogramSteps(samples){
 let low=Infinity,high=-Infinity,size=0;
 for(const values of samples){
  size=Math.max(size,values.length);
  for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
 }
 const rough=(high-low)/Math.min(40,Math.ceil(1+Math.log2(size)));
 if(!(rough>0)||!Number.isFinite(rough))return null;
 const power=10**Math.floor(Math.log10(rough)),step=[1,2,2.5,5,10].map(part=>part*power).findLast(part=>part<=rough*1.0000001);
 // A tiny allowance keeps a value that sits on an edge in the bar that starts there.
 const place=value=>Math.floor(value/step+1e-9),start=place(low),length=place(high)-start+1;
 if(!(length>0&&length<=400))return null;
 return {step,edges:Array.from({length},(_,index)=>(start+index)*step),
  counts:samples.map(values=>{const counts=Array(length).fill(0);for(const value of values)counts[place(value)-start]++;return counts;})};
}
