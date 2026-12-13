import {DataError} from './dataset.mjs';
import {isWorkspaceOperation} from './workspace-operations.mjs';

// One operation at a time, including its authorization preflight. Auth events
// still revoke promptly; ordinary same-user rechecks do not invalidate work.
export function bindWorkspace({auth,session,document,window,intervalMs=60000}){
 let disposed=false,known=false,latestUser=null,revision=0,checking=null,busy=false;
 let initialTimer,interval;
 function revalidate(user=latestUser){
  if(disposed)return Promise.resolve();
  latestUser=user;const ticket=++revision;
  const task=Promise.resolve(session.update(user)).finally(()=>{if(ticket===revision)checking=null;});
  checking=task;return task;
 }
 function authChanged(user){
  if(disposed)return;
  known=true;clearTimeout(initialTimer);
  void revalidate(user);
 }
 function onFocus(){if(known&&!disposed&&!checking)void revalidate(auth.getUser());}
 function visibility(){if(document.visibilityState==='visible')onFocus();}
 function dispose(){
  if(disposed)return;disposed=true;++revision;
  clearTimeout(initialTimer);clearInterval(interval);
  document.removeEventListener('visibilitychange',visibility);
  window.removeEventListener('focus',onFocus);window.removeEventListener('online',onFocus);window.removeEventListener('pagehide',dispose);
  session.dispose();
 }
 async function authorize(){
  if(disposed||!known||!latestUser)throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
  if(session.state==='worker-lost')throw new DataError('WORKER_LOST','Workspace worker failed; reload to start again');
  if(!checking&&session.state==='suspended')throw new DataError('AUTH_SUSPENDED','Workspace temporarily locked; wait for authorization recovery');
  if(!checking&&session.state!=='ready')throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
  const user=auth.getUser(),epoch=session.epoch;
  if(!user||user.id!==latestUser.id){await revalidate(user);throw new DataError('STALE_SESSION','Account changed');}
  // Navigation and worker requests share the server-backed role check.
  if(!checking)await revalidate(user);
  while(checking&&!disposed&&auth.getUser()?.id===user.id)await checking;
  if(!disposed&&auth.getUser()?.id===user.id&&session.state==='suspended')throw new DataError('AUTH_SUSPENDED','Workspace temporarily locked; wait for authorization recovery');
  if(disposed||session.state!=='ready'||auth.getUser()?.id!==user.id)
   throw new DataError('ACCESS_DENIED','Administrator authorization required');
  if(epoch!==session.epoch)throw new DataError('STALE_SESSION','Workspace changed during authorization');
  // Recheck at the caller's synchronous dispatch boundary after the promise handoff.
  return ()=>!disposed&&!checking&&session.state==='ready'&&session.epoch===epoch&&auth.getUser()?.id===user.id;
 }
 initialTimer=setTimeout(()=>{if(!known)dispose();},8000);
 auth.onChange(authChanged);
 interval=setInterval(onFocus,intervalMs);
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('focus',onFocus);
 window.addEventListener('online',onFocus);
 window.addEventListener('pagehide',dispose);
 return Object.freeze({
  dispose,
  authorize,
  async request(operation,args,options={}){
   if(disposed||!known||!latestUser)throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
   if(!isWorkspaceOperation(operation))throw new DataError('UNKNOWN_OPERATION','Unsupported workspace operation');
   if(options.signal?.aborted)throw new DataError('ABORTED','Operation cancelled before authorization');
   if(busy)throw new DataError('WORKER_BUSY','Wait for the current workspace operation');
   busy=true;
   try{
    const isCurrent=await authorize();
    if(!isCurrent())throw new DataError('STALE_SESSION','Workspace changed during authorization');
    if(options.signal?.aborted)throw new DataError('ABORTED','Operation cancelled before dispatch');
    return await session.request(operation,args,options);
   }finally{busy=false;}
  }
 });
}
