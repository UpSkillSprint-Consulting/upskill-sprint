import {createAnalysisConfiguration,MAX_SAVED_ANALYSES} from './analysis-configuration.mjs';

const PAGE_SIZE=24;
const typeGroups=Object.freeze({
 numeric:['number','integer'],text:['text'],boolean:['boolean'],
 temporal:['date','time','datetime','duration'],unknown:['unknown','mixed']
});
const labelWords=value=>String(value).replaceAll('-',' ').replace(/^./,letter=>letter.toUpperCase());
const typeLabels={numeric:'Numeric',categorical:'Categorical',text:'Text',boolean:'Boolean',temporal:'Temporal',unknown:'Mixed or untyped'};
const policyLabels={
 'pairwise-complete':'Complete cases for each pair','listwise-complete':'Complete cases across all variables',
 'exclude-incomplete':'Exclude incomplete observations','preserve-missing':'Preserve missing observations',
 'reject-missing':'Reject missing observations','prepared-dataset':'Use an explicitly prepared dataset',
 reject:'Reject these observations',preserve:'Preserve missing observations',prepared:'Use an explicitly prepared dataset',
 'exclude-and-report':'Exclude and report','source-order':'Source row order','derived-order':'Derived dataset row order',
 'column-order':'Use an assigned order variable',
 'selected-order':'Use the assigned order variable','selected-ascending':'Sort ascending by the assigned variable',
 'selected-descending':'Sort descending by the assigned variable'
};
const samePin=(a,b)=>Boolean(a&&b&&a.datasetId===b.datasetId&&a.version===b.version);
const toPin=data=>data&&{datasetId:data.datasetId??data.id,version:data.version};
const clone=value=>structuredClone(value);
function freeze(value){
 if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
 return value;
}

export function createVariableSelectorView({document,api,onConfirm=()=>{},onCancel=()=>{},canConfirm=()=>true}){
 const root=document.getElementById('pp-variable-selector');
 if(!root)return Object.freeze({show(){},adopt(){},invalidate(){},willSelect(){},newSelection(){},restoreWorkspaceState(){},getConfirmed(){return null;}});
 const el=id=>document.getElementById('vs-'+id);
 const node=(tag,content)=>{const result=document.createElement(tag);if(content!==undefined)result.textContent=String(content);return result;};
 const button=(label,handler,disabled=false)=>{
  const result=node('button',label);result.type='button';result.disabled=disabled;result.addEventListener('click',handler);return result;
 };
 const option=(value,label=value)=>{const result=node('option',label);result.value=value;return result;};
 const setOptions=(id,choices,selected,labeler=labelWords)=>{
  const target=el(id);
  target.replaceChildren(...choices.map(entry=>Array.isArray(entry)?option(...entry):option(entry,labeler(entry))));
  if(choices.some(entry=>(Array.isArray(entry)?entry[0]:entry)===selected))target.value=selected;
 };
 let ready=false,editorInitial=null,followWorkspace=true,source=null,workspace=null,latestVersion=0,schema=null,schemas=[];
 const configuration=createAnalysisConfiguration();
 let columnIndex=new Map(),draft=null,confirmedSource=null,confirmedSchema=null,validated=null,lastReview=null,visible=[],total=0,offset=0,selected=new Set();
 let roleId=null,cursor=0,epoch=0,active=null,debounce=null;
 const name=id=>columnIndex.get(id)?.name??id;
 const short=(id)=>id.slice(0,8);
 const columnLabel=id=>name(id)+' · '+short(id);
 const roles=()=>schema?.roles??[];
 const assigned=()=>new Set(Object.values(draft?.roles??{}).flat());
 function say(text){el('status').textContent=text;}
 function stop(){
  epoch++;active?.abort();active=null;
  if(debounce!==null){clearTimeout(debounce);debounce=null;}
  el('editor').removeAttribute('aria-busy');
 }
 function updateButtons(){
  for(const id of ['dataset','version','analysis','role'])el(id).disabled=!!active;
  el('validate').disabled=!draft||!!active;
  el('confirm').disabled=!validated||!!active;
  el('export').disabled=!configuration.get()||!!active;
  el('restore').disabled=!!active;
  el('remap').disabled=!!active||!source;
  el('add').disabled=!!active||!selected.size||!draft;
  el('page').disabled=!!active||!visible.some(canAssign);
  el('prev').disabled=!!active||offset===0;
  el('next').disabled=!!active||offset+PAGE_SIZE>=total;
 }
 async function run(label,operation){
  stop();
  const token=epoch,controller=new AbortController();
  active=controller;say(label);el('editor').setAttribute('aria-busy','true');updateButtons();
  const current=()=>ready&&epoch===token&&!controller.signal.aborted;
  const opts={signal:controller.signal,onProgress:(done,overall)=>{
   if(current()&&Number.isFinite(done)&&Number.isFinite(overall)&&overall>0)say(label+' '+Math.floor(done*100/overall)+'%');
  }};
  try{await operation(opts,current);}
  catch(error){if(current())say(error.message||'The workspace could not complete the request.');}
  finally{if(current()){active=null;el('editor').removeAttribute('aria-busy');updateButtons();}}
 }
 const request=(action,fields,opts)=>api.variableSelection({action,...fields},opts);
 function roleArrays(){return Object.fromEntries(roles().map(r=>[r.id,[]]));}
 function choicesFor(rule, fallback){
  if(Array.isArray(rule))return rule.map(item=>typeof item==='string'?item:item.id).filter(Boolean);
  return fallback;
 }
 function schemaPolicies(){
  const policies=schema.policies??{};
  return {
   missing:choicesFor(schema.missingPolicies??policies.missingValues,['listwise-complete']),
   invalid:choicesFor(schema.invalidPolicies??policies.invalidValues,['exclude-and-report','reject']),
   censored:choicesFor(schema.censoredPolicies??policies.censoredValues,['exclude-and-report','reject']),
   order:choicesFor(schema.observationOrderPolicies??schema.orderPolicies??policies.observationOrder,['source-order'])
  };
 }
 const pairingModes=()=>choicesFor(schema?.pairingModes??schema?.pairing?.modes,[]);
 function newDraft(){
  if(!source||!schema)return null;
  const defaults=schemaPolicies(),modes=pairingModes();
  const result={schemaVersion:1,analysisId:schema.id,analysisSchemaVersion:schema.version,datasetPin:toPin(source),roles:roleArrays(),options:{},
   policies:{missingValues:defaults.missing[0],invalidValues:defaults.invalid[0],censoredValues:defaults.censored[0],observationOrder:defaults.order[0]}};
  if(modes.length)result.pairing={mode:modes[0],presentation:'separate'};
  return result;
 }
 function configuredRoles(){
  const selectedRoles=roles().filter(rule=>rule.min>0||rule.id===roleId||draft.roles[rule.id]?.length);
  el('more-roles').hidden=!selectedRoles.some(rule=>rule.min===0);
  el('roles').replaceChildren();el('extra-roles').replaceChildren();
  for(const rule of selectedRoles){
   const items=draft.roles[rule.id]??[];
   const group=node('section');group.className='pp-vs-role';group.dataset.active=String(roleId===rule.id);
   const title=node('h4',rule.label);
   title.id='vs-role-title-'+rule.id;group.setAttribute('aria-labelledby',title.id);
   group.append(title,node('p',(rule.min>0?'Required':'Optional')+' · '+items.length+' of '+rule.max+' assigned'));
   const types=rule.types??rule.acceptedTypes??rule.dataTypes;
   if(types?.length)group.append(node('p','Types: '+types.map(labelWords).join(', ')));
   for(const issue of [...(lastReview?.errors??[]),...(lastReview?.warnings??[])].filter(issue=>issue.roleId===rule.id||issue.roles?.includes(rule.id))){
    group.append(node('p',issue.message??labelWords(issue.code)));
   }
   const list=node('ol');
   items.forEach((id,i)=>{
    const item=node('li');item.append(node('span',columnLabel(id)));
    const shift=(step)=>{
     const after=i+step;
     if(after<0||after>=items.length)return;
     [items[i],items[after]]=[items[after],items[i]];
     changed();renderRoles();renderPairing();
     document.getElementById('vs-role-item-'+rule.id+'-'+after+'-remove')?.focus();
    };
    const remove=button('Remove',()=>{
     items.splice(i,1);
     if(draft.pairing?.pairs&&['x','y'].includes(rule.id))
      draft.pairing.pairs=draft.pairing.pairs.filter(pair=>pair[rule.id]!==id);
     for(const key of ['orderColumnId','secondaryOrderColumnId']){
      if(draft.options?.[key]===id&&!['order','time','eventTime'].some(role=>draft.roles[role]?.includes(id)))delete draft.options[key];
     }
     changed();renderRoles();renderPairing();renderAdvanced();renderVariables();
     refreshAssignmentFilter();
     document.getElementById('vs-role-item-'+rule.id+'-'+Math.min(i,items.length-1)+'-remove')?.focus();
     if(!items.length)el('role').focus();
    });
    remove.id='vs-role-item-'+rule.id+'-'+i+'-remove';
    remove.setAttribute('aria-label','Remove '+name(id)+' from '+rule.label);
    const up=button('Move up',()=>shift(-1),i===0),down=button('Move down',()=>shift(1),i===items.length-1);
    up.setAttribute('aria-label','Move '+name(id)+' up in '+rule.label);down.setAttribute('aria-label','Move '+name(id)+' down in '+rule.label);
    item.append(up,down,remove);list.append(item);
   });
   group.append(list);
   (rule.min>0?el('roles'):el('extra-roles')).append(group);
  }
 }
 function renderRoles(){
  const rule=roles().find(x=>x.id===roleId);
  el('role-hint').textContent=rule?'Assign '+rule.label+'. '+(rule.min>0?'Requires '+rule.min+'. ':'')+'Maximum '+rule.max+'.':'';
  configuredRoles();
 }
 function canAssign(column){
  return column.compatibility?.compatible!==false&&column.compatibility?.status!=='incompatible'&&!(draft?.roles[roleId]??[]).includes(column.id);
 }
 function renderDetails(column){
  const target=el('variable-detail');target.replaceChildren();
  if(!column){target.append(node('p','Choose a variable to inspect its metadata.'));return;}
  const meta=node('dl');
  for(const [label,value] of [
   ['Name',column.name],['Column ID',column.id],['Type',labelWords(column.type)],['Unit',column.unit],
   ['Dataset roles',column.roles?.map(labelWords).join(', ')],['Measurement level',column.measurementLevel??column.level],
   ['Validation',typeof column.validation==='string'?column.validation:column.validation?.status],
   ['Compatibility',column.compatibility?.message??column.compatibility?.reason??labelWords(column.compatibility?.status??'Not evaluated')]
  ]){if(value){meta.append(node('dt',label),node('dd',value));}}
  target.append(meta);
 }
 function selectCurrent(index,scroll=false){
  cursor=Math.max(0,Math.min(visible.length-1,index));
  const list=el('variables');
  for(const [i,item] of [...list.children].entries())item.dataset.current=String(i===cursor);
  const current=list.children[cursor];
  if(current){list.setAttribute('aria-activedescendant',current.id);if(scroll)current.scrollIntoView({block:'nearest'});}
  else list.removeAttribute('aria-activedescendant');
  renderDetails(visible[cursor]);
 }
 function toggle(column){
  if(!canAssign(column)){
   say(column.compatibility?.message??column.compatibility?.reason??'This variable is already assigned or incompatible.');
   return;
  }
  if(selected.has(column.id))selected.delete(column.id);else selected.add(column.id);
  renderVariables();
 }
 function renderVariables(){
  const list=el('variables');list.replaceChildren();
  const activeRole=roles().find(rule=>rule.id===roleId);
  for(const [index,column] of visible.entries()){
   const item=node('li');item.id='vs-variable-'+index;
   item.setAttribute('role','option');item.setAttribute('aria-selected',String(selected.has(column.id)));
   if(!canAssign(column))item.setAttribute('aria-disabled','true');
   item.append(node('span',column.name));
   const labels=[labelWords(column.type),column.unit,column.ordinal?'Column '+column.ordinal:null,short(column.id)].filter(Boolean);
   if((draft.roles[roleId]??[]).includes(column.id))labels.push('Assigned to '+activeRole.label);
   else if(assigned().has(column.id))labels.push('Assigned to another role');
   const compatibility=column.compatibility;
   if(compatibility?.status&&compatibility.status!=='compatible'&&compatibility.status!=='allowed')
    labels.push(compatibility.message??compatibility.reason??labelWords(compatibility.status));
   item.append(node('small',labels.join(' · ')));
   item.addEventListener('click',()=>{selectCurrent(index);toggle(column);list.focus();});
   list.append(item);
  }
  el('count').textContent=total?String(offset+1)+'–'+(offset+visible.length)+' of '+total+' variables':'No matching variables.';
  selectCurrent(cursor);updateButtons();
 }
 function changed(){
  stop();validated=lastReview=null;
  el('diagnostics').replaceChildren();
  updateButtons();
 }
 function selectionSignature(){
  return JSON.stringify(draft);
 }
 async function browserPage(opts,current){
  if(!draft){return;}
  const type=el('type').value,selection=type==='selected'||type==='unselected'?type:null;
  const query={search:el('search').value,sort:el('sort').value,offset,limit:PAGE_SIZE,
   ...(typeGroups[type]?{types:typeGroups[type]}:{}),
   ...(type==='categorical'?{measurementLevels:['nominal','ordinal']}:{}),
   ...(selection?{selection,selectedIds:[...assigned()]}:{}),
   ...(el('sort').value==='selected-first'?{selectedIds:[...assigned()]}:{}),
   ...(el('eligible').checked?{assignableOnly:true}:{})
  };
  const options=roleId==='colour'&&draft.options?.colourMode?{colourMode:draft.options.colourMode}:undefined;
  const page=await request('variables',{datasetPin:toPin(source),analysisId:schema.id,roleId,query,...(options?{options}:{})},opts);
  if(!current())return;
  visible=page.items;total=page.total;offset=page.offset;cursor=0;
  selected=new Set([...selected].filter(id=>visible.some(column=>column.id===id&&canAssign(column))));
  renderVariables();
  say('Variables loaded.');
 }
 function refreshPage(reset=false){
  if(reset){offset=0;selected.clear();}
  if(!draft){return;}
  run('Loading variables…',browserPage);
 }
 function refreshAssignmentFilter(){
  if(!['selected','unselected'].includes(el('type').value)&&el('sort').value!=='selected-first')return false;
  refreshPage(true);return true;
 }
 function assign(ids){
  if(active||!draft)return;
  const rule=roles().find(item=>item.id===roleId),target=draft.roles[roleId];
  const eligible=ids.filter(id=>visible.some(c=>c.id===id&&canAssign(c)));
  if(eligible.length>rule.max-target.length){
   say(rule.label+' allows at most '+rule.max+' selections. Remove an assignment or choose fewer variables.');return;
  }
  if(Object.values(draft.roles).reduce((count,values)=>count+values.length,0)+eligible.length>96){say('Choose at most 96 assignments across all roles.');return;}
  if(!eligible.length)return;
  target.push(...eligible);selected.clear();changed();renderRoles();renderPairing();renderAdvanced();renderVariables();
  if(!refreshAssignmentFilter())say(eligible.length+' '+(eligible.length===1?'variable assigned':'variables assigned')+' to '+rule.label+'.');
 }
 function pairingIntent(){
  const modes=pairingModes().filter(mode=>mode!=='none');
  el('pairing').hidden=!modes.length;
  if(!modes.length)return;
  const p=draft.pairing??={mode:modes[0],presentation:'separate'};
  setOptions('mode',modes,p.mode);
  const presentations=schema.options?.presentations??['separate'];
  setOptions('presentation',presentations,p.presentation??'separate');
  el('presentation').disabled=presentations.length<2;
  renderPairing();
 }
 function addMatrixControls(){
  const group=node('div');group.className='pp-vs-settings';group.hidden=true;
  const caption=node('label','Matrix triangle'),triangle=node('select');
  triangle.id='vs-triangle';caption.htmlFor=triangle.id;
  const diagonalLabel=node('label'),diagonal=node('input');
  diagonal.id='vs-diagonal';diagonal.type='checkbox';
  diagonalLabel.append(diagonal,document.createTextNode(' Include diagonal'));
  group.append(caption,triangle,diagonalLabel);
  el('presentation').parentElement.after(group);
  triangle.addEventListener('change',()=>{draft.pairing.triangle=triangle.value;changed();renderPairing();});
  diagonal.addEventListener('change',()=>{draft.pairing.diagonal=diagonal.checked;changed();renderPairing();});
  return {group,diagonal};
 }
 const matrix=addMatrixControls();
 function renderPairing(){
  if(!draft)return;
  const p=draft.pairing;
  const triangles=schema.options?.triangles??[];
  matrix.group.hidden=p?.mode!=='symmetric'||!triangles.length;
  if(!matrix.group.hidden){
   setOptions('triangle',triangles,p.triangle??'upper');
   matrix.diagonal.checked=p.diagonal??false;
   matrix.diagonal.disabled=!schema.options.allowDiagonal;
  }
  if(!p||p.mode==='none'){el('pair-preview').replaceChildren();summary();return;}
  const x=draft.roles.x??[],y=draft.roles.y??[],custom=p.mode==='custom';
  el('custom').hidden=!custom;
  setOptions('custom-x',x.map(id=>[id,columnLabel(id)]),el('custom-x').value);
  setOptions('custom-y',y.map(id=>[id,columnLabel(id)]),el('custom-y').value);
  el('add-pair').disabled=!x.length||!y.length;
  const items=el('custom-pairs');items.replaceChildren();
  for(const [i,pair] of (p.pairs??[]).entries()){
   const item=node('li');item.append(node('span',columnLabel(pair.x)+' → '+columnLabel(pair.y)+' '));
   const move=(step)=>{
    [p.pairs[i],p.pairs[i+step]]=[p.pairs[i+step],p.pairs[i]];
    changed();renderPairing();items.children[i+step]?.querySelector('button')?.focus();
   };
   item.append(button('Move up',()=>move(-1),i===0),button('Move down',()=>move(1),i===p.pairs.length-1),
    button('Remove pair',()=>{p.pairs.splice(i,1);changed();renderPairing();el('add-pair').focus();}));
   items.append(item);
  }
  const status=el('pair-preview');status.replaceChildren();
  const n=lastReview?.pairingSummary;
  const symmetric=p.mode==='symmetric';
  const selectionCount=symmetric?(draft.roles.measurement?.length??0)+' measurements':x.length+' X · '+y.length+' Y';
  const pairIssues=(lastReview?.errors??[]).filter(issue=>['INVALID_PAIRING','PAIRING_LIMIT'].includes(issue.code));
  status.append(node('p',selectionCount+' · '+labelWords(p.mode)+(n&&!pairIssues.length?' · '+n.pairCount+' analytical pairs':'')));
  if(n?.panelCount&&!pairIssues.length)
   status.append(node('p',n.panelCount+(n.panelCount===1?' presentation panel':' presentation panels')));
  for(const issue of pairIssues)status.append(node('p',issue.message));
  if(p.mode==='corresponding'&&x.length!==y.length)status.append(node('p','Corresponding pairing requires the same number of X and Y variables.'));
  const pairs=n?.pairs??n?.preview??n?.previewPairs??[];
  if(Array.isArray(pairs)&&pairs.length){
   const wrapper=node('div');wrapper.className='pp-table-scroll'; const table=node('table'),row=node('tr');
   table.append(node('caption','Pairing preview'));
   for(const label of symmetric?['First measurement','Second measurement']:['X variable','Y variable']){
    const header=node('th',label);header.scope='col';row.append(header);
   }
   const head=node('thead');head.append(row);table.append(head);
   const body=node('tbody');
   for(const pair of pairs.slice(0,24)){
    const tr=node('tr');tr.append(node('td',name(pair.x??pair.xColumnId??pair[0])),node('td',name(pair.y??pair.yColumnId??pair[1])));body.append(tr);
   }
   table.append(body);wrapper.append(table);status.append(wrapper);
   if(n.truncated||pairs.length>24)status.append(node('p','Showing the first '+Math.min(pairs.length,24)+' of '+n.pairCount+' pairs.'));
  }
  summary();
 }
 function summary(){
  if(!draft)return;
  const names=roles().filter(rule=>rule.min||draft.roles[rule.id]?.length).map(rule=>
   rule.label+' ('+(draft.roles[rule.id]?.length??0)+'/'+rule.max+')'
  );
  el('summary').textContent=[source.name+' · v'+source.version,schema.label,...names,
   policyLabels[draft.policies.missingValues]??labelWords(draft.policies.missingValues),
   policyLabels[draft.policies.observationOrder]??labelWords(draft.policies.observationOrder)].join(' · ');
 }
 function renderAdvanced(){
  const holder=el('role-options');holder.replaceChildren();
  const cfg=schema.options??{},opts=draft.options??={},order=draft.policies.observationOrder==='column-order';
  function control(id,label,values){
   const input=values?node('select'):node('input');
   const caption=node('label',label);input.id='vs-option-'+id;caption.htmlFor=input.id;
   if(values){
    input.append(option('','Choose an option'));
    for(const value of values)input.append(Array.isArray(value)?option(...value):option(value,labelWords(value)));
   }else{input.type='number';input.min='1';input.max='500000';input.step='1';}
   input.value=opts[id]??'';
   input.addEventListener('change',()=>{
    if(!input.value)delete opts[id];else opts[id]=values?input.value:Number(input.value);
    if(id==='subgroupMode'&&input.value!=='fixed')delete opts.subgroupSize;
    changed();renderPairing();
    if(id==='subgroupMode'||id==='timeTies'){renderAdvanced();document.getElementById(input.id)?.focus();}
    if(id==='colourMode'&&roleId==='colour')refreshPage();
   });
   holder.append(caption,input);
  }
  const assignedOrder=[...new Set(['order','time','eventTime'].flatMap(role=>draft.roles[role]??[]))].map(id=>[id,columnLabel(id)]);
  if(cfg.colourModes?.length)control('colourMode','Colour interpretation',cfg.colourModes);
  if(cfg.weightModes?.length)control('weightType','Weight interpretation',cfg.weightModes);
  if(cfg.subgroupModes?.length){
   control('subgroupMode','Subgroup method',cfg.subgroupModes);
   if(opts.subgroupMode==='fixed')control('subgroupSize','Observations per subgroup');
   control('subgroupOrder','Subgroup order',['source-order','column-order']);
   control('missingSubgroup','Missing subgroup',['exclude-and-report','reject']);
  }
  if(cfg.timeTiePolicies?.length)control('timeTies','Duplicate timestamps',cfg.timeTiePolicies);
  if(order){
   if(assignedOrder.length)control('orderColumnId','Primary order variable',assignedOrder);
   control('orderDirection','Order direction',[['asc','Ascending'],['desc','Descending']]);
  }
  if((order||opts.timeTies==='require-secondary')&&assignedOrder.length)control('secondaryOrderColumnId','Secondary order variable',assignedOrder);
  el('advanced').hidden=holder.children.length===0;
 }
 function renderDraft(){
  el('editor').hidden=!draft;
  if(!draft){updateButtons();return;}
  const all=roles();
  roleId=all.some(x=>x.id===roleId)?roleId:all.find(x=>x.min>0)?.id??all[0]?.id;
  setOptions('analysis',schemas.map(item=>[item.id,item.label]),schema.id);
  setOptions('role',all.map(item=>[item.id,item.label+(item.min>0?' · required':'')]),roleId);
  renderRoles();pairingIntent();
  const supported=schemaPolicies(),policyKeys={missing:'missingValues',invalid:'invalidValues',censored:'censoredValues',order:'observationOrder'};
  for(const [key,specKey] of Object.entries(policyKeys)){
   setOptions(key,supported[key],draft.policies[specKey],item=>policyLabels[item]??labelWords(item));
  }
  renderAdvanced();summary();renderVariables();updateButtons();
 }
 function sourcePicker(names,chosen){
  const activeId=chosen?.datasetId,listed=names.some(item=>item.id===activeId);
  setOptions('dataset',[[ '', 'Choose a dataset' ],...names.map(d=>[d.id,d.name]),
   ...(!listed&&activeId&&source?[[activeId,source.name]]:[])],activeId??'');
  const max=names.find(d=>d.id===activeId)?.version??chosen?.version??0;
  latestVersion=max;
  setOptions('version',Array.from({length:max},(_,i)=>[String(max-i),'v'+(max-i)+(i===0?' · current':' · historical')]),String(chosen?.version??max));
  const dataset=source;
  el('pin').textContent=dataset?dataset.name+' · v'+dataset.version+(dataset.version<max?' · Historical version':'')+
   ((dataset.origin??names.find(item=>item.id===dataset.datasetId)?.origin)==='derived'?' · Derived dataset':'')+
   ' · '+dataset.rowCount+' rows × '+dataset.columnCount+' variables':'Choose an exact source dataset and version.';
 }
 const clearPage=()=>{offset=0;total=0;visible=[];selected.clear();cursor=0;};
 function setDraft(value,data,analysis){
  source=data;schema=analysis;columnIndex=new Map((data?.columns??[]).map(column=>[column.id,column]));
  draft=value?clone(value):newDraft();validated=lastReview=null;clearPage();el('diagnostics').replaceChildren();
  sourcePicker(workspace?.datasets??[],toPin(source));renderDraft();
 }
 async function loadWorkspace(opts,current){
  const list=await api.manageDatasets({action:'list'},opts);
  if(!current())return;
  workspace=list;sourcePicker(list.datasets,toPin(source));
 }
 async function ensureSchemas(opts,current){
  if(!schemas.length){
   const result=await request('schemas',{},opts);
   if(!current())return;
   schemas=result.schemas;
   setOptions('analysis',schemas.map(s=>[s.id,s.label]),schema?.id??'scatter');
  }
 }
 async function schemaFor(id,opts){
  const response=await request('schema',{analysisId:id},opts);
  return response.schema??response;
 }
 function chosenSchema(opts){
  const id=el('analysis').value||schema?.id||schemas[0]?.id;
  return schema?.id===id?schema:schemaFor(id,opts);
 }
 function adopt(data,{historical=false}={}){
  if(!ready||!followWorkspace)return;
  if(!data){
   stop();source=draft=null;clearPage();sourcePicker(workspace?.datasets??[],null);renderDraft();return;
  }
  if(samePin(toPin(data),toPin(source))){
   if(historical&&latestVersion===data.version){latestVersion++;el('pin').textContent=data.name+' · v'+data.version+' · Historical version';}
   return;
  }
  source=data;draft=validated=lastReview=null;clearPage();
  sourcePicker(workspace?.datasets??[],toPin(source));renderDraft();
  run('Loading dataset and variables…',async(opts,current)=>{
   await ensureSchemas(opts,current);
   if(!current())return;
   const nextSchema=await chosenSchema(opts);
   if(!current())return;
   await loadWorkspace(opts,current);
   if(!current())return;
   if(historical&&latestVersion<=data.version)latestVersion=data.version+1;
   setDraft(null,data,nextSchema);
   await browserPage(opts,current);
  });
 }
 function setSource(id,version){
  if(!id)return;
  followWorkspace=false;
  run('Loading dataset version…',async(opts,current)=>{
   const data=await api.metadata({datasetId:id,version},opts);
   if(!current())return;
   const nextSchema=await chosenSchema(opts);
   if(!current())return;
   setDraft(null,data,nextSchema);await browserPage(opts,current);
  });
 }
 function issuesFor(result){
  const issues=el('diagnostics');issues.replaceChildren();
  for(const [key,label] of [['errors','Errors'],['warnings','Warnings'],['notices','Notices']]){
   if(!result[key]?.length)continue;
   const heading=node('h4',label),list=node('ul');
   for(const item of result[key].slice(0,40)){
    const label=item.roleId?roles().find(r=>r.id===item.roleId)?.label??item.roleId:'';
    list.append(node('li',[label,item.columnId?columnLabel(item.columnId):'',item.message??labelWords(item.code??item)].filter(Boolean).join(' · ')));
   }
   issues.append(heading,list);
  }
  const d=result.diagnostics;
  if(d){
   const rows=d.rows??d.totalRows??d.inspectedRows??d.scannedRows;
   const inspected=d.examinedRows??rows;
   if(Number.isInteger(inspected))issues.append(node('p',labelWords(d.mode??'')+' eligibility review · '+inspected+' of '+(d.totalRows??inspected)+' source rows examined.'));
   if(d.pairs?.length)issues.append(diagnosticTable('Observation eligibility by pair',['Pair','Eligible','Excluded','Missing','Invalid','Unresolved','Censored'],d.pairs.slice(0,24).map(pair=>[
    [pair.x,pair.y].filter(Boolean).map(columnLabel).join(' → ')||'Selection',pair.eligible,pair.excluded,pair.counts?.missing,pair.counts?.invalid,pair.counts?.unresolved,pair.counts?.censored])));
   if(d.roleChecks?.length)issues.append(diagnosticTable('Eligible observations by role',['Role and variable','Eligible','Missing','Invalid','Censored','Rule violations'],d.roleChecks.slice(0,48).map(role=>[
    (roles().find(rule=>rule.id===role.roleId)?.label??labelWords(role.roleId))+' · '+columnLabel(role.columnId),role.eligible,role.missing,role.invalid,role.censored,role.violations])));
  }
  if(result.remapping?.length)issues.append(diagnosticTable('Column remapping',['Source column ID','Target column ID','Outcome','Type or unit changes'],result.remapping.slice(0,96).map(item=>[
   item.from,item.to??'Unmapped',labelWords(item.status),[item.typeChanged?'Type changed':null,item.unitChanged?'Unit changed':null].filter(Boolean).join(', ')||'None'])));
 }
 function diagnosticTable(caption,headers,values){
  const wrapper=node('div');wrapper.className='pp-table-scroll pp-vs-diagnostic-table';wrapper.tabIndex=0;
  wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label',caption);
  const table=node('table'),head=node('thead'),header=node('tr'),body=node('tbody');table.append(node('caption',caption));
  for(const label of headers){const th=node('th',label);th.scope='col';header.append(th);}head.append(header);table.append(head);
  for(const array of values){const row=node('tr');for(const value of array)row.append(node('td',value??'—'));body.append(row);}
  table.append(body);wrapper.append(table);return wrapper;
 }
 function validResult(result){return result.errors?.length===0&&result.status!=='invalid'&&result.status!=='unavailable';}
 function publishConfirmed(specification){
  const confirmed=configuration.commit(specification,schema);confirmedSource=source;confirmedSchema=schema;
  const columns=new Map(Object.values(confirmed.roles).flat().map(id=>[id,columnIndex.get(id)]));
  onConfirm(confirmed,{datasetName:source.name,sourceRows:source.rowCount,schemaLabel:schema.label,columns});
 }
 function review(confirm){
  if(!draft)return;
  if(confirm&&!canConfirm()){
   say('This workspace already has '+MAX_SAVED_ANALYSES+' analysis configurations. Open an existing analysis to edit it.');
   return;
  }
  const snapshot=clone(draft),signature=selectionSignature();
  run(confirm?'Confirming selection…':'Validating selection…',async(opts,current)=>{
   const result=await request(confirm?'confirm':'validate',{specification:snapshot},opts);
   if(!current()||selectionSignature()!==signature)return;
   issuesFor(result);
   lastReview=result;validated=validResult(result)?result:null;
   renderRoles();renderPairing();
   if(!validated){say('Review the selection issues before confirming.');return;}
   if(confirm){
    publishConfirmed(result.specification??snapshot);
    say('Selection confirmed for '+source.name+' · v'+source.version+'.');
   }else say('Selection reviewed. You can confirm this configuration.');
  });
 }
 function cancel(){
  stop();validated=lastReview=null;
  if(configuration.get()){
   setDraft(configuration.draft(),confirmedSource,confirmedSchema);refreshPage();
  }else if(editorInitial){
   setDraft(editorInitial.specification,editorInitial.source,editorInitial.schema);refreshPage();
  }else{
   draft=newDraft();clearPage();renderDraft();refreshPage();
  }
  el('diagnostics').replaceChildren();say('Unconfirmed edits discarded.');el('analysis').focus();onCancel();
 }
 function restore(raw,mappings,acknowledgeChanges=false,confirmedState=false){
  const remap=mappings!==undefined;
  return run(remap?'Reviewing remapping…':'Restoring configuration…',async(opts,current)=>{
   await ensureSchemas(opts,current);
   if(!current())return;
   const serialized=typeof raw==='string'?raw:JSON.stringify(raw);
   const result=await request(remap?'remap':'restore',remap?{serialized,datasetPin:toPin(source),mappings,acknowledgeChanges}:{serialized},opts);
   if(!current())return;
   if(!result.specification||!validResult(result)){
    issuesFor(result);
    say(result.errors?.[0]?.message??'Review the reported configuration dependencies.');
    return;
   }
   const configuration=result.specification,data=await api.metadata(configuration.datasetPin,opts);
   if(!current())return;
   const analysis=await schemaFor(configuration.analysisId,opts);
   if(!current())return;
   followWorkspace=false;setDraft(configuration,data,analysis);
   editorInitial={specification:freeze(clone(configuration)),source:data,schema:analysis};
   await browserPage(opts,current);
   if(current()){
    issuesFor(result);
    if(confirmedState){
     publishConfirmed(configuration);
     say('Saved selection restored for '+source.name+' · v'+source.version+'. You can edit its roles and policies.');
    }else say((remap?'Configuration remapped':'Configuration restored')+' as an editable draft. Review it before confirming.');
   }
  });
 }

 setOptions('type',[['all','All variables'],...Object.entries(typeLabels),['selected','Selected'],['unselected','Unselected']],'all');
 setOptions('sort',[['source','Dataset column order'],['name','Alphabetical'],['type','By type'],['selected-first','Selected first']],'source');
 el('dataset').addEventListener('change',()=>{
  const dataset=workspace?.datasets.find(item=>item.id===el('dataset').value);
  if(dataset)setSource(dataset.id,dataset.version);
 });
 el('refresh-datasets').addEventListener('click',()=>run('Loading datasets…',async(opts,current)=>{
  await ensureSchemas(opts,current);
  if(!current())return;
  await loadWorkspace(opts,current);
  if(current())say('Dataset list refreshed.');
 }));
 el('follow').addEventListener('click',()=>run('Loading workspace selection…',async(opts,current)=>{
  await ensureSchemas(opts,current);
  if(!current())return;
  await loadWorkspace(opts,current);
  if(!current())return;
  followWorkspace=true;
  const pin=toPin(workspace?.active);
  if(!pin){setDraft(null,null,schema);say('Choose a dataset.');return;}
  const data=await api.metadata(pin,opts);
  if(!current())return;
  const analysis=await chosenSchema(opts);
  if(!current())return;
  setDraft(null,data,analysis);await browserPage(opts,current);
 }));
 el('version').addEventListener('change',()=>setSource(el('dataset').value,Number(el('version').value)));
 el('analysis').addEventListener('change',()=>{
  const id=el('analysis').value;
  run('Loading analysis roles…',async(opts,current)=>{
   const analysis=await schemaFor(id,opts);
   if(!current())return;
   roleId=null;setDraft(null,source,analysis);el('diagnostics').replaceChildren();
   await browserPage(opts,current);
   if(current()&&!source)say('Choose a dataset.');
  });
 });
 el('role').addEventListener('change',()=>{
  roleId=el('role').value;
  if(roles().find(rule=>rule.id===roleId)?.min===0)el('more-roles').open=true;
  renderRoles();refreshPage(true);
 });
 el('search').addEventListener('input',()=>{
  stop();debounce=setTimeout(()=>{debounce=null;refreshPage(true);},125);
 });
 for(const id of ['type','sort','eligible'])el(id).addEventListener('change',()=>refreshPage(true));
 el('prev').addEventListener('click',()=>{offset=Math.max(0,offset-PAGE_SIZE);selected.clear();refreshPage();el('variables').focus();});
 el('next').addEventListener('click',()=>{offset+=PAGE_SIZE;selected.clear();refreshPage();el('variables').focus();});
 el('variables').addEventListener('keydown',event=>{
  const index=cursor;
  if(event.key==='ArrowDown'||event.key==='ArrowUp'||event.key==='Home'||event.key==='End'){
   event.preventDefault();selectCurrent(event.key==='Home'?0:event.key==='End'?visible.length-1:index+(event.key==='ArrowDown'?1:-1),true);
  }else if((event.key===' '||event.key==='Enter')&&visible[index]){
   event.preventDefault();if(event.key===' ')toggle(visible[index]);else assign([visible[index].id]);
  }
 });
 el('add').addEventListener('click',()=>{assign([...selected]);el('variables').focus();});
 el('page').addEventListener('click',()=>{
  selected=new Set(visible.filter(canAssign).map(column=>column.id));renderVariables();el('variables').focus();
 });
 el('mode').addEventListener('change',()=>{
  const mode=el('mode').value,presentation=draft.pairing.presentation;
  draft.pairing={mode,presentation,...(mode==='custom'?{pairs:[]}:{})};changed();renderPairing();
 });
 el('presentation').addEventListener('change',()=>{draft.pairing.presentation=el('presentation').value;changed();renderPairing();});
 el('add-pair').addEventListener('click',()=>{
  const x=el('custom-x').value,y=el('custom-y').value,pairs=draft.pairing.pairs??=[];
  if(!x||!y||pairs.some(p=>p.x===x&&p.y===y)){say('Choose a new combination of assigned variables.');return;}
  if(pairs.length>=256){say('At most 256 custom pairs can be entered.');return;}
  pairs.push({x,y});changed();renderPairing();
 });
 el('preview-pairs').addEventListener('click',()=>{
  const specification=clone(draft),signature=selectionSignature();
  run('Building pair preview…',async(opts,current)=>{
   const result=await request('pair',{specification,limit:24},opts);
   if(!current()||selectionSignature()!==signature)return;
   lastReview=result.pairingSummary?result:{pairingSummary:result};renderPairing();
   say(result.errors?.find(issue=>['INVALID_PAIRING','PAIRING_LIMIT'].includes(issue.code))?.message??'Pair preview loaded.');
  });
 });
 for(const [key,specKey] of Object.entries({missing:'missingValues',invalid:'invalidValues',censored:'censoredValues',order:'observationOrder'}))
  el(key).addEventListener('change',()=>{draft.policies[specKey]=el(key).value;changed();renderAdvanced();renderPairing();});
 el('validate').addEventListener('click',()=>review(false));
 el('confirm').addEventListener('click',()=>review(true));
 el('cancel').addEventListener('click',cancel);
 el('reset').addEventListener('click',()=>{
  changed();draft=newDraft();clearPage();el('search').value='';el('type').value='all';el('eligible').checked=false;
  renderDraft();refreshPage();el('search').focus();
 });
 el('export').addEventListener('click',()=>run('Serializing confirmed selection…',async(opts,current)=>{
  const result=await request('serialize',{specification:configuration.get()},opts);
  if(!current())return;
  if(!result.serialized){issuesFor(result);say(result.errors?.[0]?.message??'Review the reported configuration dependencies.');return;}
  el('serialized').value=result.serialized;el('serialized').focus();el('serialized').select();say('Confirmed configuration is ready to copy.');
 }));
 el('restore').addEventListener('click',()=>{if(el('serialized').value.trim())restore(el('serialized').value);else say('Paste a selection configuration first.');});
 el('remap').addEventListener('click',()=>{
  const text=el('serialized').value.trim();if(!text||!source){say('Paste a configuration and select a target dataset version.');return;}
  let mappings;
  try{mappings=el('mappings').value.trim()?JSON.parse(el('mappings').value):[];}
  catch{say('Column mappings must be a JSON array.');return;}
  restore(text,mappings,el('ack-mapping').checked);
 });
 return Object.freeze({
  adopt,
  willSelect(pin){if(followWorkspace&&!samePin(toPin(pin),toPin(source)))stop();},
  edit:restore,
  newSelection(){
   editorInitial=null;
   followWorkspace=true;
   setDraft(null,null,schema);
   return run('Loading workspace selection…',async(opts,current)=>{
    await ensureSchemas(opts,current);
    if(!current())return;
    await loadWorkspace(opts,current);
    if(!current())return;
    const pin=toPin(workspace?.active);
    const data=pin?await api.metadata(pin,opts):null;
    if(!current())return;
    const analysis=await chosenSchema(opts);
    if(!current())return;
    setDraft(null,data,analysis);
    await browserPage(opts,current);
    if(current())say(data?'Choose variables for the new analysis.':'Choose a dataset.');
   });
  },
  restoreWorkspaceState(specification){
   if(!specification)return;
   followWorkspace=false;
   return restore(specification,undefined,false,true);
  },
  getConfirmed:configuration.get,
  cancel,
  invalidate(datasetId){
   if(configuration.get()?.datasetPin?.datasetId!==datasetId)return;
   configuration.clear();confirmedSource=confirmedSchema=null;
   updateButtons();
  },
  show(state){
   const allowed=state==='ready';
   if(allowed===ready)return;
   ready=allowed;root.hidden=!ready;
   if(ready){
    run('Loading datasets and analysis schemas…',async(opts,current)=>{
     await ensureSchemas(opts,current);
     if(!current())return;
     await loadWorkspace(opts,current);
     if(current())say('Choose a dataset and analysis.');
    });
    return;
   }
   stop();configuration.clear();schema=source=draft=workspace=confirmedSource=confirmedSchema=validated=lastReview=editorInitial=null;
   columnIndex.clear();
   roleId=null;schemas=[];followWorkspace=true;clearPage();
   for(const id of ['dataset','version','analysis','variables','roles','extra-roles','custom-pairs','custom-x','custom-y','pair-preview','variable-detail','diagnostics','role-options'])
    el(id).replaceChildren();
   for(const id of ['status','pin','count','summary','role-hint'])el(id).textContent='';
   el('serialized').value='';el('mappings').value='';el('ack-mapping').checked=false;el('search').value='';el('editor').hidden=true;updateButtons();
  }
 });
}
