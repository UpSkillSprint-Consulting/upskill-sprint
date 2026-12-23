import {QUANTILE_VALIDATION_LABELS} from './quantile-holdout.mjs';

const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:8});
const scalar=value=>typeof value==='number'?number.format(value):String(value??'');
const summaryNumber=new Intl.NumberFormat(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
export const formatQuantileSummaryValue=value=>typeof value==='number'?summaryNumber.format(value):String(value??'—');
const quote=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(value)?"'":'')+value.replaceAll('"','""')+'"';
const row=values=>values.map(value=>typeof value==='string'?quote(value):value??'').join(',')+'\r\n';

export function quantileTermLabel(term,columns){
 if(term.kind==='intercept')return 'Intercept';
 if(term.kind==='interaction')return quantileTermLabel(term.left,columns)+' × '+quantileTermLabel(term.right,columns);
 const name=Object.hasOwn(columns,term.columnId)?columns[term.columnId]:term.columnId;
 return name+(term.kind==='indicator'?' = '+scalar(term.level):term.degree>1?' ^ '+term.degree:'');
}

export function quantileModelRows(data){
 const {fit,terms,columns,inference}=data.result;
 return fit.models.flatMap((model,index)=>{
  const intervals=inference?.models[index];
  const rows=model.reason?[[model.q,'',null,null,model.reason,model.solverStatus]]:
   terms.map((term,i)=>[model.q,quantileTermLabel(term,columns),model.coefficients[i],model.meanLoss,'Fitted',model.solverStatus]);
  return intervals?rows.map((values,i)=>[
   ...values,intervals.intervals?.[i].lower??null,intervals.intervals?.[i].upper??null,
   inference.confidence*100,inference.scope,intervals.counts.successful,intervals.counts.singular,intervals.counts.unsolved,
   intervals.reason??'Available',
  ]):rows;
 });
}

const headings=['Quantile','Term','Estimate','Mean pinball loss','Status','Solver status'];
const inferenceHeadings=['CI lower','CI upper','Confidence (%)','Interval scope','Successful draws','Rank-deficient draws','Other failed draws','Interval status'];
const tableHeadings=data=>data.result.inference?[...headings,...inferenceHeadings]:headings;
export function quantileModelReportCsv(data){
 return [row(tableHeadings(data)),...quantileModelRows(data).map(row)];
}

const metricLabels=['Quantile','Scored test predictions','Mean pinball loss','Baseline loss',
 'Loss improvement (%)','Strict coverage (%)','Inclusive coverage (%)','Ties','Status'];
const percent=value=>value==null?null:value*100;
const metricRow=metric=>[metric.q,metric.observations??0,metric.meanLoss,metric.baselineLoss,
 percent(metric.improvement),percent(metric.strictCoverage),percent(metric.inclusiveCoverage),metric.ties,metric.reason??'Scored'];
const decimalColumns=new Set(['Quantile','Estimate','Mean pinball loss','CI lower','CI upper','Confidence (%)',
 'Baseline loss','Loss improvement (%)','Strict coverage (%)','Inclusive coverage (%)','Training baseline']);

function reportTable(parent,add,label,headings,rows,missing='—'){
 const region=add(parent,'div','');region.className='pp-result-table-scroll';
 const table=add(region,'table','');table.setAttribute('aria-label',label);
 const heading=add(add(table,'thead',''),'tr','');
 for(const name of headings)add(heading,'th',name).scope='col';
 const body=add(table,'tbody','');
 for(const values of rows){
  const tr=add(body,'tr','');
  values.forEach((value,index)=>{
   const name=headings[index];
   const cell=add(tr,'td',value==null?missing:decimalColumns.has(name)?formatQuantileSummaryValue(value):scalar(value));
   if(name==='Quantile'&&typeof value==='number')cell.title=String(value);
  });
 }
}

function reportValidation(data,host,add){
 const {validation,columns}=data.result;
 if(!validation){add(host,'p','Model evaluation · In-sample only');return;}
 const {folds,kind,pooled}=validation;
 const section=add(host,'section','');
 add(section,'h4','Model validation');
 const column=columns[data.request.options.validation.columnId];
 add(section,'p',QUANTILE_VALIDATION_LABELS[kind]+' · '+folds.length+' fold'+(folds.length===1?'':'s')+(column?' · '+column:''));
 add(section,'p','Each validation fit learns preprocessing and its baseline from training rows. The coefficient table below fits all eligible rows.');
 add(section,'p','Strict coverage counts observations below the prediction. Inclusive coverage also counts ties.');
 reportTable(section,add,'Pooled validation metrics',[...metricLabels,'Scored folds'],
  pooled.map(metric=>[...metricRow(metric),metric.successfulFolds]));
 const details=add(section,'details','');
 add(details,'summary','Fold metrics and worksheet rows');
 reportTable(details,add,'Validation fold metrics',['Repeat','Fold',...metricLabels,'Training baseline'],
  folds.flatMap(fold=>fold.metrics.map(metric=>[fold.repeat,fold.fold,...metricRow(metric),metric.baseline])));
 reportTable(details,add,'Validation fold membership',['Repeat','Fold','Training rows','Test rows','Gap rows','Unscored test rows'],
  folds.map(({repeat,fold,membership,excluded})=>[repeat,fold,...['train','test','gap'].map(key=>membership[key].join(', ')),
   excluded.map(({row,reason,columnId})=>row+' ('+reason+(columnId?' in '+columns[columnId]:'')+')').join(', ')]));
}

export function renderQuantileModelReport(document,data,host){
 const add=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 const {observations,request,result:{columns,fit,metadata,terms,inference}}=data;
 add(host,'p',number.format(observations.eligible)+' of '+number.format(observations.total)+' worksheet rows used. '+
  number.format(observations.excluded)+' excluded. '+terms.length+' fitted terms.');
 const exclusions=Object.entries(observations.primaryReasons);
 if(exclusions.length)add(host,'p','Exclusions · '+exclusions.map(([reason,count])=>reason.toLowerCase().replaceAll('_',' ')+' '+number.format(count)).join(', '));
 add(host,'p','Unweighted conditional quantiles for '+columns[request.source.columnId]+
  ' · HiGHS '+fit.solver+' · Worksheet version '+request.source.version);
 if(inference){
  const scope=inference.scope==='bonferroni'?'Bonferroni across '+inference.familySize+' coefficients':'pointwise';
  add(host,'p',formatQuantileSummaryValue(inference.confidence*100)+'% '+scope+' percentile intervals · '+
   number.format(inference.draws)+' paired resamples · Seed '+inference.seed);
  add(host,'p','Assumes independent rows. Coefficients use the original model coding and scale.');
 }
 reportValidation(data,host,add);
 const coding=add(host,'details','');
 add(coding,'summary','Predictor coding and scale');
 const list=add(coding,'ul','');
 for(const [id,encoding] of Object.entries(metadata)){
  const name=columns[id]??id;
  const description=encoding.levels?
   (encoding.reference===null?'Full indicators':'Reference level '+scalar(encoding.reference))+' · '+encoding.levels.map(scalar).join(', '):
   encoding.transform+(encoding.standardize?' · standardized · magnitude '+formatQuantileSummaryValue(encoding.magnitude)+
   ' · scaled center '+formatQuantileSummaryValue(encoding.center)+' · scaled standard deviation '+formatQuantileSummaryValue(encoding.scale):'');
  add(list,'li',name+' · '+description);
 }
 reportTable(host,add,'Multivariable quantile regression estimates',tableHeadings(data),quantileModelRows(data),'');
}
