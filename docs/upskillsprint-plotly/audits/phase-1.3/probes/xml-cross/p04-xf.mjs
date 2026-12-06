import {readFileSync} from 'node:fs';
const X=await import((process.env.REV??'/home/claude/wt/rev-2de5c07')+'/pyplot/core/ingest/xlsx-adapter.mjs');
for(const f of ['xs-xf-131072-rand.xlsx','xs-xf-131073-rand.xlsx']){try{await X.discover(new Blob([readFileSync(new URL('../fixtures/'+f,import.meta.url))]));console.log(f,'OK');}catch(e){console.log(f,e.code,e.message);}}
