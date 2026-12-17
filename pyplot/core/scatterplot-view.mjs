import {computeScatter,fillScatterColumns,measurementColumns,horizontalMeasurements,scatterRequest} from './scatterplot.mjs';
import {isScatterCategory} from './scatter-design.mjs';

export function createScatterplotView({document,api,onResult}){
 const root=document.getElementById('pp-scatterplot'),form=root.querySelector('form');
 const x=form.elements.x,y=form.elements.y,category=form.elements.category,run=form.querySelector('[type=submit]');
 const cancel=form.querySelector('[type=button]'),status=root.querySelector('[role=status]');
 let ready=false,dataset,task;

 function controls(){
  x.disabled=y.disabled=Boolean(task)||!dataset;
  category.disabled=x.disabled;
  run.disabled=!ready||Boolean(task)||!x.value||!y.value||x.value===y.value;
  cancel.hidden=!task;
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
   const request=scatterRequest(dataset,x.value,y.value,category.value);
   const data=await computeScatter(api,request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   status.textContent=onResult(request,data)?'Scatterplot opened in Results.':'Remove a saved result before creating another scatterplot.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;controls();}}
 });
 return {adopt,willSelect(pin){if(dataset?.id!==pin.id||dataset?.version!==pin.version)stop();},show(state){
  ready=state==='ready';root.hidden=!ready;
  if(!ready){stop();adopt(null);x.value=y.value=category.value='';}
  controls();
 }};
}
