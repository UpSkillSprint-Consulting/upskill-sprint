// ARC-07: regression guard for the production activation gate and DATA-07 header drift.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const core=path.join(__dirname,'..','pyplot','core');
const read=f=>fs.readFileSync(path.join(core,f),'utf8');
test('production dataset worker wires only the disabled ingestion worker and never enables imports',()=>{
 const src=read('dataset.worker.mjs');
 assert.match(src,/ingestion-disabled\.worker\.mjs/);
 assert.doesNotMatch(src,/ingestion\.worker\.mjs/);
 assert.doesNotMatch(src,/importsEnabled/);
 assert.doesNotMatch(src,/live-import/);
});
test('disabled ingestion worker never reads sources or reports success',()=>{
 const src=read('ingestion-disabled.worker.mjs').replace(/^\s*\/\/.*$/gm,'');
 for(const banned of [/import\s/,/\.arrayBuffer|\.stream\(|\.text\(|FileReader/,/kind:'result'|kind:"result"/])assert.doesNotMatch(src,banned);
 assert.match(src,/kind:'disabled'/);
});
test('attachWorker defaults importsEnabled to false and the test-only enabling worker stays outside pyplot/',()=>{
 assert.match(read('worker-entry.mjs'),/importsEnabled=false/);
 assert.ok(!fs.existsSync(path.join(core,'live-import.worker.mjs')));
 const shipped=fs.readdirSync(core,{recursive:true}).filter(f=>/\.m?js$/.test(f));
 for(const f of shipped)assert.doesNotMatch(fs.readFileSync(path.join(core,f),'utf8'),/importsEnabled\s*:\s*true/,f);
});
test('wizard default is not live',async()=>{
 const src=read('import-wizard.mjs');assert.match(src,/liveImports/);
 assert.doesNotMatch(src,/liveImports\s*=\s*true/);
});
test('header drift: blank and whitespace headers are unnamed on both sides (DATA-07)',async()=>{
 const {headerMatches}=await import('../pyplot/core/ingest/headers.mjs');
 assert.equal(headerMatches('Strength','Strength',0),true);
 assert.equal(headerMatches('Strength','Yield',0),false);
 assert.equal(headerMatches('Column 2',null,1),true);
 assert.equal(headerMatches('Column 2','   ',1),true);
 assert.equal(headerMatches('Column 2','',1),true);
 assert.equal(headerMatches('Column 3',null,1),false);
 assert.equal(headerMatches('   ','Anything',0),true);
 assert.equal(headerMatches(null,'Lot',0),true);
 assert.equal(headerMatches('Lot',null,0),false);
});
