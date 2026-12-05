/* Administrator-only development workspace. Static client assets are public. */
import {WorkspaceSession} from './core/session.mjs';
import {bindWorkspace} from './core/workspace-binding.mjs';
const status=document.getElementById('pyplot-access-status');
const member=document.getElementById('pyplot-member');
const output=document.getElementById('pyplot-workspace-status');
const button=document.getElementById('pyplot-test-workspace');
const messages={checking:'Checking administrator access…',denied:'PyPlot is currently in private development and is available only to administrators.',unavailable:'Account verification is unavailable. Please reload or sign in again.',closed:'Workspace closed. Reload to continue.','worker-lost':'Workspace worker stopped. Unsaved data was discarded. Reload to start a new workspace.','signed-out':'Sign in to continue.'};
let binding, action=0,busy=false,ready=false;
let lastState;
function show(state){
 if(state===lastState)return;
 lastState=state;
 ready=state==='ready';
 member.hidden=!ready;status.hidden=ready;
 if(!ready){status.textContent=messages[state]??messages.unavailable;output.textContent='';if(state!=='checking'){++action;busy=false;}}
 button.disabled=!ready;
 button.setAttribute('aria-disabled',String(!ready||busy));
 if(state==='signed-out')location.replace('/sign-in.html?next='+encodeURIComponent('/pyplot/'));
}
const started=Date.now();
let stopped=false,initTimer;
function init(){
 if(stopped)return;
 const auth=window.UpskillAuth;
 if(!auth||typeof auth.onChange!=='function'){
  if(Date.now()-started<8000){initTimer=setTimeout(init,50);return;}
  show('unavailable');return;
 }
 if(!auth.isConfigured?.()){show('unavailable');return;}
 const session=new WorkspaceSession({verify:()=>auth.getClient()?.rpc('current_access_level'),onState:show});
 binding=bindWorkspace({auth,session,document,window});
}
button.addEventListener('click',async()=>{
 if(busy||!ready||!binding)return;
 const id=++action;busy=true;button.setAttribute('aria-disabled','true');
 try{
  const result=await binding.request('list');
  if(id===action)output.textContent='Workspace connected. '+result.datasets.length+' datasets registered.';
 }catch(error){
  if(id===action)output.textContent='Workspace check failed ('+(error?.code??'UNKNOWN')+'). Try again or reload.';
 }finally{if(id===action){busy=false;button.disabled=!ready;button.setAttribute('aria-disabled',String(!ready));}}
});
window.addEventListener('pagehide',()=>{stopped=true;clearTimeout(initTimer);},{once:true});
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
init();
