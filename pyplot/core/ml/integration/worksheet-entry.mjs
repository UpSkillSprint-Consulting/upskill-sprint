// The worksheet worker with ML Studio's data operation. Nothing in PyPlot starts it; only tests do, until ML Studio is switched on.
// The order matters: the operation is added first, and then the live worker file starts with all of its own settings.
import './add-data-service.mjs';
import '../../dataset.worker.mjs';
