// Tries things a content policy should stop, from wherever it is imported: the page, the ML worker or a control worker.
// Each probe reports what happened and which rule the browser named, so a network fault is not mistaken for the policy.
const GLOBAL=globalThis;
// The smallest module that does something: exports add(a, b).
const ADD=new Uint8Array([0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,127,3,2,1,0,7,7,1,3,97,100,100,0,0,10,9,1,7,0,32,0,32,1,106,11]);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function attempt(action){
 const violations=[],note=event=>violations.push({rule:event.effectiveDirective||event.violatedDirective,blocked:String(event.blockedURI).slice(0,80)});
 GLOBAL.addEventListener('securitypolicyviolation',note);
 let outcome;
 try{outcome={ran:true,value:await action()};}
 catch(error){outcome={ran:false,error:error?.name??'Error',message:String(error?.message??error).slice(0,200)};}
 await pause(60);
 GLOBAL.removeEventListener('securitypolicyviolation',note);
 return {...outcome,violations};
}
export async function probePolicy({outside,asset}){
 // A test driver can exempt code it calls directly, so leave its call first.
 await pause(10);
 const result={scope:typeof WorkerGlobalScope==='undefined'?'page':'worker'};
 result.eval=await attempt(()=>(0,eval)('6*7'));
 result.functionConstructor=await attempt(()=>new Function('return 6*7')());
 result.timerText=await attempt(async()=>{
  delete GLOBAL.probeTimer;setTimeout('globalThis.probeTimer=42',0);await pause(80);
  if(GLOBAL.probeTimer!==42)throw Error('The text was not run');return 42;
 });
 result.dataImport=await attempt(async()=>(await import('data:text/javascript,export default 42')).default);
 result.blobImport=await attempt(async()=>{
  const url=URL.createObjectURL(new Blob(['export default 42'],{type:'text/javascript'}));
  try{return (await import(url)).default;}finally{URL.revokeObjectURL(url);}
 });
 result.outsideFetch=await attempt(async()=>(await fetch(outside,{cache:'no-store'})).text());
 result.assetFetch=await attempt(async()=>{const response=await fetch(asset,{cache:'no-store'});if(!response.ok)throw Error('Status '+response.status);return (await response.arrayBuffer()).byteLength;});
 result.webAssembly=await attempt(async()=>(await WebAssembly.instantiate(ADD)).instance.exports.add(40,2));
 return result;
}
