// Clean a column: the sums behind it, the changes it makes through the real worker service, and its window.
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const load=name=>import('../pyplot/core/'+name+'.mjs');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
const WALL=[9.52,9.48,null,9.55,'NA',9.50,12.80,9.47,9.50,8.10],ROWS=WALL.map((value,index)=>['H'+(index+1),value]);
const cells=values=>values.map((value,row)=>({row,id:'r'+row,value}));
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,actual+' is not '+expected);

async function fixture({rows=ROWS,columns=[{name:'Heat',type:'text'},{name:'Wall',type:'number'}]}={}){
 const {createWorkerService}=await load('worker-service'),service=createWorkerService();let asked=0;
 const call=async(operation,args,signal)=>service(operation,args,signal,undefined,async()=>{asked++;});
 let dataset=await call('register',{input:{name:'Mill',source:{kind:'manual'},rows,columns}});
 asked=0;
 const pin=()=>({datasetId:dataset.id,version:dataset.version}),ids=()=>dataset.columns.map(column=>column.id);
 const act=async(operation,args,signal)=>{const next=await call(operation,{...pin(),...args},signal);if(!next.unchanged)dataset=next;return next;};
 const page=args=>call('explorerPage',{...pin(),...args});
 const values=async(column,args)=>(await page(args)).rows.map(row=>row.values[column].value);
 const marks=async(column,args)=>(await page(args)).rows.map(row=>row.values[column].mark??null);
 const clean=(request,more={})=>act('explorerClean',{columnId:ids()[1],clean:request,...more});
 const latest=async()=>(await call('list',{})).datasets.at(-1).version;
 return {latest,call,act,page,values,marks,clean,pin,ids,names:()=>dataset.columns.map(column=>column.name),get asked(){return asked;},get dataset(){return dataset;}};
}

// The same steps straight on a registry, for the cases that need to reach into it.
async function direct(){
 const {DatasetRegistry}=await load('dataset'),{createExplorerData}=await load('explorer-data'),registry=new DatasetRegistry(),explorer=createExplorerData(registry);
 const {id,columns}=registry.register({name:'Mill',source:{kind:'manual'},rows:ROWS,columns:[{name:'Heat',type:'text'},{name:'Wall',type:'number'}]});
 return {id,registry,explorer,clean:(clean,more)=>explorer.clean({datasetId:id,version:registry.get(id).version,columnId:columns[1].id,clean,...more})};
}

test('each way to fill a gap gives the values of the acceptance example',async()=>{
 const {planClean}=await load('column-clean'),plan=(fill,more)=>planClean(cells(WALL),{method:'missing',fill,...more});
 const to=result=>result.changes.map(({row,to:value,kind})=>[row,value,kind]);
 const mean=plan('mean');near(mean.changes[0].to,9.74);assert.deepEqual(mean.changes.map(({row,id,from,kind})=>[row,id,from,kind]),[[2,'r2',null,'filled'],[4,'r4','NA','filled']]);
 assert.equal(mean.summary.numbers,8);assert.deepEqual(mean.summary.found,{blank:1,na:1});
 assert.deepEqual(to(plan('median')),[[2,9.5,'filled'],[4,9.5,'filled']]);
 const mode=plan('mode');assert.deepEqual([mode.changes[0].to,mode.summary.count,mode.summary.ties],[9.5,2,1]);
 assert.deepEqual(to(plan('previous')),[[2,9.48,'filled'],[4,9.55,'filled']]);
 assert.deepEqual(to(plan('next')),[[2,9.55,'filled'],[4,9.5,'filled']]);
 assert.deepEqual(to(plan('custom',{custom:0})),[[2,0,'filled'],[4,0,'filled']]);
 assert.deepEqual(to(plan('blank')),[[4,null,'emptied']],'an empty cell needs no change');
 assert.deepEqual(to(plan('median',{na:false})),[[2,9.5,'filled']]);assert.deepEqual(to(plan('median',{blank:false})),[[4,9.5,'filled']]);
});
test('missing texts match without case or spaces, and other texts can be listed',async()=>{
 const {planClean}=await load('column-clean'),values=['NA',' n/a ','#N/A','nan','','  ','-','?','Nan0','7',8];
 const rows=options=>planClean(cells(values),{method:'missing',fill:'custom',custom:1,...options}).changes.map(({row})=>row);
 assert.deepEqual(rows({}),[0,1,2,3,4,5]);assert.deepEqual(rows({other:[' - ','?']}),[0,1,2,3,4,5,6,7]);
 assert.deepEqual(rows({blank:false,na:false,other:['-']}),[6]);
 const {summary}=planClean(cells(values),{method:'missing',fill:'mean'});assert.deepEqual([summary.value,summary.numbers,summary.texts],[7.5,2,3],'a number typed as text counts');
 assert.deepEqual(rows({other:['7']}).at(-1),9,'a listed text is missing even when it looks like a number');
});
test('a tie takes the smallest mode, and no repeat is an error',async()=>{
 const {planClean}=await load('column-clean'),{summary,changes}=planClean(cells([3,3,1,1,2,null]),{method:'missing',fill:'mode'});
 assert.deepEqual([changes[0].to,summary.count,summary.ties],[1,2,2]);
 assert.throws(()=>planClean(cells([1,2,null]),{method:'missing',fill:'mode'}),/there is no mode/);
 assert.throws(()=>planClean(cells(['a',null]),{method:'missing',fill:'mean'}),/no numbers/);
});
test('a gap with no number above or below stays as it is',async()=>{
 const {planClean}=await load('column-clean'),plan=fill=>planClean(cells([null,'NA',5,null]),{method:'missing',fill});
 const up=plan('previous');assert.deepEqual(up.changes.map(({row,to})=>[row,to]),[[3,5]]);assert.equal(up.summary.kept,2);
 const down=plan('next');assert.deepEqual(down.changes.map(({row,to})=>[row,to]),[[0,5],[1,5]]);assert.equal(down.summary.kept,1);
});
test('Winsorize pulls to the limits and Truncate leaves blanks, on one side or both',async()=>{
 const {planClean}=await load('column-clean'),plan=options=>planClean(cells(WALL),options).changes.map(({row,to,kind})=>[row,to,kind]);
 const limits={by:'value',lower:9.4,upper:9.6};
 assert.deepEqual(plan({method:'winsorize',...limits}),[[6,9.6,'limit'],[9,9.4,'limit']]);
 assert.deepEqual(plan({method:'truncate',...limits}),[[6,null,'removed'],[9,null,'removed']]);
 assert.deepEqual(plan({method:'winsorize',by:'value',lower:9.4}),[[9,9.4,'limit']]);
 assert.deepEqual(plan({method:'truncate',by:'value',lower:null,upper:9.6}),[[6,null,'removed']]);
 assert.deepEqual(plan({method:'truncate',by:'value',lower:8.1,upper:12.8}),[],'a value on the limit is inside');
});
test('percentiles match PERCENTILE.INC in Excel',async()=>{
 const {percentileInc,planClean}=await load('column-clean'),sorted=[8.1,9.47,9.48,9.5,9.5,9.52,9.55,12.8];
 for(const [percent,value] of [[0,8.1],[5,8.5795],[25,9.4775],[50,9.5],[95,11.6625],[100,12.8]])near(percentileInc(sorted,percent),value);
 assert.equal(percentileInc([4],95),4);near(percentileInc([1,2,3,4],30),1.9);
 const {changes,summary}=planClean(cells(WALL),{method:'winsorize'});near(summary.lower,8.5795);near(summary.upper,11.6625);assert.equal(changes.length,2);
});
test('requests that make no sense are refused',async()=>{
 const {cleanOptions}=await load('column-clean'),missing={method:'missing'},limits={method:'winsorize'};
 for(const request of [null,[],{},{method:'round'},{...missing,extra:1},{...missing,blank:false,na:false},{...missing,blank:'yes'},{...missing,fill:'max'},{...missing,fill:'custom'},{...missing,fill:'custom',custom:NaN},
  {...missing,other:'-'},{...missing,other:Array(21).fill('x')},{...missing,other:['x'.repeat(65)]},{...missing,lower:1},{...limits,fill:'mean'},{...limits,by:'sd'},{...limits,lower:null,upper:null},{...limits,by:'value'},
  {...limits,lower:-1},{...limits,upper:101},{...limits,lower:95,upper:5},{...limits,by:'value',lower:2,upper:2},{...limits,lower:'5'}])
  assert.throws(()=>cleanOptions(request),{code:'INVALID_CLEAN_REQUEST'},JSON.stringify(request));
 assert.deepEqual(cleanOptions(limits),{method:'winsorize',by:'percentile',lower:5,upper:95});
});
test('the preview and the status line say what happens in plain words',async()=>{
 const x=await fixture(),{describeClean,cleanMessage}=await load('column-clean');
 const say=async(clean,at=x)=>describeClean(await at.call('explorerCleanPreview',{...at.pin(),columnId:at.ids()[1],clean}));
 assert.equal(await say({method:'missing'}),'Found 1 blank cell and 1 NA text. The mean of 8 numbers is 9.74. 2 cells will change: row 3 (blank) → 9.74, row 5 NA → 9.74.');
 assert.match(await say({method:'missing',fill:'mode'}),/The mode of 8 numbers is 9\.5 \(appears 2 times\)\./);
 assert.match(await say({method:'winsorize',by:'value',lower:9.4,upper:9.6}),/2 cells will change: row 7 12\.8 → 9\.6, row 10 8\.1 → 9\.4\./);
 assert.match(await say({method:'truncate',by:'value',lower:9.4,upper:9.6}),/row 7 12\.8 → blank.*n goes from 8 to 6\./);
 assert.match(await say({method:'winsorize'}),/the 5th percentile is 8\.5795 and the 95th percentile is 11\.6625/i);
 const gap=await fixture({rows:[['H1',null],['H2',3],['H3',3],['H4',2],['H5',2]]});
 assert.match(await say({method:'missing',fill:'previous'},gap),/Row 1 stays empty, because there is no number above it\. No cells will change\./);
 assert.match(await say({method:'missing',fill:'mode'},gap),/2 values are equally common, so the smallest is used/);
 const message=async(request,more)=>cleanMessage((await (await fixture()).clean(request,more)).clean);
 assert.equal(await message({method:'missing'},{name:'Wall clean'}),'Filled 2 cells in the new column Wall clean. Undo takes this back.');
 assert.match(await message({method:'truncate',by:'value',lower:9.4,upper:9.6}),/^Removed 2 cells, leaving them blank, in Wall\. Undo takes this back\.$/);
});

test('a preview changes nothing',async()=>{
 const x=await fixture(),before=x.dataset.version;
 const {changed,examples}=await x.call('explorerCleanPreview',{...x.pin(),columnId:x.ids()[1],clean:{method:'missing',fill:'median'}});
 assert.deepEqual([changed,examples.map(({row,to})=>[row,to])],[2,[[2,9.5],[4,9.5]]]);
 assert.equal(await x.latest(),before);assert.equal(x.asked,0);assert.deepEqual(await x.values(1),WALL);
});
test('a new column goes beside the source, which keeps its values',async()=>{
 const x=await fixture({rows:ROWS.map((row,index)=>[...row,index]),columns:[{name:'Heat',type:'text'},{name:'Wall',type:'number',unit:'mm'},{name:'Order',type:'number'}]});
 await x.clean({method:'missing',fill:'previous'},{name:' Wall clean '});
 assert.deepEqual(x.names(),['Heat','Wall','Wall clean','Order']);assert.equal(x.dataset.columns[2].unit,'mm');assert.equal(new Set(x.ids()).size,4);
 assert.deepEqual(await x.values(1),WALL);assert.deepEqual(await x.values(2),[9.52,9.48,9.48,9.55,9.55,9.5,12.8,9.47,9.5,8.1]);
 assert.deepEqual(await x.marks(1),Array(10).fill(null));assert.deepEqual((await x.marks(2)).flatMap((mark,row)=>mark?[[row,mark]]:[]),[[2,'filled'],[4,'filled']]);
 assert.equal(x.asked,1,'the commit check answers only once');
});
test('one undo takes a whole Clean back, and redo brings the values and colours',async()=>{
 const x=await fixture();
 await x.clean({method:'missing',fill:'median'},{name:'Wall clean'});
 const {editHistory}=x.dataset;assert.equal(editHistory.undo,true);
 await x.act('explorerReplayEdit',{direction:'undo'});assert.deepEqual(x.names(),['Heat','Wall']);assert.equal(x.dataset.editHistory.undo,false);
 await x.act('explorerReplayEdit',{direction:'redo'});assert.deepEqual(x.names(),['Heat','Wall','Wall clean']);assert.equal((await x.values(2))[2],9.5);assert.equal((await x.marks(2))[4],'filled');
 await x.act('explorerReplayEdit',{direction:'undo'});
 await x.clean({method:'truncate',by:'value',lower:9.4,upper:9.6});assert.deepEqual([(await x.values(1))[6],(await x.values(1))[9]],[null,null]);
 await x.act('explorerReplayEdit',{direction:'undo'});assert.deepEqual(await x.values(1),WALL);assert.deepEqual(await x.marks(1),Array(10).fill(null));
});
test('cleaning in place adds to the colours the column has, and rows keep theirs when others go',async()=>{
 const x=await fixture();
 await x.clean({method:'missing',fill:'custom',custom:20});await x.clean({method:'winsorize',by:'value',lower:9.4,upper:9.6});
 assert.deepEqual(await x.marks(1),[null,null,'limit',null,'limit',null,'limit',null,null,'limit'],'the latest change to a cell sets its colour');
 await x.act('explorerReplayEdit',{direction:'undo'});assert.deepEqual((await x.marks(1)).filter(Boolean),['filled','filled'],'only the last Clean is taken back');
 const {rows}=await x.page();await x.act('explorerBulk',{axis:'row',action:'delete',positions:[0],identities:[rows[0].id]});
 assert.deepEqual((await x.marks(1)).flatMap((mark,row)=>mark?[row]:[]),[1,3]);
 await x.clean({method:'truncate',by:'value',upper:9.6},{name:'Kept'});assert.deepEqual([...new Set(await x.marks(2))].sort(),[null,'removed'],'a new column has only its own colours');
});
test('a used name, another column identity and an old version are refused',async()=>{
 const x=await fixture(),clean={method:'missing'};
 for(const name of ['Wall',' heat ',''])await assert.rejects(x.clean(clean,{name}),{code:'INVALID_CLEAN_REQUEST'});
 await assert.rejects(x.act('explorerClean',{columnId:'nope',clean}));await assert.rejects(x.call('explorerCleanPreview',{...x.pin(),columnId:'nope',clean}));
 await assert.rejects(x.act('explorerClean',{columnId:x.ids()[1],clean,version:9}));await assert.rejects(x.clean(clean,{colour:'yes'}));
 assert.equal(x.dataset.version,1);assert.equal(await x.latest(),1);
});
test('rows hidden by a filter are left alone and do not count',async()=>{
 const x=await fixture(),{describeClean}=await load('column-clean');
 await x.act('explorerFilter',{columnId:x.ids()[0],values:{mode:'hide',items:['H5','H7','H10']}});
 const preview=await x.call('explorerCleanPreview',{...x.pin(),columnId:x.ids()[1],clean:{method:'missing'}});
 near(preview.summary.value,(9.52+9.48+9.55+9.5+9.47+9.5)/6);assert.equal(preview.hidden,3);assert.match(describeClean(preview),/3 rows hidden by a filter are left alone\.$/);
 await x.clean({method:'missing'});
 const all=await x.values(1,{allRows:true});assert.deepEqual([all[4],all[6],all[9]],['NA',12.8,8.1]);near(all[2],preview.summary.value);
});
test('nothing to change makes no version',async()=>{
 const x=await fixture(),{cleanMessage}=await load('column-clean');
 const result=await x.clean({method:'missing',blank:false,na:false,other:['?']},{name:'Wall clean'});
 assert.equal(result.unchanged,true);assert.equal(x.dataset.version,1);assert.match(cleanMessage(result),/^Nothing to fill/);assert.equal(x.asked,0);
});
test('Clear highlights keeps the values, and undo brings the colours back',async()=>{
 const x=await fixture();await x.clean({method:'missing'});const values=await x.values(1);
 await x.act('explorerClearMarks',{columnId:x.ids()[1]});assert.deepEqual(await x.marks(1),Array(10).fill(null));assert.deepEqual(await x.values(1),values);
 assert.equal((await x.act('explorerClearMarks',{columnId:x.ids()[1]})).unchanged,true);
 await x.act('explorerReplayEdit',{direction:'undo'});assert.equal((await x.marks(1)).filter(Boolean).length,2);
});
test('colours can be turned off, and past the limit the values still change',async()=>{
 const {MAX_COLUMN_MARKS}=await load('column-marks'),{cleanMessage}=await load('column-clean');
 const x=await fixture();await x.clean({method:'missing'},{colour:false});assert.equal(x.dataset.columns[1].marks,undefined);assert.equal((await x.values(1))[2]>9,true);
 const many=await fixture({rows:Array.from({length:MAX_COLUMN_MARKS+2},(_,index)=>['H'+index,index?null:1])});
 const result=await many.clean({method:'missing',fill:'previous'});
 assert.equal(result.clean.changed,MAX_COLUMN_MARKS+1);assert.equal(result.clean.coloured,false);assert.equal(many.dataset.columns[1].marks,undefined);
 assert.equal((await many.values(1,{offset:MAX_COLUMN_MARKS,limit:1}))[0],1);assert.match(cleanMessage(result.clean),/More than 2,000 cells changed, so they are not coloured\.$/);
});
test('a fully coloured column leaves room for a long history of edits',async()=>{
 const {MAX_COLUMN_MARKS}=await load('column-marks'),x=await fixture({rows:Array.from({length:MAX_COLUMN_MARKS*2},(_,index)=>['H'+index,index%2?null:index])});
 await x.clean({method:'missing',fill:'previous'});assert.equal(x.dataset.columns[1].marks.filled.length,MAX_COLUMN_MARKS);
 const [{id}]=(await x.page({limit:1})).rows;
 for(let value=0;value<250;value++)await x.act('explorerEdit',{rowIndex:0,rowId:id,columnId:x.ids()[1],value});
 assert.equal((await x.marks(1,{limit:4})).filter(Boolean).length,2);
});
test('whole numbers take a decimal, text stays text, and dates are refused',async()=>{
 const whole=await fixture({rows:[['a',1],['b',2],['c',null]],columns:[{name:'Heat',type:'text'},{name:'Count',type:'integer'}]});
 await whole.clean({method:'missing',fill:'custom',custom:3});assert.equal(whole.dataset.columns[1].type,'integer');
 await whole.act('explorerReplayEdit',{direction:'undo'});await whole.clean({method:'missing'});assert.equal(whole.dataset.columns[1].type,'number');assert.deepEqual(await whole.values(1),[1,2,1.5]);
 const text=await fixture({rows:[['a','1'],['b','3'],['c','?']],columns:[{name:'Heat',type:'text'},{name:'Load',type:'text'}]});
 await text.clean({method:'missing',other:['?']});assert.deepEqual(await text.values(1),['1','3','2']);
 const date=await fixture({rows:[['a','2026-01-02'],['b',null]],columns:[{name:'Heat',type:'text'},{name:'Day',type:'date'}]});
 await assert.rejects(date.clean({method:'missing'}),/dates or times/);
});
test('a stop before the first step changes nothing',async()=>{
 const x=await fixture(),stop=new AbortController();stop.abort();
 await assert.rejects(x.act('explorerClean',{columnId:x.ids()[1],clean:{method:'missing'},name:'Wall clean'},stop.signal));
 assert.equal(await x.latest(),1);
});
test('a step that fails puts the worksheet back as it was',async()=>{
 const x=await direct(),{revise}=x.registry;
 x.registry.revise=()=>{throw new Error('No room.');};
 const result=await x.clean({method:'missing'},{name:'Wall clean'});x.registry.revise=revise;
 const now=x.registry.get(x.id);assert.equal(result.failed,'No room.');assert.equal(now.version,result.dataset.version);
 assert.deepEqual(now.columns.map(column=>column.name),['Heat','Wall']);assert.deepEqual(now.rows.map(row=>row.values[1]),WALL);
 assert.deepEqual(x.explorer.editHistory(x.id,now.version),{undo:false,redo:false});
});
test('saving and reopening keeps the colours, and a file with wrong ones is refused',async()=>{
 const x=await direct(),{DatasetRegistry}=await load('dataset'),{serializeWorkspace,deserializeWorkspace}=await load('workspace-portable');
 await x.clean({method:'missing'},{name:'Wall clean'});await x.clean({method:'truncate',by:'value',lower:9.4,upper:9.6});
 const {blob}=await serializeWorkspace({mode:'complete',datasetGraph:await x.registry.captureWorkspaceGraph(),configuration:{}});
 const {datasetGraph}=await deserializeWorkspace(blob),restored=await new DatasetRegistry().restoreWorkspaceGraph(datasetGraph);
 const marks=registry=>registry.history(x.id).map(version=>version.columns.map(column=>column.marks));
 assert.deepEqual(marks(restored),marks(x.registry));assert.deepEqual(restored.get(x.id).columns.map(({marks:kept})=>Object.keys(kept??{})),[[],['removed'],['filled']]);
 assert.deepEqual(restored.usage,x.registry.usage);
 for(const wrong of [{painted:['r']},{filled:'r'},{filled:['']},{filled:['r','r']},{filled:['r'],limit:['r']},{filled:[4]},{filled:Array.from({length:2001},(_,index)=>'r'+index)},[]]){
  const bad=structuredClone(datasetGraph),columns=bad.datasets[0].versions.map(version=>version.meta?.columns??version.columns??version.dataset?.columns).findLast(list=>list?.some(column=>column.marks));
  columns.find(column=>column.marks).marks=wrong;
  await assert.rejects(new DatasetRegistry().restoreWorkspaceGraph(bad),undefined,JSON.stringify(wrong).slice(0,60));
 }
});

async function sheet(t){
 const {createWorkerService}=await load('worker-service'),{createWorkspaceApi}=await load('workspace-api'),{createExplorerView}=await load('explorer-view');
 const service=createWorkerService(),api=createWorkspaceApi({request:async(operation,args,{signal}={})=>service(operation,args,signal??new AbortController().signal,undefined,async()=>{})});
 await api.register({name:'Mill',source:{kind:'sample'},columns:[{name:'Heat',type:'text'},{name:'Wall',type:'number'}],rows:ROWS},{registrationKey:'k_'+'a'.repeat(20)});
 const {window}=new JSDOM(html,{url:'https://example.test/'}),{document}=window,Html=window.HTMLElement.prototype;t.after(()=>window.close());
 Html.scrollIntoView=()=>{};Html.showPopover=function(){this.hidden=false;};Html.hidePopover=function(){this.hidden=true;};
 const matches=window.Element.prototype.matches;window.Element.prototype.matches=function(selector){return selector===':popover-open'?false:matches.call(this,selector);};
 const view=createExplorerView({document,api,managed:true}),get=id=>document.getElementById('pe-'+id);
 const until=async check=>{for(let i=0;i<500;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail(get('status').textContent);};
 view.show('ready');get('refresh').click();await until(()=>document.querySelector('#pe-body td')&&!get('refresh').disabled);
 const menu=[...document.querySelectorAll('.pp-worksheet-context')].find(item=>item.textContent.includes('Edit rows or columns')),panel=document.querySelector('.pp-sheet-panel');
 const shown=()=>[...menu.querySelectorAll('button')].filter(item=>!item.hidden).map(item=>item.textContent),press=label=>[...menu.querySelectorAll('button')].find(item=>item.textContent===label).click();
 const open=column=>{menu.hidden=true;document.querySelectorAll('#pe-head [data-pe-column-id]')[column].dispatchEvent(new window.MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:5,clientY:5}));};
 const control=label=>[...panel.querySelectorAll('label')].find(item=>(item.querySelector('select')?item.firstChild:item).textContent.trim()===label).querySelector('input,select')??panel.querySelector('[aria-label="'+label+'"]');
 const set=(box,value,type='change')=>{if(typeof value==='boolean')box.checked=value;else box.value=value;box.dispatchEvent(new window.Event(type,{bubbles:true}));};
 const said=pattern=>until(()=>pattern.test(panel.querySelector('.pp-clean-preview').textContent)&&!panel.querySelector('[type=submit]').disabled);
 return {window,document,get,until,menu,panel,shown,press,open,control,set,said,submit:()=>panel.querySelector('[type=submit]').click()};
}
test('right-click, Clean, the list, Back and the window fill a new column and colour it',async t=>{
 const x=await sheet(t);x.open(1);
 const first=x.shown();assert.deepEqual(first.slice(first.indexOf('Filter…'),first.indexOf('Filter…')+4),['Filter…','Quick stats ▸','Clean ▸','Duplicate column']);
 x.press('Clean ▸');assert.equal(x.menu.hidden,false,'the menu stays open');
 assert.deepEqual(x.shown(),['‹ Back','Replace missing / NA…','Winsorize…','Truncate…']);assert.equal(x.document.activeElement.textContent,'Replace missing / NA…');
 x.press('‹ Back');assert.deepEqual(x.shown(),first);assert.equal(x.document.activeElement.textContent,'Clean ▸');
 x.press('Clean ▸');x.press('Replace missing / NA…');assert.equal(x.menu.hidden,true);
 assert.deepEqual([x.control('Blank cells').checked,x.control('NA, N/A, #N/A or NaN').checked,x.control('Other text:').checked,x.control('A new column').checked,x.control('Colour the cells that change').checked],[true,true,false,true,true]);
 await x.said(/^Found 1 blank cell and 1 NA text\. The mean of 8 numbers is 9\.74\. 2 cells will change: row 3 \(blank\) → 9\.74, row 5 NA → 9\.74\.$/);
 const name=x.panel.querySelector('[aria-label="Name of the new column"]');assert.equal(name.value,'Wall clean');
 name.value='wall';x.submit();assert.match(x.panel.querySelector('[role=alert]').textContent,/already has a column named wall/);assert.equal(x.panel.hidden,false);name.value='Wall clean';
 x.set(x.control('Replace with'),'median');await x.said(/The median of 8 numbers is 9\.5\./);x.submit();
 await x.until(()=>x.document.querySelectorAll('#pe-body .pp-clean-mark').length===2);
 assert.match(x.get('status').textContent,/Filled 2 cells in the new column Wall clean\. Undo takes this back\./);
 const [mark]=x.document.querySelectorAll('#pe-body .pp-clean-mark');assert.equal(mark.dataset.mark,'filled');assert.equal(mark.getAttribute('aria-description'),'Filled in by Clean');assert.match(mark.title,/Filled in by Clean/);assert.equal(mark.dataset.peColumn,'2');
});
test('Truncate in place, Clear highlights, and Clean is off for several columns',async t=>{
 const x=await sheet(t);x.open(1);x.press('Clean ▸');x.press('Truncate…');
 await x.said(/percentile/);x.set(x.control('Actual values'),true);assert.equal(x.panel.querySelector('[type=submit]').disabled,true);
 await x.until(()=>/Enter a lower limit/.test(x.panel.querySelector('[role=alert]').textContent));
 x.set(x.control('Lower'),'9.4','input');x.set(x.control('Upper'),'9.6','input');await x.said(/n goes from 8 to 6/);
 x.set(x.control('This column'),true);assert.equal(x.panel.querySelector('[aria-label="Name of the new column"]').disabled,true);x.submit();
 await x.until(()=>x.document.querySelectorAll('#pe-body .pp-clean-mark').length===2);
 const mark=x.document.querySelector('#pe-body .pp-clean-mark');assert.equal(mark.dataset.mark,'removed');assert.ok(mark.classList.contains('pe-empty-value'));
 assert.match(x.get('status').textContent,/Removed 2 cells, leaving them blank/);
 x.open(1);x.press('Clean ▸');assert.equal(x.shown().at(-1),'Clear highlights');x.press('Clear highlights');
 await x.until(()=>!x.document.querySelector('#pe-body .pp-clean-mark')&&/highlights/.test(x.get('status').textContent));
 x.menu.hidden=true;const heads=x.document.querySelectorAll('#pe-head [data-pe-column-id]');
 heads[0].dispatchEvent(new x.window.MouseEvent('click',{bubbles:true}));heads[1].dispatchEvent(new x.window.MouseEvent('click',{bubbles:true,shiftKey:true}));x.open(1);
 const off=[...x.menu.querySelectorAll('button')].find(item=>item.textContent==='Clean ▸');assert.equal(off.disabled,true);assert.match(off.title,/one column/);
});

test('Quick stats gives the numbers of Descriptive Statistics, for the rows shown',async()=>{
 const x=await fixture({rows:WALL.map((value,index)=>['H'+(index+1),value]).concat([['H11',50]])}),stats=()=>x.call('explorerStats',{...x.pin(),columnId:x.ids()[1]});
 // The same rows through Descriptive Statistics.
 const usual=async()=>{
  const {descriptive}=await x.call('statisticalProfile',{...x.pin(),kind:'descriptive',columnIds:[x.ids()[1]],groupIds:[],metrics:['mean','median','sampleStdDev','q1','q3','min','max','missing','eligible'],graphs:[]}),{metrics}=descriptive.rows[0];
  return Object.fromEntries(Object.entries({n:'eligible',mean:'mean',median:'median',sd:'sampleStdDev',q1:'q1',q3:'q3',min:'min',max:'max',missing:'missing'}).map(([to,from])=>[to,metrics[from]?.value??metrics[from]]));
 };
 const same=async found=>{const {other,shown,rows,...own}=found;assert.deepEqual(own,await usual());};
 const all=await stats();assert.deepEqual([all.n,all.missing,all.other,all.shown,all.rows],[9,1,1,11,11]);
 const numbers=[...WALL.filter(value=>typeof value==='number'),50].sort((a,b)=>a-b),mean=numbers.reduce((sum,value)=>sum+value,0)/9;
 near(all.mean,mean);near(all.sd,Math.sqrt(numbers.reduce((sum,value)=>sum+(value-mean)**2,0)/8));assert.deepEqual([all.q1,all.median,all.q3,all.min,all.max],[numbers[2],numbers[4],numbers[6],8.1,50]);await same(all);
 await x.act('explorerFilter',{columnId:x.ids()[1],condition:{operator:'at-most',value:'20'}});
 const some=await stats();assert.ok(some.shown<11&&some.max<50);assert.equal(some.rows,11);await same(some);
 const text=await fixture({rows:[['a','1'],['b','3'],['c','?'],['d',' ']],columns:[{name:'Heat',type:'text'},{name:'Load',type:'text'}]}),numbered=await text.call('explorerStats',{...text.pin(),columnId:text.ids()[1]});
 assert.deepEqual([numbered.n,numbered.mean,numbered.missing,numbered.other],[2,2,1,1],'numbers kept as text count');
 const none=await text.call('explorerStats',{...text.pin(),columnId:text.ids()[0]});assert.deepEqual([none.n,none.mean,none.sd],[0,null,null]);
 const day=await fixture({rows:[['a','2026-01-02']],columns:[{name:'Heat',type:'text'},{name:'Day',type:'date'}]});await assert.rejects(day.call('explorerStats',{...day.pin(),columnId:day.ids()[1]}),/works on numbers/);
 const {quickStatRows}=await load('column-stats');assert.deepEqual(quickStatRows({n:1,mean:1/3,median:2,sd:null,q1:1,q3:3,min:0,max:1234567.891,missing:0,other:0}),[['Mean','0.3333333'],['Median','2'],['SD','—'],['Q1','1'],['Q3','3'],['Min','0'],['Max','1234568'],['Count (N)','1'],['Missing','0']]);
});
test('pointing at Quick stats shows the numbers, and pointing elsewhere hides them',async t=>{
 const x=await sheet(t);x.open(1);
 const item=label=>[...x.menu.querySelectorAll('button')].find(button=>button.textContent===label),fly=()=>x.menu.querySelector('.pp-quick-stats'),over=button=>button.dispatchEvent(new x.window.MouseEvent('pointerover',{bubbles:true}));
 assert.equal(fly(),null,'nothing is shown until it is asked for');
 item('Quick stats ▸').dispatchEvent(new x.window.MouseEvent('pointerenter'));await x.until(()=>fly()?.querySelector('table'));
 assert.match(fly().textContent,/^C2 Wall/);const rows=Object.fromEntries([...fly().querySelectorAll('tr')].map(row=>[...row.cells].map(cell=>cell.textContent)));
 assert.deepEqual(rows,{Mean:'9.74',Median:'9.5',SD:'1.330596',Q1:'9.4775',Q3:'9.5275',Min:'8.1',Max:'12.8','Count (N)':'8',Missing:'1','Not used':'1'});
 assert.equal(item('Quick stats ▸').getAttribute('aria-describedby'),fly().id);assert.equal(x.menu.hidden,false);
 over(item('Duplicate column'));assert.equal(fly(),null);
 item('Quick stats ▸').focus();assert.ok(fly());item('Clean ▸').focus();assert.equal(fly(),null,'the arrow keys do the same');
 item('Quick stats ▸').click();assert.ok(fly());assert.equal(x.menu.hidden,false,'a tap keeps the menu open');
 x.open(0);item('Quick stats ▸').click();await x.until(()=>/This column has no numbers/.test(fly()?.textContent));
 x.menu.hidden=true;const heads=x.document.querySelectorAll('#pe-head [data-pe-column-id]');heads[0].dispatchEvent(new x.window.MouseEvent('click',{bubbles:true}));heads[1].dispatchEvent(new x.window.MouseEvent('click',{bubbles:true,shiftKey:true}));x.open(1);
 assert.equal(item('Quick stats ▸').disabled,true);assert.match(item('Quick stats ▸').title,/one column/);
});
