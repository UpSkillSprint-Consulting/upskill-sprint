import {readFileSync} from 'node:fs';
import {rootUrl} from './probe-root.mjs';const X=await import(rootUrl('pyplot','core','ingest','xlsx-adapter.mjs'));
for(const f of ['xs-xf-131072-rand.xlsx','xs-xf-131073-rand.xlsx']){try{await X.discover(new Blob([readFileSync(new URL('../fixtures/'+f,import.meta.url))]));console.log(f,'OK');}catch(e){console.log(f,e.code,e.message);}}
