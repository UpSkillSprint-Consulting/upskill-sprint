import {expressionFunctions,predicateOperators} from './transform-expression.mjs';

const types=['number','integer','text','boolean','date','time','datetime','duration','mixed'];
const windowLimit=180;
const tableLabels={strings:'Output text units',missing:'Missing output cells',invalid:'Invalid outputs replaced',
 generatedValues:'Generated cells',excludedRows:'Excluded rows',addedColumns:'New calculated columns',removedColumns:'Unreferenced source columns'};
const impactLabels={unknownRows:'Unknown conditions',retainedFraction:'Retained rows',excludedFraction:'Excluded share',matched:'Matches',rejected:'Failed conditions',
 leftRows:'First source rows',rightRows:'Second source rows',matchedKeys:'Matched keys',duplicateLeft:'Duplicate first-source keys',
 duplicateRight:'Duplicate second-source keys',unmatchedLeft:'Unmatched first-source rows',unmatchedRight:'Unmatched second-source rows',
 expansion:'Expansion factor',remainingMissing:'Still missing',actualBins:'Actual intervals',requestedBins:'Requested intervals',
 pivotLevels:'Pivot levels',duplicateCells:'Duplicate pivot cells',removedDuplicates:'Duplicate rows removed'};
const operatorLabels={eq:'Equals',ne:'Does not equal',gt:'Greater than',gte:'At least',lt:'Less than',lte:'At most',
 between:'Between (inclusive)',outside:'Outside the range',in:'In the list',notIn:'Outside the list',contains:'Contains',
 notContains:'Does not contain',startsWith:'Starts with',endsWith:'Ends with',exact:'Exact text',empty:'Empty string',
 whitespace:'Only whitespace',missing:'Is missing',notMissing:'Is present',invalid:'Is invalid or unresolved',valid:'Is valid',
 censored:'Is censored',notCensored:'Is not censored'};
const warnings={
 MANY_TO_MANY:'Both sides contain repeating matched keys. Confirm the displayed row expansion.',
 MISSING_KEYS_MATCH:'Missing join keys can match each other.',
 ROW_POSITION_ALIGNMENT:'The two datasets are aligned by position. Check their recorded ordering.',
 IMPUTATION_CHANGES_DISTRIBUTION:'Filling missing observations can change the distribution and relationships.',
 INVALID_OUTPUT_REPLACED_WITH_MISSING:'Invalid calculated results were replaced with missing values.',
 IMPUTATION_POLICY_CONFLICT:'Some proposed fills conflict with the validation policy and remain missing.',
 CENSORED_EXCLUDED:'Censored values were excluded from the calculation.',
 BIN_BOUNDARIES_COLLAPSED:'Tied boundaries produced fewer bins than requested.',
 CONSTANT_INPUT:'The selected constant-input rule was applied.',
 PIVOT_LEVEL_EXCLUDED:'Some observations have levels outside the selected pivot categories.'
};
const empty=()=>Object.freeze({adopt(){},willSelect(){},show(){}});

export function createTransformView({document,api}){
 const root=document.getElementById('pp-transformation');
 if(!root)return empty();
 const query=id=>document.getElementById('tr-'+id);
 const controls=query('controls'),form=query('form'),input=query('operation'),secondary=query('secondary');
 let ready=false,dataset=null,second=null,operations=[],generation=0,active=null,confirmed=null,pending=null,
  settings=null,sources=[],pickers=[],receipt=null,committing=false,historical=false,priorities={};
 const same=(a,b)=>a?.id===b?.id&&a?.version===b?.version;
 const say=value=>{query('status').textContent=value;};
 const element=(name,text)=>{const node=document.createElement(name);if(text!==undefined)node.textContent=String(text);return node;};
 const caption=(value)=>value==null?'Missing':typeof value==='string'?(value===''?'“”':value):Object.is(value,-0)?'−0':String(value);
 function options(select,items,placeholder){
  const parts=placeholder?[new Option(placeholder,'')]:[];
  for(const item of items){
   const [value,label]=Array.isArray(item)?item:[item,item];
   parts.push(new Option(label,value));
  }
  select.replaceChildren(...parts);
 }
 function table(title,headers,rows){
  const box=element('div');box.className='pp-table-scroll';box.tabIndex=0;
  box.setAttribute('aria-label',title);
  const grid=element('table');grid.append(element('caption',title));
  const head=element('thead'),r=element('tr');head.append(r);
  for(const header of headers){const th=element('th',header);th.scope='col';r.append(th);}
  const body=element('tbody');
  for(const item of rows){const row=element('tr');for(const value of item)row.append(element('td',caption(value)));body.append(row);}
  grid.append(head,body);box.append(grid);return box;
 }
 function optionsBusy(busy){
  query('preview').disabled=busy||!operations.length||!dataset||!!pending;
  query('history').disabled=busy;
  query('commit').disabled=busy||!confirmed||!!pending;
  query('cancel').hidden=!busy;
  query('reconcile').hidden=!pending||busy;
  for(const field of form.querySelectorAll('select, input, textarea, #tr-insert, #tr-datasets, #tr-load'))field.disabled=committing;
  for(const field of secondary.querySelectorAll('input,select,button'))field.disabled=committing||secondary.hidden;
  query('result').setAttribute('aria-busy',String(busy));
 }
 function clearPreview(clear=true){
  confirmed=null;query('confirm').hidden=true;query('accept').checked=false;
  if(clear)query('result').replaceChildren();
  optionsBusy(!!active);
 }
 function stop(){generation++;active?.abort();active=null;optionsBusy(false);}
 function isCommitUncertain(error){
  return ['AUTH_SUSPENDED','WORKER_CLOSED','WORKER_TIMEOUT','WORKER_FAILURE','MESSAGE_FAILED'].includes(error.code);
 }
 async function run(callback,trigger,progressLabel){
  if(active||!ready)return;
  const ticket=++generation,controller=new AbortController(),focus=document.activeElement===trigger;
  active=controller;optionsBusy(true);say(progressLabel);
  const current=()=>ready&&ticket===generation&&!controller.signal.aborted;
  try{
   await callback({signal:controller.signal,onProgress:(completed,total)=>{
    if(current())say(completed===total?'Finishing transformation…':progressLabel+' '+completed.toLocaleString()+' work units complete.');
   }},current);
  }catch(error){
   if(ticket===generation&&ready){
    if(error.code==='ABORTED')say('Transformation cancelled.');
    else{say(error.message??'Unable to run the transformation.');}
   }
  }finally{
   if(ticket===generation){
    active=null;optionsBusy(false);
    if(focus&&trigger?.isConnected&&!trigger.disabled&&!trigger.closest('[hidden]'))trigger.focus({preventScroll:true});
   }
  }
 }
 const op=()=>operations.find(item=>item.id===input.value);
 function matches(column){
  const filter=query('search').value.trim().toLowerCase();
  return !filter||(column.name+' '+column.type+' '+column.id).toLowerCase().includes(filter);
 }
 function variables(source,allow=()=>true,selected=[]){
  return (source?.columns??[]).filter(allow).filter(column=>selected.includes(column.id)||matches(column))
   .sort((a,b)=>Number(selected.includes(b.id))-Number(selected.includes(a.id))).slice(0,windowLimit).map(column=>
    [column.id,column.name+' · '+column.type+' · '+column.id.slice(0,8)]);
 }
 function variableIds(){
  const vars=(source,side)=>(source?.columns??[]).filter(matches).slice(0,200).map(column=>[side,column.name,column.type,column.id]);
  query('columns').replaceChildren(table('Variable IDs (first 200 matches per source)',['Source','Variable','Type','ID'],
   [...vars(dataset,'First'),...vars(second,'Second')]));
 }
 function fieldsView(){
  const area=query('parameters');area.replaceChildren();settings=Object.create(null);
  query('json').value='';query('use-json').checked=false;query('structured').open=false;pickers=[];priorities={};
  query('mode-label').textContent='Structured settings';
  const item=op();if(!item)return;
  query('help').textContent=item.help;
  query('mode-label').title=item.validation;
  secondary.hidden=item.parentCount!==2;
  const added=(key,label,items,opts={})=>{
   const field=element('label'),control=element(items?'select':'input');
   field.append(element('span',label),control);
   control.id='tr-param-'+key;
   if(items){control.multiple=!!opts.multiple;if(control.multiple)control.size=4;options(control,items,opts.optional?'Choose if needed':null);}
   else{control.type=opts.type??'text';control.value=opts.value??'';if(control.type==='text')control.maxLength=4096;}
   if(opts.value!==undefined&&items)control.value=opts.value;
   area.append(field);settings[key]=control;return control;
  };
  const pick=(key,label,opts={},source=dataset)=>{
   const control=added(key,label,variables(source,opts.filter),opts);
   pickers.push({control,source,opts});return control;
  };
  const option=(key,label,values,initial)=>added(key,label,values,{value:initial});
  const value=(key,label,initial)=>added(key,label,null,{value:initial});
  const flag=(key,label)=>added(key,label,null,{type:'checkbox'});
  const output=(initial='Derived value')=>value('outputName','New column name',initial);
  const numeric=column=>['number','integer'].includes(column.type);
  function priority(key,sorting){
   const select=settings[key],list=element('ol');list.setAttribute('aria-label',sorting?'Sort key priority and settings':'Selected column order');
   const render=()=>{
    list.replaceChildren();
    for(const [index,entry] of priorities[key].entries()){
     const item=element('li'),label=dataset.columns.find(x=>x.id===entry.columnId)?.name??entry.columnId;
     item.append(element('span',label+' '));
     if(sorting){
      const direction=element('select'),missing=element('select');
      direction.setAttribute('aria-label','Direction for '+label);missing.setAttribute('aria-label','Unavailable values for '+label);
      options(direction,[['asc','Ascending'],['desc','Descending']]);options(missing,[['first','First'],['last','Last']]);
      direction.value=entry.direction;missing.value=entry.missing;
      direction.addEventListener('change',()=>{entry.direction=direction.value;clearPreview();});
      missing.addEventListener('change',()=>{entry.missing=missing.value;clearPreview();});
      item.append(direction,missing);
     }
     for(const change of [-1,1]){
      const verb=change<0?'up':'down',button=element('button','Move '+verb);
      button.type='button';button.setAttribute('aria-label','Move '+label+' '+verb);
      button.disabled=index+change<0||index+change>=priorities[key].length;
      button.addEventListener('click',()=>{
       const rows=priorities[key];[rows[index],rows[index+change]]=[rows[index+change],rows[index]];
       render();clearPreview();list.querySelectorAll('li')[index+change].querySelector('button:not(:disabled)')?.focus();
      });item.append(button);
     }
     list.append(item);
    }
   };
   priorities[key]=[];
   select.addEventListener('change',()=>{
    const current=[...select.selectedOptions].map(option=>option.value);
    const prior=priorities[key].filter(entry=>current.includes(entry.columnId));
    for(const columnId of current)if(!prior.some(entry=>entry.columnId===columnId))prior.push({columnId,direction:'asc',missing:'last'});
    priorities[key]=prior;render();
   });
   area.append(list);
  }
  switch(item.id){
   case 'filter':{
    const selected=pick('columnId','Filter variable'),condition=option('operator','Condition',[]);
    const choices=()=>{
     const type=dataset.columns.find(column=>column.id===selected.value)?.type,prior=condition.value;
     const permitted=predicateOperators.filter(op=>
      !['gt','gte','lt','lte','between','outside'].includes(op)||['number','integer','date','time','datetime','duration'].includes(type))
      .filter(op=>!['contains','notContains','startsWith','endsWith','exact','empty','whitespace'].includes(op)||['text','mixed','unknown'].includes(type));
     options(condition,permitted.map(op=>[op,operatorLabels[op]]));if(permitted.includes(prior))condition.value=prior;
    };
    selected.addEventListener('change',choices);choices();value('value','Value or comma-separated bounds');break;
   }
   case 'removeMissing':
    pick('columnIds','Inspect variables',{multiple:true});option('mode','Remove rows',['any','all','threshold','complete'],'any');
    value('threshold','Missing threshold','1');break;
   case 'uniqueRows':
    pick('columnIds','Exact duplicate keys',{multiple:true});option('keep','Keep occurrence',['first','last'],'first');break;
   case 'sort':case 'rank':
    pick('keys','Sort or ranking keys',{multiple:true});priority('keys',true);
    if(item.id==='rank'){output('Rank');option('mode','Rank convention',['sequence','min','max','average','dense','ordinal'],'average');}
    break;
   case 'columns':
    option('action','Column action',['keep','remove','reorder','rename','duplicate'],'keep');
    pick('columnIds','Keep, remove or order variables',{multiple:true});priority('columnIds',false);pick('columnId','Rename or duplicate variable');
    value('name','New column name','Renamed variable');break;
   case 'calculate':
    pick('first','First operand');pick('second','Second operand',{optional:true});
    option('function','Function',expressionFunctions,'add');value('literal','Literal second operand if the field is empty','0');
    output();option('type','Result type',types,'number');break;
   case 'convert':
    pick('columnId','Source variable');output('Converted value');option('type','Target type',types,'number');
    option('onFailure','When conversion fails',['reject','null'],'reject');break;
   case 'recode':
    pick('columnId','Source variable');output('Recoded value');value('from','Original value');value('to','New value');
    option('type','Result type',types,'mixed');option('unmatched','For other values',['keep','null','default','reject'],'keep');break;
   case 'bin':
    pick('columnId','Numerical variable',{filter:numeric});output('Interval');
    option('method','Binning',['width','quantile','boundaries'],'width');value('count','Number of bins','5');value('boundaries','Comma-separated boundaries');break;
   case 'encode':
    pick('columnId','Source variable');output('Encoding');option('mode','Encoding',['ordinal','oneHot'],'oneHot');
    value('levels','Comma-separated levels in their desired order');break;
   case 'math':
    pick('columnId','Numerical variable',{filter:numeric});output('Transformed value');
    option('method','Method',['sampleZ','populationZ','minMax','robust','center','ln','log10','sqrt','reciprocal','abs','power',
     'offset','multiply','scale','boxCox','yeoJohnson'],'sampleZ');value('amount','Power, multiplier, offset or lambda','1');
    option('constant','When spread is zero',['reject','null','zero'],'reject');break;
   case 'ordered':
    pick('columnId','Source variable');output('Ordered value');option('method','Method',['lag','lead','difference','percentage','sum','count'],'lag');
    pick('groupIds','Group boundaries',{multiple:true});pick('keys','Ordering variables',{multiple:true});flag('sourceOrder','Confirm source row order');
    value('offset','Observation offset','1');break;
   case 'impute':
    pick('columnId','Source variable');output('Filled value');
    option('method','Method',['constant','mean','median','mode','forward','backward','linear'],'mean');
    value('value','Replacement constant');value('indicator','Indicator column name','Was imputed');
    pick('groupIds','Group boundaries',{multiple:true});pick('keys','Ordering variables',{multiple:true});flag('sourceOrder','Confirm source row order');break;
   case 'stack':case 'unpivot':
    pick('valueIds','Variables to stack',{multiple:true});pick('idIds','Variables to retain',{multiple:true});
    value('valueName','Value column name','Value');value('labelName','Variable label column name','Variable');
    option('order','Output order',['row','column'],'row');flag('mixed','Allow mixed values');break;
   case 'pivot':case 'unstack':
    pick('idIds','Row keys',{multiple:true});pick('keyId','Variable for new columns');pick('valueId','Values');
    option('policy','Duplicate rule',['reject','first','last','sum','mean','median','count','min','max'],'reject');break;
   case 'join':
    pick('leftKeys','First dataset keys',{multiple:true});pick('rightKeys','Second dataset keys',{multiple:true},second);
    option('kind','Join type',['inner','left','right','full','semi','anti'],'inner');
    flag('missingMatch','Allow missing keys to match');break;
   case 'append':
    option('by','Align columns by',['position','name'],'name');value('sourceName','Optional source label column');break;
   case 'combine':
    flag('confirmAlignment','Confirm both datasets align by row position');break;
   case 'aggregate':
    pick('groupIds','Group keys',{multiple:true});pick('columnId','Measure');output('Summary');
    option('method','Statistic',['count','valid','missing','invalid','distinct','sum','mean','median','min','max','range',
     'sampleSD','populationSD','sampleVariance','populationVariance','standardError','percentile','iqr'],'mean');
    value('probability','Percentile probability','0.90');flag('includeMissing','Include missing group keys');break;
  }
  variableIds();
  optionsBusy(!!active);
 }
 function read(key){
  const control=settings?.[key];
  if(!control)return undefined;
  if(control.multiple)return [...control.selectedOptions].map(option=>option.value);
  if(control.type==='checkbox')return control.checked;
  return control.value;
 }
 function cell(text,id){
  const type=dataset.columns.find(column=>column.id===id)?.type;
  if(type==='text')return text;
  if(type==='boolean'&&['true','false'].includes(text))return text==='true';
  if(['number','integer','date','datetime','time','duration'].includes(type)&&text.trim()&&Number.isFinite(Number(text)))return Number(text);
  if(type==='mixed'||type==='unknown'){try{const v=JSON.parse(text);if(v===null||typeof v!=='object')return v;}catch{}}
  return text;
 }
 function formSettings(){
  const id=op().id,columnId=read('columnId'),outputName=read('outputName'),method=read('method');
  const keyList=(name='keys')=>priorities[name]??(read(name)??[]).map(columnId=>({columnId,direction:'asc',missing:'last'}));
  const literal=value=>({type:'literal',value}),column=columnId=>({type:'column',columnId});
  switch(id){
   case 'filter':{
    const operator=read('operator'),value=read('value'),pred={type:'comparison',columnId,operator};
    if(['in','notIn'].includes(operator))pred.values=value.split(',').map(item=>cell(item,columnId));
    else if(['between','outside'].includes(operator)){const [a,b]=value.split(',');pred.lower=cell(a??'',columnId);pred.upper=cell(b??'',columnId);}
    else if(!['missing','notMissing','valid','invalid','censored','notCensored','empty','whitespace'].includes(operator))pred.value=cell(value,columnId);
    return {predicate:pred};
   }
   case 'removeMissing':return {columnIds:read('columnIds'),mode:read('mode'),threshold:Number(read('threshold'))};
   case 'uniqueRows':return {columnIds:read('columnIds'),keep:read('keep')};
   case 'sort':return {keys:keyList()};
   case 'rank':return {keys:keyList(),mode:read('mode'),outputName};
   case 'columns':return ['rename','duplicate'].includes(read('action'))?
    {action:read('action'),columnId,name:read('name')}:{action:read('action'),columnIds:priorities.columnIds.map(entry=>entry.columnId)};
   case 'calculate':{
    const name=read('function'),args=[column(read('first'))],second=read('second');
    if(!['negate','abs','sqrt','exp','ln','log10','round','floor','ceiling','trim','upper','lower','length','year','month','day','hour','minute','not','isMissing','isValid'].includes(name))
     args.push(second?column(second):literal(cell(read('literal'),read('first'))));
    if(['if','replace','substring'].includes(name))args.push(literal(name==='substring'?1:''));
    return {outputName,type:read('type'),expression:{type:'call',name,args}};
   }
   case 'convert':return {columnId,outputName,type:read('type'),onFailure:read('onFailure')};
   case 'recode':return {columnId,outputName,type:read('type'),unmatched:read('unmatched'),fallback:read('to'),
    mappings:[{from:cell(read('from'),columnId),to:read('to')}]};
   case 'bin':return {columnId,outputName,method,count:Number(read('count')),
    ...(method==='boundaries'?{boundaries:read('boundaries').split(',').map(Number)}:{})};
   case 'encode':return {columnId,outputName,mode:read('mode'),levels:read('levels').split(',').map(value=>cell(value,columnId))};
   case 'math':return {columnId,outputName,method,amount:Number(read('amount')),constant:read('constant')};
   case 'ordered':return {columnId,outputName,method,groupIds:read('groupIds'),keys:keyList(),sourceOrder:read('sourceOrder'),offset:Number(read('offset'))};
   case 'impute':return {columnId,outputName,method,groupIds:read('groupIds'),keys:keyList(),sourceOrder:read('sourceOrder'),
    ...(method==='constant'?{value:cell(read('value'),columnId)}:{}),...(read('indicator')?{indicator:read('indicator')}: {})};
   case 'stack':case 'unpivot':return {valueIds:read('valueIds'),idIds:read('idIds'),valueName:read('valueName'),labelName:read('labelName'),order:read('order'),
    ...(read('mixed')?{type:'mixed'}:{})};
   case 'pivot':case 'unstack':return {idIds:read('idIds'),keyId:read('keyId'),valueId:read('valueId'),policy:read('policy')};
   case 'join':return {leftKeys:read('leftKeys'),rightKeys:read('rightKeys'),kind:read('kind'),missingMatch:read('missingMatch')};
   case 'append':return {by:read('by'),...(read('sourceName')?{sourceName:read('sourceName')}:{})};
   case 'combine':return {confirmAlignment:read('confirmAlignment')};
   case 'aggregate':return {groupIds:read('groupIds'),includeMissing:read('includeMissing'),
    metrics:[{columnId,name:outputName,method,probability:Number(read('probability'))}]};
   default:return {};
  }
 }
 function specification(){
  const selected=op(),parents=[dataset];
  if(!selected)throw Error('Choose an operation.');
  if(selected.parentCount===2){if(!second)throw Error('Load a second pinned dataset schema.');parents.push(second);}
  let parameters;
  try{parameters=query('use-json').checked?JSON.parse(query('json').value):formSettings();}
  catch{throw Error('Enter valid structured settings.');}
  return {schemaVersion:1,operation:selected.id,sourcePins:parents.map(({id,version})=>({datasetId:id,version})),
   output:{name:query('name').value},parameters,executionPolicy:{invalidValuePolicy:query('invalid').checked?'null':'reject'}};
 }
 function render(data){
  const output=query('result'),headers=data.schema.map(column=>column.name+(column.unit?' · '+column.unit:''));
  output.replaceChildren(element('h3','Transformation preview'),
   element('p',data.inputs.map(input=>input.rows+' × '+input.columns).join(' and ')+' → '+data.output.rows+' × '+data.output.columns));
  output.append(element('p','Preview shows up to 12 rows and 24 variables. Confirming creates a new dataset.'));
  if(data.sampleTextLimited)output.append(element('p','Some preview text is shortened to fit the display limit.'));
  if(data.sourceRows.length)output.append(table('Source observations in original order',data.sourceSchema,
   data.sourceRows.filter(Boolean)));
  output.append(table('Derived observations',headers.slice(0,24),data.resultRows));
  const entries=Object.entries(data.statistics).filter(([name])=>tableLabels[name]).map(([name,value])=>[tableLabels[name],value]);
  entries.push(['Output cells',data.resource.cells],['Estimated lineage units',data.resource.lineageUnits],
   ['Estimated temporary bytes',data.resource.temporaryBytes]);
  for(const [name,value] of Object.entries(data.details??{}))if(typeof value!=='object'){
   const label=impactLabels[name]??name.replace(/([A-Z])/g,' $1').toLowerCase();
   const formatted=typeof value!=='number'?value:['retainedFraction','excludedFraction'].includes(name)?
    (value*100).toLocaleString(undefined,{maximumFractionDigits:1})+'%':value.toLocaleString(undefined,{maximumFractionDigits:3});
   entries.push([label,formatted]);
  }
  output.append(table('Impact',['Measure','Value'],entries));
  if(data.details?.estimates?.length)output.append(table('Replacement estimates (first 12 groups)',['Group in source order','Estimate'],
   data.details.estimates.map(item=>[item.group,item.truncated?item.value+'…':item.value])));
  if(data.warnings.length){const list=element('ul');for(const code of data.warnings)list.append(element('li',warnings[code]??code.replaceAll('_',' ').toLowerCase()));output.append(list);}
  query('confirm').hidden=false;query('expansion').hidden=!data.warnings.includes('MANY_TO_MANY');
 }
 async function loadOperations(opts,current){
  const result=await api.transform({action:'list'},opts);
  if(!current())return;
  operations=result.operations;
  options(input,operations.map(item=>[item.id,item.category+' · '+item.name]));
  fieldsView();
  say('Choose a transformation and preview it.');
 }
 form.addEventListener('input',event=>{
  if(event.target!==input&&event.target!==query('search')&&!committing){if(active)stop();clearPreview();}
 });
 input.addEventListener('change',()=>{stop();clearPreview();fieldsView();});
 query('insert').addEventListener('click',()=>{
  clearPreview();query('json').value=JSON.stringify(formSettings(),null,2);query('use-json').checked=true;
  query('mode-label').textContent='Structured settings — active';query('json').focus();
 });
 query('use-json').addEventListener('change',()=>{
  query('mode-label').textContent=query('use-json').checked?'Structured settings — active':'Structured settings';
 });
 query('search').addEventListener('input',()=>{
  for(const {control,source,opts} of pickers){
   const selected=[...control.selectedOptions].map(item=>item.value).filter(Boolean);
   options(control,variables(source,opts.filter,selected),opts.optional?'Choose if needed':null);
   if(selected.length)for(const item of control.options)item.selected=selected.includes(item.value);
  }
  variableIds();
 });
 query('datasets').addEventListener('click',()=>run(async (opts,current)=>{
  const list=await api.manageDatasets({action:'list'},opts);
  if(!current())return;
  sources=list.datasets;options(query('dataset'),sources.map(x=>[x.id,x.name+' · v'+x.version]),'Choose dataset');
  say('Select a dataset and exact version.');
 },query('datasets'),'Reading workspace datasets…'));
 query('dataset').addEventListener('change',()=>{
  second=null;query('version').value=sources.find(x=>x.id===query('dataset').value)?.version??1;
  query('second-context').textContent='';
  fieldsView();
 });
 query('version').addEventListener('input',()=>{second=null;query('second-context').textContent='';});
 query('load').addEventListener('click',()=>run(async (opts,current)=>{
  const value=await api.metadata({datasetId:query('dataset').value,version:Number(query('version').value)},opts);
  if(current()){
   second=value;fieldsView();query('second-context').textContent=value.name+' · v'+value.version+' · '+value.rowCount+' rows × '+value.columnCount+' variables';
   say('Second source schema loaded.');
  }
 },query('load'),'Loading pinned schema…'));
 form.addEventListener('submit',event=>{
  event.preventDefault();if(pending){say('Check the pending outcome before starting another transformation.');return;}
  let spec;
  try{spec=specification();}catch(error){say(error.message);return;}
  clearPreview();
  run(async (opts,current)=>{
   const result=await api.transform({action:'preview',specification:spec},opts);
   if(current()){confirmed=result;render(result);say('Review the preview and confirm the derived dataset.');}
  },query('preview'),'Computing preview…');
 });
 query('commit').addEventListener('click',()=>{
  if(!confirmed||pending)return;
  const token=confirmed.token,requestKey='transform_'+crypto.randomUUID().replaceAll('-','');
  run(async (opts,current)=>{
   pending={requestKey};committing=true;optionsBusy(true);
   const expansion=query('accept').checked;
   try{
    const response=await api.transform({action:'execute',token,requestKey,confirmed:true,acceptExpansion:expansion},opts);
    pending=null;
    if(ready){receipt=response;if(current()||dataset?.id===response.outputPin.datasetId)showReceipt();}
   }catch(error){if(!isCommitUncertain(error))pending=null;throw error;}
   finally{committing=false;optionsBusy(!!active);}
  },query('commit'),'Creating the derived dataset…');
 });
 query('cancel').addEventListener('click',()=>{
  active?.abort();
  say('Cancelling transformation…');
 });
 query('reconcile').addEventListener('click',()=>run(async (opts,current)=>{
  const result=await api.transform({action:'status',requestKey:pending.requestKey},opts);
  if(current()){pending=null;clearPreview();say(result.status==='committed'?'Derived dataset was committed.':'Pending transformation status: '+result.status+'.');}
 },query('reconcile'),'Checking transformation outcome…'));
 query('history').addEventListener('click',()=>run(async (opts,current)=>{
  const pin={datasetId:dataset.id,version:dataset.version},history=await api.transform({action:'history',pin},opts);
  if(current()){
   clearPreview();const result=query('result');
   if(!history){say('This dataset has no transformation history.');return;}
   result.append(element('h3','Transformation history'),element('p',history.specification.operation+' · '+history.createdAt),
    table('Source pins',['Dataset ID','Version'],history.specification.sourcePins.map(x=>[x.datasetId,x.version])),
    table('Dimensions',['Rows','Columns'],[Object.values(history.outputDimensions)]));
   const lineage=await api.transform({action:'lineage',pin},opts);
   if(!current())return;
   for(const source of lineage?.sources??[]){
    const button=element('button','Return to '+source.name+' · v'+source.version);
    button.type='button';
    button.addEventListener('click',()=>run(async (config,valid)=>{
    await api.manageDatasets({action:'select',pin:{id:source.datasetId,version:source.version}});
     if(valid())say('Source dataset selected.');
    },button,'Selecting source dataset…'));
    result.append(button);
   }
   const details=element('details'),label=element('summary','Canonical operation parameters');
   details.append(label,element('pre',JSON.stringify(history.specification.parameters,null,2)));result.append(details);
   const button=element('button','Preview this recipe again');button.type='button';
   button.addEventListener('click',()=>{
    if(pending)return;
    run(async(config,valid)=>{
     const recipe={...history.specification,output:{name:dataset.name+' — replay'}};
     const preview=await api.transform({action:'preview',specification:recipe},config);
     if(valid()){confirmed=preview;render(preview);say('Review this replay before confirming.');}
    },button,'Replaying the pinned recipe…');
   });
   result.append(button);
   say('Transformation history loaded.');
  }
 },query('history'),'Loading transformation history…'));
 function showReceipt(){
  clearPreview();
  const result=query('result');
  result.append(element('h3','Derived dataset created'),
   element('p',receipt.output.rows+' rows × '+receipt.output.columns+' variables · v'+receipt.outputPin.version));
  const explorer=element('a','Inspect in Data Explorer');explorer.href='#pp-explorer';result.append(explorer);
  const profile=element('a','Open Statistical Profile');profile.href='#pp-statistical-profile';result.append(profile);
  for(const code of receipt.warnings)result.append(element('p',warnings[code]??code.replaceAll('_',' ').toLowerCase()));
  say('Derived dataset created.');
 }
 function adopt(next,options={}){
  if(same(next,dataset))return;
  stop();clearPreview();dataset=next;second=null;historical=!!options.historical;
  query('second-context').textContent='';
  controls.hidden=!next;
  query('context').textContent=next?next.name+' · v'+next.version+(historical?' · Historical version':'')+' · '+next.rowCount+' rows × '+next.columnCount+' variables':
   'Choose a dataset in Dataset Manager.';
  if(!next){query('name').value='';return;}
  query('name').value=(next.name+' — derived').slice(0,240);
  query('search').value='';
  if(operations.length){fieldsView();say('Choose a transformation and preview it.');}
  else run(loadOperations,input,'Loading transformation operations…');
  if(receipt?.outputPin.datasetId===next.id)showReceipt();
  optionsBusy(!!active);
 }
 return {adopt,willSelect(pin){if(!same(dataset,pin)){stop();clearPreview();}},
  show(state){
   ready=state==='ready';root.hidden=!ready;
   if(!ready){
    stop();adopt(null);second=null;sources=[];receipt=null;committing=false;
    if(state!=='suspended')pending=null;
    query('json').value='';query('parameters').replaceChildren();query('columns').replaceChildren();
    query('dataset').replaceChildren();query('context').textContent='';say('');optionsBusy(false);
   }else if(!dataset)query('context').textContent='Choose a dataset in Dataset Manager.';
  }
 };
}
