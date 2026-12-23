import {diagnosticRange,diagnosticRows,endpointIndices} from './quantile-dashboard-diagnostics.mjs';
import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

const finite=value=>Number.isFinite(value)?value:null;
const auditLabels=['Field','Value'];
const modelLabels=['Quantile','Eligible observations','Terms','Mean training pinball loss','Solver status','Estimate status',
 'Successful bootstrap draws','Rank-deficient draws','Unsolved draws','Interval status'];
const obsLabels=['Worksheet row','Row ID','Source version','Sample','Repeat','Fold','Observed','Quantile','Prediction',
 'Residual','Pinball loss','At or below prediction','Range lower','Range upper','Range width','Inside range','Status','Range status'];
const qQuote=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(value)?"'":'')+value.replaceAll('"','""')+'"';
const csv=values=>values.map(value=>typeof value==='string'?qQuote(value):value??'').join(',')+'\r\n';
const finiteDifference=(a,b)=>a===null||b===null?null:finite(a-b);

function auditRows({request,observations,result}){
 const {fit,datasetPin,validation,scenarios,inference}=result;
 return [
  ['Source worksheet ID',datasetPin.datasetId],['Source worksheet version',datasetPin.version],
  ['Response',result.columns[request.source.columnId]],['Method',request.method],['Method version',request.methodVersion],
  ['Solver',fit.adapter],['Solver version',fit.solver],['Candidate rows',observations.total],
  ['Eligible rows',observations.eligible],['Excluded rows',observations.excluded],
  ...Object.entries(observations.primaryReasons).map(([reason,count])=>['Excluded · '+reason,count]),
  ['Validation',validation?.kind??'In-sample only'],['Validation folds',validation?.folds.length??0],
  ['Inference',inference?.method??'None'],['Bootstrap seed',inference?.seed??null],
  ['Scenarios',scenarios?.rows.length??0],
 ];
}
function modelRows(data){
 const {fit,inference,terms}=data.result;
 return fit.models.map((model,index)=>{
  const bootstrap=inference?.models[index];
  return [model.q,data.observations.eligible,terms.length,model.meanLoss??null,model.solverStatus,
   model.reason??'Fitted',bootstrap?.counts.successful,bootstrap?.counts.singular,bootstrap?.counts.unsolved,
   bootstrap?.reason??(bootstrap?.intervals?'Available':null)];
 });
}

function observationRow(row,qIndex,quantiles,sample,sourceVersion,endpoints){
 const q=quantiles[qIndex],estimate=row.predictions[qIndex],actual=row.actual;
 const residual=finiteDifference(actual,estimate);
 const loss=residual===null?null:(residual<0?(q-1)*residual:q*residual);
 const range=diagnosticRange(row.predictions,...endpoints);
 return [row.sourceRow,row.rowId,sourceVersion,sample,row.repeat??null,row.fold??null,actual,q,estimate,residual,loss,
  estimate===null?null:actual<=estimate,range.lower,range.upper,finiteDifference(range.upper,range.lower),
  range.lower===null?null:actual>=range.lower&&actual<=range.upper,
  estimate===null?(row.reasons?.[qIndex]??'Prediction unavailable.'):'Scored',range.reason??'Available'];
}

export function dashboardSummaryCsv(data,kind){
 return kind==='audit'?[csv(auditLabels),...auditRows(data).map(csv)]:[csv(modelLabels),...modelRows(data).map(csv)];
}

export async function dashboardObservationsCsv(data,settings,current=()=>true){
 const {result}=data,version=result.datasetPin.version,quantiles=result.fit.models.map(({q})=>q);
 const {sample,coverage}=settings;
 const endpoints=endpointIndices(quantiles,coverage);
 const parts=[csv([...obsLabels,'Nominal range coverage (%)'])];
 let buffer=[];
 for(const row of diagnosticRows(result,sample))for(let i=0;i<quantiles.length;i++){
  buffer.push(csv([...observationRow(row,i,quantiles,sample,version,endpoints),coverage*100]));
  if(buffer.length===4096){
   parts.push(buffer.join(''));buffer=[];
   await yieldToEventLoop();
   if(!current())throw new Error('The active result changed during export.');
  }
 }
 if(!current())throw new Error('The active result changed during export.');
 if(buffer.length)parts.push(buffer.join(''));
 return parts;
}

export function renderQuantileDashboardReports(document,host,data,settings,onChange,selectedRow=()=>undefined){
 const {result}=data,quantiles=result.fit.models.map(({q})=>q),version=result.datasetPin.version;
 const {sample,coverage,precision}=settings;
 const qIndex=quantiles.indexOf(settings.quantile),endpoints=endpointIndices(quantiles,coverage);
 const format=new Intl.NumberFormat(undefined,{maximumFractionDigits:precision});
 const add=(parent,tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;parent.append(node);return node;};
 function createTable(parent,label,fields){
  const wrapper=add(parent,'div');wrapper.className='pp-result-table-scroll';
  const table=add(wrapper,'table');table.setAttribute('aria-label',label);
  const tr=add(add(table,'thead'),'tr');
  for(const field of fields)add(tr,'th',field).scope='col';
  return add(table,'tbody');
 }
 function show(body,rows){
  const fragment=document.createDocumentFragment();
  for(const values of rows){
   const tr=add(fragment,'tr');
   for(const value of values)add(tr,'td',value==null?'—':typeof value==='number'?format.format(value):String(value));
  }
  body.replaceChildren(fragment);
 }
 const details=add(host,'details');
 add(details,'summary','Quantile360 reports');
 let reportOpen=settings.reportOpen;
 details.open=reportOpen;
 details.addEventListener('toggle',()=>{
  if(!details.isConnected||details.open===reportOpen)return;
  reportOpen=details.open;onChange({reportOpen});
 });
 show(createTable(details,'Quantile360 data and provenance',auditLabels),auditRows(data));
 show(createTable(details,'Quantile360 model summary',modelLabels),modelRows(data));
 const controls=add(details,'div');controls.className='pp-quantile-dashboard-controls';
 function field(label,key,choices){
  const wrapper=add(controls,'label',label+' ');wrapper.className='pp-field';
  const input=add(wrapper,choices?'select':'input');
  input.setAttribute('aria-label',label);
  if(choices)for(const [id,name] of choices)add(input,'option',name).value=id;
  else{input.type='search';input.inputMode='numeric';input.maxLength=12;}
  input.value=settings[key];
  input.addEventListener(choices?'change':'input',()=>{
   if(!choices)input.value=input.value.replace(/\D/g,'');
   onChange({[key]:input.value});
   offset=0;display();
  });
  return input;
 }
 const rowFilter=field('Filter by worksheet row','reportRow');
 const statusFilter=field('Prediction status filter','reportStatus',[['all','All'],['scored','Scored'],['unavailable','Unavailable']]);
 const order=field('Prediction row order','reportSort',[['source','Worksheet row'],['error','Largest absolute residual']]);
 const body=createTable(details,'Quantile360 observation predictions',obsLabels);
 const pages=add(details,'div');
 const previous=add(pages,'button','Previous prediction rows'),next=add(pages,'button','Next prediction rows');
 previous.type=next.type='button';
 const status=add(pages,'span');status.setAttribute('role','status');
 const rows=diagnosticRows(result,sample).map(row=>observationRow(row,qIndex,quantiles,sample,version,endpoints));
 let offset=0;
 function display(){
  const matches=rows.filter(row=>(!rowFilter.value.trim()||String(row[0])===rowFilter.value.trim())&&
   (statusFilter.value==='all'||(row[8]===null?'unavailable':'scored')===statusFilter.value));
  matches.sort(order.value==='error'?(a,b)=>(b[9]===null?-Infinity:Math.abs(b[9]))-(a[9]===null?-Infinity:Math.abs(a[9])):(a,b)=>a[0]-b[0]);
  const page=matches.slice(offset,offset+40);
  show(body,page);
  for(const [i,row] of [...body.rows].entries()){
   row.dataset.quantileRowId=page[i][1];
   if(row.dataset.quantileRowId===selectedRow()){
    row.classList.add('pp-quantile-linked-row');row.setAttribute('aria-current','true');
   }
  }
  previous.disabled=offset===0;next.disabled=offset+40>=matches.length;
  status.textContent=matches.length?' Rows '+(offset+1)+'–'+Math.min(offset+40,matches.length)+' of '+matches.length:' No matching prediction rows.';
 }
 previous.addEventListener('click',()=>{offset-=40;display();});
 next.addEventListener('click',()=>{offset+=40;display();});
 display();
}
