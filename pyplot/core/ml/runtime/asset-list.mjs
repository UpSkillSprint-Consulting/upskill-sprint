// Every file the ML runtime may load, pinned by size and SHA-256. The browser refuses anything else.
// ML02 measured these exact files. To change one, build it again and repeat the browser checks.
import {fingerprint} from '../contracts/base.mjs';

export const RUNTIME_VERSION='314.0.8';
export const PACKAGES=Object.freeze({python:'3.14.2','numpy':'2.4.6','scipy':'1.18.0','scikit-learn':'1.8.0','joblib':'1.5.3','threadpoolctl':'3.6.0'});

/**
 * Pyodide's small loader. An unchanged copy is kept in this folder as pyodide-loader.mjs, so it loads with the worker's own code and is
 * never fetched separately. A test compares it with this hash.
 */
export const LOADER=Object.freeze({file:'pyodide.mjs',bytes:17758,sha256:'1bb8cc14f9405aaa7cd4e00c12edd0a8539de9cc026618d6ee5a9663f367dc70'});
/** Python itself. Served exactly as published. */
export const CORE=Object.freeze([
 {file:'pyodide.asm.mjs',bytes:1250259,sha256:'22514b8be6980e28a02c8b1d6387ce8dfe666fc4edf8d547cff5dce29ff4d972'},
 {file:'pyodide.asm.wasm',bytes:9597892,sha256:'e14d49ceca9b4a0e274ea918f3a898de2d3880b6e5573a6cfe1a2267ecc70329'},
 {file:'python_stdlib.zip',bytes:2545550,sha256:'2bd3394a145bfbbe5bbc9d9d6ab9136abbb986c6fef6c142b3a2962227aa5c28'},
 {file:'pyodide-lock.json',bytes:119077,sha256:'5dc2fc119108bc148c7457dc86e7675b5c87e1cafd420b9c34c1eaef7b36c010'},
].map(Object.freeze));
/** The packages below, unpacked, compiled and packed again by scripts/build-pyplot-ml-runtime.mjs. The build is reproducible. */
export const BUNDLE=Object.freeze({file:'ml-565a63872ee55f18.zip',bytes:29166692,sha256:'565a63872ee55f18837fd7ed1025010853d1dbf89e9d09c9dbeb7d79c292346b'});

/** Where the build gets every file above and below. */
export const UPSTREAM='https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
/** The packages inside the bundle, with the main licence of each. Libraries compiled into numpy and scipy are named in the licence files kept inside the bundle. */
export const WHEELS=Object.freeze([
 {file:'numpy-2.4.6-cp314-cp314-pyemscripten_2026_0_wasm32.whl',bytes:2960568,sha256:'a292c1f5d7d8a2208cd5e94fc467604c131cabcd2fc14fed6eefde121e7fabdf',license:'BSD-3-Clause'},
 {file:'scipy-1.18.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl',bytes:14029750,sha256:'17ee329a957863516d1bb6a6aaa0c60576fac027e9cd3d43de27f58b5b599b50',license:'BSD-3-Clause'},
 {file:'scikit_learn-1.8.0-cp314-cp314-pyemscripten_2026_0_wasm32.whl',bytes:4449204,sha256:'432f560f54c5283d13e9d7c11dddc8bdf2f15aec326cc1d7314f600786154181',license:'BSD-3-Clause'},
 {file:'joblib-1.5.3-py3-none-any.whl',bytes:180317,sha256:'fb2860ff70d0b6b43a3df5e3ce52d3a938ad2fcacd80a3f2f3f37e930843e607',license:'BSD-3-Clause'},
 {file:'threadpoolctl-3.6.0-py3-none-any.whl',bytes:18638,sha256:'3521783ffb6bf212e03fb67ec1955af206d6ba7ea09ac21f200875077bbbe7c2',license:'BSD-3-Clause'},
].map(Object.freeze));

/** One hash for the whole set. It names the folder and is part of every request and result. */
export const ASSETS_HASH=fingerprint({version:RUNTIME_VERSION,loader:LOADER,core:CORE,bundle:BUNDLE});
/** A new set gets a new folder, so a browser can keep these files for good and never mix two versions. */
export const ASSET_FOLDER=`/pyplot/ml-runtime/${RUNTIME_VERSION}-${ASSETS_HASH.slice(0,16)}/`;
export const RUNTIME=Object.freeze({id:'pyodide',version:RUNTIME_VERSION,packages:PACKAGES,assets:ASSETS_HASH});
