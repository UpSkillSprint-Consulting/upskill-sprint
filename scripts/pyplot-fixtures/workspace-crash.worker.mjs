// Hold one real payload read so the test can interrupt save or restore in flight.
import './live-import.worker.mjs';

const readBlob = Blob.prototype.arrayBuffer;
let armed = false;
let release;

Blob.prototype.arrayBuffer = async function (...args) {
 if (armed) {
  armed = false;
  const held = new Promise(resolve => { release = resolve; });
  self.postMessage('workspace-recovery-held');
  await held;
 }
 return readBlob.apply(this, args);
};

self.addEventListener('message',event=>{
 if(event.data==='workspace-recovery-hold')armed=true;
 if(event.data==='workspace-recovery-release')release?.();
 if(event.data==='workspace-recovery-crash')throw new Error('Synthetic workspace worker failure');
});
