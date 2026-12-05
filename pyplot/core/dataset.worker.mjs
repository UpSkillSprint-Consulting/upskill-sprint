import {createWorkerService,handleMessage} from './worker-service.mjs';
const dispatch=createWorkerService();
self.addEventListener('message',event=>self.postMessage(handleMessage(dispatch,event.data)));
