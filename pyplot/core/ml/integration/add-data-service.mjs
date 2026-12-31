import {addWorkerOperation} from '../../worker-service.mjs';
import {createMLDataService} from './data-service.mjs';
addWorkerOperation('mlData',createMLDataService);
