import {fTail} from './anova-distributions.mjs';
import {DataError} from './data-error.mjs';

/** Least squares by Householder reflections. `rows` are already weighted. Returns null when the columns are not independent. */
export function leastSquares(rows,response){
 const m=rows.length,p=rows[0].length,a=rows.map(row=>[...row]),y=[...response];
 if(m<p)return null;
 for(let k=0;k<p;k++){
  const size=Math.hypot(...rows.map(row=>row[k]));
  let norm=0;
  for(let i=k;i<m;i++)norm=Math.hypot(norm,a[i][k]);
  if(!(norm>1e-10*size))return null;
  const top=a[k][k]>0?-norm:norm,v=[];
  for(let i=k;i<m;i++)v.push(a[i][k]);
  v[0]-=top;
  const length=v.reduce((sum,value)=>sum+value*value,0),reflect=(read,write)=>{
   let sum=0;
   for(let i=0;i<v.length;i++)sum+=v[i]*read(k+i);
   const factor=2*sum/length;
   for(let i=0;i<v.length;i++)write(k+i,read(k+i)-factor*v[i]);
  };
  for(let j=k;j<p;j++)reflect(i=>a[i][j],(i,value)=>{a[i][j]=value;});
  reflect(i=>y[i],(i,value)=>{y[i]=value;});
 }
 const beta=Array(p).fill(0);
 for(let k=p-1;k>=0;k--){let sum=y[k];for(let j=k+1;j<p;j++)sum-=a[k][j]*beta[j];beta[k]=sum/a[k][k];}
 return {beta,projected:y.slice(0,p),logDetInformation:2*beta.reduce((total,_,i)=>total+Math.log(Math.abs(a[i][i])),0),
  // Length of the part of `row` that the data pin down: the variance of an estimate divided by the error variance.
  leverage(row){
   const z=[];
   for(let k=0;k<p;k++){let sum=row[k];for(let j=0;j<k;j++)sum-=a[j][k]*z[j];z.push(sum/a[k][k]);}
   return z.reduce((total,value)=>total+value*value,0);
  }};
}

const refuse=(message,code='STATISTICAL_INSUFFICIENT_DATA')=>{throw new DataError(code,message);};
/** Each level is measured from the average of all levels. This coding gives Minitab's adjusted sums of squares. */
const effect=(level,count)=>Array.from({length:count-1},(_,index)=>level===count-1?-1:Number(index===level));

/**
 * Two-way analysis of variance with fixed factors. `cells` lists the combinations that have values: {a, b, n, mean, sd}.
 * Each term is adjusted for every other term in the model, so unequal counts are handled as in Minitab's General Linear Model.
 */
export function twoWayAnova(cells,levels,{interaction=true}={}){
 const [first,second]=levels,total=cells.reduce((sum,{n})=>sum+n,0),grand=cells.reduce((sum,{n,mean})=>sum+n*mean,0)/total;
 const within=cells.reduce((sum,{n,sd})=>sum+(n>1?(n-1)*sd**2:0),0),whole=within+cells.reduce((sum,{n,mean})=>sum+n*(mean-grand)**2,0);
 const blocks={constant:()=>[1],a:({a})=>effect(a,first),b:({b})=>effect(b,second),ab:({a,b})=>effect(a,first).flatMap(x=>effect(b,second).map(y=>x*y))};
 const terms=['a','b',...(interaction?['ab']:[])],row=(cell,order)=>order.flatMap(key=>blocks[key](cell));
 const solve=order=>leastSquares(cells.map(cell=>row(cell,order).map(value=>value*Math.sqrt(cell.n))),cells.map(({n,mean})=>Math.sqrt(n)*(mean-grand)))??
  refuse('These two factors cannot be separated, because too few combinations have values. Choose other factors, or filter the worksheet.');
 const order=['constant',...terms],full=solve(order),width=full.beta.length;
 const value=(line,offset=0)=>line.reduce((sum,part,index)=>sum+part*full.beta[index],offset);
 const fits=cells.map(cell=>{const line=row(cell,order);return {fit:value(line,grand),leverage:full.leverage(line)};});
 const lack=interaction?0:cells.reduce((sum,{n,mean},index)=>sum+n*(mean-fits[index].fit)**2,0);
 const error={df:total-width,ss:within+lack};
 if(error.df<1)refuse('There are too few values for this model, because nothing is left to measure random variation. Collect more values.');
 error.ms=error.ss/error.df;
 if(!(error.ms>1e-24*(whole+grand**2)))refuse('The values have no spread within the combinations, so the means cannot be compared.','STATISTICAL_NUMERIC_FAILURE');
 const test=(ss,df,against=error)=>{const ms=ss/df,f=ms/against.ms;return {df,ss,ms,f,p:fTail(f,df,against.df)};};
 const table=terms.map(term=>{
  // With the term fitted last, its own share is what the other terms leave behind.
  const {projected}=term===terms.at(-1)?full:solve(['constant',...terms.filter(key=>key!==term),term]),df=blocks[term](cells[0]).length;
  const ss=projected.slice(-df).reduce((sum,part)=>sum+part*part,0);
  return {term,...test(ss,df),share:ss/(ss+error.ss)};
 });
 const pure={df:total-cells.length,ss:within},lackOfFit=!interaction&&cells.length>width&&pure.df>0&&within>0?{...test(lack,cells.length-width,{df:pure.df,ms:within/pure.df}),pure:{...pure,ms:within/pure.df}}:null;
 // Tukey's test for nonadditivity: with one value per combination, it looks for lines that spread apart in proportion to both effects.
 let additivity=null;
 if(!interaction&&total===first*second&&cells.length===total&&error.df>1){
  const side=(key,count)=>Array.from({length:count},(_,level)=>cells.filter(cell=>cell[key]===level).reduce((sum,{mean})=>sum+mean-grand,0)/(total/count)),rows=side('a',first),columns=side('b',second);
  const squares=list=>list.reduce((sum,value)=>sum+value*value,0),scale=squares(rows)*squares(columns),ss=scale>0?cells.reduce((sum,{a,b,mean})=>sum+(mean-grand)*rows[a]*columns[b],0)**2/scale:0,rest=error.ss-ss;
  if(scale>0&&rest>0)additivity=test(ss,1,{df:error.df-1,ms:rest/(error.df-1)});
 }
 const press=fits.every(({leverage})=>leverage<1-1e-9)?cells.reduce((sum,{n,mean,sd},index)=>sum+((n>1?(n-1)*sd**2:0)+n*(mean-fits[index].fit)**2)/(1-fits[index].leverage)**2,0):null;
 const model={df:width-1,ss:Math.max(0,whole-error.ss)};
 if(![...table.flatMap(({f,p})=>[f,p]),error.ms,whole].every(Number.isFinite))refuse('The values are too extreme for this calculation.','STATISTICAL_NUMERIC_FAILURE');
 const lines={
  a:Array.from({length:first},(_,a)=>order.flatMap(key=>key==='constant'?[1]:key==='a'?effect(a,first):blocks[key]({a:0,b:0}).map(()=>0))),
  b:Array.from({length:second},(_,b)=>order.flatMap(key=>key==='constant'?[1]:key==='b'?effect(b,second):blocks[key]({a:0,b:0}).map(()=>0))),
  ab:cells.map(cell=>row(cell,order)),
 };
 return {table,error,lackOfFit,additivity,model,total:{df:total-1,ss:whole},grand,fits,
  fit:{s:Math.sqrt(error.ms),r2:model.ss/whole,adjusted:1-error.ms/(whole/(total-1)),predicted:press===null?null:Math.max(0,1-press/whole)},
  /** Fitted means: every level of the other factor counts equally, whatever the number of values. */
  means:term=>lines[term].map(line=>({mean:value(line,grand),se:Math.sqrt(error.ms*full.leverage(line))})),
  difference:(term,from,to)=>{const line=lines[term][to].map((part,index)=>part-lines[term][from][index]);return {estimate:value(line),se:Math.sqrt(error.ms*full.leverage(line))};}};
}
