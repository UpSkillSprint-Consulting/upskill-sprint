// XS probe 03: discovery/read over crafted structural workbooks, with network/eval traps.
import {readFileSync} from 'node:fs';
const ROOT=process.env.REV??'/home/claude/wt/rev-2de5c07';
const calls=[];
globalThis.fetch=(...a)=>{calls.push(['fetch',String(a[0])]);throw new Error('fetch trapped');};
globalThis.XMLHttpRequest=function(){calls.push(['xhr']);throw new Error('xhr trapped');};
globalThis.WebSocket=function(){calls.push(['ws']);throw new Error('ws trapped');};
const realEval=globalThis.eval;globalThis.eval=(...a)=>{calls.push(['eval']);return realEval(...a);};
const RealFunction=Function;
const X=await import(ROOT+'/pyplot/core/ingest/xlsx-adapter.mjs');
const FIX=new URL('../fixtures/',import.meta.url);
const load=f=>new Blob([readFileSync(new URL(f,FIX))]);
const only=process.argv.slice(2);
async function disc(f,opts){const t=performance.now();try{const d=await X.discover(load(f),opts??{});return {ok:true,ms:Math.round(performance.now()-t),d};}catch(e){return {ok:false,ms:Math.round(performance.now()-t),code:e.code??e.name,msg:e.message};}}
const out=(name,o)=>console.log(JSON.stringify({name,...o}));
const want=f=>!only.length||only.includes(f);
for(const f of ['xs-spill-16.xlsx','xs-spill-64.xlsx','xs-spill-256.xlsx']){if(!want(f))continue;const r=await disc(f);out(f,{ok:r.ok,ms:r.ms,code:r.code,locations:r.d?.locations.length,spillLocs:r.d?.locations.filter(l=>l.kind==='spill-range').length});}
if(want('tables')){
 let r=await disc('xs-tables-dupid.xlsx');const ids=r.d?.locations.map(l=>l.id);out('xs-tables-dupid.xlsx',{ok:r.ok,ids,unique:new Set(ids).size===ids?.length,detailKeys:r.d&&Object.keys(r.d.details)});
 if(r.ok){const sheet={id:r.d.sheets[0].id,name:r.d.sheets[0].name};const rows=[];try{await X.read(load('xs-tables-dupid.xlsx'),{location:{kind:'table',id:'t',label:'t',sheet,table:{id:'table-1',name:'Tbl_3'}},hasHeaders:true},{onRow:x=>rows.push(x)});out('dupid read T3 via table-1',{ok:true,rows});}catch(e){out('dupid read T3 via table-1',{ok:false,code:e.code,msg:e.message});}}
 r=await disc('xs-tables-5000.xlsx');out('xs-tables-5000.xlsx',{ok:r.ok,ms:r.ms,code:r.code,msg:r.msg,locations:r.d?.locations.length,notes:r.d?.notes.length,omitted:r.d?.diagnostics.omittedLocations});
}
if(want('names')){
 const r=await disc('xs-names.xlsx');
 out('xs-names.xlsx',{ok:r.ok,code:r.code,msg:r.msg,named:r.d?.locations.filter(l=>l.kind==='named-range').map(l=>[l.id,l.name,l.scope,l.scopeSheet?.name,JSON.stringify(l.address),r.d.details[l.id].hidden]),unresolved:r.d?.unresolved.map(u=>[u.name,u.reason]),builtIn:r.d?.builtInNames.map(b=>b.name)});
 if(r.ok){const sheet={id:r.d.sheets[0].id,name:r.d.sheets[0].name};
  for(const loc of r.d.locations.filter(l=>l.kind==='named-range')){const rows=[];try{await X.read(load('xs-names.xlsx'),{location:loc,hasHeaders:false},{onRow:x=>rows.push(x)});out('read name '+loc.id+' '+loc.name+(loc.scopeSheet?'@'+loc.scopeSheet.name:''),{ok:true,rows});}catch(e){out('read name '+loc.id,{ok:false,code:e.code,msg:e.message});}}
 }
}
for(const f of ['xs-numfmt-4097.xlsx','xs-xf-131073.xlsx','xs-style-oob.xlsx','xs-fmt-long.xlsx','xs-date-fmt.xlsx','xs-sst-oob.xlsx','xs-sst-neg.xlsx','xs-sst-phonetic.xlsx','xs-xescape.xlsx','xs-merged.xlsx','xs-formulas.xlsx']){
 if(!want(f))continue;const r=await disc(f);out(f,{ok:r.ok,code:r.code,msg:r.msg,preview:r.d?.previews[r.d.locations[0]?.id]?.rows,diag:r.d&&{formulaCells:r.d.diagnostics.formulaCells,uncached:r.d.diagnostics.uncachedFormulaCells,evaluated:r.d.diagnostics.formulasEvaluated}});
}
for(const f of ['xs-dimension.xlsx','xs-far-cells.xlsx']){if(!want(f))continue;const r=await disc(f);out(f,{ok:r.ok,ms:r.ms,usedRange:r.d?.sheets[0].usedRange,detail:r.d&&r.d.details[r.d.locations[0].id],previewRows:r.d?.previews[r.d.locations[0].id].rows.length});
 if(r.ok&&f==='xs-far-cells.xlsx'){try{await X.read(load(f),{location:r.d.locations[0],hasHeaders:false},{onRow:()=>{}});out(f+' read whole sheet',{ok:true});}catch(e){out(f+' read whole sheet',{ok:false,code:e.code,msg:e.message});}}}
for(const f of ['xs-external.xlsm','xs-macrosheet.xlsm']){if(!want(f))continue;const r=await disc(f);out(f,{ok:r.ok,code:r.code,msg:r.msg,format:r.d?.format,sheets:r.d?.sheets.map(s=>[s.name,s.type,s.supported]),diag:r.d?.diagnostics,notes:r.d?.notes,unresolved:r.d?.unresolved});}
for(const f of ['xs-xltx.xlsx','xs-xltm.xlsx','xs-xlam.xlsx','xs-xlsb.xlsx','xs-xlsm-as-xlsx.xlsx','xs-rel-dotdot.xlsx','xs-rel-abs.xlsx','xs-rel-dot.xlsx','xs-rel-pct.xlsx','xs-rel-backslash.xlsx','xs-rel-scheme.xlsx','xs-rel-external-sheet.xlsx','xs-rel-case.xlsx','xs-rel-unused-unsafe.xlsx']){
 if(!want(f))continue;const r=await disc(f,f==='xs-xlsm-as-xlsx.xlsx'?{format:'xlsx'}:{});out(f,{ok:r.ok,code:r.code,msg:r.msg,format:r.d?.format,locs:r.d?.locations.length});
}
if(want('legacy')){const T=new URL('file://'+ROOT+'/tests/fixtures/xlsx/');for(const f of ['legacy-ole.xls','adv-billion-laughs.xlsx','adv-entity.xlsx','adv-doctype.xlsx','adv-pi.xlsx','adv-traversal.xlsx','adv-absolute-target.xlsx','adv-template.xlsx','macro.xlsm','adv-deep.xlsx','adv-ratio.xlsx','adv-utf8.xlsx']){const t=performance.now();try{const d=await X.discover(new Blob([readFileSync(new URL(f,T))]));out('repo:'+f,{ok:true,macro:d.diagnostics.macroProject});}catch(e){out('repo:'+f,{ok:false,code:e.code,msg:e.message});}}}
out('TRAPS',{calls});
