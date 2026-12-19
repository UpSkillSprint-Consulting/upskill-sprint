import {binaryInteger,roundedBinaryRatio,exactCorrelation} from './profile-binary.mjs';

const metric=(value,reason)=>Number.isFinite(value)?{value}:{value:null,reason};

function sum(){
 let value=0,error=0;
 return {
  add(term){const total=value+term;error+=Math.abs(value)>=Math.abs(term)?(value-total)+term:(term-total)+value;value=total;},
  value:()=>value+error
 };
}
const scaleFor=value=>value?2**Math.min(1023,Math.floor(Math.log2(value))):1;

async function exactMoments(x,y,checkpoint){
 const bits=new DataView(new ArrayBuffer(8)),n=BigInt(x.length);
 let sx=0n,sy=0n,xx=0n,xy=0n,yy=0n;
 for(let i=0;i<x.length;i++){
  const a=binaryInteger(x[i],bits),b=binaryInteger(y[i],bits);
  sx+=a;sy+=b;xx+=a*a;xy+=a*b;yy+=b*b;
  if((i+1)%2048===0)await checkpoint();
 }
 const cross=xy*n-sx*sy;
 return {covariance:divisor=>roundedBinaryRatio(cross,n*BigInt(divisor),-2148),
  correlation:exactCorrelation(cross,xx*n-sx*sx,yy*n-sy*sy)};
}

async function moments(x,y,checkpoint){
 let scaleX=0,scaleY=0;
 for(let i=0;i<x.length;i++){
  scaleX=Math.max(scaleX,Math.abs(x[i]));scaleY=Math.max(scaleY,Math.abs(y[i]));
  if((i+1)%2048===0)await checkpoint();
 }
 scaleX=scaleFor(scaleX);scaleY=scaleFor(scaleY);
 const sx=sum(),sy=sum();
 let lost=false;
 for(let i=0;i<x.length;i++){
  const a=x[i]/scaleX,b=y[i]/scaleY;
  lost||=x[i]!==0&&Math.abs(a)<2**-1022||y[i]!==0&&Math.abs(b)<2**-1022;
  sx.add(a);sy.add(b);
  if((i+1)%2048===0)await checkpoint();
 }
 const mx=sx.value()/x.length,my=sy.value()/x.length;
 const xx=sum(),xy=sum(),yy=sum(),dxTotal=sum(),dyTotal=sum(),absoluteCross=sum();
 let variesX=false,variesY=false;
 for(let i=0;i<x.length;i++){
  const dx=x[i]/scaleX-mx,dy=y[i]/scaleY-my;
  variesX||=x[i]!==x[0];variesY||=y[i]!==y[0];
  const product=dx*dy;
  xx.add(dx*dx);xy.add(product);yy.add(dy*dy);dxTotal.add(dx);dyTotal.add(dy);absoluteCross.add(Math.abs(product));
  if((i+1)%2048===0)await checkpoint();
 }
 const cross=xy.value()-dxTotal.value()*dyTotal.value()/x.length;
 const vx=Math.max(0,xx.value()-dxTotal.value()**2/x.length);
 const vy=Math.max(0,yy.value()-dyTotal.value()**2/y.length);
 if(!variesX||!variesY)return {cross:0,scaleX,scaleY,varying:false,correlation:{value:null,reason:'CONSTANT_VARIABLE'}};
 if(lost||Math.abs(cross)<=absoluteCross.value()*32*Number.EPSILON){
  return {...await exactMoments(x,y,checkpoint),varying:true};
 }
 const r=cross/Math.sqrt(vx)/Math.sqrt(vy);
 const correlation=Number.isFinite(r)&&Math.abs(r)<=1+64*Number.EPSILON?
  {value:Math.max(-1,Math.min(1,r))}:{value:null,reason:'NUMERICAL_RANGE'};
 return {cross,scaleX,scaleY,varying:true,correlation};
}

async function ranks(values,checkpoint){
 const order=new Uint32Array(values.length),result=new Float64Array(values.length);
 for(let i=0;i<order.length;i++){order[i]=i;if((i+1)%2048===0)await checkpoint();}
 order.sort((a,b)=>values[a]<values[b]?-1:values[a]>values[b]?1:0);
 await checkpoint(true);
 for(let i=0,j;i<order.length;i=j){
  j=i+1;
  while(j<order.length&&values[order[i]]===values[order[j]]){j++;if(j%2048===0)await checkpoint();}
  for(let k=i;k<j;k++){result[order[k]]=(i+1+j)/2;if((k+1)%2048===0)await checkpoint();}
 }
 return result;
}

export async function pearsonCorrelation(x,y,checkpoint){
 return x.length<2?{value:null,reason:'INSUFFICIENT_OBSERVATIONS'}:(await moments(x,y,checkpoint)).correlation;
}

export async function pairStatistics(x,y,checkpoint){
 const none={value:null,reason:'INSUFFICIENT_OBSERVATIONS'};
 if(!x.length)return {populationCovariance:none,sampleCovariance:none,pearson:none,spearman:none};
 const m=await moments(x,y,checkpoint);
 function covariance(n){
  if(m.covariance)return m.covariance(n);
  const cross=m.cross/n;
  const high=Math.max(m.scaleX,m.scaleY),low=Math.min(m.scaleX,m.scaleY);
  const value=high>1&&low<1?cross*(high*low):cross*high*low;
  return value===0&&cross!==0?{value:null,reason:'NUMERIC_UNDERFLOW'}:metric(value,'NUMERIC_OVERFLOW');
 }
 if(x.length===1)return {populationCovariance:{value:0},sampleCovariance:none,pearson:none,spearman:none};
 let spearman=m.correlation;
 if(m.varying){
  const a=await ranks(x,checkpoint),b=await ranks(y,checkpoint);
  spearman=(await moments(a,b,checkpoint)).correlation;
 }
 return {populationCovariance:covariance(x.length),sampleCovariance:covariance(x.length-1),pearson:m.correlation,spearman};
}
