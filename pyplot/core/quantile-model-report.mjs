const number=new Intl.NumberFormat(undefined,{maximumSignificantDigits:8});
const scalar=value=>typeof value==='number'?number.format(value):String(value??'');
const quote=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(value)?"'":'')+value.replaceAll('"','""')+'"';
const row=values=>values.map(value=>typeof value==='string'?quote(value):value??'').join(',')+'\r\n';

function label(term,columns){
 if(term.kind==='intercept')return 'Intercept';
 if(term.kind==='interaction')return label(term.left,columns)+' × '+label(term.right,columns);
 const name=Object.hasOwn(columns,term.columnId)?columns[term.columnId]:term.columnId;
 return name+(term.kind==='indicator'?' = '+scalar(term.level):term.degree>1?' ^ '+term.degree:'');
}

export function quantileModelRows(data){
 const {fit,terms,columns}=data.result;
 return fit.models.flatMap(model=>model.reason?
  [[model.q,'',null,null,model.reason,model.solverStatus]]:
  terms.map((term,i)=>[model.q,label(term,columns),model.coefficients[i],model.meanLoss,'Fitted',model.solverStatus]));
}

const headings=['Quantile','Term','Estimate','Mean pinball loss','Status','Solver status'];
export function quantileModelReportCsv(data){
 return [row(headings),...quantileModelRows(data).map(row)];
}

export function renderQuantileModelReport(document,data,host){
 const add=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 const {observations,request,result:{columns,fit,metadata,terms}}=data;
 add(host,'p',number.format(observations.eligible)+' of '+number.format(observations.total)+' worksheet rows used. '+
  number.format(observations.excluded)+' excluded. '+terms.length+' fitted terms.');
 const exclusions=Object.entries(observations.primaryReasons);
 if(exclusions.length)add(host,'p','Exclusions · '+exclusions.map(([reason,count])=>reason.toLowerCase().replaceAll('_',' ')+' '+number.format(count)).join(', '));
 add(host,'p','Unweighted conditional quantiles for '+columns[request.source.columnId]+
  ' · HiGHS '+fit.solver+' · Worksheet version '+request.source.version);
 const coding=add(host,'details','');
 add(coding,'summary','Predictor coding and scale');
 const list=add(coding,'ul','');
 for(const [id,encoding] of Object.entries(metadata)){
  const name=columns[id]??id;
  const description=encoding.levels?
   (encoding.reference===null?'Full indicators':'Reference level '+scalar(encoding.reference))+' · '+encoding.levels.map(scalar).join(', '):
   encoding.transform+(encoding.standardize?' · standardized · magnitude '+scalar(encoding.magnitude)+
   ' · scaled center '+scalar(encoding.center)+' · scaled standard deviation '+scalar(encoding.scale):'');
  add(list,'li',name+' · '+description);
 }
 const region=add(host,'div','');
 region.className='pp-result-table-scroll';
 const table=add(region,'table','');
 table.setAttribute('aria-label','Multivariable quantile regression estimates');
 const header=add(add(table,'thead',''),'tr','');
 for(const heading of headings)add(header,'th',heading).scope='col';
 const body=add(table,'tbody','');
 for(const values of quantileModelRows(data)){
  const tr=add(body,'tr','');
  for(const value of values)add(tr,'td',scalar(value));
 }
}
