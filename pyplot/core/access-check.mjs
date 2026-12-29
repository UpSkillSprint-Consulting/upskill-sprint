// Who may open PyPlot, decided by the server on every check: administrators, and accounts an administrator
// has granted it to at /admin-pyplot-access. Anything other than a clear yes keeps the workspace closed.
export const GRANTED='granted';
export async function verifyAccess(client){
 const level=await client?.rpc('current_access_level');
 // Failures and administrators need no second question.
 if(!level||level.error||typeof level.data!=='string'||level.data==='administrator')return level;
 const grant=await client.rpc('can_access_tool',{requested_tool_key:'pyplot'});
 if(!grant||grant.error)return grant;
 // Its answer is only ever yes or no. Never pass anything else on as if it were an access level.
 if(typeof grant.data!=='boolean')return {data:null};
 return grant.data?{data:GRANTED}:level;
}

/** The signed-in account's own request for PyPlot. A request never opens the workspace: an administrator has to approve it. */
export function createAccessRequests({getClient,getUser,timeoutMs=12000}){
 async function ask(query){
  let timer;
  try{
   const reply=await Promise.race([query(getClient()),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out')),timeoutMs);})]);
   if(!reply||reply.error)throw Object.assign(Error(reply?.error?.message??'Request failed'),{code:reply?.error?.code});
   return reply.data;
  }finally{clearTimeout(timer);}
 }
 // Administrators can read everyone's requests, so the account is always named.
 const load=()=>ask(client=>client.from('tool_access_requests').select('status,revision,requested_at').eq('tool_key','pyplot').eq('user_id',getUser()?.id).maybeSingle());
 return {load,async send(){
  const current=await load();
  if(current?.status==='pending')return current;
  return ask(client=>client.rpc('request_tool_access',{requested_tool_key:'pyplot',operation:'request',expected_revision:current?.revision??0}));
 }};
}
