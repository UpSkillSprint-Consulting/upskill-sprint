// Never take object paths or credentials from a caller.
export const config={schedule:'*/15 * * * *'};
export default async function cleanup(){
 const env=name=>globalThis.Netlify?.env.get(name)??process.env[name];
 if(env('PYPLOT_OBJECT_CLEANUP_ENABLED')!=='true')return;
 const origin=new URL(env('SUPABASE_URL')),key=env('SUPABASE_SERVICE_ROLE_KEY')?.trim();
 if(origin.protocol!=='https:'||!key)throw Error('Missing Storage configuration');
 const headers={apikey:key,...(key.startsWith('sb_secret_')?{}:{Authorization:'Bearer '+key}),'Content-Type':'application/json'};
 const call=async(path,method,data)=>{
  const response=await fetch(origin.origin+path,{method,headers,redirect:'error',
   signal:AbortSignal.timeout(12000),body:JSON.stringify(data)});
  if(!response.ok)throw Error('Workspace object cleanup failed');
  return response;
 };
 const paths=await (await call('/rest/v1/rpc/pyplot_orphan_parts','POST',{})).json();
 if(!Array.isArray(paths)||paths.length>500||paths.some(path=>!/^([a-f0-9-]{36}\/){3}\d{1,3}$/.test(path)))
  throw Error('Invalid cleanup manifest');
 if(paths.length)await call('/storage/v1/object/pyplot-private','DELETE',{prefixes:paths});
}
