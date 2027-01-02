// What this engine adds to the one list of ML Studio features. The live list in integration/feature-list.mjs is still empty: ML10 adds this to it.
import {EVIDENCE,MEASURES,METHODS,SPLITS} from './methods.mjs';

const proved={evidence:EVIDENCE,reason:null},not=reason=>({evidence:null,reason}),later=not('Part 3 of ML08 makes and proves the Python files');
/** Proved in the browser. Without proved Python files nothing of it may be switched on. */
const BROWSER={browser:proved,script:later,notebook:later},none=reason=>({browser:not(reason),script:not(reason),notebook:not(reason)});
const NEXT='Part 2 of ML08 proves this split';
export const REGRESSION_BASE={manifest:{kind:'ml-feature',schemaVersion:1,id:'regression-base',version:1,package:'ML08',
 methods:METHODS.map(method=>({method,local:null,modes:BROWSER})),measures:MEASURES.map(measure=>({measure,modes:BROWSER})),
 splits:['grouped','grouped-ordered','ordered','random'].map(split=>({split,modes:SPLITS.includes(split)?BROWSER:none(NEXT)})),
 searches:[{search:'fixed',modes:BROWSER},...['random','grid'].map(search=>({search,modes:none('ML15 brings the search for the best settings')}))],charts:[],presets:[]}};
