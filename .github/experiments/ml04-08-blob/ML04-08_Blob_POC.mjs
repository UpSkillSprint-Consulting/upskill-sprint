// ML04-08 standalone experiment. No external requests, dependencies, or PyPlot edits.
// Node.js 20+: node ML04-08_Blob_POC.mjs [--self-test]
// Browser: http://127.0.0.1:8765
import http from 'node:http';
import { createHash, webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';

const good = "globalThis.markers.push('verified'); export default () => 42;\n";
const bad  = "globalThis.markers.push('UNVERIFIED'); export default () => -1;\n";
const pinned = createHash('sha256').update(good).digest('hex');
const counters = new Map();

// This exact source is served to the browser and imported by the Node self-test.
const helper = `
export async function checkedBlob(url, pinned) {
  const r = await fetch(url, {cache:'no-store', credentials:'same-origin', redirect:'error'});
  if (!r.ok) throw Error('RUNTIME_UNAVAILABLE');
  const blob = new Blob([await r.arrayBuffer()], {type:'text/javascript'});
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const hash = Array.from(new Uint8Array(digest), x=>x.toString(16).padStart(2,'0')).join('');
  if (hash !== pinned) throw Error('ASSET_INVALID');
  return blob;
}
export async function loadChecked(url,pinned,loader = u=>import(u)) {
  const blob = await checkedBlob(url,pinned);
  const objectURL = URL.createObjectURL(blob);
  try { return await loader(objectURL); }
  finally { URL.revokeObjectURL(objectURL); }
}
`;

const cases = [
  {id:'strict-valid', title:'Original worker CSP: valid file', policy:'strict', asset:'valid', mode:'verified', expect:'IMPORT_BLOCKED', markers:[], reads:1},
  {id:'scoped-valid', title:'Scoped Blob CSP: valid file', policy:'scoped', asset:'valid', mode:'verified', expect:'OK', markers:['verified'], reads:1},
  {id:'scoped-tamper', title:'Scoped Blob CSP: modified file', policy:'scoped', asset:'tamper', mode:'verified', expect:'ASSET_INVALID', markers:[], reads:1},
  {id:'scoped-swap', title:'Scoped Blob CSP: response changes on second read', policy:'scoped', asset:'swap', mode:'verified', expect:'OK', markers:['verified'], reads:1},
  {id:'legacy-swap', title:'Legacy re-import control: second response changed', policy:'strict', asset:'swap', mode:'legacy', expect:'OK', markers:['UNVERIFIED'], reads:2}
];

const worker = `
import {checkedBlob,loadChecked} from '/helper.mjs';
const pinned=${JSON.stringify(pinned)};
globalThis.markers=[];
self.onmessage=async ({data})=>{
 let status='OK',value=null,detail=null,wasm=false;
 try {
  if(data.mode==='legacy'){
   await checkedBlob(data.url,pinned);
   const m=await import(data.url);
   value=m.default();
  }else{
   const m=await loadChecked(data.url,pinned);
   value=m.default();
  }
 }catch(e){detail=String(e.message);status=detail==='ASSET_INVALID'?'ASSET_INVALID':detail==='RUNTIME_UNAVAILABLE'?'RUNTIME_UNAVAILABLE':'IMPORT_BLOCKED';}
 try {
  await WebAssembly.instantiate(new Uint8Array([0,97,115,109,1,0,0,0]));
  wasm=true;
 }catch{}
 self.postMessage({status,value,detail,markers:globalThis.markers,wasm,secure:self.isSecureContext});
};
`;

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ML04-08 integrity experiment</title>
<style>body{font:16px system-ui,sans-serif;max-width:980px;margin:36px auto;padding:0 16px;color:#182230}h1{font-size:26px}p{line-height:1.5}.good{color:#167044}.bad{color:#b42318}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;vertical-align:top;padding:10px;border-bottom:1px solid #dde2e8}code,pre{font-family:monospace;white-space:pre-wrap;overflow-wrap:anywhere}#summary{font-weight:600}</style>
<h1>ML04-08 — verified-byte Blob experiment</h1><p>Local, synthetic JavaScript modules only. The control reproduces the old check-then-network-import pattern with a harmless marker. No PyPlot code or deployment is changed.</p>
<p id="summary" role="status">Running five browser tests…</p>
<table><thead><tr><th>Test</th><th>Result</th><th>Observed evidence</th></tr></thead><tbody id="rows"></tbody></table>
<p>The original policy must reject Blob imports. The proposed worker-only policy adds <code>blob:</code> to <code>script-src</code>, not <code>worker-src</code>. This is a policy relaxation for review, not a production approval.</p>
<p>Passing does not qualify Pyodide itself: the pinned real module, runtime lifecycle, browser coverage, actual deployment security and full regressions still need independent testing.</p>
<pre id="json"></pre><script type="module" src="/app.mjs"></script></html>`;

const app = `
const cases=${JSON.stringify(cases)};
const results=[];
const by=id=>document.getElementById(id);
async function run(c){
 const token=crypto.randomUUID();
 const url='/asset.mjs?kind='+encodeURIComponent(c.asset)+'&token='+token;
 const w=new Worker('/'+c.policy+'-worker.mjs',{type:'module'});
 const response=await new Promise(resolve=>{
  const timer=setTimeout(()=>resolve({status:'TIMEOUT',markers:[],wasm:false}),10000);
  const done=v=>{clearTimeout(timer);resolve(v)};
  w.onmessage=e=>done(e.data);w.onerror=e=>done({status:'WORKER_ERROR',detail:e.message,markers:[],wasm:false});
  w.postMessage({url:new URL(url,location.href).href,mode:c.mode});
 });
 w.terminate();
 const {reads}=await (await fetch('/count?token='+token,{cache:'no-store'})).json();
 const pass=response.status===c.expect&&JSON.stringify(response.markers)===JSON.stringify(c.markers)&&reads===c.reads&&response.wasm===true&&(c.id==='scoped-valid'||c.id==='scoped-swap'?response.value===42:c.id==='legacy-swap'?response.value===-1:true);
 results.push({id:c.id,pass,reads,...response});
 const tr=document.createElement('tr');
 for(const [n,text] of [c.title,pass?'PASS':'FAIL',response.status+'; reads='+reads+'; marker='+JSON.stringify(response.markers)+'; WASM='+response.wasm+(response.detail?'; '+response.detail:'')].entries()){
  const td=document.createElement('td');td.textContent=text;if(n===1)td.className=pass?'good':'bad';tr.append(td);
 }by('rows').append(tr);
}
for(const c of cases)await run(c);
const passed=results.filter(r=>r.pass).length;
by('summary').textContent=passed+' / '+results.length+' expected outcomes passed — '+(passed===results.length?'synthetic browser proof supported':'inspect failures');
by('json').textContent=JSON.stringify({browser:navigator.userAgent,secure:isSecureContext,results},null,2);
`;

const STRICT = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; worker-src 'self'";
const SCOPED = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; connect-src 'self'; worker-src 'self'";

function reply(res,type,body,csp) {
 res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(csp?{'Content-Security-Policy':csp}:{})});
 res.end(body);
}
function makeServer(){
 return http.createServer((req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  switch(u.pathname){
   case '/': return reply(res,'text/html; charset=utf-8',html,"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'");
   case '/app.mjs': return reply(res,'text/javascript',app);
   case '/helper.mjs': return reply(res,'text/javascript',helper);
   case '/strict-worker.mjs': return reply(res,'text/javascript',worker,STRICT);
   case '/scoped-worker.mjs': return reply(res,'text/javascript',worker,SCOPED);
   case '/asset.mjs': {
    const token=u.searchParams.get('token')||'missing',kind=u.searchParams.get('kind');
    const reads=(counters.get(token)||0)+1;counters.set(token,reads);
    return reply(res,'text/javascript',kind==='tamper'||(kind==='swap'&&reads>1)?bad:good);
   }
   case '/count':return reply(res,'application/json',JSON.stringify({reads:counters.get(u.searchParams.get('token'))||0}));
   default:res.writeHead(404);res.end('Not found');
  }
 });
}
async function selfTest(){
 // Node doesn't implement browser CSP or ordinary blob-URL ESM loading.
 // This explicitly tests integrity, exact byte binding, revocation, and server behaviour only.
 if(!globalThis.crypto)globalThis.crypto=webcrypto;
 const server=makeServer();await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).on('error',reject));
 const base='http://127.0.0.1:'+server.address().port;
 try {
  // Load the exact generated helper as a local test module, not via browser import.
  const {mkdtemp,writeFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');const {pathToFileURL}=await import('node:url');
  const dir=await mkdtemp(join(tmpdir(),'ml04-poc-'));
  try {
   const p=join(dir,'helper.mjs');await writeFile(p,helper);
   const {checkedBlob,loadChecked}=await import(pathToFileURL(p).href);
   const asset=(kind,token)=>base+'/asset.mjs?kind='+kind+'&token='+token;
   const count=async token=>(await (await fetch(base+'/count?token='+token)).json()).reads;
   let url=null;
   const loader=async u=>{url=u;return await (await fetch(u)).text();};
   assert.equal(await loadChecked(asset('valid','v'),pinned,loader),good);
   assert.equal(await count('v'),1);
   await assert.rejects(fetch(url));console.log('PASS verified exact bytes and Blob URL revocation');
   let called=false;await assert.rejects(loadChecked(asset('tamper','t'),pinned,async()=>{called=true}),/ASSET_INVALID/);
   assert.equal(called,false);assert.equal(await count('t'),1);console.log('PASS tampering rejected before loader call');
   assert.equal(await loadChecked(asset('swap','s'),pinned,loader),good);
   assert.equal(await count('s'),1);console.log('PASS response swap cannot trigger a second asset fetch');
   await checkedBlob(asset('swap','legacy'),pinned);assert.equal(await (await fetch(asset('swap','legacy'))).text(),bad);
   assert.equal(await count('legacy'),2);console.log('PASS legacy second-read control delivers changed bytes (not executed in Node)');
   const strict=await fetch(base+'/strict-worker.mjs'),scoped=await fetch(base+'/scoped-worker.mjs');
   assert.equal(strict.headers.get('content-security-policy'),STRICT);assert.equal(scoped.headers.get('content-security-policy'),SCOPED);
   assert.equal(SCOPED.replace(' blob:',''),STRICT);console.log('PASS only worker script-src blob: differs in test policies');
   console.log('5/5 local logic checks passed. Browser CSP and import execution remain untested until a real browser opens /.');
  }finally{await rm(dir,{recursive:true,force:true});}
 }finally{await new Promise(resolve=>server.close(resolve));}
}
if(process.argv.includes('--self-test'))await selfTest();
else{
 const server=makeServer();const port=Number(process.env.PORT||8765);
 server.listen(port,'127.0.0.1',()=>console.log('ML04-08 isolated synthetic browser experiment: http://127.0.0.1:'+port+'\nUse Ctrl+C to stop. No external network or project changes.'));
}
