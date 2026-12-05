import {DataError} from './dataset.mjs';
// Auth callbacks are deferred outside the Supabase auth callback. Each event
// immediately invalidates outstanding requests; role checks are serialized.
export function bindWorkspace({auth,session,document,window,intervalMs=60000}){
 let disposed=false,known=false,latestUser=null,revision=0,checking=null;
 let initialTimer,interval;
 function revalidate(user=latestUser){
  if(disposed)return Promise.resolve();
  latestUser=user;const ticket=++revision;
  const task=session.update(user);
  checking=task;
  return Promise.resolve(task).finally(()=>{if(ticket===revision)checking=null;});
 }
 function authChanged(user){
  if(disposed)return;
  known=true;clearTimeout(initialTimer);
  // update() revokes synchronously on identity changes, and defers RPC itself.
  void revalidate(user);
 }
 function onFocus(){if(known&&!disposed&&!checking)void revalidate(auth.getUser());}
 function visibility(){if(document.visibilityState==='visible')onFocus();}
 function dispose(){
  if(disposed)return;disposed=true;++revision;
  clearTimeout(initialTimer);clearInterval(interval);
  document.removeEventListener('visibilitychange',visibility);
  window.removeEventListener('focus',onFocus);window.removeEventListener('pagehide',dispose);
  session.dispose();
 }
 initialTimer=setTimeout(()=>{if(!known){dispose();}},8000);
 auth.onChange(authChanged);
 interval=setInterval(onFocus,intervalMs);
 document.addEventListener('visibilitychange',visibility);
 window.addEventListener('focus',onFocus);
 window.addEventListener('pagehide',dispose);
 return Object.freeze({
  dispose,
  async request(operation,args){
   if(disposed||!known||!latestUser||session.state!=='ready')throw new DataError('ACCESS_DENIED','Administrator workspace is not available');
   // Verify current server role before every operation, not merely on entry.
   const user=auth.getUser();
   if(!user||user.id!==latestUser.id){await revalidate(user);throw new DataError('STALE_SESSION','Account changed');}
   await revalidate(user);
   if(disposed||session.state!=='ready'||auth.getUser()?.id!==user.id)throw new DataError('ACCESS_DENIED','Administrator authorization required');
   return session.request(operation,args);
  }
 });
}
