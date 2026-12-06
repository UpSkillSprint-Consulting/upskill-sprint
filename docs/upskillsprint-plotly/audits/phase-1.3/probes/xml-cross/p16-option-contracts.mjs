// XS probe 16: unknown-option handling and error codes per adapter.
import {readFileSync} from 'node:fs';
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';const C='file://'+ROOT+'/pyplot/core/ingest/';
const X=await import(C+'xlsx-adapter.mjs'),D=await import(C+'delimited-adapter.mjs'),J=await import(C+'json-adapter.mjs');
const x=new Blob([readFileSync(new URL('../fixtures/xs-merged.xlsx',import.meta.url))]);
const r=async(n,f)=>{try{await f();console.log(n,'ACCEPTED');}catch(e){console.log(n,e.code);}};
await r('xlsx discover {evil:1}',()=>X.discover(x,{evil:1}));
await r('xlsx read unknown key',async()=>{const d=await X.discover(x);await X.read(x,{location:d.locations[0],evil:1},{onRow:()=>{}});});
await r('csv discover {evil:1}',()=>D.discover(new Blob(['a\n1\n']),{evil:1}));
await r('json discover {evil:1}',()=>J.discover(new Blob(['[{"a":1}]']),{evil:1}));
await r('json limits bad',()=>J.discover(new Blob(['[{"a":1}]']),{},{limits:{rows:0}}));
await r('csv limits bad',()=>D.discover(new Blob(['a\n1\n']),{limits:{rows:0}}));
