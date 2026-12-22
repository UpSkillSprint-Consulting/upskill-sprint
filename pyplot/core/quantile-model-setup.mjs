import {isScatterCategory,isScatterDate,isScatterMeasurement} from './scatter-design.mjs';
import {DEFAULT_REGRESSION_QUANTILES,parseRegressionQuantiles} from './quantile-regression.mjs';
import {MULTIVARIABLE_QUANTILE_METHOD,QUANTILE_MODEL,QUANTILE_MODEL_NAME,normalizeQuantileModelOptions} from './quantile-model-design.mjs';
import {QUANTILE_PAIRS_PERCENTILE,QUANTILE_BOOTSTRAP_DEFAULTS} from './quantile-bootstrap.mjs';
import {QUANTILE_VALIDATION_LABELS} from './quantile-holdout.mjs';

const validationFields={
 explicit:['testRows'],random:['testFraction','seed'],group:['columnId','testGroups'],
 time:['columnId','cutoff','gap'],kfold:['folds','repeats','seed'],'group-kfold':['columnId','folds','seed'],
 rolling:['columnId','folds','gap'],
};

export function createQuantileModelSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+QUANTILE_MODEL),Option=document.defaultView.Option;
 const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const form=el('form'),status=el('p');
 status.setAttribute('role','status');
 const group=(parent,title)=>{const box=el('fieldset');box.append(el('legend',title));parent.append(box);return box;};
 function field(parent,label,type,choices){
  const wrapper=el('label',label+' '),input=el(choices?'select':'input');
  wrapper.className='pp-field';
  input.setAttribute('aria-label',label);
  if(choices)input.append(...choices.map(([value,title])=>new Option(title,value)));
  else input.type=type;
  wrapper.append(input);parent.append(wrapper);return input;
 }
 const data=group(form,'Worksheet roles');
 const response=field(data,'Response','',[]),roles=el('div');
 data.append(roles);
 const scenarioHint=el('p','Changing predictor roles clears the saved scenario grid.');
 data.append(scenarioHint);
 const model=group(form,'Model terms');
 const intercept=field(model,'Include intercept','checkbox');
 const quantiles=field(model,'Quantiles','text');
 quantiles.maxLength=300;
 const terms=el('div');model.append(terms);
 const interactions=group(form,'Interactions');
 const pairs=el('div'),add=el('button','Add interaction');
 add.type='button';
 interactions.append(pairs,add);
 const inference=group(form,'Coefficient inference');
 const inferenceControls=el('div');
 const method=field(inference,'Inference method','',[['none','None'],[QUANTILE_PAIRS_PERCENTILE,'Paired bootstrap (percentile)']]);
 inference.append(inferenceControls);
 const confidence=field(inferenceControls,'Confidence level','',[[.9,'90%'],[.95,'95%'],[.99,'99%']]);
 const scope=field(inferenceControls,'Interval scope','',[
  ['pointwise','Pointwise per coefficient'],['bonferroni','Bonferroni across all terms and quantiles'],
 ]);
 const draws=field(inferenceControls,'Resamples','number');
 const seed=field(inferenceControls,'Bootstrap seed','number');
 draws.min=199;draws.max=3999;seed.min=0;seed.max=0xffffffff;
 inferenceControls.append(el('p','For independent worksheet rows. Rank-deficient or unsuccessful resamples are counted and can make intervals unavailable.'));
 const validation=group(form,'Model validation');
 const validationMethod=field(validation,'Validation method','',[['none','None (in-sample)'],...Object.entries(QUANTILE_VALIDATION_LABELS)]);
 const validationInputs={
  testRows:field(validation,'Test worksheet rows','text'),
  testFraction:field(validation,'Test percentage','number'),
  seed:field(validation,'Validation seed','number'),
  folds:field(validation,'Folds','number'),
  repeats:field(validation,'Repeats','number'),
  columnId:field(validation,'Validation column','',[]),
  testGroups:field(validation,'Test groups','text'),
  cutoff:field(validation,'Order cutoff','text'),
  gap:field(validation,'Order gap','number'),
 };
 validationInputs.testRows.placeholder='Example: 4, 8, 12';
 validationInputs.testGroups.placeholder='Separate groups with commas';
 validationInputs.gap.min=0;validationInputs.gap.step='any';
 validationInputs.testFraction.min=1;validationInputs.testFraction.max=99;
 validationInputs.seed.min=0;validationInputs.seed.max=0xffffffff;
 validationInputs.folds.min=2;validationInputs.folds.max=10;
 validationInputs.repeats.min=1;validationInputs.repeats.max=3;
 const validationHint=el('p');
 validation.append(validationHint);
 const range=group(form,'Source rows');
 const first=field(range,'First worksheet row','number'),last=field(range,'Last worksheet row','number');
 first.min=last.min=1;
 first.placeholder=last.placeholder='All rows';
 const run=el('button','Fit Quantile Regression'),cancel=el('button','Cancel calculation');
 run.type='submit';cancel.type='button';cancel.hidden=true;
 form.append(run,cancel,status);
 root.append(form);
 let ready=false,dataset,editing,task,roleRows=[],pairRows=[],nextPair=1;
 const selected=()=>roleRows.filter(({role})=>role.value);
 const choices=()=>[['','Choose predictor'],...selected().map(({column})=>[column.id,column.name])];
 const fillPair=(control,value)=>{control.replaceChildren(...choices().map(([id,name])=>new Option(name,id)));control.value=value;};
 function syncValidation(busy,preferredColumn=validationInputs.columnId.value){
  const kind=validationMethod.value,grouped=['group','group-kfold'].includes(kind);
  const available=(dataset?.columns??[]).filter(column=>grouped?isScatterCategory(column):
   isScatterMeasurement(column)||isScatterDate(column));
  validationInputs.columnId.replaceChildren(new Option('Choose column',''),...available.map(({id,name})=>new Option(name,id)));
  validationInputs.columnId.value=available.some(({id})=>id===preferredColumn)?preferredColumn:'';
  for(const [key,input] of Object.entries(validationInputs)){
   const show=validationFields[kind]?.includes(key);
   input.parentElement.hidden=!show;input.disabled=!show||!dataset||busy;
   input.required=Boolean(show);
  }
  const column=available.find(item=>item.id===validationInputs.columnId.value);
  validationInputs.cutoff.type=column?.type==='date'?'date':column?.type==='datetime'?'datetime-local':'number';
  validationInputs.cutoff.step='any';
  validationHint.textContent=['time','rolling'].includes(kind)?
   'Training rows precede test rows. The gap uses column units, days for dates or milliseconds for date and time.':
   kind==='kfold'||kind==='random'?'Choose grouped or ordered validation for repeated subjects or time-dependent data.':'';
 }
 function readValidation(){
  const kind=validationMethod.value;
  if(kind==='none')return {};
  const column=dataset.columns.find(({id})=>id===validationInputs.columnId.value);
  const list=key=>validationInputs[key].value.split(',').map(value=>value.trim());
  const values={};
  for(const key of validationFields[kind]){
   const input=validationInputs[key];
   if(key==='testRows')values[key]=list(key).map(Number);
   else if(key==='testGroups')values[key]=list(key).map(value=>{
    if(column?.type==='boolean')return value.toLowerCase()==='true'?true:value.toLowerCase()==='false'?false:null;
    return ['number','integer'].includes(column?.type)&&value?Number(value):value;
   });
   else if(key==='columnId')values[key]=input.value;
   else if(key==='testFraction')values[key]=input.valueAsNumber/100;
   else if(key==='cutoff'&&column?.type==='date')values[key]=input.valueAsNumber/86400000;
   else if(key==='cutoff'&&column?.type==='datetime')values[key]=Date.parse(input.value+'Z');
   else values[key]=input.valueAsNumber;
  }
  return {validation:{kind,...values}};
 }
 function loadValidation(saved){
  validationMethod.value=saved?.kind??'none';
  syncValidation(false,saved?.columnId??'');
  const defaults={testFraction:.25,seed:5489,folds:5,repeats:1,gap:0,cutoff:'',testRows:[],testGroups:[]};
  for(const [key,value] of Object.entries({...defaults,...saved})){
   if(key==='kind'||key==='columnId')continue;
   const input=validationInputs[key];
   if(key==='cutoff'&&typeof value==='number'&&['date','datetime-local'].includes(input.type)){
    const date=new Date(value*(input.type==='date'?86400000:1));
    input.value=Number.isFinite(date.getTime())?date.toISOString().slice(0,input.type==='date'?10:23):'';
   }else input.value=key==='testFraction'?Math.round(value*100):Array.isArray(value)?value.join(', '):value;
  }
 }
 function sync(){
  const busy=Boolean(task);
  for(const row of roleRows){
   const own=row.column.id===response.value;
   if(own)row.role.value='';
   row.role.disabled=busy||own;
   row.panel.hidden=!row.role.value;
   for(const [key,input] of Object.entries(row.fields)){
    const show=row.role.value&&(key==='reference'?row.role.value==='factor':row.role.value==='numeric');
    input.parentElement.hidden=!show;input.disabled=busy||!show;
   }
  }
  for(const {controls,remove} of pairRows){
   for(const control of controls){
    fillPair(control,control.value);
    control.disabled=busy;
   }
   remove.disabled=busy;
  }
  for(const input of [response,first,last,quantiles,intercept,method,validationMethod])input.disabled=busy||!dataset;
  inferenceControls.hidden=method.value==='none';
  for(const input of [confidence,scope,draws,seed])input.disabled=busy||!dataset||inferenceControls.hidden;
  syncValidation(busy);
  add.disabled=busy||selected().length<2||pairRows.length>=16;
  run.disabled=!ready||!dataset||busy||!response.value||!selected().length;
  cancel.hidden=!busy;
 }
 function addPair(values=[]){
  const row=el('div'),index=nextPair++;
  const controls=['first','second'].map((label,i)=>{
   const input=field(row,'Interaction '+index+' '+label+' predictor','',[]);
   fillPair(input,values[i]??'');return input;
  });
  const remove=el('button','Remove interaction '+index);
  remove.type='button';row.append(remove);pairs.append(row);
  const entry={controls,remove};pairRows.push(entry);
  remove.addEventListener('click',()=>{pairRows=pairRows.filter(item=>item!==entry);row.remove();sync();add.focus();});
 }
 function stop(){task?.abort();task=null;sync();}
 function load(request){
  const options=request?.options;
  scenarioHint.hidden=!options?.scenarios;
  const columns=dataset?.columns??[];
  const numeric=columns.filter(isScatterMeasurement);
  response.replaceChildren(new Option('Choose response',''),...numeric.map(({id,name})=>new Option(name,id)));
  response.value=request?.source.columnId??'';
  roles.replaceChildren();terms.replaceChildren();pairs.replaceChildren();pairRows=[];nextPair=1;
  roleRows=columns.filter(column=>isScatterMeasurement(column)||isScatterCategory(column)).map(column=>{
   const {id,name}=column;
   const role=field(roles,name+' role','',[
    ['','Unused'],...(isScatterMeasurement(column)?[['numeric','Numeric predictor']]:[]),
    ...(isScatterCategory(column)?[['factor','Categorical predictor']]:[]),
   ]);
   role.value=options?.numeric.includes(id)?'numeric':options?.factors.includes(id)?'factor':'';
   const panel=group(terms,name);
   const fields={
    transform:field(panel,name+' transformation','',[['identity','Identity'],['log','Natural log'],['sqrt','Square root']]),
    standardize:field(panel,'Standardize '+name,'checkbox'),
    degree:field(panel,name+' polynomial degree','',[[1,'1'],[2,'2'],[3,'3']]),
    reference:field(panel,name+' reference level','text'),
   };
   const setting=options?.terms.continuous[id];
   fields.transform.value=setting?.transform??'identity';fields.standardize.checked=setting?.standardize??false;
   fields.degree.value=setting?.degree??1;fields.reference.value=options?.terms.categorical[id]??'';
   fields.reference.placeholder='First observed level';
   return {column,role,panel,fields};
  });
  intercept.checked=options?.terms.intercept??true;
  quantiles.value=(options?.quantiles??DEFAULT_REGRESSION_QUANTILES).join(', ');
  const savedInference=options?.inference??QUANTILE_BOOTSTRAP_DEFAULTS;
  method.value=options?.inference?.method??'none';
  confidence.value=savedInference.confidence;scope.value=savedInference.scope;
  draws.value=savedInference.draws;seed.value=savedInference.seed;
  loadValidation(options?.validation);
  first.value=request?.selection?request.selection.start+1:'';
  last.value=request?.selection?.end??'';
  for(const pair of options?.terms.interactions??[])addPair(pair);
  status.textContent='';
  run.textContent=request?'Update Quantile Regression':'Fit Quantile Regression';
  sync();
 }
 const adopt=source=>{
  if(dataset?.id===source?.id&&dataset?.version===source?.version)return;
  stop();dataset=source;editing=null;load();
 };
 add.addEventListener('click',()=>{addPair();sync();pairRows.at(-1).controls[0].focus();});
 form.addEventListener('change',event=>{
  if([response,method,validationMethod,validationInputs.columnId].includes(event.target)||
     roleRows.some(row=>row.role===event.target))sync();
 });
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(run.disabled)return;
  const source=dataset,edit=editing;
  try{
   const active=selected(),numeric=active.filter(row=>row.role.value==='numeric'),factors=active.filter(row=>row.role.value==='factor');
   const continuous=Object.fromEntries(numeric.map(({column,fields})=>[column.id,{
    transform:fields.transform.value,standardize:fields.standardize.checked,degree:Number(fields.degree.value),
   }]));
   const categorical=Object.fromEntries(factors.filter(row=>row.fields.reference.value!=='').map(({column,fields})=>{
    const value=fields.reference.value;
    return [column.id,column.type==='boolean'?value==='true'?true:value==='false'?false:value:
     ['number','integer'].includes(column.type)?Number(value):value];
   }));
   const inferenceOptions=method.value==='none'?{}:{inference:{
    method:method.value,confidence:Number(confidence.value),scope:scope.value,draws:draws.valueAsNumber,seed:seed.valueAsNumber,
   }};
   const numbers=numeric.map(row=>row.column.id),categories=factors.map(row=>row.column.id);
   const previous=edit?.request.options;
   const sameRoles=(current,old)=>current.length===old.length&&current.every(id=>old.includes(id));
   const scenarios=previous?.scenarios&&sameRoles(numbers,previous.numeric)&&sameRoles(categories,previous.factors)?
    {scenarios:previous.scenarios}:{};
   const options=normalizeQuantileModelOptions({numeric:numbers,factors:categories,
    quantiles:parseRegressionQuantiles(quantiles.value).quantiles,terms:{intercept:intercept.checked,continuous,categorical,
     interactions:pairRows.map(row=>row.controls.map(control=>control.value))},...inferenceOptions,...readValidation(),...scenarios},response.value);
   const selection=first.value||last.value?{start:first.value?first.valueAsNumber-1:0,end:last.value?last.valueAsNumber:source.rowCount}:null;
   if(selection&&(!Number.isInteger(selection.start)||!Number.isInteger(selection.end)||
      selection.start<0||selection.end<=selection.start||selection.end>source.rowCount))
    throw new Error('Enter an inclusive worksheet row range within the selected source.');
   const controller=new AbortController();
   task=controller;sync();status.textContent='Fitting conditional quantiles…';
   try{
    const result=await api.statisticalComputation({schemaVersion:1,method:MULTIVARIABLE_QUANTILE_METHOD,methodVersion:1,
     source:{datasetId:source.id,version:source.version,datasetSchemaVersion:source.schemaVersion,columnId:response.value},
     selection,options},{signal:controller.signal,onProgress:options.inference||options.validation?(completed,total)=>{
      if(task===controller&&(!options.inference||completed===total||completed%20===0))
       status.textContent=(options.inference?'Bootstrap resamples ':'Validation folds ')+completed+' of '+total+'…';
     }:undefined});
    if(task!==controller)return;
    const title=(QUANTILE_MODEL_NAME+' · '+result.result.columns[result.request.source.columnId]).slice(0,120);
    status.textContent=onResult(result.request,result,title,edit?.id)?
     'Quantile Regression opened in Results.':'The workspace could not add this result.';
   }catch(error){if(task===controller)status.textContent=error.message;}
   finally{if(task===controller){task=null;sync();}}
  }catch(error){status.textContent=error.message;}
 });
 return {adopt,open(source,request,id){stop();dataset=source;editing=request?{id,request}:null;load(request);},
  willSelect(){stop();},show(state){ready=state==='ready';root.hidden=!ready;if(!ready)adopt(null);sync();}};
}
