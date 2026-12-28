import {DataError} from './data-error.mjs';
import {normalCdf} from './anova-distributions.mjs';
import {createProbabilityModel,probabilityQuantile} from './probability-distributions.mjs';
import {gammaCdf} from './histogram-distribution-fit.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

export const DOE_RESPONSES=[
 ['continuous','Continuous response'],['binary','Binary response (0/1 or categories)'],
 ['events','Binomial events and trials'],['readings','Variability from repeated columns'],
 ['replicates','Variability across replicate runs'],['sd','Variability from SD and count'],
];
export const dispersionMode=mode=>['readings','replicates','sd'].includes(mode);
const invalid=(message,code='INVALID_STATISTICAL_REQUEST')=>{throw new DataError(code,message);};
const blank=value=>value==null||value==='';
const count=value=>Number.isSafeInteger(value)&&value>=1&&value<=1e9;
const measurement=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e100;
const eventLevel=value=>typeof value==='boolean'||measurement(value)||typeof value==='string'&&value.trim().length>0&&value.length<=4096;
const normal=createProbabilityModel('normal',[0,1]);
const dot=(a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const total=values=>values.reduce((sum,value)=>sum+value,0);
const likelihoodTail=(value,df)=>df>0?gammaCdf(df/2,value/2,true):null;
const logistic=x=>x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));
const softplus=x=>Math.max(x,0)+Math.log1p(Math.exp(-Math.abs(x)));

export function normalizeDoeResponse(mode,input){
 if(!mode||mode==='continuous'){
  if(input!==undefined)invalid('Select a binary or variability response before specifying response options.');
  return null;
 }
 if(!DOE_RESPONSES.some(([key])=>key===mode)||!input||Object.getPrototypeOf(input)!==Object.prototype)
  invalid('Choose an available DOE response format.');
 const expected={
  binary:['event','nonEvent'],events:['trials'],readings:['readings'],replicates:[],sd:['count','mean'],
 }[mode];
 if(Object.keys(input).some(key=>!expected.includes(key)))invalid('Unknown DOE response option.');
 const id=value=>typeof value==='string'&&value.trim().length>0&&value.length<=4096;
 if(mode==='binary'&&(!eventLevel(input.event)||!eventLevel(input.nonEvent)||input.event===input.nonEvent))
  invalid('Enter two distinct outcome values and identify the event.');
 if(mode==='events'&&!id(input.trials)||mode==='sd'&&(!id(input.count)||input.mean!==undefined&&!id(input.mean))||
    mode==='readings'&&(!Array.isArray(input.readings)||!input.readings.length||input.readings.length>31||!input.readings.every(id)))
  invalid('Select the required response columns.');
 return mode==='readings'?{readings:[...input.readings]}:{...input};
}

export function doeResponseColumns(mode,response){
 if(mode==='events')return [response.trials];
 if(mode==='readings')return response.readings;
 if(mode==='sd')return [response.count,...(response.mean?[response.mean]:[])];
 return [];
}

function moments(values){
 let mean=0,ss=0,n=0;
 for(const value of values){
  const difference=value-mean;
  mean+=difference/++n;
  ss+=difference*(value-mean);
 }
 return {mean,n,ss};
}

export function readDoeResponse(mode,response,value,extras,valid,responseRow){
 const fail=message=>invalid('Worksheet row '+responseRow+' · '+message);
 if(mode==='binary'){
  if(blank(value))return null;
  if(!valid[0]||value!==response.event&&value!==response.nonEvent)fail('Use one of the two selected outcome values.');
  return {value:Number(value===response.event),n:1};
 }
 if(mode==='events'){
  if([value,extras[0]].every(blank))return null;
  if(!valid.every(Boolean)||!count(extras[0])||!Number.isSafeInteger(value)||value<0||value>extras[0])
   fail('Enter whole events from zero through the positive whole trial count.');
  return {value,n:extras[0]};
 }
 if(mode==='sd'){
  if([value,...extras].every(blank))return null;
  if(!valid[0]||!valid[1]||!measurement(value)||value<0||!count(extras[0])||extras[0]<2||
     !blank(extras[1])&&(!valid[2]||!measurement(extras[1])))fail('Enter a nonnegative SD and a whole count of at least two.');
  return {value,n:extras[0],mean:blank(extras[1])?null:extras[1]};
 }
 if(mode==='replicates'){
  if(blank(value))return null;
  if(!valid[0]||!measurement(value))fail('Enter a valid numeric measurement for this replicate.');
  return {value,n:1};
 }
 const inputs=[value,...extras],values=inputs.filter(cell=>!blank(cell));
 if(inputs.some((cell,i)=>!blank(cell)&&(!measurement(cell)||!valid[i])))fail('Use numeric repeated measurements.');
 if(!values.length)return null;
 const {mean,n,ss}=moments(values);
 return {value:n>1?Math.sqrt(ss/(n-1)):null,n,mean};
}

export function summarizeDoeDispersion(mode,rows){
 if(mode!=='replicates')return rows.map(row=>({...row,sourceRows:[row.row]}));
 const groups=Map.groupBy(rows,row=>JSON.stringify([row.block,row.codes]));
 return [...groups.values()].map(group=>{
  const {mean,n,ss}=moments(group.map(row=>row.value));
  return {...group[0],sourceRows:group.map(row=>row.row),mean,n,value:n>1?Math.sqrt(ss/(n-1)):null};
 });
}

async function fitLikelihood(matrix,rows,dispersion,signal){
 const size=matrix[0].length;
 if(matrix.length<size)invalid('Too few distinct response groups to fit the selected terms.','STATISTICAL_INSUFFICIENT_DATA');
 const sdScale=dispersion?Math.max(...rows.map(row=>row.value)):1;
 const stats=dispersion?rows.map(row=>({shape:(row.n-1)/2,scaled:(row.value/sdScale)**2})):rows;
 if(dispersion&&stats.some(row=>!(row.scaled>0)))invalid('The positive SDs span too large a numerical range.');
 const start=dispersion?Math.log(total(stats.map(row=>row.shape*row.scaled))/total(stats.map(row=>row.shape))):
  Math.log(total(rows.map(row=>row.value))/total(rows.map(row=>row.n-row.value)));
 const weights=(beta,scoring)=>{
  const eta=matrix.map(line=>dot(line,beta));
  if(eta.some(value=>!Number.isFinite(value)||Math.abs(value)>700))return null;
  const points=eta.map((value,i)=>{
   const row=stats[i];
   if(dispersion){
    const ratio=row.scaled*Math.exp(-value);
    return {loss:row.shape*(value+ratio),weight:row.shape,score:row.shape*(ratio-1)};
   }
   const p=logistic(value),q=logistic(-value);
   return {loss:row.value*softplus(-value)+(row.n-row.value)*softplus(value),weight:row.n*p*q,
    score:row.value*q-(row.n-row.value)*p};
  });
  const objective=total(points.map(row=>row.loss));
  if(!Number.isFinite(objective))return null;
  if(!scoring)return {objective};
  const qr=leastSquares(matrix.map((line,i)=>line.map(value=>value*Math.sqrt(points[i].weight))),
   points.map(row=>row.score/Math.sqrt(row.weight)));
  return qr&&{objective,qr};
 };
 let beta=Array(size).fill(0);beta[0]=start;
 for(let step=0;step<80;step++){
  if(step%4===0)await yieldToEventLoop();
  if(signal?.aborted)invalid('DOE analysis cancelled.','ABORTED');
  const current=weights(beta,true);
  if(!current)break;
  const change=Math.max(...current.qr.beta.map(Math.abs));
  // Unbounded logit fits keep taking finite steps even after the likelihood flattens.
  if(change<1e-8){
   if(!dispersion&&rows.some((row,i)=>Math.abs(dot(matrix[i],beta))>30&&
      (row.value===0||row.value===row.n)))break;
   const coefficients=[...beta];if(dispersion)coefficients[0]+=2*Math.log(sdScale);
   return {coefficients,leverage:current.qr.leverage,objective:current.objective};
  }
  let accepted=false;
  for(let fraction=1;fraction>=2**-24;fraction/=2){
   const next=beta.map((value,i)=>value+fraction*current.qr.beta[i]);
   const trial=weights(next,false);
   if(trial&&trial.objective<=current.objective+1e-13*Math.max(1,Math.abs(current.objective))){
    beta=next;accepted=true;break;
   }
  }
  if(!accepted)break;
 }
 invalid(dispersion?'The dispersion likelihood did not converge or the model terms are aliased.':
  'The binomial model did not converge. Check for complete or quasi separation and aliased terms.','STATISTICAL_INSUFFICIENT_DATA');
}

function observedLogLoss(events,trials){
 const p=events/trials;
 return -(events?events*Math.log(p):0)-(trials-events?(trials-events)*Math.log1p(-p):0);
}

export async function computeDoeLikelihood(rows,matrix,terms,options,scenario,signal,onPredict){
 const dispersion=dispersionMode(options.responseMode),width=matrix[0].length;
 if(!dispersion&&(!rows.some(row=>row.value>0)||!rows.some(row=>row.value<row.n)))
  invalid('A binomial fit needs both events and non-events.','STATISTICAL_INSUFFICIENT_DATA');
 const fit=await fitLikelihood(matrix,rows,dispersion,signal);
 const critical=probabilityQuantile(normal,(1+options.confidence/100)/2);
 const transform=dispersion?value=>Math.exp(value/2):logistic;
 const interval=(estimate,se)=>[transform(estimate-critical*se),transform(estimate+critical*se)];
 const coefficients=[];
 let offset=0;
 for(const term of terms)for(let j=0;j<term.width;j++){
  const index=offset++,estimate=fit.coefficients[index];
  const se=Math.sqrt(fit.leverage(fit.coefficients.map((_,i)=>Number(i===index))));
  const z=estimate/se;
  const contrast=term.width===1&&term.effectContrast&&!terms.some(item=>
   item!==term&&(item.mask&term.mask)!==0);
  coefficients.push({name:term.names?.[j]??(term.width>1?term.name+' '+(j+1):term.name),
   estimate,se,z,p:2*normalCdf(-Math.abs(z)),low:estimate-critical*se,high:estimate+critical*se,
   ratio:contrast?Math.exp((dispersion?1:2)*estimate):null});
 }
 const diagnostics=rows.map((row,i)=>{
  const line=matrix[i],eta=dot(line,fit.coefficients),estimated=transform(eta);
  const variance=fit.leverage(line),fittedInterval=interval(eta,Math.sqrt(variance));
  const observed=dispersion?row.value:row.value/row.n;
  const logRatio=dispersion?2*Math.log(observed)-eta:null;
  const loss=dispersion?(row.n-1)*Math.max(0,Math.expm1(logRatio)-logRatio):
   2*Math.max(0,row.value*softplus(-eta)+(row.n-row.value)*softplus(eta)-observedLogLoss(row.value,row.n));
  const pearson=dispersion?Math.sqrt((row.n-1)/2)*Math.expm1(logRatio):
   (row.value*logistic(-eta)-(row.n-row.value)*estimated)/Math.sqrt(row.n*estimated*logistic(-eta));
  return {...row,observed,fit:estimated,interval:fittedInterval,residual:Math.sign(observed-estimated)*Math.sqrt(loss),
   pearson,leverage:variance*(dispersion?(row.n-1)/2:row.n*estimated*logistic(-eta)),eta};
 });
 const patterns=dispersion?[]:[...Map.groupBy(diagnostics.map((row,i)=>({...row,line:matrix[i]})),row=>JSON.stringify(row.line)).values()];
 const grouped=patterns.map(group=>{
  const trials=total(group.map(row=>row.n)),events=total(group.map(row=>row.value)),{eta,fit:p}=group[0];
  return {trials,events,p,expected:trials*p,expectedFailures:trials*logistic(-eta),eta};
 });
 const df=(dispersion?rows.length:patterns.length)-width;
 const chiSquare=dispersion?total(diagnostics.map(row=>row.pearson**2)):
  total(grouped.map(row=>(row.events-row.expected)**2/(row.expected*logistic(-row.eta))));
 const deviance=dispersion?total(diagnostics.map(row=>row.residual**2)):total(grouped.map(row=>
  2*Math.max(0,row.events*softplus(-row.eta)+(row.trials-row.events)*softplus(row.eta)-observedLogLoss(row.events,row.trials))));
 const sufficient=dispersion?rows.every(row=>row.n>=5):grouped.every(row=>Math.min(row.expected,row.expectedFailures)>=5);
 const squareColumns=terms.flatMap((term,i)=>term.quadratic===undefined?[]:[terms.slice(0,i).reduce((total,item)=>total+item.width,0)]);
 let curvature=null;
 if(options.family==='response-surface'&&squareColumns.length){
  const reduced=await fitLikelihood(matrix.map(line=>line.filter((_,i)=>!squareColumns.includes(i))),rows,false,signal);
  const deviance=2*Math.max(0,reduced.objective-fit.objective),df=squareColumns.length;
  curvature={df,deviance,p:likelihoodTail(deviance,df)};
 }
 const predict=(line,intervals=true)=>{
  const eta=dot(line,fit.coefficients);
  return {estimate:transform(eta),...(intervals?{confidence:interval(eta,Math.sqrt(fit.leverage(line)))}:{})};
 };
 onPredict?.(predict);
 const fittedScenario=scenario?{settings:scenario.settings,...predict(scenario.line),
  ...(scenario.outside===undefined?{}:{outside:scenario.outside})}:null;
 return {coefficients,diagnostics,scenario:fittedScenario,...(curvature?{curvature}:{}),fitSummary:{df,groups:dispersion?rows.length:patterns.length,
  deviance,chiSquare,dispersionRatio:df>0?chiSquare/df:null,approximateP:sufficient?likelihoodTail(deviance,df):null,
  events:dispersion?null:total(rows.map(row=>row.value)),trials:dispersion?null:total(rows.map(row=>row.n))},
  warning:df<=0?'The goodness-of-fit test has no residual degrees of freedom.':
   !sufficient?'Small expected counts or measurement groups make an asymptotic goodness-of-fit p-value unreliable.':
   !dispersion&&chiSquare/df>2?'Pearson dispersion is high. Check for extra-binomial variation or dependence.':null};
}
