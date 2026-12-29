// DOM-only landing page controller, independently testable without auth or Worker globals.
export function createAccessView({document,request,requests}){
const visitor=document.getElementById('pyplot-visitor');
const status=document.getElementById('pyplot-access-status');
const member=document.getElementById('pyplot-member');
const output=document.getElementById('pyplot-workspace-status');
const button=document.getElementById('pyplot-test-workspace');
const messages={checking:'Checking your access…',denied:'This account does not have PyPlot access. Please Request Access.',suspended:'Connection interrupted. Workspace locked; existing datasets retained temporarily. Access resumes only after your account is verified. Do not reload while recovery is possible.',unavailable:'Account verification is unavailable. Please reload or sign in again.',closed:'Workspace closed. Reload to continue.','worker-lost':'Workspace worker stopped or authorization recovery expired. Unsaved data was discarded. Reload to start a new workspace.'};
const signIn=document.getElementById('pyplot-sign-in'),ask=document.getElementById('pyplot-request-access');
let action=0,busy=false,ready=false;
let lastState;
function show(state){
 if(state===lastState)return;
 lastState=state;
 ready=state==='ready';
 member.hidden=!ready;visitor.hidden=ready;status.hidden=ready||state==='signed-out';
 if(!ready){status.textContent=status.hidden?'':(messages[state]??messages.unavailable);output.textContent='';if(state!=='checking'){++action;busy=false;}}
 button.disabled=!ready;
 button.setAttribute('aria-disabled',String(!ready||busy));
 // Someone who is signed in gets a way to ask, not another sign-in.
 signIn.hidden=!['signed-out','unavailable'].includes(state);
 ask.hidden=state!=='denied'||!requests;ask.disabled=false;
 if(!ask.hidden){
  const id=action;
  requests.load().then(row=>{if(id===action)showRequest(row);}).catch(()=>{/* Asking still works, and checks again first. */});
 }
}
const WAITING='Your request for PyPlot access is waiting for an administrator.';
function showRequest(row){
 if(row?.status==='pending'){status.textContent=WAITING;ask.hidden=true;return;}
 // The server takes one request a day.
 const again=row?.requested_at?new Date(row.requested_at).getTime()+86400000:0;
 if(again>Date.now()){
  ask.disabled=true;
  status.textContent='This account does not have PyPlot access.'+(row.status==='declined'?' Your request was declined.':'')+' You can request access again after '+new Date(again).toLocaleString()+'.';
 }
}
ask.addEventListener('click',async()=>{
 if(ask.disabled||ask.hidden)return;
 const id=++action;ask.disabled=true;status.textContent='Sending your request…';
 try{
  const row=await requests.send();
  if(id!==action)return;
  if(row?.status!=='pending')throw Error('Unconfirmed');
  status.textContent='Request sent. '+WAITING;ask.hidden=true;
 }catch(error){
  if(id!==action)return;
  ask.disabled=false;
  status.textContent=error?.code==='22023'?error.message:'Your request could not be confirmed. Please try again.';
 }
});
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
