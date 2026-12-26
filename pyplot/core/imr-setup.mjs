import {RUN_CHART} from './run-chart.mjs';
import {MEDIAN_R,XBAR_S,subgroupLocationName,controlChartName,isSubgroupChart,normalizeXbarOptions} from './xbar-r.mjs';
import {IMR,IMR_RULES,IMR_RULE_DEFAULTS,IMR_EXTENDED_DEFAULTS,normalizeImrOptions} from './imr.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {NP_CHART,isBinomialChart,isDefectChart,isSizedDefectChart,C_RULE_INTERVALS,normalizeCChartOptions,normalizeNpChartOptions,normalizePChartOptions,normalizeUChartOptions,pChartDisplayBoundError} from './c-chart.mjs';
import {createUChartStageSettings} from './u-chart-stage-settings.mjs';

export function createImrSetup({document,api,onResult},kind=IMR){
 const runChart=kind===RUN_CHART,medianChart=kind===MEDIAN_R,sChart=kind===XBAR_S,countScale=kind===NP_CHART,proportion=isBinomialChart(kind),rate=isSizedDefectChart(kind),defectChart=isDefectChart(kind),subgroupChart=isSubgroupChart(kind),name=controlChartName(kind);
 const normalize=(options,source)=>countScale?normalizeNpChartOptions(options,source):proportion?normalizePChartOptions(options,source):rate?normalizeUChartOptions(options,source):defectChart?normalizeCChartOptions(options,source):
  subgroupChart?normalizeXbarOptions(options,source,kind):normalizeImrOptions(options,source);
 const root=document.getElementById('pp-'+kind),form=document.createElement('form');
 const node=(tag,label)=>{const element=document.createElement(tag);if(label)element.textContent=label;return element;};
 const Option=document.defaultView.Option;
 const fields={};
 const sections={};
 const datePickers=[];
 const section=(id,title,open=false)=>{
  const details=node('details'),body=node('fieldset');
  details.open=open;details.append(node('summary',title),body);form.append(details);
  sections[id]=body;return body;
 };
 function field(parent,key,label,type='text',choices=[],initial=''){
  const wrapper=node('label',label+' '),control=node(type==='select'||type==='multiple'?'select':type==='textarea'?'textarea':'input');
  wrapper.className='pp-field';
  control.setAttribute('aria-label',label);
  if(type==='select'||type==='multiple'){
   control.multiple=type==='multiple';
   control.append(...choices.map(([value,name])=>new Option(name,value,false,value===initial)));
  }else if(type==='textarea'){control.rows=3;}
  else{
   control.type=type;
   if(type==='number')control.step='any';
   if(type==='checkbox')control.defaultChecked=initial===true;
   else control.defaultValue=initial;
  }
  wrapper.append(control);parent.append(wrapper);fields[key]=control;
  return control;
 }
 function stageDatePicker(parent,key,label,target,suffix=''){
  const row=node('div');
  parent.append(row);
  const input=field(row,key,label,'date');
  const add=node('button','Add selected date');
  add.type='button';
  add.setAttribute('aria-label','Add '+label.toLowerCase());
  row.append(add);
  datePickers.push({key,input,add,target,row});
  input.addEventListener('input',()=>{add.disabled=!input.value;});
  add.addEventListener('click',()=>{
   if(!input.value)return;
   const marker=input.getAttribute('type')==='datetime-local'&&!/(?:Z|[+-]\d{2}:\d{2})$/.test(input.value)?
    input.value+(input.value.length===16?':00':'')+'Z':input.value;
   const targetField=fields[target];
   if(target!=='stageValues'||!list(target).includes(marker))
    targetField.value=[targetField.value.trimEnd(),marker+suffix].filter(Boolean).join('\n');
   targetField.focus();
   targetField.setSelectionRange(targetField.value.length,targetField.value.length);
   targetField.dispatchEvent(new document.defaultView.Event('change',{bubbles:true}));
  });
 }
 const source=section('data','Measurements and order',true);
 if(subgroupChart)field(source,'layout','Data layout','select',[['long','Measurements down one column'],['wide','Subgroups across columns in each row']],'long');
 field(source,'measurements',proportion?'Defective counts':defectChart?'Defect counts':'Measurements','multiple');
 if(rate){
  field(source,'exposureMode','Subgroup size source','select',[['column','Worksheet column'],['constant','Constant subgroup size']],'column');
  field(source,'exposureColumnId','Subgroup sizes','select');
  const exposure=field(source,'exposureSize','Constant subgroup size','number');
  exposure.step=proportion?1:'any';
  if(proportion)exposure.min=1;
  source.append(node('p',proportion?'Enter the number of defective units and the total units inspected in each subgroup. Count each defective unit once.':
   'Use one count per subgroup in worksheet order. Subgroup size is the amount inspected, such as pages, hours, or square meters.'));
 }else if(defectChart){
  field(source,'exposureColumnId','Inspection exposure column (optional)','select');
  source.append(node('p','Use one defect count per sample in worksheet order. Keep inspection exposure constant within each stream. If it varies, use a U Chart.'));
 }
 if(subgroupChart){
  field(source,'subgroupColumnId','Subgroup ID','select');
  const subgroupSize=field(source,'subgroupSize','Fixed subgroup size when there is no ID column','number',[],runChart?1:sChart?10:5);
  Object.assign(subgroupSize,{min:runChart?1:2,max:sChart?500000:medianChart?10:100,step:1});
  source.append(node('p','Select several measurement columns to chart each separately in long layout. In wide layout, the selected columns form one subgroup per row. Worksheet order is preserved. '+(sChart?'Use Xbar–S for 9 or more readings per subgroup, Xbar–R for 2–8, or I-MR for individual readings.':runChart?'Use size 1 for individual observations.':medianChart?'Median–R supports 2–10 readings per subgroup.':'Subgroups of 2–8 readings are recommended.')));
 }
 field(source,'groupColumnId','Independent streams','select');
 field(source,'stageColumnId','Stage column','select');
 field(source,'stageStart','Start a new stage','select',[['change','Whenever the stage value changes'],['first','First occurrence of specified values']],'change');
 field(source,'stageValues','Stage start values (one per line)','textarea');
 stageDatePicker(source,'stageStartDate','Stage start date or time','stageValues');
 for(let i=0;i<3;i++)field(source,'stamp'+i,'Timestamp or stamp column '+(i+1),'select');
 if(runChart)field(source,'statistic','Subgroup statistic','select',[['mean','Mean'],['median','Median']],'mean');
 source.append(node('p','Observations use worksheet order. Select more than one measurement with Ctrl or Command, or use the keyboard. Each measurement and stream is analyzed independently.'));
 const rows=section('rows',runChart?'Row inclusion':'Row inclusion and estimation');
 field(rows,'rowMode','Rows to chart','select',[['all','All rows'],['include','Include matches'],['exclude','Exclude matches']],'all');
 field(rows,'rows','Matching worksheet rows');
 field(rows,'conditionColumn','Condition column','select');
 field(rows,'conditionOperator','Condition operator','select',[['eq','Equals'],['ne','Does not equal'],['lt','Less than'],['le','At most'],['gt','Greater than'],['ge','At least']],'eq');
 field(rows,'conditionValue','Condition value');
 field(rows,'leaveGaps','Leave gaps for excluded rows','checkbox');
 field(rows,'estimateMode','Rows to estimate limits','select',[['all','All eligible observations'],['include','Use only these rows'],['omit','Omit these rows']],'all');
 field(rows,'estimateRows',subgroupChart?'Baseline subgroup numbers':'Baseline worksheet rows');
 rows.append(node('p','Enter row numbers or ranges such as 3 12:15. If a row list and a condition are both set, either can match. Estimation-only omissions keep observations visible.'));
 const estimate=section('estimate',defectChart?'Historical parameters':subgroupChart?'Sigma estimation and historical parameters':'Moving range and historical parameters');
 estimate.hidden=runChart;
 if(subgroupChart){
  const initial=sChart?['sbar','Sbar (subgroup standard deviations)']:['rbar','Rbar (subgroup ranges)'];
  field(estimate,'estimator','Sigma estimator','select',[initial,['pooled','Pooled standard deviation']],initial[0]);
  field(estimate,'unbias',sChart?'Use unbiasing constants':'Use unbiasing constant for pooled sigma','checkbox',[],true);
 }else if(!defectChart){
  field(estimate,'method','Sigma estimator','select',[['average','Average moving range'],['median','Median moving range']],'average');
  const span=field(estimate,'span','Moving range length','number',[],2);
  Object.assign(span,{min:2,max:100,step:1});
  field(estimate,'nelson','Use Nelson estimate','checkbox');
 }
 const historicalMean=field(estimate,'mean',proportion?'Historical defective proportion (0–1)':rate?'Historical defect rate':medianChart?'Historical median':'Historical mean','number');
 if(rate)historicalMean.step='any';
 if(proportion)Object.assign(historicalMean,{min:0,max:1});
 if(defectChart)field(estimate,'historicalMeanColumnId',proportion?'Historical proportions from a worksheet column (optional)':
  'Historical means from a worksheet column (optional)','select');
 else field(estimate,'sigma','Historical sigma','number');
 const stageTable=rate?createUChartStageSettings(document,estimate,()=>void previewStages(),{name,proportion}):null;
 if(!rate){
  field(estimate,'stageHistorical',defectChart?'Historical stage overrides (stage | mean | start row)':
   medianChart?'Historical stage overrides (stage | median | sigma | start row)':'Historical stage overrides (stage | mean | sigma | start row)','textarea');
  stageDatePicker(estimate,'stageHistoricalDate','Historical override stage date or time','stageHistorical',' | ');
  estimate.append(node('p','Enter one override per line. Use the stage label and its Start row from the stage report to target one occurrence. Leave the row blank to apply it to that label across stages. Blank parameters use the chart defaults.'));
 }
 if(defectChart)estimate.append(node('p',rate?
  'A historical rates column uses one cell per stage, starting at the first worksheet row. Leave a cell blank to estimate that stage.':
  'A historical means column uses one value per stage, starting at the first worksheet row. Enter manual values or select a column.'));
 if(!defectChart){
 const transform=section('transform','Box-Cox transformation');
 transform.hidden=medianChart||runChart;
 field(transform,'boxCox','Box-Cox method','select',[['off','Off'],['manual','Manual lambda'],['auto','Choose lambda'],['auto-stage','Choose lambda for each stage']],'off');
 field(transform,'lambda','Lambda','number',[],.5);
 field(transform,'roundLambda','Round automatic lambda','checkbox',[],true);
 const intervalDescription=sChart?'the estimated 95% λ interval':subgroupChart?'the 95% λ interval':'the approximate 95% interval';
 transform.append(node('p','Automatic rounding checks common values against '+intervalDescription+
  ' shown in the stage report. Add the starting worksheet row to override one occurrence of a repeated stage.'));
 field(transform,'stageLambda','Stage lambdas (stage | lambda | start row)','textarea');
 stageDatePicker(transform,'stageLambdaDate','Box-Cox override stage date or time','stageLambda',' | ');
 }
 const limits=section('limits','Control limits and display bounds');
 limits.hidden=runChart;
 if(!defectChart){
 field(limits,'extended','Extended limits','select',[['off','Standard Shewhart limits'],['between-within','Between/Within standard deviation'],['min-max','Min/Max mean']],'off');
 field(limits,'alphaWithin','Within false-alarm probability','number',[],IMR_EXTENDED_DEFAULTS.alphaWithin);
 field(limits,'alphaBetween','Between false-alarm probability','number',[],IMR_EXTENDED_DEFAULTS.alphaBetween);
 field(limits,'extremeCount','Number of extreme subgroup means','number',[],IMR_EXTENDED_DEFAULTS.extremeCount);
 }
 field(limits,'sigmaGuides','Additional sigma guides');
 if(subgroupChart){
  const limitsSize=field(limits,'limitsSize','Assumed subgroup size for straight limits (blank for actual sizes)','number');
  Object.assign(limitsSize,{min:2,max:sChart?500000:medianChart?10:100,step:1});
  limits.append(node('p','An assumed subgroup size changes the calculated limits and can change signals.'));
 }
 if(rate){
  const size=field(limits,'limitsSize','Assumed subgroup size for straight limits (optional)','number');
  size.step=proportion?1:'any';
  if(proportion)size.min=1;
  limits.append(node('p',countScale?'An assumed size changes the center line and limits. Plotted counts stay the same.':'An assumed size changes the control limits. Plotted rates use the actual subgroup sizes.'));
 }
 const meanTitle=defectChart?name:subgroupChart?subgroupLocationName(kind):'Individuals',rangeTitle=sChart?'S':subgroupChart?'Range':'Moving Range';
 for(const [key,label] of [['i',meanTitle],...(!defectChart?[['mr',rangeTitle]]:[])]){
  const lower=field(limits,key+'Lower',label+' lower display bound','number');
  const upper=field(limits,key+'Upper',label+' upper display bound','number');
  if(proportion)for(const bound of [lower,upper])Object.assign(bound,{min:0,...(!countScale?{max:1}:{}),step:'any'});
 }
 limits.append(node('p','Additional guides and displayed bounds leave the special-cause tests unchanged.'));
 if(proportion)limits.append(node('p',countScale?'Enter display bounds in defective-count units.':'Enter display bounds as proportions from 0 to 1.'));
 const ruleFields={};
 for(const [prefix,title,count] of [['individual',meanTitle+' rules',defectChart?4:8],...(!defectChart?[['range',rangeTitle+' rules',4]]:[])]){
  const ruleSection=section(prefix,title);
  ruleSection.hidden=runChart;
  if(countScale)ruleSection.append(node('p','Tests 3 and 4 count successive changes in defective counts and skip missing subgroups.'));
  if(!defectChart&&prefix==='individual')ruleSection.append(node('p','Extended limits use Test 1. Tests 2–8 resume when you switch back to standard limits.'));
  ruleFields[prefix]=Array.from({length:count},(_,index)=>{
   const id=index+1,label='Test '+id+' · '+IMR_RULES[index];
   const enabled=field(ruleSection,prefix+id,label,'checkbox',[],id===1);
   const k=field(ruleSection,prefix+'K'+id,title+' test '+id+' threshold','number',[],IMR_RULE_DEFAULTS[index]);
   k.min=id===1?.01:1;k.step=id===1?'any':'1';
   if(defectChart)[k.min,k.max]=C_RULE_INTERVALS[index];
   return {id,enabled,k};
  });
  if(sChart||medianChart||defectChart)for(const [mode,label] of [['all','All tests'],['none','No tests'],['default','Restore default test']]){
   const button=node('button',label);
   button.type='button';
   button.setAttribute('aria-label',title+' · '+label);
   button.addEventListener('click',()=>{
    if(task)return;
    for(const {id,enabled,k} of ruleFields[prefix]){
     enabled.checked=mode==='all'||mode==='default'&&id===1;
     if(mode==='default')k.value=IMR_RULE_DEFAULTS[id-1];
    }
    sync();
   });
   ruleSection.append(button);
  }
 }
 const display=section('display','Display and reporting');
 if(runChart){
  const alpha=field(display,'alpha','Significance level','number',[],.05);
  Object.assign(alpha,{min:.000001,max:.999999,step:'any',required:true});
 }
 if(medianChart||runChart)field(display,'showSubgroupObservations',runChart?'Show individual measurements':'Show measurements on the Median plot','checkbox',[],runChart);
 field(display,'last',subgroupChart||defectChart?'Show last N subgroups (blank for all)':'Show last N observations (blank for all)','number');
 field(display,'allStageLabels',runChart?'Label the median of every stage':'Label limits for every stage','checkbox');
 field(display,'testReport',runChart?'Show randomness tests':'Show special-cause results','checkbox',[],true);
 const run=node('button',runChart?'Create Run Chart':'Run '+name),cancel=node('button','Cancel calculation'),status=node('p');
 run.type='submit';cancel.type='button';status.setAttribute('role','status');
 form.className='pp-capability-setup pp-imr-setup';
 form.append(run,cancel,status);root.append(form);
 let ready=false,dataset=null,editing=null,task=null;
 const values=key=>[...fields[key].selectedOptions].map(option=>option.value);
 const value=key=>fields[key]?.value??'';
 const number=key=>value(key)===''?null:fields[key].valueAsNumber;
 const list=key=>value(key).split(/\r?\n/).map(item=>item.trim()).filter(Boolean);
 function sync(){
  const busy=Boolean(task);
  const show=(key,visible)=>{
   if(!fields[key])return;
   fields[key].parentElement.hidden=!visible;
   fields[key].disabled=busy||!visible;
  };
  for(const key of Object.keys(fields))show(key,true);
  show('stageStart',Boolean(value('stageColumnId')));
  show('stageValues',Boolean(value('stageColumnId'))&&value('stageStart')==='first');
  for(const key of ['rows','conditionColumn','leaveGaps'])show(key,value('rowMode')!=='all');
  for(const key of ['conditionOperator','conditionValue'])show(key,value('rowMode')!=='all'&&Boolean(value('conditionColumn')));
  show('estimateRows',value('estimateMode')!=='all');
  if(subgroupChart){
   show('subgroupColumnId',value('layout')==='long');
   show('subgroupSize',value('layout')==='long'&&!value('subgroupColumnId'));
   show('unbias',sChart||value('estimator')==='pooled');
  }else if(!defectChart)show('nelson',value('method')==='average');
  if(rate){
   show('exposureColumnId',value('exposureMode')==='column');
   show('exposureSize',value('exposureMode')==='constant');
  }
  show('stageHistorical',Boolean(value('stageColumnId')));
  if(defectChart){
   show('mean',!value('historicalMeanColumnId'));
   show('stageHistorical',!value('historicalMeanColumnId')&&Boolean(value('stageColumnId')));
  }
  stageTable?.state(Boolean(value('stageColumnId')),Boolean(value('historicalMeanColumnId')),busy);
  show('extended',!medianChart&&!runChart);
  if(runChart)for(const key of ['estimateMode','estimateRows'])show(key,false);
  show('lambda',value('boxCox')==='manual');
  show('roundLambda',value('boxCox').startsWith('auto'));
  show('stageLambda',Boolean(value('stageColumnId'))&&value('boxCox')!=='off');
  show('alphaWithin',value('extended')!=='off');
  show('alphaBetween',value('extended')==='between-within');
  show('extremeCount',value('extended')==='min-max');
  for(const [prefix,controls] of Object.entries(ruleFields))for(const {id,enabled,k} of controls){
   const available=defectChart||prefix!=='individual'||id===1||value('extended')==='off';
   enabled.disabled=busy||!available;k.disabled=busy||!available||!enabled.checked;
  }
  const stageType=dataset?.columns.find(column=>column.id===value('stageColumnId'))?.type;
  for(const {key,input,add,target,row} of datePickers){
   const type=stageType==='datetime'?'datetime-local':'date';
   if(input.getAttribute('type')!==type){input.type=type;input.value='';}
   if(type==='datetime-local')input.step='0.001';
   input.title=type==='datetime-local'?'Enter the worksheet timestamp in UTC.':'Choose a worksheet date.';
   input.placeholder=type==='datetime-local'?'YYYY-MM-DDThh:mm:ss':'YYYY-MM-DD';
   const visible=['date','datetime'].includes(stageType)&&!fields[target].parentElement.hidden;
   row.hidden=!visible;show(key,visible);
   add.disabled=input.disabled||!input.value;
  }
  run.disabled=!ready||busy||values('measurements').length<(subgroupChart&&value('layout')==='wide'?2:1);
  cancel.hidden=!busy;
 }
 function adopt(next){
  if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
  task?.abort();task=null;dataset=next;
  stageTable?.invalidate();
  const columns=next?.columns??[],measurements=values('measurements');
  fields.measurements.replaceChildren(...columns.filter(isScatterMeasurement)
   .map(({id,name})=>new Option(name,id,false,measurements.includes(id))));
  for(const key of ['groupColumnId','stageColumnId','stamp0','stamp1','stamp2','conditionColumn',...(subgroupChart?['subgroupColumnId']:[]),
   ...(defectChart?['exposureColumnId','historicalMeanColumnId']:[])]){
   const prior=value(key);
   const available=defectChart&&['exposureColumnId','historicalMeanColumnId'].includes(key)?columns.filter(isScatterMeasurement):columns;
   fields[key].replaceChildren(new Option('None',''),...available.map(({name,id})=>new Option(name,id)));
   fields[key].value=columns.some(column=>column.id===prior)?prior:'';
  }
  sync();
 }
 const pair=(key)=>({lower:number(key+'Lower'),upper:number(key+'Upper')});
 const stageNumber=text=>text==null||text===''?null:Number(text);
 const stageParts=(line,max)=>{
  const parts=line.split('|').map(part=>part.trim());
  if(parts.length>max)throw new Error('Enter one stage override per line using the column order shown in the field label.');
  return parts;
 };
 const rules=key=>ruleFields[key].filter(({enabled})=>enabled.checked)
  .map(({id,k})=>({id,k:k.valueAsNumber}));
 function optionsFromForm(preview=false){
  const historicalColumn=value('historicalMeanColumnId')||null;
  const stageHistory=historicalColumn||preview?[]:stageTable?
   (value('stageColumnId')?stageTable.options():[]):list('stageHistorical').map(line=>{
   const parts=stageParts(line,defectChart?3:4);
   return {stage:parts[0],mean:stageNumber(parts[1]),
    ...(!defectChart?{sigma:stageNumber(parts[2])}:{}),startRow:stageNumber(parts[defectChart?2:3])};
  });
  return normalize({
   measurements:values('measurements'),groupColumnId:value('groupColumnId')||null,stageColumnId:value('stageColumnId')||null,
   stageStart:value('stageStart'),stageValues:list('stageValues'),stampColumnIds:['stamp0','stamp1','stamp2'].map(value).filter(Boolean),
   rowMode:value('rowMode'),rows:value('rows'),leaveGaps:fields.leaveGaps.checked,
   condition:value('conditionColumn')?{columnId:value('conditionColumn'),operator:value('conditionOperator'),value:value('conditionValue')}:null,
   estimateMode:value('estimateMode'),estimateRows:value('estimateRows'),
   ...(defectChart?{exposureColumnId:rate&&value('exposureMode')==='constant'?null:value('exposureColumnId')||null,
    historicalMeanColumnId:historicalColumn,...(rate?{exposureSize:value('exposureMode')==='constant'?number('exposureSize'):null,limitsSize:number('limitsSize')}:{})}:
    subgroupChart?{layout:value('layout'),subgroupColumnId:value('subgroupColumnId')||null,
    subgroupSize:number('subgroupSize'),limitsSize:number('limitsSize'),estimator:value('estimator'),unbias:fields.unbias.checked}:
    {span:number('span'),method:value('method'),nelson:fields.nelson.checked&&value('method')==='average'}),
   historical:historicalColumn?{}:{mean:number('mean'),...(!defectChart?{sigma:number('sigma')}:{})},
   stageHistorical:stageHistory,
   ...(!defectChart?{
   boxCox:value('boxCox'),lambda:number('lambda'),roundLambda:fields.roundLambda.checked,
   stageLambda:list('stageLambda').map(line=>{
    const [stage,lambda,startRow]=stageParts(line,3);
    return {stage,lambda:stageNumber(lambda),startRow:stageNumber(startRow)};
   }),
   extended:value('extended'),alphaWithin:number('alphaWithin'),alphaBetween:number('alphaBetween'),extremeCount:number('extremeCount'),
   rangeBounds:pair('mr'),rangeRules:rules('range'),
   }:{}),
   sigmaGuides:value('sigmaGuides').split(/[\s,]+/).filter(Boolean).map(Number),individualBounds:pair('i'),
   individualRules:rules('individual'),last:number('last'),
   allStageLabels:fields.allStageLabels.checked,testReport:fields.testReport.checked,
   ...((medianChart||runChart)?{showSubgroupObservations:fields.showSubgroupObservations.checked}:{}),
   ...(runChart?{statistic:value('statistic'),alpha:number('alpha')}:{}),
  },values('measurements')[0]);
 }
 function restore(options){
  const set=(key,entry)=>{if(fields[key])fields[key].value=entry??'';};
  for(const key of ['groupColumnId','stageColumnId','stageStart','rowMode','rows','estimateMode','estimateRows',
   'boxCox','lambda','extended','alphaWithin','alphaBetween','extremeCount','last','alpha','statistic',
   ...(defectChart?['exposureColumnId','historicalMeanColumnId']:subgroupChart?['layout','subgroupColumnId','subgroupSize','limitsSize','estimator']:['span','method'])])set(key,options[key]);
  if(rate){
   set('exposureMode',options.exposureColumnId?'column':'constant');
   set('exposureSize',options.exposureSize);
   set('limitsSize',options.limitsSize);
  }
  for(const key of ['leaveGaps','allStageLabels','testReport','roundLambda','showSubgroupObservations',subgroupChart?'unbias':'nelson'])
   if(fields[key])fields[key].checked=options[key];
  const selected=new Set(options.measurements);
  for(const option of fields.measurements.options)option.selected=selected.has(option.value);
  for(let i=0;i<3;i++)set('stamp'+i,options.stampColumnIds[i]);
  set('stageValues',options.stageValues.join('\n'));
  set('mean',options.historical.mean);set('sigma',options.historical.sigma);
  const overrides=(entries,fields)=>entries.map(item=>[...fields,...(item.startRow===undefined?[]:['startRow'])]
   .map(key=>item[key]).join(' | ')).join('\n');
  if(stageTable)stageTable.replace(options.stageHistorical);
  else set('stageHistorical',overrides(options.stageHistorical,defectChart?['stage','mean']:['stage','mean','sigma']));
  if(!defectChart)set('stageLambda',overrides(options.stageLambda,['stage','lambda']));
  set('conditionColumn',options.condition?.columnId);set('conditionOperator',options.condition?.operator??'eq');
  set('conditionValue',options.condition?.value);set('sigmaGuides',options.sigmaGuides.join(' '));
  for(const [key,bounds] of [['i',options.individualBounds],['mr',options.rangeBounds]]){
   set(key+'Lower',bounds?.lower);set(key+'Upper',bounds?.upper);
  }
  for(const [key,saved] of [['individual',options.individualRules],['range',options.rangeRules]])
   for(const {id,enabled,k} of ruleFields[key]??[]){
    const rule=saved.find(item=>item.id===id);
    enabled.checked=Boolean(rule);k.value=rule?.k??IMR_RULE_DEFAULTS[id-1];
   }
 }
 async function previewStages(){
  if(!ready||!dataset||task||!value('stageColumnId'))return;
  try{
   const options=optionsFromForm(true),controller=new AbortController();
   const {id,version,schemaVersion}=dataset;
   task=controller;sync();status.textContent='Finding stage boundaries…';
   try{
    const data=await api.statisticalComputation({schemaVersion:1,method:kind,methodVersion:1,
     source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:options.measurements[0]},
     options,selection:editing?.request.selection??null},{signal:controller.signal});
    if(task!==controller)return;
    stageTable.load(data.result.panels);
    status.textContent=data.result.panels.length?'Stage settings loaded.':'No stages match the selected worksheet rows.';
   }catch(error){if(task===controller)status.textContent=error.message;}
   finally{if(task===controller){task=null;sync();}}
  }catch(error){status.textContent=error.message;}
 }
 const stop=()=>{task?.abort();task=null;sync();};
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';});
 const stagePreviewFields=new Set(['measurements','groupColumnId','stageColumnId','stageStart','stageValues','rowMode','rows',
  'conditionColumn','conditionOperator','conditionValue','leaveGaps','historicalMeanColumnId','exposureMode','exposureColumnId',
  'exposureSize','estimateMode','estimateRows'].map(key=>fields[key]));
 form.addEventListener('change',event=>{
  if(stagePreviewFields.has(event.target))stageTable?.invalidate();
  sync();
 });
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(run.disabled)return;
  try{
   const options=optionsFromForm(),controller=new AbortController(),edit=editing;
   const {id,version,schemaVersion}=dataset;
   task=controller;sync();status.textContent='Calculating control limits and signals…';
   try{
    const data=await api.statisticalComputation({schemaVersion:1,method:kind,methodVersion:1,
     source:{datasetId:id,version,datasetSchemaVersion:schemaVersion,columnId:options.measurements[0]},
     options,selection:edit?.request.selection??null},{signal:controller.signal});
    if(task!==controller)return;
    if(proportion)for(const panel of data.result.panels)for(const stage of panel.stages){
     const error=pChartDisplayBoundError(stage,options.individualBounds,countScale);
     if(error)throw new Error(error+' for '+panel.measurement+(panel.group?' · '+panel.group:'')+
      ' · '+stage.label+' (worksheet row '+stage.startRow+'). Adjust the display bounds.');
    }
    status.textContent=onResult(data.request,data,(name+' · '+(data.result.panels[0]?.measurement??dataset.name)).slice(0,120),edit?.id)?
     name+' opened in Results.':'The workspace could not add this result.';
   }catch(error){if(task===controller)status.textContent=error.message;}
   finally{if(task===controller){task=null;sync();}}
  }catch(error){status.textContent=error.message;}
 });
 return {
  adopt,
  open(source,request,id){
   stop();adopt(source??null);
   editing=request?{request,id}:null;
   form.reset();
   stageTable?.replace([]);
   for(const key of ['groupColumnId','stageColumnId','stamp0','stamp1','stamp2','conditionColumn',...(subgroupChart?['subgroupColumnId']:[]),
    ...(defectChart?['exposureColumnId','historicalMeanColumnId']:[])])fields[key].value='';
   for(const [index,option] of [...fields.measurements.options].entries())option.selected=index===0;
   if(request)restore(request.options);
   run.textContent=(request?'Update ':runChart?'Create ':'Run ')+name;status.textContent='';sync();
   if(rate&&request?.options.stageColumnId)void previewStages();
  },
  willSelect:stop,
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
 };
}
