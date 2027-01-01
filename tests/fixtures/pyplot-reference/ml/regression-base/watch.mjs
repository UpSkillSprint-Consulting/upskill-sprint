// Stands between the engine and the real Python, and notes everything that the engine hands over: settings, the constructor of the run, and every later call.
const copy=value=>value instanceof Uint8Array?value.slice():structuredClone(value),METHODS=['check','fold','finish','test'];
export function watched(python,note){
 const passes=(name,call)=>(...args)=>{note(name,args.filter(value=>typeof value!=='function'&&!value?.toJs).map(copy));return call(...args);};
 const runOf=run=>({destroy:()=>run.destroy(),...Object.fromEntries(METHODS.map(name=>[name,Object.assign(passes(name,(...args)=>{const method=run[name];try{return method(...args);}finally{method.destroy();}}),{destroy(){}})]))});
 return {toPy:passes('setup',value=>python.toPy(value)),pyimport(name){const code=python.pyimport(name);return {Run:passes('Run',(...args)=>{const make=code.Run;try{return runOf(make(...args));}finally{make.destroy();}}),destroy:()=>code.destroy()};}};
}
/** Every number in a note: bytes are read both as numbers and as row positions, because the reader cannot know which they are. */
export function numbersIn(value){
 if(value instanceof Uint8Array){const own=value.slice().buffer;return [...(own.byteLength%8?[]:new Float64Array(own)),...new Uint32Array(own)];}
 return typeof value==='number'?[value]:value&&typeof value==='object'?Object.values(value).flatMap(numbersIn):[];
}
