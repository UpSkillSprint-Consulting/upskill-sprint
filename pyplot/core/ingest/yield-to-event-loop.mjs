// Give queued worker messages a turn without incurring nested timer clamping.
export const yieldToEventLoop=typeof setImmediate==='function'
 ?()=>new Promise(resolve=>setImmediate(resolve))
 :typeof MessageChannel==='function'
 ?()=>new Promise(resolve=>{
  const {port1,port2}=new MessageChannel();
  port1.onmessage=()=>{
   port1.close();
   port2.close();
   resolve();
  };
  port2.postMessage(0);
 })
 :()=>new Promise(resolve=>setTimeout(resolve,0));
