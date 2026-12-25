const {test}=require('node:test');
const assert=require('node:assert/strict');
const modules=Promise.all([
 import('../pyplot/core/dataset.mjs'),import('../pyplot/core/explorer-data.mjs'),
 import('../pyplot/core/explorer-view.mjs'),import('./helpers/pyplot-ingestion-stack.mjs')
]);

async function fixture(rows,columns=[{name:'Text',type:'text'},{name:'Value',type:'number'}]){
 const [{DatasetRegistry},{createExplorerData}]=await modules;
 const registry=new DatasetRegistry();
 const dataset=registry.register({name:'Fixture',source:{kind:'sample'},columns,rows});
 return {registry,dataset,explorer:createExplorerData(registry),pin:{datasetId:dataset.id,version:1}};
}
const code=expected=>error=>error.code===expected;

test('explorer sorts stably, filters independently and returns bounded pinned tiles',async()=>{
 const {dataset,explorer,pin}=await fixture([['Alpha',2],['beta',2],['alpha',-0],['',null],[null,7]]);
 const [text,numeric]=dataset.columns.map(c=>c.id);
 const sort=direction=>({sort:{columnId:numeric,direction}});
 assert.deepEqual((await explorer.page({...pin,query:sort('desc')})).rows.map(r=>r.index),[4,0,1,2,3]);
 assert.deepEqual((await explorer.page({...pin,query:sort('asc')})).rows.map(r=>r.index),[2,0,1,4,3]);
 const view=await explorer.page({...pin,query:{search:'ALPHA',searchColumnId:text},columnOffset:1,columnLimit:1,limit:1,offset:1});
 assert.equal(view.total,2);
 assert.deepEqual(view.rows[0],{index:2,id:dataset.rows[2].id,values:[{value:-0,truncated:false}]});
 assert.deepEqual((await explorer.page({...pin,query:{filter:{columnId:text,state:'blank'}}})).rows.map(r=>r.index),[3]);
 assert.deepEqual((await explorer.page({...pin,query:{search:'absent'}})).rows,[]);
 assert.deepEqual(dataset.rows.map(r=>r.values[0]),['Alpha','beta','alpha','',null]);
 for(const [patch,error] of [[{limit:81},'INVALID_EXPLORER_REQUEST'],[{columnLimit:101},'INVALID_EXPLORER_REQUEST'],
  [{offset:-1},'INVALID_EXPLORER_REQUEST'],[{query:{filter:{columnId:text,state:'unknown'}}},'INVALID_EXPLORER_REQUEST'],
  [{query:{sort:{columnId:'foreign',direction:'desc'}}},'UNKNOWN_COLUMN'],[{version:2},'UNKNOWN_VERSION']])
  await assert.rejects(explorer.page({...pin,...patch}),code(error));
});

test('profile distinguishes missing, blank and invalid cells and computes finite extrema',async()=>{
 const {dataset,explorer,pin}=await fixture([['x',Number.MAX_VALUE],['y',-Number.MAX_VALUE],['z','wrong'],['w',''],['n',null]]);
 const columnId=dataset.columns[1].id;
 assert.deepEqual(await explorer.profile(pin),{rows:5,columns:2,cells:10});
 assert.deepEqual(await explorer.profile({...pin,columnId}),{columnId,counts:{valid:2,missing:1,blank:1,invalid:1},min:-Number.MAX_VALUE,max:Number.MAX_VALUE});
 const revised=explorer.override({...pin,columnId,type:'text'});
 assert.equal(revised.version,2);assert.equal(revised.rows[0].values[1],Number.MAX_VALUE);
 assert.equal(dataset.columns[1].type,'number');assert.equal(revised.columns[1].type,'text');
 assert.throws(()=>explorer.override({...pin,columnId,type:'mixed'}),code('VERSION_CONFLICT'));
});

test('cell edits retain originals and row identity, reject stale selection and commit atomically',async()=>{
 const {registry,dataset,explorer,pin}=await fixture([['x',2],['y',4]]);
 const patch={...pin,columnId:dataset.columns[1].id,rowIndex:0,rowId:dataset.rows[0].id,value:-0};
 await assert.rejects(explorer.edit({...patch,rowId:'foreign'}),code('VERSION_CONFLICT'));
 await assert.rejects(explorer.edit({...patch,value:'unsafe cast'}),code('INVALID_CELL'));
 assert.equal(registry.list().length,1);
 const derived=await explorer.edit(patch);
 assert.equal(derived.id,dataset.id);assert.equal(derived.operation,'derived');assert.equal(derived.parentVersion,1);
 assert.deepEqual(dataset.rows.map(r=>r.values),[['x',2],['y',4]]);
 assert.deepEqual(derived.rows.map(r=>r.values),[['x',-0],['y',4]]);
 assert.equal(derived.rows[0].id,patch.rowId);
 await assert.rejects(explorer.edit(patch),code('VERSION_CONFLICT'));
 const again=await explorer.edit({...patch,version:2,rowIndex:1,rowId:dataset.rows[1].id,value:9});
 assert.equal(again.version,3);
 assert.deepEqual(again.rows.map(r=>r.values),[['x',-0],['y',9]]);
 assert.deepEqual(derived.rows.map(r=>r.values),[['x',-0],['y',4]]);
 assert.equal(registry.usage.datasets,1);assert.equal(registry.usage.cells,4);
});

test('batch edits, undo and redo publish whole revisions and preserve stable identities',async()=>{
 const {registry,dataset,explorer,pin}=await fixture([['x',2],['y',4]]);
 const [text,number]=dataset.columns.map(column=>column.id);
 const [first,second]=dataset.rows.map(row=>row.id);
 const cells=[{rowIndex:0,rowId:first,columnId:text,value:'revised'},{rowIndex:1,rowId:second,columnId:number,value:9}];
 await assert.rejects(explorer.editBatch({...pin,cells:[cells[0],{...cells[1],value:'invalid'}]}),code('INVALID_CELL'));
 await assert.rejects(explorer.editBatch({...pin,cells:[cells[0],cells[0]]}),code('INVALID_CELL'));
 const abort=new AbortController(),pending=explorer.editBatch({...pin,cells},abort.signal);
 abort.abort();
 await assert.rejects(pending,code('ABORTED'));
 assert.equal(registry.get(dataset.id),dataset);
 const next=await explorer.editBatch({...pin,cells});
 assert.equal(next.version,2);
 assert.deepEqual(next.rows.map(row=>row.values),[['revised',2],['y',9]]);
 await assert.rejects(explorer.replayEdit({...pin,direction:'undo'}),code('VERSION_CONFLICT'));
 const reverted=await explorer.replayEdit({...pin,version:2,direction:'undo'});
 assert.deepEqual(reverted.rows.map(row=>row.values),[['x',2],['y',4]]);
 const replayed=await explorer.replayEdit({...pin,version:3,direction:'redo'});
 assert.equal(replayed.version,4);
 assert.deepEqual(replayed.rows.map(row=>row.values),next.rows.map(row=>row.values));
 assert.deepEqual(replayed.rows.map(row=>row.id),[first,second]);
 const [{DatasetRegistry}]=await modules;
 const graph=await registry.captureWorkspaceGraph();
 const restore=new DatasetRegistry();
 await restore.restoreWorkspaceGraph(graph);
 assert.deepEqual(restore.get(dataset.id).rows.map(row=>row.values),replayed.rows.map(row=>row.values));
 const tampered=structuredClone(graph);
 tampered.datasets[0].versions[1].edit.cells.pop();
 await assert.rejects(new DatasetRegistry().restoreWorkspaceGraph(tampered));
});

test('long text sends a short preview and only a bounded explicit editor read',async()=>{
 const exact='α'.repeat(300),over='ß'.repeat(32768),{dataset,explorer,pin}=await fixture([[exact,1],[over,2]]);
 const tile=await explorer.page(pin);
 assert.deepEqual(tile.rows[0].values[0],{value:exact.slice(0,256),truncated:true});
 const request=i=>({...pin,columnId:dataset.columns[0].id,rowId:tile.rows[i].id,rowIndex:i});
 assert.equal(explorer.cell(request(0)),exact);
 assert.throws(()=>explorer.cell(request(1)),code('DATASET_LIMIT'));
 assert.throws(()=>explorer.cell({...request(0),rowId:'foreign'}),code('VERSION_CONFLICT'));
});

test('cancellation interrupts scanning and column editing before publishing results',async()=>{
 const rows=Array.from({length:12000},(_,i)=>['row '+i,i]);
 const {dataset,explorer,pin,registry}=await fixture(rows);
 const first=new AbortController();
 const page=explorer.page({...pin,query:{search:'none'}},first.signal);
 first.abort();await assert.rejects(page,code('ABORTED'));
 const edit=new AbortController();
 const pending=explorer.edit({...pin,rowIndex:0,rowId:dataset.rows[0].id,columnId:dataset.columns[1].id,value:4},edit.signal);
 edit.abort();await assert.rejects(pending,code('ABORTED'));
 assert.equal(registry.list().length,1);
 assert.equal((await explorer.page(pin)).rows.length,80);
});

test('explorer worker API remains usable after rejection, and supports real versioned reads',async()=>{
 const [,,,{makeStack}]=await modules,{api,client}=await makeStack({children:0});
 try{
  const d=await api.register({name:'Fixture',source:{kind:'sample'},columns:[{name:'x',type:'number'}],rows:[[2],[3]]},{registrationKey:'explorer_test_key_1'});
  const pin={datasetId:d.id,version:1},signal=new AbortController().signal;
  const tile=await api.explorerPage(pin,{signal}),row=tile.rows[1],columnId=d.columns[0].id;
  await assert.rejects(api.explorerEdit({...pin,columnId,rowIndex:1,rowId:row.id,value:false},{signal}),code('INVALID_CELL'));
  assert.equal(await api.explorerCell({...pin,columnId,rowIndex:1,rowId:row.id}),3);
  const copy=await api.explorerEdit({...pin,columnId,rowIndex:1,rowId:row.id,value:7},{signal});
  assert.equal((await api.explorerPage({datasetId:copy.id,version:copy.version})).rows[1].values[0].value,7);
 }finally{client.close();}
});

test('edit and display preserve precision, signed zero, text and offsets',async()=>{
 const [,,{formatExplorerValue,parseExplorerEdit}]=await modules;
 assert.equal(parseExplorerEdit('text','001','text'),'001');
 assert.equal(parseExplorerEdit('missing','','text'),null);
 assert.ok(Object.is(parseExplorerEdit('number','-0','number'),-0));
 assert.throws(()=>parseExplorerEdit('number','9007199254740993','number'));
 assert.throws(()=>parseExplorerEdit('number','1e-500','number'));
 assert.equal(formatExplorerValue(parseExplorerEdit('number','2026-12-06T22:00:01-06:00','datetime'),'datetime'),'2026-12-07T04:00:01.000Z');
 assert.throws(()=>parseExplorerEdit('number','2026-12-06T22:00:01','datetime'));
 for(const [type,max] of [['date',100000000],['datetime',8640000000000000]])for(const sign of [-1,1]){
  const value=sign*max;
  assert.equal(parseExplorerEdit('number',formatExplorerValue(value,type),type),value);
 }
});

test('temporal search matches the rendered ISO form',async()=>{
 const {explorer,pin}=await fixture([[20000],[20001]], [{name:'Date',type:'date'}]);
 const page=await explorer.page({...pin,query:{search:'2024-10-04'}});
 assert.deepEqual(page.rows.map(r=>r.index),[0]);
});

test('late successful read is discarded after cancellation, but a committed edit remains successful',async()=>{
 const {DatasetWorkerClient}=await import('../pyplot/core/worker-client.mjs');
 const worker=new EventTarget(),sent=[];
 worker.postMessage=message=>sent.push(message);
 worker.terminate=()=>{};
 const client=new DatasetWorkerClient({workerFactory:()=>worker});
 try{
  for(const [op,readOnly] of [['explorerPage',true],['explorerEdit',false]]){
   const c=new AbortController(),request=client.request(op,{}, {signal:c.signal});
   const {id}=sent.at(-1);c.abort();
   assert.equal(sent.at(-1).kind,'cancel');
   worker.dispatchEvent(new MessageEvent('message',{data:{protocol:1,id,ok:true,value:'completed'}}));
   if(readOnly)await assert.rejects(request,code('ABORTED'));
   else assert.equal(await request,'completed');
  }
 }finally{client.close();}
});

test('a narrowed query discards queued offsets from the old grid and revocation scrubs the editor',async()=>{
 const {JSDOM}=await import('jsdom');
 const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
 const dom=new JSDOM(readFileSync(resolve('pyplot/index.html'),'utf8'));
 const {document,Event}=dom.window;
 const {createExplorerView}=(await modules)[2];
 const {registry,explorer,dataset}=await fixture(Array.from({length:300},(_,i)=>[i===0?'only match':'absent '+i,i]));
 const get=id=>document.getElementById('pe-'+id);
 const exposed=()=>registry.list().map(({rows,...meta})=>meta);
 let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const view=createExplorerView({document,api:{
  list:async()=>({datasets:exposed()}),
  explorerPage:async(args,{signal})=>{
   if(args.query.search==='cancel view')await new Promise((_,reject)=>signal.addEventListener('abort',()=>{
    reject(Object.assign(new Error('Cancelled'),{code:'ABORTED'}));
   },{once:true}));
   if(args.query.search)await gate;
   return explorer.page(args,signal);
  }
 }});
 async function until(check){
  for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setImmediate(resolve));}
  assert.fail('Explorer did not settle');
 }
 try{
  view.show('ready');get('refresh').click();
  await until(()=>get('caption').textContent.includes('of 300'));
  assert.equal(get('dataset').value,dataset.id);
  get('search').value='only match';
  get('query').dispatchEvent(new Event('submit',{cancelable:true}));
  get('scroll').scrollTop=4096;get('scroll').dispatchEvent(new Event('scroll'));
  release();await until(()=>get('caption').textContent.includes('Rows 1–1 of 1'));
  assert.equal(get('body').querySelectorAll('button').length,1);
  get('body').querySelector('button').click();
  assert.match(get('edit-label').textContent,/Source row 1/);
  view.show('denied');
  assert.equal(get('edit-label').textContent,'');
  assert.equal(get('value').value,'');
  assert.equal(get('body').children.length,0);
  assert.equal(get('table').hasAttribute('aria-rowcount'),false);
  assert.equal(get('table').hasAttribute('aria-colcount'),false);
  view.show('ready');get('refresh').click();
  await until(()=>get('caption').textContent.includes('of 300'));
  get('search').value='cancel view';
  get('query').dispatchEvent(new Event('submit',{cancelable:true}));
  await new Promise(resolve=>setImmediate(resolve));
  get('cancel').click();
  await until(()=>get('caption').textContent.startsWith('View cancelled.'));
  assert.equal(get('status').textContent,'Operation cancelled.');
 }finally{dom.window.close();}
});

test('the applied view label follows the view when a saved filter is restored or cleared',async()=>{
 const {JSDOM}=await import('jsdom');
 const {readFileSync}=require('node:fs'),{resolve}=require('node:path');
 const dom=new JSDOM(readFileSync(resolve('pyplot/index.html'),'utf8'));
 const {document}=dom.window;
 const label=document.createElement('span');label.id='pp-applied-sheet-view';document.body.append(label);
 const {createExplorerView}=(await modules)[2];
 const {explorer,dataset,pin}=await fixture([['a',1],['b',null]]);
 const view=createExplorerView({document,managed:true,api:{explorerPage:(args,{signal})=>explorer.page(args,signal)}});
 try{
  view.show('ready');
  const columnId=dataset.columns[1].id;
  view.restoreWorkspaceState({datasetPin:pin,columnId,columnOffset:0,
   query:{search:'',filter:{columnId,state:'valid'},sort:{columnId,direction:'desc'}}});
  view.adopt(dataset);
  assert.equal(label.textContent,'Filtered · Sorted');
  view.adopt({...dataset,version:2});
  assert.equal(label.textContent,'Sorted','a sort stays through edits of the same worksheet');
  view.adopt({...dataset,id:'other',version:1});
  assert.equal(label.textContent,'');
 }finally{view.show('denied');dom.window.close();}
});
