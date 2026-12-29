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
