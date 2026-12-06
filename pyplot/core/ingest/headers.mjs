// DATA-07 / V-01: header drift check between preview-time configuration and import.
// Headers are compared after trimming surrounding whitespace (whitespace trimming
// may be chosen in Configure after the preview). Blank headers are unnamed on
// both sides; an unnamed source header matches the synthetic 'Column N' label.
// Preview headers are bounded to 4,096 UTF-16 units, so longer source headers
// match on that prefix.
export const HEADER_PREVIEW_UNITS=4096;
const named=h=>{if(typeof h!=='string')return null;const t=h.trim();return t===''?null:t;};
export function headerMatches(expected,actual,index){
 const e=named(expected);let a=named(actual);
 if(e===null)return true;
 if(a!==null&&a.length>HEADER_PREVIEW_UNITS&&e.length<=HEADER_PREVIEW_UNITS)a=named(a.slice(0,HEADER_PREVIEW_UNITS));
 return e===a||(a===null&&e==='Column '+(index+1));
}
