// The ML worker with the test model. The test server offers it next to the real runtime files, under the same content policy.
import {serveRuntime} from '/pyplot/core/ml/runtime/worker-host.mjs';
import {ridgeEngine} from './ridge-engine.mjs';
serveRuntime({engine:ridgeEngine});
