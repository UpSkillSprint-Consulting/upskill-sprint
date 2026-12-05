// DOM-only landing page controller, independently testable without auth or Worker globals.
export function createAccessView({document,request,redirect}){
const status=document.getElementById('pyplot-access-status');
const member=document.getElementById('pyplot-member');
const output=document.getElementById('pyplot-workspace-status');
const button=document.getElementById('pyplot-test-workspace');
const messages={checking:'Checking administrator access…',denied:'PyPlot is currently in private development and is available only to administrators.',suspended:'Connection interrupted. Workspace locked; existing datasets retained temporarily. Access resumes only after administrator verification. Do not reload while recovery is possible.',unavailable:'Account verification is unavailable. Please reload or sign in again.',closed:'Workspace closed. Reload to continue.','worker-lost':'Workspace worker stopped or authorization recovery expired. Unsaved data was discarded. Reload to start a new workspace.','signed-out':'Sign in to continue.'};
let action=0,busy=false,ready=false;
let lastState;
function show(state){
 if(state===lastState)return;
 lastState=state;
 ready=state==='ready';
 member.hidden=!ready;status.hidden=ready;
 if(!ready){status.textContent=messages[state]??messages.unavailable;output.textContent='';if(state!=='checking'){++action;busy=false;}}
 button.disabled=!ready;
 button.setAttribute('aria-disabled',String(!ready||busy));
 if(state==='signed-out')redirect('/sign-in.html?next='+encodeURIComponent('/pyplot/'));
}
button.addEventListener('click',async()=>{
 if(busy||!ready)return;
 const id=++action;busy=true;button.setAttribute('aria-disabled','true');
 try{
  const result=await request('list');
  if(id===action)output.textContent='Workspace connected. '+result.datasets.length+' datasets registered.';
 }catch(error){
  if(id===action)output.textContent='Workspace check failed ('+(error?.code??'UNKNOWN')+'). Try again or reload.';
 }finally{if(id===action){busy=false;button.disabled=!ready;button.setAttribute('aria-disabled',String(!ready));}}
});

return Object.freeze({show});
}
