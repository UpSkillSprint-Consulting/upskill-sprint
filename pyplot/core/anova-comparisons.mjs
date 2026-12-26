import {dunnett,studentizedRange} from './anova-distributions.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';

/** Letters for groups of means. Means that share a letter are not significantly different (Piepho's insert-and-absorb method). */
export function groupLetters(order,differs){
 let sets=[new Set(order)];
 for(let i=0;i<order.length;i++)for(let j=i+1;j<order.length;j++){
  const a=order[i],b=order[j];
  if(!differs(a,b))continue;
  sets=sets.flatMap(set=>set.has(a)&&set.has(b)?[a,b].map(drop=>new Set([...set].filter(item=>item!==drop))):[set]);
  sets=sets.filter((set,index)=>!sets.some((other,at)=>at!==index&&(other.size>set.size||other.size===set.size&&at<index)&&[...set].every(item=>other.has(item))));
 }
 const rank=set=>order.map((item,index)=>set.has(item)?index:null).filter(index=>index!==null);
 sets.sort((a,b)=>{const x=rank(a),y=rank(b);for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i]!==y[i])return x[i]-y[i];return y.length-x.length;});
 return new Map(order.map(item=>[item,sets.map((set,index)=>set.has(item)?letter(index):'').filter(Boolean)]));
}
const letter=index=>(index>25?letter(Math.floor(index/26)-1):'')+String.fromCharCode(65+index%26);

/**
 * Confidence intervals and adjusted p-values for differences between means.
 * `error` holds the pooled mean square and its degrees of freedom. Games-Howell uses each pair's own spread instead.
 */
export function compareMeans(samples,{comparison,errorRate,control=0,best='largest'},error){
 const alpha=errorRate/100,level=1-alpha,count=samples.length;
 const spread=(a,b)=>Math.sqrt(error.ms*(1/a.n+1/b.n));
 const pair=(from,to)=>({from,to,estimate:samples[to].mean-samples[from].mean,se:spread(samples[from],samples[to]),df:error.df});
 const finish=(item,margin,p)=>({...item,t:item.estimate/item.se,p,interval:[item.estimate-margin,item.estimate+margin],significant:p<alpha-1e-12});
 if(comparison==='dunnett'){
  const others=samples.map((_,index)=>index).filter(index=>index!==control),test=dunnett(samples[control].n,others.map(index=>samples[index].n),error.df),critical=test.critical(level);
  const pairs=others.map(index=>pair(control,index)).map(item=>finish(item,critical*item.se,test.tail(Math.abs(item.estimate/item.se))));
  return {pairs,individual:1-studentTail(critical,error.df),simultaneous:level};
 }
 if(comparison==='mcb'){
  const sign=best==='largest'?1:-1,means=samples.map(sample=>sign*sample.mean),tests=new Map();
  const seen=samples.map((sample,index)=>{
   const sizes=samples.filter((_,at)=>at!==index).map(other=>other.n).sort((a,b)=>a-b),key=sample.n+':'+sizes.join();
   if(!tests.has(key)){const test=dunnett(sample.n,sizes,error.df,{oneSided:true});tests.set(key,{test,critical:test.critical(level)});}
   const {test,critical}=tests.get(key),rivals=samples.map((other,at)=>({at,gap:means[index]-means[at],se:spread(sample,other)})).filter(({at})=>at!==index);
   return {critical,rivals,upper:Math.max(0,Math.min(...rivals.map(({gap,se})=>gap+critical*se))),
    p:Math.min(1,test.tail(Math.max(...rivals.map(({gap,se})=>-gap/se))))};
  });
  const contenders=seen.map((_,index)=>index).filter(index=>seen[index].upper>0);
  const pairs=seen.map(({rivals,upper,p},index)=>{
   const nearest=rivals.reduce((top,rival)=>rival.gap<top.gap?rival:top),ahead=nearest.gap>0;
   const lower=contenders.length===1&&contenders[0]===index?0:Math.min(0,...rivals.filter(({at})=>contenders.includes(at)).map(({at,gap,se})=>gap-seen[at].critical*se));
   // A mean in front is confirmed as the best only when every rival is ruled out.
   const adjusted=ahead?Math.max(...rivals.map(({at})=>seen[at].p)):p;
   return {from:nearest.at,to:index,estimate:sign*nearest.gap,se:nearest.se,df:error.df,t:sign*nearest.gap/nearest.se,p:adjusted,
    interval:sign>0?[lower,upper]:[-upper+0,-lower+0],significant:lower===0||upper===0};
  });
  return {pairs,contenders,simultaneous:level};
 }
 const pairs=[];
 for(let from=0;from<count;from++)for(let to=from+1;to<count;to++)pairs.push(pair(from,to));
 if(comparison==='fisher'){
  const critical=studentCritical(error.df,level);
  return {pairs:pairs.map(item=>finish(item,critical*item.se,studentTail(item.estimate/item.se,error.df))),individual:level,
   simultaneous:studentizedRange(count,error.df).cdf(critical*Math.SQRT2)};
 }
 if(comparison==='games-howell')return {simultaneous:level,pairs:pairs.map(item=>{
  const [a,b]=[item.from,item.to].map(index=>samples[index].sd**2/samples[index].n),se=Math.sqrt(a+b);
  const df=(a+b)**2/(a**2/(samples[item.from].n-1)+b**2/(samples[item.to].n-1)),range=studentizedRange(count,df);
  return finish({...item,se,df},range.critical(level)/Math.SQRT2*se,range.tail(Math.abs(item.estimate/se)*Math.SQRT2));
 })};
 const range=studentizedRange(count,error.df),critical=range.critical(level)/Math.SQRT2;
 return {pairs:pairs.map(item=>finish(item,critical*item.se,range.tail(Math.abs(item.estimate/item.se)*Math.SQRT2))),
  individual:1-studentTail(critical,error.df),simultaneous:level};
}
