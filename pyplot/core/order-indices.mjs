// A bounded native sort followed by cooperative stable merges. The input buffer
// belongs to the caller and may become scratch. Source positions break ties.
export async function orderIndices(order,compareRows,checkpoint){
 const chunk=4096,compare=(a,b)=>compareRows(a,b)||a-b;
 for(let start=0;start<order.length;start+=chunk){
  order.subarray(start,Math.min(start+chunk,order.length)).sort(compare);
  await checkpoint(true);
 }
 if(order.length<=chunk)return order;
 let from=order,to=new Uint32Array(order.length);
 for(let width=chunk;width<order.length;width*=2){
  for(let start=0;start<order.length;start+=2*width){
   const middle=Math.min(start+width,order.length),end=Math.min(start+2*width,order.length);
   let i=start,j=middle;
   for(let k=start;k<end;k++){
    to[k]=j>=end||i<middle&&compare(from[i],from[j])<=0?from[i++]:from[j++];
    if((k+1)%2048===0)await checkpoint(false);
   }
  }
  [from,to]=[to,from];
 }
 return from;
}
