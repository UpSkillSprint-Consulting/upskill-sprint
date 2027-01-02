// The ML worker with the base regression engine, for the checks. The test server offers it in the folder of the runtime, under the same content
// policy as in production. ML10 adds the real one there. With "?watch" it also reports every number that crosses into Python.
import {serveRuntime} from '/pyplot/core/ml/runtime/worker-host.mjs';
import {regressionEngine} from '/pyplot/core/ml/slices/regression-base/engine/engine.mjs';
import {watched} from '/tests/fixtures/pyplot-reference/ml/regression-base/watch.mjs';

let engine=regressionEngine;
if(new URL(self.location.href).searchParams.has('watch')){
 const channel=new BroadcastChannel('regression-base-watch'),note=(name,args)=>channel.postMessage([name,args]);
 engine={...regressionEngine,openRun:given=>regressionEngine.openRun({...given,runtime:{python:watched(given.runtime.python,note)}})};
}
serveRuntime({engine});
