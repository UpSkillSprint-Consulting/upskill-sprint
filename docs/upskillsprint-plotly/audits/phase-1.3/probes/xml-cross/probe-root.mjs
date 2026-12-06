import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const ROOT=resolve(process.env.REV??process.cwd());
export const rootUrl=(...parts)=>pathToFileURL(resolve(ROOT,...parts)).href;
