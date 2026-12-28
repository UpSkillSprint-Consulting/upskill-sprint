// Changing a value inside its cell: what typed text means, and the worksheet's keyboard through the real worker service.
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const load=name=>import('../pyplot/core/'+name+'.mjs');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
const COLUMNS=[{name:'Heat',type:'text'},{name:'Wall',type:'number'},{name:'Count',type:'integer'},{name:'Pass',type:'boolean'}];
const ROWS=[['H1',9.52,1,true],['H2',9.48,2,false],['H3',null,3,null],['H4',9.55,4,true]];

test('typed text becomes a value the column can hold',async()=>{
 const {readTyped}=await load('cell-editor'),read=(text,type,more)=>readTyped(text,{name:'Wall',type,...more});
 for(const type of ['text','number','integer','boolean','date','mixed'])assert.equal(read('  ',type),null,type+' cleared');
 assert.equal(read('9.6','number'),9.6);assert.equal(read(' -1e3 ','number'),-1000);assert.equal(read('9.5','integer'),9.5,'a whole-number column takes a decimal');
 assert.equal(read('0012','text'),'0012');assert.equal(read(' a ','text'),' a ');assert.equal(read('TRUE','boolean'),true);assert.equal(read('false','mixed'),false);
 assert.equal(read('7','mixed'),7);assert.equal(read('x7','mixed'),'x7');assert.equal(read('9.6','number',{storedType:'text'}),'9.6','numbers kept as text stay text');
 assert.equal(read("'7",'mixed'),'7','an apostrophe keeps a number as text');assert.equal(read("'",'mixed'),'');
 assert.equal(read('2026-01-02','date'),20455);assert.equal(read('2026-01-02','date',{storedType:'text'}),'2026-01-02');
 assert.throws(()=>read('abc','number'),/Wall is Numeric\. Type a number, or clear the cell/);assert.throws(()=>read('maybe','boolean'),/Type true or false/);
 assert.throws(()=>read('2 Jan','date'),/2026-12-27/);assert.throws(()=>read('Z','text',{levels:['A','B']}),/fixed list/);assert.throws(()=>read('1e999','number'),/finite/);
});

async function sheet(t,{rows=ROWS,columns=COLUMNS}={}){
 const {createWorkerService}=await load('worker-service'),{createWorkspaceApi}=await load('workspace-api'),{createExplorerView}=await load('explorer-view');
 const service=createWorkerService(),calls=[];let hold=null,fail=null;
 const api=createWorkspaceApi({request:async(operation,args,{signal}={})=>{
  calls.push(operation);
  if(hold&&/^explorerEdit/.test(operation))await hold;
  if(fail&&/^explorerEdit/.test(operation)){const text=fail;fail=null;throw new Error(text);}
  return service(operation,args,signal??new AbortController().signal,undefined,async()=>{});
 }});
 await api.register({name:'Mill',source:{kind:'sample'},columns,rows},{registrationKey:'k_'+'a'.repeat(20)});
 const {window}=new JSDOM(html,{url:'https://example.test/'}),{document}=window,Html=window.HTMLElement.prototype;t.after(()=>window.close());
 Html.scrollIntoView=()=>{};Html.showPopover=function(){this.hidden=false;};Html.hidePopover=function(){this.hidden=true;};
 const view=createExplorerView({document,api,managed:true}),get=id=>document.getElementById('pe-'+id);
 const until=async check=>{for(let i=0;i<600;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail('Timed out: '+get('status').textContent);};
 view.show('ready');get('refresh').click();await until(()=>document.querySelector('#pe-body td[data-pe-column]')&&!get('refresh').disabled);
 const cell=(row,column)=>document.querySelector('[data-pe-position="'+row+'"][data-pe-column="'+column+'"]'),box=document.querySelector('.pp-cell-box'),note=document.querySelector('.pp-cell-note');
 const key=(target,name,more={})=>target.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...more}));
 const click=(target,type='click')=>target.dispatchEvent(new window.MouseEvent(type,{bubbles:true,cancelable:true}));
 const type=text=>{box.value+=text;box.dispatchEvent(new window.Event('input',{bubbles:true}));};
 // As in a browser: the key opens the box, which then receives the character.
 const start=(target,text)=>{key(target,text[0]);assert.equal(document.activeElement,box);type(text);};
 const quiet=()=>until(()=>!get('refresh').disabled&&!get('scroll').matches('[aria-busy=true]'));
 const shown=pattern=>until(()=>pattern.test(get('status').textContent)&&!get('refresh').disabled);
 const at=()=>{const {pePosition,peColumn}=document.activeElement.dataset;return [Number(pePosition),Number(peColumn)];};
 const stored=async()=>{const {datasets}=await api.list(),{id,version}=datasets[0];return (await api.explorerPage({datasetId:id,version,allRows:true})).rows.map(row=>row.values.map(({value})=>value));};
 return {window,document,api,view,get,until,cell,box,note,key,click,type,start,quiet,shown,at,stored,calls,hold(){let free;hold=new Promise(resolve=>{free=()=>{hold=null;resolve();};});return free;},fail(text){fail=text;}};
}

test('double-click opens the value in its cell, Enter saves and moves down, and Undo takes it back',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));assert.equal(x.get('edit').hidden,true,'a click opens no form');x.click(x.cell(0,1),'dblclick');
 assert.equal(x.document.activeElement,x.box);assert.equal(x.box.value,'9.52');assert.equal(x.box.getAttribute('aria-label'),'Row 1, Wall');
 x.box.value='9.6';x.key(x.box,'Enter');
 assert.equal(x.box.hidden,true);assert.deepEqual(x.at(),[1,1]);assert.equal(x.cell(0,1).textContent,'9.6','the grid shows it at once');
 await x.shown(/^Row 1, Wall: 9\.52 → 9\.6\. Undo takes this back\.$/);assert.deepEqual(x.at(),[1,1],'the keyboard stays in the grid');
 assert.equal((await x.stored())[0][1],9.6);x.get('undo').click();await x.until(()=>x.cell(0,1)?.textContent==='9.52');
});
test('typing replaces the value, and arrows, Tab and Enter go on from there',async t=>{
 const x=await sheet(t);x.click(x.cell(1,0));x.start(x.cell(1,0),'K2');x.key(x.box,'Tab');assert.deepEqual(x.at(),[1,1]);
 x.start(x.cell(1,1),'9.1');x.key(x.box,'Tab');assert.deepEqual(x.at(),[1,2]);x.key(x.cell(1,2),'Tab');assert.deepEqual(x.at(),[1,3],'Tab goes on without a change');
 x.start(x.cell(1,3),'true');x.key(x.box,'Enter');assert.deepEqual(x.at(),[2,0],'Enter returns to where the Tabs began');
 x.start(x.cell(2,0),'K3');x.key(x.box,'ArrowRight');assert.deepEqual(x.at(),[2,1]);await x.quiet();
 await x.shown(/Row 3, Heat/);assert.deepEqual((await x.stored()).slice(1,3),[['K2',9.1,2,true],['K3',null,3,null]]);
});
test('typing on while a change is being stored loses nothing',async t=>{
 const x=await sheet(t),free=x.hold();x.click(x.cell(0,1));
 x.start(x.cell(0,1),'1');x.key(x.box,'Enter');x.start(x.cell(1,1),'2');x.key(x.box,'Enter');x.start(x.cell(2,1),'3');
 assert.equal(x.cell(1,1).textContent,'2');free();
 await x.shown(/Row 2, Wall/);assert.equal(x.document.activeElement,x.box);assert.equal(x.box.value,'3','the open box outlives the new grid');
 x.key(x.box,'Enter');await x.shown(/Row 3, Wall: Missing → 3/);assert.deepEqual((await x.stored()).map(row=>row[1]),[1,2,3,9.55]);assert.deepEqual(x.at(),[3,1]);
});
test('Escape and an unchanged value store nothing',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.start(x.cell(0,1),'5');x.key(x.box,'Escape');assert.deepEqual(x.at(),[0,1]);assert.equal(x.cell(0,1).textContent,'9.52');
 x.key(x.cell(0,1),'F2');assert.equal(x.box.value,'9.52');x.key(x.box,'Enter');assert.deepEqual(x.at(),[1,1]);
 x.key(x.cell(1,1),'Enter');assert.equal(x.box.value,'9.48');x.key(x.box,'ArrowLeft');assert.equal(x.box.hidden,false,'arrows move inside the text');x.key(x.box,'Escape');
 assert.ok(!x.calls.includes('explorerEdit'));
});
test('a value the column cannot hold stays in the box with the reason',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.start(x.cell(0,1),'abc');x.key(x.box,'Enter');
 assert.equal(x.document.activeElement,x.box);assert.equal(x.box.value,'abc');assert.match(x.note.textContent,/Wall is Numeric\. Type a number/);assert.equal(x.box.getAttribute('aria-invalid'),'true');
 x.click(x.cell(3,0));await new Promise(resolve=>setTimeout(resolve,20));assert.equal(x.document.activeElement,x.box,'a click elsewhere does not lose it');
 assert.equal(x.view.canSwitch(),false);x.box.value='';x.type('9.9');assert.equal(x.note.hidden,true);x.key(x.box,'Enter');await x.shown(/9\.52 → 9\.9/);
});
test('clearing a cell makes it missing, and Delete clears every selected cell in one step',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.key(x.cell(0,1),'F2');x.box.value='';x.key(x.box,'Enter');await x.shown(/9\.52 → Missing/);
 x.click(x.cell(1,1));x.cell(2,2).dispatchEvent(new x.window.MouseEvent('click',{bubbles:true,shiftKey:true}));x.key(x.cell(2,2),'Delete');
 await x.shown(/^Cleared 3 cells\. Undo takes this back\.$/);assert.deepEqual((await x.stored()).map(row=>row.slice(1,3)),[[null,1],[null,null],[null,null],[9.55,4]]);
 x.get('undo').click();await x.until(()=>x.cell(1,1)?.textContent==='9.48'&&x.cell(2,2).textContent==='3');
});
test('a whole-number column takes a decimal in one step',async t=>{
 const x=await sheet(t);x.click(x.cell(0,2));x.start(x.cell(0,2),'1.5');x.key(x.box,'Enter');await x.shown(/1 → 1\.5/);
 const type=async()=>(await x.api.list()).datasets[0].columns[2].type;assert.equal(await type(),'number');assert.equal((await x.stored())[0][2],1.5);
 x.get('undo').click();await x.until(()=>x.cell(0,2)?.textContent==='1');assert.equal(await type(),'integer');assert.equal(x.get('undo').disabled,true);
});
test('a click elsewhere saves first and then does its work',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.start(x.cell(0,1),'7');x.click(x.cell(3,0));
 await x.shown(/Row 1, Wall: 9\.52 → 7/);await x.until(()=>x.document.activeElement===x.cell(3,0));assert.equal(x.cell(3,0).getAttribute('aria-selected'),'true');
 x.start(x.cell(3,0),'Z');x.get('undo').click();await x.until(()=>x.cell(3,0)?.textContent==='H4');assert.equal((await x.stored())[0][1],7,'Undo took back only the last change');
});
test('a second press opens a cell even when the grid was drawn again after the first',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.start(x.cell(0,1),'7');const first=x.cell(2,0);
 x.box.blur();x.click(first);await x.shown(/9\.52 → 7/);assert.notEqual(x.cell(2,0),first);
 x.cell(2,0).dispatchEvent(new x.window.MouseEvent('mousedown',{bubbles:true,cancelable:true,detail:2}));
 assert.equal(x.box.value,'H3');assert.equal(x.document.activeElement,x.box);x.type('b');x.click(x.cell(2,0));x.click(x.cell(2,0),'dblclick');
 assert.equal(x.box.value,'H3b','what is typed stays when the late click arrives');
});
test('a change that cannot be stored puts the old value back and says why',async t=>{
 const x=await sheet(t);x.fail('History is full.');x.click(x.cell(0,1));x.start(x.cell(0,1),'7');x.key(x.box,'Enter');
 await x.shown(/^History is full\.$/);assert.equal(x.cell(0,1).textContent,'9.52');assert.equal((await x.stored())[0][1],9.52);
});
test('a search and a sort stay while values change, and changes reach the right rows',async t=>{
 const x=await sheet(t);x.get('column').value=[...x.get('column').options].find(item=>item.textContent==='Wall').value;x.get('search').value='h';x.get('sort').value='desc';
 x.get('query').dispatchEvent(new x.window.Event('submit',{cancelable:true}));
 await x.until(()=>x.cell(0,0)?.textContent==='H4');x.click(x.cell(1,1));x.start(x.cell(1,1),'9.99');x.key(x.box,'Enter');
 await x.until(()=>x.cell(0,1)?.textContent==='9.99');await x.quiet();assert.equal(x.get('search').value,'h');assert.equal(x.get('sort').value,'desc');assert.equal((await x.stored())[0][1],9.99);
 x.key(x.document.activeElement,'F2');assert.equal(x.box.getAttribute('aria-label'),'Row 2, Wall','the next cell is the row that was below');
});
test('Enter on the last row goes to the empty row below, and long text opens the larger box',async t=>{
 const x=await sheet(t,{rows:[...ROWS,['x'.repeat(300),1,1,true],['a\nb',1,1,true]]});
 x.click(x.cell(5,0),'dblclick');assert.equal(x.box.hidden,true);assert.equal(x.document.activeElement,x.get('value'));x.click(x.cell(0,0));assert.equal(x.get('edit').hidden,true);
 x.click(x.cell(4,0));x.click(x.cell(4,0),'dblclick');assert.equal(x.document.activeElement,x.get('cell'));
 x.click(x.cell(5,1));x.start(x.cell(5,1),'2');x.key(x.box,'Enter');
 await x.until(()=>/^Row 7, C2, new cell$/.test(x.document.activeElement.getAttribute('aria-label')??''));assert.equal((await x.stored())[5][1],2);
});
test('an earlier version cannot be changed',async t=>{
 const x=await sheet(t);x.click(x.cell(0,1));x.start(x.cell(0,1),'7');x.key(x.box,'Enter');await x.shown(/9\.52 → 7/);
 const {datasets:[latest]}=await x.api.list(),old={...latest,version:1};
 x.view.adopt(old,{historical:true});await x.until(()=>x.cell(0,1)?.textContent==='9.52');
 x.click(x.cell(0,1));x.click(x.cell(0,1),'dblclick');assert.equal(x.box.hidden,true);assert.match(x.get('status').textContent,/earlier version/);
 x.key(x.cell(0,1),'8');x.key(x.cell(0,1),'Delete');assert.equal(x.box.hidden,true);assert.equal(x.cell(0,1).textContent,'9.52');
});
