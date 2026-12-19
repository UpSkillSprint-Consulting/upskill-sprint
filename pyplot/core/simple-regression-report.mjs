const number=value=>Number.isFinite(value)?Number(value.toPrecision(7)).toString():'—';
const fields=(source,items)=>items.map(([label,key])=>[label,number(source?.[key])]);
const diagnosticFields=[
 ['Omnibus normality','omnibus'],['Omnibus p-value','omnibusP'],['Jarque–Bera','jarqueBera'],
 ['Jarque–Bera p-value','jarqueBeraP'],['Residual skewness','skewness'],['Residual kurtosis','kurtosis'],
 ['Durbin–Watson','durbinWatson'],['Design condition number','conditionNumber'],
];
const fitFields=[
 ['R²','rSquared'],['Adjusted R²','adjustedR2'],['F-statistic','f'],['Model p-value','p'],
 ['Log-likelihood','logLikelihood'],['AIC','aic'],['BIC','bic'],
];
const assumptions='Intervals are pointwise. Classical inference assumes independent errors with constant variance and normal errors for exact small-sample inference. Residual order follows the worksheet. Normality p-values are approximate.';

export function regressionReport(data){
 const {request,observations,result,xColumn,yColumn}=data;
 const grouped=request.options.linearFit==='category';
 const excluded=Object.entries(observations.excluded).filter(([,count])=>count>0);
 return {
  title:'OLS Regression Results',
  comparison:yColumn.name+' vs '+xColumn.name,
  context:[grouped?'Separate models by group':'Pooled model','Source version '+request.source.version,
   observations.included+' of '+observations.total+' eligible pairs'],
  source:request.source.datasetId,
  exclusions:excluded.length?'Excluded rows · '+excluded.map(([reason,n])=>reason.replace(/([A-Z])/g,' $1').toLowerCase()+' '+n).join(' · '):null,
  assumptions,
  models:result.fits.map(fit=>{
   const title=grouped?fit.label:'Pooled model';
   const {ols}=fit;
   if(!fit.ok)return {title,observations:fit.n,warning:fit.reason};
   const {df,modelSS,residualSS,totalSS,f,p}=ols;
   return {title,observations:fit.n,
    warning:ols.regular?null:'Inference is unavailable with fewer than three observations or effectively zero residual variation.',
    model:[
     ['Response',yColumn.name],['Predictor',xColumn.name],['Method','Ordinary least squares'],
     ['Covariance','Nonrobust'],['Model degrees of freedom',number(ols.dfModel)],
     ['Residual degrees of freedom',number(df)],['Residual standard error',number(ols.residualSE)],
    ],
    fit:fields(ols,fitFields),
    coefficients:{
     title:number(ols.level*100)+'% coefficient confidence intervals',
     columns:['Term','Estimate','Std. error','t','p-value','Lower CI','Upper CI'],
     rows:ols.coefficients.map(row=>[row.term==='Predictor'?xColumn.name:row.term,
      ...[row.estimate,row.standardError,row.t,row.p,row.lower,row.upper].map(number)]),
    },
    anova:{
     title:'Analysis of variance',
     columns:['Source','DF','Sum of squares','Mean square','F','p-value'],
     rows:[
      ['Regression','1',number(modelSS),number(modelSS),number(f),number(p)],
      ['Residual',number(df),number(residualSS),number(df>0&&residualSS!==null?residualSS/df:null),'—','—'],
      ['Total',number(fit.n-1),number(totalSS),'—','—','—'],
     ],
    },
    diagnostics:diagnosticFields.map(([label,key])=>[label,number(key==='conditionNumber'?ols[key]:ols.diagnostics?.[key])]),
   };
  }),
 };
}

export function regressionSummaryText(data){
 const report=regressionReport(data);
 const lines=[report.title,report.comparison,report.context.join(' · '),'Source: '+report.source];
 if(report.exclusions)lines.push(report.exclusions);
 for(const model of report.models){
  lines.push('',model.title,'Eligible observations\t'+model.observations);
  if(model.warning)lines.push(model.warning);
  if(!model.model)continue;
  lines.push(...[...model.model,...model.fit].map(row=>row.join('\t')));
  for(const table of [model.coefficients,model.anova])
   lines.push('',table.title,table.columns.join('\t'),...table.rows.map(row=>row.join('\t')));
  lines.push('', 'Residual diagnostics',...model.diagnostics.map(row=>row.join('\t')));
 }
 return [...lines,'',report.assumptions,''].join('\r\n');
}

export function renderRegressionSummary(document,data,host,graph,onExport){
 const report=regressionReport(data);
 const el=(tag,text,css)=>{
  const node=document.createElement(tag);
  if(text!==undefined)node.textContent=text;
  if(css)node.className=css;
  return node;
 };
 const pairs=(title,rows)=>{
  const section=el('div'),list=el('dl');
  for(const [key,value] of rows)list.append(el('dt',key),el('dd',value));
  section.append(el('h6',title),list);
  return section;
 };
 const table=({title,columns,rows})=>{
  const wrap=el('div',undefined,'pp-ols-table-scroll'),node=el('table'),head=el('thead'),heading=el('tr'),body=el('tbody');
  for(const label of columns){const th=el('th',label);th.scope='col';heading.append(th);}
  head.append(heading);
  for(const values of rows){
   const row=el('tr'),key=el('th',values[0]);key.scope='row';row.append(key);
   values.slice(1).forEach(value=>row.append(el('td',value)));body.append(row);
  }
  node.append(el('caption',title),head,body);wrap.append(node);return wrap;
 };
 const root=el('article',undefined,'pp-ols-report'),header=el('header',undefined,'pp-ols-header');
 applyRegressionReportTheme(root,graph);
 const heading=el('div');
 heading.append(el('h4',report.title),el('p',report.comparison,'pp-ols-comparison'),el('p',report.context.join(' · '),'pp-ols-context'));
 header.append(heading);
 if(onExport){
  const save=el('button','Save summary as PNG');
  save.type='button';save.addEventListener('click',()=>onExport(save));header.append(save);
 }
 root.append(header);
 if(report.exclusions)root.append(el('p',report.exclusions,'pp-ols-footnote'));
 for(const model of report.models){
  const panel=el('section',undefined,'pp-ols-model'),group=el('header',undefined,'pp-ols-model-header');
  group.append(el('h5',model.title),el('p',model.observations+' observations'));panel.append(group);
  if(model.warning)panel.append(el('p',model.warning,'pp-ols-footnote'));
  if(model.model){
   const overview=el('div',undefined,'pp-ols-overview'),diagnostics=el('div',undefined,'pp-ols-overview');
   overview.append(pairs('Model setup',model.model),pairs('Model fit',model.fit));
   diagnostics.append(pairs('Normality tests',model.diagnostics.slice(0,4)),
    pairs('Residual and design checks',model.diagnostics.slice(4)));
   panel.append(overview,table(model.coefficients),el('h6','Residual diagnostics','pp-ols-diagnostics-title'),diagnostics,table(model.anova));
  }
  root.append(panel);
 }
 root.append(el('footer',report.assumptions,'pp-ols-footnote'));
 host.append(root);
}
import {createPlotlyThemeTemplate} from './plotly-theme-adapter.mjs';

const rgb=hex=>hex.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255);
const luminance=hex=>rgb(hex).reduce((sum,c,i)=>sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4),0);
const contrast=(a,b)=>{
 const x=luminance(a),y=luminance(b);
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
};
const readable=(color,background)=>contrast(color,background)>=4.5?color:
 contrast('#000000',background)>=contrast('#ffffff',background)?'#000000':'#ffffff';
const tint=(base,accent)=>'#'+rgb(base).map((channel,i)=>
 Math.round((channel*.88+rgb(accent)[i]*.12)*255).toString(16).padStart(2,'0')).join('');

export function regressionReportTheme(graph){
 const {layout}=createPlotlyThemeTemplate(graph.presetId,graph.overrides);
 const paper=layout.paper_bgcolor,header=layout.colorway[0];
 const shade=graph.overrides?.plotColor??tint(layout.plot_bgcolor,header);
 const text=layout.font.color,headerInk=readable(text,header);
 return {paper,shade,header,headerInk,ink:readable(text,paper),shadeInk:readable(text,shade),
  muted:readable(layout.xaxis.tickfont.color,paper),rule:layout.xaxis.gridcolor,family:layout.font.family};
}


export function applyRegressionReportTheme(root,graph){
 const {family,...colors}=regressionReportTheme(graph);
 for(const [key,value] of Object.entries(colors))root.style.setProperty('--pp-ols-'+key,value);
 root.style.fontFamily=family;
}
