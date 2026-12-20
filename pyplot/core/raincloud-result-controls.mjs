import {raincloudGroups} from './raincloud.mjs';

export function createRaincloudResultControls(document,{selectPanel,findSubjects,highlight}){
 const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const root=node('section'),panels=node('div'),actions=node('div'),lookup=node('details');
 root.className='pp-raincloud-results';root.hidden=true;
 panels.setAttribute('role','group');panels.setAttribute('aria-label','Raincloud panels');
 const button=(label,action,host=actions)=>{
  const el=node('button',label);el.type='button';el.addEventListener('click',action);host.append(el);return el;
 };
 const open=button('Open selected panel',()=>selectPanel(selected,'single'));
 const grid=button('Back to panel grid',()=>selectPanel(selected,'grid'));
 const edit=button('Edit selected panel',()=>selectPanel(selected,undefined,true));
 const form=node('form'),label=node('label','Subject ID '),input=node('input'),search=node('button','Find subjects');
 input.type='search';input.required=true;input.maxLength=160;label.append(input);form.append(label,search);
 const status=node('p'),matches=node('div'),details=node('div');
 status.setAttribute('role','status');lookup.append(node('summary','Find a subject'),form,status,matches,details);
 root.append(panels,actions,lookup);
 let data,selected,controller;
 function resetSearch(){
  controller?.abort();controller=null;matches.replaceChildren();details.replaceChildren();
  status.textContent='';input.value='';
 }
 function showSubject(subject,labels){
  highlight(subject);
  const table=node('table');table.createCaption().textContent='Measurements for '+subject.id;
  const header=table.createTHead().insertRow();
  for(const name of ['Condition','Measurement','Change from previous condition','Source row']){
   const th=node('th',name);th.scope='col';header.append(th);
  }
  const body=table.createTBody();
  const stages=data.result.stages;
  subject.points.forEach((point,index)=>{
   const previous=subject.points[index-1];
   const change=point&&previous?point.value-previous.value:null;
   const row=body.insertRow();
   for(const value of [labels.get(stages[index])??'Condition '+(index+1),point?.value??'Missing',
    Number.isFinite(change)?Number(change.toPrecision(8)):'—',point?.row??'—'])row.append(node('td',String(value)));
  });
  details.replaceChildren(table);status.textContent='Showing '+subject.id+'.';
 }
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  const query=input.value.trim();
  if(!data||!query)return;
  controller?.abort();const operation=new AbortController();controller=operation;
  matches.replaceChildren();details.replaceChildren();status.textContent='Searching the source worksheet…';
  try{
   const result=await findSubjects(query,operation.signal);
   if(operation.signal.aborted||controller!==operation)return;
   const labels=new Map(result.labels),groups=new Map(result.groupLabels);
   for(const match of result.matches){
    const group=groups.get(match.group);
    button(group?match.id+' · '+group:match.id,()=>showSubject(match,labels),matches);
   }
   status.textContent=result.matches.length===50?'Showing the first 50 matches. Enter a more specific ID to narrow the search.':
    result.matches.length?result.matches.length+' matching subjects.':'No matching subjects.';
   if(result.matches.length===1)showSubject(result.matches[0],labels);
  }catch(error){if(!operation.signal.aborted&&controller===operation)status.textContent=error.message;}
  finally{if(controller===operation)controller=null;}
 });
 return {root,load(next){
  if(next===data)return;
  const sameSource=next&&data&&next.request===data.request;
  if(!sameSource)resetSearch();
  data=next;root.hidden=!data;
  panels.replaceChildren();
  if(!data)return;
  const settings=data.request.options.raincloud,groups=raincloudGroups(data);
  const mode=settings.layoutMode;
  selected=groups.find(([key])=>key===settings.selectedGroup)?.[0]??groups[0]?.[0];
  panels.hidden=actions.hidden=mode==='combined';
  if(!panels.hidden)for(const [key,name] of groups){
   const control=button(name,()=>selectPanel(key),panels);
   control.setAttribute('aria-pressed',String(selected===key));
   control.dataset.raincloudPanel=key;
  }
  open.hidden=mode!=='grid';grid.hidden=mode!=='single';edit.disabled=!selected;
  lookup.hidden=!data.result.pairing;
 }};
}
