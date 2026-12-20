import {setWorkspaceControlDisabled} from './workspace-control.mjs';

const retryable=new Set(['ABORTED','CLOUD_TRANSPORT_UNAVAILABLE','CLOUD_RATE_LIMITED','WORKSPACE_SAVE_INCOMPLETE','CLOUD_VALIDATOR_UNAVAILABLE','AUTH_SUSPENDED']);

export function createWorkspaceCloudView({document,cloud,run,ask,request,captureConfiguration,onRestore,onSave,onDetach,onLocalCopy,
 canReplace,isReady,isBusy,isLocal,isDirty,getVersion,onControlsChanged}){
 const el=id=>document.getElementById('wp-cloud'+(id?'-'+id:''));
 if(!cloud||!el())return {update(){},reset(){},canCopyLocal:()=>false};
 const win=document.defaultView;
 const label=(tag,text)=>{const element=document.createElement(tag);element.textContent=text;return element;};
 const note=document.getElementById('wp-portable-note');
 let enabled=false,consent=false,retain=false,selected=null,restoring=null,pending=null,conflict=false,retryAt=0,retryTimer;
 const online=()=>win.navigator.onLine!==false;
 const say=message=>{el('status').textContent=message;};
 const eligible=()=>!('role' in cloud)||['administrator','premium'].includes(cloud.role);
 const hasConsent=()=>eligible()&&enabled&&consent;
 const button=(name,action,{key,upload=false,local=false}={})=>{
  const control=label('button',name);control.type='button';control.dataset.cloudAction='';
  control.dataset.wpFocus=key;
  if(upload)control.dataset.cloudUpload='';
  if(local)control.dataset.cloudLocal='';
  control.addEventListener('click',action);
  return control;
 };
 function update(){
  const busy=isBusy();
  const wait=busy?'Wait for the workspace operation to finish.':'';
  const contact=wait||(!online()?'Reconnect before using cloud workspaces.':'');
  const consentNeeded=!hasConsent()?'Allow workspace uploads to this account first.':'';
  const pendingUpload=pending?'Retry or discard the pending upload first.':'';
  const upload=contact||consentNeeded||pendingUpload;
  el('enable').hidden=!isReady()||enabled||!eligible();
  const allowance=el('allowance');
  if(allowance)allowance.textContent=cloud.role==='premium'?'50 MB per account, including revision history and pending uploads.':
   '512 MiB per administrator, including revision history and pending uploads.';
  setWorkspaceControlDisabled(el('enable'),contact);
  if(note)note.textContent=!eligible()?'Open a .ppw file to transfer your workspace between browser profiles.':online()?'Open .ppw files locally. Cloud uploads require separate consent.':
   'Offline. Reconnect before using cloud workspaces.';
  el().hidden=!enabled||!eligible();
  el('consent').checked=consent;
  setWorkspaceControlDisabled(el('consent'),wait);
  if(!isLocal())retain=false;
  el('retain-label').hidden=!isLocal();
  el('retain').checked=retain;
  setWorkspaceControlDisabled(el('retain'),wait||consentNeeded||pendingUpload);
  setWorkspaceControlDisabled(el('refresh'),contact);
  setWorkspaceControlDisabled(el('save'),upload);
  setWorkspaceControlDisabled(el('copy'),contact||consentNeeded||(!conflict?pendingUpload:''));
  el('retry').hidden=!pending||conflict;
  setWorkspaceControlDisabled(el('retry'),contact||consentNeeded||(Date.now()<retryAt?'Wait for the cloud service retry delay.':''));
  el('recover').hidden=!isLocal()||Boolean(pending);
  setWorkspaceControlDisabled(el('recover'),contact);
  el('discard').hidden=!pending;
  setWorkspaceControlDisabled(el('discard'),contact);
  setWorkspaceControlDisabled(el('stop'),wait||pendingUpload);
  for(const control of el().querySelectorAll('[data-cloud-action]')){
   setWorkspaceControlDisabled(control,contact||('cloudUpload' in control.dataset?upload:'')||
    ('cloudLocal' in control.dataset&&!isLocal()?'Enable browser-local saving before copying.':''));
  }
 }
 function reset(){
  enabled=consent=retain=conflict=false;pending=selected=restoring=null;
  retryAt=0;win.clearTimeout(retryTimer);
  el('items').replaceChildren();el('revisions').replaceChildren();el('history').hidden=true;
  say('');update();
 }
 const canCopyLocal=()=>enabled&&consent&&online()&&!pending;

 function perform(message,action,options={}){
  return run(message,async(opts,current,committed)=>{
   try{
    if(!online())throw new Error('Offline. Reconnect to use cloud workspaces.');
    const store=cloud.createStore(current,hasConsent);
    await action(store,opts,current,committed);
   }catch(error){
    if(!current())return;
    if(error.code==='CLOUD_PERSISTENCE_DISABLED'||error.code==='ACCESS_DENIED'){
     if(selected)onDetach();
     reset();
     throw new Error('Cloud workspaces are unavailable for this project.');
    }
    if(!enabled)throw error;
    say(error.message||'Cloud workspace operation failed.');
   }
  },options);
 }
 async function refresh(store,opts,current){
  const rows=await store.list(opts);
  if(!current())return;
  el('items').replaceChildren(...rows.map(row=>{
   const entry=label('li',row.name+' · Cloud revision '+row.revision.slice(0,8));
   const details=label('p',new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(row.updatedAt))+
    ' · '+new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(row.bytes/1024)+' KiB');
   const controls=label('div','');controls.className='pp-explorer-controls';
   const key=action=>'cloud:'+row.workspaceId+':'+action;
   controls.append(button('Open '+row.name+' from cloud',event=>open(row,event.currentTarget),{key:key('open')}),
    button('History for '+row.name,event=>history(row,event.currentTarget),{key:key('history')}),
    button('Copy '+row.name+' to this browser',event=>copyToLocal(row,event.currentTarget),{key:key('local'),local:true}),
    button('Rename '+row.name+' in cloud',event=>copyStored(row,event.currentTarget,'rename'),{key:key('rename'),upload:true}),
    button('Duplicate '+row.name+' in cloud',event=>copyStored(row,event.currentTarget,'duplicate'),{key:key('duplicate'),upload:true}),
    button('Delete '+row.name+' from cloud',event=>remove(row,event.currentTarget),{key:key('delete')}));
   entry.append(details,controls);return entry;
  }));
  if(!rows.length)el('items').append(label('li','No cloud workspaces saved.'));
  return rows;
 }
 function open(row,source){
  if(!canReplace()){say('Save or discard the current cell edit first.');return;}
  const action=()=>perform('Downloading cloud workspace…',async(store,opts,current,committed)=>{
   say('Downloading cloud revision…');
   const {blob,name,workspaceId,revision}=await store.read(row.workspaceId,{...opts,revision:row.revision});
   if(!current())return;
   const restoreId=win.crypto.randomUUID(),remote={name,workspaceId,revision};
   restoring={restoreId,remote};
   const restored=await request('cloudRestore',{blob,restoreId,confirmed:true},opts);
   if(!current())return;
   committed();
   await onRestore(restored,remote,current);
   if(!current())return;
   restoring=null;selected=remote;say('Cloud workspace restored.');
  },{returnFocus:source,progress:true,replacing:true});
  if(isDirty())ask({title:'Replace unsaved workspace changes?',message:'The cloud revision replaces the active workspace only after validation. Saved copies remain available.',button:'Open cloud revision',run:action},source);
  else action();
 }
 function history(row,source){
  perform('Loading cloud revision history…',async(store,opts,current)=>{
   const revisions=await store.history(row.workspaceId,opts);
   if(!current())return;
   el('revisions').replaceChildren(...revisions.map(revision=>{
    const display=label('li',revision.name+' · '+revision.revision.slice(0,8)+' ');
    display.append(button('Open revision '+revision.revision.slice(0,8),event=>open(revision,event.currentTarget),
     {key:'cloud-revision:'+revision.revision}));
    return display;
   }));
   el('history').hidden=false;say('Cloud revision history loaded.');el('history-title').focus();
  },{returnFocus:source});
 }
 async function clearCheckpoint(job,opts){
  if(job.durable)await request('cloudPendingClear',{transactionId:job.entry.transactionId,confirmed:true},opts);
 }
 async function publish(job,store,opts,current,committed){
  if(job.retain&&!job.durable){
   await request('cloudPendingWrite',{entry:job.entry,confirmed:true,replaceTransactionId:job.replaces},opts);
   job.durable=true;
   if(!current())return;
  }
  pending=job;conflict=false;say('Uploading cloud revision. Publication is pending.');
  if(job.displaced){
   const {workspaceId,transactionId}=job.displaced;
   job.displaced=null;
   try{await store.discardStage(workspaceId,transactionId,opts);}catch{/* The server expires an unavailable stage. */}
  }
  let saved;
  try{saved=await store.save(job.entry,opts);}
  catch(error){
   if(current()){
    conflict=error.code==='WORKSPACE_CONFLICT';
    if(conflict){say('Cloud conflict detected. Refresh and open the latest revision, or save the pending snapshot as a new cloud copy.');return;}
    if(retryable.has(error.code)){
     if(error.retryAfterMs>0){
      retryAt=Date.now()+error.retryAfterMs;
      win.clearTimeout(retryTimer);
      retryTimer=win.setTimeout(update,error.retryAfterMs);
     }
     say('Cloud publication is unconfirmed. Retry the same upload after reconnecting. '+error.message);return;
    }
    if(!job.durable)pending=null;
   }
   throw error;
  }
  if(!current())return;
  committed();pending=null;
  if(job.live){selected=saved;onSave(saved,job.version);}
  else if(selected?.workspaceId===job.entry.workspaceId&&selected.revision===job.entry.expectedRevision)selected=saved;
  let cleanupFailed=false;
  try{await clearCheckpoint(job,{});}catch{cleanupFailed=true;}
  if(!current())return;
  say(cleanupFailed?'Cloud revision saved. Recover the browser checkpoint to clear it.':'Cloud revision saved.');
  try{await refresh(store,{signal:undefined},current);}catch{if(current()&&!cleanupFailed)say('Cloud revision saved. Refresh the list to see it.');}
 }
 const makeJob=(blob,name,{head=null,live=false,version,previous}={})=>({live,version,retain:retain||Boolean(previous?.durable),
  displaced:previous?{workspaceId:previous.entry.workspaceId,transactionId:previous.entry.transactionId}:null,
  replaces:previous?.durable?previous.entry.transactionId:undefined,entry:{blob,name,
  workspaceId:head?.workspaceId??win.crypto.randomUUID(),expectedRevision:head?.revision??null,transactionId:win.crypto.randomUUID()}});
 function save(copy,source){
  if(!hasConsent()||pending&&!(copy&&conflict))return;
  if(!pending&&!canReplace()){say('Save or discard the current cell edit first.');return;}
  const name=document.getElementById('wp-name').value.trim();
  if(!name){say('Enter a workspace name before saving.');return;}
  const previous=pending,version=previous?.version??getVersion();
  perform('Preparing cloud workspace…',async(store,opts,current,committed)=>{
   const snapshot=previous?.entry.blob??(await request('capture',{configuration:captureConfiguration(),confirmed:true},opts)).blob;
   if(current())await publish(makeJob(snapshot,name,{head:copy?null:selected,live:previous?.live??true,version,previous}),store,opts,current,committed);
  },{returnFocus:source,progress:true});
 }
 function copyStored(row,source,kind){
  const rename=kind==='rename',name=rename?row.name:(row.name+' copy').slice(0,100);
  ask({title:rename?'Rename cloud workspace':'Duplicate cloud workspace',name,
   message:rename?'Publish a new revision with the updated name. Earlier revisions remain subject to the retention limit.':'The existing cloud workspace stays available.',
   button:rename?'Rename in cloud':'Duplicate in cloud',run:value=>perform('Preparing cloud copy…',async(store,opts,current,committed)=>{
    const item=await store.read(row.workspaceId,{...opts,revision:row.revision});
    if(current())await publish(makeJob(item.blob,value,{head:rename?row:null}),store,opts,current,committed);
   },{returnFocus:source,progress:true})},source);
 }
 function copyToLocal(row,source){
  ask({title:'Copy cloud workspace to this browser?',message:'The cloud copy remains available. Your browser-local saving consent applies to the new copy.',button:'Save browser-local copy',
   run:()=>perform('Downloading cloud copy…',async(store,opts,current,committed)=>{
    const remote=await store.read(row.workspaceId,{...opts,revision:row.revision});
    if(!current())return;
    await request('localCopy',{name:row.name,blob:remote.blob,requestId:win.crypto.randomUUID(),confirmed:true},opts);
    if(current()){committed();say('Browser-local copy saved.');await onLocalCopy(opts,current);}
   },{returnFocus:source,progress:true})},source);
 }
 function remove(row,source){
  ask({title:'Delete this cloud workspace?',message:'This permanently removes all saved versions and pending uploads for this cloud workspace and frees its quota. Browser-local and exported copies remain available.',button:'Delete cloud workspace',
   run:()=>perform('Deleting cloud workspace…',async(store,opts,current,committed)=>{
    const result=await store.delete(row.workspaceId,row.revision,opts);
    if(!current())return;
    committed();if(selected?.workspaceId===row.workspaceId){selected=null;onDetach();}
    el('revisions').replaceChildren();el('history').hidden=true;
    if(pending?.entry.workspaceId===row.workspaceId){
     pending=null;conflict=false;
    }
    say(result==='cleanup-pending'?'Workspace deleted and quota released. Cloud file cleanup is pending.':'Cloud workspace deleted.');
    await refresh(store,opts,current);
  },{returnFocus:el('refresh')})},source);
 }

 el('enable').addEventListener('click',()=>perform('Checking cloud availability…',async(store,opts,current)=>{
  await refresh(store,opts,current);
  if(current()){enabled=true;say('Cloud workspaces available.');}
 },{returnFocus:el('refresh')}));
 el('refresh').addEventListener('click',()=>perform('Refreshing cloud workspaces…',async(store,opts,current)=>{
  await refresh(store,opts,current);if(current())say('Cloud workspace list refreshed.');
 },{returnFocus:el('refresh')}));
 el('consent').addEventListener('change',()=>{consent=el('consent').checked;onControlsChanged();});
 el('retain').addEventListener('change',()=>{retain=el('retain').checked;onControlsChanged();});
 el('save').addEventListener('click',event=>save(false,event.currentTarget));
 el('copy').addEventListener('click',event=>save(true,event.currentTarget));
 el('retry').addEventListener('click',()=>{
  if(pending&&hasConsent()&&!conflict&&Date.now()>=retryAt)perform('Retrying cloud publication…',(store,opts,current,committed)=>publish(pending,store,opts,current,committed),{progress:true});
 });
 el('recover').addEventListener('click',()=>perform('Checking for a browser checkpoint…',async(_store,opts,current)=>{
  const entry=await request('cloudPendingRead',{confirmed:true},opts);
  if(!current())return;
  if(entry){pending={entry,durable:true,live:false};say('Pending upload recovered. Confirm cloud consent and choose Retry, or discard the upload.');}
  else say('There is no pending upload stored in this browser.');
 },{returnFocus:hasConsent()?el('retry'):el('consent')}));
 el('discard').addEventListener('click',event=>ask({title:'Discard this pending cloud upload?',message:'A publication that already committed will remain in the cloud.',button:'Discard pending upload',
  run:()=>perform('Checking pending publication…',async(store,opts,current)=>{
   const {workspaceId,transactionId}=pending.entry;
   let published;
   try{published=await store.describe(workspaceId,{...opts,revision:transactionId});}
   catch(error){if(error.code!=='WORKSPACE_NOT_FOUND')throw error;}
   if(!published)await store.discardStage(workspaceId,transactionId,opts);
   await clearCheckpoint(pending,opts);
   if(current()){pending=null;conflict=false;say(published?'This cloud revision already committed.':'Pending upload discarded.');await refresh(store,opts,current);}
  },{returnFocus:el('refresh')})},event.currentTarget));
 el('stop').addEventListener('click',()=>{if(!pending){if(selected)onDetach();reset();onControlsChanged();el('enable').focus();}});
 win.addEventListener('offline',()=>{if(enabled)say(pending?'Offline. Cloud publication is unconfirmed.':'Offline. Cloud workspaces cannot be changed.');onControlsChanged();});
 win.addEventListener('online',()=>{if(enabled)say(pending?'Online. Retry the pending upload or discard it.':'Online. Refresh cloud workspaces.');onControlsChanged();});
 return {update,reset,canCopyLocal,get active(){return selected;},get hasPending(){return Boolean(pending);},
  resumeRestore(result){
   if(restoring&&result.restoreId===restoring.restoreId){selected=restoring.remote;restoring=null;return selected;}
   restoring=null;return null;
  },
  clearSelection(){selected=null;if(pending)pending.live=false;},
  copyLocal(row,source){
   if(!canCopyLocal())return;
   perform('Preparing browser-local copy for upload…',async(store,opts,current,committed)=>{
    const item=await request('localRead',{id:row.id,revision:row.revision,confirmed:true},opts);
    if(current())await publish(makeJob(item.blob,row.name),store,opts,current,committed);
   },{returnFocus:source,progress:true});
  }
 };
}
