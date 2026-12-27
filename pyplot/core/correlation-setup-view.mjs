import {worksheetSummary} from './worksheet-words.mjs';
import {GPM,GPM_NAME,GPM_LIMIT,gpmColumn,normalizeGpmOptions} from './generalized-scatter-matrix.mjs';
import {createGpmControls} from './generalized-scatter-controls.mjs';
import {CORRELATION_BUBBLE_MATRIX,CORRELATION_HEATMAP,MAX_CORRELATION_VARIABLES} from './correlation-heatmap.mjs';
import {isHistogramCategory} from './histogram-groups.mjs';
import {isScatterCategory,isScatterMeasurement} from './scatter-design.mjs';
import {MATRIX_HOVER_LIMIT,MAX_SCATTER_MATRIX_VARIABLES,SCATTER_MATRIX} from './scatter-matrix.mjs';

export function createCorrelationSetup({document,api,onResult,method=CORRELATION_HEATMAP}){
  const gpm=method===GPM,matrix=method===SCATTER_MATRIX,bubble=method===CORRELATION_BUBBLE_MATRIX;
  const title=gpm?GPM_NAME:matrix?'Scatter Matrix':method===CORRELATION_BUBBLE_MATRIX?'Correlation Bubble Matrix':'Correlation Heatmap';
  const variableLimit=gpm?GPM_LIMIT:matrix?MAX_SCATTER_MATRIX_VARIABLES:MAX_CORRELATION_VARIABLES;
  const root=document.getElementById('pp-'+method);
  const el=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
  const label=(text,input)=>{const wrap=el('label',text+' ');wrap.className='pp-field';input.setAttribute('aria-label',text);wrap.append(input);return wrap;};
  const button=(text,action)=>{const node=el('button',text);node.type='button';node.addEventListener('click',action);return node;};
  const form=el('form'),search=el('input'),missing=el('select'),category=el('select'),choices=el('div'),selectedList=el('ol');
  const Option=document.defaultView.Option;
  const hoverChoices=el('div'),hover=el('details');
  hoverChoices.className='pp-histogram-columns';
  hover.append(el('summary','Extra tooltip columns (up to four)'),hoverChoices);
  search.type='search';
  missing.append(new document.defaultView.Option('Pairwise complete','pairwise'),new document.defaultView.Option('Listwise complete','listwise'));
  const available=el('fieldset'),selected=el('fieldset');
  available.append(el('legend',gpm?'Available numeric and categorical variables':'Available numeric variables'),label('Search variables',search),choices);
  choices.className='pp-histogram-columns';
  const count=el('p');count.setAttribute('role','status');
  selected.append(el('legend','Selected variables in matrix order'),count,selectedList);
  const status=el('p');status.setAttribute('role','status');
  const run=el('button','Create '+title);run.type='submit';
  const cancel=button('Cancel calculation',()=>{task?.abort();task=null;sync();status.textContent='Calculation cancelled.';run.focus();});
  const actions=el('div');actions.className='pp-boxplot-actions';actions.append(run,cancel);
  form.append(available,selected,label('Missing observations',missing));
  const comparison=el('fieldset'),period=el('select'),current=el('input'),prior=el('input');
  current.maxLength=prior.maxLength=160;
  comparison.append(el('legend','Current vs. Prior'),label('Period column (optional)',period),
    label('Current worksheet value',current),label('Prior worksheet value',prior));
  period.addEventListener('change',syncComparison);
  function syncComparison(){
    for(const input of [current,prior]){
      input.disabled=!period.value||Boolean(task);
      input.required=Boolean(period.value);
    }
  }
  if(matrix||bubble||gpm)form.append(label('Group by (optional)',category));
  if(matrix||gpm)form.append(hover);
  if(bubble)form.append(comparison);
  const gpmOptions=gpm?createGpmControls(document,form):null;
  const gpmDefaults=gpm?normalizeGpmOptions({columnIds:['x','y']},'x'):null;
  form.append(actions,status);
  root.append(form);
  let ready=false,dataset=null,selection=[],hoverIds=[],editing=null,task=null;
  const availableColumns=()=>dataset?.columns.filter(gpm?gpmColumn:isScatterMeasurement)??[];

  function sync(){
    const columns=availableColumns(),names=new Map(columns.map(column=>[column.id,column.name]));
    const query=search.value.trim().toLocaleLowerCase();
    const matching=columns.filter(column=>column.name.toLocaleLowerCase().includes(query));
    choices.replaceChildren(...matching.slice(0,80).map(({id,name})=>{
      const input=el('input');input.type='checkbox';input.checked=selection.includes(id);
      input.disabled=Boolean(task)||!input.checked&&selection.length>=variableLimit;
      input.addEventListener('change',()=>{
        selection=input.checked?[...selection,id]:selection.filter(key=>key!==id);
        sync();([...choices.querySelectorAll('input')].find(option=>option.dataset.column===id)??search).focus();
      });
      input.dataset.column=id;
      const wrap=el('label');wrap.append(input,document.createTextNode(' '+name));return wrap;
    }));
    if(matching.length>80)choices.append(el('p','Showing 80 of '+matching.length+' matches. Refine your search to see more.'));
    selectedList.replaceChildren(...selection.map((id,index)=>{
      const name=names.get(id),row=el('li',name+' ');
      for(const [direction,step] of [['up',-1],['down',1]]){
        const move=button('Move '+direction,()=>{
          const next=index+step;[selection[index],selection[next]]=[selection[next],selection[index]];
          sync();(selectedList.children[next].querySelector('button[data-action="'+direction+'"]:enabled')??selectedList.children[next].querySelector('button[data-action="remove"]')).focus();
        });
        move.dataset.action=direction;
        move.setAttribute('aria-label','Move '+name+' '+direction);
        move.disabled=Boolean(task)||index+step<0||index+step>=selection.length;
        row.append(move);
      }
      const remove=button('Remove',()=>{
        selection=selection.filter(key=>key!==id);sync();
        (selectedList.children[Math.min(index,selection.length-1)]?.querySelector('button[data-action="remove"]')??search).focus();
      });
      remove.dataset.action='remove';remove.setAttribute('aria-label','Remove '+name);remove.disabled=Boolean(task);row.append(remove);
      return row;
    }));
    count.textContent=selection.length+' selected. Choose 2–'+variableLimit+' variables.';
    if(matrix||bubble||gpm){
      const eligible=gpm?gpmColumn:bubble?isHistogramCategory:isScatterCategory;
      const categories=dataset?.columns.filter(column=>eligible(column)&&!selection.includes(column.id))??[];
      for(const control of bubble?[category,period]:[category]){
        const previous=control.value;
        control.replaceChildren(new Option('None',''),...categories.map(({name,id})=>new Option(name,id)));
        control.value=categories.some(({id})=>id===previous)?previous:'';
        control.disabled=Boolean(task);
      }
      syncComparison();
    }
    if(matrix||gpm){
      hoverChoices.replaceChildren(...(dataset?.columns??[]).map(({id,name})=>{
        const input=el('input');
        input.type='checkbox';input.checked=hoverIds.includes(id);input.dataset.hoverColumn=id;
        input.disabled=Boolean(task)||!input.checked&&hoverIds.length>=MATRIX_HOVER_LIMIT;
        input.addEventListener('change',()=>{
          hoverIds=input.checked?[...hoverIds,id]:hoverIds.filter(key=>key!==id);
          sync();
          [...hoverChoices.querySelectorAll('input')].find(box=>box.dataset.hoverColumn===id)?.focus();
        });
        const wrap=el('label');
        wrap.append(input,document.createTextNode(' '+name));
        return wrap;
      }));
    }
    gpmOptions?.updateColumns(selection.map(id=>columns.find(column=>column.id===id)).filter(Boolean),Boolean(category.value));
    run.disabled=!ready||!dataset||selection.length<2||Boolean(task);
    missing.disabled=Boolean(task);cancel.hidden=!task;
  }

  function adopt(next){
    if(dataset?.id===next?.id&&dataset?.version===next?.version)return;
    task?.abort();task=null;
    if(dataset?.id!==next?.id){selection=[];hoverIds=[];category.value=period.value=current.value=prior.value='';}
    dataset=next;
    const ids=new Set(availableColumns().map(({id})=>id));
    selection=selection.filter(id=>ids.has(id));
    hoverIds=hoverIds.filter(id=>dataset?.columns.some(column=>column.id===id));
    status.textContent=dataset?worksheetSummary(dataset):'Choose a worksheet first.';
    sync();
  }

  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(run.disabled)return;
    const controller=new AbortController();task=controller;sync();
    const edit=editing,source=dataset;
    status.textContent=matrix||gpm?'Preparing scatter panels…':'Computing Pearson correlations…';
    try{
      const data=await api.statisticalComputation({schemaVersion:1,method,methodVersion:1,
        source:{datasetId:source.id,version:source.version,datasetSchemaVersion:source.schemaVersion,columnId:selection[0]},
        options:{columnIds:selection,missing:missing.value,...((matrix||bubble||gpm)&&category.value?{categoryColumnId:category.value}:{}),
          ...(bubble&&period.value?{comparison:{columnId:period.value,current:current.value,prior:prior.value}}:{}),
          ...((matrix||gpm)&&hoverIds.length?{hoverColumnIds:hoverIds}:{}),...(gpmOptions?.capture()??{})},selection:edit?.selection??null},{signal:controller.signal});
      if(task!==controller)return;
      status.textContent=onResult(data.request,data,(title+' · '+source.name).slice(0,120),edit?.id)?
        title+' opened in Results.':'The workspace could not add this result.';
    }catch(error){if(task===controller)status.textContent=error.message;}
    finally{if(task===controller){task=null;sync();}}
  });
  search.addEventListener('input',sync);
  if(gpm)category.addEventListener('change',sync);
  return {
    adopt,
    open(source,request,id){
      adopt(source??null);editing=request?{id,selection:request.selection}:null;
      if(request){
        selection=[...request.options.columnIds];hoverIds=[...request.options.hoverColumnIds??[]];
        missing.value=request.options.missing;
      }
      search.value='';run.textContent=(editing?'Update ':'Create ')+title;sync();
      if((matrix||bubble||gpm)&&request)category.value=request.options.categoryColumnId??'';
      if(gpm){
        gpmOptions.updateColumns(selection.map(id=>availableColumns().find(column=>column.id===id)).filter(Boolean),Boolean(category.value));
        gpmOptions.load(request?.options??gpmDefaults);
      }
      if(bubble){
        period.value=request?.options.comparison?.columnId??'';
        current.value=request?.options.comparison?.current??'';
        prior.value=request?.options.comparison?.prior??'';
        syncComparison();
      }
    },
    willSelect(){task?.abort();task=null;sync();},
    show(state){ready=state==='ready';root.hidden=!ready;if(!ready){editing=null;adopt(null);}sync();},
  };
}
