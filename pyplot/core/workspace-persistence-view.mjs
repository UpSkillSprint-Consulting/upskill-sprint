import {DataError} from './data-error.mjs';
import {workspaceSaveProgressPhase,WORKSPACE_SAVE_TOTAL} from './workspace-save-progress.mjs';
import {createWorkspaceCloudView} from './workspace-cloud-view.mjs';
import {setWorkspaceControlDisabled} from './workspace-control.mjs';

const AUTO_DELAY=1800,AUTO_INTERVAL=5000;
const conflictCodes=new Set(['WORKSPACE_CONFLICT','WORKSPACE_REVISION_CONFLICT','REVISION_CONFLICT','VERSION_CONFLICT']);
const saveProgressMessages={serializing:'Serializing workspace…',validating:'Validating workspace…',writing:'Writing workspace…',committing:'Committing workspace revision…'};
const cancelled=error=>error?.code==='ABORTED'||error?.name==='AbortError';
const validName=value=>value.trim().length>0&&value.trim().length<=100;
const shortId=value=>String(value??'').slice(0,8);
const size=value=>Number.isFinite(value)?new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value/1024)+' KiB':'—';
const date=value=>Number.isFinite(new Date(value).getTime())?
 new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'—';

export function createWorkspacePersistenceView({document,api,captureConfiguration,applyConfiguration,canReplace,setReplacing,cloud,onNameChange=()=>{},onSaveState=()=>{}}){
 const root=document.getElementById('pp-workspace-persistence');
 if(!root)return Object.freeze({show(){},changed(){}});
 const win=document.defaultView,el=id=>document.getElementById('wp-'+id);
 const node=(tag,label)=>{const n=document.createElement(tag);if(label!==undefined)n.textContent=label;return n;};
 let ready=false,local=false,autosave=false,active=null,loadedRevision=null,operation=null,epoch=0;
 let dirty=false,changes=0,lastSave=0,items=[],history=[],historyWorkspace=null,prompt=null,trigger=null;
 let timer=null,conflicted=false,queryPending=false,autoBlocked=false,retrySave=null;
 let viewState=null,suspended=null,replacementGeneration=0;
 const request=(action,args={},options)=>api.workspacePersistence({action,...args},options);
 const cloudView=createWorkspaceCloudView({document,cloud,run,ask,request,captureConfiguration,canReplace,
  isReady:()=>ready&&!suspended,isBusy:()=>Boolean(operation)||Boolean(suspended),isLocal:()=>local,isDirty:()=>dirty,
  getVersion:()=>changes,onControlsChanged:()=>{update();listRows();},
  async onRestore(result,remote,current){
   await applyConfiguration(result,current);
   if(!current())return;
   useReplacement(result);
   el('name').value=remote.name;
   focus(el('title'),false);
  },
  onSave(remote,version){
   if(!local&&version===changes){dirty=false;el('name').value=remote.name;}
  },
  onDetach(){if(!active){dirty=true;changes++;}},
  onLocalCopy:fetchList
 });

 function say(message){el('status').textContent=message;}
 function problem(message){el('error').textContent=message;el('error').hidden=!message;}
 function clearTimer(){if(timer!==null){win.clearTimeout(timer);timer=null;}}
 const stillCurrent=ticket=>ready&&ticket===epoch;
 function update(){
  onNameChange(el('name').value);
  const busy=Boolean(operation),recovering=Boolean(suspended);
  const wait=busy?'Wait for the workspace operation to finish.':recovering?'Retry workspace recovery first.':'';
  root.setAttribute('aria-busy',String(busy));
  const cloudActive=cloudView.active;
  el('mode').textContent=local?(cloudActive?'Browser-local saving enabled · Cloud revision linked':'Browser-local saving enabled'):
   cloudActive?'Cloud workspace':'Session only';
  el('dirty').textContent=dirty?'Unsaved changes':active?'Saved locally':cloudActive?'Saved to cloud':'No unsaved changes';
  onSaveState(dirty||active||cloudActive?el('dirty').textContent:'');
  el('revision').textContent=active?'Saved revision '+shortId(loadedRevision??active.revision):cloudActive?'Cloud revision '+shortId(cloudActive.revision):'';
  el('consent').hidden=local;
  el('library').hidden=!local;
  setWorkspaceControlDisabled(el('consent-check'),wait);
  setWorkspaceControlDisabled(el('enable'),wait||(!el('consent-check').checked?'Agree to store copies in this browser first.':''));
  el('session-only').hidden=!local;
  el('autosave-label').hidden=!local||!active;
  el('autosave').checked=autosave;
  for(const id of ['new','export','export-mode','export-compatible','name','refresh','session-only','autosave'])setWorkspaceControlDisabled(el(id),wait);
  setWorkspaceControlDisabled(el('save'),wait||(!local?'Enable browser-local saving first.':conflicted?'Open the latest revision or use Save As to create a separate copy.':''));
  setWorkspaceControlDisabled(el('save-as'),wait||(!local?'Enable browser-local saving first.':''));
  if(el('import'))setWorkspaceControlDisabled(el('import'),wait);
  el('cancel').hidden=!busy||operation.committed;
  el('progress').hidden=!busy;
  el('retry').hidden=!recovering&&!conflicted&&!autoBlocked;
  el('retry').textContent=recovering?'Retry workspace recovery':'Retry or refresh saved workspaces';
  setWorkspaceControlDisabled(el('retry'),busy?wait:'');
  for(const id of ['search','sort'])setWorkspaceControlDisabled(el(id),recovering?'Retry workspace recovery first.':'');
  for(const control of root.querySelectorAll('#wp-rows button, #wp-history button'))
   setWorkspaceControlDisabled(control,wait);
  cloudView.update();
 }
 function schedule(){
  clearTimer();
  if(!ready||suspended||!dirty||!autosave||!active||operation||conflicted||autoBlocked)return;
  timer=win.setTimeout(()=>{timer=null;void save(false,true);},Math.max(AUTO_DELAY,AUTO_INTERVAL-(Date.now()-lastSave)));
 }
 function changed(){
  if(!ready)return;
  dirty=true;
  changes++;
  retrySave=null;
  autoBlocked=false;
  update();schedule();
 }
 function makeButton(label,handler,disabled=false){
  const button=node('button',label);button.type='button';button.disabled=disabled;button.addEventListener('click',handler);
  return button;
 }
 function focus(target,preventScroll=true){
  if(!target?.isConnected||target.disabled||target.closest('[hidden]'))return false;
  target.focus({preventScroll});
  return document.activeElement===target;
 }
 function findFocus(container,key){
  return key?[...container.querySelectorAll('[data-wp-focus]')].find(control=>control.dataset.wpFocus===key):null;
 }
 function closePrompt(){
  if(el('dialog').open)el('dialog').close();
  const returnTo=trigger;trigger=null;prompt=null;
  focus(returnTo);
 }
 function ask({title,message,button,name,run},source=document.activeElement){
  if(!ready||operation)return;
  if(el('dialog').open)closePrompt();
  prompt={run,requiresName:name!==undefined};trigger=source;
  el('dialog-title').textContent=title;
  el('dialog-note').textContent=message;
  el('dialog-name-label').hidden=name===undefined;
  el('dialog-name').required=name!==undefined;
  el('dialog-name').setCustomValidity('');
  el('dialog-name').value=name??'';
  el('dialog-confirm').textContent=button;
  el('dialog').showModal();
  focus(name===undefined?el('dialog-cancel'):el('dialog-name'));
 }
 function invalidate(){
  clearTimer();epoch++;
  operation?.controller.abort();operation=null;
  setReplacing(false);
  historyWorkspace=null;history=[];
  closePrompt();
 }
 async function run(message,job,{returnFocus=document.activeElement,progress=false,replacing=false,saveProgress=false}={}){
  if(!ready||operation)return;
  const focusWasInWorkspace=root.contains(document.activeElement);
  const returnFocusKey=returnFocus?.dataset.wpFocus;
  clearTimer();problem('');say(message);
  const activeOperation={controller:new AbortController(),committed:false},ticket=epoch;
  let announcedPhase;
  operation=activeOperation;
  if(replacing)setReplacing(true);
  const current=()=>stillCurrent(ticket)&&operation===activeOperation;
  const options={signal:activeOperation.controller.signal,onProgress:(completed,total)=>{
   if(!current()||!progress||!Number.isFinite(completed)||!Number.isFinite(total)||total<=0)return;
   el('progress').max=total;el('progress').value=completed;
   if(saveProgress&&total===WORKSPACE_SAVE_TOTAL){
    const phase=workspaceSaveProgressPhase(completed);
    if(announcedPhase!==phase){announcedPhase=phase;say(saveProgressMessages[phase]);}
    return;
   }
   say(message+' '+Math.min(100,Math.floor(100*completed/total))+'%');
  }};
  el('progress').removeAttribute('value');update();
  const committed=()=>{if(current()){activeOperation.committed=true;update();}};
  try{return await job(options,current,committed);}
  catch(error){
   if(!current())return;
   if(cancelled(error)){say('Operation cancelled.');return;}
   if(local&&error?.code==='LOCAL_WORKSPACE_CONSENT_REQUIRED'){
    dirty=dirty||Boolean(active);
    local=autosave=conflicted=autoBlocked=false;
    active=null;loadedRevision=null;retrySave=null;items=[];historyWorkspace=null;history=[];queryPending=false;
    el('consent-check').checked=false;
    problem('Browser-local saving is no longer enabled. Your current workspace remains open. Enable local saving again or export a portable copy.');
    say('Session only.');return;
   }
   conflicted=conflicted||conflictCodes.has(error?.code);
   if(conflicted)problem('Conflict detected. Open the latest revision or save a separate copy. Your current changes are still here.');
   else problem(error?.message??'The workspace operation failed.');
   say(conflicted?'Save conflict.':'Workspace operation failed.');
  }finally{
   if(current()){
    operation=null;
    if(replacing)setReplacing(false);
    update();listRows();historyRows();schedule();
    const focused=document.activeElement;
    if(focused===el('cancel')||focusWasInWorkspace&&(focused===document.body||focused?.closest('[hidden]')||focused?.disabled)){
     if(!focus(findFocus(root,returnFocusKey)??returnFocus,false))focus(el('title'),false);
    }
    if(queryPending&&local){queryPending=false;void refresh(false);}
   }
  }
 }
 function configureActions(row,opened){
  const actions=node('details'),summary=node('summary','Actions for '+row.name),group=node('div');
  actions.dataset.wpWorkspace=row.id;actions.open=opened;
  summary.dataset.wpFocus=row.id+':summary';
  group.className='pp-explorer-controls';
  group.append(
   makeButton('Open',event=>openPrompt(row,null,event.currentTarget)),
   makeButton('History',()=>void viewHistory(row)),
   makeButton('Rename',event=>ask({title:'Rename saved workspace',message:'Change the local workspace name. Its analytical data and revision history remain available.',button:'Rename',name:row.name,
    run:name=>void mutate('localRename',{id:row.id,name,expectedRevision:row.revision,requestId:crypto.randomUUID()},'Workspace renamed.')},event.currentTarget)),
   makeButton('Duplicate',event=>ask({title:'Duplicate saved workspace',message:'Copy this saved revision to a new local workspace. The original stays on this device.',button:'Duplicate',name:(row.name+' copy').slice(0,100),
    run:name=>void mutate('localDuplicate',{id:row.id,name,expectedRevision:row.revision,requestId:crypto.randomUUID()},'Workspace duplicated.')},event.currentTarget)),
   makeButton('Delete',event=>ask({title:'Delete this local workspace?',message:'This removes this workspace’s saved revisions and data from this browser. Portable files and copies on other devices stay available.',button:'Delete saved workspace',
    run:()=>void mutate('localRemove',{id:row.id,expectedRevision:row.revision,confirmed:true},'Local workspace deleted.')},event.currentTarget))
  );
  ['open','history','rename','duplicate','delete'].forEach((id,index)=>{group.children[index].dataset.wpFocus=row.id+':'+id;});
  if(cloudView.canCopyLocal()){
   const copy=makeButton('Copy to cloud',event=>cloudView.copyLocal(row,event.currentTarget));
   copy.dataset.wpFocus=row.id+':cloud-copy';
   group.append(copy);
  }
  actions.append(summary,group);return actions;
 }
 function listRows(){
  const tbody=el('rows'),focused=document.activeElement?.dataset.wpFocus;
  const open=new Set([...tbody.querySelectorAll('details[open]')].map(details=>details.dataset.wpWorkspace));
  tbody.replaceChildren();
  el('list').hidden=!local||!items.length;
  el('no-results').hidden=!local||items.length>0;
  for(const row of items){
   const tr=node('tr'),name=node('th',row.name);name.scope='row';tr.append(name);
   for(const value of ['Browser-local',date(row.updatedAt),String(row.datasetCount??0),size(row.byteLength),shortId(row.revision)])tr.append(node('td',value));
   const actions=node('td');actions.append(configureActions(row,open.has(row.id)));tr.append(actions);
   if(operation||suspended)for(const button of actions.querySelectorAll('button'))
    setWorkspaceControlDisabled(button,operation?'Wait for the workspace operation to finish.':'Retry workspace recovery first.');
   tbody.append(tr);
  }
  if(focused)focus(findFocus(tbody,focused));
 }
 function historyRows(){
  const container=el('history'),focused=document.activeElement?.dataset.wpFocus;
  container.replaceChildren();
  el('history-panel').hidden=!local||!historyWorkspace;
  if(!historyWorkspace)return;
  el('history-title').textContent='Saved revisions for '+historyWorkspace.name;
  if(!history.length){container.append(node('li','No compatible revisions available.'));return;}
  for(const revision of history){
   const item=node('li'),label=shortId(revision.id)+' · '+date(revision.createdAt)+' · '+String(revision.datasetCount??0)+' datasets';
   const open=makeButton('Open revision '+shortId(revision.id),event=>openPrompt(historyWorkspace,revision.id,event.currentTarget));
   setWorkspaceControlDisabled(open,operation?'Wait for the workspace operation to finish.':suspended?'Retry workspace recovery first.':'');
   open.dataset.wpFocus=historyWorkspace.id+':revision:'+revision.id;
   item.append(node('span',label+' '),open);
   container.append(item);
  }
  if(focused)focus(findFocus(container,focused));
 }
 async function fetchList(opts,current){
  const rows=await request('localList',{search:el('search').value.trim(),sort:el('sort').value},opts);
  if(current()){
   items=Array.isArray(rows)?rows:[];
   listRows();
  }
 }
 function refresh(announce=true){
  if(!ready||suspended||!local)return;
  if(operation){queryPending=true;return;}
  return run('Loading saved workspaces…',async(opts,current)=>{
   await fetchList(opts,current);
   if(current())say(announce?'Saved workspaces refreshed.':'Saved workspace list updated.');
  },{returnFocus:el('refresh')});
 }
 function viewHistory(row){
  return run('Checking saved revisions…',async(opts,current)=>{
   const result=await request('localHistory',{id:row.id},opts);
   if(!current())return;
   historyWorkspace=row;history=Array.isArray(result)?result:[];
   historyRows();el('history-panel').open=true;
   say('Choose a saved revision to restore.');focus(el('history-panel').querySelector('summary'),false);
  });
 }
 function useReplacement(result){
  cloudView.clearSelection?.();
  replacementGeneration=result.generation;
  active=result.workspace??null;loadedRevision=result.revision?.id??active?.revision??null;
  el('name').value=active?.name??'Untitled workspace';
  dirty=conflicted=autoBlocked=autosave=false;retrySave=null;changes++;
  if(result.action==='new'){
   local=false;items=[];historyWorkspace=null;history=[];el('consent-check').checked=false;
  }
 }
 function openPrompt(row,revision,source){
  if(!canReplace())return;
  const runOpen=()=>void run('Validating and restoring workspace…',async(opts,current,committed)=>{
   const result=await request('localRestore',{id:row.id,confirmed:true,...(revision?{revision}:{})},opts);
   if(!current())return;
   if(result?.status!=='restored')throw new DataError('RESTORE_FAILED','The saved workspace could not be restored.');
   committed();
   await applyConfiguration(result,current);
   if(!current())return;
   useReplacement(result);
   say('Workspace restored. Review the saved configuration before preparing new analytical results.');
   focus(el('title'),false);
  },{returnFocus:source,progress:true,replacing:true});
  if(!dirty){runOpen();return;}
  ask({title:'Open another saved workspace?',message:'Current unsaved changes will be replaced only after the saved revision is validated. You can cancel to save your current work first.',button:'Open saved workspace',run:runOpen},source);
 }
 function mutate(action,args,message){
  return run('Updating saved workspace…',async(opts,current)=>{
   const result=await request(action,args,opts);
   if(!current())return;
   if(action==='localRemove'&&active?.id===args.id){
    active=null;loadedRevision=null;autosave=false;
    // Data remain live even though their last saved copy was deleted.
    dirty=true;changes++;
   }
   if(action==='localRemove'&&historyWorkspace?.id===args.id){historyWorkspace=null;history=[];}
   const updated=result?.workspace??result;
   if(action==='localRename'&&active?.id===args.id&&updated?.id===args.id){active=updated;el('name').value=active.name;}
   await fetchList(opts,current);
   if(current())say(message);
  });
 }
 function save(asCopy=false,automatic=false,copyName=null){
  if(!local||suspended||operation||conflicted&&!asCopy||!canReplace())return;
  const name=(copyName??el('name').value).trim();
  if(!validName(name)){problem('Enter a workspace name with up to 100 characters.');focus(el('name'));return;}
  const snapshot=changes,configuration=captureConfiguration(),previous=asCopy?null:active;
  const saveKey=JSON.stringify([previous?.id??null,previous?.revision??null,name,configuration,snapshot]);
  const requestId=retrySave?.key===saveKey?retrySave.id:crypto.randomUUID();
  retrySave={key:saveKey,id:requestId};
  return run(automatic?'Preparing workspace for autosave…':'Preparing workspace…',async(opts,current,committed)=>{
   let result;
   try{
    result=await request('localSave',{...(previous?{id:previous.id}:{}),name,expectedRevision:previous?.revision??null,
     requestId,configuration},opts);
   }catch(error){if(!cancelled(error))autoBlocked=true;throw error;}
   if(!current())return;
   if(!result?.workspace||!result?.revision)throw new DataError('SAVE_FAILED','No committed workspace revision was returned.');
   committed();
   active=result.workspace;loadedRevision=result.revision.id;lastSave=Date.now();
   retrySave=null;conflicted=autoBlocked=false;dirty=changes!==snapshot;
   if(!dirty)el('name').value=active.name;
   say(dirty?'A revision was saved locally. Newer changes remain unsaved.':automatic?'Autosave committed locally.':'Workspace saved locally.');
   await fetchList({signal:undefined},current).catch(()=>{});
  },{returnFocus:automatic?document.activeElement:el(asCopy?'save-as':'save'),progress:true,saveProgress:true});
 }
 function exportWorkspace(){
  const mode=el('export-mode').value,compatible=el('export-compatible').checked;
  const privacyMessage=mode==='configuration'?
   'This file will contain configuration and dataset references. Keep it private if it identifies your datasets.':
   'This unencrypted file can contain raw observations. Keep it private and share it only with people authorized to see the data.';
  ask({title:'Export a portable workspace?',message:privacyMessage+(compatible?' This compatible copy keeps the latest analysis configuration and excludes other saved analyses, result documents, and layout preferences.':''),
   button:'Export file',run:()=>void run('Checking portable workspace…',async(opts,current)=>{
    let datasetIds;
    const configuration={...captureConfiguration()};
    if(compatible){
     delete configuration.results;
     delete configuration.analyses;
    }
    if(mode==='selected'){
     const selected=configuration.explorer?.datasetPin?.datasetId;
     if(!selected)throw new DataError('NO_ACTIVE_DATASET','Choose a dataset in Data Explorer before exporting a selected dataset.');
     datasetIds=[selected];
    }
    const result=await request('capture',{confirmed:true,configuration,mode,...(compatible?{compatible:true}:{}),...(datasetIds?{datasetIds}:{})},opts);
    if(!current())return;
    if(!(result?.blob instanceof Blob))throw new DataError('EXPORT_FAILED','No portable workspace file was returned.');
    const link=node('a'),url=win.URL.createObjectURL(result.blob);
    link.href=url;link.download=compatible?'pyplot-workspace-compatible.ppw':'pyplot-workspace.ppw';document.body.append(link);link.click();link.remove();
    win.setTimeout(()=>win.URL.revokeObjectURL(url),1000);
    say('Portable workspace export created.');
   },{returnFocus:el('export'),progress:true})});
 }
 el('import')?.addEventListener('change',event=>{
  const file=event.target.files?.[0];
  event.target.value='';
  if(!file||!canReplace()||operation)return;
  ask({title:'Open a portable workspace?',message:'Open '+file.name+'? PyPlot will validate this file before replacing the workspace. Unsaved changes will be lost. Only open files you trust.',
   button:'Open workspace file',run:()=>void run('Validating workspace file…',async(opts,current,committed)=>{
    const result=await request('importPortable',{blob:file,confirmed:true},opts);
    if(!current())return;
    if(result?.status!=='restored')throw new DataError('RESTORE_FAILED','Could not open this workspace.');
    committed();
    await applyConfiguration(result,current);
    if(!current())return;
    useReplacement(result);
    el('name').value=file.name.replace(/\.ppw$/i,'').slice(0,100)||'Imported workspace';
    dirty=true;
    say('Workspace file opened. Save a copy to keep it in this browser.');
    focus(el('title'),false);
   },{returnFocus:el('import'),progress:true,replacing:true})});
 });
 function newWorkspace(){
  if(!canReplace())return;
  const discard=()=>void run('Opening a new session workspace…',async(opts,current,committed)=>{
   const result=await request('new',{confirmed:true},opts);
   if(!current())return;
   committed();
   await applyConfiguration(result,current);
   if(!current())return;
   useReplacement(result);
   say('New session-only workspace. Saved copies are still on this device.');focus(el('title'),false);
  },{replacing:true});
  if(dirty)ask({title:'Start a new workspace?',message:'Unsaved changes in the current workspace will be replaced. Previously saved local workspaces stay available.',button:'Start new workspace',run:discard});
  else discard();
 }

 function resumeWorkspace(){
  const resume=suspended;
  if(!resume)return;
  return run('Checking the workspace after authorization recovery…',async(opts,current)=>{
   const {replacement,consent}=await request('recoveryState',{},opts);
   if(!current())return;
   const changedWorkspace=replacement&&replacement.generation!==replacementGeneration;
   await applyConfiguration(changedWorkspace?replacement:{configuration:resume.configuration},current);
   if(!current())return;
   if(changedWorkspace){
    useReplacement(replacement);
    const cloudRestored=cloudView.resumeRestore?.(replacement);
    if(cloudRestored)el('name').value=cloudRestored.name;
   }
   else if(resume.pending){dirty=true;autosave=false;}
   if(local&&!consent){active=null;loadedRevision=null;autosave=false;retrySave=null;}
   local=consent;
   if(local)await fetchList(opts,current);
   if(!current())return;
   suspended=null;
   say('Workspace available again after authorization recovery.');
  },{replacing:true});
 }
 el('consent-check').addEventListener('change',update);
 el('enable').addEventListener('click',()=>{
  if(!el('consent-check').checked)return;
  void run('Checking local storage…',async(opts,current)=>{
   const result=await request('localEnable',{consent:true},opts);
   if(!current())return;
   if(result?.status!=='enabled')throw new DataError('STORAGE_UNAVAILABLE','Browser-local saving is unavailable.');
   local=true;el('consent-check').checked=false;await fetchList(opts,current);
   if(current()){say('Browser-local saving enabled. Choose Save to store this workspace.');focus(el('title'),false);}
  },{returnFocus:el('enable')});
 });
 el('session-only').addEventListener('click',()=>ask({
  title:cloud?'Stop browser-local saving?':'Return to session-only operation?',
  message:cloud?'Saved browser copies and any upload checkpoint stay on this device. Cloud settings stay active until you stop cloud use.':
   'New changes will remain in memory. Saved local copies can still be opened when you explicitly enable local storage again.',
  button:cloud?'Stop browser-local saving':'Use session only',
  run:()=>void run('Stopping local writes…',async(opts,current)=>{
   await request('localDisable',{},opts);
   if(!current())return;
   local=autosave=conflicted=autoBlocked=false;active=null;loadedRevision=null;retrySave=null;
   items=[];historyWorkspace=null;history=[];el('consent-check').checked=false;
   say(cloud?'Browser-local saving stopped. Saved browser copies remain on this device.':'Session only. Saved local copies remain on this device.');
   const focused=document.activeElement;
   if(focused===document.body||focused===el('session-only')||focused===el('cancel')||el('dialog').contains(focused))
    focus(el('title'),false);
  })}));
 el('new').addEventListener('click',newWorkspace);
 el('save').addEventListener('click',()=>void save());
 el('save-as').addEventListener('click',()=>ask({title:'Save a separate workspace',message:'Create a local copy of this workspace and its analytical configuration.',button:'Save separate copy',name:el('name').value,
  run:name=>void save(true,false,name)}));
 el('retry').addEventListener('click',()=>{if(suspended){void resumeWorkspace();return;}if(conflicted){void refresh();return;}autoBlocked=false;void save();});
 el('cancel').addEventListener('click',()=>{
  if(!operation||operation.committed)return;
  autoBlocked=true;operation.controller.abort();say('Cancelling before commit…');
 });
 el('name').addEventListener('input',changed);
 el('autosave').addEventListener('change',()=>{autosave=el('autosave').checked;say(autosave?'Autosave enabled for this saved workspace.':'Autosave off. Use Save to commit changes.');schedule();});
 el('refresh').addEventListener('click',()=>void refresh());
 el('filter').addEventListener('submit',event=>{event.preventDefault();void refresh();});
 el('export').addEventListener('click',exportWorkspace);
 el('dialog').addEventListener('cancel',event=>{event.preventDefault();closePrompt();});
 el('dialog-cancel').addEventListener('click',closePrompt);
 el('dialog-name').addEventListener('input',()=>el('dialog-name').setCustomValidity(''));
 el('dialog-form').addEventListener('submit',event=>{
  event.preventDefault();const next=prompt,name=el('dialog-name').value.trim();
  if(!next)return;
  if(next.requiresName&&!validName(name)){
   el('dialog-name').setCustomValidity('Enter a workspace name with up to 100 characters.');
   el('dialog-name').reportValidity();
   return;
  }
  closePrompt();next.run(name);
 });
 const hasUnsavedWorkspace=()=>(dirty||cloudView.hasPending)&&(ready||viewState==='suspended');
 win.addEventListener('upskill:before-signout',event=>{
  if(hasUnsavedWorkspace()&&!win.confirm('Sign out and discard unsaved PyPlot workspace changes?'))event.preventDefault();
 });
 win.addEventListener('beforeunload',event=>{
  if(!hasUnsavedWorkspace())return;
  event.preventDefault();event.returnValue='';
 });

 return Object.freeze({
  changed,
  show(state){
   if(viewState===state)return;
   const recovered=viewState==='suspended'&&state==='ready';
   viewState=state;
   if(state==='suspended'&&!suspended)suspended={configuration:captureConfiguration(),pending:!!operation};
   ready=state==='ready';root.hidden=!ready;invalidate();
   if(state==='suspended')return;
   if(recovered){void resumeWorkspace();return;}
   cloudView.reset();
   suspended=null;replacementGeneration=0;
   local=dirty=autosave=conflicted=autoBlocked=queryPending=false;
   active=null;loadedRevision=null;retrySave=null;items=[];changes++;
   el('name').value='Untitled workspace';
   el('export-compatible').checked=false;
   el('session-only').textContent=cloud?'Stop browser-local saving':'Use session only';
   el('consent-check').checked=false;el('search').value='';el('sort').value='updated';
   problem('');say(ready?'Session only. Enable browser-local saving or export a portable copy.':'');
   update();listRows();historyRows();
  }
 });
}
