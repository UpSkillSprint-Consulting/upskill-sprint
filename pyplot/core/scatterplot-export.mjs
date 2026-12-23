import {yieldToEventLoop} from './ingest/yield-to-event-loop.mjs';
import {formatScatterX} from './scatter-axes.mjs';

const numeric=value=>Object.is(value,-0)?'-0':String(value);

export async function scatterCsv(data,current,filter){
 const selected=filter&&new Set(filter);
 const {sourceIndices,x,y}=data.result.alignment;
 const secondary=data.result.secondary?.alignment;
 const sizes=data.result.fusion?.sizes?.values,secondarySizes=data.result.secondary?.fusion?.sizes?.values;
 const parts=['source_row,x,y'+(secondary?',y_secondary':'')+(sizes?',bubble_size':'')+'\r\n'];
 const type=data.request?.options?.dateX?data.xColumn.type:null;
 let primaryIndex=0,secondaryIndex=0,lines=[],scanned=0;
 while(primaryIndex<x.length||secondaryIndex<(secondary?.x.length??0)){
  const primaryRow=sourceIndices[primaryIndex]??Infinity;
  const secondaryRow=secondary?.sourceIndices[secondaryIndex]??Infinity;
  const row=Math.min(primaryRow,secondaryRow),primary=primaryRow===row,other=secondaryRow===row;
  const horizontal=formatScatterX(primary?x[primaryIndex]:secondary.x[secondaryIndex],type);
  const size=primary?sizes?.[primaryIndex]:secondarySizes?.[secondaryIndex];
  const primaryValue=primary?numeric(y[primaryIndex++]):'';
  const otherValue=other?numeric(secondary.y[secondaryIndex++]):'';
  if(!selected||selected.has(row+1))lines.push(`${row+1},${horizontal},${primaryValue}${secondary?','+otherValue:''}${sizes?','+(Number.isFinite(size)?numeric(size):''):''}\r\n`);
  if(++scanned%4096===0){
   parts.push(lines.join(''));lines=[];
   await yieldToEventLoop();
   if(!current())throw new Error('The active result changed during export.');
  }
 }
 if(lines.length)parts.push(lines.join(''));
 if(!current())throw new Error('The active result changed during export.');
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
