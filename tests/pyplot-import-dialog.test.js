// The Open file window, driven like a person would, against the real ingestion worker and registry.
const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');const {JSDOM}=require('jsdom');
const H=import(pathToFileURL(path.join(__dirname,'helpers','pyplot-ingestion-stack.mjs')).href);
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
const tables=readFileSync(path.join(__dirname,'fixtures/xlsx/tables.xlsx'));
async function fixture(t,extra={}){
 const {makeStack}=await H,{api,client}=await makeStack({children:12});
 const {createImportDialog}=await import('../pyplot/core/import-dialog.mjs');
 const dom=new JSDOM(html),{document,Event,KeyboardEvent}=dom.window,imported=[];let closed=0;
 const root=document.getElementById('pyplot-import-wizard');
 const live={api:{...api,...extra.api?.(api)},sources:['csv','tsv','excel','json'],maxSourceBytes:5*1048576,canImport:()=>true,...extra.live};
 const dialog=createImportDialog({document,live,onImported:(dataset,message)=>imported.push({dataset,message}),onClose:()=>closed++});
 dialog.show('ready');t.after(()=>{dialog.dispose();dom.window.close();});
 const status=()=>root.querySelector('#pp-import-status').textContent;
 const idle=async()=>{do await new Promise(resolve=>setTimeout(resolve,5));while(root.getAttribute('aria-busy')==='true');};
 const button=text=>[...root.querySelectorAll('button')].find(node=>node.textContent===text);
 const labelled=text=>[...root.querySelectorAll('input,select')].find(node=>node.getAttribute('aria-label')?.startsWith(text)||node.closest('label')?.textContent.startsWith(text));
 const set=(text,value)=>{const node=labelled(text);assert.ok(node,text);if(node.type==='checkbox'){if(node.checked!==value)node.click();return;}node.value=value;for(const type of ['input','change'])node.dispatchEvent(new Event(type,{bubbles:true}));};
 const grid=()=>[...root.querySelectorAll('.pp-import-grid tbody tr')].map(row=>[...row.cells].slice(1).map(cell=>cell.textContent));
 const open=async(content,name)=>{assert.equal(dialog.open(new File([content],name)),true);await idle();};
 const ok=async()=>{root.querySelector('#pp-import-ok').click();await idle();};
 const read=async dataset=>{const page=await client.request('range',{datasetId:dataset.id,version:1,offset:0,limit:50});return page.columns.map((column,index)=>[dataset.columns[index].name,...column.values]);};
 const options=async settings=>{button('Options…').click();for(const [name,value] of Object.entries(settings))set(name,value);root.querySelector('dialog form').dispatchEvent(new Event('submit',{cancelable:true}));await idle();};
 return {api,dialog,root,document,KeyboardEvent,imported,closed:()=>closed,status,idle,button,labelled,set,grid,open,ok,read,options};
}
test('opens a file, suggests types and imports it with OK',async t=>{
 const x=await fixture(t);await x.open('Heat,Charpy,Date\nH1,88.5,2026-01-02\nH2,91,2026-01-03\n','pulls.csv');
 assert.deepEqual([...x.root.querySelectorAll('.pp-import-grid select')].map(node=>node.selectedOptions[0].textContent),['Text','Numeric','Date']);
 assert.equal(x.labelled('Data has column names').checked,true);
 await x.ok();
 assert.equal(x.imported[0].message,'Imported pulls.csv · 2 rows × 3 columns.');assert.equal(x.closed(),1);
 assert.deepEqual((await x.read(x.imported[0].dataset)).slice(0,2),[['Heat','H1','H2'],['Charpy',88.5,91]]);
 assert.ok(x.button('Choose a file…'),'ready for the next file');
});
test('first row, column checkboxes and types decide what is imported, and the worksheet preview shows it',async t=>{
 const x=await fixture(t);await x.open('Weekly report\nHeat,Note,Code\nH1,x,7\nH2,y,8\n','r.csv');
 x.set('First row to import','2');
 assert.equal(x.labelled('Data has column names').checked,true);
 x.set('Import column B',false);x.set('Type of column C','text');
 x.button('Preview worksheet').click();
 assert.deepEqual([...x.root.querySelectorAll('thead th')].map(node=>node.textContent),['C1-T','C2-T']);
 assert.deepEqual(x.grid(),[['Heat','Code'],['H1','7'],['H2','8']]);
 await x.ok();
 assert.deepEqual(await x.read(x.imported[0].dataset),[['Heat','H1','H2'],['Code','7','8']]);
});
test('missing-value codes in Options turn a mixed column numeric',async t=>{
 const x=await fixture(t);await x.open('Load,Lot\n500,A\nNA,B\n\n-999,none\n','m.csv');
 assert.equal(x.labelled('Type of column A').value,'mixed');
 await x.options({'Numeric columns':'NA, -999','Text columns':'none'});
 assert.equal(x.labelled('Type of column A').value,'number');
 await x.ok();
 assert.deepEqual(await x.read(x.imported[0].dataset),[['Load',500,null,null],['Lot','A','B',null]]);
});
test('a value that does not fit stops the import and names the column and row in the file',async t=>{
 const x=await fixture(t);await x.open('Title\nLoad\n'+'1\n'.repeat(60)+'bad\n','late.csv');x.set('First row to import','2');
 await x.ok();
 assert.equal(x.imported.length,0);assert.match(x.status(),/“Load” has 1 value that cannot be read as numeric\. The first is in row 63/);
 x.set('Type of column A','text');await x.ok();assert.equal(x.imported.length,1);
});
test('decimals after the previewed whole numbers import without a question',async t=>{
 const x=await fixture(t);await x.open('Load\n'+'1\n'.repeat(60)+'2.5\n','d.csv');await x.ok();
 assert.equal(x.imported[0].dataset.columns[0].type,'number');
});
test('a workbook has a tab per sheet, each with its own settings, and imports the checked ones together',async t=>{
 const x=await fixture(t);await x.open(tables,'book.xlsx');
 const tabs=()=>[...x.root.querySelectorAll('[role=tab]')];
 const names=tabs().map(tab=>tab.textContent.replace('✓ ',''));
 assert.ok(names.length>1);assert.equal(tabs()[0].getAttribute('aria-selected'),'true');
 assert.equal(tabs().filter(tab=>tab.textContent.startsWith('✓')).length,1);
 tabs()[0].dispatchEvent(new x.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
 assert.equal(x.document.activeElement,tabs()[1]);
 x.set('Import this sheet',true);assert.equal(tabs().filter(tab=>tab.textContent.startsWith('✓')).length,2);
 await x.ok();if(x.button('Import anyway')){assert.equal(x.imported.length,0);await x.ok();}
 assert.equal(x.imported[0].message,'Imported 2 worksheets.');
 const {datasets}=await x.api.list();
 assert.deepEqual(datasets.map(dataset=>dataset.name).sort(),names.slice(0,2).map(name=>'book.xlsx · '+name).sort());
});
test('nothing is imported when one checked sheet has a problem; a retry skips sheets that are already in',async t=>{
 let fail=true;const keys=[];
 const x=await fixture(t,{api:api=>({importSource(args,options){keys.push(args.registrationKey);if(keys.length===2&&fail){fail=false;return Promise.reject(new Error('No space'));}return api.importSource(args,options);}})});
 await x.open(tables,'book.xlsx');
 x.root.querySelectorAll('[role=tab]')[1].click();x.set('Import this sheet',true);
 await x.ok();if(!keys.length)await x.ok();
 assert.match(x.status(),/Imported 1 sheet of 2\. No space/);assert.equal(x.closed(),0);
 await x.ok();if(keys.length<3)await x.ok();
 assert.equal(keys.length,3);assert.equal(keys[1],keys[2]);assert.notEqual(keys[0],keys[1]);
 assert.equal((await x.api.list()).datasets.length,2);
});
test('losses in the data need a second, explicit choice',async t=>{
 const report={rows:2,invalid:0,examples:[],columns:[{index:0,present:1,uncached:1,invalid:0}]};
 const x=await fixture(t,{api:()=>({validateSource:async()=>report})});
 await x.open('Load\n1\n2\n','f.csv');await x.ok();
 assert.equal(x.imported.length,0);assert.match(x.status(),/Formulas without saved results.*Import anyway/);
 x.set('Type of column A','text');assert.ok(!x.button('Import anyway')||x.status()==='','a change asks again');
 await x.ok();await x.ok();assert.equal(x.imported.length,1);
});
test('JSON tables, text encodings and comma decimals are still available',async t=>{
 const x=await fixture(t);
 await x.open('{"a":{"rows":[{"X":1,"Y":{"v":2}}]},"b":{"rows":[{"Z":5},{"Z":6}]}}','n.json');
 assert.match(x.status(),/Nested/);
 await x.options({'Values that contain':'json-text'});
 assert.match(x.root.textContent,/Column names come from the file/);
 x.set('Table in this file','/b/rows');await x.idle();await x.ok();
 assert.deepEqual(await x.read(x.imported[0].dataset),[['Z',5,6]]);
 await x.open(Buffer.from('Lot;Load\nQu\xe9;1,5\nB;2,25\n','latin1'),'eu.csv');
 await x.options({'Text encoding':'windows-1252','Decimal point':','});
 assert.equal(x.labelled('Type of column B').value,'number');await x.ok();
 assert.deepEqual(await x.read(x.imported[1].dataset),[['Lot','Qué','B'],['Load',1.5,2.25]]);
});
test('Cancel, losing access and unsuitable files leave nothing behind',async t=>{
 const x=await fixture(t);
 assert.equal(x.dialog.open(new File([''],'e.csv')),false);assert.match(x.status(),/empty/);
 assert.equal(x.dialog.open(new File(['x'],'e.pdf')),false);assert.match(x.status(),/Choose a CSV/);
 await x.open('A\n1\n','a.csv');x.button('Cancel').click();assert.equal(x.closed(),1);assert.ok(x.button('Choose a file…'));
 x.dialog.open(new File(['A\n1\n'],'a.csv'));x.dialog.show('suspended');await x.idle();x.dialog.show('ready');
 assert.ok(x.button('Choose a file…'));// The worker finishes stopping the cancelled read before it takes the next request.
 let listed;while(!listed)listed=await x.api.list().catch(error=>{assert.equal(error.code,'WORKER_BUSY');return new Promise(resolve=>setTimeout(resolve,5));});
 assert.equal(listed.datasets.length,0);
});
test('only checked columns are imported',async t=>{
 const x=await fixture(t);await x.open('A,B,C,D\n1,2,3,4\n5,6,7,8\n','keep.csv');
 for(const letter of 'ABCD')assert.equal(x.labelled('Import column '+letter).checked,true,'every column starts checked');
 x.set('Import column A',false);x.set('Import column C',false);x.set('Import column C',true);x.set('Import column D',false);
 await x.ok();
 assert.deepEqual(await x.read(x.imported[0].dataset),[['B',2,6],['C',3,7]]);
 await x.open('A\n1\n','none.csv');x.set('Import column A',false);await x.ok();
 assert.equal(x.imported.length,1);assert.match(x.status(),/Select at least one column/);
});
