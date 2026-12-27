import {worksheetSummary} from './worksheet-words.mjs';
import {SCATTER_3D,SCATTER_3D_NAME,BUBBLE_NAME} from './scatter-3d.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterMeasurement} from './scatter-design.mjs';
import {formatHoverValue,hoverColumnLabel,MAX_HOVER_COLUMNS} from './scatter-hover.mjs';

export function createScatter3dSetup({document,api,onResult}){
 const root=document.getElementById('pp-'+SCATTER_3D),form=document.createElement('form');
 const {Option}=document.defaultView;
 function field(label,values=[]){
  const wrap=document.createElement('label'),select=document.createElement('select');
  wrap.className='pp-field';wrap.append(document.createTextNode(label+' '),select);
  select.setAttribute('aria-label',label);
  select.replaceChildren(...values.map(([value,text])=>new Option(text,value)));
  form.append(wrap);return select;
 }
 const mode=field('Plot type',[['3d',SCATTER_3D_NAME],['bubble',BUBBLE_NAME]]);
 const x=field('X measurement'),y=field('Y measurement'),z=field('Z measurement');
 const size=field('Bubble size'),color=field('Continuous color'),category=field('Group by'),subgroup=field('Then by');
 const fit=field('Fit in flat views',[['none','None'],['line','Linear fit'],['confidence','Fit and CI'],
  ['prediction','Fit and PI'],['both','Fit, CI and PI']]);
 const levelLabel=document.createElement('label'),level=document.createElement('input');
 levelLabel.textContent='Interval confidence level (%) ';
 Object.assign(level,{type:'number',min:80,max:99.9,step:'any',value:95,required:true});
 levelLabel.append(level);form.append(levelLabel);
 const errorX=field('X measurement error'),errorY=field('Y measurement error'),errorZ=field('Z measurement error');
 const errors=document.createElement('details'),errorHeading=document.createElement('summary');
 errorHeading.textContent='Measurement error bars';errors.append(errorHeading,errorX.parentElement,errorY.parentElement,errorZ.parentElement);
 form.append(errors);
 const hover=field('Tooltip columns');hover.multiple=true;hover.size=5;
 const run=document.createElement('button'),cancel=document.createElement('button'),status=document.createElement('p');
 const up=document.createElement('button'),down=document.createElement('button');
 const preview=document.createElement('details'),previewHeading=document.createElement('summary'),previewStatus=document.createElement('p'),previewValues=document.createElement('dl');
 previewHeading.textContent='Tooltip preview';preview.append(previewHeading,previewStatus,previewValues);
 let previewRevision=0;
 for(const [button,label,direction] of [[up,'Move selected tooltip columns up',-1],[down,'Move selected tooltip columns down',1]]){
  button.type='button';button.textContent=label;
  button.addEventListener('click',()=>{
   const choices=[...hover.options];
   const indices=direction<0?choices.keys():[...choices.keys()].reverse();
   for(const index of indices){
    const item=choices[index],adjacent=choices[index+direction];
    if(item.selected&&adjacent&&!adjacent.selected)[choices[index],choices[index+direction]]=[adjacent,item];
   }
   hover.replaceChildren(...choices);hover.focus();void updatePreview();
  });
 }
 run.type='submit';cancel.type='button';cancel.textContent='Cancel calculation';status.setAttribute('role','status');
 form.append(up,down,preview,run,cancel,status);root.append(form);
 let dataset,edit,task,ready=false;
 function row(input,visible){input.parentElement.hidden=!visible;input.disabled=!visible||Boolean(task);}
 function sync(){
  const bubble=mode.value==='bubble';
  row(z,!bubble);row(subgroup,Boolean(category.value));row(errorZ,!bubble);
  row(level,fit.value!=='none'&&(fit.value!=='line'||Boolean(category.value)));
  for(const input of [mode,x,y,size,color,category,fit,hover,errorX,errorY])row(input,true);
  for(const input of [x,y,z])input.required=!input.disabled;
  size.required=bubble;up.disabled=down.disabled=Boolean(task);
  if(run.parentElement===form)run.textContent=edit?'Update plot':bubble?'Create 2D Bubble':'Create 3D plot';
  run.disabled=!ready||!dataset||Boolean(task);cancel.hidden=!task;
 }
 async function updatePreview(){
  const revision=++previewRevision;
  if(!preview.open||!dataset)return;
  const ids=[...new Set([x.value,y.value,...(mode.value==='3d'?[z.value]:[]),size.value,color.value,
   ...[...hover.selectedOptions].map(item=>item.value)].filter(Boolean))];
  previewValues.replaceChildren();previewStatus.textContent='Loading worksheet example…';
  if(!ids.length){previewStatus.textContent='Choose worksheet columns to preview.';return;}
  const offset=edit?.request.selection?.start??0;
  try{
   const sample=await api.range({datasetId:dataset.id,version:dataset.version,offset,limit:1,columnIds:ids});
   if(revision!==previewRevision||!preview.open)return;
   const columns=new Map(sample.columns.map(item=>[item.column.id,item]));
   previewStatus.textContent=sample.rowIds?.length?'Worksheet row '+(offset+1)+' example':'No worksheet row to preview.';
   if(!sample.rowIds?.length)return;
   for(const id of ids){
    const entry=columns.get(id);if(!entry)continue;
    const dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=hoverColumnLabel(entry.column);dd.textContent=formatHoverValue(entry.values[0],entry.column);
    previewValues.append(dt,dd);
   }
  }catch{if(revision===previewRevision)previewStatus.textContent='Tooltip preview is unavailable.';}
 }
 function stop(){previewRevision++;task?.abort();task=null;sync();}
 function adopt(next){
  if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
  stop();dataset=next;
  const columns=next?.columns??[],measurements=columns.filter(isScatterMeasurement);
  for(const [input,available,index] of [[x,measurements,0],[y,measurements,1],[z,measurements,2],[size,measurements],
   [color,measurements],[errorX,measurements],[errorY,measurements],[errorZ,measurements],[category,columns.filter(isHistogramCategory)],[subgroup,columns.filter(isHistogramCategory)]]){
   const value=input.value;
   input.replaceChildren(new Option(index===undefined?'None':'Choose a column',''),...available.map(({id,name})=>new Option(name,id)));
   input.value=available.some(item=>item.id===value)?value:available[index]?.id??'';
  }
  hover.replaceChildren(...columns.map(({id,name})=>new Option(name,id)));
  status.textContent=next?worksheetSummary(next):'Choose a worksheet first.';
  sync();
 }
 form.addEventListener('change',()=>{sync();void updatePreview();});
 preview.addEventListener('toggle',()=>void updatePreview());
 cancel.addEventListener('click',()=>{stop();status.textContent='Calculation cancelled.';run.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(run.disabled)return;
  const hoverIds=[...hover.selectedOptions].map(option=>option.value);
  if(hoverIds.length>MAX_HOVER_COLUMNS){status.textContent='Choose up to eight tooltip columns.';return;}
  const options={mode:mode.value,x:x.value,y:y.value,z:mode.value==='3d'?z.value:null,size:size.value||null,color:color.value||null,
   category:category.value||null,subgroup:category.value&&subgroup.value||null,hover:hoverIds,fit:fit.value,...(level.disabled?{}:{confidenceLevel:level.valueAsNumber/100}),
   errorX:errorX.value||null,errorY:errorY.value||null,errorZ:mode.value==='3d'&&errorZ.value||null};
  const request={schemaVersion:1,method:SCATTER_3D,methodVersion:1,source:{datasetId:dataset.id,version:dataset.version,
   datasetSchemaVersion:dataset.schemaVersion,columnId:x.value},selection:edit?.request.selection??null,options};
  const controller=new AbortController(),editId=edit?.id,name=dataset.name;
  task=controller;sync();status.textContent='Preparing linked views…';
  try{
   const data=await api.statisticalComputation(request,{signal:controller.signal});
   if(task!==controller||!ready)return;
   if(!data.result.points.length){status.textContent='No worksheet rows have usable coordinates and encodings.';return;}
   const label=options.mode==='bubble'?BUBBLE_NAME:SCATTER_3D_NAME;
   status.textContent=onResult(data.request,data,(label+' · '+name).slice(0,120),editId)?label+' opened in Results.':'The workspace could not add this result.';
  }catch(error){if(task===controller)status.textContent=error.message;}
  finally{if(task===controller){task=null;sync();}}
 });
 return {
  adopt,willSelect:stop,
  show(state){ready=state==='ready';root.hidden=!ready;if(!ready){edit=null;stop();adopt(null);}sync();},
  open(next,request,id){
   stop();adopt(next);edit=request?{request,id}:null;
   if(request){
    const options=request.options;
    for(const [key,input] of Object.entries({mode,x,y,z,size,color,category,subgroup,fit,errorX,errorY,errorZ}))input.value=options[key]??'';
    level.value=100*(options.confidenceLevel??.95);
    const saved=new Set(options.hover),byId=new Map([...hover.options].map(item=>[item.value,item]));
    const ordered=[...options.hover.map(key=>byId.get(key)).filter(Boolean),...[...hover.options].filter(item=>!saved.has(item.value))];
    hover.replaceChildren(...ordered);
    for(const item of ordered)item.selected=saved.has(item.value);
   }
   sync();void updatePreview();
  },
 };
}
