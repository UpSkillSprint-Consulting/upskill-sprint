// The same probes with no ML code. The server gives this file a different policy for each comparison.
import {probePolicy} from './policy-probes.mjs';
onmessage=async({data})=>postMessage(await probePolicy(data));
