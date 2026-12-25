const test=require('node:test');const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../pyplot/index.html'),'utf8');
async function fixture(t){
 const {createApplicationShell}=await import('../pyplot/core/application-shell.mjs');
 const {window}=new JSDOM(html,{url:'https://example.test/'}),{document}=window;t.after(()=>window.close());
 document.getElementById('pyplot-member').hidden=false;
 const shell=createApplicationShell(document),renames=[];let answer='';
 shell.attach({execute:async()=>({enabled:true}),capability:()=>({enabled:true})},()=>{},undefined,undefined,undefined,async(id,name)=>{renames.push([id,name]);return answer;});
 shell.show('ready');shell.quickImportSurface.blankSheet.show(true);
 const menu=document.querySelector('.pp-sheet-tab-menu'),fire=(node,type,options={})=>node.dispatchEvent(new window.MouseEvent(type,{bubbles:true,cancelable:true,...options}));
 const key=(node,name)=>node.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true}));
 const pick=(tab,label)=>{fire(tab,'contextmenu');fire([...menu.querySelectorAll('button')][1],'click');const option=[...menu.querySelectorAll('[role=menuitemradio]')].find(item=>item.textContent===label);fire(option,'click');};
 const load=(...names)=>{const datasets=names.map((name,index)=>({id:'d'+index,name,version:1,rowCount:1,columnCount:1}));shell.setDatasets({datasets,active:datasets[0]});};
 return {document,shell,renames,menu,fire,key,pick,load,fail(text){answer=text;},blank:document.querySelector('.pp-blank-sheet-tab'),tab:index=>document.querySelectorAll('.pp-worksheet-tab-item [role=tab]')[index]};
}
test('right-click offers the name and the color, and the colors come up as a list',async t=>{
 const x=await fixture(t);x.load('Pulls','Heats');
 assert.equal(x.fire(x.tab(1),'contextmenu'),false,'the browser menu stays away');
 assert.deepEqual([...x.menu.querySelectorAll('button')].map(item=>item.textContent),['Change sheet name','Change color']);
 x.fire(x.menu.querySelectorAll('button')[1],'click');
 const colors=[...x.menu.querySelectorAll('[role=menuitemradio]')];
 assert.equal(colors.length,17);assert.equal(colors[0].getAttribute('aria-checked'),'true');
 x.fire(colors.find(item=>item.textContent==='Yellow'),'click');
 assert.equal(x.menu.hidden,true);assert.equal(x.tab(1).dataset.tabColor,'yellow');assert.equal(x.tab(0).dataset.tabColor,undefined);
 assert.equal(x.tab(1).style.getPropertyValue('--pp-worksheet-tab-text'),'#000','dark text on a light color');
 x.pick(x.tab(1),'Default');assert.equal(x.tab(1).dataset.tabColor,undefined);
 assert.equal(x.document.querySelector('.pp-worksheet-tab-color-control'),null,'the old dropdown is gone');
});
test('double-click renames the sheet in place',async t=>{
 const x=await fixture(t);x.load('Pulls');
 x.fire(x.tab(0),'dblclick');let box=x.document.querySelector('.pp-sheet-tab-name');assert.equal(box.value,'Pulls');
 box.value='No';x.key(box,'Escape');assert.deepEqual(x.renames,[]);assert.equal(x.tab(0).hidden,false);
 x.fire(x.tab(0),'dblclick');box=x.document.querySelector('.pp-sheet-tab-name');box.value=' Charpy pulls ';x.key(box,'Enter');
 assert.deepEqual(x.renames,[['d0','Charpy pulls']]);
 x.fail('Save or discard the current edit first.');x.fire(x.tab(0),'dblclick');box=x.document.querySelector('.pp-sheet-tab-name');box.value='Other';x.key(box,'Enter');
 await new Promise(resolve=>setTimeout(resolve,5));assert.match(x.document.querySelector('.pp-shell-worksheet').textContent,/Save or discard the current edit first/);
});
test('the name box keeps the keyboard while the sheet opens, and clicking elsewhere saves',async t=>{
 const x=await fixture(t);x.load('Pulls');x.fire(x.tab(0),'dblclick');const box=x.document.querySelector('.pp-sheet-tab-name');
 box.value='Charpy';x.document.getElementById('pp-explorer').focus();await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(x.document.activeElement,box);assert.deepEqual(x.renames,[]);
 x.fire(x.document.body,'pointerdown');assert.deepEqual(x.renames,[['d0','Charpy']]);
});
test('the empty sheet can be named and colored before it holds data',async t=>{
 const x=await fixture(t),{blankSheet}=x.shell.quickImportSurface;
 assert.equal(blankSheet.name(),'');
 x.fire(x.blank,'dblclick');const box=x.document.querySelector('.pp-sheet-tab-name');box.value='Trial 7';x.key(box,'Enter');
 x.pick(x.blank,'Green');assert.equal(blankSheet.name(),'Trial 7');
 x.load('Trial 7');assert.equal(x.tab(0).dataset.tabColor,'green');
 assert.equal(blankSheet.name(),'');assert.equal(x.blank.textContent,'Worksheet 1');
});
test('every tab color has readable text',async()=>{
 const {WORKSHEET_TAB_COLORS,tabTextColor}=await import('../pyplot/core/worksheet-tab-colors.mjs');
 const light=hex=>{const [r,g,b]=(hex.length===4?hex.replace(/[0-9a-f]/g,'$&$&'):hex).match(/[0-9a-f]{2}/g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
 for(const {id,fill} of WORKSHEET_TAB_COLORS){const [a,b]=[light(fill),light(tabTextColor(fill))].sort((x,y)=>y-x);assert.ok((a+.05)/(b+.05)>=4.5,id);}
});
