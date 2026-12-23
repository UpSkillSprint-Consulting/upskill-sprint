import {QUANTILE_MAX_SCENARIOS} from './quantile-scenarios.mjs';
import {formatQuantileSummaryValue} from './quantile-model-report.mjs';

const pageSize=40;
const quantileLabel=q=>'Q('+q+')';
const quote=value=>'"'+(/^[\s]*[=+@-]|^[\t\r\n]/u.test(value)?"'":'')+value.replaceAll('"','""')+'"';
const csvRow=fields=>fields.map(value=>typeof value==='string'?quote(value):value??'').join(',')+'\r\n';
const rangeLabels={central:'Central range',lower:'Lower limit',upper:'Upper limit'};

function rowNotes(row,columns,format=String){
 const notes=[];
 if(row.reason)notes.push(row.reason+(row.columnId?' '+columns[row.columnId]+'.':''));
 if(row.crossings?.length)notes.push('Crossing: '+row.crossings.map(({from,to})=>quantileLabel(format(from))+' > '+quantileLabel(format(to))).join(', '));
 if(row.extrapolation?.length)notes.push('Outside observed bounds: '+row.extrapolation.map(({columnId,min,max})=>
  columns[columnId]+' ['+format(min)+', '+format(max)+']').join(', '));
 return notes.join(' ');
}

export function quantileScenarioCsv(data){
 const {scenarios,columns}=data.result;
 const range=data.request.options.scenarios.range;
 const {predictors,rows,quantiles,modelPin}=scenarios;
 const fields=['Scenario','Source worksheet ID','Source version','Status',...predictors.map(id=>columns[id]),'Quantile','Prediction','Prediction status',
  'Range type','Nominal coverage (%)','Lower endpoint quantile','Upper endpoint quantile','Lower limit','Upper limit','Range status','Notes'];
 return [csvRow(fields),...rows.flatMap(row=>(row.predictions??quantiles.map(q=>({q,value:null,reason:row.reason}))).map(point=>csvRow([
  row.id,modelPin.datasetId,modelPin.version,row.status,...predictors.map(id=>row.values[id]),point.q,point.value,point.reason??'',
  rangeLabels[range?.kind],range&&range.coverage*100,row.range?.lowerQuantile,row.range?.upperQuantile,row.range?.lower,row.range?.upper,
  row.range?.reason??(range&&row.status==='unavailable'?'Scenario unavailable.':''),rowNotes(row,columns),
 ])))];
}

export function renderQuantileScenarioResults(document,data,host,add,label='Scenario predictions'){
 const {scenarios,columns}=data.result;
 if(!scenarios)return;
 const {rows,predictors,quantiles}=scenarios;
 const range=data.request.options.scenarios.range;
 const available=rows.filter(row=>row.status==='scored').length;
 add(host,'p',available+' of '+rows.length+' scenarios scored. Predictions use the pinned model coefficients.');
 if(range)add(host,'p',formatQuantileSummaryValue(range.coverage*100)+'% '+rangeLabels[range.kind].toLowerCase()+' from fitted conditional quantiles.');
 const scroll=add(host,'div','');scroll.className='pp-result-table-scroll';
 const table=add(scroll,'table','');table.setAttribute('aria-label',label);
 const header=add(add(table,'thead',''),'tr','');
 for(const heading of ['Scenario',...predictors.map(id=>columns[id])])add(header,'th',heading).scope='col';
 for(const q of quantiles){
  const cell=add(header,'th',quantileLabel(formatQuantileSummaryValue(q)));
  cell.title=quantileLabel(q);cell.scope='col';
 }
 for(const heading of [...(range?['Lower limit','Upper limit','Range status']:[]),'Notes'])add(header,'th',heading).scope='col';
 const body=add(table,'tbody','');
 const paging=add(host,'div','');
 const previous=add(paging,'button','Previous scenarios'),next=add(paging,'button','Next scenarios'),status=add(paging,'span','');
 previous.type=next.type='button';status.setAttribute('role','status');
 paging.hidden=rows.length<=pageSize;
 let offset=0;
 function display(){
  body.replaceChildren();
  for(const entry of rows.slice(offset,offset+pageSize)){
   const points=new Map(entry.predictions?.map(point=>[point.q,point])??[]);
   const tr=add(body,'tr','');
   add(tr,'th',entry.id).scope='row';
   for(const id of predictors)add(tr,'td',formatQuantileSummaryValue(entry.values[id]));
   for(const q of quantiles){
    const point=points.get(q),cell=add(tr,'td',formatQuantileSummaryValue(point?.value));
    if(point?.reason)cell.title=point.reason;
   }
   if(range){
    for(const value of [entry.range?.lower,entry.range?.upper])add(tr,'td',formatQuantileSummaryValue(value));
    add(tr,'td',entry.range?.reason??(entry.range?'Available':'Scenario unavailable'));
   }
   add(tr,'td',rowNotes(entry,columns,formatQuantileSummaryValue));
  }
  previous.disabled=offset===0;next.disabled=offset+pageSize>=rows.length;
  status.textContent=' Rows '+(offset+1)+'–'+Math.min(offset+pageSize,rows.length)+' of '+rows.length;
 }
 previous.addEventListener('click',()=>{offset-=pageSize;display();});
 next.addEventListener('click',()=>{offset+=pageSize;display();});
 display();
}

export function renderQuantileScenarioPanel(document,data,host,add,apply){
 const {numericDomain,metadata,columns}=data.result;
 const saved=data.request.options.scenarios;
 const details=add(host,'details','');details.dataset.quantileScenarioEditor='';
 add(details,'summary','Prediction scenarios');
 details.open=Boolean(saved);
 const form=add(details,'form','');
 function field(parent,name,type,choices){
  const label=add(parent,'label',name+' ');label.className='pp-field';
  const input=add(label,choices?'select':type==='textarea'?'textarea':'input','');
  input.setAttribute('aria-label',name);
  if(choices)for(const [value,title] of choices)add(input,'option',title).value=value;
  else if(type!=='textarea')input.type=type;
  return input;
 }
 const numeric=Object.keys(numericDomain);
 const sweep=field(form,'Vary predictor','',[['','Single scenario'],...numeric.map(id=>[id,columns[id]])]);
 const grid=add(form,'fieldset','');add(grid,'legend','Scenario grid');
 const mode=field(grid,'Grid values','',[['observed','Observed distinct values'],['count','Evenly spaced by point count'],
  ['step','Evenly spaced by step'],['custom','Custom values']]);
 const min=field(grid,'Grid minimum','number'),max=field(grid,'Grid maximum','number');
 const count=field(grid,'Grid points','number'),step=field(grid,'Grid step','number');
 const custom=field(grid,'Custom grid values','textarea');
 custom.placeholder='Separate values with commas or new lines';
 custom.maxLength=26000;custom.rows=2;
 for(const input of [min,max,step])input.step='any';
 count.min=2;count.max=QUANTILE_MAX_SCENARIOS;
 const bounds=add(grid,'p','');
 const fixed=add(form,'fieldset','');add(fixed,'legend','Held predictors');
 const holds=Object.entries(metadata).map(([id,coding])=>{
  const group=add(fixed,'div',''),name=columns[id],current=saved?.fixed[id];
  const method=field(group,'Hold '+name,'',coding.levels?[['reference','Fitted reference level'],['custom','Choose level']]:
   [['median','Training median'],['mean','Training mean'],['custom','Custom value']]);
  const value=coding.levels?field(group,name+' scenario level','',coding.levels.map((level,i)=>[i,String(level)])):
   field(group,name+' scenario value','number');
  method.value=current?.mode??(coding.levels?'reference':'median');
  value.step='any';
  if(coding.levels)value.value=String(Math.max(0,coding.levels.indexOf(current?.value)));
  else value.value=current?.value??data.result.profiles[id].median;
  return {id,coding,group,method,value};
 });
 const allow=field(form,'Allow numeric extrapolation','checkbox');
 const range=field(form,'Prediction range','',[['','None'],...Object.entries(rangeLabels)]);
 const coverage=field(form,'Nominal coverage (%)','number');
 coverage.min=0.1;coverage.max=99.9;coverage.step='any';
 const status=add(form,'p','');status.setAttribute('role','status');
 const run=add(form,'button','Apply scenarios');run.type='submit';
 if(saved){
  const clear=add(form,'button','Clear scenarios');clear.type='button';
  clear.addEventListener('click',()=>{
   try{apply(undefined);}catch(error){status.textContent=error.message;}
  });
 }
 let boundColumn=saved?.grid?.columnId;
 sweep.value=boundColumn??'';mode.value=saved?.grid?.mode??'observed';
 min.value=saved?.grid?.min??numericDomain[boundColumn]?.min??'';
 max.value=saved?.grid?.max??numericDomain[boundColumn]?.max??'';
 count.value=saved?.grid?.count??11;step.value=saved?.grid?.step??'';
 custom.value=saved?.grid?.values?.join(', ')??'';
 allow.checked=saved?.allowExtrapolation??false;range.value=saved?.range?.kind??'';
 coverage.value=saved?.range?Number((saved.range.coverage*100).toPrecision(10)):95;
 const show=(input,visible)=>{
  input.parentElement.hidden=!visible;input.disabled=!visible;input.required=visible;
 };
 function sync(){
  const id=sweep.value,domain=numericDomain[id];
  if(id!==boundColumn){
   boundColumn=id;min.value=domain?.min??'';max.value=domain?.max??'';
  }
  grid.hidden=!id;
  mode.disabled=!id;
  const manual=Boolean(id)&&['count','step'].includes(mode.value);
  show(min,manual);show(max,manual);
  show(count,Boolean(id)&&mode.value==='count');show(step,Boolean(id)&&mode.value==='step');
  show(custom,Boolean(id)&&mode.value==='custom');
  bounds.textContent=domain?'Observed bounds '+formatQuantileSummaryValue(domain.min)+' to '+formatQuantileSummaryValue(domain.max)+'.':'';
  for(const hold of holds){
   hold.group.hidden=hold.id===id;hold.method.disabled=hold.group.hidden;
   show(hold.value,!hold.group.hidden&&hold.method.value==='custom');
  }
  show(coverage,Boolean(range.value));
 }
 form.addEventListener('change',sync);
 form.addEventListener('submit',event=>{
  event.preventDefault();
  try{
   const id=sweep.value,fixed=Object.fromEntries(holds.filter(hold=>hold.id!==id).map(({id,coding,method,value})=>
    [id,method.value==='custom'?{mode:'custom',value:coding.levels?coding.levels[Number(value.value)]:value.valueAsNumber}:{mode:method.value}]));
   const kind=mode.value;
   const settings={fixed,allowExtrapolation:allow.checked};
   if(id){
    settings.grid={columnId:id,mode:kind};
    if(['step','count'].includes(kind))Object.assign(settings.grid,{min:min.valueAsNumber,max:max.valueAsNumber,[kind]:(kind==='step'?step:count).valueAsNumber});
    if(kind==='custom')settings.grid.values=custom.value.trim().split(/[,\r\n]+/).map(value=>value.trim()?Number(value):NaN);
   }
   if(range.value)settings.range={kind:range.value,coverage:coverage.valueAsNumber/100};
   apply(settings);
  }catch(error){status.textContent=error.message;}
 });
 sync();
 renderQuantileScenarioResults(document,data,details,add);
}
