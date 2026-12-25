// Typing into the empty worksheet, through the real shell, import engine and registry.
const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
async function fixture(t,options={}){
 const {makeStack}=await import('./helpers/pyplot-ingestion-stack.mjs'),{api,client}=await makeStack({children:12});
 const {createApplicationShell}=await import('../pyplot/core/application-shell.mjs'),{createQuickImport}=await import('../pyplot/core/quick-import.mjs');
 const {window}=new JSDOM(html,{url:'https://example.test/'}),{document}=window,created=[];
 document.getElementById('pyplot-member').hidden=false;
 const shell=createApplicationShell(document);shell.show('ready');
 const quick=createQuickImport({document,...shell.quickImportSurface,api,policy:{kinds:['csv','tsv','excel','json'],maxSourceBytes:5242880},canImport:()=>true,onReview:()=>true,onImported:dataset=>created.push(dataset),...options});
 quick.show('ready','ana');t.after(()=>{quick.dispose();window.close();});
 const root=document.querySelector('.pp-blank-sheet'),at=(row,column)=>root.querySelector(`[data-row="${row}"][data-column="${column}"]`);
 const key=(name,options={})=>document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...options}));
 const type=(text,then)=>{key(text[0]);document.activeElement.value=text;key(then);};
 const button=text=>[...root.querySelectorAll('button')].find(item=>item.textContent===text);
 const settle=async count=>{for(let i=0;i<400&&created.length<count;i++)await new Promise(resolve=>setTimeout(resolve,5));await new Promise(resolve=>setTimeout(resolve,20));};
 const read=async dataset=>{const page=await client.request('range',{datasetId:dataset.id,version:dataset.version,offset:0,limit:50});return page.columns.map((column,index)=>[dataset.columns[index].name,...column.values]);};
 const paste=text=>{const event=new window.Event('paste',{bubbles:true,cancelable:true});event.clipboardData={getData:kind=>kind==='text/plain'?text:''};document.activeElement.dispatchEvent(event);};
 return {document,window,quick,root,at,key,type,button,settle,read,paste,created,api};
}
test('typed cells move like Excel and become a worksheet when used',async t=>{
 const x=await fixture(t);x.at(0,0).focus();
 x.type('Heat','Tab');x.type('Yield','Enter');
 assert.equal(x.document.activeElement,x.at(1,0),'Enter returns to the column where the row began');
 x.type('H1','Tab');x.type('450.5','Enter');x.type('H2','ArrowRight');x.type('461','ArrowDown');
 assert.equal(x.document.activeElement,x.at(3,1));
 assert.equal(x.at(1,1).dataset.align,'end');assert.equal(x.at(1,0).dataset.align,'start');
 x.button('Use this data').click();await x.settle(1);
 assert.equal(x.created[0].name,'Worksheet 1');
 assert.deepEqual(x.created[0].columns.map(column=>column.type),['text','number']);
 assert.deepEqual(await x.read(x.created[0]),[['Heat','H1','H2'],['Yield',450.5,461]]);
 assert.equal(x.at(1,1).textContent,'','the empty sheet is empty again');
});
test('edit, cancel and delete work on a cell, and gaps and missing names are kept in order',async t=>{
 const x=await fixture(t);x.at(1,1).focus();
 x.type('5','Enter');x.key('Enter');x.type('7','ArrowUp');
 x.at(1,1).focus();x.key('F2');assert.equal(x.document.activeElement.value,'5');x.document.activeElement.value='6';x.key('Escape');assert.equal(x.at(1,1).textContent,'5');
 x.at(1,3).focus();x.type('x','Enter');x.at(1,3).focus();x.key('Delete');assert.equal(x.at(1,3).textContent,'');
 x.button('Use this data').click();await x.settle(1);
 assert.deepEqual(await x.read(x.created[0]),[['C2',5,null,7]]);
});
test('the empty sheet runs to C100 and row 1,000, and values survive scrolling away',async t=>{
 const x=await fixture(t);assert.equal(x.root.querySelectorAll('thead tr:first-child th:not(.pp-sheet-more)').length,100);
 x.at(1,0).focus();x.type('first','Enter');
 for(let i=0;i<60;i++)x.key('PageDown');
 assert.equal(x.document.activeElement,x.at(1000,0));assert.equal(x.at(1,0),null,'rows off screen are not kept as cells');
 x.key('End');assert.equal(x.document.activeElement,x.at(1000,99));x.type('9','Enter');x.key('Home');
 for(let i=0;i<60;i++)x.key('PageUp');x.key('ArrowDown');assert.equal(x.at(1,0).textContent,'first');
 x.button('Use this data').click();await x.settle(1);
 assert.equal(x.created[0].rowCount,1000);assert.deepEqual(x.created[0].columns.map(({name})=>name),['C1','C100']);
});
test('the + buttons lengthen the empty sheet, and a row number is boxed once its row holds data',async t=>{
 const x=await fixture(t),press=axis=>x.root.querySelector('[aria-label="Add a '+axis+'"]').click(),boxed=()=>[...x.root.querySelectorAll('.pp-row-filled')].map(row=>row.cells[0].textContent);
 press('column');assert.equal(x.document.activeElement,x.at(1-1,100));x.type('Extra','Enter');
 press('row');assert.equal(x.document.activeElement,x.at(1001,100));assert.deepEqual(boxed(),[]);
 x.type('7','Enter');assert.deepEqual(boxed(),['1001']);
 x.button('Use this data').click();await x.settle(1);
 assert.equal(x.created[0].rowCount,1001);assert.deepEqual(x.created[0].columns.map(({name})=>name),['Extra']);
});
test('a chosen type is kept even when some values do not fit',async t=>{
 const x=await fixture(t);const [first,second]=x.root.querySelectorAll('.pp-column-type');first.value='number';second.value='text';
 x.at(1,0).focus();x.type('5','Tab');x.type('1001','Enter');x.type('bad','Tab');x.type('1002','Enter');
 x.button('Use this data').click();await x.settle(1);
 assert.deepEqual(x.created[0].columns.map(column=>column.type),['number','text']);
 assert.deepEqual((await x.read(x.created[0]))[1],['C2','1001','1002']);
});
test('choosing a command uses the typed cells first and then runs the command',async t=>{
 const x=await fixture(t);x.at(1,0).focus();x.type('5','Enter');
 const capability=[...x.document.querySelectorAll('.pp-shell-toolbar button')].find(item=>item.textContent.trim()==='Capability');
 const seen=[];capability.addEventListener('click',()=>seen.push(x.created.length));
 capability.click();assert.deepEqual(seen,[]);
 await x.settle(1);assert.deepEqual(seen,[1]);
});
test('copied cells join what was typed; clearing and another account leave nothing',async t=>{
 const x=await fixture(t);x.at(0,0).focus();x.type('Heat','Enter');x.at(1,0).focus();
 x.paste('H1\t5\r\n\t\r\nH3\t7\r\n');await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(x.created.length,0);assert.deepEqual([x.at(1,0),x.at(3,0),x.at(3,1)].map(cell=>cell.textContent),['H1','H3','7']);
 x.quick.show('suspended','ana');x.quick.show('ready','ana');assert.equal(x.at(1,0).textContent,'H1','a short lock keeps the cells');
 x.quick.show('suspended','ana');x.quick.show('ready','ben');assert.equal(x.at(1,0).textContent,'');
 x.at(1,0).focus();x.type('9','Enter');x.button('Clear').click();assert.equal(x.at(1,0).textContent,'');assert.equal(x.button('Use this data').hidden,true);
});

test('the default worksheet also works where file import is not released, such as a preview',async t=>{
 const x=await fixture(t,{files:false});
 assert.equal(x.root.hidden,false);assert.equal(x.document.querySelector('.pp-blank-sheet-tab').textContent,'Worksheet 1');
 assert.equal([...x.document.querySelectorAll('button')].some(item=>/^(?:Quick Import|Paste data)$/.test(item.textContent)&&!item.hidden),false,'file import stays off');
 x.at(0,0).focus();x.paste('Heat\tYield\tDay\r\nH1\t450.5\t2026-01-02\r\nH2\t\t2026-01-03\r\n');await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(x.at(2,0).textContent,'H2');x.button('Use this data').click();await x.settle(1);
 const [dataset]=x.created;assert.deepEqual(dataset.columns.map(({name,type})=>name+' '+type),['Heat text','Yield number','Day date']);
 assert.deepEqual((await x.read(dataset))[1],['Yield',450.5,null]);
});
test('right-click opens the menu on headings of the empty sheet only, and a command runs on the worksheet it becomes',async t=>{
 const commands=[],x=await fixture(t,{onCommand:command=>{commands.push([command.axis,command.index,command.id]);}});
 const menu=x.root.querySelector('.pp-worksheet-context');
 menu.showPopover=()=>{};menu.hidePopover=()=>{menu.hidden=true;};menu.matches=()=>false;
 const open=target=>{menu.hidden=true;const event=new x.window.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5});target.dispatchEvent(event);return event.defaultPrevented;};
 const heading=column=>x.root.querySelectorAll('thead tr:first-child th')[column],number=row=>x.at(row,0).parentElement.cells[0];
 assert.equal(open(x.at(1,0)),false);assert.equal(menu.hidden,true,'a cell keeps the browser menu');
 assert.equal(open(heading(0)),true);assert.equal(menu.hidden,false);assert.equal([...menu.querySelectorAll('button')].every(item=>item.disabled),true);assert.match(menu.textContent,/Type or paste data here first/);
 x.at(0,2).focus();x.type('Yield','Enter');x.type('450','Enter');
 assert.equal(open(number(2)),true);assert.equal(menu.querySelector('button').disabled,true);
 assert.equal(open(number(1)),true);assert.equal(menu.querySelector('button').textContent,'Duplicate row');assert.equal(menu.querySelector('button').disabled,false);
 open(heading(2));[...menu.querySelectorAll('button')].find(item=>item.textContent==='Filter…').click();await x.settle(1);
 assert.equal(x.created.length,1);assert.deepEqual(commands,[['column',0,'filter']]);
});
