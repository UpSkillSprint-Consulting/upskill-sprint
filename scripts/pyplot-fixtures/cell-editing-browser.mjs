import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const sample="[['Day',10.06,true],['Night',9.95,true],['Day',10.12,false],['Night',null,null]]";

export async function checkCellEditing(browser,origin){
 const source=await readFile(new URL('../../pyplot/core/workspace-navigation.mjs',import.meta.url),'utf8');
 assert.ok(source.includes(sample),'The baseline sample fixture changed');
 const body=source.replace(sample,'Array.from({length:300},(_,i)=>["H"+(i+1),9+i/1000,true])');
 const page=await browser.newPage({viewport:{width:1440,height:920}});
 page.setDefaultTimeout(20000);
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 // PYPLOT_CELL_SHOTS names a folder for pictures of the open cell and the message.
 const shot=name=>process.env.PYPLOT_CELL_SHOTS?page.screenshot({path:process.env.PYPLOT_CELL_SHOTS+'/'+browser.browserType().name()+'-'+name+'.png'}):null;
 try{
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.fallback():route.abort());
  await page.route('**/pyplot/core/workspace-navigation.mjs',route=>route.fulfill({contentType:'text/javascript',body}));
  await page.addInitScript(()=>{
   const user={id:'synthetic-cell-administrator'};
   window.UpskillAuth={getUser:()=>user,isConfigured:()=>true,onChange:listener=>listener(user),getClient:()=>({rpc:async()=>({data:'administrator'})})};
  });
  await page.goto(origin+'/pyplot/',{waitUntil:'commit'});
  await page.locator('.pp-shell-menubar summary').filter({hasText:/^Data$/}).click();
  await page.getByRole('link',{name:'Datasets',exact:true}).click();
  await page.locator('#dm-sample').click();
  await page.locator('#pe-body [data-pe-row="0"]').waitFor();
  await page.getByRole('button',{name:'Close all windows',exact:true}).press('Enter');

  // Cells by source row, which stay the same when other rows are loaded.
  const cell=(row,column)=>page.locator('#pe-body tr:has([data-pe-row="'+row+'"]) [data-pe-column="'+column+'"]');
  const box=page.locator('.pp-cell-box'),note=page.locator('.pp-cell-note');
  const focused=(row,column)=>page.waitForFunction(([r,c])=>{const item=document.activeElement;return item.dataset?.peColumn===String(c)&&item.closest('tr').querySelector('[data-pe-row]').dataset.peRow===String(r);},[row,column]);
  const text=(row,column,wanted)=>page.waitForFunction(([r,c,value])=>document.querySelector('#pe-body [data-pe-row="'+r+'"]')?.closest('tr').querySelector('[data-pe-column="'+c+'"]')?.textContent===value,[row,column,wanted]);
  const saved=()=>page.waitForFunction(()=>document.querySelector('#pe-scroll').getAttribute('aria-busy')==='false');
  const undo=page.locator('.pp-shell-toolbar').getByRole('button',{name:/^Undo/});

  // The box covers its cell exactly, with the value ready to change.
  await cell(1,1).dblclick();await box.waitFor();
  assert.equal(await box.inputValue(),'9.001');assert.equal(await box.evaluate(item=>item===document.activeElement),true);
  const over=await box.boundingBox(),under=await cell(1,1).boundingBox();
  for(const side of ['x','y','width','height'])assert.ok(Math.abs(over[side]-under[side])<=1.5,side+': '+JSON.stringify([over,under]));
  await box.press('End');await page.keyboard.type('5');await shot('open');await page.keyboard.press('Enter');
  await text(1,1,'9.0015');await focused(2,1);

  // Typed without a pause, straight down a column, as from a paper log. Every key arrives.
  await page.keyboard.type('1.5\n2.5\n3.5\n4.5\n');
  await focused(6,1);await text(5,1,'4.5');await saved();
  for(const [row,value] of [[2,'1.5'],[3,'2.5'],[4,'3.5'],[5,'4.5']])assert.equal(await cell(row,1).textContent(),value);
  await page.keyboard.type('K7');await page.keyboard.press('Tab');assert.equal(await box.isVisible(),true);assert.match(await note.textContent(),/is Numeric\. Type a number/);
  const says=await note.boundingBox(),grid=await page.locator('#pe-scroll').boundingBox();
  assert.ok(says.x>=grid.x&&says.x+says.width<=grid.x+grid.width&&says.y+says.height<=grid.y+grid.height,'The reason can be read in full');
  await shot('reason');await page.keyboard.press('Escape');await focused(6,1);assert.equal(await note.isVisible(),false);

  // A double-click on another cell saves the open one, and opens the other. The grid keeps its size meanwhile, or the
  // second press on a low row would miss it.
  await page.evaluate(()=>{window.__gridHeights=[];new ResizeObserver(([{target}])=>window.__gridHeights.push(target.offsetHeight)).observe(document.querySelector('#pe-scroll'));});
  await page.keyboard.type('6.5');await cell(8,0).dblclick();
  await page.waitForFunction(()=>document.querySelector('.pp-cell-box').value==='H9'&&document.activeElement.classList.contains('pp-cell-box'));
  await text(6,1,'6.5');await saved();assert.equal(await box.isVisible(),true,'it stays open');await page.keyboard.press('Escape');
  // The outer height: a scroll bar inside the grid may come and go while it is drawn.
  const heights=await page.evaluate(()=>window.__gridHeights);
  assert.ok(Math.max(...heights)-Math.min(...heights)<=6,'saving a cell keeps the rows in place, give or take a font: '+heights);

  // Far down the sheet, an edit keeps its place, and Undo takes back one change.
  await page.locator('#pe-scroll').evaluate(item=>{item.scrollTop=200*32;});await cell(203,1).waitFor();await saved();
  await cell(203,1).click();await page.keyboard.type('8.25');await page.keyboard.press('Enter');
  await text(203,1,'8.25');await focused(204,1);await saved();
  assert.ok(await page.locator('#pe-scroll').evaluate(item=>Math.abs(item.scrollTop-200*32)<200),'the sheet stays where it was');
  await page.keyboard.press('Delete');await text(204,1,'Missing');await saved();
  await undo.click();await text(204,1,'9.204');
  assert.ok(await page.locator('#pe-scroll').evaluate(item=>Math.abs(item.scrollTop-200*32)<200),'Undo stays there too');await text(203,1,'8.25');

  // From the last row Enter goes on to a new one.
  await page.locator('#pe-scroll').evaluate(item=>{item.scrollTop=292*32;});await cell(299,1).waitFor();await saved();
  await cell(299,1).click();await page.keyboard.type('7');await page.keyboard.press('Enter');
  await page.waitForFunction(()=>document.activeElement.getAttribute('aria-label')?.startsWith('Row 301, C2'));await text(299,1,'7');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>document.activeElement.blur());
  await page.setViewportSize({width:390,height:844});
  // Safari brings the active cell back into view after a resize, so the scroll is asked for until its rows are there.
  await page.waitForFunction(()=>{
   const scroll=document.querySelector('#pe-scroll');
   if(scroll.scrollTop)scroll.scrollTop=0;
   return scroll.getAttribute('aria-busy')==='false'&&document.querySelector('#pe-body [data-pe-row="3"]');
  },null,{polling:200});
  await cell(3,0).dblclick();await box.waitFor();await page.keyboard.type('x');await shot('narrow');await page.keyboard.press('Enter');await text(3,0,'H4x');
  assert.deepEqual(errors,[]);
 }finally{await page.close();}
}
