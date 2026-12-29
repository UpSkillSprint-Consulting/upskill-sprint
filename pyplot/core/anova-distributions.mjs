/** Probabilities for analysis of variance: the F tail, the studentized range (Tukey, Games-Howell) and Dunnett's test (also used by Hsu's MCB). */
import {logGamma} from './histogram-distribution-fit.mjs';

function betaFraction(a,b,x){
 const tiny=1e-300,guard=value=>Math.abs(value)<tiny?tiny:value;
 let c=1,d=1/guard(1-(a+b)*x/(a+1)),value=d;
 for(let m=1;m<20000;m++){
  const even=m*(b-m)*x/((a+2*m-1)*(a+2*m)),odd=-(a+m)*(a+b+m)*x/((a+2*m)*(a+2*m+1));
  d=1/guard(1+even*d);c=guard(1+even/c);value*=d*c;
  d=1/guard(1+odd*d);c=guard(1+odd/c);
  const change=d*c;value*=change;
  if(Math.abs(change-1)<1e-15)break;
 }
 return value;
}
/** The chance of an F value this large or larger. */
export function fTail(f,df1,df2){
 if(!(f>0))return 1;
 const a=df2/2,b=df1/2,x=df2/(df2+df1*f),y=df1*f/(df2+df1*f);
 const front=Math.exp(logGamma(a+b)-logGamma(a)-logGamma(b)+a*Math.log1p(-y)+b*Math.log(y));
 return Math.max(0,Math.min(1,x<(a+1)/(a+b+2)?front*betaFraction(a,b,x)/a:1-front*betaFraction(b,a,y)/b));
}

/** Area under the standard normal curve below z (Hart's approximation, as given by West). */
export function normalCdf(z){
 const x=Math.abs(z);
 if(x>38)return z>0?1:0;
 const density=Math.exp(-x*x/2);
 let tail;
 if(x<7.07106781186547){
  const top=((((((.0352624965998911*x+.700383064443688)*x+6.37396220353165)*x+33.912866078383)*x+112.079291497871)*x+221.213596169931)*x+220.206867912376);
  const bottom=(((((((.0883883476483184*x+1.75566716318264)*x+16.064177579207)*x+86.7807322029461)*x+296.564248779674)*x+637.333633378831)*x+793.826512519948)*x+440.413735824752);
  tail=density*top/bottom;
 }else tail=density/(x+1/(x+2/(x+3/(x+4/(x+.65)))))/2.506628274631;
 return z>0?1-tail:tail;
}

// Sums over evenly spaced points converge very fast here, because every integrand fades smoothly to zero at both ends.
function spreadWeights(df){
 // The standard deviation estimate divided by the true value, on a log scale.
 const height=u=>df*(u+.5-Math.exp(2*u)/2),edge=sign=>{
  let near=0,far=sign;
  while(height(far)>-40)far*=2;
  for(let i=0;i<60;i++){const middle=(near+far)/2;if(height(middle)>-40)near=middle;else far=middle;}
  return far;
 };
 const low=edge(-1),high=edge(1),count=Math.max(90,Math.ceil((high-low)/.08)),step=(high-low)/count,list=[];
 let total=0;
 for(let i=0;i<=count;i++){const u=low+i*step,weight=Math.exp(height(u));total+=weight;list.push([Math.exp(u),weight]);}
 return list.map(([ratio,weight])=>[ratio,weight/total]);
}
// Noncentral Student t rejection probability for a two-sided test.
export function twoSidedStudentPower(df,critical,noncentrality){
 if(!Number.isSafeInteger(df)||df<1||!(critical>0)||!(noncentrality>=0))return null;
 if(noncentrality===Infinity)return 1;
 return average(spreadWeights(df),ratio=>normalCdf(noncentrality-critical*ratio)+normalCdf(-noncentrality-critical*ratio));
}

function normalWeights(step){
 const list=[],half=Math.ceil(8.5/step);
 for(let i=-half;i<=half;i++){const z=i*step;list.push([z,Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*step]);}
 return list;
}
const average=(weights,value)=>{let sum=0;for(const [ratio,weight] of weights)sum+=weight*value(ratio);return Math.max(0,Math.min(1,sum));};

/** Solves chance(x) = target for a chance that rises with x. */
function solve(chance,target,start){
 let low=0,high=start;
 while(chance(high)<target&&high<1e6){low=high;high*=2;}
 let below=chance(low)-target,above=chance(high)-target,side=0;
 for(let i=0;i<100&&high-low>1e-9*high;i++){
  // The Illinois rule: a straight-line guess that cannot stall at one end.
  const guess=i%8===7?(low+high)/2:(low*above-high*below)/(above-below),value=chance(guess)-target;
  if(Math.abs(value)<1e-13)return guess;
  if(value>0){high=guess;above=value;if(side===1)below/=2;side=1;}else{low=guess;below=value;if(side===-1)above/=2;side=-1;}
 }
 return (low+high)/2;
}

/** Studentized range of `count` means with `df` error degrees of freedom. */
export function studentizedRange(count,df){
 const spreads=spreadWeights(df),normals=normalWeights(.12).map(([z,weight])=>[z,weight,normalCdf(z)]);
 const range=width=>{
  if(!(width>0))return 0;
  let sum=0;
  for(const [z,weight,below] of normals)sum+=weight*(below-normalCdf(z-width))**(count-1);
  return Math.min(1,count*sum);
 };
 const cdf=q=>average(spreads,ratio=>range(q*ratio));
 return {cdf,tail:q=>1-cdf(q),critical:level=>solve(cdf,level,4)};
}

/** The largest of several t values that share one control group. `sizes` are the other groups. */
export function dunnett(control,sizes,df,{oneSided=false}={}){
 // Equal group sizes give equal factors, so count them instead of repeating them.
 const kinds=new Map();
 for(const size of sizes)kinds.set(size,(kinds.get(size)??0)+1);
 const factors=[...kinds].map(([size,times])=>({shared:Math.sqrt(size/(size+control)),own:Math.sqrt(control/(size+control)),times}));
 const spreads=spreadWeights(df),normals=normalWeights(Math.max(.004,Math.min(.12,.3*Math.min(...factors.map(item=>item.own)))));
 const cdf=t=>average(spreads,ratio=>{
  const limit=t*ratio;
  let sum=0;
  for(const [z,weight] of normals){
   let product=weight;
   for(const {shared,own,times} of factors)product*=(normalCdf((shared*z+limit)/own)-(oneSided?0:normalCdf((shared*z-limit)/own)))**times;
   sum+=product;
  }
  return sum;
 });
 return {cdf,tail:t=>1-cdf(t),critical:level=>solve(cdf,level,3)};
}
