const metrics=[
 ['q','Quantile (τ)'],['intercept','Intercept'],['slope','Slope'],
 ['meanLoss','Mean pinball loss'],['baselineLoss','Baseline loss'],['pseudoR1','Pseudo-R¹'],['steps','Solver evaluations'],
];
const display=value=>Number.isFinite(value)?new Intl.NumberFormat(undefined,{
 maximumSignificantDigits:7,
}).format(value):'Unavailable';

export function renderQuantileRegression(document,data,target){
 const result=data.result.quantileRegression;
 const append=(parent,tag,text)=>{const element=document.createElement(tag);element.textContent=text;parent.append(element);return element;};
 append(target,'h4','Quantile Regression');
 append(target,'p',result.n.toLocaleString()+' eligible pairs of '+data.observations.total.toLocaleString()+
  ' source rows. One numeric predictor, pooled fit, unpenalized mean pinball loss.');
 const exclusions=Object.entries(data.observations.excluded).filter(([,count])=>count>0);
 if(exclusions.length)append(target,'p','Excluded pairs · '+exclusions.map(([reason,count])=>reason+' '+count.toLocaleString()).join(', '));
 append(target,'p','The baseline is the intercept-only empirical quantile. Metrics are in-sample. Fitted quantiles are not confidence intervals.');
 if(result.crossing)append(target,'p','Some fitted quantiles cross within the observed predictor range. The plot shows the original fits.');
 const table=append(target,'table','');
 table.setAttribute('aria-label','Quantile regression estimates');
 const heading=append(append(table,'thead',''),'tr','');
 for(const [,label] of metrics)append(heading,'th',label).scope='col';
 append(heading,'th','Fit status').scope='col';
 const body=append(table,'tbody','');
 for(const model of result.models){
  const row=append(body,'tr','');
  for(const [key] of metrics)append(row,'td',display(model[key]));
  append(row,'td',model.reason??['Fitted',model.pseudoR1===null?'baseline loss is zero':'',
   model.thinTail?'fewer than five expected observations in the nearer tail':''].filter(Boolean).join(' · '));
 }
 append(target,'p','Method '+result.method+' · version '+result.version+' · '+result.engine+
  ' · numerical tolerance '+result.tolerance);
}

const csvText=value=>'"'+value.replaceAll('"','""')+'"';
export function quantileRegressionCsv(data){
 const {models,method,version,n,crossing}=data.result.quantileRegression;
 return ['quantile,intercept,slope,mean_pinball_loss,baseline_loss,pseudo_r1,solver_evaluations,fit_status,method,method_version,n,crossing,thin_tail\r\n',
  ...models.map(model=>[...metrics.map(([key])=>model[key]??''),csvText(model.reason??'Fitted'),method,version,n,crossing,model.thinTail??''].join(',')+'\r\n')];
}
