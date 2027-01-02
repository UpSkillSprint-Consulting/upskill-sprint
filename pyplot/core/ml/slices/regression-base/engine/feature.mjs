// What this engine adds to the one list of ML Studio features. The live list in integration/feature-list.mjs is still empty: ML10 adds this to it.
import {EVIDENCE,MEASURES,METHODS,PYTHON_EVIDENCE,SPLITS} from './methods.mjs';
import {PYTHON} from './python.mjs';

const proved=evidence=>({evidence,reason:null}),not=reason=>({evidence:null,reason});
/** Proved in both browsers, and as a script and a notebook that ran for real. */
const PROVED={browser:proved(EVIDENCE),script:proved(PYTHON_EVIDENCE),notebook:proved(PYTHON_EVIDENCE)},none=reason=>({browser:not(reason),script:not(reason),notebook:not(reason)});
export const REGRESSION_BASE={manifest:{kind:'ml-feature',schemaVersion:1,id:'regression-base',version:1,package:'ML08',
 methods:METHODS.map(method=>({method,local:null,modes:PROVED})),measures:MEASURES.map(measure=>({measure,modes:PROVED})),
 splits:SPLITS.map(split=>({split,modes:PROVED})),
 searches:[{search:'fixed',modes:PROVED},...['random','grid'].map(search=>({search,modes:none('ML15 brings the search for the best settings')}))],charts:[],presets:[]},python:PYTHON};
