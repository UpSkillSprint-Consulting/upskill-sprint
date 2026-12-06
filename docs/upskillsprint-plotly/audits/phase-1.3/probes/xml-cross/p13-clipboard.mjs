// XS probe 13: clipboard path as the live wizard performs it (text -> Blob -> workspace worker).
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const {makeStack}=await import(ROOT+'/tests/helpers/pyplot-ingestion-stack.mjs');
const {api}=await makeStack();
for(const [n,text] of [['lone surrogate','h\tx\na\t\uD800b\n'],['leading U+FEFF','﻿h\tx\n1\t2\n'],['NUL','h\n\u0000\n'],['bidi','h\n‮abc\n']]){
 try{const d=await api.discoverSource({blob:new Blob([text],{type:'text/plain'}),source:{kind:'clipboard'},format:'tsv',options:{delimiter:'\t'}});const p=Object.values(d.discovery.previews)[0];console.log(JSON.stringify({n,headers:p.headers,rows:p.rows,bom:d.discovery.diagnostics.bom}));}
 catch(e){console.log(JSON.stringify({n,code:e.code,msg:e.message}));}
}
process.exit(0);
