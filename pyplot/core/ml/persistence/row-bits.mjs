// Stores a set of rows as one bit for each row, written as text. A set takes the same small space however its rows are spread.
import {refuse} from '../contracts/base.mjs';

const MAX_ROWS=10_000_000,CHUNK=0x8000;
const toText=bytes=>{let text='';for(let at=0;at<bytes.length;at+=CHUNK)text+=String.fromCharCode(...bytes.subarray(at,at+CHUNK));return btoa(text);};
/** `rows` are positions below `count`. */
export function packRows(rows,count){
 const bytes=new Uint8Array(Math.ceil(count/8));
 for(const row of rows){if(!Number.isInteger(row)||row<0||row>=count)refuse('invalid','A row is outside the data');bytes[row>>3]|=1<<(row&7);}
 return toText(bytes);
}
/** Returns the positions in rising order. Text that `packRows` would not have written is refused. */
export function unpackRows(text,count,at='rows'){
 if(!Number.isSafeInteger(count)||count<1||count>MAX_ROWS)refuse('invalid',`${at} has no valid row count`);
 const size=Math.ceil(count/8);
 if(typeof text!=='string'||text.length!==Math.ceil(size/3)*4)refuse('invalid',`${at} does not fit its row count`);
 let raw;try{raw=atob(text);}catch{refuse('invalid',`${at} cannot be read`);}
 const bytes=Uint8Array.from(raw,char=>char.charCodeAt(0));
 if(bytes.length!==size||toText(bytes)!==text||count&7&&bytes[size-1]>>(count&7))refuse('invalid',`${at} cannot be read`);
 let total=0;for(let byte of bytes)while(byte){total+=byte&1;byte>>=1;}
 const rows=new Uint32Array(total);let next=0;
 for(let row=0;row<count;row++)if(bytes[row>>3]>>(row&7)&1)rows[next++]=row;
 return rows;
}
