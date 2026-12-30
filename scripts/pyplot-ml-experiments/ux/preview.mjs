// Serves the prototype on this computer only. The page is stored as a template, so no site scan or build treats it as a page.
// Usage: node scripts/pyplot-ml-experiments/ux/preview.mjs [port]
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';

const root=new URL('../../../',import.meta.url),folder='/scripts/pyplot-ml-experiments/ux/';
/** The complete list of what the preview serves. Everything else is refused. */
export const FILES={
 [folder]:['prototype.html.tmpl','text/html'],
 [folder+'app.mjs']:['app.mjs','text/javascript'],
 [folder+'model.mjs']:['model.mjs','text/javascript'],
 [folder+'catalog.mjs']:['catalog.mjs','text/javascript'],
 [folder+'ux.css']:['ux.css','text/css'],
 '/pyplot/application.css':[new URL('pyplot/application.css',root),'text/css']
};
export const POLICY="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'";
export async function startPreview(port=0){
 const server=createServer(async(request,response)=>{
  const path=new URL(request.url,'http://localhost').pathname;
  if(path==='/')return response.writeHead(302,{Location:folder}).end();
  const entry=Object.hasOwn(FILES,path)?FILES[path]:null;
  if(!entry||request.method!=='GET')return response.writeHead(404).end();
  try{
   const body=await readFile(new URL(entry[0],import.meta.url));
   response.writeHead(200,{'Content-Type':entry[1]+'; charset=utf-8','Content-Security-Policy':POLICY,'Cache-Control':'no-store'}).end(body);
  }catch{response.writeHead(500).end();}
 });
 await new Promise((resolve,reject)=>server.once('error',reject).listen(port,'127.0.0.1',resolve));
 return {url:`http://127.0.0.1:${server.address().port}${folder}`,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();})};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const preview=await startPreview(Number(process.argv[2]??8627));
 console.log('Prototype preview: '+preview.url+'\nPress Ctrl+C to stop.');
}
