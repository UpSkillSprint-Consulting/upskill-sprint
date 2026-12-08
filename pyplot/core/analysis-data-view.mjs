const PAGE_SIZE=12;
const PAIR_SUMMARY_LIMIT=24;
const MISSING='—';
const words=value=>typeof value==='string'?value.replace(/[-_]/g,' '):MISSING;
const whole=value=>Number.isSafeInteger(value)&&value>=0;
const count=value=>whole(value)?value.toLocaleString():MISSING;
const short=value=>value.length>180?value.slice(0,180)+'…':value;

function formatCell(cell){
 if(!cell)return MISSING;
 if(typeof cell!=='object')return typeof cell==='string'?short(cell):String(cell);
 if(cell.state==='censored'){
  const censor=cell.censor??cell.censoring??cell;
  const relation=censor.operator??censor.qualifier??censor.comparator??censor.relation;
  const limit=censor.limit??censor.bound;
  return typeof relation==='string'&&typeof limit==='number'?'Censored '+relation+' '+limit:'Censored';
 }
 if(cell.state&&cell.state!=='valid')return words(cell.state);
 if(cell.value===null||cell.value===undefined)return MISSING;
 return typeof cell.value==='string'?short(cell.value):String(cell.value);
}

export function createAnalysisDataView({document,api,editSelection}){
 const root=document.getElementById('pp-analysis-data');
 if(!root)return Object.freeze({show(){},confirm(){},invalidate(){}});
 const el=id=>document.getElementById('adp-'+id);
 const node=(tag,text)=>{
  const element=document.createElement(tag);
  if(text!==undefined)element.textContent=String(text);
  return element;
 };
 let ready=false,selection=null,context=null,signature=null,sourceAvailable=false;
 let active=null,plan=null,prepared=null,output=null,page=null,selectedPair='main',focusAfterRequest=null;

 function status(message){el('status').textContent=message;}
 function clearError(){el('error').hidden=true;el('error').textContent='';}
 function error(message){el('error').textContent=message;el('error').hidden=false;status('');}
 function name(id){return context?.columns?.get(id)?.name??id??MISSING;}
 function header(column){
  const selected=context?.columns?.get(column.id);
  const title=column.name??selected?.name??column.id;
  const duplicates=(columnsByName.get(title)??0)>1;
  return title+(column.unit?' ('+column.unit+')':'')+(duplicates&&column.id?' · '+column.id.slice(0,8):'');
 }
 let columnsByName=new Map();
 function setColumns(columns){
  columnsByName=new Map();
  for(const column of columns){
   const title=column.name??name(column.id);
   columnsByName.set(title,(columnsByName.get(title)??0)+1);
  }
 }
 function facts(id,entries){
  const target=el(id);
  target.replaceChildren();
  for(const [title,value] of entries){
   if(value===undefined||value===null)continue;
   target.append(node('dt',title),node('dd',value));
  }
 }
 function table(title,headings,rows){
  const region=node('div');
  region.className='pp-table-scroll';
  region.tabIndex=0;
  region.setAttribute('role','region');
  region.setAttribute('aria-label',title);
  const grid=node('table'),head=node('thead'),body=node('tbody'),header=node('tr');
  for(const value of headings){
   const th=node('th',value);
   th.scope='col';
   header.append(th);
  }
  head.append(header);
  for(const fields of rows){
   const tr=node('tr');
   for(const value of fields)tr.append(node('td',value??MISSING));
   body.append(tr);
  }
  grid.append(node('caption',title),head,body);
  region.append(grid);
  return region;
 }
 function stop(){
  active?.abort();
  active=null;
  el('progress').hidden=true;
  el('progress').removeAttribute('value');
  el('work').removeAttribute('aria-busy');
 }
 function buttons(){
  const busy=Boolean(active),unavailable=!selection||!sourceAvailable;
  el('plan').disabled=unavailable||busy;
  el('prepare').disabled=unavailable||busy||!plan;
  el('scope').disabled=unavailable||busy;
  el('first').disabled=unavailable||busy;
  el('count').disabled=unavailable||busy;
  el('cancel').hidden=!busy;
  el('release').hidden=!prepared;
  el('release').disabled=busy;
  el('edit').disabled=!selection||busy;
  el('pair').disabled=!prepared;
  el('prev').disabled=busy||!page||page.offset===0;
  el('next').disabled=busy||!page||page.offset+page.rows.length>=page.total;
 }
 function safeFocus(target){
  if(!target?.disabled&&!target?.closest('[hidden]'))target?.focus();
 }
 async function run(message,trigger,task,{progress=false,focus=trigger}={}){
  stop();
  clearError();
  const controller=new AbortController();
  active=controller;
  focusAfterRequest=trigger;
  status(message);
  el('work').setAttribute('aria-busy','true');
  if(progress)el('progress').hidden=false;
  buttons();
  if(trigger===document.activeElement&&trigger.disabled)el('cancel').focus();
  const current=()=>ready&&active===controller&&!controller.signal.aborted;
  const opts={signal:controller.signal,onProgress:(done,total)=>{
   if(!current()||!whole(done)||!whole(total)||!total||done>total)return;
   el('progress').max=total;el('progress').value=done;
   status(message+' '+Math.floor(done*100/total)+'%');
  }};
  try{await task(opts,current);}
  catch(failure){
   if(!current())return;
   if(['UNKNOWN_DATASET','UNKNOWN_VERSION'].includes(failure.code)){
    sourceAvailable=false;
    clearOutput();
   }else if(['UNKNOWN_HANDLE','INVALID_HANDLE','STALE_HANDLE','HANDLE_NOT_FOUND'].includes(failure.code))clearOutput();
   if(failure.code==='ABORTED')status('Request cancelled.');
   else error(typeof failure.message==='string'?short(failure.message):'The workspace could not complete this request.');
  }finally{
   if(current()){
    const shouldMove=document.activeElement===el('cancel')||document.activeElement===trigger||document.activeElement===document.body;
    stop();buttons();
    if(shouldMove)safeFocus(focus?.closest('[hidden]')?trigger:focus);
   }
  }
 }
 function release(handle){
  if(handle&&ready)void api.analysisData({action:'release',handle}).catch(()=>{});
 }
 function resetPage(){
  page=null;
  el('page').replaceChildren();
  el('page-status').textContent='';
 }
 function clearOutput({dispose=true}={}){
  if(dispose)release(prepared);
  prepared=null;
  output=null;
  selectedPair='main';
  resetPage();
  el('pair').replaceChildren();
  el('result-facts').replaceChildren();
  el('pairs').replaceChildren();
  el('warnings').replaceChildren();
  el('pairs-note').textContent='';
  el('pairs-note').hidden=true;
  el('result').hidden=true;
  el('preview').hidden=true;
 }
 function clearPlan(){
  plan=null;
  el('plan-facts').replaceChildren();
  el('plan-output').hidden=true;
 }
 function configuration(){
  const rowSelection={mode:el('scope').value};
  if(rowSelection.mode==='range'){
   const first=el('first').valueAsNumber,length=el('count').valueAsNumber;
   if(!whole(first)||first<1||!whole(length)||length<1)return null;
   rowSelection.offset=first-1;
   rowSelection.count=length;
  }
  return {providerSchemaVersion:1,selection,rowSelection,output:{kind:'auto',delivery:'bounded'}};
 }
 function requestName(id){
  const pair=output?.pairs?.find(entry=>entry.pairId===id);
  return pair?.x&&pair?.y?name(pair.x)+' × '+name(pair.y):'Selected variables';
 }
 function selectionFacts(){
  if(!selection){facts('selection',[]);return;}
  const variables=Object.entries(selection.roles??{}).filter(([,ids])=>ids.length)
   .map(([role,ids])=>role.replace(/([a-z])([A-Z])/g,'$1 $2')+' · '+ids.map(name).join(', '));
  const settings=selection.options??{};
  facts('selection',[
   ['Dataset version',(context?.datasetName??selection.datasetPin.datasetId)+' · v'+selection.datasetPin.version],
   ['Analysis schema',context?.schemaLabel??words(selection.analysisId)],
   ['Variables',variables.join(' / ')],
   ['Missing values',words(selection.policies?.missingValues)],
   ['Observation order',words(selection.policies?.observationOrder)],
   ['Weight interpretation',settings.weightType?words(settings.weightType):undefined],
   ['Frequency interpretation',selection.roles?.frequency?.length?'One integer frequency per source row':undefined]
  ]);
 }
 function showPlan(result,scope){
  el('plan-output').hidden=false;
  const total=result.pairCount??result.pairs?.length??result.pairing?.pairCount;
  const sourceRows=result.sourceRows??result.diagnostics?.sourceRows??result.rowCount;
  facts('plan-facts',[
   ['Row scope',scope.mode==='all'?'All rows in this version':'Source rows '+count(scope.offset+1)+'–'+count(scope.offset+scope.count)],
   ['Source observations',whole(sourceRows)?count(sourceRows):undefined],
   ['Analytical pairs',whole(total)?count(total):undefined],
   ['Output format',result.format?words(result.format):undefined],
   ['Execution','Exact preparation. Rows have not been evaluated.']
  ]);
 }
 function issueText(issue){
  if(typeof issue==='string')return short(issue);
  return short(String(issue?.message??words(issue?.code)));
 }
 function warnings(result,outputs){
  const target=el('warnings');
  target.replaceChildren();
  const entries=[...(result.errors??[]),...(result.warnings??[]),...(result.diagnostics?.warnings??[])].slice(0,12);
  if(outputs.length>1&&selection?.policies?.missingValues==='pairwise-complete')
   entries.push('Pairs can contain different rows. Check pair-specific counts before comparing results.');
  if(!entries.length)return;
  const list=node('ul');
  for(const entry of entries)list.append(node('li',issueText(entry)));
  target.append(node('h4','Preparation notes'),list);
 }
 function renderOutput(result){
  output=result;
  el('result').hidden=false;
  const d=result.diagnostics??{},outputs=d.outputs??[];
  const scope=configuration()?.rowSelection;
  const combined=outputs.length===1?outputs[0]:null;
  const groups=combined?.groupCount??d.groupCount;
  const subgroups=combined?.subgroupCount??d.subgroupCount;
  const counts=[
   ['Result',result.status==='rejected'?'Preparation rejected':result.status==='empty'?'Exact empty output':'Exact complete output'],
   ['Row scope',scope?.mode==='range'?'Requested source range':'All rows in this version'],
   ['Source observations',count(d.sourceRows)],
   ['Selected observations',count(d.selectedRows)],
   ['Outside row scope',count(d.excludedByScope)],
   ['Eligible',combined?count(combined.eligible):undefined],
   ['Excluded by eligibility',combined?count(combined.excluded):undefined],
   ['Outputs',count(outputs.length)],
   ['Groups',whole(groups)?count(groups):undefined],
   ['Subgroups',whole(subgroups)?count(subgroups):undefined],
   ['Represented observations',whole(combined?.frequencyTotal)?count(combined.frequencyTotal):undefined],
   ['Total weight',Number.isFinite(combined?.weightTotal)?String(combined.weightTotal):undefined]
  ];
  facts('result-facts',counts);
  warnings(result,outputs);
  const pairs=outputs.slice(0,PAIR_SUMMARY_LIMIT).map(entry=>{
   const nonzero=Object.entries(entry.reasons??{}).filter(([,n])=>n>0);
   const excluded=nonzero.map(([reason,n])=>words(reason)+' '+count(n)).join(', ')||'None';
   const diagnosticExamples=(entry.examples??[]).slice(0,4).map(example=>{
    const sourceRow=example.sourceRow??example.sourceIndex;
    return typeof sourceRow==='number'?count(sourceRow):MISSING;
   }).join(', ');
   return [requestName(entry.pairId),count(entry.eligible),count(entry.excluded),excluded,diagnosticExamples||MISSING];
  });
  el('pairs').replaceChildren();
  if(pairs.length)el('pairs').append(table('Observation eligibility by output',
   ['Output','Eligible','Excluded','Exclusion reasons','Example source rows'],pairs));
  el('pairs-note').hidden=outputs.length<=PAIR_SUMMARY_LIMIT;
  if(!el('pairs-note').hidden)el('pairs-note').textContent='Showing '+PAIR_SUMMARY_LIMIT+' of '+outputs.length+' output summaries.';
  const options=outputs.filter(entry=>entry.eligible>0);
  el('pair').replaceChildren(...options.map(entry=>{
   const option=node('option',requestName(entry.pairId)+' ('+count(entry.eligible)+')');
   option.value=entry.pairId;
   return option;
  }));
  selectedPair=options[0]?.pairId??'main';
  el('preview').hidden=!prepared||!options.length;
  buttons();
 }
 function renderPage(result){
  if(!Array.isArray(result.rows)||!Array.isArray(result.columns)||!whole(result.total)||!whole(result.offset)||
     result.rows.length>PAGE_SIZE||result.offset+result.rows.length>result.total||result.exactness!=='exact-page')
   throw Error('The workspace returned an invalid prepared preview.');
  page=result;
  const columns=result.columns,rows=result.rows;
  setColumns(columns);
  const controls=[
   ['groupId','Group'],
   ['subgroupId','Subgroup'],
   ['stageId','Stage']
  ].filter(([key])=>rows.some(row=>row[key]!==null&&row[key]!==undefined));
  const headings=['Source row','Stable row ID',...controls.map(([,title])=>title),...columns.map(header)];
  const values=rows.map(row=>[
   row.sourceRow,
   row.rowId,
   ...controls.map(([key])=>row[key]),
   ...columns.map((_,i)=>formatCell(row.values?.[i]))
  ]);
  el('page').replaceChildren(table('Bounded prepared observations',headings,values));
  el('page-status').textContent='Preview rows '+count(page.offset+1)+'–'+count(page.offset+rows.length)+' of '+count(page.total)+' eligible observations.';
 }
 async function fetchPage(offset,opts,current){
  const handle=prepared,pairId=selectedPair;
  const result=await api.analysisData({action:'page',handle,pairId,offset,limit:PAGE_SIZE},opts);
  if(!current()||handle!==prepared||selectedPair!==pairId)return;
  renderPage(result);
 }
 function loadPage(offset,trigger){
  if(!prepared)return;
  resetPage();buttons();
  void run('Loading prepared preview.',trigger,async(opts,current)=>{
   await fetchPage(offset,opts,current);
   if(current())status('Prepared preview loaded.');
  },{focus:el('pair')});
 }
 function changeScope(){
  stop();clearError();clearPlan();clearOutput();
  el('range').hidden=el('scope').value!=='range';
  status('Review a preparation plan for this observation scope.');
  buttons();
 }

 el('plan').addEventListener('click',()=>{
  const request=configuration();
  if(!request){error('Enter a positive first source row and number of rows.');el('first').focus();return;}
  void run('Planning data preparation.',el('plan'),async(opts,current)=>{
   const result=await api.analysisData({action:'plan',request},opts);
   if(!current())return;
   if(result.status!=='planned')throw Error(result.errors?.[0]?.message??'The selected configuration could not be planned.');
   plan=result;
   showPlan(result,request.rowSelection);
   status('Preparation plan ready.');
  },{focus:el('prepare')});
 });
 el('prepare').addEventListener('click',()=>{
  const request=configuration();
  if(!plan||!request)return;
  clearOutput();
  void run('Preparing analysis data.',el('prepare'),async(opts,current)=>{
   const result=await api.analysisData({action:'prepare',request},opts);
   if(!current()){release(result?.handle);return;}
   if(!['complete','empty','rejected'].includes(result.status)||!Array.isArray(result.diagnostics?.outputs)){
    release(result?.handle);
    throw Error('The workspace returned an incomplete preparation result.');
   }
   if(result.status==='complete'&&!result.handle)throw Error('The workspace returned no prepared data handle.');
   prepared=result.handle??null;
   renderOutput(result);
   if(result.status==='rejected'){error('Preparation was rejected. Review the output diagnostics.');return;}
   if(result.status==='empty'){status('Preparation completed with no eligible observations.');return;}
   status('Exact preparation complete.');
   if(!el('preview').hidden)await fetchPage(0,opts,current);
  },{progress:true,focus:el('result-title')});
 });
 el('cancel').addEventListener('click',()=>{
  const trigger=focusAfterRequest;
  stop();
  status('Request cancelled.');
  buttons();
  safeFocus(trigger);
 });
 el('edit').addEventListener('click',()=>{
  if(!selection)return;
  void editSelection(selection);
 });
 el('release').addEventListener('click',()=>{
  stop();clearOutput();buttons();
  status('Prepared data released.');
  safeFocus(el('prepare'));
 });
 for(const id of ['scope','first','count'])el(id).addEventListener('change',changeScope);
 el('pair').addEventListener('change',()=>{selectedPair=el('pair').value;loadPage(0,el('pair'));});
 el('prev').addEventListener('click',()=>{if(page)loadPage(Math.max(0,page.offset-PAGE_SIZE),el('prev'));});
 el('next').addEventListener('click',()=>{if(page)loadPage(page.offset+page.rows.length,el('next'));});

 return Object.freeze({
  show(state){
   const allowed=state==='ready';
   if(allowed===ready)return;
   ready=allowed;
   root.hidden=!ready;
   if(ready){status('Confirm a variable selection to prepare analysis data.');return;}
   stop();clearOutput({dispose:false});clearPlan();clearError();
   selection=context=signature=focusAfterRequest=null;
   sourceAvailable=false;
   columnsByName.clear();
   el('work').hidden=true;
   facts('selection',[]);
   el('scope').value='all';el('first').value='1';el('count').value='20';
   el('range').hidden=true;
   status('');
   buttons();
  },
  confirm(spec,details){
   if(!ready)return;
   const key=JSON.stringify(spec);
   if(signature===key&&sourceAvailable)return;
   stop();clearOutput();clearPlan();clearError();
   selection=spec;
   context=details;
   signature=key;
   sourceAvailable=true;
   el('work').hidden=false;
   selectionFacts();
   status('Selection confirmed. Review its preparation plan.');
   buttons();
  },
  invalidate(datasetId){
   if(!ready||selection?.datasetPin.datasetId!==datasetId)return;
   stop();clearOutput();clearPlan();
   sourceAvailable=false;
   error('This dataset version is no longer available. Choose and confirm another selection.');
   buttons();
  }
 });
}
