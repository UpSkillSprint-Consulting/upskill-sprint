import {CAPABILITY,CAPABILITY_NAME,CAPABILITY_ANALYSIS_DEFAULTS,CAPABILITY_STAGES,CAPABILITY_PARAMETER_LABELS,normalizeCapabilityOptions} from './capability.mjs';
import {DISTRIBUTIONS,distributionDefinition} from './distribution-fit.mjs';
import {isScatterCategory,isScatterMeasurement} from './scatter-design.mjs';

export function createCapabilitySetup({document,api,onResult}){
  const root=document.getElementById('pp-'+CAPABILITY);
  const node=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el;};
  const Option=document.defaultView.Option;
  const form=node('form'),status=node('p');
  form.className='pp-capability-setup';
  status.setAttribute('role','status');
  function field(parent,label,type,choices=[]){
    const control=node(type==='select'?'select':'input'),wrapper=node('label',label+' ');
    wrapper.className='pp-field';
    control.setAttribute('aria-label',label);
    if(type==='select')control.append(...choices.map(([value,name])=>new Option(name,value)));
    else Object.assign(control,{type,...(type==='number'?{step:'any'}:{})});
    wrapper.append(control);parent.append(wrapper);return control;
  }
  function group(title){
    const section=node('fieldset');section.append(node('legend',title));form.append(section);return section;
  }
  const input=group('Measurement and method');
  const layout=field(input,'Data layout','select',[['single','Single measurement column'],['wide','Subgroups across columns']]);
  const measurement=field(input,'Measurement','select');
  const measurements=field(input,'Subgroup measurement columns','select');
  Object.assign(measurements,{multiple:true,size:6});
  const layoutHelp=node('p');input.append(layoutHelp);
  const mode=field(input,'Analysis method','select',[['normal','Normal'],['nonnormal','Nonnormal'],['between-within','Normal Between/Within']]);
  const fit=field(input,'Distribution','select',[['auto','Auto fit'],...DISTRIBUTIONS.map(({id,label})=>[id,label])]);
  const indexMethod=field(input,'Nonnormal index method','select',[['z','Z-score'],['iso','ISO percentile']]);
  const diagnostics=field(input,'Test selected fit (bootstrap Anderson–Darling)','checkbox');
  const subgroup=field(input,'Subgroup column','select');
  const subgroupSize=field(input,'Fixed subgroup size (source rows)','number');
  Object.assign(subgroupSize,{min:2,max:10000,step:1});
  input.append(node('p','Assess process stability before interpreting capability.'));
  const parameterGroup=group('Distribution parameters');
  const parameterSource=field(parameterGroup,'Fit parameter source','select',[
    ['estimate','Estimate from sample'],['manual','Fix selected parameters'],['historical','Historical constants'],['column','Historical worksheet column'],
  ]);
  const parameterFields=Object.fromEntries(Object.entries(CAPABILITY_PARAMETER_LABELS).map(([key,label])=>
    [key,field(parameterGroup,label+' parameter','number')]));
  const historicalColumn=field(parameterGroup,'Historical parameter column','select');
  const parameterHelp=node('p');parameterGroup.append(parameterHelp);
  const specControls=parent=>Object.fromEntries([['lsl','Lower specification limit'],['usl','Upper specification limit'],['target','Target']]
    .map(([key,label])=>[key,field(parent,label,'number')]));
  const approved=specControls(group('Approved specifications'));
  const scenarioGroup=group('What-if specifications');
  const scenarioOn=field(scenarioGroup,'Compare a What-if scenario','checkbox');
  const scenario=specControls(scenarioGroup);
  const inference=group('Capability statistics and confidence intervals');
  const sigmaMultiple=field(inference,'Tolerance K × σ','number');
  Object.assign(sigmaMultiple,{min:.1,max:16,defaultValue:CAPABILITY_ANALYSIS_DEFAULTS.sigmaMultiple});
  const fittedIndexIntervals=field(inference,'Calculate fitted index confidence intervals','checkbox');
  const confidenceLevel=field(inference,'Confidence level (%)','number');
  Object.assign(confidenceLevel,{min:50,max:99.99,defaultValue:CAPABILITY_ANALYSIS_DEFAULTS.confidenceLevel});
  const confidenceSide=field(inference,'Confidence interval type','select',
    [['two-sided','Two-sided'],['lower','One-sided lower bound'],['upper','One-sided upper bound']]);
  const indexNaming=field(inference,'Capability index naming','select',[['six-sigma','Six Sigma'],['aiag-vda','AIAG/VDA']]);
  const processStage=field(inference,'Process stage','select',Object.entries(CAPABILITY_STAGES));
  const intervalHelp=node('p','Fitted intervals resample independent worksheet rows and refit the selected distribution. They use the same confidence level and direction as the defect bounds.');
  inference.append(intervalHelp,node('p','Use Graph Options to show or hide confidence intervals in the report.'));
  const comparison=group('Prior vs. Current');
  const period=field(comparison,'Period column','select');
  const prior=field(comparison,'Prior level','text'),current=field(comparison,'Current level','text');
  comparison.append(node('p','Enter the exact two values from the period column. Other levels are excluded.'));
  const run=node('button','Create Capability Analysis'),cancel=node('button','Cancel calculation');
  run.type='submit';cancel.type='button';
  form.append(run,cancel,status);root.append(form);
  let ready=false,dataset=null,editing=null,task=null;
  const choices=(control,columns,placeholder)=>{
    const previous=control.value;
    control.replaceChildren(new Option(placeholder,''),...columns.map(({name,id})=>new Option(name,id)));
    control.value=columns.some(column=>column.id===previous)?previous:'';
  };
  function sync(){
    const busy=Boolean(task),nonnormal=mode.value==='nonnormal',wide=layout.value==='wide';
    const enabled=(control,show)=>{control.disabled=busy||!show;control.parentElement.hidden=!show;};
    enabled(fit,nonnormal);enabled(indexMethod,nonnormal);enabled(diagnostics,nonnormal);
    const definition=nonnormal?distributionDefinition(fit.value):null;
    const source=definition?parameterSource.value:'estimate';
    parameterGroup.hidden=!definition;
    enabled(parameterSource,Boolean(definition));
    enabled(historicalColumn,source==='column');
    for(const [key,control] of Object.entries(parameterFields)){
      const show=['manual','historical'].includes(source)&&definition.parameters.includes(key);
      enabled(control,show);
      control.required=show&&source==='historical';
    }
    parameterHelp.textContent=source==='manual'?'Leave any parameter blank to estimate it from the sample.':
      source==='historical'?'Enter every parameter from the historical fit.':
      source==='column'?'Enter these values in the first '+definition.parameters.length+' source rows, in order: '+
        definition.parameters.map(key=>CAPABILITY_PARAMETER_LABELS[key]).join(', ')+'.':
        'Parameters are estimated using the current sample.';
    enabled(fittedIndexIntervals,nonnormal);intervalHelp.hidden=!nonnormal;
    enabled(indexNaming,nonnormal);enabled(processStage,nonnormal&&indexNaming.value==='aiag-vda');
    enabled(measurement,!wide);enabled(measurements,wide);
    layoutHelp.textContent=wide?'Select at least two numeric columns. Each worksheet row is one subgroup, and missing measurements are omitted individually.':
      'For individuals, leave subgroup fields blank. Moving ranges use consecutive source rows.';
    enabled(subgroup,!nonnormal&&!wide);enabled(subgroupSize,!nonnormal&&!wide);
    if(subgroup.value)subgroupSize.disabled=true;
    for(const control of Object.values(scenario))enabled(control,scenarioOn.checked);
    enabled(prior,Boolean(period.value));enabled(current,Boolean(period.value));
    for(const control of [layout,mode,period,scenarioOn,sigmaMultiple,confidenceLevel,confidenceSide,...Object.values(approved)])control.disabled=busy;
    cancel.hidden=!busy;run.disabled=!ready||busy||(wide?measurements.selectedOptions.length<2:!measurement.value);
  }
  function adopt(next){
    if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
    task?.abort();task=null;dataset=next;
    const numeric=next?.columns.filter(isScatterMeasurement)??[];
    choices(measurement,numeric,'Choose a measurement');
    choices(historicalColumn,numeric,'Choose a column');
    const chosen=new Set([...measurements.selectedOptions].map(option=>option.value));
    measurements.replaceChildren(...numeric.map(({name,id})=>new Option(name,id,false,chosen.has(id))));
    for(const control of [subgroup,period])choices(control,next?.columns.filter(isScatterCategory)??[],'None');
    sync();
  }
  const number=control=>control.value===''?null:control.valueAsNumber;
  const limits=controls=>Object.fromEntries(Object.entries(controls).map(([key,control])=>[key,number(control)]));
  function fitParameters(){
    if(parameterSource.disabled||parameterSource.value==='estimate')return null;
    if(parameterSource.value==='column')return {source:'column',columnId:historicalColumn.value};
    return {source:parameterSource.value,values:Object.fromEntries(Object.entries(parameterFields)
      .filter(([,control])=>!control.disabled&&control.value!=='').map(([key,control])=>[key,number(control)]))};
  }
  function level(control){
    const type=dataset.columns.find(column=>column.id===period.value)?.type;
    const value=control.value;
    if(['number','integer'].includes(type))return value.trim()?Number(value):NaN;
    if(type==='boolean')return value.toLowerCase()==='true'?true:value.toLowerCase()==='false'?false:null;
    return value;
  }
  form.addEventListener('change',sync);
  cancel.addEventListener('click',()=>{task?.abort();task=null;status.textContent='Calculation cancelled.';sync();});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(run.disabled)return;
    try{
      const [columnId,...additionalMeasurementIds]=layout.value==='wide'?
        [...measurements.selectedOptions].map(option=>option.value):[measurement.value];
      const options=normalizeCapabilityOptions({mode:mode.value,specifications:limits(approved),
        scenario:scenarioOn.checked?limits(scenario):null,subgroupColumnId:subgroup.disabled?null:subgroup.value||null,
        subgroupSize:subgroupSize.disabled?null:number(subgroupSize),periodColumnId:period.value||null,
        prior:period.value?level(prior):null,current:period.value?level(current):null,
        distribution:fit.value,indexMethod:indexMethod.value,diagnostics:diagnostics.checked&&!diagnostics.disabled,
        additionalMeasurementIds,sigmaMultiple:number(sigmaMultiple),confidenceLevel:number(confidenceLevel),
        confidenceSide:confidenceSide.value,fittedIndexIntervals:fittedIndexIntervals.checked&&!fittedIndexIntervals.disabled,
        fitParameters:fitParameters(),
        indexNaming:indexNaming.disabled?'six-sigma':indexNaming.value,processStage:processStage.value},columnId);
      const controller=new AbortController(),source=dataset,edit=editing;
      task=controller;sync();status.textContent='Calculating capability…';
      try{
        const data=await api.statisticalComputation({schemaVersion:1,method:CAPABILITY,methodVersion:1,
          source:{datasetId:source.id,version:source.version,datasetSchemaVersion:source.schemaVersion,columnId},
          options,selection:edit?.request.selection??null},{signal:controller.signal});
        if(task===controller)status.textContent=onResult(data.request,data,(CAPABILITY_NAME+' · '+data.result.measurement).slice(0,120),edit?.id)?
          'Capability Analysis opened in Results.':'The workspace could not add this result.';
      }catch(error){if(task===controller)status.textContent=error.message;}
      finally{if(task===controller){task=null;sync();}}
    }catch(error){status.textContent=error.message;}
  });
  return {
    adopt,
    open(source,request,id){
      adopt(source??null);editing=request?{request,id}:null;
      const options=request?.options;
      if(options){
        const additional=options.additionalMeasurementIds??[];
        layout.value=additional.length?'wide':'single';
        const chosen=new Set([request.source.columnId,...additional]);
        for(const option of measurements.options)option.selected=additional.length>0&&chosen.has(option.value);
        measurement.value=request.source.columnId;mode.value=options.mode;fit.value=options.distribution;
        indexMethod.value=options.indexMethod;diagnostics.checked=options.diagnostics;subgroup.value=options.subgroupColumnId??'';
        subgroupSize.value=options.subgroupSize??'';period.value=options.periodColumnId??'';
        sigmaMultiple.value=options.sigmaMultiple??CAPABILITY_ANALYSIS_DEFAULTS.sigmaMultiple;
        confidenceLevel.value=options.confidenceLevel??CAPABILITY_ANALYSIS_DEFAULTS.confidenceLevel;
        confidenceSide.value=options.confidenceSide??CAPABILITY_ANALYSIS_DEFAULTS.confidenceSide;
        fittedIndexIntervals.checked=options.fittedIndexIntervals===true;
        indexNaming.value=options.indexNaming??'six-sigma';
        processStage.value=options.processStage??'performance';
        parameterSource.value=options.fitParameters?.source??'estimate';
        historicalColumn.value=options.fitParameters?.columnId??'';
        for(const [key,control] of Object.entries(parameterFields))control.value=options.fitParameters?.values?.[key]??'';
        prior.value=options.prior??'';current.value=options.current??'';scenarioOn.checked=Boolean(options.scenario);
        for(const [controls,values] of [[approved,options.specifications],[scenario,options.scenario]])
          for(const [key,control] of Object.entries(controls))control.value=values?.[key]??'';
      }else{
        form.reset();
        if(source?.columns.filter(isScatterMeasurement).length===1)
          measurement.value=source.columns.find(isScatterMeasurement).id;
      }
      run.textContent=request?'Update Capability Analysis':'Create Capability Analysis';status.textContent='';sync();
    },
    willSelect(){task?.abort();task=null;sync();},
    show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;adopt(null);}sync();},
  };
}
