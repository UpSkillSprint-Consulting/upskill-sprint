import {computeScatter,fillScatterColumns,measurementColumns,horizontalMeasurements,normalizeScatterRequest,scatterPlotName,scatterRequest} from './scatterplot.mjs';
import {FUSION_TYPE} from './scatter-fusion.mjs';
import {createFusionControls} from './scatter-fusion-controls.mjs';
import {isScatterCategory} from './scatter-design.mjs';
import {createScatterMarginalsView} from './scatter-marginals-view.mjs';
import {createApplicationIcon} from './application-icons.mjs';
import {PLOT_COMMANDS} from './application-commands.mjs';
import {REGRESSION_INTERVALS,SCATTER_FIT_INTERVALS} from './scatter-fit-intervals.mjs';
import {DEFAULT_REGRESSION_QUANTILES,parseRegressionQuantiles} from './quantile-regression.mjs';

const QUANTILE_PLOT='quantile-regression';
const isRegression=type=>type==='regression'||type==='residual360';
const numericPredictor=type=>isRegression(type)||type===QUANTILE_PLOT;

export function createScatterplotView({document,api,onResult}){
 const root=document.getElementById('pp-scatterplot'),form=root.querySelector('form');
 const x=form.elements.x,y=form.elements.y,category=form.elements.category,run=form.querySelector('[type=submit]');
 const runLabel=run.textContent;
 const cancel=form.querySelector('[type=button]'),status=root.querySelector('[role=status]');
 const heading=root.querySelector('#pp-plot-heading');
 let plotType='scatter',layers,regression,quantiles,quantileHint,fusion;
 const setups=new Map();
 if(heading){
  function field(label,key,type,options,panel){
   const wrap=document.createElement('label');
   wrap.className='pp-field';
   wrap.textContent=label+' ';
   const input=document.createElement(options?'select':'input');
   input.setAttribute('aria-label',label);
   if(options)input.append(...options.map(([value,label])=>new document.defaultView.Option(label,value)));
   else input.type=type;
   wrap.append(input);panel.append(wrap);return input;
  }
  const fit=field('Regression fit','regression','',[['','None'],['linear','Linear regression']],form);
  const scope=field('Regression scope','regressionScope','',[['all','Across all pairs'],['category','Per category']],form);
  const intervals=field('Regression intervals','regressionIntervals','',SCATTER_FIT_INTERVALS,form);
  const level=field('Interval confidence level (%)','regressionLevel','number',null,form);
  Object.assign(level,{min:80,max:99.9,step:'any',value:95,required:true});
  const equation=field('Show regression equation','regressionEquation','checkbox',null,form);
  const rSquared=field('Show R²','regressionRSquared','checkbox',null,form);
  for(const control of [fit,scope,intervals,level,equation,rSquared])form.insertBefore(control.parentElement,run);
  regression={fit,scope,intervals,level,equation,rSquared};
  quantiles=field('Quantiles','quantiles','text',null,form);
  Object.assign(quantiles,{value:DEFAULT_REGRESSION_QUANTILES.join(', '),maxLength:300});
  quantileHint=document.createElement('p');
  quantileHint.textContent='Enter decimals between 0 and 1, separated by commas or spaces. Fits use all eligible pairs, up to 10,000 rows and 70,000 row–quantile combinations.';
  form.insertBefore(quantiles.parentElement,run);
  form.insertBefore(quantileHint,run);
  layers=[1,2].map(index=>createScatterMarginalsView(document,field,category,{title:'Marginal layer '+index,prefix:'setup'+index,labelPrefix:'Layer '+index+' '}));
  for(const layer of layers){
   layer.panel.className='pp-marginal-setup-layer';
   layer.panel.open=true;
   form.insertBefore(layer.panel,run);
  }
  fusion=createFusionControls(document,field,form,'setup-fusion');
  fusion.load(false);
  form.insertBefore(fusion.panel,run);
  loadLayers('marginal');
 }
 let ready=false,dataset,task;

 function controls(){
  x.disabled=y.disabled=Boolean(task)||!dataset;
  const quantile=plotType===QUANTILE_PLOT;
  category.parentElement.hidden=quantile;
  category.disabled=x.disabled||quantile;
  if(quantiles){
   quantiles.parentElement.hidden=quantileHint.hidden=!quantile;
   quantiles.disabled=x.disabled||!quantile;
  }
  if(regression){
   const {fit,scope,intervals,level,equation,rSquared}=regression;
   const ols=isRegression(plotType);
   fit.parentElement.hidden=ols||quantile;
   fit.disabled=x.disabled||ols||quantile;
   level.parentElement.hidden=!ols||plotType==='residual360';level.disabled=x.disabled||!ols;
   scope.options[1].disabled=!category.value;
   if(!category.value)scope.value='all';
   for(const control of [scope,intervals,equation,rSquared]){
    control.parentElement.hidden=quantile||!fit.value||plotType==='residual360'&&control!==scope;
    control.disabled=x.disabled||!fit.value;
   }
  }
  for(const layer of layers??[])layer.panel.hidden=plotType==='scatter'||numericPredictor(plotType);
  run.disabled=!ready||Boolean(task)||!x.value||!y.value||x.value===y.value;
  cancel.hidden=!task;
 }
 function loadLayers(type,saved){
  const axes={top:true,right:true};
  const defaults=type===FUSION_TYPE?[{},{}]:type==='trio'?[{marginals:axes,marginalTypes:{top:'kde',right:'kde'}},
   {marginals:axes,marginalTypes:{top:'box',right:'box'}}]:[{marginals:axes,marginalTypes:{right:'box'}},{}];
  layers.forEach((layer,index)=>layer.load(true,saved?.[index]??defaults[index]));
 }
 function savedFusion(){try{return fusion.capture();}catch{return undefined;}}
 function configure(type){
  if(type!==plotType&&regression){
   const {fit,scope,intervals,level,equation,rSquared}=regression;
   setups.set(plotType,{fit:fit.value,scope:scope.value,intervals:intervals.value,equation:equation.checked,
    rSquared:rSquared.checked,level:level.value,layers:layers.map(layer=>layer.capture()),
    fusion:plotType===FUSION_TYPE?savedFusion():undefined});
   const saved=setups.get(type);
   fit.value=saved?.fit??(['trio','regression','residual360'].includes(type)?'linear':'');
   scope.value=saved?.scope??'all';
   intervals.replaceChildren(...(isRegression(type)?REGRESSION_INTERVALS:SCATTER_FIT_INTERVALS).map(([value,label])=>new document.defaultView.Option(label,value)));
   intervals.value=saved?.intervals??(['trio','regression'].includes(type)?'confidence':'');
   level.value=saved?.level??95;
   equation.checked=saved?.equation??(type==='regression');
   rSquared.checked=saved?.rSquared??(type==='regression');
   loadLayers(type,saved?.layers);
   fusion.load(type===FUSION_TYPE,saved?.fusion,dataset?measurementColumns(dataset):[]);
  }
  plotType=type;
  if(dataset)fillScatterColumns(document,x,numericPredictor(type)?measurementColumns(dataset):horizontalMeasurements(dataset),x.value);
  if(heading){
   const {label,icon}=PLOT_COMMANDS.find(plot=>plot.plotType===type);
   heading.replaceChildren(createApplicationIcon(document,icon),document.createTextNode(label));
   run.textContent=type===QUANTILE_PLOT?'Fit quantile regression':type==='residual360'?'Create Residual360':type==='regression'?'Fit simple linear regression':runLabel;
  }
  stop();
  if(dataset)form.dispatchEvent(new document.defaultView.Event('change'));
 }
 function stop(){
  task?.abort();task=null;controls();
 }
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  stop();dataset=next;
  const columns=next?measurementColumns(next):[];
  const xColumns=next?(numericPredictor(plotType)?measurementColumns(next):horizontalMeasurements(next)):[];
  fusion?.setColumns(columns);
  fillScatterColumns(document,x,xColumns,x.value);fillScatterColumns(document,y,columns,y.value);
  fillScatterColumns(document,category,next?.columns.filter(isScatterCategory)??[],category.value);
  category.options[0].textContent='None';
  category.dispatchEvent(new document.defaultView.Event('change'));
  status.textContent=!next?'Choose a worksheet with compatible X and Y columns.':!columns.length||xColumns.length<2?
   'Select a worksheet with a numeric Y and a separate numeric, date, or datetime X.':next.name+' · Source version '+next.version;
  controls();
 }
 form.addEventListener('change',()=>{
  if(x.value&&x.value===y.value)status.textContent='Choose different X and Y measurements.';
  else if(dataset)status.textContent=dataset.name+' · Source version '+dataset.version;
  controls();
 });
 cancel.addEventListener('click',()=>{stop();status.textContent='Scatterplot cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(run.disabled)return;
  const controller=new AbortController();task=controller;controls();
  status.textContent='Aligning paired observations…';
  try{
   const quantile=plotType===QUANTILE_PLOT;
   let request=scatterRequest(dataset,x.value,y.value,quantile?null:category.value);
   if(quantile)request=normalizeScatterRequest({...request,options:{quantileRegression:parseRegressionQuantiles(quantiles.value)}});
   else if(regression?.fit.value){
    const {scope,intervals,level,equation,rSquared}=regression;
    request=normalizeScatterRequest({...request,options:{...request.options,linearFit:scope.value,
     ...(intervals.value?{fitIntervals:intervals.value}:{}),
     ...(isRegression(plotType)?{regression:{level:level.valueAsNumber/100,...(plotType==='residual360'?{dashboard:plotType}:{})}}:{}),
     ...(equation.checked?{fitEquation:true}:{}),...(rSquared.checked?{fitRSquared:true}:{})}});
   }
   if((plotType===FUSION_TYPE||plotType==='marginal'||plotType==='trio')&&layers)request=normalizeScatterRequest({...request,options:{
    ...request.options,...layers[0].capture(),...(plotType===FUSION_TYPE?{fusion:fusion.capture()}:{[plotType==='trio'?'scatterTrio':'marginalPlot']:true}),
    outerMarginals:layers[1].capture()
   }});
   const data=await computeScatter(api,request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   const label=scatterPlotName(request.options);
   status.textContent=onResult(request,data)?label+' opened in Results.':'Remove a saved result before creating another plot.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;controls();}}
 });
 return {adopt,configure,willSelect(pin){if(dataset?.id!==pin.id||dataset?.version!==pin.version)stop();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){stop();adopt(null);x.value=y.value=category.value='';}
  controls();
 }};
}
