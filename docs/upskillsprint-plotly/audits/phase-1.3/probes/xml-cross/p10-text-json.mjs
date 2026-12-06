// XS probe 10: CSV/TSV, text decoder, clipboard and JSON reader/adapter edge cases (direct module calls).
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const C='file://'+ROOT+'/pyplot/core/ingest/';
const D=await import(C+'delimited-adapter.mjs'),T=await import(C+'text-decoder.mjs'),JR=await import(C+'json-reader.mjs'),JA=await import(C+'json-adapter.mjs');
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
const tryIt=async(name,f)=>{try{const r=await f();out(name,{ok:true,r});}catch(e){out(name,{ok:false,code:e.code??e.name,msg:String(e.message).slice(0,160)});}};
const b=a=>new Uint8Array(a);const u16le=s=>{const x=new Uint8Array(s.length*2);for(let i=0;i<s.length;i++){x[2*i]=s.charCodeAt(i)&255;x[2*i+1]=s.charCodeAt(i)>>8;}return x;};
// text decoder
await tryIt('utf8 BOM vs explicit utf-16le',()=>T.decodeText(b([0xEF,0xBB,0xBF,0x61]),{encoding:'utf-16le'}));
await tryIt('utf16le BOM default',()=>T.decodeText(b([0xFF,0xFE,...u16le('a,b')])).text);
await tryIt('utf16le no BOM read as utf8',()=>T.decodeText(u16le('a,b')).text);
await tryIt('lone surrogate utf16',()=>T.decodeText(b([0xFF,0xFE,0x00,0xD8,0x61,0x00]),{}).text);
await tryIt('windows-1252 C1/0x81',()=>JSON.stringify(T.decodeText(b([0x80,0x81,0x9B,0x1B]),{encoding:'windows-1252'}).text));
await tryIt('utf8 BOM split 1 byte at a time',()=>{const d=T.createTextDecoder({});let s='';for(const x of [0xEF,0xBB,0xBF,0x61,0xC3,0xA9])s+=d.decode(b([x]));return s+d.finish();});
// delimited
const csv=(t,o={})=>D.read(new Blob([t]),{hasHeaders:true,...o});
await tryIt('field 32768 units',()=>csv('a\n"'+'x'.repeat(32768)+'"\n').then(r=>r.rows));
await tryIt('2001 columns',()=>csv(Array.from({length:2001},(_,i)=>'c'+i).join(',')+'\n').then(r=>r.columns));
await tryIt('ragged default error',()=>csv('a,b\n1\n'));
await tryIt('esc control char in value kept',()=>csv('a\n\u001b[31mred\n').then(r=>JSON.stringify(r.data)));
await tryIt('detect ambiguous delimiter',()=>D.detectDelimiter('a;b,c\n1;2,3\n',{complete:true}).ambiguous);
await tryIt('header units > metadata (1000 cols x 600 chars)',()=>csv(Array.from({length:1700},(_,i)=>'h'.repeat(600)+i).join(',')+'\n').then(r=>r.columns));
await tryIt('clipboard lone surrogate',()=>D.parseDelimitedText('a\n\uD800\n',{hasHeaders:true}));
await tryIt('clipboard over 10M',()=>D.parseDelimitedText('a'.repeat(10000001),{hasHeaders:true}));
await tryIt('unknown option rejected',()=>csv('a\n1\n',{evil:1}));
await tryIt('limits may only lower',()=>csv('a\n1\n',{limits:{rows:600000}}));
// JSON reader
const pj=t=>JR.parseJsonText(t);
await tryIt('json 17 sig digits silently rounded',()=>[pj('0.30000000000000001'),pj('0.12345678901234567'),pj('1.0000000000000001'),pj('9007199254740991.5')]);
await tryIt('json 16 sig digits',()=>[pj('0.1234567890123457'),pj('9.999999999999999e22')]);
await tryIt('json -0',()=>Object.is(pj('-0'),-0));
await tryIt('json 1e400',()=>pj('1e400'));
await tryIt('json 1e-400',()=>pj('1e-400'));
await tryIt('json 2^53+1',()=>pj('9007199254740993'));
await tryIt('json utf16 BOM bytes',()=>JR.parseJsonBytes(b([0xFF,0xFE,0x5B,0,0x5D,0])));
await tryIt('json lone surrogate escape',()=>pj('"\\uD800"'));
await tryIt('json raw control',()=>pj('"a\u0001"'));
await tryIt('json __proto__ toPlainValue',()=>{const o=JR.toPlainValue(pj('{"__proto__":{"x":1},"constructor":2}'));return [Object.getPrototypeOf(o),Object.keys(o),({}).x];});
await tryIt('json key 257 units',()=>pj('{"'+'k'.repeat(257)+'":1}'));
await tryIt('json 2001 members',()=>pj('{'+Array.from({length:2001},(_,i)=>'"k'+i+'":1').join(',')+'}'));
await tryIt('json trailing comma',()=>pj('[1,]'));
await tryIt('json NaN literal',()=>pj('[NaN]'));
// containers memory: 2,000,000 empty arrays
{const t0=process.memoryUsage().heapUsed,tt=performance.now();let r;try{r=pj('['+'[],'.repeat(499999)+'[]]').length;}catch(e){r=e.code+': '+e.message;}out('json 500k empty arrays (1.5 MB text)',{r,heapDeltaMB:Math.round((process.memoryUsage().heapUsed-t0)/1048576),ms:Math.round(performance.now()-tt)});}
// adapter
const ja=(t,req={})=>JA.read(new Blob([t]),req,{onRow:()=>{}});
await tryIt('json nested reject',()=>ja('[{"a":{"b":1}}]'));
await tryIt('json nested json-text',async()=>{const rows=[];await JA.read(new Blob(['[{"a":{"b":[1,"x"]}}]']),{nested:'json-text'},{onRow:r=>rows.push(r)});return rows;});
await tryIt('json mixed kinds',()=>ja('[{"a":1},[1]]'));
await tryIt('json path traversal __proto__',()=>ja('{"d":[{"a":1}]}',{path:'/__proto__'}));
await tryIt('json path constructor',()=>ja('{"d":[{"a":1}]}',{path:'/constructor'}));
await tryIt('json records width union > 2000',()=>ja('['+Array.from({length:2001},(_,i)=>'{"k'+i+'":1}').join(',')+']'));
await tryIt('json unknown request key',()=>ja('[{"a":1}]',{evil:1}));
