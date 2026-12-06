// XS probe 06: end-to-end through the real child worker, workspace entry, transport, stage, client and API.
import {readFileSync} from 'node:fs';
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const {makeStack,CORE}=await import(ROOT+'/tests/helpers/pyplot-ingestion-stack.mjs');
const {previewFromDiscovery}=await import(CORE+'import-wizard-live.mjs');
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
const key=()=>'k_'+crypto.randomUUID().replace(/-/g,'');
const src=(kind,format,d)=>({version:1,kind,id:'src-'+crypto.randomUUID().replace(/-/g,''),format,fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}});
async function flow(api,{kind,format,text,blob,types,options={},locationPick},{importIt=true}={}){
 blob??=new Blob([text]);
 const d=await api.discoverSource({blob,source:{kind},format,options});
 let location,p;
 if(kind==='excel'){location={...d.discovery.locations.find(locationPick??(()=>true))};p=d.discovery.previews[location.id];}else p=Object.values(d.discovery.previews)[0];
 const {preview,headerRow}=previewFromDiscovery(p,kind==='excel'?d.discovery.details?.[location.id]:undefined);
 const source=['excel','csv','tsv','json'].includes(kind)?src(kind,format,d):{kind};
 const configuration={version:1,name:'P',hasHeaders:headerRow||kind!=='excel',columns:preview.headers.map((h,j)=>({id:'c'+j,name:h,type:types[j]??'text',roles:[]}))};
 const args={blob,source,format,options,configuration,preview,...(location?{location:{...location,version:1,sourceId:source.id}}:{})};
 if(!importIt)return {d,args};
 return {d,args,r:await api.importSource({...args,registrationKey:key()})};
}
const rows=async(client,r)=>(await client.request('range',{datasetId:r.dataset.id,version:1,offset:0,limit:10})).columns.map(c=>c.values);
// A. numeric precision: JSON vs CSV for the same 17-significant-digit lexemes
{
 const {api,client}=await makeStack();
 const lex=['0.30000000000000001','0.12345678901234567','1.0000000000000001'];
 try{const {r}=await flow(api,{kind:'json',format:'json',text:'['+lex.map(x=>'{"v":'+x+'}').join(',')+']',types:['number']});out('A json 17-digit lexemes',{registered:(await rows(client,r))[0],lexemes:lex});}catch(e){out('A json',{err:e.code+': '+e.message});}
 try{await flow(api,{kind:'csv',format:'csv',text:'v\n'+lex.join('\n')+'\n',types:['number']});out('A csv 17-digit lexemes',{registered:true});}catch(e){out('A csv 17-digit lexemes',{rejected:e.code+': '+e.message});}
 try{await flow(api,{kind:'json',format:'json',text:'[{"v":0.300000000000000001}]',types:['number']});out('A json 18-digit',{registered:true});}catch(e){out('A json 18-digit',{rejected:e.code+': '+e.message});}
}
// B. prototype-named keys end to end (JSON records and CSV headers)
{
 const {api,client}=await makeStack();
 try{const {r}=await flow(api,{kind:'json',format:'json',text:'[{"__proto__":"a","constructor":"b","toString":"c","hasOwnProperty":"d"}]',types:[]});out('B json proto keys',{columns:r.dataset.columns.map(c=>c.name),values:await rows(client,r),polluted:({}).a!==undefined||Object.prototype.hasOwnProperty('__x')});}catch(e){out('B json proto keys',{err:e.code+': '+e.message});}
 try{const {r}=await flow(api,{kind:'csv',format:'csv',text:'__proto__,constructor,prototype\n1,2,3\n',types:[]});out('B csv proto headers',{columns:r.dataset.columns.map(c=>c.name),values:await rows(client,r)});}catch(e){out('B csv proto headers',{err:e.code+': '+e.message});}
 try{await flow(api,{kind:'json',format:'json',text:'[{"a":1,"a":2}]',types:['number']});out('B json dup key',{accepted:true});}catch(e){out('B json dup key',{rejected:e.code+': '+e.message});}
 try{await flow(api,{kind:'json',format:'json',text:'['.repeat(65)+']'.repeat(65),types:[]});out('B json depth 65',{accepted:true});}catch(e){out('B json depth 65',{rejected:e.code+': '+e.message});}
}
// C. formula-like values preserved verbatim (no evaluation, no neutralisation at import)
{
 const {api,client}=await makeStack();
 const {r}=await flow(api,{kind:'csv',format:'csv',text:'f\n"=HYPERLINK(""http://x"",""y"")"\n+1+1\n-2+3\n@SUM(A1)\n"=cmd|\' /C calc\'!A0"\n',types:['text']});
 out('C formula-like CSV values',{values:(await rows(client,r))[0]});
 const xs=await makeStack();
 const {r:r2}=await flow(xs.api,{kind:'excel',format:'xlsx',blob:new Blob([readFileSync(new URL('../fixtures/xs-formulas.xlsx',import.meta.url))]),types:['mixed','text','mixed','mixed'],options:{}});
 out('C xlsx formulas',{values:await rows(xs.client,r2),cols:r2.dataset.columns.map(c=>c.name)});
}
// D. error-message leakage of source content
{
 const {api}=await makeStack();const secret='SECRET_TOKEN_9f8e';
 const cases=[['csv','csv','a,b\n"'+secret+'"x,1\n'],['csv','csv','a\n'+secret+'"q\n'],['json','json','[{"a":"'+secret+'"} '+secret+']'],['json','json','{"'+secret+'":1,"'+secret+'":2}'],['csv','csv','a\n'+secret+'\0\n']];
 for(const [kind,format,text] of cases){try{await api.discoverSource({blob:new Blob([text]),source:{kind},format,options:{}});out('D '+format,{accepted:true});}catch(e){out('D '+format,{code:e.code,leaks:e.message.includes(secret),msg:e.message});}}
 // header drift message leaks configured column name (source-derived), bounded 64
 try{await flow(api,{kind:'csv',format:'csv',text:secret+'\nabc\n',types:['number']});}catch(e){out('D typing error message',{code:e.code,leaksHeader:e.message.includes(secret),msg:e.message});}
}
// E. bidi / format characters in workbook-derived labels reach the UI unchanged
{
 const {api}=await makeStack();
 const d=await api.discoverSource({blob:new Blob([readFileSync(new URL('../fixtures/xs-bidi.xlsx',import.meta.url))]),source:{kind:'excel'},format:'xlsx',options:{}});
 out('E bidi labels',{labels:d.discovery.locations.map(l=>JSON.stringify(l.label)),sheetNames:d.discovery.sheets.map(s=>JSON.stringify(s.name)),hasRLO:d.discovery.locations.some(l=>l.label.includes('‮'))});
}
// F. atomicity: late invalid row, cancellation mid-import
{
 const {api,client}=await makeStack();
 const many='v\n'+Array.from({length:20000},(_,i)=>i===19000?'bad':String(i)).join('\n')+'\n';
 try{await flow(api,{kind:'csv',format:'csv',text:many,types:['number']});out('F late invalid',{registered:true});}catch(e){out('F late invalid',{code:e.code,datasets:(await client.request('list')).datasets.length});}
 const big='v\n'+Array.from({length:300000},(_,i)=>String(i)).join('\n')+'\n';
 const {args}=await flow(api,{kind:'csv',format:'csv',text:big,types:['number']},{importIt:false});
 const c=new AbortController();let seen=0;
 try{await api.importSource({...args,registrationKey:key()},{signal:c.signal,onProgress:(n,t)=>{seen=n;if(n>t/4)c.abort();}});out('F cancel',{completed:true});}catch(e){out('F cancel',{code:e.code,progressAtAbort:seen,datasets:(await client.request('list')).datasets.length});}
 const r=await api.importSource({...args,registrationKey:key()});out('F after cancel, fresh import works',{rows:r.dataset.rowCount,datasets:(await client.request('list')).datasets.length});
}
process.exit(0);
