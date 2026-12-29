import {registerWorkspaceSample} from './workspace-navigation.mjs';

const order={
 recent:(a,b)=>b.updatedAt.localeCompare(a.updatedAt),
 name:(a,b)=>a.name.localeCompare(b.name),created:(a,b)=>b.createdAt.localeCompare(a.createdAt),
 rows:(a,b)=>b.rowCount-a.rowCount,columns:(a,b)=>b.columnCount-a.columnCount,
 source:(a,b)=>a.sourceKind.localeCompare(b.sourceKind)
};
const operationNames={import:'Registered',duplicate:'Duplicated',replacement:'Replacement',metadata:'Metadata revision',derived:'Cell revision'};
const validationNames={unchecked:'Unchecked',sampled:'Sampled inference',inferred:'Full inference',exact:'Exact validation'};
const integer=n=>n.toLocaleString();
const date=value=>new Date(value).toLocaleString();
const pinOf=dataset=>({id:dataset.id,version:dataset.version});
const same=(a,b)=>a?.id===b?.id&&a?.version===b?.version;

export function createDatasetManagerView({document,api,explorer,onWorkspaceChange=()=>{},onReveal=()=>{}}){
 const root=document.getElementById('pp-dataset-manager');
 const ids=['status','search','sort','refresh','cancel','usage','empty','sample','list','caption','rows','details','detail-title','pin',
  'open','validation','latest','actions','rename','duplicate','replace','delete','description','schema-caption','schema','schema-prev','schema-next',
  'history-caption','history','history-prev','history-next','lineage','dialog','form','dialog-title','impact','affected','name-wrap','name',
  'source-wrap','source','dialog-status','dismiss','confirm'];
 const el=Object.fromEntries(ids.map(id=>[id,document.getElementById('dm-'+id)]));
 const node=(tag,content)=>{
  const item=document.createElement(tag);
  if(content!==undefined)item.textContent=content;
  return item;
 };
 const createButton=(label,click)=>{
  const button=node('button',label);button.type='button';button.addEventListener('click',click);return button;
 };
 const say=message=>{el.status.textContent=message;};
 const request=(action,args={},signal)=>api.manageDatasets({action,...args},{signal});
 let ready=false,generation=0,active=null,workspace=null,detail=null,adopted=null;
 let desired=null,refreshQueued=false,action=null,dialogTrigger=null,columns=0,history=0;

 function controls(){
  const busy=active!==null,modal=el.dialog.open;
  el.cancel.hidden=!busy||modal;
  el.refresh.disabled=el.sample.disabled=busy;
  el.details.setAttribute('aria-busy',String(busy&&!modal));
  const pinned=detail?.dataset;
  const current=pinned?.version===pinned?.latestVersion;
  for(const id of ['open','validation','latest','duplicate'])el[id].disabled=busy||!pinned;
  for(const id of ['rename','delete','replace'])el[id].disabled=busy||!pinned||!current||
   id==='replace'&&workspace?.datasets.length<2;
  el.confirm.disabled=busy||!action||action.kind==='delete'&&!action.preview?.canDelete||
   action.kind==='replace'&&!action.source;
  el.name.disabled=el.source.disabled=busy;
 }
 function finishQueue(){
  if(desired){const planned=desired;desired=null;select(planned.pin,planned.focus,planned.focusDetails,planned.renameTrigger,planned.onSelected);return;}
  if(refreshQueued){refreshQueued=false;refresh();}
 }
 function run(task,{message='Checking workspace…',restoreDialog=false}={}){
  if(!ready||active)return;
  const controller=new AbortController(),ticket=generation;
  const current=()=>ready&&ticket===generation&&active===controller;
  const from=document.activeElement;
  active=controller;controls();
  if(el.dialog.open)el['dialog-status'].textContent=message;
  else say(message);
  if(!el.dialog.open&&root.contains(from)&&from.disabled&&!el.cancel.hidden)el.cancel.focus({preventScroll:true});
  return Promise.resolve().then(()=>task(controller.signal,current)).catch(error=>{
   if(!current())return;
   const text=error?.code==='ABORTED'?'Dataset operation cancelled.':error?.message??'Dataset operation failed.';
   if(el.dialog.open)el['dialog-status'].textContent=text;
   else say(text);
  }).finally(()=>{
   if(!current())return;
   const returnFocus=document.activeElement===el.cancel;
   active=null;controls();
   if(returnFocus){
    if(from?.isConnected&&!from.disabled&&!from.closest('[hidden]'))from.focus({preventScroll:true});
    else if(!el.details.hidden)el['detail-title'].focus({preventScroll:true});
    else el.refresh.focus({preventScroll:true});
   }
   if(restoreDialog&&el.dialog.open&&document.activeElement===document.body)el.dismiss.focus();
   finishQueue();
  });
 }
 function listRows(){
  const focused=document.activeElement?.dataset?.datasetId;
  el.rows.replaceChildren();
  el.list.hidden=!workspace?.datasets.length;
  el.empty.hidden=!workspace||workspace.datasets.length>0;
  if(!workspace)return;
  const query=el.search.value.toLowerCase().trim();
  const sets=workspace.datasets.filter(dataset=>dataset.name.toLowerCase().includes(query)||
   dataset.sourceKind.toLowerCase().includes(query)).sort(order[el.sort.value]);
  const used=workspace.resources,limits=workspace.limits;
  el.usage.textContent=integer(used.datasets)+' of '+limits.datasets+' datasets · '+integer(used.logicalCells)+' of '+
   integer(limits.cells)+' logical cells · '+(used.trackedBytes/1048576).toFixed(2)+' MiB of tracked storage';
  el.caption.textContent=sets.length+' of '+workspace.datasets.length+' datasets shown';
  if(!sets.length&&!el.list.hidden){
   const row=node('tr'),cell=node('td','No dataset matches this search.');cell.colSpan=7;row.append(cell);el.rows.append(row);
  }
  const byName=new Map();
  for(const dataset of workspace.datasets)byName.set(dataset.name,(byName.get(dataset.name)??0)+1);
  for(const dataset of sets){
   const row=node('tr'),name=node('th');
   name.scope='row';
   const label=dataset.name+(byName.get(dataset.name)>1?' · '+dataset.id.slice(0,8):'');
   const pick=createButton(label,()=>select(pinOf(dataset)));
   pick.dataset.datasetId=dataset.id;
   if(workspace.active?.id===dataset.id)pick.setAttribute('aria-current','true');
   name.append(pick);row.append(name);
   const current=workspace.active?.id===dataset.id?'Active v'+workspace.active.version:'';
   for(const value of [dataset.sourceKind+' · '+dataset.origin,integer(dataset.rowCount)+' × '+integer(dataset.columnCount),
    'v'+dataset.version,validationNames[dataset.validation],date(dataset.updatedAt),current])row.append(node('td',value));
   el.rows.append(row);
   if(focused===dataset.id)pick.focus({preventScroll:true});
  }
 }
 function line(list,text){list.append(node('li',text));}
 function detailRows(){
  const focusedVersion=document.activeElement?.dataset?.version;
  el.details.hidden=!detail;
  if(!detail)return;
  const item=detail.dataset,source=item.source;
  el['detail-title'].textContent=item.name;
  el.pin.textContent='Viewing v'+item.version+(item.version<item.latestVersion?' · Historical version (read-only)':' · Current version')+
   ' · Dataset '+item.id.slice(0,8);
  el.latest.hidden=item.version===item.latestVersion;
  el.description.replaceChildren();
  const add=(key,value)=>{el.description.append(node('dt',key),node('dd',value));};
  add('Dimensions',integer(item.rowCount)+' rows × '+integer(item.columnCount)+' columns');
  add('Source',source.kind+(source.filename?' · '+source.filename:''));
  for(const [key,label] of [['sheet','Worksheet'],['table','Table'],['range','Range'],['encoding','Encoding'],['delimiter','Delimiter']])
   if(source[key]!==undefined)add(label,source[key]==='\t'?'Tab':source[key]);
  add('Created',date(item.createdAt));add('Modified',date(item.updatedAt));
  add('Schema',String(item.schemaVersion));
  add('Validation',validationNames[detail.validation?.mode??'unchecked']);
  if(detail.validation?.counts){
   add('Cell observations',integer(detail.validation.cellsEvaluated)+' evaluated · '+
    Object.entries(detail.validation.counts).map(([key,value])=>integer(value)+' '+key).join(' · '));
  }
  if(item.validationPolicy)add('Dataset policy','Locale '+item.validationPolicy.numericLocale+' · Dates '+item.validationPolicy.dateFormat+
   ' · '+item.validationPolicy.missingIndicators+' missing indicators');
  add('Tracked storage',integer(detail.resources.trackedBytes)+' bytes incl. shared buffers for this dataset’s versions');
  el.schema.replaceChildren();
  for(const column of detail.columns.items){
   const row=node('tr'),name=node('th',column.name);name.scope='row';name.title=column.id;row.append(name);
   for(const value of [column.type,column.inferred??'—',column.unit??'—',column.policyOverride?'Column override':'Inherited'])row.append(node('td',value));
   el.schema.append(row);
  }
  el['schema-caption'].textContent=(detail.columns.offset+1)+'–'+(detail.columns.offset+detail.columns.items.length)+' of '+detail.columns.total+' columns';
  el['schema-prev'].disabled=columns===0;el['schema-next'].disabled=columns+24>=detail.columns.total;
  el.history.replaceChildren();
  for(const item of detail.history.items){
   const row=node('tr'),heading=node('th'),button=createButton('Version '+item.version,()=>select({id:detail.dataset.id,version:item.version},null,true));
   button.dataset.version=String(item.version);
   heading.scope='row';if(item.version===detail.dataset.version)button.setAttribute('aria-current','true');
   heading.append(button);row.append(heading);
   const changes=[item.nameChanged?'Name':'',item.schemaChanged?'Schema':'',item.policyChanged?'Validation policy':''].filter(Boolean).join(', ');
   for(const value of [date(item.date),operationNames[item.operation]??item.operation,changes||'—',item.current?'Current':'Historical'])
    row.append(node('td',value));
   el.history.append(row);
   if(focusedVersion===button.dataset.version)button.focus({preventScroll:true});
  }
  el['history-caption'].textContent=detail.history.total+' retained versions';
  el['history-prev'].disabled=history===0;el['history-next'].disabled=history+20>=detail.history.total;
  el.lineage.replaceChildren();
  const lineage=detail.lineage;
  if(lineage.source)line(el.lineage,(lineage.source.shared?'Shared storage source: ':'Source provenance: ')+
   lineage.source.name+' · v'+lineage.source.version+' · '+lineage.source.id.slice(0,8));
  else line(el.lineage,'Original registered source.');
  for(const parent of lineage.transformationParents??[])if(parent.id!==lineage.source?.id)
   line(el.lineage,'Transformation input: '+parent.name+' · v'+parent.version+' · '+parent.id.slice(0,8));
  if(lineage.replaces)line(el.lineage,'Linked predecessor: '+lineage.replaces.name+' · v'+lineage.replaces.version);
  for(const dependent of lineage.dependents)
   line(el.lineage,dependent.name+' · v'+dependent.version+' · '+dependent.relation+' link to '+dependent.via.slice(0,8)+' v'+dependent.parentVersion);
  if(!lineage.dependents.length)line(el.lineage,'No linked datasets depend on this dataset.');
  for(const consumer of detail.impact.consumers)line(el.lineage,'Registered consumer: '+consumer);
  controls();
 }
 async function view(pin,signal,isCurrent,focus,nextWorkspace=workspace,paging={columns,history}){
  if(!pin){
   if(isCurrent()){workspace=nextWorkspace;onWorkspaceChange(workspace);listRows();detail=null;adopted=null;el.details.hidden=true;explorer.adopt(null);}
   return isCurrent();
  }
  const value=await request('details',{pin,columns:{offset:paging.columns},history:{offset:paging.history}},signal);
  if(!isCurrent()||desired)return false;
  const historical=value.dataset.version!==value.dataset.latestVersion;
  const isDifferent=!same(adopted,pin)||adopted?.historical!==historical;
  let dataset=null;
  if(isDifferent)dataset=await api.metadata({datasetId:pin.id,version:pin.version});
  if(!isCurrent()||desired)return false;
  if(isDifferent&&!explorer.canSwitch()){
   say('Workspace selection changed. Save or discard the current Data Explorer edit to refresh.');
   return false;
  }
  workspace=nextWorkspace;onWorkspaceChange(workspace);columns=paging.columns;history=paging.history;
  listRows();detail=value;detailRows();
  // Opening a worksheet shows its rows. Revealing the whole explorer would open the worksheet tools as well.
  if(focus)onReveal(document.getElementById(focus==='validation'?'pv-panel':'pe-scroll'));
  if(isDifferent){
   adopted={...pin,historical};explorer.adopt(dataset,{historical,focus});
  }else if(focus)document.getElementById(focus==='validation'?'pv-panel':'pp-explorer').focus();
  return true;
 }
 function select(pin,focus=null,focusDetails=false,renameTrigger=null,onSelected){
  if(!ready||!pin)return;
  if(!explorer.canSwitch()){say('Save or discard the current Data Explorer edit first.');return;}
  if(active){desired={pin,focus,focusDetails,renameTrigger,onSelected};return;}
  if(!same(detail?.dataset,pin)){columns=0;history=0;}
  let selectedForRename=false;
  return run(async(signal,current)=>{
   await request('select',{pin},signal);
   if(!current())return;
   refreshQueued=true;
   if(desired)return;
   const next=await request('list',{},signal);
   if(!current()||desired)return;
   if(!same(workspace?.active,next.active)&&!explorer.canSwitch()){
    say('Workspace selection changed. Save or discard the current Data Explorer edit to refresh.');
    return;
   }
   const presented=await view(next.active,signal,current,focus,next);
   if(!presented||!current()||desired)return;
   refreshQueued=false;
   say('Dataset selection updated.');
   if(same(detail?.dataset,pin))onSelected?.();
   selectedForRename=Boolean(renameTrigger)&&same(detail?.dataset,pin);
   if(focusDetails)el['detail-title'].focus({preventScroll:true});
  }).then(()=>{
   if(ready&&!active&&selectedForRename&&same(detail?.dataset,pin)&&!el.rename.disabled)begin('rename',renameTrigger);
  });
 }
 function refresh(){
  if(!ready)return;
  if(active||el.dialog.open){refreshQueued=true;return;}
  run(async(signal,current)=>{
   const startingPin=explorer.getWorkspaceState()?.datasetPin;
   // A worksheet edit can publish a new revision while this refresh still holds an older list.
   function stillCurrent(){
    if(!current())return false;
    if(same(startingPin,explorer.getWorkspaceState()?.datasetPin))return true;
    refreshQueued=true;
    return false;
   }
   const next=await request('list',{},signal);
   if(!stillCurrent()||desired)return;
   if(!same(workspace?.active,next.active)){columns=0;history=0;}
   const presented=await view(next.active,signal,stillCurrent,null,next);
   if(presented&&current()&&!desired)say(next.datasets.length?'Workspace ready.':'Workspace is empty.');
  });
 }
 function page(axis,delta){
  if(!detail||active)return;
  const paging={columns,history};
  paging[axis]+=delta;
  const before=document.activeElement;
  run(async(signal,current)=>{
   await view(pinOf(detail.dataset),signal,current,null,workspace,paging);
   if(current()){
    say(axis==='columns'?'Schema columns updated.':'Versions updated.');
    if(before?.disabled)el[axis==='columns'?'schema-caption':'history-caption'].closest('.pp-table-scroll').focus({preventScroll:true});
   }
  });
 }
 function closeDialog(){
  if(el.dialog.open)el.dialog.close();
  action=null;
  el.name.value='';el.source.replaceChildren();el.impact.textContent='';el.affected.replaceChildren();
  el['dialog-status'].textContent='';
  if(dialogTrigger?.isConnected&&!dialogTrigger.disabled&&!dialogTrigger.closest('[hidden]'))dialogTrigger.focus();
  else if(ready)(el.details.hidden?el.refresh:el['detail-title']).focus();
  dialogTrigger=null;
  if(ready&&!active&&refreshQueued){refreshQueued=false;refresh();}
 }
 function describeImpact(impact){
  el.affected.replaceChildren();
  if(!impact)return;
  for(const dependent of impact.directs)line(el.affected,dependent.name+' · v'+dependent.version);
  if(impact.transitiveCount>impact.directs.length)line(el.affected,impact.transitiveCount+' linked datasets including indirect dependents.');
  if(impact.consumerCount)line(el.affected,impact.consumerCount+' registered consumers rely on this dataset.');
 }
 function begin(kind,trigger=document.activeElement,targetWorksheet){
  const dataset=targetWorksheet??detail?.dataset;
  if(!ready||!dataset||active||el.dialog.open)return;
  if(!explorer.canSwitch()){say('Save or discard the current Data Explorer edit first.');return;}
  const pin=pinOf(dataset);
  action={kind,pin,expectedVersion:dataset.latestVersion};
  dialogTrigger=trigger;
  el['dialog-title'].textContent={rename:'Rename dataset',duplicate:'Duplicate dataset',replace:'Create linked replacement',delete:targetWorksheet?'Delete worksheet':'Delete dataset'}[kind];
  el.confirm.textContent={rename:'Save name',duplicate:'Create duplicate',replace:'Review replacement',delete:targetWorksheet?'Delete worksheet and versions':'Delete dataset and versions'}[kind];
  el['name-wrap'].hidden=kind==='delete';el['source-wrap'].hidden=kind!=='replace';
  el.name.required=kind!=='delete';
  const suffix=kind==='duplicate'?' copy':kind==='replace'?' replacement':'';
  el.name.value=dataset.name.slice(0,4096-suffix.length)+suffix;
  const label=dataset.name+' · '+dataset.id.slice(0,8);
  el.impact.textContent=label+' · v'+dataset.version+
   (kind==='delete'?' · Checking deletion impact.':kind==='replace'?' · Choose an existing source snapshot.':' · Existing versions remain available.');
  if(kind==='replace'){
   for(const candidate of workspace.datasets.filter(item=>item.id!==pin.id)){
    const option=node('option',candidate.name+' · v'+candidate.version+' · '+candidate.id.slice(0,8));
    option.value=candidate.id;el.source.append(option);
   }
   const other=workspace.datasets.find(item=>item.id===el.source.value);
   action.source=other?pinOf(other):null;
  }
  el.dialog.showModal();controls();
  if(kind==='delete'||kind==='replace')el.dismiss.focus();else el.name.focus();
  if(!['delete','replace'].includes(kind))describeImpact(detail.impact);
  if(kind==='delete')run(async(signal,current)=>{
   const impact=await request('deletePreview',{pin},signal);
   if(!current()||!action)return;
   action.preview=impact;describeImpact(impact);
   el.impact.textContent='Delete '+label+' and '+impact.versions+' retained version(s). '+
    integer(impact.resources.logicalCells)+' logical cells are associated with this dataset. '+
    (impact.canDelete?'This action is permanent in this workspace.':impact.blockedBySavedResults?
     'Remove this worksheet’s saved results before deleting it.':'Remove its dependent datasets or consumers first.')+
    (impact.active?' The workspace selects the earliest remaining dataset.':'');
   el['dialog-status'].textContent='';controls();
  },{restoreDialog:true});
 }
 el.search.addEventListener('input',listRows);
 el.sort.addEventListener('change',listRows);
 el.refresh.addEventListener('click',refresh);
 el.cancel.addEventListener('click',()=>active?.abort());
 el.sample.addEventListener('click',()=>{
  if(!explorer.canSwitch()){say('Save or discard the current Data Explorer edit first.');return;}
  run(async(signal,current)=>{
   await registerWorkspaceSample(api,signal);
   if(current())refreshQueued=true;
  });
 });
 for(const [control,focus] of [['open','explorer'],['validation','validation']])
  el[control].addEventListener('click',()=>{if(detail)select(pinOf(detail.dataset),focus);});
 el.latest.addEventListener('click',()=>{if(detail)select({id:detail.dataset.id,version:detail.dataset.latestVersion});});
 for(const [control,axis,delta] of [['schema-prev','columns',-24],['schema-next','columns',24],['history-prev','history',-20],['history-next','history',20]])
  el[control].addEventListener('click',()=>page(axis,delta));
 for(const kind of ['rename','duplicate','replace','delete'])el[kind].addEventListener('click',()=>begin(kind));
 el.dismiss.addEventListener('click',()=>{active?.abort();closeDialog();});
 el.dialog.addEventListener('cancel',event=>{event.preventDefault();active?.abort();closeDialog();});
 el.source.addEventListener('change',()=>{
  if(action?.kind!=='replace')return;
  const chosen=workspace.datasets.find(item=>item.id===el.source.value);
  action.source=chosen?pinOf(chosen):null;action.preview=null;
  el.confirm.textContent='Review replacement';el.affected.replaceChildren();
  el.impact.textContent='Review the replacement source and its effects before saving.';
  controls();
 });
 el.form.addEventListener('submit',event=>{
  event.preventDefault();
  if(!action||el.confirm.disabled)return;
  const pending=action,name=el.name.value;
  run(async(signal,current)=>{
   const {kind,pin,source,preview,expectedVersion}=pending;
   if(kind==='replace'&&!preview){
    const result=await request('replacementPreview',{pin,source},signal);
    if(!current()||action!==pending)return;
    pending.preview=result;describeImpact(result.impact);
    el.impact.textContent='Create a linked successor to '+result.target.name+' · '+result.target.id.slice(0,8)+
     ' from '+result.source.name+' v'+result.source.version+'. '+
     result.schemaDifferences+' column differences · '+integer(result.targetRows)+' → '+integer(result.sourceRows)+
     ' rows. '+(result.datasetPolicyChanged?'Dataset validation defaults differ. ':'')+
     'The successor gets new row and column IDs. Its two linked parents and their versions are retained and protected from deletion while it exists.';
    el.confirm.textContent='Confirm linked replacement';el['dialog-status'].textContent='Replacement reviewed.';
    return;
   }
   const requestKey=pending.requestKey??=crypto.randomUUID().replace(/-/g,'');
   const args=kind==='rename'?{pin,name}:kind==='duplicate'?{pin,expectedVersion,name,requestKey}:
    kind==='replace'?{pin,source,name,requestKey,confirmed:true}:{pin,confirmed:true};
   await request(kind,args,signal);
   if(current()){
    refreshQueued=true;
    if(action===pending)closeDialog();
    say('Dataset operation complete.');
   }
  },{restoreDialog:true});
 });
 return Object.freeze({
  refresh,
  select,
  // Renames without the dialog. Resolves to a message when it could not.
  async rename(id,name){
   for(let wait=0;active&&wait<100;wait++)await new Promise(resolve=>setTimeout(resolve,50));
   const dataset=workspace?.datasets.find(item=>item.id===id);
   if(!ready||!dataset)return 'This worksheet is no longer available.';
   if(active||el.dialog.open)return 'Wait for the current dataset operation to finish.';
   if(!explorer.canSwitch())return 'Save or discard the current worksheet edit before renaming a worksheet.';
   let problem='The worksheet could not be renamed.';
   await run(async(signal,current)=>{
    try{await request('rename',{pin:pinOf(dataset),name},signal);problem='';}
    catch(error){problem=error?.message??problem;throw error;}
    if(current()){refreshQueued=true;say('Worksheet renamed.');}
   });
   return problem;
  },
  reviewWorksheetDeletion(id,trigger){
   const worksheet=workspace?.datasets.find(dataset=>dataset.id===id);
   if(!ready||!worksheet)return 'This worksheet is no longer available.';
   if(active||el.dialog.open)return 'Wait for the current dataset operation to finish.';
   if(!explorer.canSwitch())return 'Save or discard the current worksheet edit before deleting a worksheet.';
   begin('delete',trigger,worksheet);
   return '';
  },
  show(state){
   const allowed=state==='ready';
   if(ready===allowed)return;
   ready=allowed;root.hidden=!allowed;generation++;
   if(allowed){refresh();return;}
   active?.abort();active=null;workspace=detail=adopted=desired=null;onWorkspaceChange(null);
   refreshQueued=false;columns=history=0;closeDialog();
   for(const id of ['rows','description','schema','history','lineage'])el[id].replaceChildren();
   for(const id of ['usage','pin','detail-title','caption','schema-caption','history-caption','dialog-title','status'])el[id].textContent='';
   el.search.value='';el.sort.value='recent';
   el.details.hidden=el.empty.hidden=el.list.hidden=true;el.actions.open=false;
   controls();
  }
 });
}
