// DATA-07: header drift check between preview-time configuration and import.
// Blank or whitespace-only headers are unnamed on both sides; an unnamed
// source header matches the synthetic 'Column N' label shown in the preview.
const named=h=>typeof h==='string'&&h.trim()!==''?h:null;
export function headerMatches(expected,actual,index){
 const e=named(expected),a=named(actual);
 return e===null||e===a||(a===null&&e==='Column '+(index+1));
}
