// Writes values and calls as Python. Everything that comes from a project passes through `literal`, so a column name can never become code.
import {refuse} from '../contracts/base.mjs';

const NAME=/^[A-Za-z][A-Za-z0-9_]{0,63}$/,KEYWORDS=new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '));
/** Libraries that a step or a measure may come from. */
const LIBRARIES=['sklearn','numpy','scipy'];
/** JSON text is also a Python string: every quote, backslash and line break is escaped. */
export function literal(value,indent=0){
 if(value===null)return 'None';
 if(typeof value==='boolean')return value?'True':'False';
 if(typeof value==='number'){if(!Number.isFinite(value))refuse('invalid','A value cannot be written as Python');return Object.is(value,-0)?'-0.0':String(value);}
 if(typeof value==='string')return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));
 const list=Array.isArray(value);
 if(!list&&Object.getPrototypeOf(value)!==Object.prototype)refuse('invalid','A value cannot be written as Python');
 const items=list?value.map(item=>literal(item,indent+4)):Object.entries(value).map(([key,item])=>`${literal(key)}: ${literal(item,indent+4)}`),[open,close]=list?'[]':'{}',line=open+items.join(', ')+close;
 if(!items.length||line.length<110-indent&&!line.includes('\n'))return line;
 const pad=' '.repeat(indent+4);return `${open}\n${items.map(item=>pad+item).join(',\n')},\n${' '.repeat(indent)}${close}`;
}
/** A call to a library, or the thing itself with `use`. Arguments are plain values, other calls, or `setting(step, key)`. */
export const call=(from,name,args={})=>Object.freeze({call:from,name,args:Object.freeze({...args})});
export const use=(from,name)=>Object.freeze({use:from,name});
export const setting=(step,key)=>Object.freeze({setting:[step,key]});
/** Turns a tree of calls into Python text. `imports` collects what has to be imported. */
export function expression(tree,imports){
 if(Array.isArray(tree))return `[${tree.map(item=>expression(item,imports)).join(', ')}]`;
 if(tree===null||typeof tree!=='object')return literal(tree);
 if(tree.setting)return `settings[${literal(tree.setting[0])}][${literal(tree.setting[1])}]`;
 const from=tree.call??tree.use,{name}=tree;
 if(typeof from!=='string'||from.split('.').some(part=>!NAME.test(part)||KEYWORDS.has(part))||!LIBRARIES.includes(from.split('.')[0])||!NAME.test(name)||KEYWORDS.has(name))refuse('invalid','A step uses something that is not allowed in a Python file');
 if(imports.get(name)&&imports.get(name)!==from)refuse('invalid',`Two steps need a different "${name}"`);
 imports.set(name,from);
 if(tree.use)return name;
 const args=Object.entries(tree.args).map(([key,value])=>{if(!NAME.test(key)||KEYWORDS.has(key))refuse('invalid','A step has a setting that is not allowed');return `${key}=${expression(value,imports)}`;});
 return `${name}(${args.join(', ')})`;
}
/**
 * The Python of one chart: the lines of a function that gets `run` and returns `chart(...)`. A slice writes it by hand as fixed text, and it only
 * works out numbers. This is a guard against mistakes, not against its author, so it simply refuses words that have no place there.
 */
export function chartBody(source){
 if(typeof source!=='string'||source.length>8000||!/^\S/.test(source)||!/\breturn chart\(/.test(source))refuse('invalid','The Python of a chart must return a chart');
 if(/\b(?:import|exec|eval|open|compile|globals|locals|getattr|setattr|input|global|nonlocal|Path|DATA_PATH|ROWS|CELLS|TARGET|TABLE|USED|SPLIT|ANALYSIS|TRIALS|GUESSES|RESULT|SNAPSHOT|RECORDED|NEEDS|CHARTS|FIGURES|MEASURES|FINAL_MODEL|FOLDER|VALUES|HIDDEN|LEFT_OUT|DIFFERENCES|COMPLETED|STEPS|MADE|SOURCE|RUN_SETTINGS|begin_step|end_step|end_run|forget_from|get_ipython|remove_saved|COMPARED|MISSING_CHARTS|json|sys|os)\b|__|[^\n\x20-\x7e]/.test(source))refuse('invalid','The Python of a chart may only work out numbers from its run');
 return source.trimEnd().split('\n').map(line=>line?'    '+line:line).join('\n');
}
