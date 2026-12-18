import {computeScatter,fillScatterColumns,measurementColumns,horizontalMeasurements,normalizeScatterRequest,scatterRequest} from './scatterplot.mjs';
import {isScatterCategory} from './scatter-design.mjs';
import {createScatterMarginalsView} from './scatter-marginals-view.mjs';
import {createApplicationIcon} from './application-icons.mjs';
import {PLOT_COMMANDS} from './application-commands.mjs';
import {SCATTER_FIT_INTERVALS} from './scatter-fit-intervals.mjs';

export function createScatterplotView({document,api,onResult}){
 const root=document.getElementById('pp-scatterplot'),form=root.querySelector('form');
 const x=form.elements.x,y=form.elements.y,category=form.elements.category,run=form.querySelector('[type=submit]');
 const cancel=form.querySelector('[type=button]'),status=root.querySelector('[role=status]');
 const heading=root.querySelector('#pp-plot-heading');
 let plotType='scatter',layers,regression;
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
  const equation=field('Show regression equation','regressionEquation','checkbox',null,form);
  const rSquared=field('Show R²','regressionRSquared','checkbox',null,form);
  for(const control of [fit,scope,intervals,equation,rSquared])form.insertBefore(control.parentElement,run);
  regression={fit,scope,intervals,equation,rSquared};
  layers=[1,2].map(index=>createScatterMarginalsView(document,field,category,{title:'Marginal layer '+index,prefix:'setup'+index,labelPrefix:'Layer '+index+' '}));
  for(const layer of layers){
   layer.panel.className='pp-marginal-setup-layer';
   layer.panel.open=true;
   form.insertBefore(layer.panel,run);
  }
  layers[0].load(true,{marginals:{top:true,right:true},marginalTypes:{right:'box'}});
  layers[1].load(true);
 }
 let ready=false,dataset,task;

 function controls(){
  x.disabled=y.disabled=Boolean(task)||!dataset;
  category.disabled=x.disabled;
  if(regression){
   const {fit,scope,intervals,equation,rSquared}=regression;
   fit.disabled=x.disabled;
   scope.options[1].disabled=!category.value;
   if(!category.value)scope.value='all';
   for(const control of [scope,intervals,equation,rSquared]){
    control.parentElement.hidden=!fit.value;
    control.disabled=x.disabled||!fit.value;
   }
  }
  for(const layer of layers??[])layer.panel.hidden=plotType!=='marginal';
  run.disabled=!ready||Boolean(task)||!x.value||!y.value||x.value===y.value;
  cancel.hidden=!task;
 }
 function configure(type){
  plotType=type;
  if(heading){
   const {label,icon}=PLOT_COMMANDS.find(plot=>plot.plotType===type);
   heading.replaceChildren(createApplicationIcon(document,icon),document.createTextNode(label));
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
  const xColumns=next?horizontalMeasurements(next):[];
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
   let request=scatterRequest(dataset,x.value,y.value,category.value);
   if(regression?.fit.value){
    const {scope,intervals,equation,rSquared}=regression;
    request=normalizeScatterRequest({...request,options:{...request.options,linearFit:scope.value,
     ...(intervals.value?{fitIntervals:intervals.value}:{}),
     ...(equation.checked?{fitEquation:true}:{}),...(rSquared.checked?{fitRSquared:true}:{})}});
   }
   if(plotType==='marginal'&&layers)request=normalizeScatterRequest({...request,options:{
    ...request.options,...layers[0].capture(),marginalPlot:true,outerMarginals:layers[1].capture()
   }});
   const data=await computeScatter(api,request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   const label=request.options.marginalPlot?'Marginal Plot':'Scatterplot';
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
