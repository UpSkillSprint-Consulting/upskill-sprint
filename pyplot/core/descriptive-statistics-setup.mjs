import {DESCRIPTIVE_FIELDS, DESCRIPTIVE_GRAPHS, DESCRIPTIVE_METRICS, DEFAULT_DESCRIPTIVE_METRICS,
  MAX_DESCRIPTIVE_LEVELS, MAX_DESCRIPTIVE_ROWS, MAX_DESCRIPTIVE_VARIABLES} from './descriptive-statistics.mjs';

export function createDescriptiveSetup({document, host, search, measurement, changed}) {
  if (!host) return null;
  const make=(tag,text)=>{
    const element=document.createElement(tag);
    if (text) element.textContent=text;
    return element;
  };
  const checkbox=(text,value)=>{
    const label=make('label'), input=make('input');
    input.type='checkbox';
    input.value=value;
    label.className='pp-sp-check';
    label.append(input,document.createTextNode(text));
    return [label,input];
  };
  const section=(title,...children)=>{
    const fieldset=make('fieldset');
    fieldset.append(make('legend',title),...children);
    return fieldset;
  };
  const grid=()=>Object.assign(make('div'),{className:'pp-desc-options'});
  const variables=grid(), grouping=grid(), statisticInputs=new Map(), graphInputs=new Map();
  const guidance=make('p','Select up to 12 numerical measurements. Use Search variables to narrow this list.');
  guidance.className='pp-note';
  const groupHint=make('p','Choose up to five nested grouping columns in order. Leave Group by blank for one summary per measurement.');
  const limitHint=make('p');
  groupHint.className='pp-note';
  limitHint.className='pp-note';
  const groupInputs=Array.from({length:MAX_DESCRIPTIVE_LEVELS},(_,index)=>{
    const name=index===0?'Group by (A)':`Then by (${'ABCDE'[index]})`;
    const label=make('label',name);
    const input=make('select');
    input.setAttribute('aria-label',name);
    label.append(input);
    grouping.append(label);
    return input;
  });
  const stats=make('details');
  stats.append(make('summary','Statistics'));
  const actions=grid();
  const setPresets=selection=>{
    for (const [key,input] of statisticInputs) input.checked=selection.includes(key);
    changed();
  };
  for (const [name,selection] of [['Default',DEFAULT_DESCRIPTIVE_METRICS],['All',DESCRIPTIVE_FIELDS.map(([key])=>key)],['None',[]]]) {
    const button=make('button',name);
    button.type='button';
    button.addEventListener('click',()=>setPresets(selection));
    actions.append(button);
  }
  stats.append(actions);
  for (const [title,metrics] of DESCRIPTIVE_METRICS) {
    const items=grid();
    for (const [key,name,selected] of metrics) {
      const [label,input]=checkbox(name,key);
      input.checked=Boolean(selected);
      statisticInputs.set(key,input);
      items.append(label);
    }
    stats.append(section(title,items));
  }
  const [ratioLabel,ratio]=checkbox('Measurements have a meaningful zero for CV','ratioScale');
  stats.append(ratioLabel);
  const graphSettings=grid();
  for (const [key,name] of DESCRIPTIVE_GRAPHS) {
    const [label,input]=checkbox(name,key);
    graphInputs.set(key,input);
    graphSettings.append(label);
  }
  host.append(section('Measurements',guidance,variables),section('Subgrouping',groupHint,limitHint,grouping),
    stats,section('Graphs (optional)',graphSettings));
  let dataset=null, selected=new Set(), groups=[], nameCounts=new Map();
  const columnText=column=>column.name+(column.unit?` (${column.unit})`:'')+
    (nameCounts.get(column.name)>1?` · ${column.id.slice(0,8)}`:'');
  function showVariables() {
    const query=search.value.trim().toLocaleLowerCase();
    const all=(dataset?.columns??[]).filter(measurement);
    const matching=all.filter(column=>columnText(column).toLocaleLowerCase().includes(query));
    const visible=matching.slice(0,60);
    for (const column of all) if (selected.has(column.id)&&!visible.includes(column)) visible.push(column);
    variables.replaceChildren();
    for (const column of visible) {
      const [label,input]=checkbox(columnText(column),column.id);
      input.checked=selected.has(column.id);
      input.disabled=groups.includes(column.id)||!input.checked&&selected.size>=MAX_DESCRIPTIVE_VARIABLES;
      variables.append(label);
    }
    if (!visible.length) variables.append(make('p','No numerical measurements match.'));
    else if (matching.length>60) variables.append(make('p','Showing the first 60 matches and selected measurements.'));
  }
  function showGroups() {
    const count=selected.size;
    limitHint.textContent=count?`With ${count} selected, this report supports up to ${Math.floor(MAX_DESCRIPTIVE_ROWS/count)} observed subgroup combinations.`:
      `Reports support up to ${MAX_DESCRIPTIVE_ROWS} rows across variables and subgroups.`;
    for (const [index,input] of groupInputs.entries()) {
      input.replaceChildren(new document.defaultView.Option(index?'No further subgroup':'No grouping',''));
      const previous=groups.slice(0,index);
      for (const column of dataset?.columns??[]) if (!selected.has(column.id)&&!previous.includes(column.id)) {
        input.add(new document.defaultView.Option(columnText(column),column.id));
      }
      input.value=groups[index]??'';
      input.disabled=index>groups.length;
    }
  }
  function refreshVariableAvailability() {
    for (const input of variables.querySelectorAll('input')) {
      input.disabled=groups.includes(input.value)||!input.checked&&selected.size>=MAX_DESCRIPTIVE_VARIABLES;
    }
  }
  variables.addEventListener('change',event=>{
    const input=event.target;
    if (!input.matches('input[type="checkbox"]')) return;
    if (input.checked) selected.add(input.value);
    else selected.delete(input.value);
    showGroups();
    refreshVariableAvailability();
    changed();
  });
  for (const [index,input] of groupInputs.entries()) input.addEventListener('change',()=>{
    groups=groups.slice(0,index);
    if (input.value) groups.push(input.value);
    showGroups();
    refreshVariableAvailability();
    changed();
  });
  for (const input of [...statisticInputs.values(),...graphInputs.values(),ratio]) input.addEventListener('change',changed);
  const captureChecked=inputs=>[...inputs].filter(([,input])=>input.checked).map(([key])=>key);
  return {
    adopt(next){
      if (dataset?.id!==next?.id) {selected.clear();groups=[];}
      dataset=next;
      const columns=next?.columns??[];
      nameCounts=new Map();
      for (const column of columns) nameCounts.set(column.name,(nameCounts.get(column.name)??0)+1);
      selected=new Set([...selected].filter(id=>columns.some(column=>column.id===id&&measurement(column))));
      const firstRemoved=groups.findIndex(id=>!columns.some(column=>column.id===id));
      if (firstRemoved>=0) groups=groups.slice(0,firstRemoved);
      showGroups();
    },
    load(request){
      selected=new Set(request.columnIds);
      groups=[...(request.groupIds??[])];
      for (const [key,input] of statisticInputs) input.checked=(request.metrics??DEFAULT_DESCRIPTIVE_METRICS).includes(key);
      for (const [key,input] of graphInputs) input.checked=request.graphs?.includes(key)??false;
      ratio.checked=request.ratioScale??false;
      stats.open=true;
      showGroups();
    },
    update(visible){host.hidden=!visible;},
    showVariables,
    capture(){return {columnIds:[...selected],groupIds:groups.slice(),metrics:captureChecked(statisticInputs),
      graphs:captureChecked(graphInputs),ratioScale:ratio.checked};},
    focus(){variables.querySelector('input:not(:disabled)')?.focus();}
  };
}
