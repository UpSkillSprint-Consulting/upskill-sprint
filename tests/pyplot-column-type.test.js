const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
async function sheet(t,values){
 const {DatasetRegistry}=await import('../pyplot/core/dataset.mjs'),{createWorkerService}=await import('../pyplot/core/worker-service.mjs');
 const {createWorkspaceApi}=await import('../pyplot/core/workspace-api.mjs'),{createExplorerView}=await import('../pyplot/core/explorer-view.mjs');
 const service=createWorkerService(new DatasetRegistry());
 const api=createWorkspaceApi({request:async(operation,args,{signal}={})=>service(operation,args,signal??new AbortController().signal)});
 const {dataset}=await api.register({name:'Loads',source:{kind:'sample'},columns:[{name:'Load',type:'text'},{name:'Heat',type:'integer'}],rows:values.map((value,index)=>[value,index+1])},{registrationKey:'k_'+'a'.repeat(20)}).then(result=>({dataset:result.dataset??result}));
 const dom=new JSDOM(html,{url:'https://example.test/'}),{document,Event,KeyboardEvent}=dom.window;
 dom.window.HTMLElement.prototype.scrollIntoView=()=>{};
 const view=createExplorerView({document,api,managed:true});t.after(()=>dom.window.close());
 const until=async check=>{for(let i=0;i<300;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,2));}assert.fail(document.getElementById('pe-status').textContent);};
 view.show('ready');document.getElementById('pe-refresh').click();
 const heads=()=>[...document.querySelectorAll('#pe-head [data-pe-column-id]')];
 await until(()=>heads().length===2&&!document.getElementById('pe-refresh').disabled);
 const status=()=>document.getElementById('pe-status').textContent;
 const choose=async(index,type,done)=>{await until(()=>!document.getElementById('pe-refresh').disabled);const select=heads()[index].querySelector('select');select.value=type;select.dispatchEvent(new Event('change',{bubbles:true}));await until(()=>status().includes(done));};
 return {api,dataset,document,heads,status,choose,until,KeyboardEvent};
}
test('the data type sits between C1 and the column name, and changing it keeps the values',async t=>{
 const x=await sheet(t,['1.5','2','bad','4']);
 assert.deepEqual([...x.heads()[0].children].map(node=>node.localName==='select'?node.selectedOptions[0].textContent:node.textContent),['C1','Text','Load']);
 assert.equal(x.heads()[1].querySelector('select').selectedOptions[0].textContent,'Numeric','whole numbers read as Numeric');
 await x.choose(0,'number','C1 (Load) is now Numeric.');
 assert.match(x.status(),/1 value does not fit and will be left out of analyses\. Choose Text to go back\./);
 const [first]=x.document.querySelectorAll('#pe-body [data-pe-column="0"]');assert.equal(first.textContent,'1.5');
 const latest=(await x.api.list()).datasets[0];assert.equal(latest.version,2);
 const select=x.heads()[0].querySelector('select');assert.equal(x.document.activeElement,select);
 select.dispatchEvent(new x.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));
 assert.equal(x.document.activeElement,x.heads()[1].querySelector('select'));
 await x.choose(0,'text','C1 (Load) is now Text.');
 assert.doesNotMatch(x.status(),/not fit/);
 assert.deepEqual([...x.document.querySelectorAll('#pe-body [data-pe-column="0"]')].map(cell=>cell.textContent),['1.5','2','bad','4']);
});
test('a background dataset refresh does not replace a newer worksheet revision', {timeout:5000}, async t=>{
 const {createDatasetManagerView}=await import('../pyplot/core/dataset-manager-view.mjs');
 const x=await sheet(t,['1','2']);
 let worksheetPin=null;
 const adopted=[];
 let reachedOldDetails,releaseOldDetails;
 const oldDetailsStarted=new Promise(resolve=>{reachedOldDetails=resolve;});
 const release=new Promise(resolve=>{releaseOldDetails=resolve;});
 const manager=createDatasetManagerView({document:x.document,api:{...x.api,
  async manageDatasets(args,options){
   const result=await x.api.manageDatasets(args,options);
   if(args.action==='details'&&args.pin.version===2){reachedOldDetails();await release;}
   return result;
  }},explorer:{canSwitch:()=>true,getWorkspaceState:()=>({datasetPin:worksheetPin}),
  adopt(dataset){worksheetPin={id:dataset.id,version:dataset.version};adopted.push(dataset.version);}}});
 manager.show('ready');
 await x.until(()=>adopted.includes(1)&&!x.document.getElementById('dm-refresh').disabled);
 await x.api.revise(x.dataset.id,1,{name:'Intermediate version'});
 manager.refresh();
 await oldDetailsStarted;
 const latest=await x.api.revise(x.dataset.id,2,{name:'Latest version'});
 worksheetPin={id:latest.id,version:latest.version};
 releaseOldDetails();
 await x.until(()=>adopted.includes(3)&&!x.document.getElementById('dm-refresh').disabled);
 assert.deepEqual(adopted,[1,3]);
});
test('a failed change puts the shown type back',async t=>{
 const x=await sheet(t,['1','2']);await x.api.revise(x.dataset.id,1,{name:'Changed elsewhere'},{signal:new AbortController().signal});
 await x.choose(0,'number','changed').catch(()=>{});
 assert.equal(x.heads()[0].querySelector('select').value,'text');
});
test('types chosen in the empty sheet are used by the next paste, once',async()=>{
 const {document}=new JSDOM('<body></body>',{url:'https://example.test/'}).window;
 const {createBlankWorksheet}=await import('../pyplot/core/blank-worksheet.mjs'),{quickImportFile}=await import('../pyplot/core/quick-import.mjs');
 const blank=createBlankWorksheet(document),selects=blank.root.querySelectorAll('.pp-column-type');
 assert.equal(selects.length,100);assert.equal(selects[0].value,'');
 selects[0].value='text';
 const types=blank.takeTypes();assert.deepEqual([...types],[[0,'text']]);assert.equal(blank.takeTypes().size,0);
 const {makeStack}=await import('./helpers/pyplot-ingestion-stack.mjs'),{api}=await makeStack();
 const file=new File(['Heat\tLoad\n1001\t5\n1002\t6\n'],'Worksheet 1');
 const {dataset}=await quickImportFile(file,{kind:'tsv',format:'tsv'},api,{types});
 assert.deepEqual(dataset.columns.map(column=>column.type),['text','integer']);
});
test('cells line up as in Excel: text left, numbers and dates right, true and false in the middle',async()=>{
 const {cellAlignment:at}=await import('../pyplot/core/column-type.mjs');
 for(const [value,type,side] of [['abc','text','start'],[1001,'text','start'],['1001','text','start'],[4.5,'number','end'],['4.5','number','end'],['-1,234.50','number','end'],['1e-5','number','end'],
  ['n/a','number','start'],['<5','number','start'],[null,'number','end'],[null,'text','start'],['2026-01-02','date','end'],[20000,'date','end'],[true,'boolean','center'],[true,'mixed','center'],[3,'mixed','end'],['x','mixed','start']])
  assert.equal(at(value,type),side,value+' as '+type);
});
test('changing the type moves the values to the right side',async t=>{
 const x=await sheet(t,['1.5','bad']),sides=()=>[...x.document.querySelectorAll('#pe-body [data-pe-column="0"]')].map(cell=>cell.dataset.align);
 assert.deepEqual(sides(),['start','start']);
 await x.choose(0,'number','is now Numeric');assert.deepEqual(sides(),['end','start']);
});
test('what a change did stays on screen while more rows load',async t=>{
 const x=await sheet(t,Array.from({length:300},(_,index)=>index===2?'bad':String(index)));
 await x.choose(0,'number','C1 (Load) is now Numeric.');
 const said=x.status();assert.match(said,/1 value does not fit/);
 const seen=new Set(),node=x.document.getElementById('pe-status');
 const observer=new x.document.defaultView.MutationObserver(()=>seen.add(node.textContent));observer.observe(node,{childList:true});
 const scroll=x.document.getElementById('pe-scroll'),caption=x.document.getElementById('pe-caption');
 const before=caption.textContent;
 scroll.scrollTop=32*150;scroll.dispatchEvent(new x.document.defaultView.Event('scroll'));
 await x.until(()=>caption.textContent!==before&&!x.document.getElementById('pe-refresh').disabled);
 observer.disconnect();
 assert.equal(x.status(),said);assert.deepEqual([...seen].filter(text=>text!==said),[]);
 // Asking for other rows is a new action, so it reports itself.
 x.document.getElementById('pe-rows-prev').click();
 await x.until(()=>x.status().startsWith('Showing rows '));
});
