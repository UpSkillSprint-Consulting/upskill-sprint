// Typing beyond the data adds rows and columns, through the real worker service, registry and saved-project format.
const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
const input={name:'Pulls',source:{kind:'sample'},columns:[{name:'Heat',type:'text'},{name:'Load',type:'number'}],rows:[['H1',5],['H2',-0]]};
const facts=sheet=>({ids:sheet.rows.map(row=>row.id),rows:sheet.rows.map(row=>row.values),columns:sheet.columns});

test('rows and columns are added in one step that undo, redo and a saved project keep',async()=>{
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs'),{createExplorerData}=await import('../pyplot/core/explorer-data.mjs');
 const {serializeWorkspace,deserializeWorkspace}=await import('../pyplot/core/workspace-portable.mjs');
 const registry=new DatasetRegistry(),first=registry.register(input),explorer=createExplorerData(registry),pin=({id,version})=>({datasetId:id,version});
 const next=await explorer.extend({...pin(first),rows:2,columns:[{name:'Lab',type:'text'}],cells:[{row:3,column:0,value:'H4'},{row:0,column:2,value:'A'}]});
 assert.equal(next.version,2);
 assert.deepEqual(facts(next).rows,[['H1',5,'A'],['H2',-0,null],[null,null,null],['H4',null,null]]);
 assert.deepEqual(facts(next).ids.slice(0,2),facts(first).ids);assert.equal(new Set(facts(next).ids).size,4);
 const undone=await explorer.replayEdit({...pin(next),direction:'undo'});assert.deepEqual(facts(undone),facts(first));
 const redone=await explorer.replayEdit({...pin(undone),direction:'redo'});assert.deepEqual(facts(redone),facts(next));
 const more=await explorer.extend({...pin(redone),rows:1,columns:[],cells:[{row:4,column:1,value:9}]});
 const {blob}=await serializeWorkspace({mode:'complete',datasetGraph:await registry.captureWorkspaceGraph(),configuration:{}});
 const {datasetGraph}=await deserializeWorkspace(blob),restored=await new DatasetRegistry().restoreWorkspaceGraph(datasetGraph);
 assert.deepEqual(restored.history(first.id).map(facts),registry.history(first.id).map(facts));assert.deepEqual(restored.usage,registry.usage);
 for(const spoil of [graph=>{graph.datasets[0].versions[1].structure.extend.rows=1;},graph=>{graph.datasets[0].versions[1].structure.extend.columns[0].type='date';},graph=>{graph.datasets[0].versions[1].structure.index=0;}]){
  const bad=structuredClone(datasetGraph);spoil(bad);await assert.rejects(new DatasetRegistry().restoreWorkspaceGraph(bad),{code:'INVALID_WORKSPACE_PAYLOAD'});
 }
 for(const request of [{rows:0,columns:[],cells:[]},{rows:1,columns:[],cells:[{row:0,column:0,value:'x'}]},{rows:1,columns:[],cells:[{row:9,column:0,value:'x'}]},{rows:-1,columns:[],cells:[]},{rows:0,columns:[{name:'D',type:'date'}],cells:[]}])
  await assert.rejects(explorer.extend({...pin(more),...request}));
 assert.equal(registry.get(first.id).version,more.version);
});

async function sheet(t){
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs'),{createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {createWorkspaceApi}=await import('../pyplot/core/workspace-api.mjs'),{createExplorerView}=await import('../pyplot/core/explorer-view.mjs');
 const service=createWorkerService(new DatasetRegistry()),api=createWorkspaceApi({request:async(operation,args,{signal}={})=>service(operation,args,signal??new AbortController().signal)});
 await api.register(input,{registrationKey:'k_'+'a'.repeat(20)});
 const {window}=new JSDOM(html,{url:'https://example.test/'}),{document}=window;window.HTMLElement.prototype.scrollIntoView=()=>{};t.after(()=>window.close());
 const view=createExplorerView({document,api,managed:true}),get=id=>document.getElementById('pe-'+id);
 const until=async check=>{for(let i=0;i<400;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail(get('status').textContent);};
 view.show('ready');get('refresh').click();await until(()=>document.querySelector('.pp-sheet-tail tr')&&!get('refresh').disabled);
 const key=(name,options={})=>document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...options}));
 const type=(text,then)=>{key(text[0]);const box=document.activeElement;box.value=text;box.dispatchEvent(new window.Event('input',{bubbles:true}));key(then);};
 const cell=(row,column)=>document.querySelector('#pe-body [data-pe-position="'+row+'"][data-pe-column="'+column+'"]');
 const button=text=>[...document.querySelectorAll('.pp-sheet-added button')].find(item=>item.textContent===text);
 const rows=async()=>{const {datasets:[latest]}=await api.list();const page=await api.explorerPage({datasetId:latest.id,version:latest.version,offset:0,limit:80});return {version:latest.version,columns:latest.columns.map(({name,type})=>name+' '+type),rows:page.rows.map(row=>row.values.map(item=>item.value))};};
 return {document,window,view,get,until,key,type,cell,button,rows,api};
}
test('a worksheet with data still shows C1 to C100 and rows 1 to 1,000',async t=>{
 const x=await sheet(t),heads=[...x.document.querySelectorAll('#pe-head tr > th:not(.pp-sheet-more)')];
 assert.equal(heads.length,101);
 for(const head of [heads[3],heads.at(-1)])assert.deepEqual([head.children[0].textContent,head.children[1].selectedOptions[0].textContent,head.children[2].textContent],[head===heads[3]?'C3':'C100','Auto','']);
 const tail=[...x.document.querySelectorAll('.pp-sheet-tail th')];assert.equal(tail[0].textContent,'3');
 const below=parseInt(x.document.querySelector('.pp-sheet-tail').lastElementChild.cells[0].style.height,10)/32;
 assert.equal(Number(tail.at(-1).textContent)+below,1000);assert.ok(tail.length<60,'only the rows near the screen are drawn');
});
test('typing below and beside the data adds rows and columns together',async t=>{
 const x=await sheet(t);x.cell(1,0).focus();x.key('ArrowDown');
 assert.equal(x.document.activeElement.getAttribute('aria-label'),'Row 3, C1, new cell');
 x.type('H3','Tab');x.type('7.5','Tab');x.type('ok','Enter');
 assert.equal(x.document.activeElement.getAttribute('aria-label'),'Row 4, C1, new cell','Enter returns to the first column');
 x.type('H4','Enter');assert.equal((await x.rows()).version,1,'nothing changes until it is added');
 assert.match(x.document.querySelector('.pp-sheet-added').textContent,/4 new cells/);assert.equal(x.view.canSwitch(),false);
 x.button('Add to worksheet').click();await x.until(()=>/^Added/.test(x.get('status').textContent));
 assert.match(x.get('status').textContent,/Added 2 rows and 1 column\. Undo takes this back\./);
 assert.deepEqual(await x.rows(),{version:2,columns:['Heat text','Load number','C3 text'],rows:[['H1',5,null],['H2',-0,null],['H3',7.5,'ok'],['H4',null,null]]});
 assert.equal(x.document.querySelector('.pp-sheet-added').hidden,true);assert.equal(x.view.canSwitch(),true);
});
test('an empty column can be given a type and a name, and then takes data from row 1',async t=>{
 const x=await sheet(t),head=index=>x.document.querySelectorAll('#pe-head tr > th')[index],Event=x.window.Event;
 const pick=(index,value)=>{const select=head(index).querySelector('select');select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));};
 pick(3,'text');pick(4,'date');assert.equal(x.document.querySelector('.pp-sheet-added').hidden,true,'a type alone adds nothing');
 head(3).querySelector('.pp-sheet-name').dispatchEvent(new x.window.MouseEvent('dblclick',{bubbles:true}));
 x.document.activeElement.value='Lot';x.key('Enter');
 assert.equal(x.document.activeElement.getAttribute('aria-label'),'Row 1, C3, new cell');assert.equal(head(3).querySelector('.pp-sheet-name').textContent,'Lot');
 x.type('1001','Tab');x.type('2026-01-02','Enter');x.button('Add to worksheet').click();await x.until(()=>/^Added/.test(x.get('status').textContent));
 const after=await x.rows();assert.deepEqual(after.columns.slice(2),['Lot text','C4 date']);assert.deepEqual(after.rows.map(row=>row.slice(2)),[['1001','2026-01-02'],[null,null]]);
});
test('moving into an empty cell drops the highlight in the data',async t=>{
 const x=await sheet(t),marked=()=>[...x.document.querySelectorAll('.pp-sheet-current')].map(item=>(item.querySelector('.pp-worksheet-column-index')??item).textContent.trim());
 x.document.querySelector('[data-pe-position="0"][data-pe-column="1"]').click();x.document.querySelector('[data-pe-position="0"][data-pe-column="1"]').focus();
 assert.deepEqual(marked(),['C2','1']);
 x.key('ArrowRight');assert.deepEqual(marked(),['C3','1']);assert.equal(x.document.querySelectorAll('#pe-body [aria-selected="true"],#pe-body .pp-sheet-focus').length,0);
});
test('only rows that hold data have a box around their number',async t=>{
 const x=await sheet(t),boxed=()=>[...x.document.querySelectorAll('.pp-sheet-tail .pp-row-filled')].map(row=>row.cells[0].textContent);
 assert.equal(x.document.querySelectorAll('#pe-body .pp-row-empty').length,0);assert.deepEqual(boxed(),[]);
 x.document.querySelector('[data-pe-position="1"][data-pe-column="0"]').focus();x.key('ArrowDown');
 x.type('H9','Enter');assert.deepEqual(boxed(),['3']);
 x.button('Discard').click();assert.deepEqual(boxed(),[]);
});
test('the + buttons add a column after the last one and a row under the last one',async t=>{
 const x=await sheet(t),press=axis=>x.document.querySelector('#pe-table [aria-label="Add a '+axis+'"]').click();
 press('column');assert.equal(x.document.activeElement.getAttribute('aria-label'),'Row 1, C101, new cell');
 x.type('A','Tab');press('row');
 assert.equal(x.document.activeElement.getAttribute('aria-label').startsWith('Row 1001, '),true);
 assert.equal([...x.document.querySelectorAll('.pp-sheet-tail th')].at(-1).textContent,'1001');assert.match(x.document.querySelector('.pp-sheet-added').textContent,/1 new cell/,'waiting cells stay');
 assert.equal(x.document.querySelectorAll('#pe-head [aria-label="Add a column"]').length,1);
});
test('a click elsewhere saves the new cells first; discard and Escape drop them',async t=>{
 const x=await sheet(t);x.cell(0,1).focus();x.key('ArrowRight');
 assert.equal(x.document.activeElement.getAttribute('aria-label'),'Row 1, C3, new cell');
 x.type('9','ArrowDown');x.button('Discard').click();assert.equal(x.document.querySelectorAll('.pp-sheet-pending').length,0);
 x.cell(0,1).focus();x.key('ArrowRight');x.key('4');x.document.activeElement.value='4';x.key('Escape');assert.equal(x.document.querySelector('.pp-sheet-added').hidden,true);
 x.type('9','ArrowDown');x.type('n/a','ArrowDown');
 let ran=0;x.get('column-profile').addEventListener('click',()=>ran++);x.get('column-profile').click();assert.equal(ran,0);
 await x.until(()=>ran===1);
 assert.deepEqual((await x.rows()).columns,['Heat text','Load number','C3 mixed']);
});
