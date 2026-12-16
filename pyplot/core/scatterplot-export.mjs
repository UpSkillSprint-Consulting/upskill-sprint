import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';

const numeric=value=>Object.is(value,-0)?'-0':String(value);

export async function scatterCsv(data,current){
 const {sourceIndices,x,y}=data.result.alignment;
 const parts=['source_row,x,y\r\n'];
 for(let start=0;start<x.length;start+=4096){
  const lines=[];
  for(let i=start;i<Math.min(start+4096,x.length);i++)lines.push(`${sourceIndices[i]+1},${numeric(x[i])},${numeric(y[i])}\r\n`);
  parts.push(lines.join(''));
  if(x.length>4096)await yieldToEventLoop();
  if(!current())throw new Error('The active result changed during export.');
 }
 return parts;
}

export function downloadScatterFile(document,file,content){
 const browser=document.defaultView;
 const href=typeof content==='string'?content:browser.URL.createObjectURL(content);
 const link=document.createElement('a');
 link.href=href;link.download=file;
 document.body.append(link);link.click();link.remove();
 if(typeof content!=='string')browser.setTimeout(()=>browser.URL.revokeObjectURL(href),1000);
}

export function createScatterPrint(document){
 const browser=document.defaultView;
 let clear=()=>{};
 return {
  clear(){clear();},
  async print(url,title,current){
   clear();
   const image=document.createElement('img');
   image.src=url;image.alt=title;
   await image.decode();
   if(!current())throw new Error('The active result changed before printing.');
   const output=document.createElement('section'),heading=document.createElement('h1');
   output.id='pp-scatter-print';heading.textContent=title;
   output.append(heading,image);document.body.append(output);
   document.body.classList.add('pp-scatter-printing');
   clear=()=>{
    output.remove();document.body.classList.remove('pp-scatter-printing');
    browser.removeEventListener('afterprint',clear);
   };
   browser.addEventListener('afterprint',clear,{once:true});
   try{browser.print();}catch(error){clear();throw error;}
  },
 };
}
