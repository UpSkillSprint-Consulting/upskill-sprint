import {worksheetSummary} from './worksheet-words.mjs';
/** The setup window frame shared by the t-tests: fields, sections, the run and cancel buttons, and the calculation itself. */
export function createTestForm({document,api,onResult},{method,name}){
 const root=document.getElementById('pp-'+method),form=document.createElement('form'),Option=document.defaultView.Option;
 function field(label,type,choices,parent=form){
  const wrap=document.createElement('label'),input=document.createElement(choices?'select':'input');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),input);parent.append(wrap);
  input.setAttribute('aria-label',label);
  if(choices)input.replaceChildren(...choices.map(([key,text])=>new Option(text,key)));
  else input.type=type;
  return input;
 }
 const section=title=>{
  const group=document.createElement('details'),heading=document.createElement('summary');
  heading.textContent=title;group.open=true;group.append(heading);form.append(group);return group;
 };
 const fieldset=title=>{
  const box=document.createElement('fieldset'),legend=document.createElement('legend');
  legend.textContent=title;box.append(legend);form.append(box);return box;
 };
 const note=()=>{const item=document.createElement('p');item.className='pp-note';form.append(item);return item;};
 /** Fills a list with the matching worksheet columns and keeps what was chosen, if it is still there. */
 function fill(input,columns,placeholder){
  const previous=new Set([...input.selectedOptions].map(option=>option.value));
  input.replaceChildren(...(placeholder===undefined?[]:[new Option(placeholder,'')]),...columns.map(({id,name:text})=>new Option(text,id)));
  if(input.multiple)for(const option of input.options)option.selected=previous.has(option.value);
  else input.value=[...input.options].some(option=>previous.has(option.value))?[...previous][0]:'';
 }
 /**
  * sync(busy) shows the fields that apply, adopt(dataset) refills the lists, problem() names a mistake before running,
  * query(selection) returns {columnIds, selection, options}, title(data) names the result, and restore(options) reopens saved settings.
  */
 function start({sync:show,adopt:refill,problem,query,title,restore}){
  const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
  run.type='submit';cancel.type='button';cancel.textContent='Cancel calculation';status.setAttribute('role','status');form.append(run,cancel,status);root.append(form);
  let dataset,task,editing,ready=false;
  function sync(){
   show(Boolean(task));
   if(ready&&!dataset)status.textContent='Type or import data first. A result belongs to a worksheet, even for summarized data.';
   cancel.hidden=!task;run.disabled=!ready||!dataset||Boolean(task);
  }
  function stop(){task?.abort();task=null;sync();}
  function adopt(next){
   if(next?.id===dataset?.id&&next?.version===dataset?.version)return;
   stop();dataset=next;
   refill(dataset);
   status.textContent=next?worksheetSummary(next):'Choose a worksheet first.';
   sync();
  }
  form.addEventListener('input',sync);form.addEventListener('change',sync);
  cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(run.disabled)return;
   const mistake=problem();
   if(mistake){status.textContent=mistake;return;}
   const source=dataset,edit=editing,controller=new AbortController(),{columnIds,selection,options}=query(source,editing?.request.selection??null);
   const request={schemaVersion:1,method,methodVersion:1,source:{datasetId:source.id,version:source.version,datasetSchemaVersion:source.schemaVersion,columnId:columnIds[0]},
    selection,options:{columnIds,...options}};
   task=controller;sync();
   status.textContent='Calculating the '+name+'…';
   try{
    const data=await api.statisticalComputation(request,{signal:controller.signal});
    if(task!==controller||!ready)return;
    status.textContent=onResult(data.request,data,(name+': '+title(data)+' · '+source.name).slice(0,120),edit?.id)?name+' opened in Results.':'The workspace could not add this result.';
   }catch(error){if(task===controller)status.textContent=error.message;}
   finally{if(task===controller){task=null;sync();}}
  });
  return {
   sync,say(message){status.textContent=message;},
   setup:{
    adopt,willSelect(){stop();},
    show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;stop();adopt(null);}sync();},
    open(next,request,id){
     stop();adopt(next);editing=request?{request,id}:null;
     run.textContent=(editing?'Update ':'Create ')+name;
     if(request)restore(request.options);
     sync();
    },
   },
  };
 }
 return {form,field,section,fieldset,note,fill,start};
}
