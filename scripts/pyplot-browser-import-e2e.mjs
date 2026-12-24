// Phase 1.3.8 end-to-end import qualification in real Chromium and WebKit.
// Uses the real session, worker client, workspace worker, ingestion child,
// adapters, typing, transport and registry, with a TEST-ONLY enabled bootstrap
// (scripts/pyplot-fixtures/live-import.worker.mjs). Role checks are simulated.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,normalize} from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const playwrightModule=process.env.PYPLOT_PLAYWRIGHT_MODULE??'playwright';
const {chromium,webkit}=await import(playwrightModule);
const engines=(process.env.PYPLOT_ENGINES??'chromium,webkit').split(',');
const executablePath=process.env.PYPLOT_CHROME_PATH;
// Linux /proc PSS of the whole browser process tree (both workers, browser
// overhead); sampled, so short peaks can be missed. Not a JS heap measurement.
async function treePss(pid){
 if(process.platform!=='linux')return null;
 const all=await readdir('/proc');const records=await Promise.all(all.filter(x=>/^\d+$/.test(x)).map(async x=>{try{const s=await readFile('/proc/'+x+'/stat','utf8');return [Number(x),Number(s.slice(s.lastIndexOf(')')+2).split(' ')[1])];}catch{return null;}}));
 const ids=new Set([pid]);let changed=true;while(changed){changed=false;for(const r of records){if(r&&ids.has(r[1])&&!ids.has(r[0])){ids.add(r[0]);changed=true;}}}
 let bytes=0;for(const id of ids){try{const s=await readFile('/proc/'+id+'/smaps_rollup','utf8');const m=/^Pss:\s+(\d+) kB/m.exec(s);if(m)bytes+=Number(m[1])*1024;}catch{}}
 return bytes;
}
const types={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 try{
  if(path==='/'){res.setHeader('Content-Type','text/html');const html=await readFile(resolve(root,'pyplot/index.html'),'utf8');res.end(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link\b[^>]*>/gi,''));return;}
  let file=null;
  if(/^\/pyplot\/core\/(?:ingest\/)?[a-z0-9-]+(?:\.worker)?\.mjs$/.test(path))file='.'+path;
  else if(path==='/test-fixtures/live-import.worker.mjs')file='scripts/pyplot-fixtures/live-import.worker.mjs';
  else if(/^\/fixtures\/(?:xlsx|delimited|json)\/[A-Za-z0-9_.-]+$/.test(path))file='tests'+path;
  else if(path==='/pyplot/wizard.css')file='pyplot/wizard.css';
  if(!file){res.writeHead(404).end();return;}
  const abs=normalize(resolve(root,file));if(!abs.startsWith(root)){res.writeHead(404).end();return;}
  const ext=abs.slice(abs.lastIndexOf('.'));res.setHeader('Content-Type',types[ext]??'application/octet-stream');res.end(await readFile(abs));
 }catch{res.writeHead(404).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port=server.address().port;
const evidence={generatedAt:new Date().toISOString(),commit:process.env.GITHUB_SHA??null,engines:{}};
try{
 for(const name of engines){
  const engine={chromium,webkit}[name];if(!engine)throw Error('Unknown engine '+name);
  const host=await engine.launchServer({headless:true,...(name==='chromium'&&executablePath?{executablePath}:{})});
  const browser=await engine.connect(host.wsEndpoint());const pid=host.process().pid;
  try{
   const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:'+port+'/');
   const baselinePss=await treePss(pid);let peakPss=baselinePss,samples=0,stopSampling=false;
   const sampler=baselinePss===null?Promise.resolve():(async()=>{while(!stopSampling){peakPss=Math.max(peakPss,await treePss(pid));samples++;await new Promise(r=>setTimeout(r,50));}})();
   let result;
   try{result=await page.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
    let role='administrator';
    const session=new WorkspaceSession({verify:async()=>({data:role}),workerFactory:o=>new DatasetWorkerClient({...o,workerFactory:()=>new Worker('/test-fixtures/live-import.worker.mjs',{type:'module'})})});
    await session.update({id:'admin-e2e'});
    const api=createWorkspaceApi({request:(op,args,opts)=>session.request(op,args,opts)});
    const key=()=>'e2e_'+crypto.randomUUID().replace(/-/g,'');
    const fetchBlob=async p=>new Blob([await (await fetch(p)).arrayBuffer()]);
    const configFor=(preview,name,types)=>({version:1,name,hasHeaders:true,columns:preview.headers.map((h,j)=>({id:'c'+j,name:(typeof h==='string'&&h.trim()?h:'Column '+(j+1)).slice(0,256),type:types[j]??'mixed',roles:[]}))});
    const display=v=>v===null?null:typeof v==='object'?(v.error??(v.uncached?null:v.serial)):v;
    async function importBlob({blob,kind,format,types,location,options={},name}){
     const t0=performance.now();
     const d=await api.discoverSource({blob,source:{kind},format,options});
     const tDiscover=performance.now()-t0;
     const source=['excel','csv','tsv','json'].includes(kind)?{version:1,kind,id:'src-'+crypto.randomUUID().replace(/-/g,''),format,fingerprint:{size:d.fingerprint.size,lastModified:0,sha256:d.fingerprint.sha256}}:{kind};
     const loc=location?location(d.discovery):d.discovery.locations[0];
     const fullLoc=kind==='excel'?{...loc,version:1,sourceId:source.id}:undefined;
     let p=d.discovery.previews[loc.id];
     if(!p&&kind==='excel'){const pr=await api.discoverSource({blob,source,format,location:fullLoc,options:{}});p=pr.discovery.previews[loc.id];d.discovery.details={...d.discovery.details,[loc.id]:{rows:loc.address.lastRow-loc.address.firstRow+1,columns:loc.address.lastColumn-loc.address.firstColumn+1}};}
     p??=Object.values(d.discovery.previews)[0];
     const rowCount=d.discovery.details?.[loc.id]?.rows??p.rowCount;
     const {previewFromDiscovery}=await import('/pyplot/core/import-wizard-live.mjs');
     const {preview,headerRow}=previewFromDiscovery(p,d.discovery.details?.[loc.id]);
     const configuration={...configFor(preview,name,types(preview)),hasHeaders:headerRow};
     const args={blob,source,format,location:fullLoc,options,configuration,preview,filename:name+'.'+format};
     const t1=performance.now();const report=await api.validateSource(args);const tValidate=performance.now()-t1;
     const t2=performance.now();const r=await api.importSource({...args,registrationKey:key()});const tImport=performance.now()-t2;
     const page1=await session.request('range',{datasetId:r.dataset.id,version:1,offset:0,limit:Math.min(50,r.dataset.rowCount||1)}).catch(e=>({error:e.code}));
     return {dataset:r.dataset,report:{rows:report.rows,invalid:report.invalid,censored:report.columns.reduce((n,c)=>n+(c.censored??0),0)},ms:{discover:tDiscover,validate:tValidate,import:tImport},first:page1};
    }
    const out={};
    // CSV with explicit types.
    out.csv=await importBlob({blob:new Blob(['id,strength,ok,when\n001,500.5,true,2026-01-02\n002,,false,2026-01-03\n003,-1e3,TRUE,\n']),kind:'csv',format:'csv',name:'Pulls',types:()=>['text','number','boolean','date']});
    const bounds=new Blob([['Assay',...Array(60).fill('0.20'),'≤0.01','>100'].join('\n')]);
    const mixed=await importBlob({blob:bounds,kind:'csv',format:'csv',name:'Assay',types:()=>['mixed']});
    const resultPin={datasetId:mixed.dataset.id,version:1,columnId:mixed.dataset.columns[0].id};
    const declaration=await api.validationRevision({...resultPin,change:{type:'number'},apply:true});
    const inspection=await api.validationInspect({...resultPin,version:2,states:['censored']});
    out.censoring={importCount:mixed.report.censored,declaredCount:declaration.validation.columns[0].counts.censored,
     originals:inspection.observations.map(item=>item.value)};
    if(out.censoring.importCount!==2||out.censoring.declaredCount!==2||
       JSON.stringify(out.censoring.originals)!==JSON.stringify(['≤0.01','>100']))throw Error('Censoring outside the import preview was lost');
    // Clipboard (TSV) and manual (JSON) through the same pipeline.
    out.clipboard=await importBlob({blob:new Blob(['A\tB\r\n1\tx\r\n2\t"y\tz"\r\n']),kind:'clipboard',format:'tsv',options:{delimiter:'\t'},name:'Paste',types:()=>['integer','text']});
    out.manual=await importBlob({blob:new Blob([JSON.stringify([['Name','Value'],['a','1.5'],['b',null]])]),kind:'manual',format:'json',options:{hasHeaders:true},name:'Manual',types:()=>['text','number']});
    // Invalid value fails the whole import; nothing is registered.
    const before=(await session.request('list')).datasets.length;
    try{await importBlob({blob:new Blob(['x\n1\nabc\n']),kind:'csv',format:'csv',name:'Bad',types:()=>['number']});out.invalid={ok:true};}catch(e){out.invalid={ok:false,code:e.code,message:e.message.slice(0,120)};}
    out.invalidRegistered=(await session.request('list')).datasets.length-before;
    // Large CSV: 200k rows x 5 columns (1M cells), mixed numbers/text.
    const lines=['a,b,c,d,e'];for(let i=0;i<200000;i++)lines.push(i+','+(i*0.5)+',t'+(i%997)+','+(i%2?'true':'false')+','+(i%5?i:''));
    const big=new Blob([lines.join('\n')]);
    out.large=await importBlob({blob:big,kind:'csv',format:'csv',name:'Large',types:()=>['integer','number','text','boolean','number']});
    out.large.sourceBytes=big.size;
    // Cancellation during import leaves no dataset and the workspace usable.
    const n0=(await session.request('list')).datasets.length;
    const d=await api.discoverSource({blob:big,source:{kind:'clipboard'},format:'csv',options:{}});
    const p=d.discovery.previews[Object.keys(d.discovery.previews)[0]];
    const preview={rowCount:200000,columnCount:5,headers:p.headers,rows:p.rows};
    const c=new AbortController();const tc=performance.now();
    const pending=api.importSource({blob:big,source:{kind:'clipboard'},format:'csv',options:{},configuration:configFor(preview,'Cancelled',['integer','number','text','boolean','number']),preview,registrationKey:key()},{signal:c.signal});
    setTimeout(()=>c.abort(),150);
    try{await pending;out.cancel={completed:true};}catch(e){out.cancel={code:e.code,ms:performance.now()-tc};}
    out.cancelRegistered=(await session.request('list')).datasets.length-n0;
    // Revocation during import: role removed mid-task; no registration survives.
    const n1=(await session.request('list')).datasets.length;
    const rev=api.importSource({blob:big,source:{kind:'clipboard'},format:'csv',options:{},configuration:configFor(preview,'Revoked',['integer','number','text','boolean','number']),preview,registrationKey:key()});
    setTimeout(()=>{role='premium';session.update({id:'admin-e2e'});},150);
    try{await rev;out.revoke={completed:true};}catch(e){out.revoke={code:e.code};}
    role='administrator';await session.update({id:'admin-e2e'});
    try{out.revokeRegistered=(await session.request('list')).datasets.length-n1;}catch(e){out.revokeRegistered='unavailable:'+e.code;}
    // Real workbooks generated independently (openpyxl/xlsxwriter/LibreOffice).
    const xlsx=async(file,pick,types,extra={})=>importBlob({blob:await fetchBlob('/fixtures/xlsx/'+file),kind:'excel',format:file.endsWith('.xlsm')?'xlsm':'xlsx',location:pick,name:file.replace(/\W/g,'_'),types,...extra});
    out.xlsxTable=await xlsx('tables.xlsx',d=>d.locations.find(l=>l.kind==='table'),p=>p.headers.map((_,j)=>j?'number':'text'));
    out.xlsxName=await xlsx('tables.xlsx',d=>d.locations.find(l=>l.kind==='named-range'&&l.name==='DataBlock'),p=>p.headers.map((_,j)=>j?'number':'text'));
    out.xlsxSpill=await xlsx('spill.xlsx',d=>d.locations.find(l=>l.kind==='spill-range'),p=>p.headers.map(()=>'number'),{options:{}});
    out.xlsxDates=await xlsx('dates1904.xlsx',d=>d.locations.find(l=>l.kind==='worksheet'),p=>['date','datetime'].slice(0,p.columnCount));
    out.xlsxMacro=await xlsx('macro.xlsm',d=>d.locations.find(l=>l.kind==='worksheet'),p=>p.headers.map(()=>'mixed'));
    out.xlsxCustomRange=await xlsx('tables.xlsx',d=>{const ws=d.locations.find(l=>l.kind==='worksheet');return {id:'custom-range',kind:'cell-range',label:'B1:C3',sheet:ws.sheet,address:{firstRow:1,lastRow:3,firstColumn:2,lastColumn:3}};},()=>['number','number']).catch(e=>({error:e.code+' '+e.message}));
    {const {exceedsLimits}=await import('/pyplot/core/import-wizard-live.mjs');const d=await api.discoverSource({blob:await fetchBlob('/fixtures/xlsx/sparse.xlsx'),source:{kind:'excel'},format:'xlsx',options:{}});const ws=d.discovery.locations.find(l=>l.kind==='worksheet');out.xlsxSparseFlagged={exceeds:exceedsLimits(d.discovery.details[ws.id]),details:d.discovery.details[ws.id]};}
    for(const [k,file] of [['xlsxSparse','sparse.xlsx'],['xlsxBillion','adv-billion-laughs.xlsx'],['xlsxTraversal','adv-traversal.xlsx'],['xlsxOle','legacy-ole.xls']]){
     try{out[k]=await xlsx(file,d=>d.locations.find(l=>l.kind==='worksheet'),p=>p.headers.map(()=>'mixed'));}catch(e){out[k]={error:e.code};}
    }
    return out;
   });}finally{stopSampling=true;await sampler;}
   evidence.engines[name]={version:browser.version(),result,errors,memory:{method:'sampled Linux whole-browser process-tree PSS during the API scenarios (includes 1M-cell import); not an exact peak or JS heap',baselineBytes:baselinePss,peakBytes:peakPss,incrementalBytes:baselinePss===null?null:peakPss-baselinePss,samples}};
   // ARC-07: the production worker bootstrap must fail closed before reading the source.
   const gatePage=await browser.newPage();gatePage.on('pageerror',e=>errors.push(e.message));
   await gatePage.goto('http://127.0.0.1:'+port+'/');
   const gate=await gatePage.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');
    const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    const {createWorkspaceApi}=await import('/pyplot/core/workspace-api.mjs');
    const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:o=>new DatasetWorkerClient(o)});
    await session.update({id:'admin-gate'});
    const api=createWorkspaceApi({request:(op,args,opts)=>session.request(op,args,opts)});
    const codes=[];
    for(const op of ['discoverSource','validateSource','importSource']){
     try{await api[op]({blob:new Blob(['a,b\n1,2']),source:{kind:'file',filename:'g.csv'},format:'csv',registrationKey:'gate_'+crypto.randomUUID().replace(/-/g,'')});codes.push('RESOLVED');}catch(e){codes.push(e.code);}
    }
    const listed=(await session.request('list')).datasets.length;session.close?.();return {codes,listed};
   });
   await gatePage.close();
   if(gate.codes.some(c=>c!=='IMPORTS_DISABLED')||gate.listed!==0)throw Error(name+': production gate did not fail closed '+JSON.stringify(gate));
   evidence.engines[name].productionGate=gate;
   // UI path: the real wizard view in live mode, driven like a user (keyboard-free
   // clicks plus a real file chooser), against the same enabled worker.
   const page2=await browser.newPage();page2.on('pageerror',e=>errors.push(e.message));
   await page2.goto('http://127.0.0.1:'+port+'/');
   await page2.evaluate(async()=>{
    const {WorkspaceSession}=await import('/pyplot/core/session.mjs');const {DatasetWorkerClient}=await import('/pyplot/core/worker-client.mjs');
    const {createManagedDatasetViews}=await import('/pyplot/core/managed-dataset-views.mjs');const {createImportWizardView}=await import('/pyplot/core/import-wizard-view.mjs');
    const {PREVIEW_IMPORT_SOURCE_POLICY}=await import('/pyplot/core/csv-preview-config.mjs');
    const session=new WorkspaceSession({verify:async()=>({data:'administrator'}),workerFactory:o=>new DatasetWorkerClient({...o,workerFactory:()=>new Worker('/test-fixtures/live-import.worker.mjs?preview',{type:'module'})})});
    await session.update({id:'admin-ui'});
    document.getElementById('pyplot-member').hidden=false;
    window.__revealed=[];
    const views=createManagedDatasetViews({document,onReveal:target=>window.__revealed.push(target.id),request:(op,args,opts)=>session.request(op,args,opts)});
    window.__datasetViews=views;
    const view=createImportWizardView({document,live:{api:views.api,sources:PREVIEW_IMPORT_SOURCE_POLICY.kinds,maxSourceBytes:PREVIEW_IMPORT_SOURCE_POLICY.maxSourceBytes}});
    window.__wizard=view;
    view.show('ready');views.show('ready');
   });
   const panel=page2.locator('#pp-panel'),next=page2.locator('#pp-next');
   const click=async t=>{await panel.getByRole('button',{name:t,exact:true}).click();};
   const step=async()=>{await next.click();};
   await panel.locator('input[value=csv]').check();await step();
   await panel.getByLabel('Choose a CSV file (up to 5 MiB)',{exact:true}).setInputFiles({name:'empty.csv',mimeType:'text/csv',buffer:Buffer.alloc(0)});
   assert.match(await page2.locator('#pp-feedback').textContent(),/This file is empty/);
   assert.equal(await next.isDisabled(),true);
   await panel.locator('input[type=file]').setInputFiles({name:'pulls.csv',mimeType:'text/csv',buffer:Buffer.from('Strength,Lot\n500,A\n510,B\nNA,C\n')});
   await panel.getByRole('button',{name:'Use this data'}).waitFor({timeout:30000});await click('Use this data');await step();
   await click('Load preview');await panel.locator('table').waitFor();await step();
   // Suggested type for 'Strength' (500, 510, NA) is mixed; declare number to exercise blocking.
   {const c0=panel.locator('details[data-column-index="0"]');if(!(await c0.evaluate(e=>e.open)))await c0.locator(':scope > summary').click();await c0.getByLabel('Data type',{exact:true}).selectOption('number');}
   await click('Apply configuration');await step();
   await click('Validate all rows');await panel.getByText(/Full check:/).waitFor({timeout:30000}).catch(async e=>{throw Error('UI validation did not complete: '+(await page2.locator('#pp-feedback').textContent())+' | '+(await panel.textContent()).slice(0,300));});
   const firstValidation=await panel.textContent();
   // 'NA' in the integer column is an error: blocked, then corrected via a declared missing token.
   assert.match(firstValidation,/[1-9]\d* errors/);assert.equal(await next.isDisabled(),true);
   await page2.locator('#pp-back').click();
   const col0=panel.locator('details[data-column-index="0"]');if(!(await col0.evaluate(e=>e.open)))await col0.locator(':scope > summary').click();
   await col0.getByLabel('Missing-value tokens (JSON string array)',{exact:true}).fill('["NA"]');
   await click('Apply configuration');await step();await click('Validate all rows');await panel.getByText(/Full check:/).waitFor({timeout:30000});
   const uiValidation=await panel.textContent();assert.match(uiValidation,/Full check: 0 errors/);
   if(await panel.getByRole('button',{name:'Acknowledge warnings'}).count())await click('Acknowledge warnings');
   await step();await click('Import dataset');await panel.getByText(/^Imported /).waitFor({timeout:60000});await step();
   const summary=await panel.textContent();
   const listed=await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets.map(d=>({name:d.name,rows:d.rowCount,columns:d.columnCount,kind:d.source.kind,filename:d.source.filename})));
   await page2.waitForFunction(()=>document.querySelector('#dm-caption').textContent.includes('1 of 1')&&
    document.querySelector('#dm-description').textContent.includes('pulls.csv')&&document.querySelector('#pe-caption').textContent.includes('of 3'));
   evidence.engines[name].ui={validation:uiValidation.slice(0,300),summary:summary.slice(0,300),listed,managerRefreshed:true};
   assert.match(summary,/Registered "/);assert.equal(listed.length,1);assert.equal(listed[0].rows,3);assert.equal(listed[0].filename,'pulls.csv');

   await page2.evaluate(async()=>{
    const {createQuickImport}=await import('/pyplot/core/quick-import.mjs');
    const {PREVIEW_IMPORT_SOURCE_POLICY:policy}=await import('/pyplot/core/csv-preview-config.mjs');
    const api=window.__datasetViews.api;
    window.__revealed=[];
    // Drive the same controller and worker used by the private preview.
    const target=document.createElement('section');target.id='quick-import-test';
    document.body.append(target);
    const quick=createQuickImport({document,target,toolbar:target,api,policy,canImport:()=>true,
     onReview:(...args)=>window.__wizard.reviewFile(...args),
     onImported:window.__datasetViews.revealImportedWorksheet});
    window.__quickImport=quick;
    quick.show('ready');
   });
   const quick=page2.locator('#quick-import-test'),quickPicker=quick.locator('input[type=file]');
   const csv='X,Y,Lot\n10,20,North\n11,23,South\n';
   await quick.evaluate((target,csv)=>{
    const transfer=new DataTransfer();
    transfer.items.add(new File([csv],'quick.csv',{type:'text/csv'}));
    target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
   },csv);
   await quick.getByRole('status').getByText(/Imported quick\.csv/).waitFor();
   assert.deepEqual(await page2.evaluate(()=>window.__revealed),['pp-explorer']);
   const plotSetup=page2.locator('#pp-scatterplot');
   await plotSetup.getByRole('status').getByText(/quick\.csv/).waitFor();
   assert.ok((await plotSetup.getByLabel('X measurement').textContent()).includes('X'));
   assert.ok((await plotSetup.getByLabel('Y measurement').textContent()).includes('Y'));
   assert.ok((await plotSetup.getByLabel('Category (optional)').textContent()).includes('Lot'));
   // Cells copied from a spreadsheet: tab-separated text plus an HTML table, with a blank last row.
   const pastePage=(text,html)=>page2.evaluate(([text,html])=>{
    const event=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'clipboardData',{value:{getData:type=>type==='text/html'?html:text}});
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
   },[text,html]);
   assert.equal(await pastePage('A plain sentence',''),false);
   assert.equal(await pastePage('Heat\tLoad\tTemp\r\nH1\t1,234.50\t20.5\r\nH2\t2,345.75\t21\r\n\t\t\r\n','<table><tr><td>Heat</td></tr></table>'),true);
   await quick.getByRole('status').getByText(/Imported Pasted data · 2 rows × 3 columns\. Read as text because of commas or symbols: Load\./).waitFor();
   assert.equal(await pastePage('X\tY\r\n1\t2\r\n3\t4\r\n',''),true);
   await quick.getByRole('status').getByText('Imported Pasted data 2 · 2 rows × 2 columns.',{exact:true}).waitFor();
   const pasted=await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets.filter(d=>d.name.startsWith('Pasted data')).map(d=>[d.name,d.source.kind,d.rowCount]));
   assert.deepEqual(pasted.sort((a,b)=>a[0].length-b[0].length),[['Pasted data','tsv',2],['Pasted data 2','tsv',2]]);
   for(const [name,bytes,mimeType] of [
    ['quick.tsv',Buffer.from(csv.replaceAll(',','\t')),'text/tab-separated-values'],
    ['quick.json',Buffer.from('[{"X":1,"Y":2,"Lot":"North"},{"X":4,"Y":6,"Lot":"South"}]'),'application/json'],
    ['quick-rows.json',Buffer.from('[[1,2],[4,6]]'),'application/json'],
    ['quick.xlsx',await readFile('tests/fixtures/xlsx/lo-roundtrip.xlsx'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
   ]){
    await quickPicker.setInputFiles({name,buffer:bytes,mimeType});
    await quick.getByRole('status').getByText('Imported '+name,{exact:false}).waitFor({timeout:10000}).catch(async()=>{
     throw Error(name+' quick import failed: '+await quick.getByRole('status').textContent()+' | '+await page2.locator('#pp-feedback').textContent());
    });
   }
   const imported=await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets
    .filter(d=>d.name.startsWith('quick')).map(d=>({kind:d.source.kind,name:d.name,rows:d.rowCount})));
   assert.equal(imported.length,5);
   assert.equal(imported.find(d=>d.name==='quick-rows.json')?.rows,2);
   const multiSheet={name:'multi.xlsx',buffer:await readFile('tests/fixtures/xlsx/tables.xlsx'),mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
   await quickPicker.setInputFiles(multiSheet);
   const sheet=quick.getByRole('checkbox',{name:"It's",exact:true});
   const sales=quick.getByRole('checkbox',{name:'Sales Data',exact:true});
   await sheet.waitFor();
   const importSheets=quick.getByRole('button',{name:'Import selected sheets'});
   assert.equal(await importSheets.isDisabled(),true);
   await sheet.check();await sales.check();
   await importSheets.click();
   await quick.getByRole('status').getByText('Imported 2 worksheets.').waitFor({timeout:20000}).catch(async error=>{
    throw Error((await quick.textContent())+' | '+await page2.locator('#pp-feedback').textContent(),{cause:error});
   });
   assert.deepEqual(await page2.evaluate(()=>window.__revealed),Array(8).fill('pp-explorer'));
   const fromExcel=await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets
    .filter(d=>d.name.startsWith('multi.xlsx · ')).map(d=>d.source.sheet).sort());
   assert.deepEqual(fromExcel,["It's",'Sales Data']);
   await quickPicker.setInputFiles(multiSheet);
   await sheet.check();await sales.check();
   await quick.getByRole('button',{name:'Open import wizard'}).click();
   await panel.getByRole('button',{name:'Apply selected locations'}).waitFor();
   assert.equal(await panel.getByRole('checkbox',{checked:true}).count(),2);
   assert.match(await page2.locator('#pp-feedback').textContent(),/Choose which data to import/);
   await click('Apply selected locations');await step();
   await click('Load selected previews');await step();
   const active=panel.getByLabel('Active dataset');
   for(const index of [0,1]){
    await active.selectOption({index});await click('Apply configuration');
   }
   await step();await click('Validate selected datasets');
   await page2.waitForFunction(()=>[...document.querySelectorAll('.pp-dataset-switcher option')]
    .every(option=>option.textContent.endsWith('complete'))&&document.querySelector('#pp-panel').textContent.includes('Full check:'),
    null,{timeout:30000});
   for(const index of [0,1]){
    await active.selectOption({index});
    const acknowledge=panel.getByRole('button',{name:'Acknowledge warnings'});
    if(await acknowledge.isVisible())await acknowledge.click();
   }
   const beforeWizardImport=await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets.map(d=>d.id));
   await step();await click('Import selected datasets');
   await panel.locator('.pp-dataset-switcher option').last().filter({hasText:/ — imported$/}).waitFor({state:'attached',timeout:30000});
   await step();
   const wizardSheets=await page2.evaluate(async before=>(await window.__datasetViews.api.list()).datasets
    .filter(d=>!before.includes(d.id)).map(d=>d.source.sheet).sort(),beforeWizardImport);
   assert.deepEqual(wizardSheets,["It's",'Sales Data']);
   assert.equal(await panel.getByText(/^Registered /).count(),2);
   await quickPicker.setInputFiles({name:'nested.json',buffer:Buffer.from('[{"X":1,"Y":{"value":2}}]'),'mimeType':'application/json'});
   await panel.getByRole('button',{name:'Read selected file again'}).waitFor();
   assert.match(await panel.textContent(),/Selected file: nested\.json/);
   assert.match(await page2.locator('#pp-feedback').textContent(),/Nested object/);
   await quickPicker.setInputFiles({name:'late-invalid.csv',buffer:Buffer.from('X,Y\n'+'1,2\n'.repeat(60)+'3,invalid\n'),'mimeType':'text/csv'});
   await page2.locator('#pp-feedback').getByText(/Review the validation findings before importing/).waitFor();
   const unclear={name:'unclear.csv',buffer:Buffer.from('1,2,North\n3,4,South\n'),'mimeType':'text/csv'};
   await quickPicker.setInputFiles(unclear);
   const sample=quick.getByRole('table',{name:'First rows in the file'});
   await sample.waitFor();
   assert.match(await sample.textContent(),/North.*South/);
   assert.equal(await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets.length),12);
   await quick.getByRole('button',{name:'Keep first row as data'}).click();
   await quick.getByRole('status').getByText(/Imported unclear\.csv · 2 rows/).waitFor();
   const kept=await page2.evaluate(async()=>{
    const api=window.__datasetViews.api;
    const dataset=(await api.list()).datasets.find(d=>d.name==='unclear.csv');
    const range=await api.range({datasetId:dataset.id,version:1,offset:0,limit:2});
    return range.columns.map(column=>Array.from(column.values));
   });
   assert.deepEqual(kept,[[1,3],[2,4],['North','South']]);
   await quickPicker.setInputFiles({name:'headings.csv',buffer:Buffer.from('2026-01-01,Pressure\n1,500\n2,510\n'),'mimeType':'text/csv'});
   await quick.getByRole('button',{name:'Use first row as headers'}).click();
   await quick.getByRole('status').getByText(/Imported headings\.csv · 2 rows/).waitFor();
   const headers=await page2.evaluate(async()=>{
    const api=window.__datasetViews.api;
    const dataset=(await api.list()).datasets.find(d=>d.name==='headings.csv');
    return (await api.metadata({datasetId:dataset.id,version:1})).columns.map(column=>column.name);
   });
   assert.deepEqual(headers,['2026-01-01','Pressure']);
   await quickPicker.setInputFiles(unclear);
   await sample.waitFor();
   await quick.getByRole('button',{name:'Cancel import'}).click();
   await quick.getByRole('status').getByText('Import cancelled.').waitFor();
   await quickPicker.setInputFiles(multiSheet);
   await sheet.waitFor();
   await page2.evaluate(()=>window.__quickImport.show('suspended'));
   assert.equal(await sheet.count(),0);
   assert.ok(await quick.locator('.pp-quick-import').isHidden());
   assert.equal(await page2.evaluate(async()=>(await window.__datasetViews.api.list()).datasets.length),14);
   evidence.engines[name].quickImport={imported,worksheetRevealed:true,scatterplotColumnsReady:true,multipleExcelLocationsReviewed:true,nestedJsonReviewed:true,
    fullValidationBlockedInvalidTail:true,excelSheetChosen:true,keepFirstRowSucceeded:true,confirmedHeaders:true,cancelledPromptCleared:true};
   await page2.close();
   const r=result;
   assert.equal(r.csv.dataset.rowCount,3);assert.equal(r.csv.report.invalid,0);
   assert.equal(r.clipboard.dataset.rowCount,2);assert.equal(r.manual.dataset.rowCount,2);
   assert.equal(r.invalid.ok,false);assert.equal(r.invalid.code,'INVALID_SOURCE_DATA');assert.equal(r.invalidRegistered,0);
   assert.equal(r.large.dataset.rowCount,200000);assert.equal(r.large.dataset.columnCount,5);
   assert.equal(r.cancel.code,'ABORTED');assert.equal(r.cancelRegistered,0);
   assert.notEqual(r.revoke.completed,true);
   // Revocation tears down the worker workspace: no partial or new dataset survives.
   assert.ok(typeof r.revokeRegistered!=='number'||r.revokeRegistered<=0);
   const values=(x,j)=>x.first.columns[j].values;
   assert.equal(r.xlsxTable.dataset.rowCount,4);assert.deepEqual(values(r.xlsxTable,1),[10,20,30,40]);assert.deepEqual(values(r.xlsxTable,0),['North','South','East','West']);
   assert.equal(r.xlsxName.dataset.rowCount,4);assert.deepEqual(values(r.xlsxSpill,0).length,r.xlsxSpill.dataset.rowCount);
   assert.equal(r.xlsxDates.dataset.columns[0].type,'date');
   assert.ok(r.xlsxMacro.dataset.rowCount>=1);
   assert.equal(r.xlsxCustomRange.dataset.rowCount,2);assert.deepEqual(values(r.xlsxCustomRange,0),[10,20]);assert.equal(r.xlsxSparseFlagged.exceeds,true);
   for(const k of ['xlsxSparse','xlsxBillion','xlsxTraversal','xlsxOle'])assert.ok(r[k].error,k+' must fail closed: '+JSON.stringify(r[k]).slice(0,200));
   assert.deepEqual(errors,[]);
   console.log(name+': e2e imports passed '+JSON.stringify({csv:r.csv.ms,large:r.large.ms,cancel:r.cancel,revoke:r.revoke}));
  }finally{await browser.close();await host.close();}
 }
 await mkdir(resolve(root,'artifacts/pyplot-benchmarks'),{recursive:true});
 await writeFile(resolve(root,'artifacts/pyplot-benchmarks/import-e2e.json'),JSON.stringify(evidence,null,1));
}finally{server.close();}
