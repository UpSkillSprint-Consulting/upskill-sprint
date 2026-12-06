// XS probe 13: clipboard path as the live wizard performs it (text -> Blob -> workspace worker).
import {rootUrl} from './probe-root.mjs';
const {makeStack}=await import(rootUrl('tests','helpers','pyplot-ingestion-stack.mjs'));
const {isWellFormed}=await import(rootUrl('pyplot','core','import-wizard-live.mjs'));
const {api}=await makeStack();
for(const [n,text] of [['lone surrogate','h\tx\na\t\uD800b\n'],['leading U+FEFF','﻿h\tx\n1\t2\n'],['NUL','h\n\u0000\n'],['bidi','h\n‮abc\n']]){
 if(!isWellFormed(text)){console.log(JSON.stringify({n,code:'INVALID_WIZARD_INPUT',stage:'before Blob construction'}));continue;}
 try{const d=await api.discoverSource({blob:new Blob([text],{type:'text/plain'}),source:{kind:'clipboard'},format:'tsv',options:{delimiter:'\t'}});const p=Object.values(d.discovery.previews)[0];console.log(JSON.stringify({n,headers:p.headers,rows:p.rows,bom:d.discovery.diagnostics.bom}));}
 catch(e){console.log(JSON.stringify({n,code:e.code,msg:e.message}));}
}
process.exit(0);
