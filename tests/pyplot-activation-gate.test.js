// ARC-07: regression guard for the production activation gate and DATA-07 header drift.
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const vm=require('node:vm');
const core=path.join(__dirname,'..','pyplot','core');
const read=f=>fs.readFileSync(path.join(core,f),'utf8');
test('production dataset worker wires only the disabled ingestion worker and never enables imports',async()=>{
 // Preserve the baseline test identity. The release now enables bounded file
 // imports on canonical hosts. Portable project import remains a separate gate.
 const {fileImportProject}=await import('../pyplot/core/csv-preview-config.mjs');
 const config=fs.readFileSync(path.join(core,'..','..','supabase-config.js'),'utf8');
 const module={exports:{}};
 vm.runInNewContext(config,{module});
 for(const url of ['https://upskillsprint.com','https://www.upskillsprint.com']){
  assert.equal(fileImportProject(new URL(url)),module.exports.url,url);
 }
 for(const url of ['https://upskillsprint.netlify.app','https://upskillsprint-stagging.netlify.app',
  'https://upskillsprint.com.example.org','http://upskillsprint.com','https://upskillsprint.com:444']){
  assert.equal(fileImportProject(new URL(url)),null,url);
 }
 const src=read('dataset.worker.mjs');
 assert.match(src,/importsEnabled=!!fileImportProject\(self\.location\)/);
 assert.match(read('worker-entry.mjs'),/cloudPersistenceEnabled=false/);
 assert.match(src,/importsEnabled\?'\.\/ingestion\.worker\.mjs':'\.\/ingestion-disabled\.worker\.mjs'/);
 assert.match(read('worker-entry.mjs'),/portableImportsEnabled=false/);
 assert.match(src,/portableImportsEnabled:false/);
 assert.doesNotMatch(read('../index.html'),/id="wp-import"/);
 assert.doesNotMatch(read('workspace-persistence-view.mjs'),/importPortable/);
 const {CLOUD_WORKSPACES_ENABLED}=await import('../pyplot/core/workspace-cloud-config.mjs');
 assert.equal(CLOUD_WORKSPACES_ENABLED,false);
});
test('CSV preview and isolated auth are confined to immutable staging deploy URLs',async()=>{
 const {CSV_PREVIEW_PROJECT,fileImportProject,isCsvPreview}=await import('../pyplot/core/csv-preview-config.mjs');
 const build='000000000000000000000001';
 const cases=[
  [`https://${build}--upskillsprint-stagging.netlify.app/pyplot/`,true],
  ['https://upskillsprint-stagging.netlify.app/pyplot/',false],
  ['https://upskillsprint.com/pyplot/',false],
  [`https://${build}--upskillsprint-stagging.netlify.app.example.org/`,false],
  [`http://${build}--upskillsprint-stagging.netlify.app/`,false],
  [`https://${build}--upskillsprint-stagging.netlify.app:444/`,false],
  ['http://127.0.0.1:8080/pyplot/',false]
 ];
 const config=fs.readFileSync(path.join(core,'..','..','supabase-config.js'),'utf8');
 for(const [url,enabled] of cases){
  const location=new URL(url),window={location},module={exports:{}};
  vm.runInNewContext(config,{window,module});
  assert.equal(isCsvPreview(location),enabled,url);
  if(enabled)assert.equal(fileImportProject(location),CSV_PREVIEW_PROJECT,url);
  assert.equal(window.UPSKILLSPRINT_SUPABASE_CONFIG.url,enabled?CSV_PREVIEW_PROJECT:module.exports.url,url);
  assert.notEqual(module.exports.url,CSV_PREVIEW_PROJECT);
 }
});
test('preview worker rejects other formats and oversized files before reading any bytes',async()=>{
 const {PREVIEW_IMPORT_SOURCE_POLICY}=await import('../pyplot/core/csv-preview-config.mjs');
 const {createIngestionService}=await import('../pyplot/core/ingestion-service.mjs');
 const service=createIngestionService({importsEnabled:true,sourcePolicy:PREVIEW_IMPORT_SOURCE_POLICY,
  isCurrent:()=>true,prepare:()=>assert.fail('Unexpected source read'),dispatch:()=>assert.fail('Unexpected registration')});
 const oversized=new Blob([new Uint8Array(PREVIEW_IMPORT_SOURCE_POLICY.maxSourceBytes+1)]);
 for(const operation of ['discoverSource','validateSource','importSource']){
  await assert.rejects(service[operation]({source:{kind:'clipboard'},format:'csv',blob:new Blob(['x\n1'])}),{code:'UNSUPPORTED_SOURCE'});
  await assert.rejects(service[operation]({source:{kind:'excel'},format:'xls',blob:new Blob(['x'])}),{code:'INVALID_INGESTION_REQUEST'});
  await assert.rejects(service[operation]({source:{kind:'csv'},format:'csv',blob:oversized}),{code:'DATASET_LIMIT'});
 }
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
test('the Open file window cannot read a file unless importing is allowed',async()=>{
 const {JSDOM}=require('jsdom');
 const {createImportDialog}=await import('../pyplot/core/import-dialog.mjs');
 const {document}=new JSDOM(fs.readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8')).window;
 const dialog=createImportDialog({document});dialog.show('ready');
 assert.equal(dialog.open(new File(['A\n1\n'],'a.csv')),false);
 assert.match(document.getElementById('pp-import-body').textContent,/cannot import/);
 assert.equal(document.querySelectorAll('#pyplot-import-wizard button').length,0);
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
