// "Find a tool" opens any graph, analysis or command by typing part of its name.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {JSDOM}=require('jsdom');
const modules=Promise.all([import('../pyplot/core/tool-finder.mjs'),import('../pyplot/core/application-commands.mjs'),import('../pyplot/core/application-shell.mjs')]);
async function find(query){
 const [{findTools},{APPLICATION_COMMANDS}]=await modules;
 return findTools(APPLICATION_COMMANDS.filter(({reason})=>!reason).map(({id,label,category})=>({id,label,path:category})),query).map(({id})=>id);
}

test('names, everyday words and small typing mistakes all find the tool',async()=>{
 for(const [query,id] of Object.entries({'2 sample t':'stat.two-sample-t',ttest:'stat.one-sample-t',cpk:'stat.capability',capabilty:'stat.capability',histgram:'graph.histogram',
  imr:'stat.control','x-bar r':'stat.xbar-r','xbar–r':'stat.xbar-r',boxplot:'graph.boxplot','box plot':'graph.boxplot','c chart':'stat.c-chart',p:'stat.p-chart','80/20':'graph.pareto',
  'normality test':'graph.probability','one way anova':'stat.one-way-anova',PARETO:'graph.pareto'}))
  assert.equal((await find(query))[0],id,query);
 assert.deepEqual(await find('t test'),['stat.one-sample-t','stat.two-sample-t','stat.paired-t']);
 for(const nothing of ['','  ','zzz','histogram of'])assert.deepEqual(await find(nothing),[],nothing);
});

test('every tool that works is found by its own menu name',async()=>{
 const [{findTools},{APPLICATION_COMMANDS}]=await modules;
 const tools=APPLICATION_COMMANDS.filter(({reason})=>!reason).map(({id,label,category})=>({id,label,path:category}));
 for(const {id,label} of tools)assert.equal(findTools(tools,label)[0].label,label,id);
});

test('the box opens a tool from the keyboard, and its letters are not shortcuts',async t=>{
 const [,{bindApplicationCommands},{createApplicationShell}]=await modules;
 const {window}=new JSDOM(readFileSync(join(__dirname,'../pyplot/index.html'),'utf8'),{url:'https://pyplot.invalid/pyplot/',pretendToBeVisual:true});
 t.after(()=>window.close());
 const {document}=window;window.HTMLElement.prototype.scrollIntoView=()=>{};
 const shell=createApplicationShell(document),ran=[];
 const commands=bindApplicationCommands({document,getState:()=>'ready',authorize:async()=>()=>true,reveal:shell.reveal,canReveal:shell.canReveal,prepare:({id})=>ran.push(id)});
 t.after(()=>commands.dispose());
 shell.attach(commands,()=>{},()=>{});
 for(const id of ['pyplot-member','pp-one-sample-t','pp-two-sample-t','pp-paired-t'])document.getElementById(id).hidden=false;
 const box=document.querySelector('[role=combobox][aria-label="Find a tool"]'),list=document.getElementById('pp-tool-finder-list');
 const key=(name,target=box,more={})=>target.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...more}));
 const type=value=>{box.value=value;box.dispatchEvent(new window.Event('input',{bubbles:true}));};
 key('k',document.body,{ctrlKey:true});
 assert.notEqual(document.activeElement,box,'the shortcut waits for access');
 shell.show('ready');
 key('k',document.body,{ctrlKey:true});
 assert.equal(document.activeElement,box);
 key('s');await new Promise(done=>setTimeout(done,10));
 assert.deepEqual(ran,[]);
 type('t test');
 assert.deepEqual([...list.querySelectorAll('[role=option]')].map(item=>[...item.querySelectorAll('span,small')].map(part=>part.textContent).join(' | ')),
  ['1-Sample t | Stat › Basic Statistics','2-Sample t | Stat › Basic Statistics','Paired t | Stat › Basic Statistics']);
 key('ArrowDown');
 assert.equal(document.getElementById(box.getAttribute('aria-activedescendant')).getAttribute('aria-selected'),'true');
 key('Enter');await new Promise(done=>setTimeout(done,10));
 assert.deepEqual(ran,['stat.two-sample-t']);
 assert.equal(box.value,'');assert.equal(list.hidden,true);assert.equal(box.getAttribute('aria-expanded'),'false');
 // A tool that cannot run says why and stays put.
 type('undo');
 const [undo]=list.children;assert.equal(undo.getAttribute('aria-disabled'),'true');
 key('Enter');undo.click();await new Promise(done=>setTimeout(done,10));
 assert.deepEqual(ran,['stat.two-sample-t']);
 type('zzz');assert.match(list.textContent,/No tool matches/);
 key('Escape');assert.equal(box.value,'');assert.equal(list.hidden,true);
});
