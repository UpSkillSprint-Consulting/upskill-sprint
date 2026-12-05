import {attachWorker} from './worker-entry.mjs';
attachWorker({listen:fn=>self.addEventListener('message',event=>fn(event.data)),send:(reply,transfer)=>self.postMessage(reply,transfer)});
