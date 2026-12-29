import {DataError} from './data-error.mjs';
import {leastSquares} from './two-way-anova-model.mjs';
import {studentCritical,studentTail} from './scatter-fit-intervals.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

export const SPLIT_PLOT_METHODS=Object.freeze({
 balanced:'Balanced split-plot ANOVA',
 reml:'Random-intercept REML',
 strata:'Separate whole-plot and subplot fits',
 ems:'Split-plot expected mean squares',
});
const invalid=message=>{throw new DataError('STATISTICAL_INSUFFICIENT_DATA',message);};
const sum=values=>values.reduce((total,value)=>total+value,0);
const dot=(line,coefficients)=>sum(line.map((value,i)=>value*coefficients[i]));
const mean=values=>sum(values)/values.length;
const ss=values=>sum(values.map(value=>value*value));

export async function computeSplitPlot(rows,terms,hardMask,confidence,scenario,signal,onPredict,inferenceMethod='reml'){
 const plots=[...Map.groupBy(rows,row=>JSON.stringify([row.block,row.wholePlot])).values()];
 const hard=[],easy=[];
 for(const term of terms){
  const between=!term.mask||(term.mask&hardMask)===term.mask;
  for(let i=0;i<term.width;i++)(between?hard:easy).push(hard.length+easy.length);
 }
 const n=rows.length,p=hard.length+easy.length,g=plots.length,wholeDF=g-hard.length,subplotDF=n-g-easy.length;
 if(wholeDF<1||subplotDF<1)
  invalid('The model needs independent whole-plot replication and residual subplot degrees of freedom. Add runs or fit fewer terms.');
 const origin=rows[0].value;
 const groups=plots.map(items=>{
  const x=items.map(row=>terms.flatMap(term=>term.values(row))),y=items.map(row=>row.value-origin);
  const xMean=x[0].map((_,i)=>mean(x.map(line=>line[i]))),yMean=mean(y);
  return {items,x,y,xMean,yMean};
 });
 const centered=groups.flatMap(group=>group.x.map(line=>easy.map(index=>line[index]-group.xMean[index])));
 const centeredY=groups.flatMap(group=>group.y.map(value=>value-group.yMean));
 const within=easy.length?leastSquares(centered,centeredY):null;
 if(easy.length&&!within)
  invalid('Some subplot terms are aliased within whole plots. Use estimable terms or add varied subplot settings.');
 const means=groups.map(group=>hard.map(index=>group.xMean[index]));
 if(!leastSquares(means,Array(g).fill(0)))
  invalid('Some whole-plot terms are aliased with other terms or blocks. Use estimable terms or add independent whole plots.');

 const balanced=groups.every(group=>group.items.length===groups[0].items.length&&easy.every(index=>Math.abs(group.xMean[index])<1e-12));
 const x=groups.flatMap(group=>group.x),y=groups.flatMap(group=>group.y);
 // Within-plot deviations have eigenvalue 1; each plot mean has eigenvalue 1 + n_i * variance ratio.
 function weighted(ratio){
  const factors=groups.map(group=>1/Math.sqrt(1+group.items.length*ratio));
  const xt=groups.flatMap((group,j)=>group.x.map(line=>line.map((value,i)=>value+(factors[j]-1)*group.xMean[i])));
  const yt=groups.flatMap((group,j)=>group.y.map(value=>value+(factors[j]-1)*group.yMean));
  const fit=leastSquares(xt,yt);
  if(!fit)return null;
  const rss=ss(yt.map((value,i)=>value-dot(xt[i],fit.beta)));
  const sigma=rss/(n-p);
  const objective=(n-p)*Math.log(sigma)+fit.logDetInformation+
   sum(groups.map(group=>Math.log1p(group.items.length*ratio)));
  return {fit,sigma,objective};
 }

 const separate=!balanced&&inferenceMethod!=='reml';
 const expectedMeanSquares=separate&&inferenceMethod==='ems';
 let fit,wholeMS=null,subplotMS,wholeVariance,ratio=null,strataInference;
 if(balanced){
  fit=leastSquares(x,y);
  const plotSize=groups[0].items.length;
  const between=groups.map(group=>group.yMean-dot(group.xMean,fit.beta));
  wholeMS=plotSize*ss(between)/wholeDF;
  subplotMS=sum(groups.map((group,j)=>ss(group.y.map((value,i)=>value-dot(group.x[i],fit.beta)-between[j]))))/subplotDF;
  wholeVariance=Math.max(0,(wholeMS-subplotMS)/plotSize);
 }else if(separate){
  // Within-plot contrasts remove the random intercept and identify the subplot effects.
  const easyBeta=within?.beta??[];
  const subplotLeverage=line=>within?.leverage(line)??0;
  subplotMS=ss(centeredY.map((value,i)=>value-dot(centered[i],easyBeta)))/subplotDF;
  const easyMeans=groups.map(group=>easy.map(index=>group.xMean[index]));
  const adjusted=groups.map((group,i)=>group.yMean-dot(easyMeans[i],easyBeta));
  const between=leastSquares(means,adjusted);
  wholeMS=ss(adjusted.map((value,i)=>value-dot(means[i],between.beta)))/wholeDF;
  const leverages=means.map(line=>between.leverage(line));
  const trends=easy.map((_,i)=>leastSquares(means,easyMeans.map(line=>line[i])).beta);
  const unexplainedEasy=means.map((line,i)=>trends.map((trend,j)=>easyMeans[i][j]-dot(line,trend)));
  let withinContribution=sum(groups.map((group,i)=>
   (1-leverages[i])/group.items.length+subplotLeverage(unexplainedEasy[i])))/wholeDF;
  let wholeMultiplier=1;
  if(expectedMeanSquares){
   const fixed=leastSquares(x,y);
   // Compare the fixed model with the model that also fits each whole-plot intercept.
   // Their difference projects onto the whole-plot error stratum.
   wholeMS=sum(groups.map((group,j)=>ss(group.x.map(line=>
    adjusted[j]+dot(easy.map(index=>line[index]),easyBeta)-dot(line,fixed.beta)))))/wholeDF;
   // trace(Z' (P_full - P_fixed) Z) / df, with Z the whole-plot indicator matrix.
   wholeMultiplier=(n-sum(groups.map(group=>fixed.leverage(group.xMean.map(value=>value*group.items.length)))))/wholeDF;
   withinContribution=1;
  }
  const component=(wholeMS-subplotMS*withinContribution)/wholeMultiplier;
  wholeVariance=expectedMeanSquares?component:Math.max(0,component);
  fit={beta:Array(p)};
  hard.forEach((index,i)=>{fit.beta[index]=between.beta[i];});
  easy.forEach((index,i)=>{fit.beta[index]=easyBeta[i];});
  strataInference=(line,newObservation)=>{
   const whole=hard.map(index=>line[index]),subplot=easy.map(index=>line[index]);
   const wholeLeverage=between.leverage(whole);
   const weights=means.map((row,i)=>(between.leverage(row.map((value,j)=>value+whole[j]))-leverages[i]-wholeLeverage)/2);
   const extra=Number(newObservation);
   // Retain the signed EMS estimate for fixed contrasts. Extra future-plot variance
   // is a process variance, so its contribution is bounded below by zero.
   const wholeWeight=wholeLeverage+(wholeVariance>=0?extra:0);
   const withinWeight=sum(weights.map((weight,i)=>weight**2/groups[i].items.length))+
    subplotLeverage(subplot.map((value,i)=>value-dot(whole,trends[i])))+extra;
   const variance=wholeVariance*wholeWeight+subplotMS*withinWeight;
   const wholeScale=expectedMeanSquares||wholeVariance>0?wholeWeight/wholeMultiplier:0;
   const withinPart=subplotMS*(withinWeight-wholeScale*withinContribution);
   const denominator=(wholeMS*wholeScale)**2/wholeDF+withinPart**2/subplotDF;
   const spread=variance<0?{se:null,df:null}:{se:Math.sqrt(variance),df:denominator>0?variance**2/denominator:subplotDF};
   return {...spread,contrastLeverage:withinWeight};
  };
 }else{
  if(p>32||n>1024)invalid('Unequal split plots currently support at most 32 model columns and 1,024 eligible runs.');
  const evaluate=async t=>{
   await yieldToEventLoop();
   if(signal?.aborted)throw new DataError('ABORTED','Split-plot analysis cancelled.');
   return weighted(Math.expm1(t))??{objective:Infinity};
  };
  const max=Math.log1p(1e6);
  let best=0,selected=await evaluate(0);
  if(!(selected.sigma>0))invalid('The unequal split-plot model needs positive residual variation to estimate variance components.');
  const grid=24;
  for(let i=1;i<=grid;i++){
   const t=i*max/grid,trial=await evaluate(t);
   if(trial.objective<selected.objective){best=t;selected=trial;}
  }
  let low=Math.max(0,best-max/grid),high=Math.min(max,best+max/grid);
  const fraction=(Math.sqrt(5)-1)/2;
  let a=high-fraction*(high-low),b=low+fraction*(high-low),fa=await evaluate(a),fb=await evaluate(b);
  for(let step=0;step<38;step++){
   if(fa.objective<=fb.objective){high=b;b=a;fb=fa;a=high-fraction*(high-low);fa=await evaluate(a);}
   else{low=a;a=b;fa=fb;b=low+fraction*(high-low);fb=await evaluate(b);}
  }
  for(const [position,trial] of [[a,fa],[b,fb]]){
   if(trial.objective<selected.objective){best=position;selected=trial;}
  }
  if(!Number.isFinite(selected.objective)||max-best<1e-5)
   invalid('The unequal split-plot REML fit reached its variance-ratio bound. Review the within-plot variation.');
  fit=selected.fit;subplotMS=selected.sigma;ratio=Math.expm1(best);wholeVariance=ratio*subplotMS;
 }

 const withinApproxDF=Math.min(wholeDF,subplotDF);
 const inference=(line,newObservation=false)=>{
  if(separate)return strataInference(line,newObservation);
  if(!balanced)return {se:Math.sqrt(subplotMS*fit.leverage(line)+(newObservation?subplotMS+wholeVariance:0)),df:withinApproxDF};
  const whole=wholeMS*fit.leverage(line.map((value,i)=>hard.includes(i)?value:0));
  const within=subplotMS*fit.leverage(line.map((value,i)=>easy.includes(i)?value:0));
  const added=newObservation?subplotMS+wholeVariance:0;
  const variance=whole+within+added;
  const denominator=whole**2/wholeDF+within**2/subplotDF;
  const df=newObservation?withinApproxDF:denominator>0?variance**2/denominator:withinApproxDF;
  return {se:Math.sqrt(variance),df};
 };
 const bounds=(estimate,{se,df})=>{
  if(!(se>0))return [null,null];
  const extent=studentCritical(df,confidence/100)*se;
  return [estimate-extent,estimate+extent];
 };
 let position=0;
 const coefficients=terms.flatMap(term=>Array.from({length:term.width},(_,j)=>{
  const index=position++,between=hard.includes(index),stratum=between?'Whole plot':'Subplot';
  const line=fit.beta.map((_,i)=>Number(i===index));
  const estimate=fit.beta[index]+(index===0?origin:0);
  const {se,df:contrastDF,contrastLeverage}=inference(line);
  const df=separate?contrastDF:between?wholeDF:balanced?subplotDF:withinApproxDF;
  const t=se>0?estimate/se:null,[low,high]=bounds(estimate,{se,df});
  const leverage=balanced?fit.leverage(line):expectedMeanSquares||separate&&!between?contrastLeverage:0;
  const adjustedSS=index>0&&leverage>0?estimate**2/leverage:null;
  return {name:term.names?.[j]??(term.width>1?term.name+' '+(j+1):term.name),term:term.key,stratum,
   estimate,effect:term.mask?2*estimate:null,se,df,t,adjustedSS,p:t===null?null:studentTail(t,df),low,high};
 }));
 const residuals=[],wholePlots=[];
 for(const group of groups){
  const points=group.items.map((row,i)=>{
   const fitted=dot(group.x[i],fit.beta);
   return {...row,fit:origin+fitted,residual:group.y[i]-fitted,standardized:null,leverage:null,cook:null};
  });
  residuals.push(...points);
  const first=points[0];
  wholePlots.push({row:first.row,block:first.block,plot:first.wholePlot,settings:first.settings,count:points.length,
   mean:mean(points.map(row=>row.value)),fit:mean(points.map(row=>row.fit)),residual:mean(points.map(row=>row.residual))});
 }
 residuals.sort((a,b)=>a.order-b.order);
 const predict=(line,intervals=true)=>{
  const estimate=origin+dot(line,fit.beta);
  return {estimate,...(intervals?{confidence:bounds(estimate,inference(line)),prediction:bounds(estimate,inference(line,true))}:{})};
 };
 onPredict?.(predict);
 const prediction=scenario?{settings:scenario.settings,...predict(scenario.line)}:null;
 return {coefficients,residuals,wholePlots,scenario:prediction,wholeDF,subplotDF,wholeMS,subplotMS,wholeVariance,ratio,
  method:balanced?'balanced':inferenceMethod,
  warning:balanced&&wholeMS<subplotMS?'The balanced estimate of whole-plot variance was negative and is reported as zero. Stratum tests retain their observed mean squares.':
   expectedMeanSquares&&wholeVariance<0?'The expected mean squares estimate a negative whole-plot variance component. Fixed-effect tests use the signed estimate. Future whole plots add no between-plot variance.':
    separate&&wholeVariance===0?'The estimated whole-plot variance is zero. Whole-plot intervals use the remaining estimated variation.':
    ratio===0?'REML estimated zero whole-plot variance. The fit is at the boundary.':null};
}
