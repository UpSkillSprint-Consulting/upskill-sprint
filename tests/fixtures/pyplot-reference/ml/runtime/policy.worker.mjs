// Tries what the content policy of the ML worker folder should stop, before any runtime code has closed anything itself.
import {probePolicy} from '/scripts/pyplot-ml-experiments/runtime/policy-probes.mjs';
onmessage=async({data})=>postMessage(await probePolicy(data));
