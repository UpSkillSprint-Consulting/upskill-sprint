import './live-import.worker.mjs';

// Test-only: make the real Worker dispatch an error event.
self.addEventListener('message',event=>{
 if(event.data==='workspace-recovery-crash')throw new Error('Synthetic workspace worker failure');
});
