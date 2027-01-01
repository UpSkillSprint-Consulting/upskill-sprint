// The ML worker with the base regression engine, for the checks. The test server offers it in the folder of the runtime, under the same content
// policy as in production. ML10 adds the real one there.
import {serveRuntime} from '/pyplot/core/ml/runtime/worker-host.mjs';
import {regressionEngine} from '/pyplot/core/ml/slices/regression-base/engine/engine.mjs';
serveRuntime({engine:regressionEngine});
