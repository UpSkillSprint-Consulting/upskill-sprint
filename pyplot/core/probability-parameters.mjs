// The numbers behind each curve of a probability chart: everything needed to draw it again in Excel, Minitab or R.
import {DISTRIBUTION_CATALOG} from './probability-distributions.mjs';
import {canShadow,modelMoments} from './distribution-shadow.mjs';

const catalog=new Map(DISTRIBUTION_CATALOG.map(entry=>[entry.id,entry]));
const MEAN='Mean',SPREAD='Standard deviation',NONE='—';
// Sliding a curve adds the shift to these. A curve without any gets a threshold.
const places=['Mean','Location','Threshold','Minimum','Mode','Maximum'];
const discreteMoments={
 bernoulli:p=>[p,p*(1-p)],binomial:(n,p)=>[n*p,n*p*(1-p)],geometric:p=>[1/p,(1-p)/p**2],
 'negative-binomial':(r,p)=>[r*(1-p)/p,r*(1-p)/p**2],poisson:rate=>[rate,rate],'integer-uniform':(a,b)=>[(a+b)/2,((b-a+1)**2-1)/12],
 hypergeometric:(n,k,m)=>[n?m*k/n:0,n>1?m*(k/n)*(1-k/n)*(n-m)/(n-1):0],
};
/** Seven significant figures: enough to draw the same curve, short enough to read. */
export const parameterText=value=>typeof value==='string'?value:Number.isFinite(value)?String(Number.isInteger(value)?value:Number(value.toPrecision(7))):NONE;

export function curveMoments(model){
 if(canShadow(model.id))return modelMoments(model);
 if(model.id==='custom-discrete'){
  const mean=model.points.reduce((sum,x)=>sum+x*model.pdf(x),0);
  return {mean,sd:Math.sqrt(model.points.reduce((sum,x)=>sum+(x-mean)**2*model.pdf(x),0))};
 }
 const [mean,variance]=discreteMoments[model.id](...model.values);
 return {mean,sd:Math.sqrt(Math.max(0,variance))};
}
/** `points` are the measurements in ascending order. */
export function sampleMoments({points}){
 const n=points.length,mean=points.reduce((sum,x)=>sum+x,0)/n;
 return {n,mean:n?mean:NaN,sd:n>1?Math.sqrt(points.reduce((sum,x)=>sum+(x-mean)**2,0)/(n-1)):NaN};
}
export const curveName=(model,index)=>model.label+' '+'AB'[index];

/**
 * `curves` are {name,model,fitted,shift}; `data` are {name,points}. Returns tables of {caption,headers,rows} with numbers as numbers.
 * One set of data stands beside the curves. Several groups get a table of their own.
 */
export function curveParameterTables({curves,data=[]}){
 const beside=data.length===1&&curves.length?data[0]:null,observed=beside&&sampleMoments(beside);
 const columns=curves.map(({name,model,fitted,shift:slide})=>{
  const shift=slide??0;
  const {mean,sd}=curveMoments(model),values=new Map(catalog.get(model.id).parameters.map(({label},i)=>[label,model.values[i]]));
  if(shift){
   const moved=[...values.keys()].filter(label=>places.includes(label));
   for(const label of moved)values.set(label,values.get(label)+shift);
   if(!moved.length)values.set('Threshold',shift);
  }
  const moment=value=>Number.isFinite(value)?value:'Not finite';
  values.set(MEAN,moment(mean+shift));values.set(SPREAD,moment(sd));
  return {name,values,distribution:model.label,source:slide!==undefined?'Shifted':fitted?'Fitted to the data':'Entered'};
 });
 const tables=[];
 if(columns.length){
  const labels=[...new Set(columns.flatMap(({values})=>[...values.keys()]))].filter(label=>label!==MEAN&&label!==SPREAD);
  const row=(label,own,pick)=>[label,...(beside?[own]:[]),...columns.map(pick)];
  tables.push({caption:'Curve parameters',headers:['Parameter',...(beside?[beside.name]:[]),...columns.map(({name})=>name)],rows:[
   row('Distribution','Measurements',item=>item.distribution),row('Source','Worksheet',item=>item.source),
   ...(beside?[row('Count',observed.n,()=>null)]:[]),
   ...labels.map(label=>row(label,null,({values})=>values.get(label)??null)),
   row(MEAN,observed?.mean,({values})=>values.get(MEAN)),row(SPREAD,observed?.sd,({values})=>values.get(SPREAD)),
  ]});
 }
 if(data.length&&!beside)tables.push({caption:'Observed data',headers:['Series','Count',MEAN,SPREAD],
  rows:data.map(series=>{const {n,mean,sd}=sampleMoments(series);return [series.name,n,mean,sd];})});
 for(const {name,model} of curves)if(model.id==='custom-discrete')
  tables.push({caption:'Values of '+name,headers:['Value','Probability'],rows:model.points.map(x=>[x,model.pdf(x)])});
 return tables;
}
